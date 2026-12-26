// Parametric industrial machines and machine building blocks. Each machine is an assembly of real-world
// modules (aluminium profile frames, linear rails, steppers, lead screws, hydraulic cylinders, platens,
// heater bands, rollers…) sized from a few numbers, with moving axes so the machine runs in the viewer.
// Bought parts end in "(جاهز)" so the production package lists them for purchase instead of manufacture.
// These are layout models for design, quoting and handing to a machine builder, not certified designs.
import type { Solid, SolidFeature } from "./solid-model";
import { standardSolid } from "./standard-catalog";
import { DIN650, HGH, ISO15552, SLIDING_CLAMPS, cartridgeHeater, guidePillar, ejectorPin, hghBlock, hgrRail, iso15552Cylinder, isoBore, nema34, pickAirCylinder, railSize, tieRodCylinder } from "./real-components";

type Params = Record<string, number>;
type Field = { key: string; label: string; min: number; max: number; step?: number; options?: { value: number; label: string }[] };
export type MachineTemplate = {
  id: string; category: string; label: string; fields: Field[]; defaults: Params; build: (p: Params, id: (name: string) => string) => Solid[];
  /** Fills in values left at 0 ("work it out") before the design is built and stored, so later rebuilds keep them. */
  resolve?: (p: Params) => Params;
  /** Engineering checks shown with the design (forces, capacity) and the warnings to show. */
  checks?: (p: Params) => MachineCheck;
};
export type MachineCheck = { lines: string[]; warnings: string[] };
type P3 = { x: number; y: number; z: number };
type Axis = "x" | "y" | "z";

export const MACHINES = "آلات ومكائن تصنيع";
export const MODULES = "وحدات لبناء الآلات";
export const BOUGHT = " (جاهز)";

const r1 = (n: number) => Math.round(n * 10) / 10;
const pt = (x: number, y: number, z: number): P3 => ({ x: r1(x), y: r1(y), z: r1(z) });
const opts = (list: [number, string][]) => list.map(([value, label]) => ({ value, label }));
const ROT: Record<Axis, P3 | undefined> = { x: { x: 0, y: 90, z: 0 }, y: { x: -90, y: 0, z: 0 }, z: undefined };
const ring = (count: number, fn: (i: number, a: number) => SolidFeature[]): SolidFeature[] => Array.from({ length: count }, (_, i) => fn(i, 360 * i / count)).flat();

/** Box by its bottom-centre point. */
/** Block; added blocks get broken edges (≈ 3 mm, as machined or welded plate is finished), cuts stay sharp. */
const box = (c: P3, w: number, d: number, h: number, mode: "add" | "cut" = "add", rotate?: P3): SolidFeature => {
  const small = Math.min(w, d, h), r = mode === "add" && small >= 12 ? r1(Math.min(3, small * 0.08)) : 0;
  return { op: "box", w: r1(w), d: r1(d), h: r1(h), ...(r ? { r } : {}), mode, at: pt(c.x, c.y, c.z), ...(rotate ? { rotate } : {}) };
};
/** Cylinder starting at `at` and running `h` along +axis. */
const cyl = (r: number, h: number, at: P3, axis: Axis = "z", mode: "add" | "cut" = "add"): SolidFeature =>
  ({ op: "cylinder", r: r1(r), h: r1(h), mode, at: pt(at.x, at.y, at.z), ...(ROT[axis] ? { rotate: ROT[axis] } : {}) });
const tube = (ro: number, ri: number, h: number, at: P3, axis: Axis = "z", mode: "add" | "cut" = "add"): SolidFeature =>
  ({ op: "tube", ro: r1(ro), ri: r1(ri), h: r1(h), mode, at: pt(at.x, at.y, at.z), ...(ROT[axis] ? { rotate: ROT[axis] } : {}) });
const cone = (ra: number, rb: number, h: number, at: P3, axis: Axis = "z"): SolidFeature =>
  ({ op: "cone", r1: r1(ra), r2: r1(rb), h: r1(h), mode: "add", at: pt(at.x, at.y, at.z), ...(ROT[axis] ? { rotate: ROT[axis] } : {}) });

function solid(id: string, name: string, material: string, color: string, features: SolidFeature[], extra: Partial<Solid> = {}): Solid {
  const f = features.map((x, i) => (i === 0 && "mode" in x ? { ...x, mode: "new" } : x)) as SolidFeature[];
  return { id, name, material, color, features: f, ...extra };
}

// Real motors from the site's parts library (FreeCAD library, CC-BY 3.0): file id, the offset that puts the
// mounting-face centre at the origin, and the turn that points the shaft along +Z.
const LIBRARY_STEPPERS: Record<17 | 23, { part: string; offset: P3; turn?: SolidFeature }> = {
  17: { part: "24e90ff67b07f7d7", offset: { x: 0, y: 0, z: -47 } },
  23: { part: "8bbcd9af70d36d03", offset: { x: -1172.2, y: 100, z: -57.8 }, turn: { op: "rotate", axis: "x", angle: -90 } }
};
const POINT: Record<string, SolidFeature[]> = {
  "z1": [], "z-1": [{ op: "rotate", axis: "x", angle: 180 }], "x1": [{ op: "rotate", axis: "y", angle: 90 }], "x-1": [{ op: "rotate", axis: "y", angle: -90 }],
  "y1": [{ op: "rotate", axis: "x", angle: -90 }], "y-1": [{ op: "rotate", axis: "x", angle: 90 }]
};

/** NEMA stepper with its mounting face centred on `at` and the shaft pointing along `sign` × axis. */
function stepper(id: string, size: 17 | 23 | 34, at: P3, axis: Axis, sign: 1 | -1, extra: Partial<Solid> = {}): Solid {
  if (size !== 34) {
    const lib = LIBRARY_STEPPERS[size];
    return solid(id, `موتور ستيبر NEMA ${size}` + BOUGHT, "فولاذ", "#2b2e33", [
      { op: "library", part: lib.part, mode: "new", at: lib.offset }, ...(lib.turn ? [lib.turn] : []), ...POINT[axis + sign], { op: "move", by: pt(at.x, at.y, at.z) }
    ], extra);
  }
  // NEMA 34 from the NEMA ICS 16 frame dimensions (86 flange, Ø73 pilot, Ø14 shaft)
  return solid(id, "موتور ستيبر NEMA 34 (86×98، عمود Ø14)" + BOUGHT, "فولاذ", "#2b2e33", [...nema34(98), ...POINT[axis + sign], { op: "move", by: pt(at.x, at.y, at.z) }], extra);
}

/** Double-acting hydraulic cylinder: barrel (static) and rod (slider) along +axis from `at`. */
function hydraulic(idB: string, idR: string, bore: number, stroke: number, at: P3, axis: Axis, parent: string | undefined, rodParent?: string): Solid[] {
  // ISO 6020-2 tie-rod cylinder with ISO 3320 bore and rod
  const c = tieRodCylinder(bore, stroke), [real] = isoBore(bore);
  const place: SolidFeature[] = [...ALONG_X[axis], { op: "move", by: pt(at.x, at.y, at.z) }];
  return [
    solid(idB, `أسطوانة هيدروليك ISO 6020-2 Ø${real}/${c.rod} شوط ${r1(stroke)}` + BOUGHT, "فولاذ", "#3b5f8a", [...c.barrel, ...place], parent ? { parent } : {}),
    solid(idR, `ذراع المكبس Ø${c.rod} (كروم صلب)` + BOUGHT, "فولاذ", "#c9ced4", [{ op: "cylinder", mode: "new", r: r1(c.rod / 2), h: r1(stroke + real * 0.6), at: pt(c.rodStart, 0, 0), rotate: { x: 0, y: 90, z: 0 } }, ...place],
      { parent: rodParent ?? idB, joint: { type: "slider", axis, min: 0, max: r1(stroke), speed: 4 } })
  ];
}

/** Electrical cabinet with a touch screen facing -y. */
function controlCabinet(id: string, at: P3, w: number, d: number, h: number, parent?: string): Solid {
  return solid(id, "خزانة الكهرباء والتحكم (PLC + شاشة لمس)", "فولاذ", "#d9dde2", [
    box(at, w, d, h), box(pt(at.x, at.y - d / 2, at.z + h * 0.55), w * 0.62, 6, h * 0.3),
    box(pt(at.x, at.y - d / 2 - 2, at.z + h * 0.58), w * 0.55, 4, h * 0.24, "cut"),
    cyl(18, 14, pt(at.x - w * 0.3, at.y - d / 2 - 10, at.z + h * 0.3), "y"), cyl(14, 14, pt(at.x, at.y - d / 2 - 10, at.z + h * 0.3), "y"), cyl(14, 14, pt(at.x + w * 0.3, at.y - d / 2 - 10, at.z + h * 0.3), "y"),
    ...ring(6, i => [box(pt(at.x + w / 2, at.y - d * 0.3 + i * d * 0.12, at.z + h * 0.15), 4, d * 0.06, h * 0.25)])
  ], parent ? { parent } : {});
}

/** A part from the standards tables (exact table dimensions), turned and moved into place. */
function stdPart(id: string, stdId: string, params: Record<string, string | number>, at: P3, turn: SolidFeature[] = [], extra: Partial<Solid> = {}): Solid {
  const s = standardSolid(id, stdId, params);
  return { ...s, ...extra, features: [...s.features, ...turn, { op: "move", by: pt(at.x, at.y, at.z) }] };
}

const rot = (axis: Axis, angle: number): SolidFeature => ({ op: "rotate", axis, angle });
/** Turns a part built along +X so it runs along `axis`. */
const ALONG_X: Record<Axis, SolidFeature[]> = { x: [], y: [rot("z", 90)], z: [rot("y", -90)] };
/** Turns a part built along +Z so it runs along `axis`. */
const ALONG_Z: Record<Axis, SolidFeature[]> = { x: [rot("y", 90)], y: [rot("x", -90)], z: [] };

/** Aluminium T-slot profile (standards table) from `start` (centre of its section) along +axis. */
function aluMember(id: string, size: number, L: number, start: P3, axis: Axis, extra: Partial<Solid> = {}): Solid {
  const code = size >= 80 ? "8080" : size >= 40 ? "4040" : size >= 30 ? "3030" : "2020";
  return stdPart(id, "alu-tslot", { size: code, l: r1(L) }, start, ALONG_Z[axis], { color: "#b8bec6", ...extra });
}

/** HIWIN HGR rail from `start` along +axis; `up` turns its top face (default +Z). */
function railPart(id: string, size: number, L: number, start: P3, axis: Axis, up: SolidFeature[] = [], extra: Partial<Solid> = {}): Solid {
  const s = railSize(size);
  return solid(id, `سكة خطية HIWIN HGR${s}R طول ${r1(L)}` + BOUGHT, "فولاذ", "#8c939c", [...hgrRail(s, L), ...ALONG_X[axis], ...up, { op: "move", by: pt(start.x, start.y, start.z) }], extra);
}

/** HIWIN HGH..CA block centred on `at` (rail bottom level), riding along `axis`. */
function blockPart(id: string, size: number, at: P3, axis: Axis, up: SolidFeature[] = [], extra: Partial<Solid> = {}): Solid {
  const s = railSize(size);
  return solid(id, `عربة سكة HIWIN HGH${s}CA` + BOUGHT, "فولاذ", "#5a6069", [...hghBlock(s), ...ALONG_X[axis], ...up, { op: "move", by: pt(at.x, at.y, at.z) }], extra);
}

// ===================================================================================================
// Machines
// ===================================================================================================

