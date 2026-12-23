// Standard parts drawn from the official dimension tables (ISO / DIN / EN), the way CAD programs' content
// libraries do it: pick the standard and the size, type the length, and the part is rebuilt to the table.
// The part keeps its specification (solid.standard), so changing a number later redraws it exactly.
// Threads are cosmetic by default (nominal diameter, one-pitch end chamfer), or real ISO 68-1 helical threads on request.
import type { Solid, SolidFeature } from "./solid-model";

type Num = number;
export type StdParams = Record<string, number | string>;
export type StdField =
  | { key: string; label: string; kind: "size"; options: string[] }
  | { key: string; label: string; kind: "number"; min: number; max: number; step?: number; preferred?: number[] };
export type StdDef = {
  id: string; category: string; standard: string; label: string; material: string; color: string;
  fields: StdField[]; defaults: StdParams;
  name: (p: StdParams) => string;
  features: (p: StdParams) => SolidFeature[];
};

const r = (n: number) => Math.round(n * 1000) / 1000;
const at = (x: number, y: number, z: number) => ({ x: r(x), y: r(y), z: r(z) });
const hex = (s: number, h: number, z: number, mode: "new" | "add" | "cut" = "add"): SolidFeature =>
  ({ op: "extrude", profile: { kind: "polygon", sides: 6, r: r(s / Math.sqrt(3)) }, h: r(h), mode, at: at(0, 0, z), rotate: { x: 0, y: 0, z: 30 } });
const cyl = (d: number, h: number, z: number, mode: "new" | "add" | "cut" = "add"): SolidFeature => ({ op: "cylinder", r: r(d / 2), h: r(h), mode, at: at(0, 0, z) });
const tube = (D: number, d: number, h: number, z: number, mode: "new" | "add" | "cut" = "add"): SolidFeature => ({ op: "tube", ro: r(D / 2), ri: r(d / 2), h: r(h), mode, at: at(0, 0, z) });
const pts = (list: [number, number][]) => list.map(([x, y]) => ({ x: r(x), y: r(y) }));

const rev = (list: [number, number][], mode: "new" | "add" | "cut" = "add", z = 0): SolidFeature => ({ op: "revolve", points: pts(list), mode, ...(z ? { at: at(0, 0, z) } : {}) });
const tan30 = Math.tan(Math.PI / 6);

// ---------------------------------------------------------------- metric threads
const M = ["M3", "M4", "M5", "M6", "M8", "M10", "M12", "M14", "M16", "M20", "M24", "M30"] as const;
type MSize = typeof M[number];
const D: Record<MSize, Num> = { M3: 3, M4: 4, M5: 5, M6: 6, M8: 8, M10: 10, M12: 12, M14: 14, M16: 16, M20: 20, M24: 24, M30: 30 };
const PITCH: Record<MSize, Num> = { M3: 0.5, M4: 0.7, M5: 0.8, M6: 1, M8: 1.25, M10: 1.5, M12: 1.75, M14: 2, M16: 2, M20: 2.5, M24: 3, M30: 3.5 };
/** ISO 4762 / DIN 912: head diameter dk, head height k, hex key s, key depth t (min). */
const ISO4762: Record<MSize, [Num, Num, Num, Num]> = { M3: [5.5, 3, 2.5, 1.3], M4: [7, 4, 3, 2], M5: [8.5, 5, 4, 2.5], M6: [10, 6, 5, 3], M8: [13, 8, 6, 4], M10: [16, 10, 8, 5], M12: [18, 12, 10, 6], M14: [21, 14, 12, 7], M16: [24, 16, 14, 8], M20: [30, 20, 17, 10], M24: [36, 24, 19, 12], M30: [45, 30, 22, 15.5] };
/** ISO 4017 / 4014 (DIN 933 / 931): across flats s, head height k, washer-face diameter dw, washer-face height c. */
const ISO4017: Record<MSize, [Num, Num, Num, Num]> = { M3: [5.5, 2, 4.6, 0.4], M4: [7, 2.8, 5.9, 0.4], M5: [8, 3.5, 6.9, 0.5], M6: [10, 4, 8.9, 0.5], M8: [13, 5.3, 11.6, 0.6], M10: [16, 6.4, 14.6, 0.6], M12: [18, 7.5, 16.6, 0.6], M14: [21, 8.8, 19.6, 0.6], M16: [24, 10, 22.5, 0.8], M20: [30, 12.5, 28.2, 0.8], M24: [36, 15, 33.6, 0.8], M30: [46, 18.7, 42.8, 0.8] };
/** ISO 7380: dk, k, s, t. */
const ISO7380: Partial<Record<MSize, [Num, Num, Num, Num]>> = { M3: [5.7, 1.65, 2, 1.04], M4: [7.6, 2.2, 2.5, 1.3], M5: [9.5, 2.75, 3, 1.56], M6: [10.5, 3.3, 4, 2.08], M8: [14, 4.4, 5, 2.6], M10: [17.5, 5.5, 6, 3.12], M12: [21, 6.6, 8, 4.16], M16: [28, 8.8, 10, 5.2] };
/** ISO 10642 (90° countersunk): dk, k, s, t. */
const ISO10642: Partial<Record<MSize, [Num, Num, Num, Num]>> = { M3: [6.72, 1.86, 2, 1.1], M4: [8.96, 2.48, 2.5, 1.5], M5: [11.2, 3.1, 3, 1.9], M6: [13.44, 3.72, 4, 2.2], M8: [17.92, 4.96, 5, 3], M10: [22.4, 6.2, 6, 3.6], M12: [26.88, 7.44, 8, 4.3], M16: [33.6, 8.8, 10, 4.8], M20: [40.32, 10.16, 12, 5.6] };
/** ISO 4026 / DIN 913: key s, key depth t (min). */
const DIN913: Partial<Record<MSize, [Num, Num]>> = { M3: [1.5, 1.2], M4: [2, 1.5], M5: [2.5, 2], M6: [3, 2], M8: [4, 3], M10: [5, 4], M12: [6, 4.8], M16: [8, 6.4], M20: [10, 8], M24: [12, 10] };
/** Nut heights: ISO 4032 regular, ISO 4035 thin, DIN 985 nylon insert (total). */
const ISO4032: Record<MSize, Num> = { M3: 2.4, M4: 3.2, M5: 4.7, M6: 5.2, M8: 6.8, M10: 8.4, M12: 10.8, M14: 12.8, M16: 14.8, M20: 18, M24: 21.5, M30: 25.6 };
const ISO4035: Record<MSize, Num> = { M3: 1.8, M4: 2.2, M5: 2.7, M6: 3.2, M8: 4, M10: 5, M12: 6, M14: 7, M16: 8, M20: 10, M24: 12, M30: 15 };
const DIN985: Record<MSize, Num> = { M3: 4, M4: 5, M5: 5, M6: 6, M8: 8, M10: 10, M12: 12, M14: 14, M16: 16, M20: 20, M24: 24, M30: 30 };
/** Washers: ISO 7089 (d1, d2, h), ISO 7093 large, DIN 127 B spring (d1, d2, s). */
const ISO7089: Record<MSize, [Num, Num, Num]> = { M3: [3.2, 7, 0.5], M4: [4.3, 9, 0.8], M5: [5.3, 10, 1], M6: [6.4, 12, 1.6], M8: [8.4, 16, 1.6], M10: [10.5, 20, 2], M12: [13, 24, 2.5], M14: [15, 28, 2.5], M16: [17, 30, 3], M20: [21, 37, 3], M24: [25, 44, 4], M30: [31, 56, 4] };
const ISO7093: Record<MSize, [Num, Num, Num]> = { M3: [3.2, 9, 0.8], M4: [4.3, 12, 1], M5: [5.3, 15, 1.2], M6: [6.4, 18, 1.6], M8: [8.4, 24, 2], M10: [10.5, 30, 2.5], M12: [13, 37, 3], M14: [15, 44, 3], M16: [17, 50, 3], M20: [22, 60, 4], M24: [26, 72, 5], M30: [33, 92, 6] };
const DIN127: Record<MSize, [Num, Num, Num]> = { M3: [3.1, 6.2, 0.8], M4: [4.1, 7.6, 0.9], M5: [5.1, 9.2, 1.2], M6: [6.1, 11.8, 1.6], M8: [8.2, 14.8, 2], M10: [10.2, 18.1, 2.2], M12: [12.2, 21.1, 2.5], M14: [14.2, 24.1, 3], M16: [16.2, 27.4, 3.5], M20: [20.2, 33.6, 4], M24: [24.5, 40, 5], M30: [30.5, 48.2, 6] };
export const SCREW_LENGTHS = [3, 4, 5, 6, 8, 10, 12, 14, 16, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 90, 100, 110, 120, 130, 140, 150, 160, 180, 200, 220, 240, 260, 280, 300];

