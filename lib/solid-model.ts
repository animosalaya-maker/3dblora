// Parametric solids (real B-rep CAD through OpenCascade / replicad).
// A solid is a list of features applied in order, like the feature tree of a desktop CAD program:
// bodies (box, cylinder, extruded or revolved profiles …) are added, cut or intersected at a position,
// then modifiers (fillet, chamfer, shell, holes, mirror) change the result. Units are mm.
// Only the feature list is stored; geometry is rebuilt from it (in a Web Worker in the browser).
import { z } from "zod";
import { facadeSchema } from "./joinery";

const len = (min = 0.01, max = 20000) => z.number().finite().min(min).max(max);
const coord = z.number().finite().min(-20000).max(20000);
const vec = z.object({ x: coord, y: coord, z: coord }).strict();
const angle = z.number().finite().min(-360).max(360);
const point2 = z.object({ x: coord, y: coord }).strict();

const placement = {
  mode: z.enum(["new", "add", "cut", "intersect"]).default("add"),
  at: vec.optional(),
  rotate: z.object({ x: angle, y: angle, z: angle }).strict().optional()
};

const profileSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("rect"), w: len(), h: len(), r: len(0, 5000).optional() }).strict(),
  z.object({ kind: z.literal("circle"), r: len() }).strict(),
  z.object({ kind: z.literal("ring"), ro: len(), ri: len() }).strict(),
  z.object({ kind: z.literal("polygon"), sides: z.number().int().min(3).max(64), r: len() }).strict(),
  z.object({ kind: z.literal("points"), points: z.array(point2).min(3).max(3000) }).strict()
]);

