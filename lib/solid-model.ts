// Parametric solids (real B-rep CAD through OpenCascade / replicad).
// A solid is a list of features applied in order, like the feature tree of a desktop CAD program:
// bodies (box, cylinder, extruded or revolved profiles …) are added, cut or intersected at a position,
// then modifiers (fillet, chamfer, shell, holes, mirror) change the result. Units are mm.
// Only the feature list is stored; geometry is rebuilt from it (in a Web Worker in the browser).
import { z } from "zod";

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
  z.object({ kind: z.literal("points"), points: z.array(point2).min(3).max(500) }).strict()
]);

export const solidFeatureSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("box"), w: len(), d: len(), h: len(), ...placement }).strict(),
  z.object({ op: z.literal("cylinder"), r: len(), h: len(), ...placement }).strict(),
  z.object({ op: z.literal("tube"), ro: len(), ri: len(), h: len(), ...placement }).strict(),
  z.object({ op: z.literal("sphere"), r: len(), ...placement }).strict(),
  z.object({ op: z.literal("cone"), r1: len(0, 20000), r2: len(0, 20000), h: len(), ...placement }).strict(),
  /** A 2D profile on the XY plane pushed up by `h`. */
  z.object({ op: z.literal("extrude"), profile: profileSchema, h: len(), ...placement }).strict(),
  /** A half-profile in the XZ plane (x = radius ≥ 0, y = height) turned around the Z axis. */
  z.object({ op: z.literal("revolve"), points: z.array(point2).min(3).max(500), angle: z.number().finite().min(1).max(360).optional(), ...placement }).strict(),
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
  z.object({ op: z.literal("rotate"), axis: z.enum(["x", "y", "z"]), angle }).strict()
]).superRefine((feature, ctx) => {
  if (feature.op === "tube" && feature.ri >= feature.ro) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Inner radius must be smaller." });
  if (feature.op === "extrude" && feature.profile.kind === "ring" && feature.profile.ri >= feature.profile.ro) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Inner radius must be smaller." });
  if (feature.op === "cone" && feature.r1 === 0 && feature.r2 === 0) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "A cone needs a radius." });
  if (feature.op === "revolve" && feature.points.some(p => p.x < 0)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Revolve profile must stay at radius ≥ 0." });
});

export const solidSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
  name: z.string().trim().min(1).max(100),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  material: z.string().trim().min(1).max(80).optional(),
  /** kg/m³, for mass; defaults from the material name when missing. */
  density: z.number().finite().min(1).max(30000).optional(),
  hidden: z.boolean().optional(),
  features: z.array(solidFeatureSchema).min(1).max(100)
}).strict();

export const solidsSchema = z.array(solidSchema).max(50);
export type SolidFeature = z.infer<typeof solidFeatureSchema>;
export type Solid = z.infer<typeof solidSchema>;
export type SolidProfile = z.infer<typeof profileSchema>;

export const SOLID_FEATURE_LABELS: Record<SolidFeature["op"], string> = {
  box: "صندوق", cylinder: "أسطوانة", tube: "أنبوب", sphere: "كرة", cone: "مخروط", extrude: "بثق مقطع", revolve: "دوران مقطع",
  hole: "ثقب", holeCircle: "ثقوب على دائرة", fillet: "تدوير الحواف", chamfer: "شطف الحواف", shell: "تجويف", mirror: "انعكاس", move: "إزاحة", rotate: "تدوير"
};

/** Densities in kg/m³ for common materials (used when a solid has no explicit density). */
export const MATERIAL_DENSITY: Record<string, number> = {
  "فولاذ": 7850, "ستانلس": 8000, "حديد صب": 7200, "ألمنيوم": 2700, "نحاس": 8960, "نحاس أصفر": 8500, "بلاستيك ABS": 1050,
  "نايلون": 1150, "PLA": 1240, "مطاط": 1200, "خشب": 600, "MDF": 750, "زجاج": 2500, "خرسانة": 2400
};