const sz = (p: StdParams) => String(p.size) as MSize;
const sizes = (table: object) => Object.keys(table);
const lengthField = (max = 300): StdField => ({ key: "l", label: "الطول L (mm)", kind: "number", min: 2, max, preferred: SCREW_LENGTHS.filter(l => l <= max) });
const thread = (s: MSize) => `${s}×${PITCH[s]}`;
const minor = (s: MSize) => D[s] - 1.0825 * PITCH[s];
const REAL = "سن حقيقي";
const detailField: StdField = { key: "detail", label: "رسم السن", kind: "size", options: ["سن تجميلي (خفيف)", REAL] };
const gradeField = (options: string[]): StdField => ({ key: "grade", label: "درجة المادة", kind: "size", options });
const BOLT_GRADES = ["8.8", "10.9", "12.9", "A2-70", "A4-80"];
const NUT_GRADES = ["8", "10", "A2-70", "A4-80"];
const WASHER_GRADES = ["200 HV", "300 HV", "A2", "A4"];
const stainless = (p: StdParams) => /^A[24]/.test(String(p.grade ?? ""));

/**
 * Screw body below the seat (z = 0 down to -l): plain shank to the end of the thread, then either a cosmetic
 * thread (cylinder at the nominal diameter with a one-pitch chamfer) or a real ISO thread for `threadLen`.
 */
function shankFeatures(s: MSize, l: number, threadLen: number, real: boolean, under = 0): SolidFeature[] {
  const d = D[s], P = PITCH[s], plain = Math.max(0, l - threadLen);
  if (!real) return [rev([[0, -under], [d / 2, -under], [d / 2, -l + P], [d / 2 - P, -l], [0, -l]])];
  const out: SolidFeature[] = [];
  if (plain - under > 0.05) out.push(rev([[0, -under], [d / 2, -under], [d / 2, -plain], [0, -plain]]));
  out.push({ op: "thread", d: r(d), pitch: P, length: r(Math.min(l, threadLen) - (plain > 0 ? 0 : under)), mode: "add", at: at(0, 0, -l) });
  return out;
}

/** Hex socket: prism down to depth t with a 118° drill-point bottom. */
function socket(key: number, top: number, t: number): SolidFeature[] {
  const R = key / Math.sqrt(3), cone = R / Math.tan(59 * Math.PI / 180);
  return [hex(key, t + 0.02, top - t, "cut"), { op: "cone", r1: 0.01, r2: r(R), h: r(cone), mode: "cut", at: at(0, 0, top - t - cone) }];
}

/** 30° chamfer on the top (z = h) edge of a hex prism, starting at 0.95 × across flats. */
function hexChamfer(s: number, h: number, bottom = false): SolidFeature {
  const ra = s * 0.95 / 2, rc = s / Math.sqrt(3) + 0.5, dz = (rc - ra) * tan30;
  return bottom ? rev([[ra, -0.01], [rc, -0.01], [rc, dz]], "cut") : rev([[ra, h + 0.01], [rc, h + 0.01], [rc, h - dz]], "cut");
}

/** Nut hole: cosmetic (minor diameter) or real internal thread, with 120° countersinks on both faces. */
function nutHole(s: MSize, h: number, real: boolean): SolidFeature[] {
  const d = D[s], D1 = minor(s), cs = d * 1.05 / 2, depth = (cs - D1 / 2) / Math.tan(Math.PI / 3);
  const out: SolidFeature[] = [cyl(D1, h + 2, -1, "cut")];
  if (real) out.push({ op: "thread", d: r(d + 0.05), pitch: PITCH[s], length: r(h + 2 * PITCH[s]), mode: "cut", at: at(0, 0, -PITCH[s]) });
  out.push({ op: "cone", r1: r(cs), r2: r(D1 / 2), h: r(depth), mode: "cut", at: at(0, 0, -0.001) }, { op: "cone", r1: r(D1 / 2), r2: r(cs), h: r(depth), mode: "cut", at: at(0, 0, h - depth + 0.001) });
  return out;
}

const FASTENERS = "براغي وصواميل وورد";
const PINS = "مسامير وخوابير";
const BEARINGS = "رولمانات (محامل)";
const SECTIONS = "مقاطع حديد ومواسير";
const ALU = "بروفايلات ألمنيوم";