export const solidFeatureSchema = z.discriminatedUnion("op", [
  /** r: radius of all edges (a cushion, a cast or machined part with broken edges); 0 or none for sharp edges. */
  z.object({ op: z.literal("box"), w: len(), d: len(), h: len(), r: z.number().finite().min(0).max(5000).optional(), ...placement }).strict(),
  z.object({ op: z.literal("cylinder"), r: len(), h: len(), ...placement }).strict(),
  z.object({ op: z.literal("tube"), ro: len(), ri: len(), h: len(), ...placement }).strict(),
  z.object({ op: z.literal("sphere"), r: len(), ...placement }).strict(),
  z.object({ op: z.literal("cone"), r1: len(0, 20000), r2: len(0, 20000), h: len(), ...placement }).strict(),
  /** A 2D profile on the XY plane pushed up by `h`. */
  z.object({ op: z.literal("extrude"), profile: profileSchema, h: len(), ...placement }).strict(),
  /** A half-profile in the XZ plane (x = radius ≥ 0, y = height) turned around the Z axis. */
  z.object({ op: z.literal("revolve"), points: z.array(point2).min(3).max(500), angle: z.number().finite().min(1).max(360).optional(), ...placement }).strict(),
  /** Helical compression spring: wire diameter d, mean coil diameter D, pitch per turn, number of turns (along +Z). */
  z.object({ op: z.literal("spring"), d: len(0.1, 200), D: len(1, 5000), pitch: len(0.1, 2000), turns: z.number().finite().min(0.5).max(200), ...placement }).strict(),
  /** Real ISO metric thread (60°) along +Z: a threaded rod of major diameter d; cut it from a hole for an internal thread. */
  z.object({ op: z.literal("thread"), d: len(1, 200), pitch: len(0.2, 10), length: len(0.5, 1000), ...placement }).strict(),
  /** An imported STEP/STL file (see /api/cad-models), scaled (e.g. 25.4 for inch files). */
  z.object({ op: z.literal("import"), model: z.string().uuid(), format: z.enum(["step", "stl"]), scale: z.number().finite().min(0.001).max(1000).optional(), ...placement }).strict(),
  /** A part from the site's parts library (public/parts/f/<part>.step.gz). */
  z.object({ op: z.literal("library"), part: z.string().regex(/^[0-9a-f]{16}$/), scale: z.number().finite().min(0.001).max(1000).optional(), ...placement }).strict(),
  /** Straight hole drilled down from the top of the part at (x, y). */
  z.object({ op: z.literal("hole"), x: coord, y: coord, r: len(), depth: len().optional() }).strict(),
  /** Holes on a circle (bolt pattern) drilled from the top. */
  z.object({ op: z.literal("holeCircle"), count: z.number().int().min(2).max(72), pitchR: len(), r: len(), depth: len().optional(), cx: coord.optional(), cy: coord.optional() }).strict(),
  z.object({ op: z.literal("fillet"), r: len(0.01, 2000) }).strict(),
  z.object({ op: z.literal("chamfer"), d: len(0.01, 2000) }).strict(),
  /** Hollow the part to `t` wall thickness, opening its top face. */
  z.object({ op: z.literal("shell"), t: len(0.01, 2000) }).strict(),
  z.object({ op: z.literal("mirror"), plane: z.enum(["YZ", "XZ", "XY"]), keep: z.boolean().default(true) }).strict(),
  z.object({ op: z.literal("move"), by: vec }).strict(),
  /** SWEEP: a profile carried along a path drawn in one plane (path points in that plane's 2D coordinates). */
  z.object({ op: z.literal("sweep"), profile: profileSchema, path: z.array(point2).min(2).max(500), plane: z.enum(["XY", "XZ", "YZ"]).default("XZ"), ...placement }).strict(),
  /** LOFT: a smooth body through 2–10 profiles stacked along Z (each at its own height). */
  z.object({ op: z.literal("loft"), sections: z.array(z.object({ profile: profileSchema, z: coord }).strict()).min(2).max(10), ruled: z.boolean().optional(), ...placement }).strict(),
  /** SLICE: cut the part with a plane and keep one side. */
  z.object({ op: z.literal("slice"), plane: z.enum(["XY", "XZ", "YZ"]), offset: coord.default(0), keep: z.enum(["positive", "negative"]).default("positive") }).strict(),
  /** 3DARRAY: copies of the part in a row (step vector) or around the Z axis, joined into one body. */
  z.object({ op: z.literal("pattern"), kind: z.enum(["linear", "polar"]), count: z.number().int().min(2).max(100), by: vec.optional(), angle: z.number().finite().min(1).max(360).optional(), center: vec.optional() }).strict(),
  z.object({ op: z.literal("rotate"), axis: z.enum(["x", "y", "z"]), angle }).strict()
]).superRefine((feature, ctx) => {
  if (feature.op === "tube" && feature.ri >= feature.ro) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Inner radius must be smaller." });
  if (feature.op === "extrude" && feature.profile.kind === "ring" && feature.profile.ri >= feature.profile.ro) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Inner radius must be smaller." });
  if (feature.op === "cone" && feature.r1 === 0 && feature.r2 === 0) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "A cone needs a radius." });
  if (feature.op === "thread" && (feature.pitch > feature.d / 2 || feature.length / feature.pitch > 400)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Thread pitch too large for the diameter, or too many turns." });
  if (feature.op === "spring" && (feature.D <= feature.d || feature.pitch <= feature.d)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Coil diameter and pitch must be larger than the wire." });
  if (feature.op === "revolve" && feature.points.some(p => p.x < 0)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Revolve profile must stay at radius ≥ 0." });
});

/** How a part moves relative to its parent (or the ground): turning about an axis, or sliding along it. */
export const solidJointSchema = z.object({
  type: z.enum(["revolute", "slider"]),
  axis: z.enum(["x", "y", "z"]),
  origin: vec.optional(),
  /** revolute: degrees; slider: mm. Without both limits a revolute joint turns continuously. */
  min: z.number().finite().min(-100000).max(100000).optional(),
  max: z.number().finite().min(-100000).max(100000).optional(),
  /** revolute: rpm for the animation; slider: cycles per minute. */
  speed: z.number().finite().min(0).max(10000).optional(),
  /** Start angle of the cycle in degrees, so linked parts (pistons, valves) move in step with a shaft. */
  phase: z.number().finite().min(-3600).max(3600).optional(),
  /** Custom direction for the axis (e.g. a cylinder bank tilted in a V engine); `axis` stays as a fallback. */
  vector: vec.optional()
}).strict().refine(joint => joint.min === undefined || joint.max === undefined || joint.min < joint.max, "min must be below max");

export const solidSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
  name: z.string().trim().min(1).max(100),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  material: z.string().trim().min(1).max(80).optional(),
  /** kg/m³, for mass; defaults from the material name when missing. */
  density: z.number().finite().min(1).max(30000).optional(),
  hidden: z.boolean().optional(),
  /** Number of identical parts (for the parts list). */
  quantity: z.number().int().min(1).max(100000).optional(),
  /** Assembly: the part this one is attached to (moves with it), and how it moves. */
  parent: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/).optional(),
  joint: solidJointSchema.optional(),
  /** A part drawn from a standard's table (lib/standard-catalog): its spec, and how many leading features it generated. */
  standard: z.object({ id: z.string().regex(/^[a-z0-9-]{1,40}$/), params: z.record(z.string().max(20), z.union([z.number().finite(), z.string().max(30)])), count: z.number().int().min(1).max(100) }).strict().optional(),
  /** A door / window / shopfront drawn by lib/joinery.ts: its specification, kept on the frame part. */
  joinery: facadeSchema.optional(),
  /** A design generated from a template (machines, engines, catalogue parts): its numbers, kept on the first part. */
  template: z.object({ id: z.string().max(60), prefix: z.string().max(40), params: z.record(z.string().max(30), z.number().finite()) }).strict().optional(),
  features: z.array(solidFeatureSchema).min(1).max(100)
}).strict();