export function solidDensity(solid: Pick<Solid, "density" | "material">): number | null {
  if (solid.density) return solid.density;
  return solid.material ? MATERIAL_DENSITY[solid.material] ?? null : null;
}

export const isBodyFeature = (feature: SolidFeature): feature is Extract<SolidFeature, { mode?: unknown }> =>
  ["box", "cylinder", "tube", "sphere", "cone", "extrude", "revolve"].includes(feature.op);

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

function bodyOf(R: Replicad, feature: SolidFeature): Shape {
  switch (feature.op) {
    case "box": return R.makeBox([-feature.w / 2, -feature.d / 2, 0], [feature.w / 2, feature.d / 2, feature.h]);
    case "cylinder": return R.makeCylinder(feature.r, feature.h);
    case "tube": return R.makeCylinder(feature.ro, feature.h).cut(R.makeCylinder(feature.ri, feature.h + 2, [0, 0, -1]));
    case "sphere": return R.makeSphere(feature.r);
    case "cone": return R.draw([0, 0]).lineTo([feature.r1, 0]).lineTo([feature.r2, feature.h]).lineTo([0, feature.h]).close().sketchOnPlane("XZ").revolve();
    case "extrude": return profileDrawing(R, feature.profile).sketchOnPlane("XY").extrude(feature.h);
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
export function buildSolidShape(R: Replicad, solid: Solid): Shape {
  let shape: Shape | null = null;
  solid.features.forEach((feature, index) => {
    const fail = (message: string): never => { throw new SolidBuildError(index, message); };
    try {
      if (isBodyFeature(feature)) {
        const body = place(bodyOf(R, feature), feature);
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
        case "rotate": shape = shape.rotate(feature.angle, [0, 0, 0], feature.axis === "x" ? [1, 0, 0] : feature.axis === "y" ? [0, 1, 0] : [0, 0, 1]); break;
      }
    } catch (error) {
      if (error instanceof SolidBuildError) throw error;
      fail("تعذر تنفيذ «" + SOLID_FEATURE_LABELS[feature.op] + "»؛ جرّب قيمة أصغر أو أكبر.");
    }
  });
  if (!shape) throw new SolidBuildError(0, "لا يوجد جسم.");
  return shape;
}

export type SolidMesh = { vertices: Float32Array; normals: Float32Array; triangles: Uint32Array };
export type SolidResult = { id: string; mesh?: SolidMesh; edges?: Float32Array; volume?: number; area?: number; bbox?: [number, number, number, number, number, number]; error?: string; featureIndex?: number };

/** Mesh + measurements for one solid. */
export function evaluateSolid(R: Replicad, solid: Solid, quality: "draft" | "fine" = "draft"): SolidResult {
  try {
    const shape = buildSolidShape(R, solid);
    const mesh = shape.mesh({ tolerance: quality === "fine" ? 0.05 : 0.3, angularTolerance: quality === "fine" ? 0.1 : 0.35 });
    const edgeMesh = shape.meshEdges({ tolerance: 0.3, angularTolerance: 0.35 });
    const b = shape.boundingBox.bounds;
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
export async function exportSolids(R: Replicad, solids: Solid[], format: "step" | "stl"): Promise<Uint8Array> {
  const shapes = solids.map(solid => ({ solid, shape: buildSolidShape(R, solid) }));
  if (format === "step") {
    const blob: Blob = R.exportSTEP(shapes.map(({ solid, shape }) => ({ shape, name: solid.name.replace(/[^\w\- ]/g, "_") || solid.id, color: solid.color })));
    return new Uint8Array(await blob.arrayBuffer());
  }
  let all = shapes[0].shape;
  for (const { shape } of shapes.slice(1)) all = R.makeCompound([all, shape]);
  const blob: Blob = all.blobSTL({ tolerance: 0.05, angularTolerance: 0.1, binary: true });
  return new Uint8Array(await blob.arrayBuffer());
}