function printer3d(p: Params, id: (n: string) => string): Solid[] {
  const X = p.x, Y = p.y, Z = p.z, s = Math.max(X, Y, Z) > 700 ? 80 : 40, big = s === 80;
  const W = X + 2 * s + 220, D = Y + 2 * s + 220, base = big ? 320 : 220, H = Z + 480 + s + base;
  const px = W / 2 - s / 2, py = D / 2 - s / 2;
  const frame = id("frame"), gantry = id("gantry"), head = id("head"), bed = id("bed");
  // frame from real T-slot profiles (one part per cut length), standing on M16 levelling feet
  const solids: Solid[] = [solid(frame, "أقدام تسوية M16 مع قاعدة Ø60 (4)" + BOUGHT, "فولاذ", "#2b2e33", [-1, 1].flatMap(sx => [-1, 1].flatMap(sy => [cyl(30, 12, pt(sx * px, sy * py, 0)), cyl(8, 48, pt(sx * px, sy * py, 12))])))];
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy], i) => solids.push(aluMember(id("post" + i), s, H - 60, pt(sx * px, sy * py, 60), "z", { parent: frame })));
  [s / 2 + 60, base, H - s / 2].forEach((z, j) => {
    for (const sy of [-1, 1]) solids.push(aluMember(id(`bx${j}${sy}`), s, W - 2 * s, pt(-px + s / 2, sy * py, z), "x", { parent: frame }));
    for (const sx of [-1, 1]) solids.push(aluMember(id(`by${j}${sx}`), s, D - 2 * s, pt(sx * px, -py + s / 2, z), "y", { parent: frame }));
  });
  // base bay panels and cabinet
  solids.push(solid(id("panels"), "ألواح القاعدة (صاج)", "فولاذ", "#30343a", [
    box(pt(0, 0, 60), W - 2 * s, D - 2 * s, 3), box(pt(0, -D / 2 + 2, 60), W - 2 * s, 3, base - 100), box(pt(0, D / 2 - 2, 60), W - 2 * s, 3, base - 100),
    box(pt(-W / 2 + 2, 0, 60), 3, D - 2 * s, base - 100), box(pt(W / 2 - 2, 0, 60), 3, D - 2 * s, base - 100),
    box(pt(0, 0, base + s / 2), W - 2 * s, D - 2 * s, 4), ...ring(8, i => [box(pt(-W * 0.3 + i * 30, -D / 2, 60 + (base - 100) * 0.2), 12, 8, (base - 100) * 0.6, "cut")])
  ], { parent: frame }));
  solids.push(controlCabinet(id("screen"), pt(W / 2 - 220, -D / 2 - 40, base + s / 2 + 10), 260, 50, 200, frame));

  // Y axis: rails on the top beams, gantry rides on them
  const top = H, rail = big ? 25 : 15, blockH = HGH[rail].H;
  for (const sx of [-1, 1]) solids.push(railPart(id("yrail" + sx), rail, D - 2 * s, pt(sx * px, -py + s / 2, top), "y", [], { parent: frame }));
  const gz = top + blockH, y0 = -Y / 2;
  solids.push(solid(gantry, "ألواح جسر المحور X (يتحرك على Y)", "ألمنيوم", "#9ea6b0", [
    ...[-1, 1].map(sx => box(pt(sx * px, y0, gz), s + 40, s + 60, 12))
  ], { parent: frame, joint: { type: "slider", axis: "y", min: 0, max: r1(Y), speed: 5 } }));
  for (const sx of [-1, 1]) solids.push(blockPart(id("yblock" + sx), rail, pt(sx * px, y0, top), "y", [], { parent: gantry }));
  solids.push(aluMember(id("xbeam"), s, 2 * px, pt(-px, y0, gz + 12 + s / 2), "x", { parent: gantry }));
  solids.push(stepper(id("ymotor-l"), big ? 34 : 23, pt(-px, -py - s / 2, top + 40), "y", 1, { parent: frame }));
  solids.push(stepper(id("ymotor-r"), big ? 34 : 23, pt(px, -py - s / 2, top + 40), "y", 1, { parent: frame }));
  solids.push(solid(id("ybelts"), "سيور توقيت GT2 للمحور Y (2)" + BOUGHT, "مطاط", "#1a1a1a", [-1, 1].map(sx => box(pt(sx * (px - s / 2 - 12), 0, top + 30), 6, D - 2 * s, big ? 15 : 9)), { parent: frame }));

  // X axis: rail on the gantry front, print head slides on it
  const beamZ = gz + 12, front = y0 - s / 2 - blockH;
  // X rail on the beam's front face (its top facing −Y), the head rides on its block
  solids.push(railPart(id("xrail"), rail, 2 * px - s, pt(-px + s / 2, y0 - s / 2, beamZ + s / 2), "x", [rot("x", 90)], { parent: gantry }));
  solids.push(stepper(id("xmotor"), big ? 23 : 17, pt(-px + s, front - 10, beamZ + s + 20), "z", -1, { parent: gantry }));
  const hx = -X / 2, plateY = front - 6, nozzleZ = beamZ - 120;
  solids.push(solid(head, "رأس الطباعة (عربة المحور X)", "ألمنيوم", "#c48a2c", [
    box(pt(hx, plateY, nozzleZ + 40), 110, 12, s + 160), box(pt(hx, plateY - 40, nozzleZ + 60), 70, 70, 40),
    cyl(14, 60, pt(hx, plateY - 40, nozzleZ + 100)), ...ring(6, i => [cyl(18, 2, pt(hx, plateY - 40, nozzleZ + 104 + i * 9))]),
    box(pt(hx + 45, plateY - 40, nozzleZ + 40), 12, 40, 40)
  ], { parent: gantry, joint: { type: "slider", axis: "x", min: 0, max: r1(X), speed: 9 } }));
  solids.push(blockPart(id("xblock"), rail, pt(hx, y0 - s / 2, beamZ + s / 2), "x", [rot("x", 90)], { parent: head }));
  solids.push(solid(id("hotend"), "بلوك التسخين والنوزل", "نحاس", "#c98f3b", [box(pt(hx, plateY - 40, nozzleZ + 8), 26, 26, 14), cyl(4, 14, pt(hx, plateY - 40, nozzleZ + 22)), cone(1, 5, 8, pt(hx, plateY - 40, nozzleZ))], { parent: head }));
  solids.push(stepper(id("extruder"), 17, pt(hx, plateY - 40, nozzleZ + 160), "z", -1, { parent: head, name: "موتور الإكسترودر NEMA 17" + BOUGHT }));

  // Z axis: four lead screws lift the bed
  const zs = [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const, sxp = X / 2 + 60, syp = Y / 2 + 60, low = base + s;
  zs.forEach(([sx, sy], i) => {
    solids.push(solid(id("zscrew" + i), "عمود مسنن شبه منحرف Tr16×4 DIN 103 للمحور Z" + BOUGHT, "فولاذ", "#a7adb5", [cyl(8, H - s - low - 40, pt(sx * sxp, sy * syp, low)), cyl(6, 10, pt(sx * sxp, sy * syp, H - s - 40))], { parent: frame, joint: { type: "revolute", axis: "z", origin: pt(sx * sxp, sy * syp, 0), speed: 30 } }));
    solids.push(stepper(id("zmotor" + i), big ? 23 : 17, pt(sx * sxp, sy * syp, low - 4), "z", 1, { parent: frame }));
  });
  // top support bearings of the lead screws (screw ends turned down to Ø12)
  zs.forEach(([sx, sy], i) => solids.push(stdPart(id("zbrg" + i), "iso15", { code: "6201", seal: "2Z (معدن)" }, pt(sx * sxp, sy * syp, H - s - 30 - 10), [], { parent: frame })));
  solids.push(solid(id("zrods"), "قضبان توجيه Z Ø20 h6 مقسّاة (Cf53) (4)" + BOUGHT, "فولاذ", "#9aa1aa", zs.map(([sx, sy]) => cyl(10, H - s - low - 30, pt(sx * (sxp - 40), sy * syp, low))), { parent: frame }));
  const bedTop = nozzleZ - 1;
  solids.push(solid(bed, "حامل السرير", "ألمنيوم", "#8f98a3", [
    ...zs.map(([sx, sy]) => box(pt(sx * (sxp - 20), sy * syp, bedTop - 22 - s), 90, 60, s)),
    box(pt(0, 0, bedTop - 22), X + 40, Y + 40, 12)
  ], { parent: frame, joint: { type: "slider", axis: "z", min: r1(-Z), max: 0, speed: 2 } }));
  for (const sy of [-1, 1]) solids.push(aluMember(id("bedbeam" + sy), s, 2 * sxp, pt(-sxp, sy * (Y / 2 + 20), bedTop - 22 - s / 2), "x", { parent: bed }));
  solids.push(solid(id("heater"), "سخان السيليكون تحت السرير", "مطاط", "#b0362f", [box(pt(0, 0, bedTop - 10), X, Y, 2)], { parent: bed }));
  solids.push(solid(id("plate"), "لوح الطباعة PEI", "ألمنيوم", "#d4a94a", [box(pt(0, 0, bedTop - 8), X + 20, Y + 20, 7)], { parent: bed }));

  // filament
  solids.push(solid(id("spoolarm"), "حامل بكرة الفلمنت", "فولاذ", "#555b63", [box(pt(W / 2 + 20, 0, H * 0.6), 40, 60, 12), cyl(15, 160, pt(W / 2 + 10, 0, H * 0.6 + 120), "x")], { parent: frame }));
  solids.push(solid(id("spool"), "بكرة فلمنت " + (big ? "5" : "1") + " كغ", "بلاستيك ABS", "#2e7d5b", [tube(big ? 180 : 100, 26, 90, pt(W / 2 + 50, 0, H * 0.6 + 120), "x")], { parent: id("spoolarm"), joint: { type: "revolute", axis: "x", origin: pt(0, 0, H * 0.6 + 120), speed: 2 } }));
  if (p.enclosure) solids.push(solid(id("doors"), "أبواب وغطاء (بولي كربونات)", "بولي كربونات", "#9fc6e0", [
    box(pt(0, -D / 2 - 4, base + s), W - 2 * s, 6, H - base - 2 * s), box(pt(0, D / 2 + 4, base + s), W - 2 * s, 6, H - base - 2 * s),
    box(pt(-W / 2 - 4, 0, base + s), 6, D - 2 * s, H - base - 2 * s), box(pt(W / 2 + 4, 0, base + s), 6, D - 2 * s, H - base - 2 * s)
  ], { parent: frame, hidden: true }));
  return solids;
}

function cncRouter(p: Params, id: (n: string) => string): Solid[] {
  const X = p.x, Y = p.y, W = X + 300, D = Y + 200, T = 850, bz = T + 60, frame = id("frame"), gantry = id("gantry"), car = id("car"), spindle = id("spindle");
  // welded table from real EN 10219 box sections (100×100×4), under a 40 mm steel top
  const solids: Solid[] = [solid(frame, "سطح الطاولة (صاج فولاذ S235 سماكة 40)", "فولاذ", "#3e4b5c", [box(pt(0, 0, T), W, D, 40)])];
  const rhs = { size: "100×100×4", grade: "S235JRH" }, Lx = r1(W - 220), Ly = r1(D - 220);
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy], i) => solids.push(stdPart(id("leg" + i), "rhs", { ...rhs, l: r1(T) }, pt(sx * (W / 2 - 60), sy * (D / 2 - 60), 0), [], { parent: frame, color: "#3e4b5c" })));
  for (const [i, z] of [[0, T - 50], [1, 200]] as const) for (const sy of [-1, 1]) solids.push(stdPart(id(`rx${i}${sy}`), "rhs", { ...rhs, l: Lx }, pt(-Lx / 2, sy * (D / 2 - 60), z), [{ op: "rotate", axis: "y", angle: 90 }], { parent: frame, color: "#3e4b5c" }));
  for (const sx of [-1, 1]) solids.push(stdPart(id("ry" + sx), "rhs", { ...rhs, l: Ly }, pt(sx * (W / 2 - 60), -Ly / 2, T - 50), [{ op: "rotate", axis: "x", angle: -90 }], { parent: frame, color: "#3e4b5c" }));
  solids.push(solid(id("bed"), "سطح شفط بشقوق T", "ألمنيوم", "#a9b0b8", [box(pt(0, 0, T + 40), X + 60, Y + 60, 40), ...ring(Math.min(30, Math.round(Y / 60)), i => [box(pt(0, -Y / 2 + 30 + i * 60, T + 70), X + 60, 14, 12, "cut")])], { parent: frame }));
  for (const sy of [-1, 1]) solids.push(railPart(id("xrail" + sy), 25, W - 40, pt(-(W - 40) / 2, sy * (D / 2 - 60), T + 40), "x", [], { parent: frame }));
  solids.push(solid(id("rack"), "جريدة مسننة (Rack) M1.5 (2)" + BOUGHT, "فولاذ", "#6f7680", [-1, 1].map(sy => box(pt(0, sy * (D / 2 - 15), T + 20), W - 40, 20, 20)), { parent: frame }));
  const gTop = bz + 380;
  solids.push(solid(gantry, "الجسر (Gantry)", "ألمنيوم", "#c7ccd2", [
    ...[-1, 1].map(sy => box(pt(-X / 2, sy * (D / 2 - 60), T + 40 + HGH[25].H), 180, 120, gTop - T - 40 - HGH[25].H)),
    box(pt(-X / 2, 0, gTop - 200), 200, D, 200), box(pt(-X / 2 - 100, 0, gTop - 200), 4, D - 120, 120, "cut")
  ], { parent: frame, joint: { type: "slider", axis: "x", min: 0, max: r1(X), speed: 3 } }));
  for (const sy of [-1, 1]) for (const dx of [-50, 50]) solids.push(blockPart(id(`xblk${sy}${dx}`), 25, pt(-X / 2 + dx, sy * (D / 2 - 60), T + 40), "x", [], { parent: gantry }));
  // Y rails on the beam's front face (tops facing −X), the carriage rides on four blocks
  const yL = Math.min(D - 160, Y + 400);
  for (const z of [gTop - 160, gTop - 40]) solids.push(railPart(id("yrail" + z), 20, yL, pt(-X / 2 - 100, -yL / 2, z), "y", [rot("y", -90)], { parent: gantry }));
  for (const sy of [-1, 1].map(v => v * 50)) for (const z of [gTop - 160, gTop - 40]) solids.push(blockPart(id(`yblk${sy}${z}`), 20, pt(-X / 2 - 100, -Y / 2 + sy, z), "y", [rot("y", -90)], { parent: car }));
  for (const sy of [-1, 1]) solids.push(stepper(id("xm" + sy), 34, pt(-X / 2 + 40, sy * (D / 2 + 10), gTop - 260), "z", -1, { parent: gantry }));
  solids.push(solid(car, "عربة المحور Y", "ألمنيوم", "#b1b8c0", [box(pt(-X / 2 - 100 - HGH[20].H - 15, -Y / 2, gTop - 260), 30, 220, 300)], { parent: gantry, joint: { type: "slider", axis: "y", min: 0, max: r1(Y), speed: 7 } }));
  solids.push(solid(id("zplate"), "صفيحة المحور Z", "ألمنيوم", "#9aa2ab", [box(pt(-X / 2 - 160 - HGH[20].H, -Y / 2, bz + 60), 30, 180, 320)], { parent: car, joint: { type: "slider", axis: "z", min: -120, max: 0, speed: 10 } }));
  solids.push(solid(spindle, `سبندل ${p.kw} kW تبريد مائي` + BOUGHT, "فولاذ", "#e9ecef", [cyl(p.kw > 4 ? 50 : 40, 230, pt(-X / 2 - 230 - HGH[20].H, -Y / 2, bz + 120)), cyl(14, 40, pt(-X / 2 - 230 - HGH[20].H, -Y / 2, bz + 80)), cone(3, 6, 30, pt(-X / 2 - 230 - HGH[20].H, -Y / 2, bz + 50))],
    { parent: id("zplate"), joint: { type: "revolute", axis: "z", origin: pt(-X / 2 - 230 - HGH[20].H, -Y / 2, 0), speed: 300 } }));
  solids.push(controlCabinet(id("cab"), pt(W / 2 + 600, D / 2, 0), 600, 400, 1600));
  return solids;
}

