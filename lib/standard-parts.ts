// Standard mechanical parts generated as parametric solids from published dimension tables (mm).
// Threads are not modelled (shown as plain diameters); the parts list carries the designation.
import type { Solid, SolidFeature } from "./solid-model";

/** ISO 4017 hex bolts / ISO 4032 nuts / ISO 7089 washers: s = across flats, k = head height, m = nut height. */
export const METRIC_SIZES = {
  M3: { d: 3, s: 5.5, k: 2, m: 2.4, w1: 3.2, w2: 7, wh: 0.5 },
  M4: { d: 4, s: 7, k: 2.8, m: 3.2, w1: 4.3, w2: 9, wh: 0.8 },
  M5: { d: 5, s: 8, k: 3.5, m: 4.7, w1: 5.3, w2: 10, wh: 1 },
  M6: { d: 6, s: 10, k: 4, m: 5.2, w1: 6.4, w2: 12, wh: 1.6 },
  M8: { d: 8, s: 13, k: 5.3, m: 6.8, w1: 8.4, w2: 16, wh: 1.6 },
  M10: { d: 10, s: 16, k: 6.4, m: 8.4, w1: 10.5, w2: 20, wh: 2 },
  M12: { d: 12, s: 18, k: 7.5, m: 10.8, w1: 13, w2: 24, wh: 2.5 },
  M16: { d: 16, s: 24, k: 10, m: 14.8, w1: 17, w2: 30, wh: 3 },
  M20: { d: 20, s: 30, k: 12.5, m: 18, w1: 21, w2: 37, wh: 3 }
} as const;
export type MetricSize = keyof typeof METRIC_SIZES;

/** Deep-groove ball bearings (ISO 15): bore d, outside D, width B. */
export const BEARINGS = {
  "6000": { d: 10, D: 26, B: 8 }, "6001": { d: 12, D: 28, B: 8 }, "6002": { d: 15, D: 32, B: 9 }, "6003": { d: 17, D: 35, B: 10 },
  "6004": { d: 20, D: 42, B: 12 }, "6005": { d: 25, D: 47, B: 12 }, "6200": { d: 10, D: 30, B: 9 }, "6201": { d: 12, D: 32, B: 10 },
  "6202": { d: 15, D: 35, B: 11 }, "6203": { d: 17, D: 40, B: 12 }, "6204": { d: 20, D: 47, B: 14 }, "6205": { d: 25, D: 52, B: 15 },
  "6206": { d: 30, D: 62, B: 16 }, "6305": { d: 25, D: 62, B: 17 }
} as const;
export type BearingCode = keyof typeof BEARINGS;

/** IEC 60072 foot-mounted motor frames: shaft height H, shaft D × E, foot holes A × B. Body size is approximate. */
export const IEC_FRAMES = {
  "63": { H: 63, D: 11, E: 23, A: 100, B: 80, body: 120, length: 210 },
  "71": { H: 71, D: 14, E: 30, A: 112, B: 90, body: 138, length: 240 },
  "80": { H: 80, D: 19, E: 40, A: 125, B: 100, body: 156, length: 275 },
  "90": { H: 90, D: 24, E: 50, A: 140, B: 125, body: 176, length: 310 },
  "100": { H: 100, D: 28, E: 60, A: 160, B: 140, body: 196, length: 365 },
  "112": { H: 112, D: 28, E: 60, A: 190, B: 140, body: 220, length: 390 }
} as const;
export type IecFrame = keyof typeof IEC_FRAMES;

export type StandardPart =
  | { type: "bolt"; size: MetricSize; length: number }
  | { type: "nut"; size: MetricSize }
  | { type: "washer"; size: MetricSize }
  | { type: "bearing"; code: BearingCode }
  | { type: "gear"; module: number; teeth: number; width: number; bore: number }
  | { type: "shaft"; steps: { d: number; l: number }[]; keyway?: { b: number; t: number; l: number } }
  | { type: "spring"; wire: number; coil: number; pitch: number; turns: number }
  | { type: "motor"; frame: IecFrame }
  | { type: "pinHeader"; rows: 1 | 2; pins: number; pitch: 2.54 | 2 | 1.27; female?: boolean };

export const STANDARD_PART_LABELS: Record<StandardPart["type"], string> = {
  bolt: "برغي سداسي (ISO 4017)", nut: "صامولة (ISO 4032)", washer: "وردة (ISO 7089)", bearing: "رولمان بلي (ISO 15)",
  gear: "ترس مستقيم", pinHeader: "منفذ دبابيس (Pin header)", shaft: "عمود متدرج", spring: "نابض ضغط", motor: "موتور كهربائي IEC (تقريبي)"
};

