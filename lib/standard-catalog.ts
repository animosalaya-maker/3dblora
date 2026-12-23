// Standard parts drawn from the official dimension tables (ISO / DIN / EN), the way CAD programs' content
// libraries do it: pick the standard and the size, type the length, and the part is rebuilt to the table.
// The part keeps its specification (solid.standard), so changing a number later redraws it exactly.
// Threads are shown as plain cylinders at the nominal diameter (cosmetic threads), as most CAD libraries do.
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

// ---------------------------------------------------------------- metric threads
const M = ["M3", "M4", "M5", "M6", "M8", "M10", "M12", "M14", "M16", "M20", "M24", "M30"] as const;
type MSize = typeof M[number];
const D: Record<MSize, Num> = { M3: 3, M4: 4, M5: 5, M6: 6, M8: 8, M10: 10, M12: 12, M14: 14, M16: 16, M20: 20, M24: 24, M30: 30 };
const PITCH: Record<MSize, Num> = { M3: 0.5, M4: 0.7, M5: 0.8, M6: 1, M8: 1.25, M10: 1.5, M12: 1.75, M14: 2, M16: 2, M20: 2.5, M24: 3, M30: 3.5 };
/** ISO 4762 / DIN 912 socket head cap screw: head diameter dk, head height k, hex key s. */
const ISO4762: Record<MSize, [Num, Num, Num]> = { M3: [5.5, 3, 2.5], M4: [7, 4, 3], M5: [8.5, 5, 4], M6: [10, 6, 5], M8: [13, 8, 6], M10: [16, 10, 8], M12: [18, 12, 10], M14: [21, 14, 12], M16: [24, 16, 14], M20: [30, 20, 17], M24: [36, 24, 19], M30: [45, 30, 22] };
/** ISO 4017 / 4014 (DIN 933 / 931) hex head: across flats s, head height k. */
const ISO4017: Record<MSize, [Num, Num]> = { M3: [5.5, 2], M4: [7, 2.8], M5: [8, 3.5], M6: [10, 4], M8: [13, 5.3], M10: [16, 6.4], M12: [18, 7.5], M14: [21, 8.8], M16: [24, 10], M20: [30, 12.5], M24: [36, 15], M30: [46, 18.7] };
/** ISO 7380 button head: dk, k, s. */
const ISO7380: Partial<Record<MSize, [Num, Num, Num]>> = { M3: [5.7, 1.65, 2], M4: [7.6, 2.2, 2.5], M5: [9.5, 2.75, 3], M6: [10.5, 3.3, 4], M8: [14, 4.4, 5], M10: [17.5, 5.5, 6], M12: [21, 6.6, 8], M16: [28, 8.8, 10] };
/** ISO 10642 countersunk (90°): dk, k, s. */
const ISO10642: Partial<Record<MSize, [Num, Num, Num]>> = { M3: [6.72, 1.86, 2], M4: [8.96, 2.48, 2.5], M5: [11.2, 3.1, 3], M6: [13.44, 3.72, 4], M8: [17.92, 4.96, 5], M10: [22.4, 6.2, 6], M12: [26.88, 7.44, 8], M16: [33.6, 8.8, 10], M20: [40.32, 10.16, 12] };
/** DIN 913 set screw hex key s. */
const DIN913: Partial<Record<MSize, Num>> = { M3: 1.5, M4: 2, M5: 2.5, M6: 3, M8: 4, M10: 5, M12: 6, M16: 8, M20: 10, M24: 12 };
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

/** Shank from z = 0 down to -l (threads cosmetic), with a tiny end chamfer cone. */
const shank = (d: number, l: number): SolidFeature[] => [cyl(d, l - d * 0.08, -l + d * 0.08), { op: "cone", r1: r(d * 0.42), r2: r(d / 2), h: r(d * 0.08), mode: "add", at: at(0, 0, -l) }];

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