// ---------------------------------------------------------------- bearings
/** Deep-groove ball bearings (ISO 15): bore d, outside D, width B. */
export const BEARING_TABLE: Record<string, [Num, Num, Num]> = {
  "623": [3, 10, 4], "624": [4, 13, 5], "625": [5, 16, 5], "626": [6, 19, 6], "627": [7, 22, 7], "608": [8, 22, 7], "629": [9, 26, 8], "688": [8, 16, 5],
  "6800": [10, 19, 5], "6801": [12, 21, 5], "6900": [10, 22, 6], "6901": [12, 24, 6],
  "6000": [10, 26, 8], "6001": [12, 28, 8], "6002": [15, 32, 9], "6003": [17, 35, 10], "6004": [20, 42, 12], "6005": [25, 47, 12], "6006": [30, 55, 13], "6007": [35, 62, 14], "6008": [40, 68, 15], "6009": [45, 75, 16], "6010": [50, 80, 16], "6011": [55, 90, 18], "6012": [60, 95, 18],
  "6200": [10, 30, 9], "6201": [12, 32, 10], "6202": [15, 35, 11], "6203": [17, 40, 12], "6204": [20, 47, 14], "6205": [25, 52, 15], "6206": [30, 62, 16], "6207": [35, 72, 17], "6208": [40, 80, 18], "6209": [45, 85, 19], "6210": [50, 90, 20], "6211": [55, 100, 21], "6212": [60, 110, 22],
  "6300": [10, 35, 11], "6301": [12, 37, 12], "6302": [15, 42, 13], "6303": [17, 47, 14], "6304": [20, 52, 15], "6305": [25, 62, 17], "6306": [30, 72, 19], "6307": [35, 80, 21], "6308": [40, 90, 23], "6309": [45, 100, 25], "6310": [50, 110, 27]
};
/** Single-direction thrust ball bearings (ISO 104): d, D, H. */
export const THRUST_TABLE: Record<string, [Num, Num, Num]> = {
  "51100": [10, 24, 9], "51101": [12, 26, 9], "51102": [15, 28, 9], "51103": [17, 30, 9], "51104": [20, 35, 10], "51105": [25, 42, 11], "51106": [30, 47, 11], "51107": [35, 52, 12], "51108": [40, 60, 13]
};
/** Ring chamfer r_s min (ISO 582) from the bearing width/size. */
const ringChamfer = (D2: number) => D2 <= 16 ? 0.2 : D2 <= 28 ? 0.3 : D2 <= 47 ? 0.6 : D2 <= 80 ? 1 : 1.1;
/** Arc points (centre cx, cy, radius rr) from a1 to a2 degrees. */
const arc = (cx: number, cy: number, rr: number, a1: number, a2: number, n = 8): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = (a1 + (a2 - a1) * i / n) * Math.PI / 180; return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)] as [number, number]; });

/** Deep-groove ball bearing: two rings with raceway grooves, balls, a two-piece cage and optional shields/seals. */
function deepGroove(d: number, D2: number, B: number, seal: string): SolidFeature[] {
  const dm = (d + D2) / 2, Dw = 0.3 * (D2 - d), rs = ringChamfer(D2), gr = Dw * 0.52, sh = Dw * 0.35, mid = B / 2;
  const outerIn = dm / 2 + sh, innerOut = dm / 2 - sh, alpha = Math.acos(sh / gr) * 180 / Math.PI, h0 = Math.sqrt(gr * gr - sh * sh);
  const outer: [number, number][] = [[outerIn, 0], [D2 / 2 - rs, 0], [D2 / 2, rs], [D2 / 2, B - rs], [D2 / 2 - rs, B], [outerIn, B], [outerIn, mid + h0], ...arc(dm / 2, mid, gr, alpha, -alpha, 10).slice(1, -1), [outerIn, mid - h0]];
  const inner: [number, number][] = [[d / 2 + rs, 0], [innerOut, 0], [innerOut, mid - h0], ...arc(dm / 2, mid, gr, 180 + alpha, 180 - alpha, 10).slice(1, -1), [innerOut, mid + h0], [innerOut, B], [d / 2 + rs, B], [d / 2, B - rs], [d / 2, rs]];
  const z = Math.max(6, Math.floor(Math.PI * dm / (Dw * 1.3)));
  const f: SolidFeature[] = [rev(outer, "new"), rev(inner)];
  for (let i = 0; i < z; i++) { const a = 2 * Math.PI * i / z; f.push({ op: "sphere", r: r(Dw / 2 - 0.01), mode: "add", at: at(dm / 2 * Math.cos(a), dm / 2 * Math.sin(a), mid) }); }
  // pressed-steel cage halves either side of the ball centre line
  for (const side of [-1, 1]) f.push(tube(dm + Dw * 0.5, dm - Dw * 0.5, Dw * 0.12, mid + side * Dw * 0.42 - (side < 0 ? Dw * 0.12 : 0)));
  if (seal !== "مفتوح") { const t = Math.max(0.3, B * 0.04); for (const zz of [0.25, B - 0.25 - t]) f.push(tube(outerIn * 2 + 0.6, innerOut * 2 - 0.2, t, zz)); }
  return f;
}

// ---------------------------------------------------------------- steel sections
/** IPE (EN 10365): h, b, tw, tf, root radius r. */
const IPE: Record<string, [Num, Num, Num, Num, Num]> = { IPE80: [80, 46, 3.8, 5.2, 5], IPE100: [100, 55, 4.1, 5.7, 7], IPE120: [120, 64, 4.4, 6.3, 7], IPE140: [140, 73, 4.7, 6.9, 7], IPE160: [160, 82, 5, 7.4, 9], IPE180: [180, 91, 5.3, 8, 9], IPE200: [200, 100, 5.6, 8.5, 12], IPE220: [220, 110, 5.9, 9.2, 12], IPE240: [240, 120, 6.2, 9.8, 15], IPE270: [270, 135, 6.6, 10.2, 15], IPE300: [300, 150, 7.1, 10.7, 15], IPE330: [330, 160, 7.5, 11.5, 18], IPE360: [360, 170, 8, 12.7, 18], IPE400: [400, 180, 8.6, 13.5, 21], IPE450: [450, 190, 9.4, 14.6, 21], IPE500: [500, 200, 10.2, 16, 21], IPE600: [600, 220, 12, 19, 24] };
/** HEA (EN 10365): h, b, tw, tf, r. */
const HEA: Record<string, [Num, Num, Num, Num, Num]> = { HEA100: [96, 100, 5, 8, 12], HEA120: [114, 120, 5, 8, 12], HEA140: [133, 140, 5.5, 8.5, 12], HEA160: [152, 160, 6, 9, 15], HEA180: [171, 180, 6, 9.5, 15], HEA200: [190, 200, 6.5, 10, 18], HEA220: [210, 220, 7, 11, 18], HEA240: [230, 240, 7.5, 12, 21], HEA260: [250, 260, 7.5, 12.5, 24], HEA280: [270, 280, 8, 13, 24], HEA300: [290, 300, 8.5, 14, 27] };
/** UPN (DIN 1026-1): h, b, tw, tf (8 % flange taper, root radius r1 = tf, toe radius r2 = tf / 2). */
const UPN: Record<string, [Num, Num, Num, Num]> = { UPN80: [80, 45, 6, 8], UPN100: [100, 50, 6, 8.5], UPN120: [120, 55, 7, 9], UPN140: [140, 60, 7, 10], UPN160: [160, 65, 7.5, 10.5], UPN180: [180, 70, 8, 11], UPN200: [200, 75, 8.5, 11.5], UPN220: [220, 80, 9, 12.5], UPN240: [240, 85, 9.5, 13], UPN260: [260, 90, 10, 14], UPN300: [300, 100, 10, 16] };
/** Equal angles (EN 10056-1): "a×t" → root radius r1, toe radius r2. */
const ANGLES: Record<string, [Num, Num]> = { "20×3": [3.5, 2], "25×3": [3.5, 2], "30×3": [5, 2.5], "35×4": [5, 2.5], "40×4": [6, 3], "45×5": [7, 3.5], "50×5": [7, 3.5], "60×6": [8, 4], "70×7": [9, 4.5], "80×8": [10, 5], "90×9": [11, 5.5], "100×10": [12, 6], "120×12": [13, 6.5] };
/** Steel pipes (EN 10220): outside diameter × wall. */
const PIPES = ["21.3×2.6", "26.9×2.6", "33.7×3.2", "42.4×3.2", "48.3×3.2", "60.3×3.6", "76.1×3.6", "88.9×4", "114.3×4.5", "139.7×5", "168.3×5.6", "219.1×6.3"];
/** Hollow sections (EN 10219): w × h × t (outer corner radius 2t, inner t for t ≤ 6). */
const BOXES = ["20×20×2", "25×25×2", "30×30×2", "40×40×2", "40×40×3", "50×50×3", "60×60×3", "80×80×4", "100×100×4", "40×20×2", "50×30×2", "60×40×3", "80×40×3", "100×50×4", "120×60×4"];
const nums = (s: string) => s.split("×").map(Number);