function chairFeatures(k: number): SolidFeature[] {
  const f: SolidFeature[] = [
    box(pt(0, 0, 420 * k), 440 * k, 420 * k, 22 * k), box(pt(0, 0, 424 * k), 400 * k, 380 * k, 20 * k, "cut"),
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => cone(24 * k, 18 * k, 432 * k, pt(sx * 195 * k, sy * 185 * k, 0))),
    box(pt(0, 200 * k, 430 * k), 420 * k, 14 * k, 430 * k, "add", { x: -10, y: 0, z: 0 }),
    ...ring(5, i => [box(pt(-120 * k + i * 60 * k, 200 * k, 600 * k), 30 * k, 60 * k, 180 * k, "cut")]),
    ...[-1, 1].map(sx => box(pt(sx * 215 * k, 20 * k, 600 * k), 30 * k, 360 * k, 24 * k)),
    ...[-1, 1].map(sx => box(pt(sx * 215 * k, -150 * k, 430 * k), 24 * k, 24 * k, 180 * k))
  ];
  return f;
}

function injection(p: Params, id: (n: string) => string): Solid[] {
  const T = p.tons, P = r1(420 + T * 1.1), tP = r1(P * 0.22), tie = r1(22 + T * 0.055), stroke = r1(P * 0.75);
  const product = p.product, pd = product === 0 ? 560 : product === 1 ? 360 : 420;
  const k = Math.min(1, (P - 2.6 * tie - 120) / 860);
  const mh = r1(pd * k * 0.5 + 140), hb = 820, zc = r1(hb + P / 2 + 40);
  const xFix = 0, xMove = -2 * mh - tP, xRear = xMove - stroke - 260 - tP;
  const Dscrew = r1(28 + T * 0.055), Lb = r1(Dscrew * 20), od = r1(Dscrew * 2.3), bx = tP + 120;
  const base = id("base"), fixed = id("fixed"), moving = id("moving"), rear = id("rear"), core = id("core");
  const solids: Solid[] = [];
  const x0 = xRear - 400, x1 = bx + Lb + 900, L = x1 - x0;
  solids.push(solid(base, "قاعدة الآلة الملحومة مع خزان الزيت", "فولاذ", "#2f6b8f", [
    box(pt((x0 + x1) / 2, 0, 0), L, P + 300, hb), ...ring(5, i => [box(pt(x0 + L * (0.1 + i * 0.18), -(P + 300) / 2, 120), L * 0.12, 8, hb - 260, "cut")]),
    box(pt(xMove / 2 + xRear / 2, 0, hb - 40), xFix - xRear + tP + 200, P * 0.6, 40, "cut")
  ]));
  const plat = (x: number, name: string, solidId: string, extra: Partial<Solid>, hole = true) => {
    const f: SolidFeature[] = [box(pt(x + tP / 2, 0, zc - P / 2), tP, P, P), ...[-1, 1].flatMap(sy => [-1, 1].map(sz => cyl(tie * 1.05, tP + 2, pt(x - 1, sy * (P / 2 - tie * 1.6), zc + sz * (P / 2 - tie * 1.6)), "x", "cut")))];
    if (hole) f.push(cyl(P * 0.08, tP + 2, pt(x - 1, 0, zc), "x", "cut"));
    f.push(...[-1, 1].map(sy => box(pt(x + tP / 2, sy * (P / 2 + 30), hb), tP * 0.8, 60, zc - P / 2 - hb + 40)));
    return solid(solidId, name, "حديد صب", "#3b7fa8", f, extra);
  };
  solids.push(plat(xFix, "اللوح الثابت", fixed, { parent: base }));
  solids.push(plat(xRear, "اللوح الخلفي (لوح الأسطوانة)", rear, { parent: base }, false));
  solids.push(plat(xMove, "اللوح المتحرك", moving, { parent: base, joint: { type: "slider", axis: "x", min: r1(-stroke), max: 0, speed: 3 } }));
  // four tie bars from EN 10060 round bar (hardened and chromed), locked by tie-bar nuts on both ends
  const tieL = r1(tP * 2 + (xFix - xRear) + 160);
  [-1, 1].flatMap(sy => [-1, 1].map(sz => [sy, sz])).forEach(([sy, sz], i) => solids.push(stdPart(id("tie" + i), "round", { d: r1(tie * 2), l: tieL }, pt(xRear - 80, sy * (P / 2 - tie * 1.6), zc + sz * (P / 2 - tie * 1.6)), ALONG_Z.x, { parent: base, name: `عمود ربط Ø${r1(tie * 2)} من حديد مدوّر EN 10060 (42CrMo4 مكروم) طول ${tieL}` })));
  solids.push(solid(id("tienuts"), "صواميل أعمدة الربط (8)" + BOUGHT, "فولاذ", "#7d848c", [-1, 1].flatMap(sy => [-1, 1].flatMap(sz => {
    const y = sy * (P / 2 - tie * 1.6), z = zc + sz * (P / 2 - tie * 1.6);
    return [{ op: "extrude", mode: "add", h: 70, profile: { kind: "polygon", sides: 6, r: r1(tie * 1.7) }, at: pt(xRear - 80, y, z), rotate: { x: 0, y: 90, z: 0 } } as SolidFeature,
      { op: "extrude", mode: "add", h: 70, profile: { kind: "polygon", sides: 6, r: r1(tie * 1.7) }, at: pt(xFix + tP + 10, y, z), rotate: { x: 0, y: 90, z: 0 } } as SolidFeature];
  })), { parent: base }));
  // clamp cylinder through the rear platen pushes the moving platen
  const bore = r1(Math.sqrt(T * 9810 / (Math.PI / 4 * 16)) * 1.1);
  solids.push(solid(id("clampcyl"), `أسطوانة الإغلاق الهيدروليكية Ø${r1(bore)}` + BOUGHT, "فولاذ", "#2c5878", [cyl(bore * 0.62, stroke + 200, pt(xRear - stroke - 120, 0, zc), "x"), cyl(bore * 0.72, 60, pt(xRear - stroke - 160, 0, zc), "x")], { parent: rear }));
  solids.push(solid(id("ram"), "ذراع الإغلاق (Ram)", "فولاذ", "#c9ced4", [cyl(bore * 0.45, stroke + 260 + 40, pt(xMove - stroke - 260, 0, zc), "x")], { parent: moving }));
  // mould
  const mw = P - 2.6 * tie - 40;
  // mould standard parts: ISO 8017 guide pillars in ISO 8018 bushes, locating ring Ø100, ISO 6751 ejector pins
  const gd = guidePillar(mw), go = mw / 2 - gd * 1.6, ep = ejectorPin(pd * k), corners = [-1, 1].flatMap(sy => [-1, 1].map(sz => [sy * go, zc + sz * go] as const));
  const pins = [-1, 0, 1].flatMap(i => [-1, 1].map(j => [i * mw * 0.22, zc + j * mw * 0.18] as const));
  solids.push(solid(id("cavity"), "نصف القالب الثابت (Cavity)", "فولاذ عدة", "#8a6e4b", [
    box(pt(xFix - mh / 2, 0, zc - mw / 2), mh, mw, mw), box(pt(xFix - mh - 1, 0, zc - pd * k * 0.75), pd * k * 0.9, mw * 0.75, pd * k * 1.5, "cut"),
    cyl(30, 60, pt(xFix - 30, 0, zc), "x"), ...[-1, 1].map(sz => cyl(8, mh, pt(xFix - mh, mw / 2 - 30, zc + sz * (mw / 2 - 40)), "x", "cut")),
    ...corners.map(([y, z]) => cyl(gd * 0.75, mh * 0.85, pt(xFix - mh - 1, y, z), "x", "cut"))
  ], { parent: fixed }));
  solids.push(solid(id("bushes"), `جلب توجيه ISO 8018 Ø${gd} (4)` + BOUGHT, "فولاذ", "#d6b46a", corners.map(([y, z]) => tube(gd * 0.75, gd / 2, mh * 0.85, pt(xFix - mh, y, z), "x")), { parent: id("cavity") }));
  solids.push(solid(id("locring"), "حلقة تمركز Ø100 (ISO 10907-1)" + BOUGHT, "فولاذ", "#3a3f46", [tube(50, 18, 12, pt(xFix, 0, zc), "x")], { parent: id("cavity") }));
  solids.push(solid(core, "نصف القالب المتحرك (Core)", "فولاذ عدة", "#a07f55", [
    box(pt(xMove + tP + mh / 2, 0, zc - mw / 2), mh, mw, mw),
    ...pins.map(([y, z]) => cyl(ep / 2 + 0.02, mh + 2, pt(xMove + tP - 1, y, z), "x", "cut"))
  ], { parent: moving }));
  solids.push(solid(id("pillars"), `أعمدة توجيه القالب ISO 8017 Ø${gd} (4)` + BOUGHT, "فولاذ", "#d7dbe0", corners.map(([y, z]) => cyl(gd / 2, mh * 1.6, pt(xMove + tP + mh * 0.2, y, z), "x")), { parent: core }));
  solids.push(solid(id("ejectors"), `دبابيس قذف ISO 6751 Ø${ep} (${pins.length})` + BOUGHT, "فولاذ", "#9aa1aa", pins.map(([y, z]) => cyl(ep / 2, mh, pt(xMove + tP, y, z), "x")), { parent: core }));
  const productF: SolidFeature[] = product === 0
    ? [...chairFeatures(k), { op: "rotate", axis: "z", angle: -90 }, { op: "move", by: pt(xFix - mh, 0, zc - 430 * k) }]
    : product === 1
      ? [{ op: "revolve", points: [{ x: 0, y: 0 }, { x: 150 * k, y: 0 }, { x: 180 * k, y: 360 * k }, { x: 172 * k, y: 360 * k }, { x: 143 * k, y: 6 * k }, { x: 0, y: 6 * k }].map(q => ({ x: r1(q.x), y: r1(q.y) })), mode: "new" }, { op: "rotate", axis: "y", angle: 90 }, { op: "move", by: pt(xFix - mh - 200 * k, 0, zc) }]
      : [box(pt(0, 0, 0), 600 * k, 400 * k, 300 * k), { op: "shell", t: r1(4 * Math.max(1, k * 1.5)) }, { op: "rotate", axis: "y", angle: -90 }, { op: "move", by: pt(xFix - mh - 150 * k, 0, zc) }];
  solids.push(solid(id("part"), product === 0 ? "المنتج: كرسي بلاستيك (PP)" : product === 1 ? "المنتج: سطل بلاستيك (PP)" : "المنتج: صندوق خضرة (HDPE)", "بولي بروبيلين", product === 0 ? "#e8e4d8" : "#2f8f5b", productF, { parent: core }));
  // injection unit
  solids.push(solid(id("barrel"), `السبطانة Ø${Dscrew} L/D 20`, "فولاذ", "#7d858f", [cyl(od / 2, Lb, pt(bx, 0, zc), "x"), cone(od / 4, od / 2, 80, pt(bx - 80, 0, zc), "x"), cyl(od / 6, tP + 120, pt(xFix + 2, 0, zc), "x")], { parent: base }));
  solids.push(solid(id("heaters"), "أطواق التسخين (6)" + BOUGHT, "فولاذ", "#b5532d", ring(6, i => [tube(od / 2 + 18, od / 2, Lb / 8, pt(bx + 40 + i * Lb / 7, 0, zc), "x")]), { parent: id("barrel") }));
  solids.push(solid(id("screw"), "حلزون الحقن (بريمة)", "فولاذ", "#c3c9cf", [cyl(Dscrew / 2, 120, pt(bx + Lb, 0, zc), "x"), ...ring(10, i => [cyl(Dscrew * 0.62, 6, pt(bx + Lb + 10 + i * 10, 0, zc), "x")])], { parent: id("barrel"), joint: { type: "revolute", axis: "x", origin: pt(0, 0, zc), speed: 40 } }));
  const hopX = bx + Lb * 0.82;
  solids.push(solid(id("hopper"), "قمع المواد (Hopper) مع مجفف", "ستانلس", "#d7dbe0", [
    { op: "revolve", points: [{ x: od * 0.25, y: 0 }, { x: od * 0.25, y: 60 }, { x: od * 1.6, y: 360 }, { x: od * 1.6, y: 620 }, { x: od * 1.6 - 3, y: 620 }, { x: od * 1.6 - 3, y: 362 }, { x: od * 0.25 - 3, y: 62 }, { x: od * 0.25 - 3, y: 0 }].map(q => ({ x: r1(q.x), y: r1(q.y) })), mode: "new", at: pt(hopX, 0, zc + od / 2) }
  ], { parent: id("barrel") }));
  solids.push(solid(id("drive"), "وحدة الحقن (أسطوانات الحقن + موتور البريمة الهيدروليكي)", "حديد صب", "#3b7fa8", [
    box(pt(bx + Lb + 260, 0, zc - P * 0.3), 420, P * 0.6, P * 0.6), cyl(od * 0.7, 300, pt(bx + Lb + 470, 0, zc), "x"),
    ...[-1, 1].map(sy => cyl(od * 0.35, Lb * 0.5, pt(bx + Lb * 0.4, sy * od * 1.4, zc), "x"))
  ], { parent: base }));
  // power pack and controls
  solids.push(solid(id("pump"), "مضخة هيدروليك متغيرة + سيرفو موتور" + BOUGHT, "فولاذ", "#556270", [box(pt(xRear + 300, P / 2 + 60, hb), 600, 260, 360), cyl(140, 450, pt(xRear + 600, P / 2 + 190, hb + 180), "x")], { parent: base }));
  solids.push(solid(id("guard"), "حاجز الأمان الخلفي", "فولاذ", "#f0b429", [box(pt((xRear + xFix + tP) / 2, P / 2 + 120, hb), xFix + tP - xRear, 12, P + 160), box(pt((xRear + xFix + tP) / 2, P / 2 + 120, hb + 140), (xFix + tP - xRear) * 0.85, 14, P - 120, "cut")], { parent: base }));
  solids.push(solid(id("door"), "باب الأمان الأمامي (شفاف، ينزلق)", "بولي كربونات", "#9fc6e0", [box(pt(xMove - stroke / 2, -P / 2 - 140, hb), stroke + 200, 10, P + 160)], { parent: base, hidden: true }));
  solids.push(controlCabinet(id("panel"), pt(bx + 200, -P / 2 - 260, 0), 520, 220, 1700, base));
  return solids;
}