// ---------------------------------------------------------------- steel sections
/** IPE (EN 10365): h, b, tw, tf. */
const IPE: Record<string, [Num, Num, Num, Num]> = { IPE80: [80, 46, 3.8, 5.2], IPE100: [100, 55, 4.1, 5.7], IPE120: [120, 64, 4.4, 6.3], IPE140: [140, 73, 4.7, 6.9], IPE160: [160, 82, 5, 7.4], IPE180: [180, 91, 5.3, 8], IPE200: [200, 100, 5.6, 8.5], IPE220: [220, 110, 5.9, 9.2], IPE240: [240, 120, 6.2, 9.8], IPE270: [270, 135, 6.6, 10.2], IPE300: [300, 150, 7.1, 10.7], IPE330: [330, 160, 7.5, 11.5], IPE360: [360, 170, 8, 12.7], IPE400: [400, 180, 8.6, 13.5], IPE450: [450, 190, 9.4, 14.6], IPE500: [500, 200, 10.2, 16], IPE600: [600, 220, 12, 19] };
/** HEA (EN 10365): h, b, tw, tf. */
const HEA: Record<string, [Num, Num, Num, Num]> = { HEA100: [96, 100, 5, 8], HEA120: [114, 120, 5, 8], HEA140: [133, 140, 5.5, 8.5], HEA160: [152, 160, 6, 9], HEA180: [171, 180, 6, 9.5], HEA200: [190, 200, 6.5, 10], HEA220: [210, 220, 7, 11], HEA240: [230, 240, 7.5, 12], HEA260: [250, 260, 7.5, 12.5], HEA280: [270, 280, 8, 13], HEA300: [290, 300, 8.5, 14] };
/** UPN (DIN 1026): h, b, tw, tf (flanges drawn parallel at the mean thickness). */
const UPN: Record<string, [Num, Num, Num, Num]> = { UPN80: [80, 45, 6, 8], UPN100: [100, 50, 6, 8.5], UPN120: [120, 55, 7, 9], UPN140: [140, 60, 7, 10], UPN160: [160, 65, 7.5, 10.5], UPN180: [180, 70, 8, 11], UPN200: [200, 75, 8.5, 11.5], UPN220: [220, 80, 9, 12.5], UPN240: [240, 85, 9.5, 13], UPN260: [260, 90, 10, 14], UPN300: [300, 100, 10, 16] };
/** Equal angles (EN 10056-1): a × t. */
const ANGLES = ["20×3", "25×3", "30×3", "35×4", "40×4", "45×5", "50×5", "60×6", "70×7", "80×8", "90×9", "100×10", "120×12"];
/** Steel pipes (EN 10220): outside diameter × wall. */
const PIPES = ["21.3×2.6", "26.9×2.6", "33.7×3.2", "42.4×3.2", "48.3×3.2", "60.3×3.6", "76.1×3.6", "88.9×4", "114.3×4.5", "139.7×5", "168.3×5.6", "219.1×6.3"];
/** Hollow sections (EN 10219): w × h × t. */
const BOXES = ["20×20×2", "25×25×2", "30×30×2", "40×40×2", "40×40×3", "50×50×3", "60×60×3", "80×80×4", "100×100×4", "40×20×2", "50×30×2", "60×40×3", "80×40×3", "100×50×4", "120×60×4"];
const nums = (s: string) => s.split("×").map(Number);

function iSection(h: Num, b: Num, tw: Num, tf: Num): SolidFeature {
  return { op: "extrude", mode: "new", h: 1, profile: { kind: "points", points: pts([[-b / 2, -h / 2], [b / 2, -h / 2], [b / 2, -h / 2 + tf], [tw / 2, -h / 2 + tf], [tw / 2, h / 2 - tf], [b / 2, h / 2 - tf], [b / 2, h / 2], [-b / 2, h / 2], [-b / 2, h / 2 - tf], [-tw / 2, h / 2 - tf], [-tw / 2, -h / 2 + tf], [-b / 2, -h / 2 + tf]]) } };
}
const withLength = (f: SolidFeature, l: number): SolidFeature => ({ ...f, h: r(l) } as SolidFeature);