/** I/H section with root radii, as one closed outline. */
function iSection(h: Num, b: Num, tw: Num, tf: Num, rr: Num): SolidFeature {
  const y1 = -h / 2 + tf, y2 = h / 2 - tf, x = tw / 2;
  const out: [number, number][] = [[-b / 2, -h / 2], [b / 2, -h / 2], [b / 2, y1],
    ...arc(x + rr, y1 + rr, rr, 270, 180, 6), ...arc(x + rr, y2 - rr, rr, 180, 90, 6),
    [b / 2, y2], [b / 2, h / 2], [-b / 2, h / 2], [-b / 2, y2],
    ...arc(-x - rr, y2 - rr, rr, 90, 0, 6), ...arc(-x - rr, y1 + rr, rr, 0, -90, 6), [-b / 2, y1]];
  return { op: "extrude", mode: "new", h: 1, profile: { kind: "points", points: pts(out) } };
}
/** UPN with 8 % flange taper, root and toe radii. */
function upnSection(h: Num, b: Num, tw: Num, tf: Num): SolidFeature {
  const xm = tw + (b - tw) / 2, slope = 0.08, r1 = tf, r2 = tf / 2;
  const tIn = (x: number) => tf + (xm - x) * slope; // flange thickness at x
  const lower: [number, number][] = [[b, -h / 2], [b, -h / 2 + tIn(b) - r2], ...arc(b - r2, -h / 2 + tIn(b) - r2, r2, 0, 90, 4).slice(1), ...arc(tw + r1, -h / 2 + tIn(tw) + r1, r1, 270, 180, 6)];
  const upper: [number, number][] = lower.map(([x, y]) => [x, -y] as [number, number]).reverse();
  return { op: "extrude", mode: "new", h: 1, profile: { kind: "points", points: pts([[0, -h / 2], ...lower, ...upper, [0, h / 2]]) } };
}
/** Equal angle with root and toe radii. */
function angleSection(a: Num, t: Num, r1: Num, r2: Num): SolidFeature {
  const out: [number, number][] = [[0, 0], [a, 0], [a, t - r2], ...arc(a - r2, t - r2, r2, 0, 90, 4).slice(1), ...arc(t + r1, t + r1, r1, 270, 180, 6), ...arc(t - r2, a - r2, r2, 0, 90, 4).slice(0, -1), [t - r2, a], [0, a]];
  return { op: "extrude", mode: "new", h: 1, profile: { kind: "points", points: pts(out) } };
}
const withLength = (f: SolidFeature, l: number): SolidFeature => ({ ...f, h: r(l) } as SolidFeature);

/** Aluminium T-slot profiles: size → slot width. */
const ALU_SLOT: Record<string, Num> = { "2020": 6, "3030": 8, "4040": 8, "4545": 10, "4080": 8, "8080": 10 };
function aluProfile(code: string, l: number): SolidFeature[] {
  const w = Number(code.slice(0, 2)), h = Number(code.slice(2)), slot = ALU_SLOT[code], unit = w >= 40 && code !== "4545" ? 40 : w;
  const depth = unit * 0.28, lip = unit * 0.09, nx = Math.round(w / unit), ny = Math.round(h / unit);
  const f: SolidFeature[] = [{ op: "extrude", mode: "new", h: r(l), profile: { kind: "rect", w, h, r: r(unit * 0.04) } }];
  const cut = (x: number, y: number, ww: number, hh: number): SolidFeature => ({ op: "box", w: r(ww), d: r(hh), h: r(l + 2), mode: "cut", at: at(x, y, -1) });
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) f.push({ op: "cylinder", r: r(unit * 0.105), h: r(l + 2), mode: "cut", at: at(-w / 2 + unit / 2 + i * unit, -h / 2 + unit / 2 + j * unit, -1) });
  for (let j = 0; j < ny; j++) for (const s of [-1, 1]) { const y = -h / 2 + unit / 2 + j * unit; f.push(cut(s * (w / 2 - lip / 2), y, lip + 0.1, slot), cut(s * (w / 2 - lip - depth / 2), y, depth, slot * 1.9)); }
  for (let i = 0; i < nx; i++) for (const s of [-1, 1]) { const x = -w / 2 + unit / 2 + i * unit; f.push(cut(x, s * (h / 2 - lip / 2), slot, lip + 0.1), cut(x, s * (h / 2 - lip - depth / 2), slot * 1.9, depth)); }
  return f;
}

const screwName = (title: string, std: string) => (p: StdParams) => `${title} ${std} - ${thread(sz(p))}×${p.l} - ${p.grade}`;
const nutName = (title: string, std: string) => (p: StdParams) => `${title} ${std} - ${thread(sz(p))} - ${p.grade}`;
const real = (p: StdParams) => p.detail === REAL;

