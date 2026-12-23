// Resize a part to new overall dimensions by changing its own numbers (not by stretching the mesh):
// lengths, widths, heights and positions follow the new size along each axis, while holes, threads, fillets,
// wall thicknesses and wire diameters keep their real sizes (unless "uniform" is chosen, which scales everything).
import type { Solid, SolidFeature } from "./solid-model";

type V = [number, number, number];
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Rotation by multiples of 90° as an axis permutation: returns, for each local axis, which frame axis it lies on. */
function axisMap(rot: { x?: number; y?: number; z?: number } | undefined): [number, number, number] | null {
  if (!rot) return [0, 1, 2];
  const deg = [rot.x ?? 0, rot.y ?? 0, rot.z ?? 0];
  if (deg.some(a => Math.abs(Math.round(a / 90) * 90 - a) > 0.01)) return null;
  // apply X then Y then Z rotations to the unit axes (order used by the kernel's placement)
  let axes: V[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const turn = (v: V, axis: number, quarter: number): V => {
    let [x, y, z] = v;
    for (let i = 0; i < ((quarter % 4) + 4) % 4; i++) {
      if (axis === 0) [y, z] = [-z, y];
      else if (axis === 1) [x, z] = [z, -x];
      else [x, y] = [-y, x];
    }
    return [x, y, z];
  };
  for (let a = 0; a < 3; a++) axes = axes.map(v => turn(v, a, Math.round(deg[a] / 90)));
  return axes.map(v => v.findIndex(c => Math.abs(c) > 0.5)) as [number, number, number];
}

/** Factors seen in a feature's own (rotated) frame. */
const local = (F: V, map: [number, number, number]): V => [F[map[0]], F[map[1]], F[map[2]]];
const avg = (a: number, b: number) => Math.sqrt(a * b);

export type ResizeResult = { solid: Solid; note: string };

/**
 * `current` is the part's present overall size (x, y, z) and `target` the wanted one. With `uniform` every number
 * scales by the same factor (the largest change asked for).
 */
export function resizeSolid(solid: Solid, current: V, target: V, uniform = false): ResizeResult {
  let F: V = [0, 1, 2].map(i => current[i] > 0 ? target[i] / current[i] : 1) as V;
  if (uniform) { const k = F.reduce((best, f) => Math.abs(f - 1) > Math.abs(best - 1) ? f : best, 1); F = [k, k, k]; }
  if (F.some(f => !Number.isFinite(f) || f <= 0)) return { solid, note: "مقاس غير صالح." };
  // whole-part rotations after a feature turn its frame: walk backwards collecting them
  const frames: (V | null)[] = new Array(solid.features.length);
  let frame: V | null = F;
  for (let i = solid.features.length - 1; i >= 0; i--) {
    frames[i] = frame;
    const f = solid.features[i];
    if (f.op === "rotate" && frame) {
      if (Math.abs(Math.round(f.angle / 90) * 90 - f.angle) > 0.01) frame = null;
      else { const map = axisMap({ [f.axis]: -f.angle }); frame = map ? local(frame, map) : null; }
    }
  }
  let approximate = false, fixedParts = false;
  const features = solid.features.map((f, i): SolidFeature => {
    const Fr = frames[i] ?? (approximate = true, [Math.cbrt(F[0] * F[1] * F[2]), Math.cbrt(F[0] * F[1] * F[2]), Math.cbrt(F[0] * F[1] * F[2])] as V);
    const placed = "rotate" in f ? (f as { rotate?: { x: number; y: number; z: number } }).rotate : undefined;
    const map = axisMap(placed) ?? (approximate = true, [0, 1, 2] as [number, number, number]);
    const L = local(Fr, map); // factors along the feature's own x, y, z
    const at = "at" in f && f.at ? { at: { x: r3(f.at.x * Fr[0]), y: r3(f.at.y * Fr[1]), z: r3(f.at.z * Fr[2]) } } : {};
    const radial = uniform ? L[0] : avg(L[0], L[1]);
    switch (f.op) {
      case "box": return { ...f, ...at, w: r3(f.w * L[0]), d: r3(f.d * L[1]), h: r3(f.h * L[2]) };
      case "cylinder": return { ...f, ...at, r: r3(f.r * radial), h: r3(f.h * L[2]) };
      case "tube": return { ...f, ...at, ro: r3(f.ro * radial), ri: r3(uniform ? f.ri * radial : Math.min(f.ro * radial - (f.ro - f.ri), f.ri * radial)), h: r3(f.h * L[2]) };
      case "sphere": return { ...f, ...at, r: r3(f.r * (uniform ? L[0] : Math.cbrt(L[0] * L[1] * L[2]))) };
      case "cone": return { ...f, ...at, r1: r3(f.r1 * radial), r2: r3(f.r2 * radial), h: r3(f.h * L[2]) };
      case "extrude": {
        const p = f.profile;
        const profile = p.kind === "rect" ? { ...p, w: r3(p.w * L[0]), h: r3(p.h * L[1]) }
          : p.kind === "points" ? { ...p, points: p.points.map(q => ({ x: r3(q.x * L[0]), y: r3(q.y * L[1]) })) }
            : p.kind === "ring" ? { ...p, ro: r3(p.ro * radial), ri: r3(uniform ? p.ri * radial : Math.min(p.ri * radial, p.ro * radial - (p.ro - p.ri))) } : { ...p, r: r3(p.r * radial) };
        return { ...f, ...at, profile, h: r3(f.h * L[2]) } as SolidFeature;
      }
      case "revolve": return { ...f, ...at, points: f.points.map(q => ({ x: r3(q.x * radial), y: r3(q.y * L[2]) })) };
      case "spring": return { ...f, ...at, D: r3(f.D * radial), pitch: r3(f.pitch * L[2]), ...(uniform ? { d: r3(f.d * L[0]) } : {}) };
      case "thread": return { ...f, ...at, length: r3(f.length * L[2]), ...(uniform ? { d: r3(f.d * L[0]), pitch: r3(f.pitch * L[0]) } : {}) };
      case "import": case "library": fixedParts = true; return { ...f, ...at, ...(uniform ? { scale: r3((f.scale ?? 1) * L[0]) } : {}) };
      case "hole": return { ...f, x: r3(f.x * Fr[0]), y: r3(f.y * Fr[1]), ...(f.depth ? { depth: r3(f.depth * Fr[2]) } : {}), ...(uniform ? { r: r3(f.r * Fr[0]) } : {}) };
      case "holeCircle": return { ...f, pitchR: r3(f.pitchR * avg(Fr[0], Fr[1])), ...(f.cx !== undefined ? { cx: r3(f.cx * Fr[0]) } : {}), ...(f.cy !== undefined ? { cy: r3(f.cy * Fr[1]) } : {}), ...(f.depth ? { depth: r3(f.depth * Fr[2]) } : {}), ...(uniform ? { r: r3(f.r * Fr[0]) } : {}) };
      case "fillet": return uniform ? { ...f, r: r3(f.r * Fr[0]) } : f;
      case "chamfer": return uniform ? { ...f, d: r3(f.d * Fr[0]) } : f;
      case "shell": return uniform ? { ...f, t: r3(f.t * Fr[0]) } : f;
      case "move": return { ...f, by: { x: r3(f.by.x * Fr[0]), y: r3(f.by.y * Fr[1]), z: r3(f.by.z * Fr[2]) } };
      default: return f;
    }
  });
  const notes = [
    uniform ? "تكبير متناسق: كل الأرقام اتغيّرت بنفس النسبة." : "الأطوال والمواقع اتغيّرت حسب المقاس الجديد، والثقوب والسن والتدويرات وسماكة الجدران ضلّت بقياسها الحقيقي.",
    approximate ? "في خطوات مايلة بزاوية مش قائمة، فاتغيّرت بنسبة متوسطة — راجع المقاس." : "",
    fixedParts ? "القطع المستوردة أو قطع المكتبة بتضل بمقاسها الحقيقي لأنها منتج جاهز." : ""
  ].filter(Boolean);
  return { solid: { ...solid, features }, note: notes.join(" ") };
}
