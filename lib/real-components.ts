// Bought machine components drawn from their makers' / standards' dimension tables, so machines are built
// from parts that really exist: HIWIN HG linear rails and blocks, NEMA 34 steppers (NEMA ICS 16),
// ISO 6020-2 tie-rod hydraulic cylinders with ISO 3320 bores and rods, mould guide pillars (ISO 8017) and
// ejector pins (ISO 6751), and the locating ring / sprue bush of a mould.
// Every builder returns features in a local frame: rails and cylinders run along +X from x = 0, everything sits
// on z = 0; callers turn and move them into place.
import type { SolidFeature } from "./solid-model";

const r = (n: number) => Math.round(n * 1000) / 1000;
type V = { x: number; y: number; z: number };
const at = (x: number, y: number, z: number): V => ({ x: r(x), y: r(y), z: r(z) });

// ------------------------------------------------------------------------------------------- linear rails
/** HIWIN HGR rail: width WR, height HR, counterbore D × depth h, through hole d, hole pitch P. */
export const HGR: Record<number, { WR: number; HR: number; D: number; h: number; d: number; P: number }> = {
  15: { WR: 15, HR: 15, D: 7.5, h: 5.3, d: 4.5, P: 60 },
  20: { WR: 20, HR: 17.5, D: 9.5, h: 8.5, d: 6, P: 60 },
  25: { WR: 23, HR: 22, D: 11, h: 9, d: 7, P: 60 },
  30: { WR: 28, HR: 26, D: 14, h: 12, d: 9, P: 80 },
  35: { WR: 34, HR: 29, D: 14, h: 12, d: 9, P: 80 }
};
/** HIWIN HGH..CA block: width W, assembly height H (rail bottom to block top), length L, gap H1 under the block, bolt pattern B × C, thread M. */
export const HGH: Record<number, { W: number; H: number; L: number; H1: number; B: number; C: number; M: number }> = {
  15: { W: 34, H: 28, L: 61.4, H1: 4.3, B: 26, C: 26, M: 4 },
  20: { W: 44, H: 30, L: 77.5, H1: 4.6, B: 32, C: 36, M: 5 },
  25: { W: 48, H: 40, L: 84, H1: 5.5, B: 35, C: 35, M: 6 },
  30: { W: 60, H: 45, L: 97.4, H1: 6, B: 40, C: 40, M: 8 },
  35: { W: 70, H: 55, L: 112.4, H1: 7.5, B: 50, C: 50, M: 8 }
};
export const railSize = (n: number) => [15, 20, 25, 30, 35].reduce((best, s) => Math.abs(s - n) < Math.abs(best - n) ? s : best, 20);

/** HGR rail of length L along +X (bottom on z = 0, centred on y = 0), with its ball grooves and counterbored holes. */
export function hgrRail(size: number, L: number): SolidFeature[] {
  const k = HGR[railSize(size)], w = k.WR / 2, H = k.HR, g = Math.max(1, k.WR * 0.07);
  // section in the extrude plane: x = −height, y = width (the turn below lays it along +X)
  const half: [number, number][] = [[0, w], [-H * 0.55, w], [-H * 0.6, w - g], [-H * 0.74, w - g], [-H * 0.8, w], [-H, w]];
  const points = [...half, ...half.slice().reverse().map(([x, y]) => [x, -y] as [number, number])].map(([x, y]) => ({ x: r(x), y: r(y) }));
  const f: SolidFeature[] = [{ op: "extrude", mode: "new", h: r(L), profile: { kind: "points", points } }, { op: "rotate", axis: "y", angle: 90 }];
  const E = Math.min(20, L / 2), n = Math.floor((L - 2 * E) / k.P) + 1;
  if (n <= 90) for (let i = 0; i < n; i++) {
    const x = E + i * k.P;
    f.push({ op: "revolve", mode: "cut", at: at(x, 0, 0), points: [{ x: 0, y: -1 }, { x: k.d / 2, y: -1 }, { x: k.d / 2, y: r(H - k.h) }, { x: k.D / 2, y: r(H - k.h) }, { x: k.D / 2, y: r(H + 1) }, { x: 0, y: r(H + 1) }] });
  }
  return f;
}