export const solidsSchema = z.array(solidSchema).max(120).superRefine((solids, ctx) => {
  const ids = new Set<string>();
  solids.forEach((solid, index) => {
    if (ids.has(solid.id)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [index, "id"], message: "Duplicate solid id." });
    ids.add(solid.id);
  });
  const byId = new Map(solids.map(solid => [solid.id, solid]));
  solids.forEach((solid, index) => {
    if (!solid.parent) return;
    if (!byId.has(solid.parent) || solid.parent === solid.id) { ctx.addIssue({ code: z.ZodIssueCode.custom, path: [index, "parent"], message: "Unknown parent." }); return; }
    // no cycles
    const seen = new Set([solid.id]);
    for (let p: string | undefined = solid.parent; p; p = byId.get(p)?.parent) {
      if (seen.has(p)) { ctx.addIssue({ code: z.ZodIssueCode.custom, path: [index, "parent"], message: "Parent cycle." }); break; }
      seen.add(p);
    }
  });
});
export type SolidJoint = z.infer<typeof solidJointSchema>;
export type SolidFeature = z.infer<typeof solidFeatureSchema>;
export type Solid = z.infer<typeof solidSchema>;
export type SolidProfile = z.infer<typeof profileSchema>;

export const SOLID_FEATURE_LABELS: Record<SolidFeature["op"], string> = {
  spring: "نابض", thread: "سن قلاووظ", import: "ملف مستورد", library: "قطعة من المكتبة", box: "صندوق", cylinder: "أسطوانة", tube: "أنبوب", sphere: "كرة", cone: "مخروط", extrude: "بثق مقطع", revolve: "دوران مقطع",
  hole: "ثقب", holeCircle: "ثقوب على دائرة", fillet: "تدوير الحواف", chamfer: "شطف الحواف", shell: "تجويف", mirror: "انعكاس", move: "إزاحة", rotate: "تدوير",
  sweep: "مسح على مسار", loft: "انتقال بين مقاطع", slice: "قص بمستوى", pattern: "صف ثلاثي الأبعاد"
};