export const STANDARDS: StdDef[] = [
  // ------------------------------------------------------------- screws
  {
    id: "iso4762", category: FASTENERS, standard: "ISO 4762 / DIN 912", label: "برغي ألن رأس أسطواني (سداسي داخلي)", material: "فولاذ", color: "#3a3d42",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: sizes(ISO4762) }, lengthField(), gradeField(BOLT_GRADES), detailField], defaults: { size: "M8", l: 30, grade: "12.9", detail: "سن تجميلي (خفيف)" },
    name: screwName("برغي ألن", "ISO 4762"),
    features: p => {
      const s = sz(p), [dk, k, key, t] = ISO4762[s], l = Number(p.l), d = D[s], rf = d * 0.06, c = k * 0.06;
      const b = 2 * d + 12, threadLen = l - b > d * 0.5 ? b : l - rf;
      return [rev([[0, 0], [0, k], [dk / 2 - c, k], [dk / 2, k - c], [dk / 2, 0], [d / 2 + rf, 0], [d / 2, -rf], [0, -rf]], "new"), ...shankFeatures(s, l, threadLen, real(p), rf), ...socket(key, k, t)];
    }
  },
  {
    id: "iso4017", category: FASTENERS, standard: "ISO 4017 / DIN 933", label: "برغي سداسي الرأس (تسنين كامل)", material: "فولاذ", color: "#7d848c",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: sizes(ISO4017) }, lengthField(), gradeField(BOLT_GRADES), detailField], defaults: { size: "M10", l: 40, grade: "8.8", detail: "سن تجميلي (خفيف)" },
    name: screwName("برغي سداسي", "ISO 4017"),
    features: p => { const s = sz(p), [w, k, dw, c] = ISO4017[s], l = Number(p.l); return [cyl(dw, c, 0, "new"), hex(w, k - c, c), hexChamfer(w, k), ...shankFeatures(s, l, l - 2 * PITCH[s], real(p))]; }
  },
  {
    id: "iso4014", category: FASTENERS, standard: "ISO 4014 / DIN 931", label: "برغي سداسي الرأس (تسنين جزئي)", material: "فولاذ", color: "#7d848c",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: sizes(ISO4017) }, lengthField(), gradeField(BOLT_GRADES), detailField], defaults: { size: "M12", l: 80, grade: "8.8", detail: "سن تجميلي (خفيف)" },
    name: p => { const d = D[sz(p)], l = Number(p.l), b = l <= 125 ? 2 * d + 6 : l <= 200 ? 2 * d + 12 : 2 * d + 25; return `برغي سداسي ISO 4014 - ${thread(sz(p))}×${l} - ${p.grade} (طول السن ${Math.min(b, l)})`; },
    features: p => { const s = sz(p), [w, k, dw, c] = ISO4017[s], l = Number(p.l), d = D[s], b = l <= 125 ? 2 * d + 6 : l <= 200 ? 2 * d + 12 : 2 * d + 25; return [cyl(dw, c, 0, "new"), hex(w, k - c, c), hexChamfer(w, k), ...shankFeatures(s, l, Math.min(b, l - 2 * PITCH[s]), real(p))]; }
  },
  {
    id: "iso7380", category: FASTENERS, standard: "ISO 7380", label: "برغي ألن رأس مدوّر (زرّ)", material: "فولاذ", color: "#3a3d42",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: sizes(ISO7380) }, lengthField(100), gradeField(["10.9", "A2-70", "A4-80"]), detailField], defaults: { size: "M6", l: 16, grade: "10.9", detail: "سن تجميلي (خفيف)" },
    name: screwName("برغي رأس مدوّر", "ISO 7380"),
    features: p => {
      const s = sz(p), [dk, k, key, t] = ISO7380[s]!, R = (k * k + (dk / 2) ** 2) / (2 * k), l = Number(p.l);
      const dome: [number, number][] = [[0, 0], [dk / 2, 0]];
      for (let i = 1; i <= 10; i++) { const x = dk / 2 * (1 - i / 10); dome.push([x, Math.sqrt(R * R - x * x) - (R - k)]); }
      return [rev(dome, "new"), ...shankFeatures(s, l, l - PITCH[s], real(p)), ...socket(key, k, t)];
    }
  },
  {
    id: "iso10642", category: FASTENERS, standard: "ISO 10642 / DIN 7991", label: "برغي ألن رأس غاطس (مسطح)", material: "فولاذ", color: "#3a3d42",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: sizes(ISO10642) }, lengthField(200), gradeField(["10.9", "12.9", "A2-70"]), detailField], defaults: { size: "M6", l: 20, grade: "10.9", detail: "سن تجميلي (خفيف)" },
    name: screwName("برغي غاطس", "ISO 10642"),
    features: p => { const s = sz(p), [dk, k, key, t] = ISO10642[s]!, l = Number(p.l), d = D[s]; return [rev([[0, -k], [d / 2, -k], [dk / 2, -0.15], [dk / 2, 0], [0, 0]], "new"), ...shankFeatures(s, l, Math.min(l, 2 * d + 12), real(p), k), ...socket(key, 0, t)]; }
  },
  {
    id: "din913", category: FASTENERS, standard: "ISO 4026 / DIN 913", label: "برغي تثبيت بدون رأس (دودة)", material: "فولاذ", color: "#3a3d42",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: sizes(DIN913) }, lengthField(60), gradeField(["45H", "A2"]), detailField], defaults: { size: "M5", l: 8, grade: "45H", detail: "سن تجميلي (خفيف)" },
    name: screwName("برغي دودة", "ISO 4026"),
    features: p => {
      const s = sz(p), [key, t] = DIN913[s]!, l = Number(p.l), d = D[s], P = PITCH[s];
      const body: SolidFeature = real(p) ? { op: "thread", d, pitch: P, length: r(l), mode: "new", at: at(0, 0, -l) } : rev([[0, -l], [d / 2 - P, -l], [d / 2, -l + P], [d / 2, -P], [d / 2 - P, 0], [0, 0]], "new");
      return [body, ...socket(key, 0, Math.min(t, l * 0.7))];
    }
  },
  {
    id: "din975", category: FASTENERS, standard: "DIN 975", label: "عمود مسنن (قضيب مقلوظ)", material: "فولاذ", color: "#9aa1aa",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: [...M] }, { key: "l", label: "الطول L (mm)", kind: "number", min: 10, max: 3000, preferred: [500, 1000, 2000, 3000] }, gradeField(["4.8", "8.8", "A2"]), detailField], defaults: { size: "M10", l: 1000, grade: "4.8", detail: "سن تجميلي (خفيف)" },
    name: p => `عمود مقلوظ DIN 975 - ${thread(sz(p))}×${p.l} - ${p.grade}`,
    features: p => { const s = sz(p), l = Number(p.l), d = D[s], P = PITCH[s]; return real(p) && l / P <= 400 ? [{ op: "thread", d, pitch: P, length: r(l), mode: "new" }] : [rev([[0, 0], [d / 2 - P / 2, 0], [d / 2, P / 2], [d / 2, l - P / 2], [d / 2 - P / 2, l], [0, l]], "new")]; }
  },
  // ------------------------------------------------------------- nuts
  {
    id: "iso4032", category: FASTENERS, standard: "ISO 4032 / DIN 934", label: "صامولة سداسية", material: "فولاذ", color: "#7d848c",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: [...M] }, gradeField(NUT_GRADES), detailField], defaults: { size: "M8", grade: "8", detail: "سن تجميلي (خفيف)" },
    name: nutName("صامولة", "ISO 4032"),
    features: p => { const s = sz(p), w = ISO4017[s][0], m = ISO4032[s]; return [hex(w, m, 0, "new"), hexChamfer(w, m), hexChamfer(w, m, true), ...nutHole(s, m, real(p))]; }
  },
  {
    id: "iso4035", category: FASTENERS, standard: "ISO 4035 / DIN 439", label: "صامولة سداسية رفيعة (قفل)", material: "فولاذ", color: "#7d848c",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: [...M] }, gradeField(["04", "05", "A2-035"]), detailField], defaults: { size: "M8", grade: "04", detail: "سن تجميلي (خفيف)" },
    name: nutName("صامولة رفيعة", "ISO 4035"),
    features: p => { const s = sz(p), w = ISO4017[s][0], m = ISO4035[s]; return [hex(w, m, 0, "new"), hexChamfer(w, m), hexChamfer(w, m, true), ...nutHole(s, m, real(p))]; }
  },
  {
    id: "din985", category: FASTENERS, standard: "DIN 985", label: "صامولة بحلقة نايلون (لا تفك)", material: "فولاذ", color: "#7d848c",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: [...M] }, gradeField(NUT_GRADES), detailField], defaults: { size: "M8", grade: "8", detail: "سن تجميلي (خفيف)" },
    name: nutName("صامولة نايلون", "DIN 985"),
    features: p => {
      const s = sz(p), h = DIN985[s], w = ISO4017[s][0], m = h * 0.72, top = w * 0.48;
      return [hex(w, m, 0, "new"), hexChamfer(w, m, true), rev([[minor(s) / 2, m - 0.01], [top, m - 0.01], [top, h - (h - m) * 0.35], [top - (h - m) * 0.35, h], [minor(s) / 2, h]]), ...nutHole(s, m, real(p)), cyl(D[s] * 0.9, h - m + 1, m - 0.5, "cut")];
    }
  },
  // ------------------------------------------------------------- washers
  {
    id: "iso7089", category: FASTENERS, standard: "ISO 7089 / DIN 125-A", label: "وردة مسطحة", material: "فولاذ", color: "#a7adb5",
    fields: [{ key: "size", label: "للبرغي", kind: "size", options: [...M] }, gradeField(WASHER_GRADES)], defaults: { size: "M8", grade: "200 HV" },
    name: p => `وردة ISO 7089 - ${D[sz(p)]} - ${p.grade}`,
    features: p => { const [d1, d2, h] = ISO7089[sz(p)]; return [tube(d2, d1, h, 0, "new")]; }
  },
  {
    id: "iso7093", category: FASTENERS, standard: "ISO 7093-1", label: "وردة عريضة", material: "فولاذ", color: "#a7adb5",
    fields: [{ key: "size", label: "للبرغي", kind: "size", options: [...M] }, gradeField(WASHER_GRADES)], defaults: { size: "M8", grade: "200 HV" },
    name: p => `وردة عريضة ISO 7093 - ${D[sz(p)]} - ${p.grade}`,
    features: p => { const [d1, d2, h] = ISO7093[sz(p)]; return [tube(d2, d1, h, 0, "new")]; }
  },
  {
    id: "din127", category: FASTENERS, standard: "DIN 127 B", label: "وردة زنبركية (سبرينغ)", material: "فولاذ", color: "#3a3d42",
    fields: [{ key: "size", label: "للبرغي", kind: "size", options: [...M] }, gradeField(["فولاذ نوابض", "A2"])], defaults: { size: "M8", grade: "فولاذ نوابض" },
    name: p => `وردة سبرينغ DIN 127 B - ${sz(p)} - ${p.grade}`,
    features: p => {
      // split ring: the two ends of the cut are lifted by one thickness, as a real spring washer is
      const [d1, d2, sh] = DIN127[sz(p)], w = (d2 - d1) / 2;
      return [tube(d2, d1, sh, 0, "new"), { op: "box", w: r(w + 1), d: r(sh * 0.6), h: r(sh + 2), mode: "cut", at: at(d1 / 2 + w / 2, 0, -1) }, { op: "box", w: r(w), d: r(sh * 2), h: r(sh * 0.5), mode: "add", at: at(d1 / 2 + w / 2, -sh * 1.3, sh) }];
    }
  },
  // ------------------------------------------------------------- pins and keys
  {
    id: "iso2338", category: PINS, standard: "ISO 2338 / DIN 7", label: "خابور أسطواني (دبوس توجيه)", material: "فولاذ", color: "#a7adb5",
    fields: [{ key: "d", label: "القطر d (mm)", kind: "number", min: 1, max: 30, preferred: [2, 3, 4, 5, 6, 8, 10, 12, 16, 20] }, { key: "l", label: "الطول L (mm)", kind: "number", min: 4, max: 200, preferred: [6, 8, 10, 12, 16, 20, 24, 30, 40, 50, 60] }, { key: "tol", label: "التفاوت", kind: "size", options: ["m6", "h8"] }],
    defaults: { d: 6, l: 20, tol: "m6" }, name: p => `خابور ISO 2338 - ${p.d} ${p.tol} × ${p.l} - St`,
    features: p => { const d = Number(p.d), l = Number(p.l), c = d <= 3 ? 0.5 : d <= 4 ? 0.63 : d <= 5 ? 0.8 : d <= 6 ? 1.2 : d <= 8 ? 1.6 : d <= 10 ? 2 : d <= 12 ? 2.5 : d <= 16 ? 3 : 3.5; const e = Math.min(c * 0.5, d * 0.15); return [rev([[0, 0], [d / 2 - e, 0], [d / 2, e], [d / 2, l - e], [d / 2 - e, l], [0, l]], "new")]; }
  },
  {
    id: "din6885", category: PINS, standard: "DIN 6885 A", label: "خابور تثبيت (Key) حسب قطر العمود", material: "فولاذ", color: "#a7adb5",
    fields: [{ key: "shaft", label: "قطر العمود (mm)", kind: "number", min: 6, max: 95, preferred: [10, 12, 16, 20, 25, 30, 35, 40, 50, 60] }, { key: "l", label: "طول الخابور (mm)", kind: "number", min: 6, max: 250, preferred: [10, 14, 18, 22, 28, 32, 40, 50, 63, 80] }],
    defaults: { shaft: 25, l: 32 },
    name: p => { const [b, h] = keySize(Number(p.shaft)); return `خابور DIN 6885 A - ${b}×${h}×${p.l} - C45 (عمود Ø${p.shaft}، مجرى العمود ${keyDepth(b)} mm)`; },
    features: p => { const [b, h] = keySize(Number(p.shaft)), l = Number(p.l), e = b <= 6 ? 0.2 : b <= 12 ? 0.3 : 0.5; return [{ op: "extrude", mode: "new", h: r(h), profile: { kind: "rect", w: r(l), h: r(b), r: r(b / 2 - 0.01) } }, { op: "chamfer", d: r(e) }]; }
  },
  // ------------------------------------------------------------- bearings
  {
    id: "iso15", category: BEARINGS, standard: "ISO 15", label: "رولمان كريات (Deep groove)", material: "فولاذ", color: "#b9c0c8",
    fields: [{ key: "code", label: "الرقم", kind: "size", options: Object.keys(BEARING_TABLE) }, { key: "seal", label: "الغطاء", kind: "size", options: ["2Z (معدن)", "2RS (مطاط)", "مفتوح"] }], defaults: { code: "6204", seal: "2Z (معدن)" },
    name: p => { const [d, D2, B] = BEARING_TABLE[String(p.code)], suffix = String(p.seal).startsWith("2Z") ? "-2Z" : String(p.seal).startsWith("2RS") ? "-2RS" : ""; return `رولمان ${p.code}${suffix} (${d}×${D2}×${B})`; },
    features: p => { const [d, D2, B] = BEARING_TABLE[String(p.code)]; return deepGroove(d, D2, B, String(p.seal)); }
  },
  {
    id: "iso104", category: BEARINGS, standard: "ISO 104", label: "رولمان دفع (Thrust)", material: "فولاذ", color: "#b9c0c8",
    fields: [{ key: "code", label: "الرقم", kind: "size", options: Object.keys(THRUST_TABLE) }], defaults: { code: "51104" },
    name: p => { const [d, D2, H] = THRUST_TABLE[String(p.code)]; return `رولمان دفع ${p.code} (${d}×${D2}×${H})`; },
    features: p => {
      const [d, D2, H] = THRUST_TABLE[String(p.code)], w = H * 0.3, dm = (d + D2) / 2, Dw = H - 2 * w + 1.2, z = Math.max(8, Math.floor(Math.PI * dm / (Dw * 1.25))), rs = ringChamfer(D2) * 0.6;
      const washer = (inner: number, outer: number, z0: number, mode: "new" | "add"): SolidFeature => rev([[inner / 2 + rs, z0], [outer / 2 - rs, z0], [outer / 2, z0 + rs], [outer / 2, z0 + w - rs], [outer / 2 - rs, z0 + w], [inner / 2 + rs, z0 + w], [inner / 2, z0 + w - rs], [inner / 2, z0 + rs]], mode);
      // shaft washer (bore d) at the bottom, housing washer (outside D) at the top, balls in a cage between
      const f: SolidFeature[] = [washer(d, D2 - 0.4, 0, "new"), washer(d + 0.4, D2, H - w, "add")];
      for (let i = 0; i < z; i++) { const a = 2 * Math.PI * i / z; f.push({ op: "sphere", r: r(Dw / 2), mode: "add", at: at(dm / 2 * Math.cos(a), dm / 2 * Math.sin(a), H / 2) }); }
      f.push(tube(dm + Dw * 0.55, dm - Dw * 0.55, Dw * 0.35, H / 2 - Dw * 0.175));
      return f;
    }
  },
  // ------------------------------------------------------------- steel sections
  {
    id: "ipe", category: SECTIONS, standard: "EN 10365 / DIN 1025-5", label: "جسر حديد IPE", material: "فولاذ", color: "#6b7a8a",
    fields: [{ key: "size", label: "المقطع", kind: "size", options: Object.keys(IPE) }, { key: "l", label: "الطول (mm)", kind: "number", min: 10, max: 12000, preferred: [1000, 2000, 3000, 6000, 12000] }, gradeField(["S235JR", "S275JR", "S355JR"])], defaults: { size: "IPE200", l: 2000, grade: "S235JR" },
    name: p => `${p.size} - ${p.grade} طول ${p.l}`, features: p => { const [h, b, tw, tf, rr] = IPE[String(p.size)]; return [withLength(iSection(h, b, tw, tf, rr), Number(p.l))]; }
  },
  {
    id: "hea", category: SECTIONS, standard: "EN 10365 / DIN 1025-3", label: "جسر حديد HEA (عريض)", material: "فولاذ", color: "#6b7a8a",
    fields: [{ key: "size", label: "المقطع", kind: "size", options: Object.keys(HEA) }, { key: "l", label: "الطول (mm)", kind: "number", min: 10, max: 12000, preferred: [1000, 2000, 3000, 6000, 12000] }, gradeField(["S235JR", "S275JR", "S355JR"])], defaults: { size: "HEA200", l: 2000, grade: "S235JR" },
    name: p => `${p.size} - ${p.grade} طول ${p.l}`, features: p => { const [h, b, tw, tf, rr] = HEA[String(p.size)]; return [withLength(iSection(h, b, tw, tf, rr), Number(p.l))]; }
  },
  {
    id: "upn", category: SECTIONS, standard: "DIN 1026-1", label: "حديد مجرى UPN", material: "فولاذ", color: "#6b7a8a",
    fields: [{ key: "size", label: "المقطع", kind: "size", options: Object.keys(UPN) }, { key: "l", label: "الطول (mm)", kind: "number", min: 10, max: 12000, preferred: [1000, 2000, 3000, 6000, 12000] }, gradeField(["S235JR", "S275JR", "S355JR"])], defaults: { size: "UPN100", l: 2000, grade: "S235JR" },
    name: p => `${p.size} - ${p.grade} طول ${p.l}`,
    features: p => { const [h, b, tw, tf] = UPN[String(p.size)]; return [withLength(upnSection(h, b, tw, tf), Number(p.l))]; }
  },
  {
    id: "angle", category: SECTIONS, standard: "EN 10056-1", label: "زاوية حديد متساوية L", material: "فولاذ", color: "#6b7a8a",
    fields: [{ key: "size", label: "المقاس a×t", kind: "size", options: Object.keys(ANGLES) }, { key: "l", label: "الطول (mm)", kind: "number", min: 10, max: 12000, preferred: [1000, 2000, 6000] }, gradeField(["S235JR", "S275JR", "S355JR"])], defaults: { size: "40×4", l: 1000, grade: "S235JR" },
    name: p => `زاوية L${p.size} - ${p.grade} طول ${p.l}`,
    features: p => { const [a, t] = nums(String(p.size)), [r1, r2] = ANGLES[String(p.size)]; return [withLength(angleSection(a, t, r1, r2), Number(p.l))]; }
  },
  {
    id: "rhs", category: SECTIONS, standard: "EN 10219-2", label: "بروفيل حديد مربع / مستطيل (علبة)", material: "فولاذ", color: "#6b7a8a",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: BOXES }, { key: "l", label: "الطول (mm)", kind: "number", min: 10, max: 12000, preferred: [1000, 2000, 6000] }, gradeField(["S235JRH", "S355J2H"])], defaults: { size: "40×40×2", l: 1000, grade: "S235JRH" },
    name: p => `علبة ${p.size} - ${p.grade} طول ${p.l}`,
    features: p => { const [w, h, t] = nums(String(p.size)), l = Number(p.l); return [{ op: "extrude", mode: "new", h: r(l), profile: { kind: "rect", w, h, r: r(t * 2) } }, { op: "extrude", mode: "cut", h: r(l + 2), at: at(0, 0, -1), profile: { kind: "rect", w: r(w - 2 * t), h: r(h - 2 * t), r: r(t) } }]; }
  },
  {
    id: "pipe", category: SECTIONS, standard: "EN 10220", label: "ماسورة حديد", material: "فولاذ", color: "#6b7a8a",
    fields: [{ key: "size", label: "القطر × السماكة", kind: "size", options: PIPES }, { key: "l", label: "الطول (mm)", kind: "number", min: 10, max: 12000, preferred: [1000, 2000, 6000] }, gradeField(["P235TR1", "P235GH", "S355J2H"])], defaults: { size: "48.3×3.2", l: 1000, grade: "P235TR1" },
    name: p => `ماسورة Ø${p.size} - ${p.grade} طول ${p.l}`,
    features: p => { const [od, t] = nums(String(p.size)); return [tube(od, od - 2 * t, Number(p.l), 0, "new")]; }
  },
  {
    id: "flat", category: SECTIONS, standard: "EN 10058", label: "حديد مبطّح (لامة)", material: "فولاذ", color: "#6b7a8a",
    fields: [{ key: "w", label: "العرض (mm)", kind: "number", min: 10, max: 400, preferred: [20, 25, 30, 40, 50, 60, 80, 100] }, { key: "t", label: "السماكة (mm)", kind: "number", min: 2, max: 60, preferred: [3, 4, 5, 6, 8, 10, 12, 15, 20] }, { key: "l", label: "الطول (mm)", kind: "number", min: 10, max: 6000 }],
    defaults: { w: 40, t: 5, l: 500 }, name: p => `لامة EN 10058 - ${p.w}×${p.t} طول ${p.l} - S235JR`,
    features: p => [{ op: "box", mode: "new", w: r(Number(p.w)), d: r(Number(p.t)), h: r(Number(p.l)) }]
  },
  {
    id: "round", category: SECTIONS, standard: "EN 10060", label: "حديد مدوّر (عمود مصمت)", material: "فولاذ", color: "#9aa1aa",
    fields: [{ key: "d", label: "القطر (mm)", kind: "number", min: 3, max: 300, preferred: [6, 8, 10, 12, 16, 20, 25, 30, 40, 50] }, { key: "l", label: "الطول (mm)", kind: "number", min: 10, max: 6000 }],
    defaults: { d: 20, l: 500 }, name: p => `عمود EN 10060 - Ø${p.d} طول ${p.l}`, features: p => [cyl(Number(p.d), Number(p.l), 0, "new")]
  },
  // ------------------------------------------------------------- aluminium
  {
    id: "alu-tslot", category: ALU, standard: "T-slot", label: "بروفايل ألمنيوم بمجاري T", material: "ألمنيوم", color: "#c3c9cf",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: Object.keys(ALU_SLOT) }, { key: "l", label: "الطول (mm)", kind: "number", min: 10, max: 6000, preferred: [200, 300, 500, 1000, 1500, 2000] }],
    defaults: { size: "4040", l: 500 }, name: p => `بروفايل ألمنيوم ${p.size} مجرى ${ALU_SLOT[String(p.size)]} طول ${p.l} - 6063-T5`, features: p => aluProfile(String(p.size), Number(p.l))
  }
];

