/// <reference lib="webworker" />
// OpenCascade (replicad) runs here, off the main thread. The ~22 MB kernel loads once, on first use.
import opencascade from "replicad-opencascadejs";
import * as replicad from "replicad";
import { evaluateSolid, exportSolids, findInterferences, type Solid, type SolidResult } from "@/lib/solid-model";

type Request =
  | { id: number; type: "evaluate"; solids: Solid[]; quality?: "draft" | "fine" }
  | { id: number; type: "export"; solids: Solid[]; format: "step" | "stl" }
  | { id: number; type: "interference"; solids: Solid[] };

let ready: Promise<void> | null = null;
const cache = new Map<string, SolidResult>();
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
    if (request.type === "evaluate") {
      // Unchanged parts are not rebuilt: results are cached by their definition (copies are sent, the cache keeps its own).
      const results: SolidResult[] = request.solids.map(solid => {
        const key = (request.quality ?? "draft") + JSON.stringify({ ...solid, id: "", name: "", color: "", material: "", hidden: false, quantity: 1, parent: "", joint: null });
        let cached = cache.get(key);
        if (!cached) {
          cached = evaluateSolid(replicad, solid, request.quality);
          cache.set(key, cached);
          if (cache.size > 200) cache.delete(cache.keys().next().value as string);
        }
        return { ...cached, id: solid.id, mesh: cached.mesh && { vertices: cached.mesh.vertices.slice(), normals: cached.mesh.normals.slice(), triangles: cached.mesh.triangles.slice() }, edges: cached.edges?.slice() };
      });
      const transfer = results.flatMap(result => result.mesh ? [result.mesh.vertices.buffer, result.mesh.normals.buffer, result.mesh.triangles.buffer, ...(result.edges ? [result.edges.buffer] : [])] : []);
      scope.postMessage({ id: request.id, results }, transfer as Transferable[]);
    } else if (request.type === "interference") {
      scope.postMessage({ id: request.id, interferences: findInterferences(replicad, request.solids) });
    } else {
      const bytes = await exportSolids(replicad, request.solids, request.format);
      scope.postMessage({ id: request.id, bytes }, [bytes.buffer as ArrayBuffer]);
    }
  } catch (error) {
    scope.postMessage({ id: request.id, error: error instanceof Error ? error.message : "تعذر تشغيل محرك المجسمات." });
  }
};