/** Densities in kg/m³ for common materials (used when a solid has no explicit density). */
export const MATERIAL_DENSITY: Record<string, number> = {
  "فولاذ": 7850, "ستانلس": 8000, "حديد صب": 7200, "ألمنيوم": 2700, "نحاس": 8960, "نحاس أصفر": 8500, "بلاستيك ABS": 1050,
  "نايلون": 1150, "PLA": 1240, "مطاط": 1200, "خشب": 600, "MDF": 750, "زجاج": 2500, "خرسانة": 2400,
  "فولاذ عدة": 7800, "بولي بروبيلين": 905, "بولي كربونات": 1200, "كرتون": 700
};

export function solidDensity(solid: Pick<Solid, "density" | "material">): number | null {
  if (solid.density) return solid.density;
  return solid.material ? MATERIAL_DENSITY[solid.material] ?? null : null;
}

export const isBodyFeature = (feature: SolidFeature): feature is Extract<SolidFeature, { mode?: unknown }> =>
  ["box", "cylinder", "tube", "sphere", "cone", "extrude", "revolve", "spring", "thread", "import", "library", "sweep", "loft"].includes(feature.op);

// ---------- Geometry (replicad) ----------

/* eslint-disable @typescript-eslint/no-explicit-any */
type Replicad = any;
type Shape = any;

function profileDrawing(R: Replicad, profile: SolidProfile) {
  switch (profile.kind) {
    case "rect": return profile.r ? R.drawRoundedRectangle(profile.w, profile.h, Math.min(profile.r, profile.w / 2 - 0.01, profile.h / 2 - 0.01)) : R.drawRectangle(profile.w, profile.h);
    case "circle": return R.drawCircle(profile.r);
    case "ring": return R.drawCircle(profile.ro).cut(R.drawCircle(profile.ri));
    case "polygon": return R.drawPolysides(profile.r, profile.sides);
    case "points": {
      let pen = R.draw([profile.points[0].x, profile.points[0].y]);
      for (const p of profile.points.slice(1)) pen = pen.lineTo([p.x, p.y]);
      return pen.close();
    }
  }
}

const IMPORT_MISSING = "الملف المستورد غير متاح.";

/** Shapes of imported files, loaded before building (the kernel import is asynchronous). */
export type SolidContext = { imported?: Map<string, Shape> };

/** Model ids of imported files used by these solids. */
export function importedModelIds(solids: Solid[]): string[] {
  return [...new Set(solids.flatMap(solid => solid.features.filter(feature => feature.op === "import").map(feature => (feature as { model: string }).model)))];
}