/** Shaft keyway depth t1 (DIN 6885) for a key width b. */
function keyDepth(b: number): number {
  const t: Record<number, number> = { 2: 1.2, 3: 1.8, 4: 2.5, 5: 3, 6: 3.5, 8: 4, 10: 5, 12: 5, 14: 5.5, 16: 6, 18: 7, 20: 7.5, 22: 9, 25: 9 };
  return t[b] ?? Math.round(b * 0.4 * 10) / 10;
}

export const materialOf = (def: StdDef, p: StdParams) => stainless(p) ? "ستانلس" : def.material;

function keySize(shaft: number): [number, number] {
  const table: [number, number, number][] = [[8, 2, 2], [10, 3, 3], [12, 4, 4], [17, 5, 5], [22, 6, 6], [30, 8, 7], [38, 10, 8], [44, 12, 8], [50, 14, 9], [58, 16, 10], [65, 18, 11], [75, 20, 12], [85, 22, 14], [95, 25, 14]];
  const row = table.find(([upTo]) => shaft <= upTo) ?? table[table.length - 1];
  return [row[1], row[2]];
}

export const STANDARD_CATEGORIES = [...new Set(STANDARDS.map(s => s.category))];
export const standardById = (id: string) => STANDARDS.find(s => s.id === id);