/** HGH..CA block riding on an HGR rail, centred on x = 0 (rail bottom on z = 0), with its four tapped holes. */
export function hghBlock(size: number): SolidFeature[] {
  const s = railSize(size), k = HGH[s], rail = HGR[s];
  return [
    { op: "box", mode: "new", w: k.L, d: k.W, h: r(k.H - k.H1), at: at(0, 0, k.H1) },
    { op: "box", mode: "cut", w: r(k.L + 2), d: r(rail.WR + 0.6), h: r(rail.HR - k.H1 + 0.4), at: at(0, 0, k.H1 - 0.01) },
    { op: "box", mode: "add", w: r(k.L + 14), d: r(k.W * 0.86), h: r((k.H - k.H1) * 0.7), at: at(0, 0, k.H1 + 0.5) }, // end seals and grease nipple housing
    { op: "box", mode: "cut", w: r(k.L + 16), d: r(rail.WR + 0.6), h: r(rail.HR - k.H1 + 0.4), at: at(0, 0, k.H1 - 0.01) },
    ...[-1, 1].flatMap(sx => [-1, 1].map(sy => ({ op: "cylinder", mode: "cut", r: r(k.M * 0.85 / 2), h: r(k.M * 1.6), at: at(sx * k.C / 2, sy * k.B / 2, k.H - k.M * 1.6 + 0.01) }) as SolidFeature))
  ];
}

// ------------------------------------------------------------------------------------------- NEMA 34
/** NEMA 34 stepper (NEMA ICS 16): 86 mm square flange, Ø73 pilot, holes Ø5.5 on 69.6, shaft Ø14 × 32 with a flat; mounting face on z = 0, shaft up. */
export function nema34(bodyLength = 98): SolidFeature[] {
  return [
    { op: "box", mode: "new", w: 86, d: 86, h: r(bodyLength), at: at(0, 0, -bodyLength) },
    ...[-1, 1].flatMap(sx => [-1, 1].map(sy => ({ op: "box", mode: "cut", w: 12, d: 12, h: r(bodyLength - 14), at: at(sx * 43, sy * 43, -bodyLength + 7) }) as SolidFeature)),
    ...[-1, 1].flatMap(sx => [-1, 1].map(sy => ({ op: "cylinder", mode: "cut", r: 2.75, h: 16, at: at(sx * 34.8, sy * 34.8, -15) }) as SolidFeature)),
    { op: "cylinder", mode: "add", r: 36.5, h: 1.6, at: at(0, 0, 0) },
    { op: "cylinder", mode: "add", r: 7, h: 32, at: at(0, 0, 1.6) },
    { op: "box", mode: "cut", w: 20, d: 6, h: 25, at: at(0, 9.5 + 3 - 0.5, 8) },
    { op: "box", mode: "add", w: 20, d: 18, h: 22, at: at(0, 52, -bodyLength + 20) } // cable gland
  ];
}

// ------------------------------------------------------------------------------------------- hydraulics
/** ISO 3320 cylinder bores and the matching ISO 3320 rod (second, "heavy" series) used for presses. */
export const ISO3320: [number, number][] = [[25, 18], [32, 22], [40, 28], [50, 36], [63, 45], [80, 56], [100, 70], [125, 90], [160, 110], [200, 140], [250, 180], [320, 220], [400, 280], [500, 360]];
/** The smallest ISO bore at least `bore`, with its rod. */
export const isoBore = (bore: number): [number, number] => ISO3320.find(([b]) => b >= bore - 0.5) ?? ISO3320[ISO3320.length - 1];

/**
 * ISO 6020-2 style tie-rod cylinder along +X from x = 0: tube, square head and cap (side ≈ 1.25–1.5 × bore),
 * four tie rods with nuts, ports on top, rear clevis. Returns barrel features and the rod start x.
 */
