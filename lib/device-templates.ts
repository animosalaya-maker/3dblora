// Ready-made device templates: a few parameters → an assembly of parametric solids (with moving joints).
// Shapes are simplified engineering models for layout, sizing and presentation, not manufacturing drawings.
import type { Solid, SolidFeature } from "./solid-model";
import { BEARINGS, IEC_FRAMES, standardPartSolid, type IecFrame } from "./standard-parts";
import { ENGINE_PRESETS, buildEngine } from "./engine-generator";
import { MACHINE_TEMPLATES } from "./machine-generator";
import { PART_CATALOG } from "./part-catalog";

type Params = Record<string, number>;
export type TemplateField = { key: string; label: string; min: number; max: number; step?: number; options?: { value: number; label: string }[] };
export type DeviceTemplate = { id: string; label: string; category?: string; fields: TemplateField[]; defaults: Params; build: (p: Params, id: (name: string) => string) => Solid[]; resolve?: (p: Params) => Params; checks?: (p: Params) => { lines: string[]; warnings: string[] } };

const ring = (count: number, fn: (i: number, angle: number) => SolidFeature): SolidFeature[] => Array.from({ length: count }, (_, i) => fn(i, 360 * i / count));
const FRAME_OPTIONS = (Object.keys(IEC_FRAMES) as IecFrame[]).map(key => ({ value: Number(key), label: "IEC " + key }));

/** Wheel lying in the XZ plane (axle along Y), centred at (x, y, r). */
function wheel(id: string, name: string, r: number, width: number, x: number, y: number, spokes: number): Solid {
  return {
    id, name, color: "#2b2b2b", material: "مطاط", joint: { type: "revolute", axis: "y", origin: { x, y, z: r }, speed: 60 },
    features: [
      { op: "tube", ro: r, ri: r * 0.72, h: width, mode: "new", rotate: { x: 90, y: 0, z: 0 }, at: { x, y: y + width / 2, z: r } },
      { op: "tube", ro: r * 0.72, ri: r * 0.64, h: width * 0.6, mode: "add", rotate: { x: 90, y: 0, z: 0 }, at: { x, y: y + width * 0.3, z: r } },
      { op: "cylinder", r: r * 0.12, h: width * 0.7, mode: "add", rotate: { x: 90, y: 0, z: 0 }, at: { x, y: y + width * 0.35, z: r } },
      ...ring(spokes, (_, a) => ({ op: "box", w: r * 1.3, d: width * 0.15, h: r * 0.06, mode: "add", rotate: { x: 0, y: a, z: 0 }, at: { x, y, z: r } }))
    ]
  };
}