function tireBuilder(p: Params, id: (n: string) => string): Solid[] {
  const rim = p.rim * 25.4, Dd = r1(rim + 40), w = p.width, az = 1150, base = id("base"), drum = id("drum"), shaft = id("shaft");
  const solids: Solid[] = [];
  solids.push(solid(base, "قاعدة الآلة", "فولاذ", "#2e4e6e", [box(pt(0, 0, 0), w * 4 + 1400, 900, 120), box(pt(-w * 2 - 450, 0, 120), 600, 700, az - 120 - 260)]));
  solids.push(solid(id("head"), "رأس القيادة (علبة سرعة + سيرفو)", "حديد صب", "#3b6a95", [box(pt(-w * 2 - 450, 0, az - 260), 600, 600, 520), cyl(160, 300, pt(-w * 2 - 750, 0, az + 0), "x")], { parent: base }));
  solids.push(solid(shaft, "العمود الرئيسي", "فولاذ", "#bfc5cc", [cyl(55, w * 2 + 300, pt(-w * 2 - 150, 0, az), "x")], { parent: base, joint: { type: "revolute", axis: "x", origin: pt(0, 0, az), speed: 20 } }));
  // shaft ends turned to Ø55 and carried in two deep-groove bearings (head and tailstock)
  for (const [i, x] of [[0, -w * 2 - 140], [1, w * 2 + 120]] as const) solids.push(stdPart(id("brg" + i), "iso15", { code: "6211", seal: "2RS (مطاط)" }, pt(x, 0, az), ALONG_Z.x, { parent: base }));
  solids.push(solid(drum, `أسطوانة البناء (Drum) ${p.rim}"`, "فولاذ", "#d0d4d9", [
    tube(Dd / 2, Dd / 2 - 25, w * 1.6, pt(-w * 0.8, 0, az), "x"),
    ...ring(6, (_, a) => [box(pt(-w * 0.8 + 0.01, 0, 0), w * 1.6, 12, Dd / 2 - 30, "add", { x: a, y: 0, z: 0 })]).map(f => ({ ...f, at: pt(0, 0, az), rotate: { x: (f as { rotate?: P3 }).rotate?.x ?? 0, y: 0, z: 0 } }) as SolidFeature),
    tube(70, 55, w * 1.6, pt(-w * 0.8, 0, az), "x")
  ], { parent: shaft }));
  const section = w * 0.55, outR = Dd / 2 + section * 1.05;
  solids.push(solid(id("green"), "الإطار الأخضر (قبل الطبخ)", "مطاط", "#202020", [
    { op: "revolve", points: [{ x: Dd / 2, y: -w / 2 }, { x: Dd / 2 + section * 0.35, y: -w / 2 - 8 }, { x: outR, y: -w * 0.42 }, { x: outR, y: w * 0.42 }, { x: Dd / 2 + section * 0.35, y: w / 2 + 8 }, { x: Dd / 2, y: w / 2 }].map(q => ({ x: r1(q.x), y: r1(q.y) })), mode: "new" },
    ...ring(36, (_, a) => [box(pt(r1(outR * Math.cos(a * Math.PI / 180)), r1(outR * Math.sin(a * Math.PI / 180)), -w * 0.42), 10, 22, w * 0.84, "cut", { x: 0, y: 0, z: a })]),
    { op: "rotate", axis: "y", angle: 90 }, { op: "move", by: pt(0, 0, az) }
  ], { parent: drum }));
  for (const s of [-1, 1]) solids.push(solid(id("bead" + s), "حامل الطوق المعدني (Bead Setter)", "ألمنيوم", "#c58a2b", [tube(Dd / 2 + 60, Dd / 2 + 5, 30, pt(s * (w * 0.8 + 200), 0, az), "x"), box(pt(s * (w * 0.8 + 215), 0, 120), 60, 200, az - 120 - Dd / 2 - 60)],
    { parent: base, joint: { type: "slider", axis: "x", min: s < 0 ? 0 : -160, max: s < 0 ? 160 : 0, speed: 3, phase: s < 0 ? 0 : 180 } }));
  solids.push(solid(id("tail"), "الكتف الخلفي (Tailstock)", "حديد صب", "#3b6a95", [box(pt(w * 2 + 450, 0, 120), 300, 500, az - 120 + 120), cyl(70, 200, pt(w * 2 + 250, 0, az), "x")], { parent: base }));
  // servicer with ply rolls feeding the drum
  const sy = -Dd / 2 - 900;
  solids.push(solid(id("server"), "مُغذّي الطبقات (Servicer)", "فولاذ", "#4d5e70", [
    box(pt(0, sy, 0), w * 2.4, 600, 900), ...ring(3, i => [box(pt(0, sy + 260, 900 + i * 180), w * 2.4, 40, 20, "add", { x: -18, y: 0, z: 0 })])
  ], { parent: base }));
  ["طبقة البطانة الداخلية", "طبقة النسيج (Body ply)", "طبقة المداس (Tread)"].forEach((name, i) => {
    solids.push(solid(id("roll" + i), "لفة " + name, "مطاط", ["#3a3a3a", "#5b4b3a", "#1e1e1e"][i], [tube(260 - i * 30, 90, w * (1.1 + i * 0.1), pt(-w * (0.55 + i * 0.05), sy - 160, 1100 + i * 260), "x")],
      { parent: id("server"), joint: { type: "revolute", axis: "x", origin: pt(0, sy - 160, 1100 + i * 260), speed: 4 } }));
  });
  solids.push(solid(id("stitch"), "رولات الكبس (Stitcher)", "فولاذ", "#9aa1aa", [cyl(60, 40, pt(-30, Dd / 2 + section + 140, az + 60), "x"), cyl(60, 40, pt(-10, Dd / 2 + section + 140, az + 60), "x"), box(pt(-20, Dd / 2 + section + 400, 120), 120, 180, az - 60)],
    { parent: base, joint: { type: "slider", axis: "y", min: -90, max: 0, speed: 4 } }));
  solids.push(controlCabinet(id("cab"), pt(w * 2 + 1100, 600, 0), 600, 400, 1800, base));
  return solids;
}

function tirePress(p: Params, id: (n: string) => string): Solid[] {
  const rim = p.rim * 25.4, OD = r1(rim + 2 * p.width * 0.55 + 20), M = OD + 260, H = M * 0.22, bz = 900, open = r1(M * 0.9), base = id("base"), top = id("top");
  const solids: Solid[] = [];
  solids.push(solid(base, "القاعدة والصحن السفلي (بخار)", "حديد صب", "#3b4f63", [box(pt(0, 0, 0), M + 600, M + 300, bz), cyl(M / 2, 80, pt(0, 0, bz))]));
  solids.push(solid(id("cols"), "أعمدة التوجيه (2)", "فولاذ", "#c9ced4", [-1, 1].map(s => cyl(90, open + 2 * H + 600, pt(s * (M / 2 + 160), 0, bz))), { parent: base }));
  solids.push(solid(id("lmold"), "نصف القالب السفلي (حلقات النقش)", "فولاذ عدة", "#8a6e4b", [tube(M / 2 - 20, rim / 2 + 40, H, pt(0, 0, bz + 80)), ...ring(24, (_, a) => [box(pt(r1((OD / 2 - 6) * Math.cos(a * Math.PI / 180)), r1((OD / 2 - 6) * Math.sin(a * Math.PI / 180)), bz + 80 + H - 20), 14, 30, 21, "cut", { x: 0, y: 0, z: a })])], { parent: base }));
  solids.push(solid(id("bladder"), "الكيس المطاطي ومركز الضغط", "مطاط", "#4a3b31", [cyl(rim / 2 + 20, H * 1.6, pt(0, 0, bz + 80)), cyl(60, H * 2.4, pt(0, 0, bz + 80))], { parent: base }));
  solids.push(solid(top, "العارضة العلوية (تتحرك للأعلى)", "حديد صب", "#3b4f63", [box(pt(0, 0, bz + 80 + 2 * H + 40), M + 600, 400, 300), ...[-1, 1].map(s => tube(130, 92, 320, pt(s * (M / 2 + 160), 0, bz + 80 + 2 * H + 30)))],
    { parent: base, joint: { type: "slider", axis: "z", min: 0, max: open, speed: 2 } }));
  solids.push(solid(id("umold"), "نصف القالب العلوي", "فولاذ عدة", "#a07f55", [tube(M / 2 - 20, rim / 2 + 40, H, pt(0, 0, bz + 80 + H + 20)), cyl(M / 2 - 10, 20, pt(0, 0, bz + 80 + 2 * H + 20))], { parent: top }));
  solids.push(...hydraulic(id("cylL"), id("rodL"), 160, open, pt(-M / 2 - 160, 260, bz - 0), "z", base).map(s => s.id === id("rodL") ? { ...s, joint: { ...s.joint!, max: open, speed: 2 } } : s));
  solids.push(solid(id("tire"), `إطار ${p.width}/${Math.round(p.aspect)} R${p.rim}`, "مطاط", "#1b1b1b", [
    { op: "revolve", points: [{ x: rim / 2, y: 0 }, { x: rim / 2 + 30, y: -6 }, { x: OD / 2, y: p.width * 0.08 }, { x: OD / 2, y: p.width * 0.92 }, { x: rim / 2 + 30, y: p.width + 6 }, { x: rim / 2, y: p.width }].map(q => ({ x: r1(q.x), y: r1(q.y) })), mode: "new", at: pt(0, 0, bz + 80 + H - p.width / 2) }
  ], { parent: base }));
  solids.push(solid(id("loader"), "ذراع التحميل (يضع الإطار الأخضر)", "فولاذ", "#f0b429", [box(pt(-M / 2 - 500, -M / 2, 0), 220, 220, bz + 2 * H + 600), box(pt(-M / 4 - 250, -M / 2, bz + 2 * H + 500), M / 2 + 500, 160, 100), tube(OD / 2 - 30, OD / 2 - 90, 60, pt(0, -M / 2, bz + 2 * H + 440))],
    { parent: base, joint: { type: "revolute", axis: "z", origin: pt(-M / 2 - 500, -M / 2, 0), min: 0, max: 70, speed: 2 } }));
  solids.push(controlCabinet(id("cab"), pt(M / 2 + 1000, M / 2, 0), 600, 400, 1800, base));
  return solids;
}

