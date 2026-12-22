// Parametric piston-engine generator: single, twin, inline 3/4/5/6 and V6/V8/V10/V12, petrol or diesel.
// The crankshaft turns, every piston slides in step with its crank throw, connecting rods swing, camshafts turn
// at half speed. Sizes follow the bore and stroke with typical proportions; it is a detailed layout model
// for design, presentation and the production package, not a validated engine design.
import type { Solid, SolidFeature } from "./solid-model";
import { standardPartSolid } from "./standard-parts";

export type EngineSpec = {
  cylinders: number; layout: "inline" | "V"; bore: number; stroke: number; vAngle: number;
  diesel: boolean; dohc: boolean; rpm: number; gearbox: boolean; name: string;
};

export const ENGINE_PRESETS: { value: number; label: string; spec: Omit<EngineSpec, "rpm"> }[] = [
  { value: 1, label: "دراجة نارية 250cc سلندر واحد", spec: { cylinders: 1, layout: "inline", bore: 72, stroke: 61, vAngle: 0, diesel: false, dohc: true, gearbox: true, name: "محرك دراجة 250cc" } },
  { value: 2, label: "دراجة نارية 650cc سلندرين", spec: { cylinders: 2, layout: "inline", bore: 83, stroke: 60, vAngle: 0, diesel: false, dohc: true, gearbox: true, name: "محرك دراجة 650cc" } },
  { value: 3, label: "سيارة صغيرة 1.0L ثلاث سلندرات", spec: { cylinders: 3, layout: "inline", bore: 71, stroke: 84, vAngle: 0, diesel: false, dohc: true, gearbox: false, name: "محرك سيارة 1.0L I3" } },
  { value: 4, label: "سيارة 1.6L أربع سلندرات بنزين", spec: { cylinders: 4, layout: "inline", bore: 79, stroke: 81.5, vAngle: 0, diesel: false, dohc: true, gearbox: false, name: "محرك سيارة 1.6L I4" } },
  { value: 5, label: "سيارة 2.0L أربع سلندرات ديزل", spec: { cylinders: 4, layout: "inline", bore: 84, stroke: 90, vAngle: 0, diesel: true, dohc: true, gearbox: false, name: "محرك ديزل 2.0L I4" } },
  { value: 6, label: "سيارة 3.0L V6", spec: { cylinders: 6, layout: "V", bore: 89, stroke: 80, vAngle: 60, diesel: false, dohc: true, gearbox: false, name: "محرك V6 3.0L" } },
  { value: 7, label: "سيارة رياضية / بيك أب 5.0L V8", spec: { cylinders: 8, layout: "V", bore: 92, stroke: 93, vAngle: 90, diesel: false, dohc: false, gearbox: false, name: "محرك V8 5.0L" } },
  { value: 8, label: "باص / ميني باص 7.0L ست سلندرات ديزل", spec: { cylinders: 6, layout: "inline", bore: 108, stroke: 130, vAngle: 0, diesel: true, dohc: false, gearbox: false, name: "محرك باص ديزل 7.0L I6" } },
  { value: 9, label: "شاحنة 12L ست سلندرات ديزل", spec: { cylinders: 6, layout: "inline", bore: 130, stroke: 150, vAngle: 0, diesel: true, dohc: false, gearbox: false, name: "محرك شاحنة ديزل 12L I6" } },
  { value: 10, label: "سيارة فخمة 6.0L V12", spec: { cylinders: 12, layout: "V", bore: 89, stroke: 80, vAngle: 60, diesel: false, dohc: true, gearbox: false, name: "محرك V12 6.0L" } }
];

/** Crank throw angles (degrees) for even firing. V engines share one throw per pair of cylinders. */
export function throwAngles(throws: number): number[] {
  const table: Record<number, number[]> = { 1: [0], 2: [0, 180], 3: [0, 240, 120], 4: [0, 180, 180, 0], 5: [0, 144, 288, 72, 216], 6: [0, 120, 240, 240, 120, 0] };
  return table[throws] ?? Array.from({ length: throws }, (_, i) => (i * 720 / throws) % 360);
}
const V8_THROWS = [0, 90, 270, 180];

const rad = (d: number) => d * Math.PI / 180;
const r1 = (n: number) => Math.round(n * 100) / 100;

/** Swept volume in litres. */
export const displacement = (s: Pick<EngineSpec, "bore" | "stroke" | "cylinders">) => Math.PI / 4 * s.bore ** 2 * s.stroke * s.cylinders / 1e6;