export const DEVICE_TEMPLATES: DeviceTemplate[] = [
  {
    id: "engine", label: "محرك بنزين أو ديزل كامل (دراجة، سيارة، باص، شاحنة، V6، V8، V12)",
    fields: [
      { key: "preset", label: "النوع", min: 0, max: ENGINE_PRESETS.length, options: [{ value: 0, label: "مخصص (حسب الأرقام تحت)" }, ...ENGINE_PRESETS.map(p => ({ value: p.value, label: p.label }))] },
      { key: "cylinders", label: "عدد السلندرات", min: 1, max: 12, step: 1 },
      { key: "layout", label: "الترتيب", min: 0, max: 1, options: [{ value: 0, label: "على خط واحد (Inline)" }, { value: 1, label: "على شكل V" }] },
      { key: "bore", label: "قطر السلندر (mm)", min: 40, max: 180 },
      { key: "stroke", label: "الشوط (mm)", min: 30, max: 220 },
      { key: "vAngle", label: "زاوية V (درجة)", min: 15, max: 120 },
      { key: "diesel", label: "الوقود", min: 0, max: 1, options: [{ value: 0, label: "بنزين" }, { value: 1, label: "ديزل" }] },
      { key: "dohc", label: "الكامات", min: 0, max: 1, options: [{ value: 1, label: "كامتين بكل راس (DOHC)" }, { value: 0, label: "كامة واحدة (SOHC)" }] },
      { key: "rpm", label: "السرعة للعرض (rpm)", min: 1, max: 600 }
    ],
    defaults: { preset: 4, cylinders: 4, layout: 0, bore: 80, stroke: 80, vAngle: 90, diesel: 0, dohc: 1, rpm: 40 },
    build: (p, id) => {
      const preset = ENGINE_PRESETS.find(item => item.value === p.preset);
      const spec = preset
        ? { ...preset.spec, rpm: p.rpm }
        : { cylinders: Math.round(p.cylinders), layout: p.layout === 1 && p.cylinders % 2 === 0 && p.cylinders >= 2 ? "V" as const : "inline" as const, bore: p.bore, stroke: p.stroke, vAngle: p.vAngle, diesel: p.diesel === 1, dohc: p.dohc === 1, rpm: p.rpm, gearbox: p.cylinders <= 2, name: "محرك مخصص" };
      if (spec.layout === "inline" && spec.cylinders > 6) spec.cylinders = 6;
      return buildEngine(spec, id);
    }
  },
  {
    id: "motor", label: "موتور كهربائي مفصّل (جسم، ملفات، دوّار، رولمانات، مروحة)",
    fields: [{ key: "frame", label: "المقاس", min: 63, max: 112, options: FRAME_OPTIONS }, { key: "rpm", label: "السرعة للعرض (rpm)", min: 1, max: 3600 }],
    defaults: { frame: 80, rpm: 60 },
    build: (p, id) => {
      const f = IEC_FRAMES[String(p.frame) as IecFrame] ?? IEC_FRAMES["80"];
      const R = f.body / 2, L = f.length * 0.62, H = f.H;
      const at = (y: number) => ({ x: 0, y, z: H });
      const along: { x: number; y: number; z: number } = { x: -90, y: 0, z: 0 };
      const bearingCode = f.D <= 14 ? "6202" : f.D <= 19 ? "6204" : f.D <= 24 ? "6205" : "6206";
      const b = BEARINGS[bearingCode];
      const housing = id("housing"), rotor = id("rotor");
      return [
        { id: housing, name: "جسم الموتور", material: "ألمنيوم", color: "#5b7da8", features: [
          { op: "tube", ro: R, ri: R - 6, h: L, mode: "new", rotate: along, at: at(0) },
          ...ring(12, (_, a) => ({ op: "box", w: 3, d: L, h: R + 9, mode: "add", rotate: { x: 0, y: a, z: 0 }, at: { x: 0, y: L / 2, z: H } })),
          { op: "cylinder", r: R - 5, h: L, mode: "cut", rotate: along, at: at(-1) },
          { op: "box", w: f.A + 30, d: f.B + 30, h: 12, mode: "add", at: { x: 0, y: L / 2, z: 0 } },
          { op: "box", w: f.A * 0.45, d: f.B * 0.6, h: H - R + 8, mode: "add", at: { x: 0, y: L / 2, z: 6 } },
          { op: "box", w: R * 0.8, d: R * 0.8, h: R * 0.45, mode: "add", at: { x: 0, y: L * 0.55, z: H + R - 4 } }
        ] },
        { id: id("stator"), name: "ملفات الثابت (Stator)", material: "نحاس", color: "#b87333", parent: housing, features: [{ op: "tube", ro: R - 6, ri: R * 0.55, h: L * 0.7, mode: "new", rotate: along, at: at(L * 0.15) }] },
        { id: id("cap-front"), name: "غطاء أمامي", material: "ألمنيوم", color: "#6f8fb8", parent: housing, features: [
          { op: "cylinder", r: R, h: 12, mode: "new", rotate: along, at: at(-12) }, { op: "cylinder", r: b.D / 2, h: 14, mode: "cut", rotate: along, at: at(-13) }] },
        { id: id("cap-rear"), name: "غطاء خلفي", material: "ألمنيوم", color: "#6f8fb8", parent: housing, features: [
          { op: "cylinder", r: R, h: 12, mode: "new", rotate: along, at: at(L) }, { op: "cylinder", r: b.D / 2, h: 14, mode: "cut", rotate: along, at: at(L - 1) }] },
        { id: rotor, name: "الدوّار والعمود", material: "فولاذ", color: "#9aa5b1", parent: housing, joint: { type: "revolute", axis: "y", origin: { x: 0, y: 0, z: H }, speed: p.rpm },
          features: [
            { op: "cylinder", r: R * 0.53, h: L * 0.7, mode: "new", rotate: along, at: at(L * 0.15) },
            { op: "cylinder", r: f.D / 2, h: L + 24 + f.E + 40, mode: "add", rotate: along, at: at(-12 - f.E) },
            { op: "box", w: f.D / 4, d: f.E * 0.8, h: f.D / 4, mode: "cut", at: { x: 0, y: -12 - f.E * 0.9, z: H + f.D / 2 - f.D / 8 } }
          ] },
        { ...standardPartSolid({ type: "bearing", code: bearingCode }, id("bearing-front")), name: "رولمان أمامي " + bearingCode, parent: housing, features: standardPartSolid({ type: "bearing", code: bearingCode }, "x").features.map(feature => ({ ...feature, ...("at" in feature || "mode" in feature ? { rotate: along, at: { x: (feature as { at?: { x: number } }).at?.x ?? 0, y: -12 + ((feature as { at?: { z: number } }).at?.z ?? 0), z: H + ((feature as { at?: { y: number } }).at?.y ?? 0) } } : {}) } as SolidFeature)) },
        { id: id("fan"), name: "مروحة التبريد", material: "بلاستيك ABS", color: "#3a3a3a", parent: rotor, features: [
          { op: "cylinder", r: R * 0.25, h: 25, mode: "new", rotate: along, at: at(L + 20) },
          ...ring(8, (_, a) => ({ op: "box", w: 3, d: 25, h: R * 0.8, mode: "add", rotate: { x: 0, y: a, z: 0 }, at: { x: 0, y: L + 32, z: H } }))] },
        { id: id("fan-cover"), name: "غطاء المروحة", material: "فولاذ", color: "#4a6a94", parent: housing, features: [
          { op: "tube", ro: R + 4, ri: R + 1, h: 60, mode: "new", rotate: along, at: at(L + 12) },
          { op: "cylinder", r: R + 4, h: 3, mode: "add", rotate: along, at: at(L + 72) },
          { op: "holeCircle", count: 12, pitchR: R * 0.6, r: R * 0.1, cx: 0, cy: H }
        ] }
      ];
    }
  },
  {
    id: "centrifugalPump", label: "طرمبة سنترفيج على قاعدة مع موتور",
    fields: [{ key: "impeller", label: "قطر الريشة (mm)", min: 100, max: 400 }, { key: "outlet", label: "قطر المخرج (mm)", min: 20, max: 150 }, { key: "frame", label: "الموتور", min: 63, max: 112, options: FRAME_OPTIONS }, { key: "rpm", label: "السرعة للعرض (rpm)", min: 1, max: 3600 }],
    defaults: { impeller: 160, outlet: 40, frame: 90, rpm: 40 },
    build: (p, id) => {
      const f = IEC_FRAMES[String(p.frame) as IecFrame] ?? IEC_FRAMES["90"];
      const H = f.H + 40, ri = p.impeller / 2, casing = ri + p.outlet * 0.9;
      const along = { x: -90, y: 0, z: 0 };
      const base = id("base"), volute = id("volute");
      const motor = standardPartSolid({ type: "motor", frame: String(p.frame) as IecFrame }, id("motor"));
      return [
        { id: base, name: "قاعدة", material: "فولاذ", color: "#555555", features: [{ op: "box", w: f.A + 160, d: f.length + 260, h: 40, mode: "new", at: { x: 0, y: (f.length + 120) / 2 - 140, z: 0 } }] },
        { ...motor, parent: base, features: [...motor.features, { op: "move", by: { x: 0, y: 40, z: 40 } }] },
        { id: volute, name: "الحلزون (الكيسنغ)", material: "حديد صب", color: "#2f5d8a", parent: base, features: [
          { op: "cylinder", r: casing, h: 70, mode: "new", rotate: along, at: { x: 0, y: -110, z: H } },
          { op: "cylinder", r: ri + 4, h: 50, mode: "cut", rotate: along, at: { x: 0, y: -100, z: H } },
          { op: "tube", ro: p.outlet / 2 + 6, ri: p.outlet / 2, h: casing + 40, mode: "add", at: { x: casing - p.outlet / 2 - 6, y: -75, z: H } },
          { op: "tube", ro: p.outlet * 0.65 + 6, ri: p.outlet * 0.65, h: 90, mode: "add", rotate: along, at: { x: 0, y: -200, z: H } },
          { op: "box", w: casing * 1.2, d: 60, h: H - casing + 10, mode: "add", at: { x: 0, y: -75, z: 40 } }
        ] },
        { id: id("impeller"), name: "الريشة (الإمبلر)", material: "نحاس أصفر", color: "#c9a227", parent: volute, joint: { type: "revolute", axis: "y", origin: { x: 0, y: 0, z: H }, speed: p.rpm }, features: [
          { op: "cylinder", r: ri, h: 6, mode: "new", rotate: along, at: { x: 0, y: -60, z: H } },
          ...ring(6, (_, a) => ({ op: "box", w: 4, d: 30, h: ri * 0.95, mode: "add", rotate: { x: 0, y: a + 20, z: 0 }, at: { x: 0, y: -75, z: H } })),
          { op: "cylinder", r: f.D / 2, h: 110, mode: "add", rotate: along, at: { x: 0, y: -60, z: H } }
        ] }
      ];
    }
  },
  {
    id: "wellPump", label: "طرمبة بير غاطسة (4 إنش)",
    fields: [{ key: "stages", label: "عدد المراحل", min: 2, max: 40 }, { key: "diameter", label: "القطر (mm)", min: 75, max: 200 }, { key: "motorLength", label: "طول الموتور (mm)", min: 300, max: 1200 }],
    defaults: { stages: 12, diameter: 98, motorLength: 520 },
    build: (p, id) => {
      const r = p.diameter / 2, stage = 38, pumpLen = p.stages * stage + 120;
      const motor = id("motor"), pump = id("pump");
      return [
        { id: motor, name: "موتور غاطس", material: "ستانلس", color: "#a7b0ba", features: [
          { op: "cylinder", r, h: p.motorLength, mode: "new" }, { op: "chamfer", d: 3 }] },
        { id: id("intake"), name: "مدخل مع مصفاة", material: "ستانلس", color: "#8d969f", parent: motor, features: [
          { op: "tube", ro: r, ri: r - 4, h: 80, mode: "new", at: { x: 0, y: 0, z: p.motorLength } },
          ...ring(10, (_, a) => ({ op: "box", w: 8, d: p.diameter + 10, h: 50, mode: "cut", rotate: { x: 0, y: 0, z: a / 2 }, at: { x: 0, y: 0, z: p.motorLength + 15 } }))] },
        { id: pump, name: `جسم الطرمبة (${p.stages} مرحلة)`, material: "ستانلس", color: "#c3ccd5", parent: motor, features: [
          { op: "tube", ro: r, ri: r - 3, h: pumpLen, mode: "new", at: { x: 0, y: 0, z: p.motorLength + 80 } },
          ...Array.from({ length: p.stages }, (_, i): SolidFeature => ({ op: "tube", ro: r + 1, ri: r - 3, h: 2, mode: "add", at: { x: 0, y: 0, z: p.motorLength + 80 + 60 + i * stage } }))] },
        { id: id("outlet"), name: "مخرج 1¼ إنش", material: "نحاس أصفر", color: "#c9a227", parent: pump, features: [
          { op: "cone", r1: r, r2: 25, h: 60, mode: "new", at: { x: 0, y: 0, z: p.motorLength + 80 + pumpLen } },
          { op: "tube", ro: 21, ri: 16, h: 50, mode: "add", at: { x: 0, y: 0, z: p.motorLength + 140 + pumpLen } }] },
        { id: id("cable-guard"), name: "واقي الكابل", material: "ستانلس", color: "#8d969f", parent: pump, features: [
          { op: "box", w: 22, d: 10, h: pumpLen, mode: "new", at: { x: 0, y: r + 4, z: p.motorLength + 80 } }] }
      ];
    }
  },
  {
    id: "waterHeater", label: "سخان مي كهربائي (خزان)",
    fields: [{ key: "litres", label: "السعة (L)", min: 10, max: 300 }, { key: "kw", label: "قدرة السخان (kW)", min: 0.5, max: 6, step: 0.5 }],
    defaults: { litres: 80, kw: 2 },
    build: (p, id) => {
      const inner = Math.max(150, Math.round(Math.cbrt(p.litres * 1e6 / (Math.PI * 2.4)) * 1.0));
      const height = Math.round(p.litres * 1e6 / (Math.PI * inner * inner));
      const tank = id("tank");
      return [
        { id: tank, name: `خزان ${p.litres} L`, material: "فولاذ", color: "#e8e8e8", features: [
          { op: "cylinder", r: inner + 45, h: height + 90, mode: "new" }, { op: "fillet", r: 30 }] },
        { id: id("inner"), name: "الخزان الداخلي المطلي", material: "فولاذ", color: "#4a90c2", parent: tank, hidden: true, features: [
          { op: "cylinder", r: inner, h: height, mode: "new", at: { x: 0, y: 0, z: 45 } }, { op: "shell", t: 2 }] },
        { id: id("element"), name: `مقاومة ${p.kw} kW`, material: "نحاس", color: "#b87333", parent: tank, features: [
          { op: "cylinder", r: 6, h: height * 0.55, mode: "new", at: { x: -25, y: 0, z: 60 } }, { op: "cylinder", r: 6, h: height * 0.55, mode: "add", at: { x: 25, y: 0, z: 60 } },
          { op: "cylinder", r: 30, h: 20, mode: "add", at: { x: 0, y: 0, z: 40 } }] },
        { id: id("pipes"), name: "مدخل بارد ومخرج ساخن ½ إنش", material: "نحاس أصفر", color: "#c9a227", parent: tank, features: [
          { op: "tube", ro: 10.5, ri: 7.5, h: 70, mode: "new", at: { x: -inner * 0.4, y: 0, z: -40 } }, { op: "tube", ro: 10.5, ri: 7.5, h: 70, mode: "add", at: { x: inner * 0.4, y: 0, z: -40 } }] },
        { id: id("thermostat"), name: "ترموستات", material: "بلاستيك ABS", color: "#333333", parent: tank, features: [{ op: "box", w: 120, d: 50, h: 160, mode: "new", at: { x: 0, y: -(inner + 60), z: 40 } }] }
      ];
    }
  },
  {
    id: "heater", label: "صوبة كهربائية",
    fields: [{ key: "width", label: "العرض (mm)", min: 300, max: 1200 }, { key: "elements", label: "عدد المقاومات", min: 1, max: 5 }],
    defaults: { width: 500, elements: 3 },
    build: (p, id) => {
      const W = p.width, H = 520, D = 160, body = id("body");
      return [
        { id: body, name: "جسم الصوبة", material: "فولاذ", color: "#2d2d2d", features: [
          { op: "box", w: W, d: D, h: H, mode: "new", at: { x: 0, y: 0, z: 40 } }, { op: "box", w: W - 40, d: D, h: H - 120, mode: "cut", at: { x: 0, y: -30, z: 100 } }, { op: "fillet", r: 6 }] },
        { id: id("elements"), name: `مقاومات (${p.elements})`, material: "نحاس", color: "#ff6a2a", parent: body, features: Array.from({ length: p.elements }, (_, i): SolidFeature => ({
          op: "cylinder", r: 9, h: W - 70, mode: i === 0 ? "new" : "add", rotate: { x: 0, y: 90, z: 0 }, at: { x: -(W - 70) / 2, y: 10, z: p.elements === 1 ? 40 + H / 2 : 140 + i * (H - 200) / (p.elements - 1) } })) },
        { id: id("grill"), name: "شبك أمامي", material: "فولاذ", color: "#b0b0b0", parent: body, features: Array.from({ length: Math.round((W - 40) / 30) }, (_, i): SolidFeature => ({
          op: "cylinder", r: 2, h: H - 120, mode: i === 0 ? "new" : "add", at: { x: -(W - 40) / 2 + 15 + i * 30, y: -D / 2 + 5, z: 100 } })) },
        { id: id("feet"), name: "أرجل", material: "فولاذ", color: "#444444", parent: body, features: [
          { op: "box", w: 60, d: D + 120, h: 40, mode: "new", at: { x: -W / 2 + 60, y: 0, z: 0 } }, { op: "box", w: 60, d: D + 120, h: 40, mode: "add", at: { x: W / 2 - 60, y: 0, z: 0 } }] }
      ];
    }
  },
  {
    id: "ledBulb", label: "لمبة LED بقاعدة E27",
    fields: [{ key: "diameter", label: "قطر اللمبة (mm)", min: 45, max: 120 }],
    defaults: { diameter: 60 },
    build: (p, id) => {
      const r = p.diameter / 2, base = id("base");
      return [
        { id: base, name: "قاعدة E27", material: "نحاس أصفر", color: "#c9a227", features: [
          { op: "cylinder", r: 13.25, h: 24, mode: "new" },
          ...Array.from({ length: 5 }, (_, i): SolidFeature => ({ op: "tube", ro: 13.9, ri: 13, h: 1.6, mode: "add", at: { x: 0, y: 0, z: 3 + i * 3.6 } })),
          { op: "cylinder", r: 4, h: 3, mode: "add", at: { x: 0, y: 0, z: -2 } }] },
        { id: id("neck"), name: "جسم مبدد الحرارة", material: "ألمنيوم", color: "#f0f0f0", parent: base, features: [{ op: "cone", r1: 15, r2: r * 0.85, h: r * 0.9, mode: "new", at: { x: 0, y: 0, z: 24 } }] },
        { id: id("globe"), name: "الغطاء الحليبي", material: "بلاستيك ABS", color: "#fffbe8", parent: base, features: [
          { op: "sphere", r, mode: "new", at: { x: 0, y: 0, z: 24 + r * 0.9 + r * 0.55 } }, { op: "cylinder", r: r * 0.85, h: r, mode: "cut", at: { x: 0, y: 0, z: 24 } }] }
      ];
    }
  },
  {
    id: "barberChair", label: "كرسي حلاقة هيدروليك",
    fields: [{ key: "seatWidth", label: "عرض المقعد (mm)", min: 450, max: 650 }, { key: "lift", label: "مشوار الرفع (mm)", min: 50, max: 200 }],
    defaults: { seatWidth: 540, lift: 150 },
    build: (p, id) => {
      const W = p.seatWidth, base = id("base"), column = id("column"), seat = id("seat");
      return [
        { id: base, name: "قاعدة دائرية", material: "ستانلس", color: "#c3ccd5", features: [{ op: "cylinder", r: 300, h: 25, mode: "new" }, { op: "chamfer", d: 4 }] },
        { id: column, name: "عمود هيدروليك", material: "ستانلس", color: "#a7b0ba", parent: base, joint: { type: "slider", axis: "z", min: 0, max: p.lift, speed: 10 }, features: [
          { op: "cylinder", r: 55, h: 320, mode: "new", at: { x: 0, y: 0, z: 25 } }, { op: "cylinder", r: 40, h: 60, mode: "add", at: { x: 0, y: 0, z: 345 } }] },
        { id: seat, name: "المقعد", material: "خشب", color: "#3b2a1e", parent: column, joint: { type: "revolute", axis: "z", min: -90, max: 90, speed: 6 }, features: [
          { op: "box", w: W, d: 520, h: 110, mode: "new", at: { x: 0, y: 0, z: 400 } }, { op: "fillet", r: 25 }] },
        { id: id("back"), name: "الظهر مع مسند الرأس", material: "خشب", color: "#3b2a1e", parent: seat, features: [
          { op: "box", w: W - 20, d: 100, h: 620, mode: "new", rotate: { x: -12, y: 0, z: 0 }, at: { x: 0, y: 230, z: 490 } },
          { op: "box", w: 260, d: 90, h: 140, mode: "add", rotate: { x: -12, y: 0, z: 0 }, at: { x: 0, y: 270, z: 1140 } }] },
        { id: id("arms"), name: "مساند اليدين", material: "ستانلس", color: "#c3ccd5", parent: seat, features: [
          { op: "box", w: 70, d: 460, h: 50, mode: "new", at: { x: -W / 2 - 45, y: -10, z: 640 } }, { op: "box", w: 70, d: 460, h: 50, mode: "add", at: { x: W / 2 + 45, y: -10, z: 640 } },
          { op: "box", w: 30, d: 30, h: 150, mode: "add", at: { x: -W / 2 - 45, y: -150, z: 495 } }, { op: "box", w: 30, d: 30, h: 150, mode: "add", at: { x: W / 2 + 45, y: -150, z: 495 } }] },
        { id: id("foot"), name: "مسند القدمين", material: "ستانلس", color: "#c3ccd5", parent: seat, features: [
          { op: "box", w: W - 60, d: 160, h: 20, mode: "new", at: { x: 0, y: -440, z: 180 } }, { op: "box", w: 30, d: 220, h: 30, mode: "add", rotate: { x: -55, y: 0, z: 0 }, at: { x: 0, y: -300, z: 300 } }] }
      ];
    }
  },
  {
    id: "gamingChair", label: "كرسي كيمنك / مكتب بمكبس غاز",
    fields: [
      { key: "seatWidth", label: "عرض المقعد (mm)", min: 460, max: 620 }, { key: "seatDepth", label: "عمق المقعد (mm)", min: 460, max: 580 },
      { key: "backHeight", label: "ارتفاع الظهر (mm)", min: 650, max: 1000 }, { key: "stroke", label: "شوط مكبس الغاز (mm)", min: 75, max: 150, step: 5 },
      { key: "recline", label: "أقصى إمالة للظهر (°)", min: 100, max: 165 }, { key: "arms", label: "مساند اليدين", min: 0, max: 1, options: [{ value: 1, label: "نعم (4D)" }, { value: 0, label: "لا" }] }
    ],
    defaults: { seatWidth: 540, seatDepth: 520, backHeight: 850, stroke: 120, recline: 155, arms: 1 },
    build: (p, id) => gamingChair(p, id),
    checks: p => {
      const g = gamingChairGeometry(p);
      const lines = [
        `ارتفاع المقعد: ${g.seatLow}–${g.seatHigh} mm (شوط ${p.stroke})`,
        `الارتفاع الكلي: ${g.totalLow}–${g.totalHigh} mm`,
        `القاعدة: Ø711 (28")، 5 عجلات Ø60 بساق 11×22`,
        `مكبس الغاز: Class 4، الأنبوب Ø50، الذراع Ø28، الطول ${g.liftLen}/${g.liftLen + p.stroke} mm`,
        `إمالة الظهر: من 90° لـ ${p.recline}°`
      ];
      const warnings: string[] = [];
      if (g.seatLow > 520) warnings.push("أوطى ارتفاع للمقعد أعلى من 520 mm؛ ناس كتير ما رح توصل رجليها للأرض. اختار مكبس شوطه أقصر.");
      return { lines, warnings };
    }
  },
  {
    id: "clipper", label: "ماكينة حلاقة",
    fields: [{ key: "length", label: "الطول (mm)", min: 120, max: 220 }, { key: "bladeWidth", label: "عرض الشفرة (mm)", min: 30, max: 50 }],
    defaults: { length: 165, bladeWidth: 45 },
    build: (p, id) => {
      const L = p.length, B = p.bladeWidth, body = id("body"), fixed = id("blade-fixed");
      const teeth = Math.floor(B / 1.6);
      return [
        { id: body, name: "الجسم", material: "بلاستيك ABS", color: "#1f1f1f", features: [
          { op: "box", w: 48, d: 36, h: L, mode: "new" }, { op: "fillet", r: 12 },
          { op: "box", w: 14, d: 6, h: 30, mode: "cut", at: { x: 0, y: -18, z: L * 0.45 } }] },
        { id: id("motor"), name: "موتور صغير", material: "فولاذ", color: "#9aa5b1", parent: body, hidden: true, features: [{ op: "cylinder", r: 12, h: 38, mode: "new", at: { x: 0, y: 0, z: L * 0.55 } }] },
        { id: id("switch"), name: "زر التشغيل", material: "بلاستيك ABS", color: "#d4a24c", parent: body, joint: { type: "slider", axis: "z", min: 0, max: 8, speed: 20 }, features: [{ op: "box", w: 10, d: 6, h: 14, mode: "new", at: { x: 0, y: -19, z: L * 0.47 } }] },
        { id: fixed, name: "الشفرة الثابتة", material: "ستانلس", color: "#d0d6dc", parent: body, features: [
          { op: "box", w: B, d: 3, h: 28, mode: "new", at: { x: 0, y: -8, z: L } },
          ...Array.from({ length: teeth }, (_, i): SolidFeature => ({ op: "box", w: 0.7, d: 4, h: 6, mode: "cut", at: { x: -B / 2 + 1 + i * (B - 2) / (teeth - 1), y: -8, z: L + 23 } }))] },
        { id: id("blade-moving"), name: "الشفرة المتحركة", material: "ستانلس", color: "#eef2f5", parent: fixed, joint: { type: "slider", axis: "x", min: -0.8, max: 0.8, speed: 300 }, features: [
          { op: "box", w: B - 6, d: 2, h: 22, mode: "new", at: { x: 0, y: -5.5, z: L + 2 } },
          ...Array.from({ length: teeth - 2 }, (_, i): SolidFeature => ({ op: "box", w: 0.7, d: 3, h: 5, mode: "cut", at: { x: -(B - 6) / 2 + 1 + i * (B - 8) / (teeth - 3), y: -5.5, z: L + 19 } }))] }
      ];
    }
  },
  {
    id: "motorcycle", label: "دراجة نارية (هيكل مبسّط)",
    fields: [{ key: "wheelbase", label: "المسافة بين الدولابين (mm)", min: 1100, max: 1700 }, { key: "wheel", label: "قطر الدولاب (mm)", min: 450, max: 750 }],
    defaults: { wheelbase: 1350, wheel: 620 },
    build: (p, id) => {
      const R = p.wheel / 2, WB = p.wheelbase, frame = id("frame");
      const tube = (x1: number, z1: number, x2: number, z2: number, r = 16): SolidFeature => {
        const len = Math.hypot(x2 - x1, z2 - z1), angle = Math.atan2(x2 - x1, z2 - z1) * 180 / Math.PI;
        return { op: "cylinder", r, h: len, mode: "add", rotate: { x: 0, y: angle, z: 0 }, at: { x: x1, y: 0, z: z1 } };
      };
      const head = { x: WB * 0.78, z: R + 520 }, seatBack = { x: WB * 0.18, z: R + 330 }, bottom = { x: WB * 0.45, z: R - 60 };
      const frameFeatures: SolidFeature[] = [tube(head.x, head.z, bottom.x, bottom.z, 20), tube(head.x, head.z, seatBack.x, seatBack.z), tube(bottom.x, bottom.z, seatBack.x, seatBack.z), tube(seatBack.x, seatBack.z, 0, R, 14), tube(bottom.x, bottom.z, 0, R, 18)];
      frameFeatures[0] = { ...frameFeatures[0], mode: "new" } as SolidFeature;
      return [
        { id: frame, name: "الشاسيه", material: "فولاذ", color: "#b22222", features: frameFeatures },
        { id: id("fork"), name: "المساعدات الأمامية والمقود", material: "ستانلس", color: "#c3ccd5", parent: frame, features: ([
          tube(head.x, head.z + 60, WB, R, 22), { op: "box", w: 40, d: 720, h: 25, mode: "add", at: { x: head.x - 30, y: 0, z: head.z + 120 } }] as SolidFeature[]).map((f, i) => i === 0 ? { ...f, mode: "new" } as SolidFeature : f) },
        { id: id("engine"), name: "المحرك", material: "ألمنيوم", color: "#6b6b6b", parent: frame, features: [
          { op: "box", w: 360, d: 280, h: 300, mode: "new", at: { x: WB * 0.45, y: 0, z: R - 120 } }, { op: "fillet", r: 20 },
          { op: "cylinder", r: 70, h: 260, mode: "add", rotate: { x: 0, y: 25, z: 0 }, at: { x: WB * 0.52, y: 0, z: R + 120 } }] },
        { id: id("tank"), name: "خزان الوقود", material: "فولاذ", color: "#b22222", parent: frame, features: [{ op: "box", w: 460, d: 300, h: 200, mode: "new", at: { x: WB * 0.55, y: 0, z: R + 390 } }, { op: "fillet", r: 60 }] },
        { id: id("seat"), name: "المقعد", material: "مطاط", color: "#151515", parent: frame, features: [{ op: "box", w: 520, d: 260, h: 90, mode: "new", at: { x: WB * 0.24, y: 0, z: R + 340 } }, { op: "fillet", r: 35 }] },
        { ...wheel(id("rear-wheel"), "الدولاب الخلفي", R, 140, 0, 0, 6), parent: frame },
        { ...wheel(id("front-wheel"), "الدولاب الأمامي", R, 110, WB, 0, 6), parent: frame }
      ];
    }
  },
  {
    id: "car", label: "سيارة (هيكل مبسّط مع دواليب تدور)",
    fields: [{ key: "length", label: "الطول (mm)", min: 3000, max: 5200 }, { key: "width", label: "العرض (mm)", min: 1500, max: 2000 }, { key: "wheel", label: "قطر الدولاب (mm)", min: 550, max: 800 }],
    defaults: { length: 4300, width: 1780, wheel: 640 },
    build: (p, id) => {
      const L = p.length, W = p.width, R = p.wheel / 2, WB = L * 0.6, track = W - 260;
      const chassis = id("chassis");
      const wheels = [[-WB / 2, -track / 2], [-WB / 2, track / 2], [WB / 2, -track / 2], [WB / 2, track / 2]] as const;
      return [
        { id: chassis, name: "الشاسيه", material: "فولاذ", color: "#333333", features: [{ op: "box", w: L * 0.86, d: W - 200, h: 180, mode: "new", at: { x: 0, y: 0, z: R - 60 } }] },
        { id: id("body"), name: "الجسم", material: "فولاذ", color: "#1f5aa6", parent: chassis, features: [
          { op: "box", w: L, d: W, h: 560, mode: "new", at: { x: 0, y: 0, z: R + 20 } }, { op: "fillet", r: 120 },
          ...wheels.map(([x, y]): SolidFeature => ({ op: "cylinder", r: R + 40, h: 300, mode: "cut", rotate: { x: 90, y: 0, z: 0 }, at: { x, y: y > 0 ? W / 2 + 10 : -W / 2 + 290, z: R } }))] },
        { id: id("cabin"), name: "الكابينة والزجاج", material: "زجاج", color: "#8fb8d8", parent: chassis, features: [
          { op: "box", w: L * 0.48, d: W - 140, h: 460, mode: "new", at: { x: -L * 0.04, y: 0, z: R + 560 } }, { op: "fillet", r: 140 }] },
        ...wheels.map(([x, y], i) => ({ ...wheel(id("wheel-" + i), ["دولاب خلفي يسار", "دولاب خلفي يمين", "دولاب أمامي يسار", "دولاب أمامي يمين"][i], R, 210, x, y > 0 ? y + 105 : y - 105, 5), parent: chassis }))
      ];
    }
  }
];