const hexR = (s: number) => s / 2 / Math.cos(Math.PI / 6);
/** Hexagon with corners on the X axis, so the flats (s apart) face ±Y. */
const hexProfile = (s: number) => ({ kind: "points" as const, points: Array.from({ length: 6 }, (_, i) => ({ x: Math.round(hexR(s) * Math.cos(i * Math.PI / 3) * 1000) / 1000, y: Math.round(hexR(s) * Math.sin(i * Math.PI / 3) * 1000) / 1000 })) });

/** Involute spur-gear outline (20° pressure angle), as polygon points around the origin. */
export function gearOutline(module: number, teeth: number, perFlank = 4): { x: number; y: number }[] {
  const alpha = 20 * Math.PI / 180;
  const r = module * teeth / 2, rb = r * Math.cos(alpha), ra = r + module, rf = Math.max(r - 1.25 * module, rb * 0.9);
  const inv = (a: number) => Math.tan(a) - a;
  // half tooth angle at the pitch circle, plus the involute offset to the base circle
  const halfTooth = Math.PI / (2 * teeth) + inv(alpha);
  const points: { x: number; y: number }[] = [];
  const polar = (radius: number, angle: number) => ({ x: Math.round(radius * Math.cos(angle) * 1000) / 1000, y: Math.round(radius * Math.sin(angle) * 1000) / 1000 });
  const rStart = Math.max(rb, rf);
  for (let i = 0; i < teeth; i++) {
    const centre = 2 * Math.PI * i / teeth;
    // root land before the tooth
    points.push(polar(rf, centre - Math.PI / teeth + 0.0001), polar(rf, centre - halfTooth - (rStart > rf ? 0 : 0)));
    const flank: { r: number; a: number }[] = [];
    for (let k = 0; k <= perFlank; k++) {
      const radius = rStart + (ra - rStart) * k / perFlank;
      const phi = Math.acos(Math.min(1, rb / radius));
      flank.push({ r: radius, a: halfTooth - inv(phi) });
    }
    for (const f of flank) points.push(polar(f.r, centre - f.a));
    for (const f of [...flank].reverse()) points.push(polar(f.r, centre + f.a));
    points.push(polar(rf, centre + halfTooth));
  }
  // drop consecutive duplicates
  return points.filter((p, i) => i === 0 || Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > 1e-3);
}

