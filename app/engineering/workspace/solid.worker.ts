/// <reference lib="webworker" />
// OpenCascade (replicad) runs here, off the main thread. The ~22 MB kernel loads once, on first use.
import opencascade from "replicad-opencascadejs";
import * as replicad from "replicad";
import { buildSolidShape, evaluateSolid, exportSolids, findInterferences, importModelShape, solidsBom, solidsBomCsv, type Solid, type SolidContext, type SolidResult } from "@/lib/solid-model";
import { combineForMold, drawingSheetSvg, moldFor, moldKind, partFileName, planPart, productionPlan, productionSheetText, zipFiles } from "@/lib/production-package";

type Request =
  | { id: number; type: "evaluate"; solids: Solid[]; quality?: "draft" | "fine" }
  | { id: number; type: "export"; solids: Solid[]; format: "step" | "stl" }
  | { id: number; type: "interference"; solids: Solid[] }
  | { id: number; type: "production"; solids: Solid[] }
  | { id: number; type: "mold"; solids: Solid[]; solidId?: string; solidIds?: string[]; format?: "step" | "stl" }
  | { id: number; type: "molds"; solids: Solid[] }
  | { id: number; type: "moldMesh"; solids: Solid[]; solidId: string }
  | { id: number; type: "drawing"; solids: Solid[]; solidId?: string }
  | { id: number; type: "package"; solids: Solid[]; molds: boolean };

let ready: Promise<void> | null = null;
const cache = new Map<string, SolidResult>();
const imported = new Map<string, unknown>();
const failedImports = new Set<string>();