/** Builds the engine as an assembly of solids. */
export function buildEngine(spec: EngineSpec, id: (name: string) => string): Solid[] {
  const n = Math.max(1, Math.round(spec.cylinders));
  const V = spec.layout === "V" && n >= 2 && n % 2 === 0;
  const B = spec.bore, S = spec.stroke, r = S / 2, l = S * 1.7, rpm = spec.rpm;
  const ch = B * 0.5;                      // piston compression height (pin to crown)
  const pinH = r + l;                      // pin height above the crank axis at TDC
  const deck = pinH + ch + 0.5;            // block deck along the bank axis
  const pitch = B * 1.18 + 6;              // bore spacing
  const banks = V ? [-spec.vAngle / 2, spec.vAngle / 2] : [0];
  const perBank = V ? n / 2 : n;
  const throws = perBank;
  const angles = V && n === 8 ? V8_THROWS : throwAngles(throws);
  const rodW = B * 0.24;
  const len = throws * pitch + (V ? rodW + 4 : 0);
  const xOf = (j: number, bank: number) => (j - (throws - 1) / 2) * pitch + (V ? (bank === 0 ? -1 : 1) * (rodW / 2 + 2) : 0);
  const dir = (beta: number) => ({ y: -Math.sin(rad(beta)), z: Math.cos(rad(beta)) });
  const along = (x: number, h: number, beta: number) => { const d = dir(beta); return { x: r1(x), y: r1(h * d.y), z: r1(h * d.z) }; };
  const tilt = (beta: number, extra: { x?: number; y?: number; z?: number } = {}) => ({ x: r1(beta + (extra.x ?? 0)), y: extra.y ?? 0, z: extra.z ?? 0 });
  const alongX = { x: 0, y: 90, z: 0 };   // turns a Z-axis primitive onto the X axis
  const blockMat = spec.diesel ? "حديد صب" : "ألمنيوم";
  const block = id("block"), crank = id("crank");
  const solids: Solid[] = [];

  // ---- block / crankcase ----
  const caseH = r + B * 0.55, caseW = V ? 2 * (pinH * Math.sin(rad(spec.vAngle / 2))) + B * 1.4 : B * 1.35;
  const blockF: SolidFeature[] = [{ op: "box", w: r1(len + B * 0.4), d: r1(caseW), h: r1(caseH + B * 0.35), mode: "new", at: { x: 0, y: 0, z: r1(-caseH) } }];
  for (const beta of banks) {
    blockF.push({ op: "box", w: r1(len + B * 0.4), d: r1(B * 1.32), h: r1(deck - B * 0.2), mode: "add", rotate: tilt(beta), at: along(0, B * 0.2, beta) });
    for (let j = 0; j < throws; j++) blockF.push({ op: "cylinder", r: r1(B / 2), h: r1(deck), mode: "cut", rotate: tilt(beta), at: along(xOf(j, banks.indexOf(beta)), B * 0.25, beta) });
    // cooling ribs (air) or water-jacket bosses (liquid) on the outer wall
    for (let j = 0; j <= throws; j++) blockF.push({ op: "box", w: 6, d: r1(B * 1.45), h: r1(deck - B * 0.6), mode: "add", rotate: tilt(beta), at: along(r1((j - throws / 2) * pitch), B * 0.4, beta) });
  }
  // crank bay and main bearing webs
  blockF.push({ op: "box", w: r1(len), d: r1(Math.min(caseW, B * 1.25) - 10), h: r1(caseH + r * 0.6), mode: "cut", at: { x: 0, y: 0, z: r1(-caseH - 1) } });
  for (let j = 0; j <= throws; j++) blockF.push({ op: "box", w: r1(B * 0.16), d: r1(Math.min(caseW, B * 1.25) - 10), h: r1(caseH * 0.7), mode: "add", at: { x: r1((j - throws / 2) * pitch), y: 0, z: r1(-caseH * 0.6) } });
  // engine mounts
  for (const s of [-1, 1]) blockF.push({ op: "box", w: r1(B * 0.5), d: r1(B * 0.5), h: r1(B * 0.35), mode: "add", at: { x: r1(s * len * 0.3), y: r1(s * (caseW / 2 + B * 0.2)), z: r1(-caseH * 0.4) } });
  solids.push({ id: block, name: spec.diesel ? "بلوك المحرك (حديد صب)" : "بلوك المحرك", material: blockMat, color: spec.diesel ? "#3d4147" : "#7d848c", features: blockF });

  // ---- oil pan ----
  const panH = B * 0.9;
  solids.push({ id: id("oilpan"), name: "كرتير الزيت", material: "فولاذ", color: "#2f3338", parent: block, features: [
    { op: "box", w: r1(len + B * 0.3), d: r1(caseW - 6), h: r1(panH), mode: "new", at: { x: 0, y: 0, z: r1(-caseH - panH) } },
    { op: "shell", t: 2.5 },
    ...Array.from({ length: 6 }, (_, i): SolidFeature => ({ op: "box", w: 3, d: r1(caseW * 0.8), h: 8, mode: "add", at: { x: r1((i - 2.5) * len / 6), y: 0, z: r1(-caseH - panH - 7) } })),
    { op: "cylinder", r: 8, h: 12, mode: "add", at: { x: r1(len * 0.35), y: 0, z: r1(-caseH - panH - 12) } }
  ] });

  // ---- crankshaft ----
  const journalR = B * 0.28, pinR = B * 0.25, webT = B * 0.17;
  const crankF: SolidFeature[] = [];
  const mainXs = Array.from({ length: throws + 1 }, (_, j) => (j - throws / 2) * pitch);
  mainXs.forEach((x, j) => crankF.push({ op: "cylinder", r: r1(journalR), h: r1(B * 0.3), mode: j === 0 ? "new" : "add", rotate: alongX, at: { x: r1(x - B * 0.15), y: 0, z: 0 } }));
  angles.slice(0, throws).forEach((a, j) => {
    const cx = (j - (throws - 1) / 2) * pitch, py = -r * Math.sin(rad(a)), pz = r * Math.cos(rad(a));
    const pinLen = V ? 2 * rodW + 6 : rodW + 4;
    crankF.push({ op: "cylinder", r: r1(pinR), h: r1(pinLen + 2 * webT), mode: "add", rotate: alongX, at: { x: r1(cx - pinLen / 2 - webT), y: r1(py), z: r1(pz) } });
    for (const s of [-1, 1]) {
      const wx = cx + s * (pinLen / 2 + webT / 2);
      // web from the journal to the pin, and its counterweight opposite the pin
      crankF.push({ op: "box", w: r1(webT), d: r1(B * 0.62), h: r1(r + pinR), mode: "add", rotate: { x: a, y: 0, z: 0 }, at: { x: r1(wx), y: 0, z: 0 } });
      crankF.push({ op: "box", w: r1(webT), d: r1(B * 1.05), h: r1(B * 0.42), mode: "add", rotate: { x: (a + 180) % 360, y: 0, z: 0 }, at: { x: r1(wx), y: 0, z: 0 } });
    }
  });
  const front = -len / 2 - B * 0.2, rear = len / 2 + B * 0.2;
  crankF.push({ op: "cylinder", r: r1(journalR * 0.7), h: r1(B * 0.6), mode: "add", rotate: alongX, at: { x: r1(front - B * 0.6), y: 0, z: 0 } });
  crankF.push({ op: "cylinder", r: r1(journalR * 1.5), h: r1(B * 0.12), mode: "add", rotate: alongX, at: { x: r1(rear - B * 0.05), y: 0, z: 0 } });
  solids.push({ id: crank, name: "الكرنك (عمود المرفق)", material: "فولاذ", color: "#9aa3ad", parent: block, joint: { type: "revolute", axis: "x", vector: { x: 1, y: 0, z: 0 }, speed: rpm }, features: crankF });

  // flywheel with starter ring gear, turns with the crank
  const fwR = B * 1.25 + S * 0.3;
  solids.push({ id: id("flywheel"), name: "الحدافة", material: "فولاذ", color: "#5e646b", parent: crank, features: [
    { op: "extrude", profile: { kind: "polygon", sides: Math.min(64, Math.round(fwR / 2)), r: r1(fwR) }, h: 14, mode: "new", rotate: alongX, at: { x: r1(rear + B * 0.07), y: 0, z: 0 } },
    { op: "cylinder", r: r1(fwR * 0.92), h: r1(B * 0.18), mode: "add", rotate: alongX, at: { x: r1(rear + B * 0.07), y: 0, z: 0 } },
    { op: "cylinder", r: r1(fwR * 0.5), h: 20, mode: "cut", rotate: alongX, at: { x: r1(rear + B * 0.2), y: 0, z: 0 } }
  ] });

  // ---- pistons and connecting rods ----
  const swing = Math.asin(r / l) * 180 / Math.PI;
  banks.forEach((beta, bi) => {
    for (let j = 0; j < throws; j++) {
      const k = bi * throws + j;
      const a = angles[j] ?? 0, local = a - beta;
      const x = xOf(j, bi);
      const pin = along(x, pinH, beta);
      const pistonId = id("piston-" + (k + 1));
      // piston: crown, ring lands with three grooves, skirt, hollow underside and pin bore
      const R = B / 2 - 0.05, top = ch, g = Math.max(1.2, B * 0.018);
      const prof = [
        { x: 0, y: -B * 0.42 }, { x: R - 0.4, y: -B * 0.42 }, { x: R - 0.15, y: top - B * 0.24 },
        { x: R, y: top - B * 0.24 }, { x: R, y: top - B * 0.2 }, { x: R - g, y: top - B * 0.2 }, { x: R - g, y: top - B * 0.17 },
        { x: R, y: top - B * 0.17 }, { x: R, y: top - B * 0.13 }, { x: R - g, y: top - B * 0.13 }, { x: R - g, y: top - B * 0.1 },
        { x: R, y: top - B * 0.1 }, { x: R, y: top - B * 0.06 }, { x: R - g, y: top - B * 0.06 }, { x: R - g, y: top - B * 0.03 },
        { x: R, y: top - B * 0.03 }, { x: R, y: top }, { x: B * 0.3, y: top }, { x: B * 0.22, y: top - (spec.diesel ? B * 0.12 : B * 0.02) }, { x: 0, y: top - (spec.diesel ? B * 0.12 : B * 0.02) }
      ].map(p => ({ x: r1(p.x), y: r1(p.y) }));
      solids.push({ id: pistonId, name: "بيستون " + (k + 1), material: "ألمنيوم", color: "#c9ccd1", parent: block,
        joint: { type: "slider", axis: "z", vector: { x: 0, y: r1(dir(beta).y * 1000) / 1000, z: r1(dir(beta).z * 1000) / 1000 }, min: r1(-2 * r), max: 0, speed: rpm, phase: r1(local + 180) },
        features: [
          { op: "revolve", points: prof, mode: "new", rotate: tilt(beta), at: pin },
          { op: "cylinder", r: r1(B * 0.36), h: r1(B * 0.62), mode: "cut", rotate: tilt(beta), at: along(x, pinH - B * 0.43, beta) },
          { op: "cylinder", r: r1(B * 0.12), h: r1(B * 0.9), mode: "cut", rotate: tilt(beta, { y: 90 }), at: { x: r1(x - B * 0.45), y: pin.y, z: pin.z } }
        ] });
      solids.push({ id: id("pin-" + (k + 1)), name: "مسمار البيستون " + (k + 1), material: "فولاذ", color: "#b8bec6", parent: pistonId, features: [
        { op: "tube", ro: r1(B * 0.12 - 0.05), ri: r1(B * 0.06), h: r1(B * 0.84), mode: "new", rotate: alongX, at: { x: r1(x - B * 0.42), y: pin.y, z: pin.z } }] });
      // rod: small end eye, I-beam shank, big end with bolted cap
      const rodF: SolidFeature[] = [
        { op: "tube", ro: r1(B * 0.19), ri: r1(B * 0.125), h: r1(rodW * 0.8), mode: "new", rotate: alongX, at: { x: r1(x - rodW * 0.4), y: pin.y, z: pin.z } },
        { op: "box", w: r1(rodW * 0.8), d: r1(B * 0.2), h: r1(l - B * 0.5), mode: "add", rotate: tilt(beta), at: along(x, r + B * 0.32, beta) },
        { op: "box", w: r1(rodW * 0.5), d: r1(B * 0.08), h: r1(l - B * 0.7), mode: "cut", rotate: tilt(beta), at: along(x - rodW * 0.4, r + B * 0.42, beta) },
        { op: "tube", ro: r1(pinR + B * 0.12), ri: r1(pinR + 0.05), h: r1(rodW), mode: "add", rotate: alongX, at: { ...along(x - rodW / 2, r, beta), x: r1(x - rodW / 2) } },
        { op: "box", w: r1(rodW), d: r1((pinR + B * 0.2) * 2), h: r1(B * 0.1), mode: "add", rotate: tilt(beta), at: along(x, r - B * 0.05, beta) }
      ];
      solids.push({ id: id("rod-" + (k + 1)), name: "بيلا " + (k + 1), material: "فولاذ", color: "#8b939c", parent: pistonId,
        joint: { type: "revolute", axis: "x", vector: { x: 1, y: 0, z: 0 }, origin: pin, min: r1(-swing), max: r1(swing), speed: rpm, phase: r1(local - 90) },
        features: rodF });
    }
  });

  // ---- cylinder heads, valves, camshafts, covers ----
  const headH = B * (spec.dohc ? 0.95 : 0.8);
  banks.forEach((beta, bi) => {
    const side = V ? (bi === 0 ? "اليسار" : "اليمين") : "";
    const head = id("head-" + (bi + 1));
    const xs = Array.from({ length: throws }, (_, j) => xOf(j, bi));
    const headF: SolidFeature[] = [{ op: "box", w: r1(len + B * 0.35), d: r1(B * 1.4), h: r1(headH), mode: "new", rotate: tilt(beta), at: along(0, deck, beta) }];
    // spark plug / injector bores and head bolts
    for (const x of xs) {
      headF.push({ op: "cylinder", r: r1(B * 0.07), h: r1(headH + 2), mode: "cut", rotate: tilt(beta), at: along(x, deck - 1, beta) });
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) headF.push({ op: "cylinder", r: r1(B * 0.06), h: 8, mode: "add", rotate: tilt(beta), at: { ...along(x + sx * pitch * 0.42, deck + headH, beta), y: r1(along(0, deck + headH, beta).y + sy * B * 0.6 * Math.cos(rad(beta))), z: r1(along(0, deck + headH, beta).z + sy * B * 0.6 * Math.sin(rad(beta))) } });
    }
    // intake and exhaust ports on the two sides of the head
    for (const x of xs) for (const sy of [-1, 1]) headF.push({ op: "cylinder", r: r1(B * 0.16), h: r1(B * 0.45), mode: "cut", rotate: tilt(beta, { x: sy * 90 }), at: { ...along(x, deck + headH * 0.45, beta), y: r1(along(x, deck + headH * 0.45, beta).y + sy * B * 0.25 * Math.cos(rad(beta))), z: r1(along(x, deck + headH * 0.45, beta).z + sy * B * 0.25 * Math.sin(rad(beta))) } });
    solids.push({ id: head, name: "راس السلندر" + (side ? " " + side : ""), material: "ألمنيوم", color: "#a4abb3", parent: block, features: headF });

    // valves (fused per head): stems, heads and spring stacks
    const valvesPer = spec.dohc ? 4 : 2, valveF: SolidFeature[] = [];
    for (const x of xs) for (let v = 0; v < valvesPer; v++) {
      const vx = x + (valvesPer === 4 ? (v % 2 ? 1 : -1) * B * 0.17 : 0), side = (valvesPer === 4 ? (v < 2 ? -1 : 1) : (v ? 1 : -1)) * B * 0.2;
      const base = along(vx, deck + 1, beta), off = { y: side * Math.cos(rad(beta)), z: side * Math.sin(rad(beta)) };
      const p = { x: r1(base.x), y: r1(base.y + off.y), z: r1(base.z + off.z) };
      valveF.push({ op: "cone", r1: r1(B * (valvesPer === 4 ? 0.15 : 0.2)), r2: r1(B * 0.04), h: r1(B * 0.06), mode: valveF.length ? "add" : "new", rotate: tilt(beta), at: p });
      valveF.push({ op: "cylinder", r: r1(B * 0.035), h: r1(headH * 0.85), mode: "add", rotate: tilt(beta), at: p });
      const up = along(0, headH * 0.55, beta);
      valveF.push({ op: "tube", ro: r1(B * 0.1), ri: r1(B * 0.07), h: r1(headH * 0.3), mode: "add", rotate: tilt(beta), at: { x: p.x, y: r1(p.y + up.y), z: r1(p.z + up.z) } });
    }
    solids.push({ id: id("valves-" + (bi + 1)), name: "الصبابات والنوابض" + (side ? " " + side : ""), material: "ستانلس", color: "#d8dde3", parent: head, features: valveF });

    // camshafts: one (SOHC) or two (DOHC) per head, turning at half crank speed
    const cams = spec.dohc ? [-1, 1] : [0];
    cams.forEach((c, ci) => {
      const off = c * B * 0.2, centre = along(0, deck + headH + B * 0.12, beta);
      const y = centre.y + off * Math.cos(rad(beta)), z = centre.z + off * Math.sin(rad(beta));
      const camF: SolidFeature[] = [{ op: "cylinder", r: r1(B * 0.1), h: r1(len + B * 0.4), mode: "new", rotate: alongX, at: { x: r1(-len / 2 - B * 0.2), y: r1(y), z: r1(z) } }];
      xs.forEach((x, j) => {
        for (const lx of valvesPer === 4 ? [-B * 0.17, B * 0.17] : [0]) camF.push({ op: "extrude", profile: { kind: "points", points: [{ x: 0, y: r1(B * 0.24) }, { x: r1(B * 0.11), y: r1(B * 0.08) }, { x: r1(B * 0.13), y: 0 }, { x: r1(B * 0.11), y: r1(-B * 0.1) }, { x: 0, y: r1(-B * 0.14) }, { x: r1(-B * 0.11), y: r1(-B * 0.1) }, { x: r1(-B * 0.13), y: 0 }, { x: r1(-B * 0.11), y: r1(B * 0.08) }] }, h: r1(B * 0.12), mode: "add", rotate: { x: r1(-(angles[j] ?? 0) / 2 + ci * 90), y: 90, z: 0 }, at: { x: r1(x + lx - B * 0.06), y: r1(y), z: r1(z) } });
      });
      camF.push({ op: "extrude", profile: { kind: "polygon", sides: 40, r: r1(B * 0.42) }, h: 8, mode: "add", rotate: alongX, at: { x: r1(-len / 2 - B * 0.45), y: r1(y), z: r1(z) } });
      solids.push({ id: id("cam-" + (bi + 1) + "-" + (ci + 1)), name: "عمود الكامات" + (cams.length > 1 ? (c < 0 ? " سحب" : " عادم") : "") + (side ? " " + side : ""), material: "فولاذ", color: "#b0b6bd", parent: head,
        joint: { type: "revolute", axis: "x", vector: { x: 1, y: 0, z: 0 }, origin: { x: 0, y: r1(y), z: r1(z) }, speed: rpm / 2 }, features: camF });
    });

    solids.push({ id: id("cover-" + (bi + 1)), name: "غطا الصبابات" + (side ? " " + side : ""), material: spec.diesel ? "ألمنيوم" : "بلاستيك ABS", color: spec.diesel ? "#55606b" : "#1d1f22", parent: head, features: [
      { op: "extrude", profile: { kind: "rect", w: r1(len + B * 0.3), h: r1(B * 1.3), r: r1(B * 0.2) }, h: r1(B * 0.42), mode: "new", rotate: tilt(beta), at: along(0, deck + headH, beta) },
      ...xs.map((x): SolidFeature => ({ op: "cylinder", r: r1(B * 0.12), h: r1(B * 0.12), mode: "add", rotate: tilt(beta), at: along(x, deck + headH + B * 0.42, beta) })),
      { op: "cylinder", r: r1(B * 0.13), h: r1(B * 0.18), mode: "add", rotate: tilt(beta), at: along(xs[0] + pitch * 0.5, deck + headH + B * 0.42, beta) }
    ] });

    // exhaust manifold on the outer side of each bank
    const outer = V ? (bi === 0 ? -1 : 1) : -1;
    const exF: SolidFeature[] = [];
    for (const x of xs) {
      const port = along(x, deck + headH * 0.45, beta);
      exF.push({ op: "tube", ro: r1(B * 0.19), ri: r1(B * 0.15), h: r1(B * 0.7), mode: exF.length ? "add" : "new", rotate: tilt(beta, { x: -outer * 90 }), at: { x: port.x, y: r1(port.y + outer * B * 0.68 * Math.cos(rad(beta))), z: r1(port.z + outer * B * 0.68 * Math.sin(rad(beta))) } });
    }
    const col = along(0, deck + headH * 0.45, beta);
    exF.push({ op: "tube", ro: r1(B * 0.26), ri: r1(B * 0.21), h: r1(len), mode: "add", rotate: alongX, at: { x: r1(-len / 2), y: r1(col.y + outer * B * 1.4 * Math.cos(rad(beta))), z: r1(col.z + outer * B * 1.4 * Math.sin(rad(beta)) - B * 0.1) } });
    solids.push({ id: id("exhaust-" + (bi + 1)), name: "مانيفولد العادم" + (side ? " " + side : ""), material: spec.diesel ? "حديد صب" : "ستانلس", color: "#6e5a4a", parent: block, features: exF });
  });

  // ---- intake: runners into each port and a plenum with throttle body ----
  const inF: SolidFeature[] = [];
  banks.forEach((beta, bi) => {
    const inner = V ? (bi === 0 ? 1 : -1) : 1;
    for (let j = 0; j < throws; j++) {
      const port = along(xOf(j, bi), deck + headH * 0.45, beta);
      inF.push({ op: "tube", ro: r1(B * 0.2), ri: r1(B * 0.16), h: r1(B * (V ? 0.7 : 1.1)), mode: inF.length ? "add" : "new", rotate: tilt(beta, { x: -inner * 90 }), at: { x: port.x, y: r1(port.y + inner * B * 0.68 * Math.cos(rad(beta))), z: r1(port.z + inner * B * 0.68 * Math.sin(rad(beta))) } });
    }
  });
  const plenumAt = V ? { x: 0, y: 0, z: r1(deck * Math.cos(rad(spec.vAngle / 2)) + headH) } : { x: 0, y: r1(B * 1.9), z: r1(deck + headH * 0.45) };
  inF.push({ op: "extrude", profile: { kind: "rect", w: r1(len), h: r1(B * 0.9), r: r1(B * 0.3) }, h: r1(B * 0.6), mode: "add", at: { ...plenumAt, z: r1(plenumAt.z - B * 0.3) } });
  solids.push({ id: id("intake"), name: spec.diesel ? "مانيفولد السحب" : "مانيفولد السحب والبخاخات", material: "ألمنيوم", color: "#3a3f45", parent: block, features: inF });
  solids.push({ id: id("throttle"), name: spec.diesel ? "مدخل الهوا من التيربو" : "بوابة الغاز (ثروتل)", material: "ألمنيوم", color: "#c0c5cb", parent: block, features: [
    { op: "tube", ro: r1(B * 0.36), ri: r1(B * 0.3), h: r1(B * 0.5), mode: "new", rotate: alongX, at: { x: r1(-len / 2 - B * 0.5), y: plenumAt.y, z: plenumAt.z } },
    { op: "box", w: r1(B * 0.3), d: r1(B * 0.85), h: r1(B * 0.85), mode: "add", at: { x: r1(-len / 2 - B * 0.35), y: plenumAt.y, z: r1(plenumAt.z - B * 0.42) } },
    { op: "cylinder", r: r1(B * 0.28), h: r1(B * 0.4), mode: "cut", rotate: alongX, at: { x: r1(-len / 2 - B * 0.6), y: plenumAt.y, z: plenumAt.z } }
  ] });

  // ---- front: timing cover, water pump, alternator; side: oil filter, starter ----
  const fz = V ? deck * 0.5 : deck * 0.6;
  solids.push({ id: id("timing"), name: "غطا التايمنغ (الجنزير)", material: "ألمنيوم", color: "#8c939b", parent: block, features: [
    { op: "box", w: r1(B * 0.25), d: r1(caseW * 0.9), h: r1(deck + headH + caseH * 0.6), mode: "new", at: { x: r1(-len / 2 - B * 0.32), y: 0, z: r1(-caseH * 0.6) } }, { op: "fillet", r: 4 }] });
  solids.push({ id: id("waterpump"), name: spec.diesel || n > 2 ? "طرمبة المي" : "طرمبة الزيت", material: "ألمنيوم", color: "#9aa1a8", parent: block, features: [
    { op: "cylinder", r: r1(B * 0.42), h: r1(B * 0.3), mode: "new", rotate: alongX, at: { x: r1(-len / 2 - B * 0.62), y: 0, z: r1(fz) } },
    { op: "extrude", profile: { kind: "polygon", sides: 6, r: r1(B * 0.5) }, h: 6, mode: "add", rotate: alongX, at: { x: r1(-len / 2 - B * 0.7), y: 0, z: r1(fz) } }] });
  if (n >= 3) {
    const ay = (V ? caseW / 2 : B * 1.0), az = fz + B * 0.3;
    solids.push({ id: id("alternator"), name: "الدينمو (المولّد)", material: "ألمنيوم", color: "#b5bbc2", parent: block, features: [
      { op: "cylinder", r: r1(B * 0.65), h: r1(B * 1.1), mode: "new", rotate: alongX, at: { x: r1(-len / 2 - B * 0.2), y: r1(ay), z: r1(az) } },
      ...Array.from({ length: 10 }, (_, i): SolidFeature => ({ op: "box", w: r1(B * 0.9), d: 3, h: r1(B * 0.12), mode: "cut", rotate: { x: i * 36, y: 0, z: 0 }, at: { x: r1(-len / 2 + B * 0.35), y: r1(ay), z: r1(az) } })),
      { op: "cylinder", r: r1(B * 0.3), h: r1(B * 0.25), mode: "add", rotate: alongX, at: { x: r1(-len / 2 - B * 0.45), y: r1(ay), z: r1(az) } }] });
  }
  solids.push({ id: id("oilfilter"), name: "فلتر الزيت", material: "فولاذ", color: "#1f5aa6", parent: block, features: [
    { op: "cylinder", r: r1(Math.max(38, B * 0.4)), h: r1(Math.max(70, B * 0.9)), mode: "new", rotate: { x: -90, y: 0, z: 0 }, at: { x: r1(len * 0.15), y: r1(caseW / 2), z: r1(-caseH * 0.45) } },
    { op: "chamfer", d: 3 }] });
  solids.push({ id: id("starter"), name: "سلف التشغيل (المارش)", material: "فولاذ", color: "#2b2d31", parent: block, features: [
    { op: "cylinder", r: r1(Math.max(35, B * 0.38)), h: r1(B * 1.3), mode: "new", rotate: alongX, at: { x: r1(rear - B * 1.4), y: r1(-caseW / 2 - B * 0.25), z: r1(-caseH * 0.3) } },
    { op: "cylinder", r: r1(B * 0.15), h: r1(B * 0.4), mode: "add", rotate: alongX, at: { x: r1(rear - B * 0.1), y: r1(-caseW / 2 - B * 0.25), z: r1(-caseH * 0.3) } }] });

  // ---- diesel extras: turbocharger and injection pump ----
  if (spec.diesel) {
    const ty = -caseW / 2 - B * 1.6, tz = deck * 0.75;
    solids.push({ id: id("turbo"), name: "التيربو", material: "حديد صب", color: "#6a6f75", parent: block, features: [
      { op: "cylinder", r: r1(B * 0.75), h: r1(B * 0.5), mode: "new", rotate: { x: 90, y: 0, z: 0 }, at: { x: r1(len * 0.1), y: r1(ty + B * 0.3), z: r1(tz) } },
      { op: "cylinder", r: r1(B * 0.65), h: r1(B * 0.5), mode: "add", rotate: { x: 90, y: 0, z: 0 }, at: { x: r1(len * 0.1), y: r1(ty - B * 0.45), z: r1(tz) } },
      { op: "cylinder", r: r1(B * 0.3), h: r1(B * 0.35), mode: "add", rotate: { x: 90, y: 0, z: 0 }, at: { x: r1(len * 0.1), y: r1(ty), z: r1(tz) } }] });
    solids.push({ id: id("injpump"), name: "طرمبة الديزل (الحقن)", material: "ألمنيوم", color: "#8a8f95", parent: block, features: [
      { op: "box", w: r1(B * 1.2), d: r1(B * 0.6), h: r1(B * 0.7), mode: "new", at: { x: r1(-len / 2 + B * 0.6), y: r1(caseW / 2 + B * 0.35), z: r1(deck * 0.4) } }, { op: "fillet", r: 5 }] });
  }

  // ---- motorcycle: clutch, two gearbox shafts with gear pairs, sprocket ----
  if (spec.gearbox && n <= 2) {
    const gx = 0, gz = -caseH * 0.4, gy1 = B * 1.15, gy2 = B * 1.75;
    solids.push({ id: id("gearcase"), name: "علبة السرعة (الكرتير الخلفي)", material: "ألمنيوم", color: "#7d848c", parent: block, features: [
      { op: "box", w: r1(len + B * 0.4), d: r1(B * 1.6), h: r1(B * 1.4), mode: "new", at: { x: 0, y: r1((gy1 + gy2) / 2), z: r1(gz - B * 0.7) } }, { op: "shell", t: 4 }] });
    const shaft = (key: string, name: string, y: number, ratio: number) => {
      const sid = id(key);
      solids.push({ id: sid, name, material: "فولاذ", color: "#aeb4bb", parent: block, joint: { type: "revolute", axis: "x", vector: { x: 1, y: 0, z: 0 }, origin: { x: 0, y: r1(y), z: r1(gz) }, speed: r1(rpm * ratio) }, features: [
        { op: "cylinder", r: r1(B * 0.1), h: r1(len + B * 0.3), mode: "new", rotate: alongX, at: { x: r1(gx - len / 2 - B * 0.15), y: r1(y), z: r1(gz) } }] });
      return sid;
    };
    const s1 = shaft("mainshaft", "عمود الدخول (الرئيسي)", gy1, 0.33), s2 = shaft("countershaft", "عمود الخروج (الثانوي)", gy2, 0.2);
    for (let g = 0; g < 5; g++) {
      const t1 = 14 + g * 4, t2 = 34 - g * 3, m = Math.max(1.5, B / 40), gx2 = -len / 2 + (g + 0.5) * len / 5;
      for (const [sid, teeth, y] of [[s1, t1, gy1], [s2, t2, gy2]] as const) {
        const gear = standardPartSolid({ type: "gear", module: m, teeth, width: r1(len / 7), bore: r1(B * 0.2) }, id("gear-" + g + (sid === s1 ? "a" : "b")));
        solids.push({ ...gear, name: "ترس السرعة " + (g + 1) + (sid === s1 ? " (دخول)" : " (خروج)"), parent: sid, features: [...gear.features, { op: "rotate", axis: "y", angle: 90 }, { op: "move", by: { x: r1(gx2 - len / 14), y: r1(y), z: r1(gz) } }] });
      }
    }
    solids.push({ id: id("clutch"), name: "الكلتش (أقراص بالزيت)", material: "ألمنيوم", color: "#b39b6b", parent: s1, features: [
      { op: "cylinder", r: r1(B * 0.75), h: r1(B * 0.55), mode: "new", rotate: alongX, at: { x: r1(rear + B * 0.25), y: r1(gy1), z: r1(gz) } },
      ...Array.from({ length: 6 }, (_, i): SolidFeature => ({ op: "cylinder", r: r1(B * 0.7), h: 1.2, mode: "cut", rotate: alongX, at: { x: r1(rear + B * 0.3 + i * B * 0.08), y: r1(gy1), z: r1(gz) } }))] });
    solids.push({ id: id("sprocket"), name: "ترس الجنزير الأمامي", material: "فولاذ", color: "#3b3f44", parent: s2, features: [
      { op: "extrude", profile: { kind: "polygon", sides: 14, r: r1(B * 0.45) }, h: 10, mode: "new", rotate: alongX, at: { x: r1(-len / 2 - B * 0.55), y: r1(gy2), z: r1(gz) } }] });
    // the alternator side cover keeps fingers off the sprocket
    solids.push({ id: id("sprocket-cover"), name: "غطا ترس الجنزير", material: "ألمنيوم", color: "#8c939b", parent: block, features: [
      { op: "box", w: 30, d: r1(B * 1.4), h: r1(B * 1.3), mode: "new", at: { x: r1(-len / 2 - B * 0.75), y: r1(gy2), z: r1(gz - B * 0.65) } }, { op: "shell", t: 3 }] });
  }
  return solids;
}