/** Aluminium T-slot profiles: size → slot width. */
const ALU_SLOT: Record<string, Num> = { "2020": 6, "3030": 8, "4040": 8, "4545": 10, "4080": 8, "8080": 10 };
function aluProfile(code: string, l: number): SolidFeature[] {
  const w = Number(code.slice(0, 2)), h = Number(code.slice(2)), slot = ALU_SLOT[code], depth = w * 0.28, open = slot, lip = w * 0.09;
  const f: SolidFeature[] = [{ op: "extrude", mode: "new", h: r(l), profile: { kind: "rect", w, h, r: r(w * 0.04) } }, cyl(w * 0.21, l + 2, -1, "cut")];
  const cells = h / w;
  for (let c = 0; c < cells; c++) {
    const cy = -h / 2 + w / 2 + c * w;
    // slot on each side of the cell: narrow opening, wider T-chamber behind it
    for (const [x, y, ww, hh] of [[w / 2 - lip / 2, cy, lip + 0.1, open], [-w / 2 + lip / 2, cy, lip + 0.1, open], [w / 2 - lip - depth / 2, cy, depth, open * 1.9], [-w / 2 + lip + depth / 2, cy, depth, open * 1.9]] as [Num, Num, Num, Num][])
      f.push({ op: "box", w: r(ww), d: r(hh), h: r(l + 2), mode: "cut", at: at(x, y, -1) });
  }
  for (const s of [-1, 1]) {
    f.push({ op: "box", w: r(open), d: r(lip + 0.1), h: r(l + 2), mode: "cut", at: at(0, s * (h / 2 - lip / 2), -1) });
    f.push({ op: "box", w: r(open * 1.9), d: r(depth), h: r(l + 2), mode: "cut", at: at(0, s * (h / 2 - lip - depth / 2), -1) });
  }
  return f;
}