function bodyOf(R: Replicad, feature: SolidFeature, ctx: SolidContext): Shape {
  switch (feature.op) {
    case "import": case "library": {
      const shape = ctx.imported?.get(feature.op === "import" ? feature.model : "lib:" + feature.part);
      if (!shape) throw new Error(IMPORT_MISSING);
      const copy = shape.clone();
      return feature.scale && feature.scale !== 1 ? copy.scale(feature.scale) : copy;
    }
    case "box": {
      const sharp = R.makeBox([-feature.w / 2, -feature.d / 2, 0], [feature.w / 2, feature.d / 2, feature.h]);
      const r = Math.min(feature.r ?? 0, Math.min(feature.w, feature.d, feature.h) / 2 - 0.01);
      if (!(r > 0.05)) return sharp;
      try { return sharp.fillet(r); } catch { return sharp; }
    }
    case "cylinder": return R.makeCylinder(feature.r, feature.h);
    case "tube": return R.makeCylinder(feature.ro, feature.h).cut(R.makeCylinder(feature.ri, feature.h + 2, [0, 0, -1]));
    case "sphere": return R.makeSphere(feature.r);
    case "cone": return R.draw([0, 0]).lineTo([feature.r1, 0]).lineTo([feature.r2, feature.h]).lineTo([0, feature.h]).close().sketchOnPlane("XZ").revolve();
    case "extrude": return profileDrawing(R, feature.profile).sketchOnPlane("XY").extrude(feature.h);
    case "spring": return R.sketchHelix(feature.pitch, feature.pitch * feature.turns, feature.D / 2, [0, 0, 0], [0, 0, 1])
      .sweepSketch((plane: unknown, origin: unknown) => R.drawCircle(feature.d / 2).sketchOnPlane(plane, origin), { frenet: true });
    case "thread": {
      // ISO 68-1 basic profile: H = 0.866P; root at d/2 - 5H/8, crest flat P/8, root flat P/4.
      const { d, pitch: P, length: L } = feature, H = 0.8660254 * P, root = d / 2 - 0.625 * H;
      const ridge = R.sketchHelix(P, L + P, root, [0, 0, -P / 2], [0, 0, 1])
        .sweepSketch((plane: unknown, origin: unknown) => R.draw([-0.05, -P * 0.375 - 0.02]).lineTo([0.625 * H + 0.05, -P / 16]).lineTo([0.625 * H + 0.05, P / 16]).lineTo([-0.05, P * 0.375 + 0.02]).close().sketchOnPlane(plane, origin), { frenet: true });
      // 45° chamfer of one pitch at the start so the thread enters cleanly
      const envelope = R.draw([0, 0]).lineTo([d / 2 - P, 0]).lineTo([d / 2, P]).lineTo([d / 2, L]).lineTo([0, L]).close().sketchOnPlane("XZ").revolve();
      return R.makeCylinder(root + 0.01, L).fuse(ridge).intersect(envelope);
    }
    case "sweep": {
      const [first, ...rest] = feature.path;
      let path = R.draw([first.x, first.y]);
      for (const p of rest) path = path.lineTo([p.x, p.y]);
      return path.done().sketchOnPlane(feature.plane).sweepSketch((plane: any, origin: any) => profileDrawing(R, feature.profile).sketchOnPlane(plane, origin), { transitionMode: "round" });
    }
    case "loft": {
      const [base, ...others] = [...feature.sections].sort((a, b) => a.z - b.z).map(sec => profileDrawing(R, sec.profile).sketchOnPlane("XY", sec.z));
      return base.loftWith(others, { ruled: Boolean(feature.ruled) });
    }
    case "revolve": {
      let pen = R.draw([feature.points[0].x, feature.points[0].y]);
      for (const p of feature.points.slice(1)) pen = pen.lineTo([p.x, p.y]);
      return pen.close().sketchOnPlane("XZ").revolve([0, 0, 1], feature.angle && feature.angle < 360 ? { angle: feature.angle } : undefined);
    }
    default: throw new Error("not a body");
  }
}

function place(shape: Shape, feature: { at?: { x: number; y: number; z: number }; rotate?: { x: number; y: number; z: number } }): Shape {
  let out = shape;
  if (feature.rotate) {
    if (feature.rotate.x) out = out.rotate(feature.rotate.x, [0, 0, 0], [1, 0, 0]);
    if (feature.rotate.y) out = out.rotate(feature.rotate.y, [0, 0, 0], [0, 1, 0]);
    if (feature.rotate.z) out = out.rotate(feature.rotate.z, [0, 0, 0], [0, 0, 1]);
  }
  if (feature.at) out = out.translate([feature.at.x, feature.at.y, feature.at.z]);
  return out;
}

export class SolidBuildError extends Error {
  constructor(public featureIndex: number, message: string) { super(message); }
}