export function tieRodCylinder(bore: number, stroke: number): { barrel: SolidFeature[]; rod: number; rodStart: number; length: number } {
  const [b, rod] = isoBore(bore), sq = r(b * (b <= 63 ? 1.5 : 1.3) + 10), cap = r(Math.max(25, b * 0.45)), tube = r(stroke + b * 0.6), L = r(2 * cap + tube);
  const tr = r(Math.max(5, b * 0.09)), tp = r(sq / 2 - tr - Math.max(4, b * 0.04)), port = r(Math.max(6, b * 0.12));
  const along = (x: number, len: number, radius: number, y = 0, z = 0, mode: "add" | "cut" = "add"): SolidFeature => ({ op: "cylinder", mode, r: r(radius), h: r(len), at: at(x, y, z), rotate: { x: 0, y: 90, z: 0 } });
  const barrel: SolidFeature[] = [
    along(cap, tube, b / 2 + Math.max(4, b * 0.08)),
    { op: "box", mode: "add", w: cap, d: sq, h: sq, at: at(cap / 2, 0, -sq / 2) },
    { op: "box", mode: "add", w: cap, d: sq, h: sq, at: at(L - cap / 2, 0, -sq / 2) },
    ...[-1, 1].flatMap(sy => [-1, 1].flatMap(sz => [along(-tr * 1.2, L + tr * 2.4, tr, sy * tp, sz * tp), along(-tr * 1.1, tr * 1.1, tr * 1.6, sy * tp, sz * tp), along(L, tr * 1.1, tr * 1.6, sy * tp, sz * tp)])),
    { op: "cylinder", mode: "add", r: port, h: r(port * 1.2), at: at(cap / 2, 0, sq / 2) },
    { op: "cylinder", mode: "add", r: port, h: r(port * 1.2), at: at(L - cap / 2, 0, sq / 2) },
    { op: "box", mode: "add", w: r(cap * 1.2), d: r(b * 0.6), h: r(b * 0.9), at: at(-cap * 0.6, 0, -b * 0.45) },
    { op: "cylinder", mode: "cut", r: r(b * 0.14), h: r(b * 0.7), at: at(-cap * 0.8, -b * 0.35, 0), rotate: { x: -90, y: 0, z: 0 } }
  ];
  return { barrel, rod, rodStart: r(L - cap * 0.5), length: L };
}

// ------------------------------------------------------------------------------------------- moulds
/** ISO 8017 guide pillar diameter for a mould plate side `w` (mm). */
export const guidePillar = (w: number) => [12, 16, 20, 25, 32, 40, 50].find(d => d * 14 >= w) ?? 50;
/** ISO 6751 ejector pin diameter for a part of size `s`. */
export const ejectorPin = (s: number) => [4, 5, 6, 8, 10, 12, 16].find(d => d * 40 >= s) ?? 16;

// ------------------------------------------------------------------------------- ISO 15552 air cylinders
/**
 * ISO 15552 (ex ISO 6431 / VDMA 24562) profile air cylinders, 10 bar series. Per bore: piston rod MM, square
 * body S, tie-rod / mounting thread pitch T (square), body length C (+ stroke), length A to the rod end
 * (+ stroke, rod retracted), rod thread KK and mounting thread RT. Dimensions from published ISO 15552 tables
 * (e.g. Flowtech TS3016, Tameson "Cylinders ISO 15552").
 */
export const ISO15552: Record<number, { MM: number; S: number; T: number; C: number; A: number; KK: string; RT: string }> = {
  32: { MM: 12, S: 47, T: 32.5, C: 94, A: 142, KK: "M10×1.25", RT: "M6" },
  40: { MM: 16, S: 53, T: 38, C: 105, A: 159, KK: "M12×1.25", RT: "M6" },
  50: { MM: 20, S: 65, T: 46.5, C: 106, A: 175, KK: "M16×1.5", RT: "M8" },
  63: { MM: 20, S: 75, T: 56.5, C: 121, A: 190, KK: "M16×1.5", RT: "M8" },
  80: { MM: 25, S: 95, T: 72, C: 128, A: 214, KK: "M20×1.5", RT: "M10" },
  100: { MM: 25, S: 115, T: 89, C: 138, A: 229, KK: "M20×1.5", RT: "M10" },
  125: { MM: 32, S: 140, T: 110, C: 160, A: 279, KK: "M27×2", RT: "M12" },
  160: { MM: 40, S: 180, T: 140, C: 180, A: 332, KK: "M36×2", RT: "M16" },
  200: { MM: 40, S: 220, T: 175, C: 180, A: 347, KK: "M36×2", RT: "M16" }
};
export const ISO15552_BORES = Object.keys(ISO15552).map(Number);
/** Smallest ISO 15552 bore that pushes `forceN` at `bar` (theoretical force × 0.85 for friction), or null if none does. */
export function pickAirCylinder(forceN: number, bar = 6): number | null {
  return ISO15552_BORES.find(b => Math.PI / 4 * b * b * bar * 0.1 * 0.85 >= forceN) ?? null;
}