export const STANDARDS: StdDef[] = [
  // ------------------------------------------------------------- screws
  {
    id: "iso4762", category: FASTENERS, standard: "ISO 4762 / DIN 912", label: "برغي ألن رأس أسطواني (سداسي داخلي)", material: "فولاذ", color: "#3a3d42",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: sizes(ISO4762) }, lengthField()], defaults: { size: "M8", l: 30 },
    name: p => `برغي ألن ${thread(sz(p))}×${p.l} ISO 4762`,
    features: p => { const s = sz(p), [dk, k, key] = ISO4762[s], l = Number(p.l); return [cyl(dk, k, 0, "new"), ...shank(D[s], l), hex(key, k * 0.6, k * 0.4 + 0.01, "cut")]; }
  },
  {
    id: "iso4017", category: FASTENERS, standard: "ISO 4017 / DIN 933", label: "برغي سداسي الرأس (تسنين كامل)", material: "فولاذ", color: "#7d848c",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: sizes(ISO4017) }, lengthField()], defaults: { size: "M10", l: 40 },
    name: p => `برغي سداسي ${thread(sz(p))}×${p.l} ISO 4017`,
    features: p => { const s = sz(p), [w, k] = ISO4017[s]; return [hex(w, k, 0, "new"), ...shank(D[s], Number(p.l))]; }
  },
  {
    id: "iso4014", category: FASTENERS, standard: "ISO 4014 / DIN 931", label: "برغي سداسي الرأس (تسنين جزئي)", material: "فولاذ", color: "#7d848c",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: sizes(ISO4017) }, lengthField()], defaults: { size: "M12", l: 80 },
    name: p => `برغي سداسي ${thread(sz(p))}×${p.l} ISO 4014 (تسنين ${Math.round(2 * D[sz(p)] + 6)} mm)`,
    features: p => { const s = sz(p), [w, k] = ISO4017[s]; return [hex(w, k, 0, "new"), ...shank(D[s], Number(p.l))]; }
  },
  {
    id: "iso7380", category: FASTENERS, standard: "ISO 7380", label: "برغي ألن رأس مدوّر (زرّ)", material: "فولاذ", color: "#3a3d42",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: sizes(ISO7380) }, lengthField(100)], defaults: { size: "M6", l: 16 },
    name: p => `برغي رأس مدوّر ${thread(sz(p))}×${p.l} ISO 7380`,
    features: p => {
      const s = sz(p), [dk, k, key] = ISO7380[s]!, R = (k * k + (dk / 2) ** 2) / (2 * k);
      const arc: [number, number][] = [[0, 0], [dk / 2, 0]];
      for (let i = 1; i <= 8; i++) { const x = dk / 2 * (1 - i / 8); arc.push([x, Math.sqrt(R * R - x * x) - (R - k)]); }
      return [{ op: "revolve", mode: "new", points: pts(arc) }, ...shank(D[s], Number(p.l)), hex(key, k * 0.55, k * 0.45 + 0.01, "cut")];
    }
  },
  {
    id: "iso10642", category: FASTENERS, standard: "ISO 10642 / DIN 7991", label: "برغي ألن رأس غاطس (مسطح)", material: "فولاذ", color: "#3a3d42",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: sizes(ISO10642) }, lengthField(200)], defaults: { size: "M6", l: 20 },
    name: p => `برغي غاطس ${thread(sz(p))}×${p.l} ISO 10642`,
    features: p => { const s = sz(p), [dk, k, key] = ISO10642[s]!, l = Number(p.l); return [{ op: "cone", mode: "new", r1: r(D[s] / 2), r2: r(dk / 2), h: r(k), at: at(0, 0, -k) }, ...shank(D[s], l), hex(key, k * 0.7, -k * 0.7 + 0.01, "cut")]; }
  },
  {
    id: "din913", category: FASTENERS, standard: "DIN 913 / ISO 4026", label: "برغي تثبيت بدون رأس (دودة)", material: "فولاذ", color: "#3a3d42",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: sizes(DIN913) }, lengthField(60)], defaults: { size: "M5", l: 8 },
    name: p => `برغي دودة ${thread(sz(p))}×${p.l} DIN 913`,
    features: p => { const s = sz(p), l = Number(p.l); return [cyl(D[s], l, -l, "new"), hex(DIN913[s]!, Math.min(l * 0.6, D[s]), -Math.min(l * 0.6, D[s]) + 0.01, "cut")]; }
  },
  {
    id: "din975", category: FASTENERS, standard: "DIN 975", label: "عمود مسنن (قضيب مقلوظ)", material: "فولاذ", color: "#9aa1aa",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: [...M] }, { key: "l", label: "الطول L (mm)", kind: "number", min: 10, max: 3000, preferred: [500, 1000, 2000, 3000] }], defaults: { size: "M10", l: 1000 },
    name: p => `عمود مقلوظ ${thread(sz(p))} طول ${p.l} DIN 975`,
    features: p => [cyl(D[sz(p)], Number(p.l), 0, "new")]
  },
  // ------------------------------------------------------------- nuts
  {
    id: "iso4032", category: FASTENERS, standard: "ISO 4032 / DIN 934", label: "صامولة سداسية", material: "فولاذ", color: "#7d848c",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: [...M] }], defaults: { size: "M8" },
    name: p => `صامولة ${thread(sz(p))} ISO 4032`,
    features: p => { const s = sz(p); return [hex(ISO4017[s][0], ISO4032[s], 0, "new"), cyl(D[s], ISO4032[s] + 2, -1, "cut")]; }
  },
  {
    id: "iso4035", category: FASTENERS, standard: "ISO 4035 / DIN 439", label: "صامولة سداسية رفيعة (قفل)", material: "فولاذ", color: "#7d848c",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: [...M] }], defaults: { size: "M8" },
    name: p => `صامولة رفيعة ${thread(sz(p))} ISO 4035`,
    features: p => { const s = sz(p); return [hex(ISO4017[s][0], ISO4035[s], 0, "new"), cyl(D[s], ISO4035[s] + 2, -1, "cut")]; }
  },
  {
    id: "din985", category: FASTENERS, standard: "DIN 985", label: "صامولة بحلقة نايلون (لا تفك)", material: "فولاذ", color: "#7d848c",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: [...M] }], defaults: { size: "M8" },
    name: p => `صامولة نايلون ${thread(sz(p))} DIN 985`,
    features: p => { const s = sz(p), h = DIN985[s], w = ISO4017[s][0]; return [hex(w, h * 0.72, 0, "new"), cyl(w * 0.92, h * 0.28, h * 0.72), cyl(D[s], h + 2, -1, "cut")]; }
  },
  // ------------------------------------------------------------- washers
  {
    id: "iso7089", category: FASTENERS, standard: "ISO 7089 / DIN 125", label: "وردة مسطحة", material: "فولاذ", color: "#a7adb5",
    fields: [{ key: "size", label: "للبرغي", kind: "size", options: [...M] }], defaults: { size: "M8" },
    name: p => `وردة ${sz(p)} ISO 7089`,
    features: p => { const [d1, d2, h] = ISO7089[sz(p)]; return [tube(d2, d1, h, 0, "new")]; }
  },
  {
    id: "iso7093", category: FASTENERS, standard: "ISO 7093", label: "وردة عريضة", material: "فولاذ", color: "#a7adb5",
    fields: [{ key: "size", label: "للبرغي", kind: "size", options: [...M] }], defaults: { size: "M8" },
    name: p => `وردة عريضة ${sz(p)} ISO 7093`,
    features: p => { const [d1, d2, h] = ISO7093[sz(p)]; return [tube(d2, d1, h, 0, "new")]; }
  },
  {
    id: "din127", category: FASTENERS, standard: "DIN 127 B", label: "وردة زنبركية (سبرينغ)", material: "فولاذ", color: "#3a3d42",
    fields: [{ key: "size", label: "للبرغي", kind: "size", options: [...M] }], defaults: { size: "M8" },
    name: p => `وردة سبرينغ ${sz(p)} DIN 127`,
    features: p => { const [d1, d2, sh] = DIN127[sz(p)]; return [tube(d2, d1, sh, 0, "new"), { op: "box", w: r(d2), d: r(sh * 0.6), h: r(sh + 2), mode: "cut", at: at(d2 / 2, 0, -1) }]; }
  },
  // ------------------------------------------------------------- pins and keys
  {
    id: "iso2338", category: PINS, standard: "ISO 2338 / DIN 7", label: "خابور أسطواني (دبوس توجيه)", material: "فولاذ", color: "#a7adb5",
    fields: [{ key: "d", label: "القطر d (mm)", kind: "number", min: 1, max: 30, preferred: [2, 3, 4, 5, 6, 8, 10, 12, 16, 20] }, { key: "l", label: "الطول L (mm)", kind: "number", min: 4, max: 200, preferred: [6, 8, 10, 12, 16, 20, 24, 30, 40, 50, 60] }],
    defaults: { d: 6, l: 20 }, name: p => `خابور Ø${p.d}×${p.l} ISO 2338`,
    features: p => { const d = Number(p.d), l = Number(p.l); return [cyl(d, l, 0, "new"), { op: "chamfer", d: r(Math.min(d * 0.12, 1)) }]; }
  },
  {
    id: "din6885", category: PINS, standard: "DIN 6885 A", label: "خابور تثبيت (Key) حسب قطر العمود", material: "فولاذ", color: "#a7adb5",
    fields: [{ key: "shaft", label: "قطر العمود (mm)", kind: "number", min: 6, max: 95, preferred: [10, 12, 16, 20, 25, 30, 35, 40, 50, 60] }, { key: "l", label: "طول الخابور (mm)", kind: "number", min: 6, max: 250, preferred: [10, 14, 18, 22, 28, 32, 40, 50, 63, 80] }],
    defaults: { shaft: 25, l: 32 },
    name: p => { const [b, h] = keySize(Number(p.shaft)); return `خابور ${b}×${h}×${p.l} DIN 6885 (عمود Ø${p.shaft})`; },
    features: p => { const [b, h] = keySize(Number(p.shaft)), l = Number(p.l); return [{ op: "extrude", mode: "new", h: r(h), profile: { kind: "rect", w: r(l), h: r(b), r: r(b / 2 - 0.01) } }]; }
  },
  // ------------------------------------------------------------- bearings
  {
    id: "iso15", category: BEARINGS, standard: "ISO 15", label: "رولمان كريات (Deep groove)", material: "فولاذ", color: "#b9c0c8",
    fields: [{ key: "code", label: "الرقم", kind: "size", options: Object.keys(BEARING_TABLE) }], defaults: { code: "6204" },
    name: p => { const [d, D2, B] = BEARING_TABLE[String(p.code)]; return `رولمان ${p.code}-2Z (${d}×${D2}×${B})`; },
    features: p => {
      const [d, D2, B] = BEARING_TABLE[String(p.code)], ring = (D2 - d) * 0.22;
      return [tube(D2, d, B, 0, "new"), tube(D2 - 2 * ring, d + 2 * ring, Math.min(0.4, B * 0.05), B - Math.min(0.4, B * 0.05) + 0.001, "cut"), tube(D2 - 2 * ring, d + 2 * ring, Math.min(0.4, B * 0.05), -0.001, "cut")];
    }
  },
  {
    id: "iso104", category: BEARINGS, standard: "ISO 104", label: "رولمان دفع (Thrust)", material: "فولاذ", color: "#b9c0c8",
    fields: [{ key: "code", label: "الرقم", kind: "size", options: Object.keys(THRUST_TABLE) }], defaults: { code: "51104" },
    name: p => { const [d, D2, H] = THRUST_TABLE[String(p.code)]; return `رولمان دفع ${p.code} (${d}×${D2}×${H})`; },
    features: p => { const [d, D2, H] = THRUST_TABLE[String(p.code)], w = H * 0.3; return [tube(D2, d + 0.2, w, 0, "new"), tube(D2 - 0.4, d + 0.2, w, H - w), tube((D2 + d) / 2 + (D2 - d) * 0.15, (D2 + d) / 2 - (D2 - d) * 0.15, H - 2 * w, w)]; }
  },
  // ------------------------------------------------------------- steel sections
  {
    id: "ipe", category: SECTIONS, standard: "EN 10365", label: "جسر حديد IPE", material: "فولاذ", color: "#6b7a8a",
    fields: [{ key: "size", label: "المقطع", kind: "size", options: Object.keys(IPE) }, { key: "l", label: "الطول (mm)", kind: "number", min: 10, max: 12000, preferred: [1000, 2000, 3000, 6000, 12000] }], defaults: { size: "IPE200", l: 2000 },
    name: p => `${p.size} طول ${p.l}`, features: p => { const [h, b, tw, tf] = IPE[String(p.size)]; return [withLength(iSection(h, b, tw, tf), Number(p.l))]; }
  },
  {
    id: "hea", category: SECTIONS, standard: "EN 10365", label: "جسر حديد HEA (عريض)", material: "فولاذ", color: "#6b7a8a",
    fields: [{ key: "size", label: "المقطع", kind: "size", options: Object.keys(HEA) }, { key: "l", label: "الطول (mm)", kind: "number", min: 10, max: 12000, preferred: [1000, 2000, 3000, 6000, 12000] }], defaults: { size: "HEA200", l: 2000 },
    name: p => `${p.size} طول ${p.l}`, features: p => { const [h, b, tw, tf] = HEA[String(p.size)]; return [withLength(iSection(h, b, tw, tf), Number(p.l))]; }
  },
  {
    id: "upn", category: SECTIONS, standard: "DIN 1026-1", label: "حديد مجرى UPN", material: "فولاذ", color: "#6b7a8a",
    fields: [{ key: "size", label: "المقطع", kind: "size", options: Object.keys(UPN) }, { key: "l", label: "الطول (mm)", kind: "number", min: 10, max: 12000, preferred: [1000, 2000, 3000, 6000, 12000] }], defaults: { size: "UPN100", l: 2000 },
    name: p => `${p.size} طول ${p.l}`,
    features: p => { const [h, b, tw, tf] = UPN[String(p.size)]; return [{ op: "extrude", mode: "new", h: r(Number(p.l)), profile: { kind: "points", points: pts([[0, -h / 2], [b, -h / 2], [b, -h / 2 + tf], [tw, -h / 2 + tf], [tw, h / 2 - tf], [b, h / 2 - tf], [b, h / 2], [0, h / 2]]) } }]; }
  },
  {
    id: "angle", category: SECTIONS, standard: "EN 10056-1", label: "زاوية حديد متساوية L", material: "فولاذ", color: "#6b7a8a",
    fields: [{ key: "size", label: "المقاس a×t", kind: "size", options: ANGLES }, { key: "l", label: "الطول (mm)", kind: "number", min: 10, max: 12000, preferred: [1000, 2000, 6000] }], defaults: { size: "40×4", l: 1000 },
    name: p => `زاوية L${p.size} طول ${p.l}`,
    features: p => { const [a, t] = nums(String(p.size)); return [{ op: "extrude", mode: "new", h: r(Number(p.l)), profile: { kind: "points", points: pts([[0, 0], [a, 0], [a, t], [t, t], [t, a], [0, a]]) } }]; }
  },
  {
    id: "rhs", category: SECTIONS, standard: "EN 10219", label: "بروفيل حديد مربع / مستطيل (علبة)", material: "فولاذ", color: "#6b7a8a",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: BOXES }, { key: "l", label: "الطول (mm)", kind: "number", min: 10, max: 12000, preferred: [1000, 2000, 6000] }], defaults: { size: "40×40×2", l: 1000 },
    name: p => `علبة ${p.size} طول ${p.l}`,
    features: p => { const [w, h, t] = nums(String(p.size)), l = Number(p.l); return [{ op: "extrude", mode: "new", h: r(l), profile: { kind: "rect", w, h, r: r(t * 2) } }, { op: "extrude", mode: "cut", h: r(l + 2), at: at(0, 0, -1), profile: { kind: "rect", w: r(w - 2 * t), h: r(h - 2 * t), r: r(t) } }]; }
  },
  {
    id: "pipe", category: SECTIONS, standard: "EN 10220", label: "ماسورة حديد", material: "فولاذ", color: "#6b7a8a",
    fields: [{ key: "size", label: "القطر × السماكة", kind: "size", options: PIPES }, { key: "l", label: "الطول (mm)", kind: "number", min: 10, max: 12000, preferred: [1000, 2000, 6000] }], defaults: { size: "48.3×3.2", l: 1000 },
    name: p => `ماسورة Ø${p.size} طول ${p.l}`,
    features: p => { const [od, t] = nums(String(p.size)); return [tube(od, od - 2 * t, Number(p.l), 0, "new")]; }
  },
  {
    id: "flat", category: SECTIONS, standard: "EN 10058", label: "حديد مبطّح (لامة)", material: "فولاذ", color: "#6b7a8a",
    fields: [{ key: "w", label: "العرض (mm)", kind: "number", min: 10, max: 400, preferred: [20, 25, 30, 40, 50, 60, 80, 100] }, { key: "t", label: "السماكة (mm)", kind: "number", min: 2, max: 60, preferred: [3, 4, 5, 6, 8, 10, 12, 15, 20] }, { key: "l", label: "الطول (mm)", kind: "number", min: 10, max: 6000 }],
    defaults: { w: 40, t: 5, l: 500 }, name: p => `لامة ${p.w}×${p.t} طول ${p.l}`,
    features: p => [{ op: "box", mode: "new", w: r(Number(p.w)), d: r(Number(p.t)), h: r(Number(p.l)) }]
  },
  {
    id: "round", category: SECTIONS, standard: "EN 10060", label: "حديد مدوّر (عمود مصمت)", material: "فولاذ", color: "#9aa1aa",
    fields: [{ key: "d", label: "القطر (mm)", kind: "number", min: 3, max: 300, preferred: [6, 8, 10, 12, 16, 20, 25, 30, 40, 50] }, { key: "l", label: "الطول (mm)", kind: "number", min: 10, max: 6000 }],
    defaults: { d: 20, l: 500 }, name: p => `عمود Ø${p.d} طول ${p.l}`, features: p => [cyl(Number(p.d), Number(p.l), 0, "new")]
  },
  // ------------------------------------------------------------- aluminium
  {
    id: "alu-tslot", category: ALU, standard: "T-slot", label: "بروفايل ألمنيوم بمجاري T", material: "ألمنيوم", color: "#c3c9cf",
    fields: [{ key: "size", label: "المقاس", kind: "size", options: Object.keys(ALU_SLOT) }, { key: "l", label: "الطول (mm)", kind: "number", min: 10, max: 6000, preferred: [200, 300, 500, 1000, 1500, 2000] }],
    defaults: { size: "4040", l: 500 }, name: p => `بروفايل ألمنيوم ${p.size} طول ${p.l}`, features: p => aluProfile(String(p.size), Number(p.l))
  }
];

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
  return { id, name: def.name(p), material: def.material, color: def.color, features, standard: { id: def.id, params: p, count: features.length } };
}

/** Rebuilds a standard part after its numbers change, keeping any steps the user added after the generated ones. */
export function restandard(solid: Solid, params: StdParams): Solid {
  const def = solid.standard ? standardById(solid.standard.id) : undefined;
  if (!def || !solid.standard) return solid;
  const p = normalizeStdParams(def, { ...solid.standard.params, ...params });
  const features = def.features(p);
  const extra = solid.features.slice(solid.standard.count);
  const wasDefaultName = solid.name === def.name(normalizeStdParams(def, solid.standard.params));
  return { ...solid, name: wasDefaultName ? def.name(p) : solid.name, features: [...features, ...extra].slice(0, 100), standard: { id: def.id, params: p, count: features.length } };
}