/** Machines and assemblies first, then the parts catalogue (car parts, cables, electrical). */
export const ALL_TEMPLATES: DeviceTemplate[] = [...DEVICE_TEMPLATES.map(t => ({ ...t, category: "أجهزة ومحركات" })), ...MACHINE_TEMPLATES, ...PART_CATALOG];


/** Builds a template with unique ids (prefix + part key). */
export function buildDeviceTemplate(templateId: string, params: Params, prefix: string): Solid[] {
  const template = ALL_TEMPLATES.find(item => item.id === templateId);
  if (!template) throw new Error("Unknown template");
  const values: Params = { ...template.defaults };
  for (const field of template.fields) {
    const v = params[field.key];
    if (Number.isFinite(v)) values[field.key] = Math.min(field.max, Math.max(field.min, v));
  }
  if (template.resolve) Object.assign(values, template.resolve(values));
  const clean = prefix.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 20) || "t";
  const made = template.build(values, name => (clean + "-" + name).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40));
  if (made.length) made[0] = { ...made[0], template: { id: templateId, prefix: clean, params: values } };
  return made;
}


// ------------------------------------------------------------------------------- gaming / office chair
// Standard parts: 28" (711 mm) five-star base with 11 × 22 mm caster sockets, Ø60 casters, Class 4 gas lift
// (Ø50 outer tube, Ø28 piston, compressed length 148 mm + stroke, e.g. 268/388 for a 120 mm stroke).
const CASTER_H = 72, BASE_R = 355.5, LIFT_TUBE_R = 25, LIFT_ROD_R = 14, MECH_H = 60, SEAT_H = 110;