/** Clamps numbers to the field ranges and falls back to defaults for unknown sizes. */
export function normalizeStdParams(def: StdDef, params: StdParams): StdParams {
  const out: StdParams = {};
  for (const f of def.fields) {
    const v = params[f.key] ?? def.defaults[f.key];
    if (f.kind === "size") out[f.key] = f.options.includes(String(v)) ? String(v) : String(def.defaults[f.key]);
    else { const n = Number(v); out[f.key] = Number.isFinite(n) ? Math.min(f.max, Math.max(f.min, n)) : Number(def.defaults[f.key]); }
  }
  return out;
}

/** "Not a stock length" hint with the nearest preferred value, like CAD content libraries. */
export function preferredHint(def: StdDef, params: StdParams): string {
  for (const f of def.fields) if (f.kind === "number" && f.preferred?.length) {
    const v = Number(params[f.key]);
    if (!f.preferred.includes(v)) {
      const near = f.preferred.reduce((a, b) => Math.abs(b - v) < Math.abs(a - v) ? b : a);
      return `${f.label}: ${v} مو قياس تجاري، أقرب قياس متوفر ${near}.`;
    }
  }
  return "";
}

/** The generated features for a spec (always starts with a "new" body). */
export function standardFeatures(def: StdDef, params: StdParams): SolidFeature[] {
  return def.features(normalizeStdParams(def, params));
}

export function standardSolid(id: string, stdId: string, params: StdParams = {}): Solid {
  const def = standardById(stdId);
  if (!def) throw new Error("Unknown standard part.");
  const p = normalizeStdParams(def, params);
  const features = def.features(p);
  return { id, name: def.name(p), material: materialOf(def, p), color: def.color, features, standard: { id: def.id, params: p, count: features.length } };
}

/** Rebuilds a standard part after its numbers change, keeping any steps the user added after the generated ones. */
export function restandard(solid: Solid, params: StdParams): Solid {
  const def = solid.standard ? standardById(solid.standard.id) : undefined;
  if (!def || !solid.standard) return solid;
  const p = normalizeStdParams(def, { ...solid.standard.params, ...params });
  const features = def.features(p);
  const extra = solid.features.slice(solid.standard.count);
  const wasDefaultName = solid.name === def.name(normalizeStdParams(def, solid.standard.params));
  return { ...solid, name: wasDefaultName ? def.name(p) : solid.name, material: solid.material === materialOf(def, normalizeStdParams(def, solid.standard.params)) ? materialOf(def, p) : solid.material, features: [...features, ...extra].slice(0, 100), standard: { id: def.id, params: p, count: features.length } };
}