/** Builds the B-rep shape of a solid. Throws SolidBuildError naming the feature that failed. */
export function buildSolidShape(R: Replicad, solid: Solid, ctx: SolidContext = {}): Shape {
  let shape: Shape | null = null;
  solid.features.forEach((feature, index) => {
    const fail = (message: string): never => { throw new SolidBuildError(index, message); };
    try {
      if (isBodyFeature(feature)) {
        const body = place(bodyOf(R, feature, ctx), feature);
        const mode = (feature as { mode?: string }).mode ?? "add";
        if (!shape || mode === "new") shape = body;
        else if (mode === "add") shape = shape.fuse(body);
        else if (mode === "cut") shape = shape.cut(body);
        else shape = shape.intersect(body);
        return;
      }
      if (!shape) fail("ابدأ بجسم (صندوق أو أسطوانة أو بثق…) قبل هذه الخطوة.");
      const box = shape.boundingBox;
      const top = box.bounds[1][2], bottom = box.bounds[0][2];
      switch (feature.op) {
        case "hole": {
          const depth = feature.depth ?? top - bottom + 2;
          shape = shape.cut(R.makeCylinder(feature.r, depth + 1, [feature.x, feature.y, top - depth]));
          break;
        }
        case "holeCircle": {
          const depth = feature.depth ?? top - bottom + 2;
          for (let i = 0; i < feature.count; i++) {
            const t = 2 * Math.PI * i / feature.count;
            shape = shape.cut(R.makeCylinder(feature.r, depth + 1, [(feature.cx ?? 0) + feature.pitchR * Math.cos(t), (feature.cy ?? 0) + feature.pitchR * Math.sin(t), top - depth]));
          }
          break;
        }
        case "fillet": shape = shape.fillet(feature.r); break;
        case "chamfer": shape = shape.chamfer(feature.d); break;
        case "shell": shape = shape.shell(feature.t, (f: any) => f.inPlane("XY", top)); break;
        case "mirror": {
          const mirrored = shape.clone().mirror(feature.plane);
          shape = feature.keep ? shape.fuse(mirrored) : mirrored;
          break;
        }
        case "move": shape = shape.translate([feature.by.x, feature.by.y, feature.by.z]); break;
        case "slice": {
          // a big box on the kept side of the plane, intersected with the part
          const [lo, hi] = box.bounds as [number[], number[]], span = Math.max(...hi.map((v: number, i: number) => v - lo[i])) * 4 + 100;
          const axis = feature.plane === "XY" ? 2 : feature.plane === "XZ" ? 1 : 0, sign = feature.keep === "positive" ? 1 : -1;
          const min = [lo[0] - span, lo[1] - span, lo[2] - span], max = [hi[0] + span, hi[1] + span, hi[2] + span];
          if (sign > 0) min[axis] = feature.offset; else max[axis] = feature.offset;
          if (max[axis] - min[axis] <= 0.001) fail("المستوى برّا القطعة.");
          shape = shape.intersect(R.makeBox(min, max));
          break;
        }
        case "pattern": {
          const base = shape;
          let result = base;
          for (let i = 1; i < feature.count; i++) {
            const copy = base.clone();
            if (feature.kind === "linear") { const by = feature.by ?? { x: 100, y: 0, z: 0 }; result = result.fuse(copy.translate([by.x * i, by.y * i, by.z * i])); }
            else { const c = feature.center ?? { x: 0, y: 0, z: 0 }, step = (feature.angle ?? 360) / (feature.angle && feature.angle < 360 ? feature.count - 1 : feature.count); result = result.fuse(copy.rotate(step * i, [c.x, c.y, c.z], [0, 0, 1])); }
          }
          shape = result;
          break;
        }
        case "rotate": shape = shape.rotate(feature.angle, [0, 0, 0], feature.axis === "x" ? [1, 0, 0] : feature.axis === "y" ? [0, 1, 0] : [0, 0, 1]); break;
      }
    } catch (error) {
      if (error instanceof SolidBuildError) throw error;
      if (error instanceof Error && error.message === IMPORT_MISSING) fail(IMPORT_MISSING);
      fail("تعذر تنفيذ «" + SOLID_FEATURE_LABELS[feature.op] + "»؛ جرّب قيمة أصغر أو أكبر.");
    }
  });
  if (!shape) throw new SolidBuildError(0, "لا يوجد جسم.");
  return shape;
}