export function gamingChairGeometry(p: Params) {
  const liftLen = 148 + p.stroke, hubBottom = CASTER_H, tubeBottom = hubBottom + 10, rodTop = tubeBottom + liftLen;
  const seatBottom = rodTop + MECH_H, seatLow = Math.round(seatBottom + SEAT_H - 25), seatHigh = seatLow + p.stroke;
  const totalLow = Math.round(seatBottom + SEAT_H * 0.4 + p.backHeight + 40);
  return { liftLen, hubBottom, tubeBottom, rodTop, seatBottom, seatLow, seatHigh, totalLow, totalHigh: totalLow + p.stroke };
}

function gamingChair(p: Params, id: (name: string) => string): Solid[] {
  const g = gamingChairGeometry(p), W = p.seatWidth, D = p.seatDepth, H = p.backHeight;
  const base = id("base"), tube = id("lift"), rod = id("rod"), mech = id("mech"), back = id("back");
  const angles = [0, 72, 144, 216, 288].map(a => (a + 90) % 360);
  const legEnd = (a: number, r: number) => ({ x: Math.round(r * Math.cos(a * Math.PI / 180) * 10) / 10, y: Math.round(r * Math.sin(a * Math.PI / 180) * 10) / 10 });
  const pivot = { x: 0, y: D / 2 - 40, z: g.seatBottom + 50 };
  const solids: Solid[] = [
    { id: base, name: "قاعدة خماسية ألمنيوم Ø711 (28\")", material: "ألمنيوم", color: "#2b2d31", features: [
      { op: "cylinder", r: 37, h: 95, mode: "new", at: { x: 0, y: 0, z: g.hubBottom - 15 } },
      ...angles.map(a => { const c = legEnd(a, 180); return { op: "box", w: 310, d: 52, h: 38, r: 14, mode: "add", rotate: { x: 0, y: 0, z: a }, at: { x: c.x, y: c.y, z: g.hubBottom } } as SolidFeature; }),
      ...angles.map(a => { const c = legEnd(a, BASE_R - 25); return { op: "cylinder", r: 17, h: 38, mode: "add", at: { x: c.x, y: c.y, z: g.hubBottom } } as SolidFeature; }),
      // gas lift bore (Ø50 taper) and the 11 × 22 caster sockets
      { op: "cylinder", r: LIFT_TUBE_R + 0.2, h: 100, mode: "cut", at: { x: 0, y: 0, z: g.tubeBottom } },
      ...angles.map(a => { const c = legEnd(a, BASE_R - 25); return { op: "cylinder", r: 5.5, h: 22, mode: "cut", at: { x: c.x, y: c.y, z: g.hubBottom - 0.01 } } as SolidFeature; })
    ] },
    { id: id("casters"), name: "عجلة Ø60 بساق 11×22 mm (جاهز)", material: "نايلون", color: "#1a1a1a", parent: base, quantity: 5, features: angles.flatMap(a => {
      const c = legEnd(a, BASE_R - 25), w = legEnd(a, BASE_R - 5);
      return [
        { op: "cylinder", r: 5.4, h: 22, mode: a === angles[0] ? "new" : "add", at: { x: c.x, y: c.y, z: g.hubBottom } } as SolidFeature,
        { op: "box", w: 44, d: 50, h: 22, r: 8, mode: "add", rotate: { x: 0, y: 0, z: a }, at: { x: c.x, y: c.y, z: g.hubBottom - 22 } } as SolidFeature,
        { op: "cylinder", r: 30, h: 40, mode: "add", rotate: { x: 0, y: 90, z: a }, at: { x: w.x, y: w.y, z: 30 } } as SolidFeature
      ];
    }) },
    { id: tube, name: `مكبس غاز Class 4 (أنبوب Ø50، شوط ${p.stroke}، طول ${g.liftLen}/${g.liftLen + p.stroke}) (جاهز)`, material: "فولاذ", color: "#3a3d42", parent: base, features: [
      { op: "cylinder", r: LIFT_TUBE_R, h: g.liftLen - 45, mode: "new", at: { x: 0, y: 0, z: g.tubeBottom } },
      { op: "tube", ro: 33, ri: LIFT_TUBE_R, h: 120, mode: "add", at: { x: 0, y: 0, z: g.tubeBottom + 95 } }
    ] },
    { id: rod, name: "ذراع مكبس الغاز Ø28 (جزء من المكبس)", material: "كروم", color: "#c9ced4", parent: tube, joint: { type: "slider", axis: "z", min: 0, max: p.stroke, speed: 5 }, features: [
      { op: "cylinder", r: LIFT_ROD_R, h: 75, mode: "new", at: { x: 0, y: 0, z: g.rodTop - 75 } }
    ] },
    { id: mech, name: "آلية إمالة (Tilt) مع ذراع رفع وقفل (جاهز)", material: "فولاذ", color: "#202124", parent: rod, joint: { type: "revolute", axis: "z", min: -40, max: 40, speed: 2, phase: 90 }, features: [
      { op: "box", w: 240, d: 260, h: MECH_H - 10, r: 6, mode: "new", at: { x: 0, y: 0, z: g.rodTop } },
      { op: "box", w: 250, d: 270, h: 10, mode: "add", at: { x: 0, y: 0, z: g.rodTop + MECH_H - 10 } },
      { op: "cylinder", r: LIFT_ROD_R + 0.2, h: 30, mode: "cut", at: { x: 0, y: 0, z: g.rodTop - 0.01 } },
      { op: "box", w: 160, d: 16, h: 16, mode: "add", at: { x: 200, y: -60, z: g.rodTop + 15 } },
      { op: "sphere", r: 14, mode: "add", at: { x: 282, y: -60, z: g.rodTop + 23 } }
    ] },
    { id: id("seat"), name: `المقعد (خشب معاكس 15 mm مع إسفنج وجلد وجوانب) ${W}×${D}`, material: "جلد صناعي", color: "#1d1f24", parent: mech, features: [
      { op: "box", w: W - 20, d: D, h: SEAT_H * 0.6, r: 28, mode: "new", at: { x: 0, y: 0, z: g.seatBottom } },
      { op: "box", w: 90, d: D - 40, h: SEAT_H, r: 38, mode: "add", rotate: { x: 0, y: 8, z: 0 }, at: { x: -W / 2 + 42, y: -10, z: g.seatBottom } },
      { op: "box", w: 90, d: D - 40, h: SEAT_H, r: 38, mode: "add", rotate: { x: 0, y: -8, z: 0 }, at: { x: W / 2 - 42, y: -10, z: g.seatBottom } },
      { op: "box", w: W - 60, d: 80, h: SEAT_H * 0.85, r: 36, mode: "add", at: { x: 0, y: -D / 2 + 40, z: g.seatBottom } }
    ] },
    { id: back, name: `الظهر (هيكل فولاذ مع إسفنج وأجنحة جانبية) ارتفاع ${H}`, material: "جلد صناعي", color: "#1d1f24", parent: mech,
      joint: { type: "revolute", axis: "x", origin: pivot, min: -(p.recline - 90), max: 0, speed: 2, phase: 180 }, features: [
      { op: "box", w: W - 30, d: 95, h: H, r: 40, mode: "new", at: { x: 0, y: D / 2 - 20, z: g.seatBottom + SEAT_H * 0.4 } },
      { op: "box", w: 70, d: 130, h: H * 0.55, r: 32, mode: "add", rotate: { x: 0, y: 0, z: -12 }, at: { x: -(W - 30) / 2 + 20, y: D / 2 - 40, z: g.seatBottom + SEAT_H * 0.4 + H * 0.35 } },
      { op: "box", w: 70, d: 130, h: H * 0.55, r: 32, mode: "add", rotate: { x: 0, y: 0, z: 12 }, at: { x: (W - 30) / 2 - 20, y: D / 2 - 40, z: g.seatBottom + SEAT_H * 0.4 + H * 0.35 } },
      // slots for the harness / headrest strap
      { op: "box", w: 50, d: 160, h: 70, r: 12, mode: "cut", at: { x: -W * 0.2, y: D / 2 - 20, z: g.seatBottom + SEAT_H * 0.4 + H - 150 } },
      { op: "box", w: 50, d: 160, h: 70, r: 12, mode: "cut", at: { x: W * 0.2, y: D / 2 - 20, z: g.seatBottom + SEAT_H * 0.4 + H - 150 } }
    ] },
    { id: id("pillows"), name: "مخدة راس ومخدة ظهر (جاهز)", material: "قماش", color: "#b3262d", parent: back, features: [
      { op: "box", w: W * 0.45, d: 80, h: 140, r: 38, mode: "new", at: { x: 0, y: D / 2 - 85, z: g.seatBottom + SEAT_H * 0.4 + H - 230 } },
      { op: "box", w: W * 0.55, d: 90, h: 170, r: 42, mode: "add", at: { x: 0, y: D / 2 - 85, z: g.seatBottom + SEAT_H * 0.4 + 120 } }
    ] },
    { id: id("backplates"), name: "وصلات الظهر الجانبية (فولاذ 8 mm)", material: "فولاذ", color: "#2a2c30", parent: mech, features: [
      { op: "box", w: 8, d: 260, h: 60, mode: "new", at: { x: -W / 2 - 6, y: D / 2 - 120, z: g.seatBottom + 20 } },
      { op: "box", w: 8, d: 260, h: 60, mode: "add", at: { x: W / 2 + 6, y: D / 2 - 120, z: g.seatBottom + 20 } }
    ] }
  ];
  if (p.arms) solids.push({ id: id("arms"), name: "مسند يد 4D قابل للتعديل (جاهز)", material: "بلاستيك PU", color: "#2a2c30", parent: mech, quantity: 2,
    joint: { type: "slider", axis: "z", min: 0, max: 80, speed: 3 }, features: [-1, 1].flatMap(side => [
      { op: "box", w: 40, d: 60, h: 230, r: 10, mode: side < 0 ? "new" : "add", at: { x: side * (W / 2 + 30), y: 20, z: g.seatBottom + 10 } } as SolidFeature,
      { op: "box", w: 90, d: 260, h: 34, r: 15, mode: "add", at: { x: side * (W / 2 + 30), y: 0, z: g.seatBottom + 240 } } as SolidFeature,
      { op: "box", w: 60, d: 120, h: 16, mode: "add", at: { x: side * (W / 2 + 30), y: 40, z: g.seatBottom + 30 } } as SolidFeature
    ]) });
  return solids;
}

/** Engineering checks of a generated design (forces, capacity), when its template has them. */
export function templateChecks(solid: Solid | undefined): { lines: string[]; warnings: string[] } | null {
  const template = solid?.template && ALL_TEMPLATES.find(item => item.id === solid.template!.id);
  return template && template.checks ? template.checks({ ...template.defaults, ...solid!.template!.params }) : null;
}

/** The solids that belong to a generated design (same id prefix as its first part). */
export const templateMembers = (solids: Solid[], prefix: string) => solids.filter(s => s.id.startsWith(prefix + "-"));

/** Rebuilds a generated design with new numbers, in place of its old parts. */
export function rebuildTemplate(solids: Solid[], rootId: string, params: Params): Solid[] {
  const root = solids.find(s => s.id === rootId);
  if (!root?.template) return solids;
  const { id, prefix } = root.template;
  const made = buildDeviceTemplate(id, { ...root.template.params, ...params }, prefix);
  const first = solids.findIndex(s => s.id.startsWith(prefix + "-"));
  const rest = solids.filter(s => !s.id.startsWith(prefix + "-"));
  return [...rest.slice(0, Math.max(0, first)), ...made, ...rest.slice(Math.max(0, first))].slice(0, 120);
}