/** Feature list and name for a standard part; the part sits with its base on z = 0. */
export function standardPartSolid(part: StandardPart, id: string): Solid {
  let name = STANDARD_PART_LABELS[part.type];
  let features: SolidFeature[];
  let material = "فولاذ";
  switch (part.type) {
    case "bolt": {
      const m = METRIC_SIZES[part.size];
      name = `برغي ${part.size}×${part.length} ISO 4017`;
      features = [
        { op: "extrude", profile: hexProfile(m.s), h: m.k, mode: "new", at: { x: 0, y: 0, z: part.length } },
        { op: "cylinder", r: m.d / 2, h: part.length, mode: "add" },
        { op: "chamfer", d: Math.min(0.5, m.d / 10) }
      ];
      break;
    }
    case "nut": {
      const m = METRIC_SIZES[part.size];
      name = `صامولة ${part.size} ISO 4032`;
      features = [{ op: "extrude", profile: hexProfile(m.s), h: m.m, mode: "new" }, { op: "hole", x: 0, y: 0, r: m.d / 2 }];
      break;
    }
    case "washer": {
      const m = METRIC_SIZES[part.size];
      name = `وردة ${part.size} ISO 7089`;
      features = [{ op: "tube", ro: m.w2 / 2, ri: m.w1 / 2, h: m.wh, mode: "new" }];
      break;
    }
    case "bearing": {
      const b = BEARINGS[part.code];
      name = `رولمان ${part.code} (${b.d}×${b.D}×${b.B})`;
      const ring = (b.D - b.d) / 2;
      const ball = ring * 0.55, pitch = (b.D + b.d) / 4;
      const count = Math.max(6, Math.floor(Math.PI * 2 * pitch / (ball * 1.35)));
      features = [
        { op: "tube", ro: b.D / 2, ri: b.D / 2 - ring * 0.3, h: b.B, mode: "new" },
        { op: "tube", ro: b.d / 2 + ring * 0.3, ri: b.d / 2, h: b.B, mode: "add" },
        ...Array.from({ length: count }, (_, i): SolidFeature => ({ op: "sphere", r: ball / 2, mode: "add", at: { x: pitch * Math.cos(2 * Math.PI * i / count), y: pitch * Math.sin(2 * Math.PI * i / count), z: b.B / 2 } }))
      ];
      break;
    }
    case "gear": {
      name = `ترس m${part.module} z${part.teeth}`;
      const outline = gearOutline(part.module, part.teeth, part.teeth > 60 ? 2 : 4);
      features = [{ op: "extrude", profile: { kind: "points", points: outline }, h: part.width, mode: "new" }, ...(part.bore > 0 ? [{ op: "hole", x: 0, y: 0, r: part.bore / 2 } as SolidFeature] : [])];
      break;
    }
    case "shaft": {
      name = "عمود " + part.steps.map(step => "Ø" + step.d).join("/");
      const points: { x: number; y: number }[] = [{ x: 0, y: 0 }];
      let z = 0;
      for (const step of part.steps) { points.push({ x: step.d / 2, y: z }, { x: step.d / 2, y: z + step.l }); z += step.l; }
      points.push({ x: 0, y: z });
      features = [{ op: "revolve", points: points.filter((p, i) => i === 0 || p.x !== points[i - 1].x || p.y !== points[i - 1].y), mode: "new" }];
      if (part.keyway) {
        const top = part.steps[part.steps.length - 1];
        features.push({ op: "box", w: part.keyway.b, d: part.keyway.t * 2, h: part.keyway.l, mode: "cut", at: { x: 0, y: top.d / 2, z: z - part.keyway.l - 2 } });
      }
      break;
    }
    case "spring": {
      name = `نابض Ø${part.coil}×${part.wire} (${part.turns} لفات)`;
      material = "فولاذ";
      features = [{ op: "spring", d: part.wire, D: part.coil, pitch: part.pitch, turns: part.turns, mode: "new" }];
      break;
    }
    case "pinHeader": {
      const per = Math.max(1, Math.min(50, Math.round(part.pins)));
      const p = part.pitch, w = per * p, d = part.rows * p;
      name = `${part.female ? "منفذ أنثى" : "منفذ دبابيس"} ${part.rows}×${per} بخطوة ${p} mm`;
      material = "بلاستيك ABS";
      const pin = p * 0.25;
      const pins: SolidFeature[] = [];
      for (let r = 0; r < part.rows; r++) for (let i = 0; i < per; i++) {
        const x = -w / 2 + p / 2 + i * p, y = -d / 2 + p / 2 + r * p;
        pins.push(part.female
          ? { op: "box", w: pin * 1.6, d: pin * 1.6, h: p * 3.4, mode: "cut", at: { x, y, z: 1 } }
          : { op: "box", w: pin, d: pin, h: p * 4.4, mode: "add", at: { x, y, z: -p * 1.2 } });
      }
      features = [{ op: "box", w, d, h: part.female ? p * 3.4 : p, mode: "new" }, ...pins];
      if (part.female) features.push(...pins.map(feature => ({ ...feature, mode: "add", w: pin, d: pin, h: p * 1.2, at: { ...(feature as { at: { x: number; y: number } }).at, z: -p * 1.2 } }) as SolidFeature));
      return { id, name, material, color: "#1b1b1b", features };
    }
    case "motor": {
      const f = IEC_FRAMES[part.frame];
      name = `موتور IEC ${part.frame} (تقريبي)`;
      material = "ألمنيوم";
      const r = f.body / 2;
      features = [
        // body lying along +Y, shaft centre at height H
        { op: "cylinder", r, h: f.length, mode: "new", rotate: { x: -90, y: 0, z: 0 }, at: { x: 0, y: 0, z: f.H } },
        // cooling fins: radial plates from the axis (the part inside the body merges with it), over the upper half
        ...Array.from({ length: 11 }, (_, i): SolidFeature => ({ op: "box", w: 3, d: f.length * 0.8, h: r * 1.12, mode: "add", rotate: { x: 0, y: (i - 5) * 16, z: 0 }, at: { x: 0, y: f.length * 0.5, z: f.H } })),
        { op: "box", w: f.A + 30, d: f.B + 30, h: 12, mode: "add", at: { x: 0, y: f.length * 0.3 + f.B / 2, z: 0 } },
        { op: "box", w: f.A * 0.5, d: f.B * 0.6, h: f.H - r + 10, mode: "add", at: { x: 0, y: f.length * 0.3 + f.B / 2, z: 6 } },
        { op: "box", w: r * 0.8, d: r * 0.8, h: r * 0.5, mode: "add", at: { x: 0, y: f.length * 0.45, z: f.H + r - 5 } },
        { op: "cylinder", r: f.D / 2, h: f.E, mode: "add", rotate: { x: 90, y: 0, z: 0 }, at: { x: 0, y: 0, z: f.H } }
      ];
      break;
    }
  }
  return { id, name, material, color: part.type === "motor" ? "#5b7da8" : part.type === "spring" ? "#b0b0b0" : "#a9b4c2", features };
}