export type SolidMesh = { vertices: Float32Array; normals: Float32Array; triangles: Uint32Array };
export type SolidResult = { id: string; mesh?: SolidMesh; edges?: Float32Array; volume?: number; area?: number; bbox?: [number, number, number, number, number, number]; error?: string; featureIndex?: number };

/** Mesh + measurements for one solid. */
export function evaluateSolid(R: Replicad, solid: Solid, quality: "draft" | "fine" = "draft", ctx: SolidContext = {}): SolidResult {
  try {
    const shape = buildSolidShape(R, solid, ctx);
    const b = shape.boundingBox.bounds;
    // Tessellation follows the part size: smooth curves on small parts without huge meshes on large ones.
    const size = Math.max(b[1][0] - b[0][0], b[1][1] - b[0][1], b[1][2] - b[0][2], 1);
    const tolerance = Math.min(5, Math.max(0.01, size / (quality === "fine" ? 4000 : 1500)));
    const mesh = shape.mesh({ tolerance, angularTolerance: quality === "fine" ? 0.12 : 0.2 });
    const edgeMesh = shape.meshEdges({ tolerance: tolerance * 2, angularTolerance: 0.3 });
    let volume: number | undefined, area: number | undefined;
    try { volume = R.measureVolume(shape); } catch { /* not a closed solid */ }
    try { area = R.measureArea(shape); } catch { /* ignore */ }
    return {
      id: solid.id,
      mesh: { vertices: Float32Array.from(mesh.vertices), normals: Float32Array.from(mesh.normals), triangles: Uint32Array.from(mesh.triangles) },
      edges: Float32Array.from(edgeMesh.lines ?? []),
      volume, area,
      bbox: [b[0][0], b[0][1], b[0][2], b[1][0], b[1][1], b[1][2]]
    };
  } catch (error) {
    return { id: solid.id, error: error instanceof Error ? error.message : "تعذر بناء المجسم.", featureIndex: error instanceof SolidBuildError ? error.featureIndex : undefined };
  }
}

/** STEP (for CAD/CNC) or STL (for 3D printing) of the given solids, as bytes. */
export async function exportSolids(R: Replicad, solids: Solid[], format: "step" | "stl", ctx: SolidContext = {}): Promise<Uint8Array> {
  const shapes = solids.map(solid => ({ solid, shape: buildSolidShape(R, solid, ctx) }));
  if (format === "step") {
    const blob: Blob = R.exportSTEP(shapes.map(({ solid, shape }) => ({ shape, name: solid.name.replace(/[^\w\- ]/g, "_") || solid.id, color: solid.color })));
    return new Uint8Array(await blob.arrayBuffer());
  }
  let all = shapes[0].shape;
  for (const { shape } of shapes.slice(1)) all = R.makeCompound([all, shape]);
  const blob: Blob = all.blobSTL({ tolerance: 0.05, angularTolerance: 0.1, binary: true });
  return new Uint8Array(await blob.arrayBuffer());
}

/** Unit direction of a joint's axis. */
export function jointAxis(joint: SolidJoint): [number, number, number] {
  const v = joint.vector;
  const len = v ? Math.hypot(v.x, v.y, v.z) : 0;
  if (v && len > 1e-9) return [v.x / len, v.y / len, v.z / len];
  return joint.axis === "x" ? [1, 0, 0] : joint.axis === "y" ? [0, 1, 0] : [0, 0, 1];
}