/** Fetches and reads every imported file these solids use (once per file). */
async function context(solids: Solid[]): Promise<SolidContext> {
  for (const solid of solids) for (const feature of solid.features) {
    if (feature.op === "library") {
      const key = "lib:" + feature.part;
      if (imported.has(key) || failedImports.has(key)) continue;
      try {
        const response = await fetch("/parts/f/" + feature.part + ".step.gz");
        if (!response.ok || !response.body) throw new Error(String(response.status));
        const bytes = new Uint8Array(await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
        imported.set(key, await importModelShape(replicad, bytes, "step"));
      } catch { failedImports.add(key); }
      continue;
    }
    if (feature.op !== "import" || imported.has(feature.model) || failedImports.has(feature.model)) continue;
    try {
      const response = await fetch("/api/cad-models/" + feature.model, { credentials: "same-origin" });
      if (!response.ok) throw new Error(String(response.status));
      imported.set(feature.model, await importModelShape(replicad, new Uint8Array(await response.arrayBuffer()), feature.format));
    } catch { failedImports.add(feature.model); }
  }
  return { imported: imported as SolidContext["imported"] };
}
type ShapeLike = { translate: (v: number[]) => ShapeLike; boundingBox: { bounds: number[][] } };

/** Mould (or punch and die) for one part, or one mould holding several parts; STEP keeps both halves apart. */
async function moldStep(parts: Solid[], ctx: SolidContext, format: "step" | "stl" = "step") {
  const R = replicad as unknown as { exportSTEP: (shapes: { shape: unknown; name: string; color?: string }[]) => Blob; makeCompound: (shapes: unknown[]) => { blobSTL: (o?: object) => Blob } };
  const shapes = parts.map(solid => buildSolidShape(replicad, solid, ctx) as ShapeLike);
  const sizes = shapes.map(s => { const [[a, b, c], [d, e, f]] = s.boundingBox.bounds; return [d - a, e - b, f - c] as [number, number, number]; });
  const choice = moldKind(parts[0], sizes[0], planPart(parts[0], sizes[0], null).process);
  if (choice.kind === "none") throw new Error(parts[0].name + ": " + choice.reason);
  const mold = moldFor(replicad, combineForMold(replicad, shapes), choice, parts.length);
  const gap = [0, 0, 0]; gap[["x", "y", "z"].indexOf(mold.pullAxis)] = mold.wall * 2;
  const upper = (mold.upper as ShapeLike).translate(gap);
  const blob = format === "stl"
    ? R.makeCompound([mold.lower, upper]).blobSTL({ tolerance: 0.1, angularTolerance: 0.3 })
    : R.exportSTEP([{ shape: mold.lower, name: choice.kind === "stamping" ? "die" : "mold-lower", color: "#8a6d3b" }, { shape: upper, name: choice.kind === "stamping" ? "punch" : "mold-upper", color: "#b08d57" }]);
  return { step: new Uint8Array(await blob.arrayBuffer()), notes: [choice.reason, ...mold.notes] };
}

/** ZIP for the workshop: per part STEP, STL, drawing and (when allowed) mould; production sheet; parts list. */
async function productionPackage(solids: Solid[], molds: boolean, ctx: SolidContext): Promise<Uint8Array> {
  const visible = solids.filter(s => !s.hidden);
  const { parts, assembly } = productionPlan(replicad, visible, ctx);
  const files: { name: string; data: Uint8Array | string }[] = [];
  const results: Record<string, { volume?: number; bbox?: [number, number, number, number, number, number] }> = {};
  for (const [i, part] of parts.entries()) {
    const solid = visible.find(s => s.id === part.id)!;
    const base = "parts/" + partFileName(part.name, i);
    results[solid.id] = { volume: part.volume ?? undefined, bbox: [0, 0, 0, ...part.size] };
    if (part.drawingSvg) files.push({ name: base + " - drawing.svg", data: part.drawingSvg });
    try {
      files.push({ name: base + ".step", data: await exportSolids(replicad, [solid], "step", ctx) });
      files.push({ name: base + ".stl", data: await exportSolids(replicad, [solid], "stl", ctx) });
    } catch { /* part failed to build; its sheet says so */ }
    if (molds && part.needsMold) {
      try { const m = await moldStep([solid], ctx); part.moldNotes = m.notes; files.push({ name: base + " - mold.step", data: m.step }); }
      catch { part.moldNotes = ["تعذر توليد القالب آلياً لهذه القطعة."]; }
    }
  }
  files.unshift({ name: "production-sheet.txt", data: productionSheetText(parts, assembly) });
  files.push({ name: "parts-list.csv", data: solidsBomCsv(solidsBom(visible, results)) });
  return zipFiles(files);
}

function load() {
  ready ??= (async () => {
    const oc = await (opencascade as unknown as (options?: object) => Promise<unknown>)();
    (replicad as unknown as { setOC: (oc: unknown) => void }).setOC(oc);
  })();
  return ready;
}

const scope = self as unknown as DedicatedWorkerGlobalScope;
scope.onmessage = async (event: MessageEvent<Request>) => {
  const request = event.data;
  try {
    await load();
    const ctx = await context(request.solids);
    if (request.type === "evaluate") {
      // Unchanged parts are not rebuilt: results are cached by their definition (copies are sent, the cache keeps its own).
      const results: SolidResult[] = request.solids.map(solid => {
        const key = (request.quality ?? "draft") + JSON.stringify({ ...solid, id: "", name: "", color: "", material: "", hidden: false, quantity: 1, parent: "", joint: null, standard: null, joinery: null, template: null });
        let cached = cache.get(key);
        if (!cached) {
          cached = evaluateSolid(replicad, solid, request.quality, ctx);
          if (!cached.error) cache.set(key, cached);
          if (cache.size > 200) cache.delete(cache.keys().next().value as string);
        }
        return { ...cached, id: solid.id, mesh: cached.mesh && { vertices: cached.mesh.vertices.slice(), normals: cached.mesh.normals.slice(), triangles: cached.mesh.triangles.slice() }, edges: cached.edges?.slice() };
      });
      const transfer = results.flatMap(result => result.mesh ? [result.mesh.vertices.buffer, result.mesh.normals.buffer, result.mesh.triangles.buffer, ...(result.edges ? [result.edges.buffer] : [])] : []);
      scope.postMessage({ id: request.id, results }, transfer as Transferable[]);
    } else if (request.type === "interference") {
      scope.postMessage({ id: request.id, interferences: findInterferences(replicad, request.solids, 1, ctx) });
    } else if (request.type === "production") {
      scope.postMessage({ id: request.id, production: productionPlan(replicad, request.solids, ctx) });
    } else if (request.type === "mold") {
      const ids = request.solidIds ?? (request.solidId ? [request.solidId] : []);
      const parts = ids.map(id => request.solids.find(s => s.id === id)).filter((s): s is Solid => Boolean(s));
      if (!parts.length) throw new Error("القطعة غير موجودة.");
      const bytes = await moldStep(parts, ctx, request.format);
      scope.postMessage({ id: request.id, bytes: bytes.step, notes: bytes.notes }, [bytes.step.buffer as ArrayBuffer]);
    } else if (request.type === "drawing") {
      // 2D drawing (front, side, top) of one part or of the whole visible design
      const list = request.solidId ? request.solids.filter(s => s.id === request.solidId) : request.solids.filter(s => !s.hidden);
      if (!list.length) throw new Error("ما في قطع ظاهرة لترسمها.");
      const shapes = list.map(s => buildSolidShape(replicad, s, ctx));
      const R = replicad as unknown as { makeCompound: (shapes: unknown[]) => unknown };
      const shape = shapes.length === 1 ? shapes[0] : R.makeCompound(shapes);
      const [[a, b, c], [d, e, f]] = (shape as ShapeLike).boundingBox.bounds;
      const single = list.length === 1 ? list[0] : null;
      const info: [string, string][] = single
        ? [["القطعة", single.name], ["المادة", single.material || "—"], ["العدد", String(single.quantity ?? 1)], ["الأبعاد الكلية", [d - a, e - b, f - c].map(v => Math.round(v * 10) / 10).join(" × ") + " mm"]]
        : [["الرسم", "رسم تجميعي"], ["عدد القطع", String(list.length)], ["الأبعاد الكلية", [d - a, e - b, f - c].map(v => Math.round(v * 10) / 10).join(" × ") + " mm"]];
      // hidden lines only for small drawings: on big assemblies they hide the picture
      const svg = drawingSheetSvg(replicad, shape as never, info, list.length <= 12);
      scope.postMessage({ id: request.id, svg });
    } else if (request.type === "moldMesh") {
      // Mould halves as meshes, for the "how it is made" animation in the viewer.
      const solid = request.solids.find(s => s.id === request.solidId);
      if (!solid) throw new Error("القطعة غير موجودة.");
      const shape = buildSolidShape(replicad, solid, ctx) as ShapeLike;
      const [[a, b, c], [d, e, f]] = shape.boundingBox.bounds;
      const size: [number, number, number] = [d - a, e - b, f - c];
      const choice = moldKind(solid, size, planPart(solid, size, null).process);
      if (choice.kind === "none") throw new Error(choice.reason);
      const mold = moldFor(replicad, shape, choice);
      const tolerance = Math.min(5, Math.max(0.05, Math.max(...size) / 800));
      const toMesh = (m: unknown) => { const r = (m as { mesh: (o: object) => { vertices: number[]; normals: number[]; triangles: number[] } }).mesh({ tolerance, angularTolerance: 0.3 }); return { vertices: Float32Array.from(r.vertices), normals: Float32Array.from(r.normals), triangles: Uint32Array.from(r.triangles) }; };
      const lower = toMesh(mold.lower), upper = toMesh(mold.upper);
      scope.postMessage({ id: request.id, mold: { kind: choice.kind, label: choice.label, pullAxis: mold.pullAxis, wall: mold.wall, lower, upper, notes: [choice.reason, ...mold.notes] } },
        [lower.vertices.buffer, lower.normals.buffer, lower.triangles.buffer, upper.vertices.buffer, upper.normals.buffer, upper.triangles.buffer] as Transferable[]);
    } else if (request.type === "molds") {
      const files: { name: string; data: Uint8Array | string }[] = [];
      const lines: string[] = ["القوالب — BLORA CAD", ""];
      for (const [i, solid] of request.solids.filter(s => !s.hidden).entries()) {
        try {
          const m = await moldStep([solid], ctx);
          files.push({ name: "molds/" + partFileName(solid.name, i) + " - mold.step", data: m.step });
          lines.push("■ " + solid.name, ...m.notes.map(n => "  - " + n), "");
        } catch (error) { lines.push("□ " + solid.name + ": " + (error instanceof Error ? error.message : "تعذر توليد القالب"), ""); }
      }
      lines.push("القوالب مبدئية ومحسوبة آلياً. راجعها مع صانع القوالب قبل التصنيع.");
      files.unshift({ name: "molds.txt", data: lines.join("\n") });
      const bytes = zipFiles(files);
      scope.postMessage({ id: request.id, bytes }, [bytes.buffer as ArrayBuffer]);
    } else if (request.type === "package") {
      const bytes = await productionPackage(request.solids, request.molds, ctx);
      scope.postMessage({ id: request.id, bytes }, [bytes.buffer as ArrayBuffer]);
    } else {
      const bytes = await exportSolids(replicad, request.solids, request.format, ctx);
      scope.postMessage({ id: request.id, bytes }, [bytes.buffer as ArrayBuffer]);
    }
  } catch (error) {
    scope.postMessage({ id: request.id, error: error instanceof Error ? error.message : "تعذر تشغيل محرك المجسمات." });
  }
};