function coilWinder(p: Params, id: (n: string) => string): Solid[] {
  const n = Math.round(p.spindles), pitch = Math.max(140, p.bobbin * 2.2), L = n * pitch + 500, tz = 900, sz = tz + 220, base = id("table"), trav = id("trav");
  const solids: Solid[] = [];
  solids.push(solid(base, "سطح الطاولة (صاج 40) ورف سفلي", "فولاذ", "#e4e7ea", [box(pt(0, 0, tz - 40), L, 700, 40), box(pt(0, 0, 200), L - 160, 540, 20)]));
  [-1, 1].flatMap(sx => [-1, 1].map(sy => [sx, sy])).forEach(([sx, sy], i) => solids.push(stdPart(id("leg" + i), "rhs", { size: "60×60×3", grade: "S235JRH", l: r1(tz - 40) }, pt(sx * (L / 2 - 50), sy * 300, 0), [], { parent: base, color: "#c9ced4" })));
  solids.push(solid(id("headbox"), "علبة الرؤوس (سيور ومحور مشترك)", "ألمنيوم", "#5b6b7c", [box(pt(0, 140, tz), L - 200, 160, 300)], { parent: base }));
  solids.push(stepper(id("servo"), 34, pt(-L / 2 + 60, 140, tz + 150), "x", -1, { parent: base, name: "سيرفو موتور 750W للفّ" + BOUGHT }));
  for (let i = 0; i < n; i++) {
    const x = -((n - 1) / 2) * pitch + i * pitch, sp = id("sp" + i);
    solids.push(solid(sp, "رأس لف " + (i + 1) + " مع البكرة", "فولاذ", "#b9c0c8", [cyl(10, 150, pt(x, 60, sz), "y"), tube(p.bobbin / 2, Math.min(8, p.bobbin * 0.25), p.length, pt(x, -90 - p.length, sz), "y"), ...[-1, 1].map(s => cyl(p.bobbin / 2 + 12, 3, pt(x, -90 + (s < 0 ? -p.length - 3 : 0), sz), "y"))],
      { parent: base, joint: { type: "revolute", axis: "y", origin: pt(x, 0, sz), speed: 240 } }));
    solids.push(solid(id("coil" + i), "لفّة النحاس", "نحاس", "#c26a2c", [tube(p.bobbin / 2 + 6, p.bobbin / 2, p.length, pt(x, -90 - p.length, sz), "y")], { parent: sp }));
    solids.push(solid(id("tens" + i), "شدّاد السلك " + (i + 1) + BOUGHT, "ألمنيوم", "#2f6fae", [box(pt(x, -260, tz + 700), 50, 60, 140), cyl(28, 10, pt(x, -300, tz + 830), "y"), box(pt(x, -260, tz + 300), 16, 16, 400)], { parent: base }));
    solids.push(solid(id("wire" + i), "بكرة سلك نحاس مطلي", "نحاس", "#b8642a", [tube(120, 30, 180, pt(x, -230, tz + 900))], { parent: base }));
  }
  solids.push(solid(trav, "مسطرة توجيه السلك (Traverse)", "ألمنيوم", "#c48a2c", [box(pt(0, -90 - p.length / 2 - 60, sz + p.bobbin / 2 + 30), L - 260, 24, 24), ...Array.from({ length: n }, (_, i) => cyl(4, 60, pt(-((n - 1) / 2) * pitch + i * pitch, -90 - p.length / 2 - 60, sz + p.bobbin / 2 - 20)))],
    { parent: base, joint: { type: "slider", axis: "y", min: r1(-p.length / 2), max: r1(p.length / 2), speed: 30 } }));
  solids.push(stepper(id("travm"), 23, pt(L / 2 - 80, -90 - p.length / 2 - 60, sz + p.bobbin / 2 + 40), "x", 1, { parent: base }));
  solids.push(solid(id("rack"), "حامل بكرات السلك", "فولاذ", "#5b6b7c", [box(pt(0, -230, tz), L - 100, 60, 880), box(pt(0, -230, tz + 860), L - 100, 240, 30)], { parent: base }));
  solids.push(controlCabinet(id("hmi"), pt(L / 2 + 500, 200, 0), 360, 300, 1500, base));
  return solids;
}

/** Height of the press bed (bolster top) above the floor. */
const PRESS_BED_Z = 950;

/** p.dies = 0 leaves out the press's own dies (a machine that brings its own tooling); p.daylight overrides the opening. */
function hydraulicPress(p: Params, id: (n: string) => string): Solid[] {
  const T = p.tons, B = p.bed, col = r1(40 + T * 0.12), stroke = p.stroke, bz = PRESS_BED_Z - 250, daylight = p.daylight > 0 ? p.daylight : stroke + 400, cz = bz + 250 + daylight, base = id("base"), slide = id("slide");
  const bore = r1(Math.sqrt(T * 9810 / (Math.PI / 4 * 25)) * 1.05);
  const solids: Solid[] = [];
  solids.push(solid(base, "القاعدة والطاولة (Bolster)", "حديد صب", "#a23b2c", [box(pt(0, 0, 0), B + 4 * col, B * 0.75 + 4 * col, bz), box(pt(0, 0, bz), B, B * 0.7, 250), ...ring(4, i => [box(pt(-B / 2 + 80 + i * (B - 160) / 3, 0, bz + 220), 30, B * 0.7, 32, "cut")])]));
  solids.push(solid(id("cols"), `أعمدة Ø${r1(col * 2)} (4)`, "فولاذ", "#d0d5db", [-1, 1].flatMap(sx => [-1, 1].map(sy => cyl(col, cz + 350, pt(sx * (B / 2 + col), sy * (B * 0.35 + col * 0.4), 0)))), { parent: base }));
  solids.push(solid(id("crown"), "الرأس العلوي (Crown)", "حديد صب", "#a23b2c", [{ ...(box(pt(0, 0, cz), B + 4 * col, B * 0.75 + 4 * col, 350) as Extract<SolidFeature, { op: "box" }>), r: 12 }], { parent: base }));
  solids.push(solid(slide, "المنزلقة (Slide)", "فولاذ", "#c24a37", [box(pt(0, 0, cz - 300), B, B * 0.7, 260), ...[-1, 1].flatMap(sx => [-1, 1].map(sy => tube(col + 40, col + 1, 260, pt(sx * (B / 2 + col), sy * (B * 0.35 + col * 0.4), cz - 300))))],
    { parent: base, joint: { type: "slider", axis: "z", min: r1(-stroke), max: 0, speed: 4 } }));
  solids.push(solid(id("cyl"), `أسطوانة رئيسية Ø${bore}` + BOUGHT, "فولاذ", "#2c5878", [cyl(bore * 0.62, stroke + 400, pt(0, 0, cz + 350)), cyl(bore * 0.72, 60, pt(0, 0, cz + 350 + stroke + 340))], { parent: id("crown") }));
  solids.push(solid(id("ram"), "ذراع المكبس", "فولاذ", "#c9ced4", [cyl(bore * 0.45, stroke + 320, pt(0, 0, cz - 40))], { parent: slide }));
  if (p.dies !== 0) solids.push(solid(id("upper"), "القالب العلوي (Punch)", "فولاذ عدة", "#8a6e4b", [box(pt(0, 0, cz - 300 - 180), B * 0.6, B * 0.45, 180), box(pt(0, 0, cz - 300 - 240), B * 0.4, B * 0.3, 60)], { parent: slide }));
  if (p.dies !== 0) solids.push(solid(id("lower"), "القالب السفلي (Die)", "فولاذ عدة", "#a07f55", [box(pt(0, 0, bz + 250), B * 0.6, B * 0.45, 200), box(pt(0, 0, bz + 400), B * 0.42, B * 0.32, 52, "cut")], { parent: base }));
  solids.push(solid(id("power"), "وحدة الطاقة الهيدروليكية (خزان + مضخة + موتور)" + BOUGHT, "فولاذ", "#556270", [box(pt(B / 2 + 4 * col + 500, 0, 0), 800, 700, 700), cyl(150, 500, pt(B / 2 + 4 * col + 250, 0, 850), "x")], { parent: base }));
  solids.push(controlCabinet(id("cab"), pt(-B / 2 - 4 * col - 400, -B * 0.4, 0), 600, 400, 1800, base));
  solids.push(solid(id("light"), "ستارة ضوئية للأمان (2)" + BOUGHT, "ألمنيوم", "#f0b429", [-1, 1].map(sx => box(pt(sx * (B / 2 + col * 2.2), -(B * 0.35 + col * 1.6), bz + 200), 40, 40, daylight + 100)), { parent: base }));
  return solids;
}

function conveyor(p: Params, id: (n: string) => string): Solid[] {
  const L = p.length, W = p.width, H = p.height, Dr = 114, frame = id("frame");
  const solids: Solid[] = [];
  const legs = Math.max(2, Math.ceil(L / 1500) + 1);
  // frame from real aluminium profiles: 40×80 side beams (80 upright), 40×40 legs and cross bars
  const side = (sy: number) => stdPart(sy < 0 ? frame : id("side"), "alu-tslot", { size: "4080", l: L }, pt(-L / 2, sy * (W / 2 + 25), H - 130), [rot("z", 90), rot("y", 90)], sy < 0 ? { color: "#b8bec6" } : { parent: frame, color: "#b8bec6" });
  solids.push(side(-1), side(1));
  for (let i = 0; i < legs; i++) {
    const x = -L / 2 + 60 + i * (L - 120) / (legs - 1);
    for (const sy of [-1, 1]) solids.push(aluMember(id(`leg${i}${sy}`), 40, H - 170, pt(x, sy * (W / 2 + 25), 0), "z", { parent: frame }));
    solids.push(aluMember(id("cross" + i), 40, W + 10, pt(x, -(W + 10) / 2, 320), "y", { parent: frame }));
  }
  for (const [i, x] of [[0, -L / 2 + 70], [1, L / 2 - 70]] as const) solids.push(solid(id("drum" + i), i ? "بكرة القيادة" : "بكرة الشد", "فولاذ", "#9aa1aa", [cyl(Dr / 2, W, pt(x, -W / 2, H - Dr / 2), "y"), cyl(15, W + 120, pt(x, -W / 2 - 60, H - Dr / 2), "y")],
    { parent: frame, joint: { type: "revolute", axis: "y", origin: pt(x, 0, H - Dr / 2), speed: 30 } }));
  // drum shafts in deep-groove bearings each side (shaft Ø30 → 6206)
  for (const [i, x] of [[0, -L / 2 + 70], [1, L / 2 - 70]] as const) for (const side of [-1, 1]) solids.push(stdPart(id(`brg${i}${side}`), "iso15", { code: "6206", seal: "2RS (مطاط)" }, pt(x, side * (W / 2 + 30) - (side > 0 ? 0 : 16), H - Dr / 2), [{ op: "rotate", axis: "x", angle: -90 }], { parent: frame }));
  const idlers = Math.max(1, Math.floor((L - 300) / 500));
  for (let i = 1; i <= idlers; i++) {
    const x = -L / 2 + 70 + i * (L - 140) / (idlers + 1);
    solids.push(solid(id("idler" + i), "رولة حمل", "فولاذ", "#c3c9cf", [cyl(25, W, pt(x, -W / 2, H - 25 - 4), "y")], { parent: frame, joint: { type: "revolute", axis: "y", origin: pt(x, 0, H - 29), speed: 60 } }));
  }
  solids.push(solid(id("belt"), "سير PVC", "مطاط", "#2a5d3a", [box(pt(0, 0, H - 4), L - 140, W - 10, 4), box(pt(0, 0, H - Dr - 4), L - 140, W - 10, 4), cyl(Dr / 2 + 4, W - 10, pt(-L / 2 + 70, -W / 2 + 5, H - Dr / 2), "y"), cyl(Dr / 2 + 4, W - 10, pt(L / 2 - 70, -W / 2 + 5, H - Dr / 2), "y"), cyl(Dr / 2, W, pt(-L / 2 + 70, -W / 2, H - Dr / 2), "y", "cut"), cyl(Dr / 2, W, pt(L / 2 - 70, -W / 2, H - Dr / 2), "y", "cut")], { parent: frame }));
  solids.push(solid(id("gearmotor"), `موتور مع علبة سرعة ${p.kw} kW` + BOUGHT, "حديد صب", "#2f5d8f", [box(pt(L / 2 - 70, W / 2 + 160, H - Dr / 2 - 110), 220, 200, 220), cyl(90, 300, pt(L / 2 - 70, W / 2 + 260, H - Dr / 2), "y")], { parent: frame }));
  solids.push(solid(id("box"), "صندوق منتج على السير", "كرتون", "#c79a5b", [box(pt(-L / 4, 0, H), W * 0.5, W * 0.45, W * 0.35)], { parent: id("belt"), joint: { type: "slider", axis: "x", min: 0, max: r1(L / 2), speed: 3 } }));
  return solids;
}

// ------------------------------ machines from a description ------------------------------
// The assistant turns a description into these numbers; the site builds the machine from the modules below.
// Values left at 0 are worked out (press size from the force, bed from the mould). The press is sized once and
// kept: changing the part later changes the mould only, and the checks warn if the press is no longer enough.

/** Brake-pad style outline (arc segment), rectangle or circle, centred on the origin, as points. */
export function partOutline(shape: number, L: number, W: number): { x: number; y: number }[] {
  if (shape === 1) return Array.from({ length: 48 }, (_, i) => ({ x: r1(L / 2 * Math.cos(i * Math.PI / 24)), y: r1(L / 2 * Math.sin(i * Math.PI / 24)) }));
  if (shape === 2) {
    // a pad between two concentric arcs; the outer arc spans L, the pad is W deep, the ends are rounded
    const Ro = L * 0.95, Ri = Ro - W, half = Math.asin(Math.min(0.99, L / 2 / Ro)), cy = -Ro + W / 2;
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i <= 20; i++) { const a = -half + 2 * half * i / 20; pts.push({ x: r1(Ro * Math.sin(a)), y: r1(cy + Ro * Math.cos(a)) }); }
    const halfIn = half * 0.92;
    for (let i = 20; i >= 0; i--) { const a = -halfIn + 2 * halfIn * i / 20; pts.push({ x: r1(Ri * Math.sin(a)), y: r1(cy + Ri * Math.cos(a)) }); }
    return pts;
  }
  const r = Math.min(L, W) * 0.12, pts: { x: number; y: number }[] = [];
  for (const [cx, cy, a0] of [[L / 2 - r, W / 2 - r, 0], [-L / 2 + r, W / 2 - r, 90], [-L / 2 + r, -W / 2 + r, 180], [L / 2 - r, -W / 2 + r, 270]] as const)
    for (let i = 0; i <= 4; i++) { const a = (a0 + i * 22.5) * Math.PI / 180; pts.push({ x: r1(cx + r * Math.cos(a)), y: r1(cy + r * Math.sin(a)) }); }
  return pts;
}

