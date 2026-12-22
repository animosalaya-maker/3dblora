/// <reference lib="webworker" />
// OpenCascade (replicad) runs here, off the main thread. The ~22 MB kernel loads once, on first use.
import opencascade from "replicad-opencascadejs";
import * as replicad from "replicad";
import { buildSolidShape, evaluateSolid, exportSolids, findInterferences, importModelShape, solidsBom, solidsBomCsv, type Solid, type SolidContext, type SolidResult } from "@/lib/solid-model";
import { moldFor, partFileName, productionPlan, productionSheetText, zipFiles } from "@/lib/production-package";

type Request =
  | { id: number; type: "evaluate"; solids: Solid[]; quality?: "draft" | "fine" }
  | { id: number; type: "export"; solids: Solid[]; format: "step" | "stl" }
  | { id: number; type: "interference"; solids: Solid[] }
  | { id: number; type: "production"; solids: Solid[] }
  | { id: number; type: "mold"; solids: Solid[]; solidId: string }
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
/** STEP file with the two mould halves, pulled apart along the opening axis so both are visible. */
async function moldStep(solid: Solid, ctx: SolidContext) {
  const R = replicad as unknown as { exportSTEP: (shapes: { shape: unknown; name: string; color?: string }[]) => Blob };
  const mold = moldFor(replicad, buildSolidShape(replicad, solid, ctx));
  const gap = [0, 0, 0]; gap[["x", "y", "z"].indexOf(mold.pullAxis)] = mold.wall * 2;
  const upper = (mold.upper as { translate: (v: number[]) => unknown }).translate(gap);
  const blob = R.exportSTEP([{ shape: mold.lower, name: "mold-lower", color: "#8a6d3b" }, { shape: upper, name: "mold-upper", color: "#b08d57" }]);
  return { step: new Uint8Array(await blob.arrayBuffer()), notes: mold.notes };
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
      try { const m = await moldStep(solid, ctx); part.moldNotes = m.notes; files.push({ name: base + " - mold.step", data: m.step }); }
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
        const key = (request.quality ?? "draft") + JSON.stringify({ ...solid, id: "", name: "", color: "", material: "", hidden: false, quantity: 1, parent: "", joint: null });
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
      const solid = request.solids.find(s => s.id === request.solidId);
      if (!solid) throw new Error("القطعة غير موجودة.");
      const bytes = await moldStep(solid, ctx);
      scope.postMessage({ id: request.id, bytes: bytes.step, notes: bytes.notes }, [bytes.step.buffer as ArrayBuffer]);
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
