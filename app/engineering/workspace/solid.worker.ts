/// <reference lib="webworker" />
// OpenCascade (replicad) runs here, off the main thread. The ~22 MB kernel loads once, on first use.
import opencascade from "replicad-opencascadejs";
import * as replicad from "replicad";
import { evaluateSolid, exportSolids, findInterferences, importModelShape, type Solid, type SolidContext, type SolidResult } from "@/lib/solid-model";

type Request =
  | { id: number; type: "evaluate"; solids: Solid[]; quality?: "draft" | "fine" }
  | { id: number; type: "export"; solids: Solid[]; format: "step" | "stl" }
  | { id: number; type: "interference"; solids: Solid[] };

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
    } else {
      const bytes = await exportSolids(replicad, request.solids, request.format, ctx);
      scope.postMessage({ id: request.id, bytes }, [bytes.buffer as ArrayBuffer]);
    }
  } catch (error) {
    scope.postMessage({ id: request.id, error: error instanceof Error ? error.message : "تعذر تشغيل محرك المجسمات." });
  }
};