/** Area of an outline (mm²). */
export function outlineArea(points: { x: number; y: number }[]): number {
  let a = 0;
  for (let i = 0; i < points.length; i++) { const p = points[i], q = points[(i + 1) % points.length]; a += p.x * q.y - q.x * p.y; }
  return Math.abs(a) / 2;
}

const STANDARD_TONS = [20, 30, 50, 80, 100, 150, 200, 250, 315, 400, 500, 630, 800, 1000];
const STANDARD_BEDS = [400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500];
const MOLD_GAP = 40, MOLD_EDGE = 60, MOLD_SHUT = 160, MOLD_LOWER = 60, MOLD_UPPER = 50, TABLE_H = 50, INSUL_H = 20, PLATEN_H = 60;

function moldLayout(p: Params) {
  const n = Math.max(1, Math.round(p.cavities)), cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols);
  const L = p.partL, W = p.partW;
  const spanX = p.shape === 1 ? L : L, spanY = p.shape === 1 ? L : W;
  const moldX = cols * spanX + (cols - 1) * MOLD_GAP + 2 * MOLD_EDGE, moldY = rows * spanY + (rows - 1) * MOLD_GAP + 2 * MOLD_EDGE;
  const centres = Array.from({ length: n }, (_, i) => ({ x: r1(-moldX / 2 + MOLD_EDGE + spanX / 2 + (i % cols) * (spanX + MOLD_GAP)), y: r1(-moldY / 2 + MOLD_EDGE + spanY / 2 + Math.floor(i / cols) * (spanY + MOLD_GAP)) }));
  const outline = partOutline(p.shape, L, W);
  return { n, moldX: r1(moldX), moldY: r1(moldY), centres, outline, area: outlineArea(outline) };
}

/** Forces and fits for a composed machine. */
export function composedMachineChecks(p: Params): MachineCheck {
  const { n, moldX, moldY, area } = moldLayout(p);
  const forceKN = p.pressure * area * n / 1000, tonnes = forceKN / 9.81;
  const lines = [
    `مساحة القطعة: ${r1(area / 100)} سم² × ${n} = ${r1(area * n / 100)} سم²`,
    `ضغط الكبس: ${p.pressure} MPa (قيمة نموذجية، راجعها مع مورّد المادة)`,
    `القوة المطلوبة: ${r1(forceKN)} kN ≈ ${r1(tonnes)} طن`,
    `القالب: ${moldX} × ${moldY} mm، ارتفاعه المغلق ${MOLD_SHUT} mm`
  ];
  const warnings: string[] = [];
  if (p.kind === 1) {
    const pick = pickAirCylinder(forceKN * 1000);
    lines.push(pick ? `أسطوانة هوائية ISO 15552 على 6 bar: Ø${pick} (ذراع Ø${ISO15552[pick].MM})` : "أسطوانة هوائية: ولا قياس ISO 15552 بيكفي على 6 bar");
    if (!pick) warnings.push("القوة أكبر من أكبر أسطوانة هوائية ISO 15552 (Ø200)؛ استعمل أسطوانة هيدروليك أو صغّر مساحة الختم.");
    if (p.heatTop) { const h = platenHeaters(moldX + 40, moldY + 40); lines.push(`تسخين رأس الختم: ${h.ys.length} سخانات خرطوشة Ø${h.d} × ${h.watts} W = ${r1(h.total / 1000)} kW`); }
    if (moldX > p.width - 20) warnings.push("رأس الختم أعرض من السير.");
  } else {
    const capacity = p.tons * 9.81;
    lines.push(`قدرة المكبس: ${p.tons} طن (${r1(capacity)} kN)، الاستعمال ${Math.round(forceKN / capacity * 100)}%`);
    if (forceKN > capacity) warnings.push(`القالب بدو ${r1(tonnes)} طن وهو أكبر من قدرة المكبس (${p.tons} طن): كبّر المكبس أو قلّل عدد القطع.`);
    else if (forceKN > capacity * 0.8) warnings.push("القالب بيستعمل أكتر من 80% من قدرة المكبس؛ الأفضل يكون في هامش.");
    const platenX = r1(p.bed * 0.8), platenY = r1(p.bed * 0.6);
    if (moldX > platenX || moldY > platenY) warnings.push(`القالب (${moldX}×${moldY}) أكبر من لوح التسخين وطاولة المكبس (${platenX}×${platenY}).`);
    if (p.heatTop || p.heatBottom) {
      const h = platenHeaters(platenX, platenY), plates = (p.heatTop ? 1 : 0) + (p.heatBottom ? 1 : 0);
      lines.push(`ألواح التسخين: ${platenX}×${platenY} mm، حرارة ${p.tempC}°C`, `بكل لوح ${h.ys.length} سخانات خرطوشة Ø${h.d} × ${h.watts} W؛ المجموع ${r1(h.total * plates / 1000)} kW`);
      const c = SLIDING_CLAMPS.find(x => x.slot === platenSlot(platenX))!;
      if (p.clamp) lines.push(`تثبيت القالب: 4 مثبّتات ${c.kN} kN بمجرى T${c.slot} (DIN 650) لكل لوح`);
    }
  }
  const fill = MOLD_SHUT - MOLD_LOWER - MOLD_UPPER;
  if (p.partT * 2.5 > fill) warnings.push(`سماكة القطعة ${p.partT} mm بتحتاج حشوة أعلى من الإطار الأوسط (${fill} mm).`);
  return { lines, warnings };
}

/** Works out the press size and bed from the force and the mould, when they were left at 0. */
export function resolveComposedMachine(p: Params): Params {
  const out = { ...p };
  const { n, moldX, moldY, area } = moldLayout(out);
  if (out.kind !== 1) {
    if (!(out.bed > 0)) out.bed = STANDARD_BEDS.find(b => b * 0.8 >= moldX + 100 && b * 0.6 >= moldY + 100) ?? 2500;
    if (!(out.tons > 0)) { const need = out.pressure * area * n / 1000 / 9.81 / 0.75; out.tons = STANDARD_TONS.find(t => t >= need) ?? 1000; }
  }
  return out;
}

/** T-slot size (DIN 650) of a platen, from its width; the quick clamps are sized for the same slot. */
const platenSlot = (X: number) => X < 500 ? 14 : X < 1000 ? 22 : 28;
/** The two T-slots run along x, at a quarter of the width from the centre. */
const slotY = (Y: number) => r1(Y * 0.25);

/** Cartridge heater positions of a platen (y of each bore, kept clear of the T-slots), their size and wattage. */
export function platenHeaters(X: number, Y: number) {
  const len = r1(X - 40), { d, watts } = cartridgeHeater(PLATEN_H, len), slot = DIN650[platenSlot(X)], sy = slotY(Y);
  const count = Math.max(2, Math.floor((Y - 60) / 70)), pitch = (Y - 60) / Math.max(1, count - 1);
  const ys = Array.from({ length: count }, (_, i) => r1(-Y / 2 + 30 + i * pitch)).filter(y => Math.abs(Math.abs(y) - sy) > slot.b / 2 + d);
  if (!ys.length) ys.push(0); // a small platen: one heater on the centre line, between the slots
  return { ys, d, watts, len, total: ys.length * watts };
}

/**
 * Heater plate: reamed (H7) bores for standard metric cartridge heaters across it, a thermocouple bore, and two
 * DIN 650 T-slots on the tool face for the quick clamps; insulation board on the other face.
 */
function heaterPlaten(id: (n: string) => string, key: string, X: number, Y: number, z: number, up: boolean, parentId: string | undefined, label: string): Solid[] {
  const parent = parentId;
  const at = (extra: Partial<Solid> = {}): Partial<Solid> => ({ ...(parent ? { parent } : {}), ...extra });
  const { ys, d, watts, len } = platenHeaters(X, Y), slotSize = platenSlot(X), slot = DIN650[slotSize], sy = slotY(Y);
  const plateZ = up ? z + INSUL_H : z, insulZ = up ? z : z + PLATEN_H, midZ = plateZ + PLATEN_H / 2;
  // tool face: top of the lower platen, bottom of the upper one
  const face = up ? plateZ + PLATEN_H : plateZ, dir = up ? -1 : 1;
  const tSlot = (y: number): SolidFeature[] => [
    box(pt(0, y, up ? face - (slot.h - slot.c) : face), X + 2, slot.a, slot.h - slot.c, "cut"),
    box(pt(0, y, up ? face - slot.h : face + (slot.h - slot.c)), X + 2, slot.b, slot.c, "cut")
  ];
  void dir;
  const tc = { x: r1(X / 2 - X * 0.5), z: r1(plateZ + PLATEN_H * 0.3) };
  return [
    solid(id(key + "insul"), `عازل حراري ${label}`, "عازل حراري", "#e8e1c8", [box(pt(0, 0, insulZ), X, Y, INSUL_H)], at()),
    solid(id(key + "plate"), `لوح تسخين ${label} (فيه ${ys.length} سخانات وحساس حرارة)`, "فولاذ", "#8c3b2e", [
      box(pt(0, 0, plateZ), X, Y, PLATEN_H),
      ...ys.map(y => cyl(d / 2 + 0.01, len + 25, pt(-X / 2 - 5, y, midZ), "x", "cut")),
      cyl(3.2, X * 0.5 + 5, pt(tc.x, 0, tc.z), "x", "cut"),
      ...[-sy, sy].flatMap(tSlot)
    ], at()),
    solid(id(key + "cart"), `سخان خرطوشة Ø${d}×${len} mm، ${watts} W، 230 V` + BOUGHT, "ستانلس", "#c06a3a",
      ys.map(y => cyl(d / 2 - 0.05, len, pt(-X / 2 + 20, y, midZ), "x")), at({ quantity: ys.length })),
    solid(id(key + "tc"), "حساس حرارة K، غلاف ستانلس Ø6، وصلة M8×1" + BOUGHT, "ستانلس", "#d8c06a", [cyl(3, X * 0.5, pt(tc.x, 0, tc.z), "x"), cyl(7, 25, pt(X / 2, 0, tc.z), "x")], at())
  ];
}

/** Changeable mould (lower with punches, middle cavity frame, upper) for any outline, plus the metal inserts. */
function changeableMold(p: Params, id: (n: string) => string, z0: number, lowerId: string | undefined, upperId: string | undefined, upperZ: number): Solid[] {
  const lowerParent = lowerId ? { parent: lowerId } : {}, upperParent = upperId ? { parent: upperId } : {};
  const { moldX, moldY, centres, outline } = moldLayout(p);
  const fill = MOLD_SHUT - MOLD_LOWER - MOLD_UPPER;
  const shape = (dz: number, h: number, mode: "add" | "cut", grow = 0) => centres.map(c => ({ op: "extrude" as const, profile: { kind: "points" as const, points: outline.map(q => ({ x: r1(q.x * (1 + grow) + c.x), y: r1(q.y * (1 + grow) + c.y) })) }, h: r1(h), mode, at: pt(0, 0, dz) }));
  const name = `${p.partL}×${p.partW}`;
  const solids: Solid[] = [
    solid(id("moldlow"), `القالب السفلي مع الزقّاقات (${name})`, "فولاذ عدة", "#7d6a52", [box(pt(0, 0, z0), moldX, moldY, MOLD_LOWER), ...shape(z0 + MOLD_LOWER, 12, "add", -0.01)], lowerParent),
    solid(id("moldmid"), `القالب الأوسط (إطار التجاويف ×${centres.length})`, "فولاذ عدة", "#9a805f", [box(pt(0, 0, z0 + MOLD_LOWER), moldX, moldY, fill), ...shape(z0 + MOLD_LOWER - 1, fill + 2, "cut")], lowerParent),
    solid(id("moldup"), `القالب العلوي (${name})`, "فولاذ عدة", "#8a6e4b", [box(pt(0, 0, upperZ), moldX, moldY, MOLD_UPPER), ...(p.backing ? shape(upperZ - 1, p.backingT + 1, "cut", 0.02) : [])], upperParent)
  ];
  if (p.backing) centres.forEach((c, i) => solids.push(solid(id("back" + i), `الصفيحة المعدنية ${name}×${p.backingT}`, "فولاذ", "#5e6670",
    [{ op: "extrude", profile: { kind: "points", points: outline.map(q => ({ x: r1(q.x * 1.02 + c.x), y: r1(q.y * 1.02 + c.y) })) }, h: r1(p.backingT), mode: "add", at: pt(0, 0, upperZ) }, { op: "hole", x: r1(c.x - p.partL * 0.25), y: r1(c.y), r: 4 }, { op: "hole", x: r1(c.x + p.partL * 0.25), y: r1(c.y), r: 4 }], upperParent)));
  return solids;
}