/** ISO 15552 cylinder body: rear face on z = 0, body along +z, rod coming out at z = C. Returns body features and rod features (rod retracted). */
export function iso15552Cylinder(bore: number, stroke: number): { body: SolidFeature[]; rod: SolidFeature[]; length: number; rodOut: number } {
  const k = ISO15552[bore] ?? ISO15552[63], L = k.C + stroke, rodOut = k.A - k.C, cap = Math.min(30, k.C * 0.25);
  const tap = Number(k.RT.slice(1)) * 0.85 / 2;
  const body: SolidFeature[] = [
    // end caps (square S) and the extruded profile barrel between them
    { op: "box", mode: "new", w: k.S, d: k.S, h: r(cap), at: at(0, 0, 0) },
    { op: "extrude", mode: "add", h: r(L - 2 * cap), at: at(0, 0, cap), profile: { kind: "rect", w: r(k.S - 2), h: r(k.S - 2), r: r(k.S * 0.12) } },
    { op: "box", mode: "add", w: k.S, d: k.S, h: r(cap), at: at(0, 0, L - cap) },
    { op: "cylinder", mode: "add", r: r(k.MM * 0.9), h: 6, at: at(0, 0, L) },
    // mounting threads RT on the T × T square, both ends
    ...[-1, 1].flatMap(sx => [-1, 1].flatMap(sy => [
      { op: "cylinder", mode: "cut", r: r(tap), h: 16, at: at(sx * k.T / 2, sy * k.T / 2, -0.01) } as SolidFeature,
      { op: "cylinder", mode: "cut", r: r(tap), h: 16, at: at(sx * k.T / 2, sy * k.T / 2, L - 15.99) } as SolidFeature
    ]))
  ];
  const rod: SolidFeature[] = [{ op: "cylinder", mode: "new", r: r(k.MM / 2), h: r(rodOut + stroke + 20), at: at(0, 0, L - stroke - 20) }];
  return { body, rod, length: L, rodOut };
}

// ------------------------------------------------------------------------------- cartridge heaters
/** Standard metric high-density cartridge heater diameters (mm); they fit a reamed H7 hole of the same size. */
export const CARTRIDGE_DIAMETERS = [6.5, 8, 10, 12.5, 16, 20];
/** Design surface load for a steel platen up to ~250 °C (W/cm²); catalogues allow 15–46 W/cm² at best, so this is conservative. */
export const CARTRIDGE_WATT_DENSITY = 8;
/** Heater diameter for a plate of thickness t (at most a third of it), wattage rounded down to 50 W at the design load. */
export function cartridgeHeater(plateT: number, length: number): { d: number; watts: number } {
  const d = [...CARTRIDGE_DIAMETERS].reverse().find(x => x <= plateT / 3) ?? 6.5;
  const watts = Math.max(50, Math.floor(Math.PI * d / 10 * length / 10 * CARTRIDGE_WATT_DENSITY / 50) * 50);
  return { d, watts };
}

// ------------------------------------------------------------------------------- quick die clamps
/**
 * Hydraulic sliding clamps (compact, single acting, spring return, 400 bar, G1/4 port) as in Römheld series
 * 3.2202: clamping force by DIN 650 T-slot. Bodies are drawn as their envelope.
 */
export const SLIDING_CLAMPS: { slot: number; kN: number; L: number; W: number; H: number }[] = [
  { slot: 14, kN: 19.6, L: 70, W: 30, H: 40 },
  { slot: 22, kN: 50, L: 100, W: 45, H: 55 },
  { slot: 28, kN: 78, L: 120, W: 56, H: 65 }
];
/** DIN 650 T-slot: neck width a, head width b, head height c, total depth h. */
export const DIN650: Record<number, { a: number; b: number; c: number; h: number }> = {
  14: { a: 14, b: 23, c: 9, h: 28 },
  22: { a: 22, b: 37, c: 16, h: 39 },
  28: { a: 28, b: 46, c: 20, h: 46 }
};