/** Joint position at time t (seconds): degrees for revolute, mm for slider. */
export function jointValue(joint: SolidJoint, t: number): number {
  const speed = joint.speed ?? (joint.type === "revolute" ? 30 : 20);
  const start = joint.phase ?? 0;
  if (joint.type === "revolute" && (joint.min === undefined || joint.max === undefined)) return ((speed * 6 * t + start) % 360 + 360) % 360;
  const lo = joint.min ?? 0, hi = joint.max ?? (joint.type === "revolute" ? 90 : 100);
  const phase = speed / 60 * 2 * Math.PI * t + start * Math.PI / 180;
  return lo + (hi - lo) * (0.5 - 0.5 * Math.cos(phase));
}

export type BomLine = { id: string; name: string; material: string; quantity: number; volume: number | null; mass: number | null; size: string };

/** Parts list from the solids and their evaluated results (volumes in mm³, masses in kg per line). */
export function solidsBom(solids: Solid[], results: Record<string, Pick<SolidResult, "volume" | "bbox">>): BomLine[] {
  return solids.map(solid => {
    const result = results[solid.id];
    const density = solidDensity(solid);
    const quantity = solid.quantity ?? 1;
    const volume = result?.volume ?? null;
    const size = result?.bbox ? [0, 1, 2].map(i => (result.bbox![i + 3] - result.bbox![i]).toFixed(1)).join(" × ") : "";
    return { id: solid.id, name: solid.name, material: solid.material ?? "", quantity, volume, mass: volume !== null && density ? volume * 1e-9 * density * quantity : null, size };
  });
}

export function solidsBomCsv(lines: BomLine[]): string {
  const cell = (value: string | number) => { const text = String(value); return /[",\n]/.test(text) ? "\"" + text.replace(/"/g, "\"\"") + "\"" : text; };
  const rows: (string | number)[][] = [["#", "Part", "Material", "Qty", "Size (mm)", "Volume each (cm3)", "Mass total (kg)"],
    ...lines.map((line, i) => [i + 1, line.name, line.material, line.quantity, line.size, line.volume === null ? "" : (line.volume / 1000).toFixed(2), line.mass === null ? "" : line.mass.toFixed(3)])];
  const total = lines.reduce((sum, line) => sum + (line.mass ?? 0), 0);
  rows.push(["", "Total", "", lines.reduce((sum, line) => sum + line.quantity, 0), "", "", total.toFixed(3)]);
  return "\uFEFF" + rows.map(row => row.map(cell).join(",")).join("\r\n") + "\r\n";
}

export type Interference = { a: string; b: string; volume: number };

/** Pairs of parts whose material overlaps (common volume above `minVolume` mm³), in the assembled rest position. */
export function findInterferences(R: Replicad, solids: Solid[], minVolume = 1, ctx: SolidContext = {}): Interference[] {
  const built = solids.filter(solid => !solid.hidden).map(solid => { try { return { solid, shape: buildSolidShape(R, solid, ctx) }; } catch { return null; } }).filter((item): item is { solid: Solid; shape: Shape } => Boolean(item));
  const out: Interference[] = [];
  for (let i = 0; i < built.length; i++) for (let j = i + 1; j < built.length; j++) {
    const a = built[i], b = built[j];
    const ba = a.shape.boundingBox, bb = b.shape.boundingBox;
    const [amin, amax] = ba.bounds, [bmin, bmax] = bb.bounds;
    if ([0, 1, 2].some(k => amax[k] <= bmin[k] || bmax[k] <= amin[k])) continue;
    try {
      const common = a.shape.clone().intersect(b.shape.clone());
      const volume = R.measureVolume(common);
      if (volume > minVolume) out.push({ a: a.solid.id, b: b.solid.id, volume });
    } catch { /* touching faces only */ }
  }
  return out;
}

/** Reads a STEP or STL file into a kernel shape. */
export async function importModelShape(R: Replicad, bytes: Uint8Array, format: "step" | "stl"): Promise<Shape> {
  const blob = new Blob([bytes as BlobPart]);
  return format === "step" ? await R.importSTEP(blob) : await R.importSTL(blob);
}