/** Hydraulic sliding clamps in the platen T-slots, pushed up to the mould's edges (two per slot). */
function quickClamps(id: (n: string) => string, key: string, moldX: number, platenX: number, platenY: number, z: number, up: boolean, parent?: string): Solid {
  const c = SLIDING_CLAMPS.find(x => x.slot === platenSlot(platenX))!, sy = slotY(platenY);
  return solid(id(key + "clamp"), `مثبّت قالب منزلق هيدروليكي ${c.kN} kN لمجرى T${c.slot} (400 bar، G1/4)` + BOUGHT, "فولاذ", "#2f6f4f",
    [-1, 1].flatMap(sx => [-1, 1].map(syn => box(pt(sx * (moldX / 2 + c.L / 2 + 2), syn * sy, up ? z : z - c.H), c.L, c.W, c.H))), { ...(parent ? { parent } : {}), quantity: 4 });
}

/** Table on HIWIN HGR25 rails (set into the bed) that runs out to the front (-y) for loading, with a front support. */
function slidingTable(id: (n: string) => string, X: number, Y: number, depth: number, z: number, parent?: string): Solid[] {
  const travel = r1(Y + 150), railL = r1(depth + travel), par = parent ? { parent } : {}, k = HGH[25];
  const railZ = z - k.H, y0 = r1(depth / 2 - railL), table = id("table");
  const solids: Solid[] = [
    solid(id("support"), "حامل أمامي لسكك الطاولة", "فولاذ", "#5b6168", [
      ...[-1, 1].map(sx => box(pt(sx * X * 0.35, -depth / 2 - travel / 2, railZ - 30), 60, travel, 30)),
      ...[-1, 1].map(sx => box(pt(sx * X * 0.35, -depth / 2 - travel + 40, 0), 60, 60, railZ - 30)),
      box(pt(0, -depth / 2 - travel + 40, railZ - 90), X * 0.7 + 60, 60, 60)
    ], par),
    ...[-1, 1].map(sx => railPart(id("rail" + (sx + 1)), 25, railL, pt(sx * X * 0.35, y0, railZ), "y", [], par)),
    solid(table, "الطاولة المنزلقة (لتعبئة القالب)", "فولاذ", "#6f7a86", [box(pt(0, 0, z), X, Y, TABLE_H), box(pt(0, -Y / 2 - 20, z + 10), 220, 40, 30)],
      { ...par, joint: { type: "slider", axis: "y", min: -travel, max: 0, speed: 4, phase: 180 } })
  ];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) solids.push(blockPart(id(`blk${sx + 1}${sy + 1}`), 25, pt(sx * X * 0.35, sy * Y * 0.3, railZ), "y", [], { parent: table }));
  return solids;
}

function composedPress(p: Params, id: (n: string) => string): Solid[] {
  const B = p.bed, platenX = r1(B * 0.8), platenY = r1(B * 0.6);
  const bottomStack = (p.table ? TABLE_H : 0) + (p.heatBottom ? INSUL_H + PLATEN_H : 0);
  const topStack = p.heatTop ? INSUL_H + PLATEN_H : 0;
  const daylight = bottomStack + MOLD_SHUT + topStack + p.stroke + 300;
  const solids = hydraulicPress({ tons: p.tons, bed: B, stroke: p.stroke, dies: 0, daylight }, id);
  const base = id("base"), slide = id("slide");
  // sliding table: runs out to the front (-y) on rails for loading the mould
  let lower = base, z = PRESS_BED_Z;
  if (p.table) {
    solids.push(...slidingTable(id, platenX, platenY, B * 0.7, z, base));
    lower = id("table"); z += TABLE_H;
  }
  if (p.heatBottom) { solids.push(...heaterPlaten(id, "hb", platenX, platenY, z, true, lower, "سفلي")); z += INSUL_H + PLATEN_H; }
  const slideBottom = PRESS_BED_Z + daylight - 300;
  let top = slideBottom;
  if (p.heatTop) { solids.push(...heaterPlaten(id, "ht", platenX, platenY, top - INSUL_H - PLATEN_H, false, slide, "علوي")); top -= INSUL_H + PLATEN_H; }
  solids.push(...changeableMold(p, id, z, lower, slide, top - MOLD_UPPER));
  if (p.clamp) {
    const { moldX } = moldLayout(p);
    solids.push(quickClamps(id, "l", moldX, platenX, platenY, z, true, lower), quickClamps(id, "u", moldX, platenX, platenY, top, false, slide));
  }
  return solids;
}

/** Heat-sealing station over a conveyor: a gantry with an ISO 15552 air cylinder pushing a heated sealing head. */
function composedSealer(p: Params, id: (n: string) => string): Solid[] {
  const H = p.height, W = p.width, solids = conveyor({ length: p.length, width: W, height: H, kw: 0.75 }, id), frame = id("frame");
  const { moldX, moldY, area, n, centres, outline } = moldLayout(p);
  const bore = pickAirCylinder(p.pressure * area * n) ?? 200, cyl15552 = iso15552Cylinder(bore, p.stroke), k = ISO15552[bore];
  // heights from the belt up: die face meets the belt at the bottom of the stroke
  const dieZ = r1(H + 4 + p.stroke), headZ = r1(dieZ + 30 + (p.heatTop ? 20 : -60)), cylBottom = r1(headZ + 80 + cyl15552.rodOut), cylTop = r1(cylBottom + cyl15552.length), beamZ = cylTop;
  solids.push(...[-1, 1].map(sy => aluMember(id("post" + (sy + 1)), 40, beamZ + 80, pt(0, sy * (W / 2 + 70), 0), "z", { parent: frame })));
  solids.push(aluMember(id("beam"), 80, W + 180, pt(0, -(W + 180) / 2, beamZ + 40), "y", { parent: frame }));
  const flip: SolidFeature[] = [{ op: "rotate", axis: "x", angle: 180 }, { op: "move", by: pt(0, 0, cylTop) }];
  solids.push(solid(id("aircyl"), `أسطوانة هوائية ISO 15552 Ø${bore} شوط ${p.stroke} (ذراع Ø${k.MM}، سن ${k.KK})` + BOUGHT, "ألمنيوم", "#9aa7b4", [...cyl15552.body, ...flip], { parent: frame }));
  const head = id("head");
  solids.push(solid(head, "رأس الختم (لوح حامل)", "فولاذ", "#6f7a86", [box(pt(0, 0, headZ + 60), moldX + 60, moldY + 60, 20)],
    { parent: frame, joint: { type: "slider", axis: "z", min: -p.stroke, max: 0, speed: 12 } }));
  solids.push(solid(id("airrod"), `ذراع الأسطوانة Ø${k.MM}` + BOUGHT, "فولاذ", "#c9ced4", [...cyl15552.rod, ...flip], { parent: head }));
  if (p.heatTop) solids.push(...heaterPlaten(id, "ht", moldX + 40, moldY + 40, headZ - 20, false, head, "للختم"));
  solids.push(solid(id("sealdie"), `قالب الختم (${p.partL}×${p.partW})`, "ألمنيوم", "#a48c64", [box(pt(0, 0, dieZ + 10), moldX, moldY, 20), ...centres.map(c => ({ op: "extrude" as const, profile: { kind: "points" as const, points: outline.map(q => ({ x: r1(q.x + c.x), y: r1(q.y + c.y) })) }, h: 10, mode: "add" as const, at: pt(0, 0, dieZ) }))], { parent: head }));
  if (p.cabinet) solids.push(controlCabinet(id("cab"), pt(-p.length / 2 - 400, 0, 0), 500, 300, 1200, frame));
  return solids;
}

function composedMachine(p: Params, id: (n: string) => string): Solid[] {
  return p.kind === 1 ? composedSealer(p, id) : composedPress(p, id);
}

export const COMPOSED_MACHINE_ID = "machine-composed";

export const MACHINE_TEMPLATES: MachineTemplate[] = [
  {
    id: COMPOSED_MACHINE_ID, category: MACHINES, label: "آلة من الوصف (مكبس أو محطة على سير)",
    fields: [
      { key: "kind", label: "نوع الآلة", min: 0, max: 1, options: opts([[0, "مكبس هيدروليك 4 أعمدة"], [1, "محطة ختم/كبس فوق سير نقل"]]) },
      { key: "shape", label: "شكل القطعة", min: 0, max: 2, options: opts([[2, "فحمة فرامل (قوس)"], [0, "مستطيل"], [1, "دائري"]]) },
      { key: "partL", label: "طول القطعة (mm)", min: 10, max: 1200 }, { key: "partW", label: "عرض القطعة (mm)", min: 5, max: 1200 },
      { key: "partT", label: "سماكة القطعة (mm)", min: 1, max: 40 }, { key: "cavities", label: "عدد القطع بالقالب", min: 1, max: 12, step: 1 },
      { key: "backing", label: "صفيحة معدنية", min: 0, max: 1, options: opts([[1, "نعم"], [0, "لا"]]) }, { key: "backingT", label: "سماكة الصفيحة (mm)", min: 1, max: 15 },
      { key: "pressure", label: "ضغط الكبس (MPa)", min: 0.1, max: 200, step: 0.1 },
      { key: "tons", label: "قدرة المكبس (طن، 0 = احسبها)", min: 0, max: 1000 }, { key: "bed", label: "عرض طاولة المكبس (mm، 0 = احسبها)", min: 0, max: 2500 },
      { key: "stroke", label: "الشوط (mm)", min: 50, max: 1000 },
      { key: "heatTop", label: "تسخين علوي", min: 0, max: 1, options: opts([[1, "نعم"], [0, "لا"]]) }, { key: "heatBottom", label: "تسخين سفلي", min: 0, max: 1, options: opts([[1, "نعم"], [0, "لا"]]) },
      { key: "tempC", label: "الحرارة (°C)", min: 20, max: 400 },
      { key: "table", label: "طاولة منزلقة للتعبئة", min: 0, max: 1, options: opts([[1, "نعم"], [0, "لا"]]) }, { key: "clamp", label: "تثبيت قالب سريع", min: 0, max: 1, options: opts([[1, "نعم"], [0, "لا"]]) },
      { key: "length", label: "طول السير (mm)", min: 800, max: 12000 }, { key: "width", label: "عرض السير (mm)", min: 150, max: 1600 }, { key: "height", label: "ارتفاع السير (mm)", min: 400, max: 1500 },
      { key: "cabinet", label: "خزانة كهرباء", min: 0, max: 1, options: opts([[1, "نعم"], [0, "لا"]]) }
    ],
    defaults: { kind: 0, shape: 0, partL: 100, partW: 60, partT: 12, cavities: 1, backing: 0, backingT: 5, pressure: 20, tons: 0, bed: 0, stroke: 300, heatTop: 1, heatBottom: 1, tempC: 160, table: 1, clamp: 1, length: 3000, width: 600, height: 850, cabinet: 1 },
    build: composedMachine, resolve: resolveComposedMachine, checks: composedMachineChecks
  },
  {
    id: "machine-3d-printer", category: MACHINES, label: "طابعة 3D صناعية كبيرة (بمساحة طباعة على كيفك)",
    fields: [{ key: "x", label: "عرض الطباعة X (mm)", min: 200, max: 2000 }, { key: "y", label: "عمق الطباعة Y (mm)", min: 200, max: 2000 }, { key: "z", label: "ارتفاع الطباعة Z (mm)", min: 200, max: 2000 },
      { key: "enclosure", label: "الغطاء", min: 0, max: 1, options: opts([[1, "مغلقة بأبواب شفافة"], [0, "مفتوحة"]]) }],
    defaults: { x: 1000, y: 1000, z: 1000, enclosure: 1 }, build: printer3d
  },
  {
    id: "machine-cnc-router", category: MACHINES, label: "راوتر CNC (حفر وقص خشب وألمنيوم)",
    fields: [{ key: "x", label: "طول الطاولة X (mm)", min: 600, max: 4000 }, { key: "y", label: "عرض الطاولة Y (mm)", min: 400, max: 2100 }, { key: "kw", label: "قدرة السبندل (kW)", min: 1.5, max: 9 }],
    defaults: { x: 2500, y: 1300, kw: 5.5 }, build: cncRouter
  },
  {
    id: "machine-injection", category: MACHINES, label: "آلة حقن بلاستيك مع القالب (كراسي، سطول، صناديق)",
    fields: [{ key: "tons", label: "قوة الإغلاق (طن)", min: 80, max: 1600 }, { key: "product", label: "المنتج", min: 0, max: 2, options: opts([[0, "كرسي بلاستيك"], [1, "سطل"], [2, "صندوق خضرة"]]) }],
    defaults: { tons: 800, product: 0 }, build: injection
  },
  {
    id: "machine-tire-builder", category: MACHINES, label: "آلة بناء الإطارات (Tire Building Machine)",
    fields: [{ key: "rim", label: "مقاس الجنط (إنش)", min: 12, max: 24 }, { key: "width", label: "عرض الإطار (mm)", min: 145, max: 335 }],
    defaults: { rim: 16, width: 205 }, build: tireBuilder
  },
  {
    id: "machine-tire-press", category: MACHINES, label: "مكبس طبخ الإطارات (Curing Press)",
    fields: [{ key: "rim", label: "مقاس الجنط (إنش)", min: 12, max: 24 }, { key: "width", label: "عرض الإطار (mm)", min: 145, max: 335 }, { key: "aspect", label: "نسبة الارتفاع (%)", min: 30, max: 80 }],
    defaults: { rim: 16, width: 205, aspect: 55 }, build: tirePress
  },
  {
    id: "machine-coil-winder", category: MACHINES, label: "آلة لف الكويلات (كويلات السيارة والمحولات)",
    fields: [{ key: "spindles", label: "عدد الرؤوس", min: 1, max: 8, step: 1 }, { key: "bobbin", label: "قطر البكرة (mm)", min: 10, max: 120 }, { key: "length", label: "طول البكرة (mm)", min: 20, max: 200 }],
    defaults: { spindles: 4, bobbin: 30, length: 80 }, build: coilWinder
  },
  {
    id: "machine-hydraulic-press", category: MACHINES, label: "مكبس هيدروليك 4 أعمدة (كبس وتشكيل)",
    fields: [{ key: "tons", label: "القوة (طن)", min: 20, max: 1000 }, { key: "bed", label: "عرض الطاولة (mm)", min: 400, max: 2500 }, { key: "stroke", label: "الشوط (mm)", min: 100, max: 1000 }],
    defaults: { tons: 200, bed: 1000, stroke: 400, dies: 1, daylight: 0 }, build: hydraulicPress
  },
  {
    id: "machine-conveyor", category: MACHINES, label: "سير نقل (Conveyor)",
    fields: [{ key: "length", label: "الطول (mm)", min: 600, max: 12000 }, { key: "width", label: "عرض السير (mm)", min: 150, max: 1600 }, { key: "height", label: "الارتفاع (mm)", min: 300, max: 1500 }, { key: "kw", label: "قدرة الموتور (kW)", min: 0.18, max: 7.5 }],
    defaults: { length: 3000, width: 600, height: 850, kw: 0.75 }, build: conveyor
  },
  // ------------------------------ building blocks ------------------------------
  {
    id: "module-profile", category: MODULES, label: "بروفايل ألمنيوم (20/30/40/80)",
    fields: [{ key: "s", label: "المقاس", min: 20, max: 80, options: opts([[20, "2020"], [30, "3030"], [40, "4040"], [80, "8080"]]) }, { key: "l", label: "الطول (mm)", min: 50, max: 6000 }],
    defaults: { s: 40, l: 1000 }, build: (p, id) => [aluMember(id("profile"), p.s, p.l, pt(0, 0, 0), "z")]
  },
  {
    id: "module-rail", category: MODULES, label: "سكة خطية مع عربة (HGR)",
    fields: [{ key: "size", label: "المقاس", min: 15, max: 35, options: opts([[15, "HGR15"], [20, "HGR20"], [25, "HGR25"], [30, "HGR30"], [35, "HGR35"]]) }, { key: "l", label: "الطول (mm)", min: 100, max: 4000 }],
    defaults: { size: 20, l: 800 },
    build: (p, id) => { const r = id("rail"); return [railPart(r, p.size, p.l, pt(-p.l / 2, 0, 0), "x"), blockPart(id("block"), p.size, pt(-p.l / 2 + HGH[railSize(p.size)].L, 0, 0), "x", [], { parent: r, joint: { type: "slider", axis: "x", min: 0, max: r1(Math.max(1, p.l - 2 * HGH[railSize(p.size)].L)), speed: 6 } })]; }
  },
  {
    id: "module-stepper", category: MODULES, label: "موتور ستيبر NEMA",
    fields: [{ key: "size", label: "المقاس", min: 17, max: 34, options: opts([[17, "NEMA 17"], [23, "NEMA 23"], [34, "NEMA 34"]]) }],
    defaults: { size: 23 }, build: (p, id) => [stepper(id("stepper"), (p.size === 17 ? 17 : p.size === 34 ? 34 : 23), pt(0, 0, 0), "z", 1)]
  },
  {
    id: "module-leadscrew", category: MODULES, label: "عمود مسنن مع صامولة (Lead/Ball screw)",
    fields: [{ key: "d", label: "القطر (mm)", min: 8, max: 50 }, { key: "l", label: "الطول (mm)", min: 100, max: 3000 }],
    defaults: { d: 16, l: 600 },
    build: (p, id) => { const s = id("screw"); return [solid(s, `عمود مسنن Ø${p.d} طول ${p.l}` + BOUGHT, "فولاذ", "#a7adb5", [cyl(p.d / 2, p.l, pt(0, 0, 0))], { joint: { type: "revolute", axis: "z", speed: 30 } }), solid(id("nut"), "صامولة العمود" + BOUGHT, "نحاس", "#c98f3b", [cyl(p.d, p.d * 1.5, pt(0, 0, p.l * 0.3)), cyl(p.d * 1.7, p.d * 0.3, pt(0, 0, p.l * 0.3)), cyl(p.d / 2 + 0.5, p.d * 2, pt(0, 0, p.l * 0.3 - 1), "z", "cut")])]; }
  },
  {
    id: "module-hydraulic", category: MODULES, label: "أسطوانة هيدروليك",
    fields: [{ key: "bore", label: "قطر الأسطوانة (mm)", min: 25, max: 400 }, { key: "stroke", label: "الشوط (mm)", min: 50, max: 3000 }],
    defaults: { bore: 80, stroke: 300 }, build: (p, id) => hydraulic(id("barrel"), id("rod"), p.bore, p.stroke, pt(0, 0, 0), "z", undefined)
  },
  {
    id: "module-roller", category: MODULES, label: "رولة / بكرة سير مع محور",
    fields: [{ key: "d", label: "القطر (mm)", min: 20, max: 600 }, { key: "w", label: "العرض (mm)", min: 50, max: 2500 }],
    defaults: { d: 89, w: 600 }, build: (p, id) => [solid(id("roller"), `رولة Ø${p.d}×${p.w}`, "فولاذ", "#a9b0b8", [cyl(p.d / 2, p.w, pt(-p.w / 2, 0, p.d / 2), "x"), cyl(Math.max(6, p.d * 0.12), p.w + 60, pt(-p.w / 2 - 30, 0, p.d / 2), "x")], { joint: { type: "revolute", axis: "x", origin: pt(0, 0, p.d / 2), speed: 30 } })]
  },
  {
    id: "module-heater", category: MODULES, label: "طوق تسخين (Heater band)",
    fields: [{ key: "d", label: "القطر الداخلي (mm)", min: 20, max: 400 }, { key: "w", label: "العرض (mm)", min: 20, max: 200 }],
    defaults: { d: 80, w: 50 }, build: (p, id) => [solid(id("heater"), `طوق تسخين Ø${p.d}×${p.w}` + BOUGHT, "فولاذ", "#b5532d", [tube(p.d / 2 + 14, p.d / 2, p.w, pt(0, 0, 0)), box(pt(p.d / 2 + 14, 0, p.w / 2 - 10), 30, 20, 20)])]
  },
  {
    id: "module-cabinet", category: MODULES, label: "خزانة كهرباء وتحكم مع شاشة",
    fields: [{ key: "w", label: "العرض (mm)", min: 300, max: 1200 }, { key: "h", label: "الارتفاع (mm)", min: 400, max: 2200 }],
    defaults: { w: 600, h: 1800 }, build: (p, id) => [controlCabinet(id("cabinet"), pt(0, 0, 0), p.w, 400, p.h)]
  },
  {
    id: "module-heater-platen", category: MODULES, label: "لوح تسخين مع سخانات وحساس حرارة",
    fields: [{ key: "x", label: "الطول (mm)", min: 150, max: 2500 }, { key: "y", label: "العرض (mm)", min: 150, max: 2000 }],
    defaults: { x: 600, y: 400 }, build: (p, id) => heaterPlaten(id, "", p.x, p.y, 0, true, undefined, "")
  },
  {
    id: "module-mold", category: MODULES, label: "قالب بيتبدّل (علوي ووسط وسفلي) حسب القطعة",
    fields: [{ key: "shape", label: "شكل القطعة", min: 0, max: 2, options: opts([[2, "فحمة فرامل (قوس)"], [0, "مستطيل"], [1, "دائري"]]) }, { key: "partL", label: "طول القطعة (mm)", min: 10, max: 1200 }, { key: "partW", label: "عرض القطعة (mm)", min: 5, max: 1200 },
      { key: "partT", label: "سماكة القطعة (mm)", min: 1, max: 40 }, { key: "cavities", label: "عدد القطع", min: 1, max: 12, step: 1 }, { key: "backing", label: "صفيحة معدنية", min: 0, max: 1, options: opts([[1, "نعم"], [0, "لا"]]) }, { key: "backingT", label: "سماكة الصفيحة (mm)", min: 1, max: 15 }],
    defaults: { shape: 0, partL: 100, partW: 60, partT: 12, cavities: 2, backing: 1, backingT: 5 }, build: (p, id) => changeableMold(p, id, 0, undefined, undefined, MOLD_SHUT - MOLD_UPPER)
  },
  {
    id: "module-sliding-table", category: MODULES, label: "طاولة منزلقة بتطلع لبرا للتعبئة",
    fields: [{ key: "x", label: "العرض (mm)", min: 200, max: 2500 }, { key: "y", label: "العمق (mm)", min: 200, max: 2000 }],
    defaults: { x: 640, y: 480 }, build: (p, id) => slidingTable(id, p.x, p.y, p.y * 1.2, PRESS_BED_Z)
  },
  {
    id: "module-air-cylinder", category: MODULES, label: "أسطوانة هوائية ISO 15552",
    fields: [{ key: "bore", label: "القطر", min: 32, max: 200, options: opts(Object.keys(ISO15552).map(b => [Number(b), "Ø" + b])) }, { key: "stroke", label: "الشوط (mm)", min: 10, max: 2000 }],
    defaults: { bore: 63, stroke: 200 },
    build: (p, id) => { const b = ISO15552[p.bore] ? p.bore : 63, c = iso15552Cylinder(b, p.stroke), body = id("body"); return [solid(body, `أسطوانة هوائية ISO 15552 Ø${b} شوط ${p.stroke} (ذراع Ø${ISO15552[b].MM}، سن ${ISO15552[b].KK})` + BOUGHT, "ألمنيوم", "#9aa7b4", c.body), solid(id("rod"), `ذراع الأسطوانة Ø${ISO15552[b].MM}` + BOUGHT, "فولاذ", "#c9ced4", c.rod, { parent: body, joint: { type: "slider", axis: "z", min: 0, max: p.stroke, speed: 10 } })]; }
  },
  {
    id: "module-cartridge-heater", category: MODULES, label: "سخان خرطوشة (قياس متري)",
    fields: [{ key: "d", label: "القطر (mm)", min: 6.5, max: 20, options: opts([[6.5, "Ø6.5"], [8, "Ø8"], [10, "Ø10"], [12.5, "Ø12.5"], [16, "Ø16"], [20, "Ø20"]]) }, { key: "l", label: "الطول (mm)", min: 30, max: 1500 }],
    defaults: { d: 16, l: 200 },
    build: (p, id) => { const w = Math.max(50, Math.floor(Math.PI * p.d / 10 * p.l / 10 * 8 / 50) * 50); return [solid(id("cart"), `سخان خرطوشة Ø${p.d}×${p.l} mm، ${w} W، 230 V` + BOUGHT, "ستانلس", "#c06a3a", [cyl(p.d / 2 - 0.05, p.l, pt(0, 0, 0)), cyl(Math.max(2, p.d * 0.2), 40, pt(0, 0, p.l))])]; }
  },
  {
    id: "module-thermocouple", category: MODULES, label: "حساس حرارة K (Thermocouple)",
    fields: [{ key: "l", label: "طول الغلاف (mm)", min: 30, max: 1000 }],
    defaults: { l: 150 },
    build: (p, id) => [solid(id("tc"), `حساس حرارة K، غلاف ستانلس Ø6 طول ${p.l}، وصلة M8×1` + BOUGHT, "ستانلس", "#d8c06a", [cyl(3, p.l, pt(0, 0, 0)), cyl(7, 25, pt(0, 0, p.l))])]
  },
  {
    id: "module-quick-clamp", category: MODULES, label: "تثبيت قالب سريع (4 مثبّتات هيدروليك منزلقة)",
    fields: [{ key: "x", label: "عرض القالب (mm)", min: 100, max: 2500 }],
    defaults: { x: 400 }, build: (p, id) => [quickClamps(id, "", p.x, p.x + 300, 480, 0, true)]
  },
  {
    id: "module-hopper", category: MODULES, label: "قمع مواد (Hopper)",
    fields: [{ key: "d", label: "القطر العلوي (mm)", min: 150, max: 1500 }, { key: "h", label: "الارتفاع (mm)", min: 150, max: 1500 }],
    defaults: { d: 400, h: 500 }, build: (p, id) => [solid(id("hopper"), "قمع مواد", "ستانلس", "#d7dbe0", [{ op: "revolve", points: [{ x: p.d * 0.12, y: 0 }, { x: p.d / 2, y: p.h * 0.55 }, { x: p.d / 2, y: p.h }, { x: p.d / 2 - 2, y: p.h }, { x: p.d / 2 - 2, y: p.h * 0.55 + 1 }, { x: p.d * 0.12 - 2, y: 2 }].map(q => ({ x: r1(q.x), y: r1(q.y) })), mode: "new" }])]
  }
];
