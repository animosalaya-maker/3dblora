// Parametric catalogue of common parts: car parts by standard sizes, cables and wires, electrical and
// electronic parts. Each entry turns a few numbers into one or more solids with real proportions.
// They are generic parts by size, not copies of any maker's part.
import type { Solid, SolidFeature } from "./solid-model";

type Params = Record<string, number>;
type Field = { key: string; label: string; min: number; max: number; step?: number; options?: { value: number; label: string }[] };
export type CatalogEntry = { id: string; category: string; label: string; fields: Field[]; defaults: Params; build: (p: Params, id: (name: string) => string) => Solid[] };

const r2 = (n: number) => Math.round(n * 100) / 100;
const ring = (count: number, fn: (i: number, a: number) => SolidFeature): SolidFeature[] => Array.from({ length: count }, (_, i) => fn(i, 360 * i / count));
const polar = (r: number, deg: number) => ({ x: r2(r * Math.cos(deg * Math.PI / 180)), y: r2(r * Math.sin(deg * Math.PI / 180)) });
const opts = (list: [number, string][]) => list.map(([value, label]) => ({ value, label }));
const AWG_OR_MM2 = opts([[0.5, "0.5 mm²"], [0.75, "0.75 mm²"], [1, "1 mm²"], [1.5, "1.5 mm²"], [2.5, "2.5 mm²"], [4, "4 mm²"], [6, "6 mm²"], [10, "10 mm²"], [16, "16 mm²"], [25, "25 mm²"], [35, "35 mm²"], [50, "50 mm²"]]);
/** IEC colours by conductor count (brown, black, grey, blue, yellow-green). */
const CORE_COLOURS = ["#8b5a2b", "#1b1b1b", "#808080", "#1f5aa6", "#9acd32", "#dd2222", "#f0f0f0", "#e8a400"];
const CAR = "قطع سيارات", CABLE = "كابلات وأسلاك", ELEC = "كهرباء وإلكترونيات";

export const PART_CATALOG: CatalogEntry[] = [
  // ---------------- car parts ----------------
  {
    id: "brake-disc", category: CAR, label: "دسك بريك (قرص فرامل)",
    fields: [{ key: "d", label: "القطر (mm)", min: 200, max: 420 }, { key: "t", label: "السماكة (mm)", min: 8, max: 36 }, { key: "vented", label: "النوع", min: 0, max: 1, options: opts([[1, "مهوّى (فيه فتحات تهوية)"], [0, "صلب"]]) },
      { key: "bolts", label: "عدد البراغي", min: 4, max: 6, step: 1, options: opts([[4, "4"], [5, "5"], [6, "6"]]) }, { key: "pcd", label: "دائرة البراغي PCD (mm)", min: 98, max: 160 }, { key: "hub", label: "ثقب المنتصف (mm)", min: 54, max: 110 }],
    defaults: { d: 280, t: 22, vented: 1, bolts: 5, pcd: 112, hub: 57 },
    build: (p, id) => {
      const hatH = 45, R = p.d / 2, ri = Math.max(p.hub / 2 + 30, p.pcd / 2 + 25);
      const f: SolidFeature[] = [
        { op: "tube", ro: r2(R), ri: r2(ri), h: r2(p.t), mode: "new" },
        { op: "tube", ro: r2(ri + 4), ri: r2(ri - 2), h: hatH, mode: "add" },
        { op: "cylinder", r: r2(ri + 4), h: 7, mode: "add", at: { x: 0, y: 0, z: hatH - 7 } },
        { op: "cylinder", r: r2(p.hub / 2), h: hatH + 2, mode: "cut", at: { x: 0, y: 0, z: -1 } },
        ...ring(p.bolts, (_, a): SolidFeature => ({ op: "cylinder", r: 7, h: 20, mode: "cut", at: { ...polar(p.pcd / 2, a), z: hatH - 10 } }))
      ];
      if (p.vented) f.push(...ring(36, (_, a): SolidFeature => ({ op: "box", w: r2(R - ri - 6), d: 4, h: r2(p.t * 0.45), mode: "cut", rotate: { x: 0, y: 0, z: a }, at: { ...polar((R + ri) / 2, a), z: r2(p.t * 0.275) } })));
      f.push(...ring(24, (_, a): SolidFeature => ({ op: "cylinder", r: 2.5, h: r2(p.t + 2), mode: "cut", at: { ...polar(ri + (R - ri) * (0.35 + 0.3 * ((a / 15) % 2)), a + 7), z: -1 } })));
      return [{ id: id("disc"), name: `دسك بريك Ø${p.d}×${p.t}`, material: "حديد صب", color: "#8d9096", features: f }];
    }
  },
  {
    id: "wheel", category: CAR, label: "جنط مع دولاب (إطار)",
    fields: [{ key: "rim", label: "قياس الجنط (إنش)", min: 13, max: 22, step: 1 }, { key: "width", label: "عرض الإطار (mm)", min: 145, max: 315 }, { key: "profile", label: "نسبة الجانب (%)", min: 30, max: 80 },
      { key: "bolts", label: "عدد البراغي", min: 4, max: 6, options: opts([[4, "4"], [5, "5"], [6, "6"]]) }, { key: "pcd", label: "PCD (mm)", min: 98, max: 160 }, { key: "spokes", label: "عدد الأذرع", min: 4, max: 12, step: 1 }],
    defaults: { rim: 16, width: 205, profile: 55, bolts: 5, pcd: 114.3, spokes: 5 },
    build: (p, id) => {
      const rimR = p.rim * 25.4 / 2, W = p.width, side = W * p.profile / 100, tyreR = rimR + side, rimW = W * 0.85;
      const tyre: SolidFeature[] = [
        { op: "revolve", points: [{ x: r2(rimR), y: 0 }, { x: r2(rimR + side * 0.25), y: r2(-W * 0.02) }, { x: r2(tyreR - side * 0.12), y: r2(-W * 0.02) }, { x: r2(tyreR), y: r2(W * 0.08) }, { x: r2(tyreR), y: r2(W * 0.92) }, { x: r2(tyreR - side * 0.12), y: r2(W * 1.02) }, { x: r2(rimR + side * 0.25), y: r2(W * 1.02) }, { x: r2(rimR), y: r2(W) }], mode: "new" },
        ...ring(Math.min(60, Math.round(tyreR / 6)), (_, a): SolidFeature => ({ op: "box", w: 6, d: r2(W * 0.6), h: 8, mode: "cut", rotate: { x: 90, y: 0, z: a }, at: { ...polar(tyreR - 3, a), z: r2(W / 2) } }))
      ];
      const hub = 30, rim: SolidFeature[] = [
        { op: "tube", ro: r2(rimR + 4), ri: r2(rimR - 6), h: r2(rimW), mode: "new", at: { x: 0, y: 0, z: r2((W - rimW) / 2) } },
        { op: "cylinder", r: r2(rimR * 0.3), h: hub, mode: "add", at: { x: 0, y: 0, z: r2(W * 0.55 - hub / 2) } },
        ...ring(p.spokes, (_, a): SolidFeature => ({ op: "box", w: r2(rimR * 0.75), d: r2(Math.max(18, 120 / p.spokes)), h: 18, mode: "add", rotate: { x: 0, y: 0, z: a }, at: { ...polar(rimR * 0.62, a), z: r2(W * 0.55) } })),
        { op: "cylinder", r: 30, h: hub + 2, mode: "cut", at: { x: 0, y: 0, z: r2(W * 0.55 - hub / 2 - 1) } },
        ...ring(p.bolts, (_, a): SolidFeature => ({ op: "cylinder", r: 7, h: hub + 2, mode: "cut", at: { ...polar(p.pcd / 2, a + 18), z: r2(W * 0.55 - hub / 2 - 1) } }))
      ];
      const wheel = id("rim");
      return [
        { id: wheel, name: `جنط ${p.rim}" ${p.bolts}×${p.pcd}`, material: "ألمنيوم", color: "#c4c9cf", joint: { type: "revolute", axis: "z", speed: 30 }, features: rim },
        { id: id("tyre"), name: `إطار ${p.width}/${p.profile} R${p.rim}`, material: "مطاط", color: "#1c1c1c", parent: wheel, features: tyre }
      ];
    }
  },
  {
    id: "spark-plug", category: CAR, label: "بوجي (شمعة إشعال)",
    fields: [{ key: "thread", label: "قلاووظ", min: 10, max: 14, options: opts([[14, "M14×1.25"], [12, "M12×1.25"], [10, "M10×1"]]) }, { key: "reach", label: "طول القلاووظ (mm)", min: 9.5, max: 26.5 }],
    defaults: { thread: 14, reach: 19 },
    build: (p, id) => {
      const d = p.thread, hex = d === 14 ? 16 : d === 12 ? 14 : 16;
      return [
        { id: id("body"), name: `بوجي M${d}`, material: "فولاذ", color: "#b8bec6", features: [
          { op: "cylinder", r: r2(d / 2), h: r2(p.reach), mode: "new" },
          ...Array.from({ length: Math.floor(p.reach / 1.25) }, (_, i): SolidFeature => ({ op: "tube", ro: r2(d / 2 + 0.01), ri: r2(d / 2 - 0.6), h: 0.5, mode: "cut", at: { x: 0, y: 0, z: r2(i * 1.25 + 0.4) } })),
          { op: "cylinder", r: r2(d / 2 + 2.5), h: 3, mode: "add", at: { x: 0, y: 0, z: r2(p.reach) } },
          { op: "extrude", profile: { kind: "polygon", sides: 6, r: r2(hex / 2 / Math.cos(Math.PI / 6)) }, h: 12, mode: "add", at: { x: 0, y: 0, z: r2(p.reach + 3) } },
          { op: "box", w: 1.5, d: 1.5, h: 3, mode: "add", at: { x: 0, y: 0, z: -3 } }, { op: "box", w: 4, d: 1.5, h: 1.2, mode: "add", at: { x: 1.2, y: 0, z: -3.6 } }] },
        { id: id("insulator"), name: "عازل سيراميك", material: "زجاج", color: "#f2f2ee", features: [
          { op: "revolve", points: [{ x: 0, y: r2(p.reach + 15) }, { x: 5.5, y: r2(p.reach + 15) }, { x: 5.5, y: r2(p.reach + 20) }, { x: 4.6, y: r2(p.reach + 21) }, { x: 5.2, y: r2(p.reach + 23) }, { x: 4.6, y: r2(p.reach + 25) }, { x: 5.2, y: r2(p.reach + 27) }, { x: 4.6, y: r2(p.reach + 29) }, { x: 5.2, y: r2(p.reach + 31) }, { x: 4.2, y: r2(p.reach + 40) }, { x: 0, y: r2(p.reach + 40) }], mode: "new" },
          { op: "cylinder", r: 2.4, h: 8, mode: "add", at: { x: 0, y: 0, z: r2(p.reach + 40) } }] }
      ];
    }
  },
  {
    id: "oil-filter", category: CAR, label: "فلتر زيت (خرطوشة ملولبة)",
    fields: [{ key: "d", label: "القطر (mm)", min: 65, max: 120 }, { key: "h", label: "الارتفاع (mm)", min: 50, max: 180 }, { key: "thread", label: "قلاووظ التركيب", min: 16, max: 26, options: opts([[20, "M20×1.5"], [22, "M22×1.5"], [18, "3/4-16 UNF"], [26, "M26×1.5"]]) }],
    defaults: { d: 76, h: 100, thread: 20 },
    build: (p, id) => [{ id: id("filter"), name: `فلتر زيت Ø${p.d}×${p.h}`, material: "فولاذ", color: "#1f5aa6", features: [
      { op: "cylinder", r: r2(p.d / 2), h: r2(p.h), mode: "new" }, { op: "chamfer", d: 4 },
      ...ring(16, (_, a): SolidFeature => ({ op: "box", w: 2, d: 8, h: 18, mode: "cut", rotate: { x: 0, y: 0, z: a }, at: { ...polar(p.d / 2 - 0.5, a), z: r2(p.h - 22) } })),
      { op: "tube", ro: r2(p.d / 2 - 4), ri: r2(p.d / 2 - 11), h: 2, mode: "cut", at: { x: 0, y: 0, z: -0.5 } },
      { op: "cylinder", r: r2(p.thread / 2), h: 12, mode: "cut", at: { x: 0, y: 0, z: -1 } },
      ...ring(8, (_, a): SolidFeature => ({ op: "cylinder", r: 2.5, h: 4, mode: "cut", at: { ...polar(p.thread / 2 + 9, a), z: -1 } }))] }]
  },
  {
    id: "pulley", category: CAR, label: "بكرة سير (طنبورة) متعددة المجاري",
    fields: [{ key: "d", label: "القطر الخارجي (mm)", min: 40, max: 400 }, { key: "grooves", label: "عدد المجاري", min: 1, max: 8, step: 1 }, { key: "type", label: "نوع السير", min: 0, max: 1, options: opts([[1, "سير محزز PK (ريبد)"], [0, "سير V (A)"]]) }, { key: "bore", label: "ثقب العمود (mm)", min: 8, max: 80 }],
    defaults: { d: 140, grooves: 6, type: 1, bore: 25 },
    build: (p, id) => {
      const pitch = p.type ? 3.56 : 15, depth = p.type ? 2.5 : 11, W = p.grooves * pitch + (p.type ? 4 : 10), R = p.d / 2;
      const f: SolidFeature[] = [{ op: "cylinder", r: r2(R), h: r2(W), mode: "new" }];
      for (let g = 0; g < p.grooves; g++) {
        const z = (p.type ? 2 : 5) + g * pitch;
        f.push({ op: "revolve", points: [{ x: r2(R - depth), y: r2(z + pitch * 0.15) }, { x: r2(R + 1), y: r2(z - (p.type ? 0.1 : 1)) }, { x: r2(R + 1), y: r2(z + pitch + (p.type ? 0.1 : 1)) }, { x: r2(R - depth), y: r2(z + pitch * 0.85) }], mode: "cut" });
      }
      f.push({ op: "cylinder", r: r2(p.bore / 2), h: r2(W + 2), mode: "cut", at: { x: 0, y: 0, z: -1 } });
      if (R > 50) f.push(...ring(4, (_, a): SolidFeature => ({ op: "cylinder", r: r2((R - depth - p.bore / 2) * 0.28), h: r2(W + 2), mode: "cut", at: { ...polar((R - depth + p.bore / 2) / 2, a + 45), z: -1 } })));
      return [{ id: id("pulley"), name: `بكرة Ø${p.d} ${p.type ? p.grooves + "PK" : p.grooves + "×A"}`, material: "فولاذ", color: "#6f757c", joint: { type: "revolute", axis: "z", speed: 60 }, features: f }];
    }
  },
  {
    id: "engine-valve", category: CAR, label: "صبابة محرك",
    fields: [{ key: "head", label: "قطر الراس (mm)", min: 18, max: 60 }, { key: "stem", label: "قطر الساق (mm)", min: 4, max: 11 }, { key: "len", label: "الطول (mm)", min: 70, max: 180 }],
    defaults: { head: 31, stem: 5.5, len: 102 },
    build: (p, id) => [{ id: id("valve"), name: `صبابة Ø${p.head}×${p.len}`, material: "ستانلس", color: "#d8dde3", features: [
      { op: "revolve", points: [{ x: 0, y: 0 }, { x: r2(p.head / 2), y: 0 }, { x: r2(p.head / 2), y: 1.2 }, { x: r2(p.head / 2 - 1.5), y: 2.8 }, { x: r2(p.stem / 2 + 1), y: r2(p.head * 0.35) }, { x: r2(p.stem / 2), y: r2(p.head * 0.6) }, { x: r2(p.stem / 2), y: r2(p.len - 6) }, { x: r2(p.stem / 2 - 0.6), y: r2(p.len - 5) }, { x: r2(p.stem / 2 - 0.6), y: r2(p.len - 3.5) }, { x: r2(p.stem / 2), y: r2(p.len - 2.5) }, { x: r2(p.stem / 2), y: r2(p.len) }, { x: 0, y: r2(p.len) }], mode: "new" }] }]
  },
  {
    id: "piston", category: CAR, label: "بيستون مع شنابر ومسمار",
    fields: [{ key: "bore", label: "القطر (mm)", min: 40, max: 160 }, { key: "pin", label: "قطر المسمار (mm)", min: 12, max: 50 }, { key: "dish", label: "شكل الراس", min: 0, max: 1, options: opts([[0, "مسطح (بنزين)"], [1, "فيه حوض (ديزل)"]]) }],
    defaults: { bore: 80, pin: 20, dish: 0 },
    build: (p, id) => {
      const B = p.bore, R = B / 2 - 0.05, top = B * 0.55, g = Math.max(1.2, B * 0.018);
      const prof = [[0, -B * 0.4], [R - 0.4, -B * 0.4], [R, top - B * 0.24], [R, top - B * 0.2], [R - g, top - B * 0.2], [R - g, top - B * 0.17], [R, top - B * 0.17], [R, top - B * 0.13], [R - g, top - B * 0.13], [R - g, top - B * 0.1], [R, top - B * 0.1], [R, top - B * 0.06], [R - g, top - B * 0.06], [R - g, top - B * 0.03], [R, top - B * 0.03], [R, top], [B * 0.3, top], [B * 0.22, top - (p.dish ? B * 0.12 : B * 0.01)], [0, top - (p.dish ? B * 0.12 : B * 0.01)]].map(([x, y]) => ({ x: r2(x), y: r2(y) }));
      const piston = id("piston");
      return [
        { id: piston, name: `بيستون Ø${B}`, material: "ألمنيوم", color: "#c9ccd1", features: [{ op: "revolve", points: prof, mode: "new" }, { op: "cylinder", r: r2(B * 0.36), h: r2(B * 0.62), mode: "cut", at: { x: 0, y: 0, z: r2(-B * 0.43) } }, { op: "cylinder", r: r2(p.pin / 2), h: r2(B), mode: "cut", rotate: { x: 0, y: 90, z: 0 }, at: { x: r2(-B / 2), y: 0, z: 0 } }] },
        { id: id("pin"), name: `مسمار بيستون Ø${p.pin}`, material: "فولاذ", color: "#b8bec6", parent: piston, features: [{ op: "tube", ro: r2(p.pin / 2 - 0.02), ri: r2(p.pin * 0.3), h: r2(B * 0.86), mode: "new", rotate: { x: 0, y: 90, z: 0 }, at: { x: r2(-B * 0.43), y: 0, z: 0 } }] },
        { id: id("rings"), name: "طقم شنابر (3)", material: "فولاذ", color: "#555b62", parent: piston, features: [0.185, 0.115, 0.045].map((k, i): SolidFeature => ({ op: "tube", ro: r2(B / 2 - 0.02), ri: r2(B / 2 - g + 0.1), h: r2(B * 0.025), mode: i ? "add" : "new", at: { x: 0, y: 0, z: r2(top - B * k - B * 0.0125) } })) }
      ];
    }
  },
  {
    id: "shock", category: CAR, label: "مساعد (ممتص صدمات) مع نابض",
    fields: [{ key: "len", label: "الطول بين المفصلين (mm)", min: 250, max: 700 }, { key: "d", label: "قطر الجسم (mm)", min: 30, max: 70 }, { key: "spring", label: "مع نابض", min: 0, max: 1, options: opts([[1, "نعم (كويل أوفر)"], [0, "لا"]]) }],
    defaults: { len: 380, d: 46, spring: 1 },
    build: (p, id) => {
      const L = p.len, body = L * 0.55, rod = L - body - 30, D = p.d, outer = id("body");
      const parts: Solid[] = [
        { id: outer, name: "جسم المساعد", material: "فولاذ", color: "#2b2d31", features: [
          { op: "cylinder", r: r2(D / 2), h: r2(body), mode: "new", at: { x: 0, y: 0, z: 15 } },
          { op: "tube", ro: 14, ri: 6, h: 20, mode: "add", rotate: { x: 90, y: 0, z: 0 }, at: { x: 0, y: 10, z: 0 } },
          { op: "tube", ro: r2(D / 2 + 12), ri: r2(D / 2), h: 5, mode: "add", at: { x: 0, y: 0, z: 40 } }] },
        { id: id("rod"), name: "عمود المساعد", material: "ستانلس", color: "#dfe3e8", parent: outer, joint: { type: "slider", axis: "z", min: r2(-rod * 0.4), max: 0, speed: 30 }, features: [
          { op: "cylinder", r: r2(D * 0.2), h: r2(rod + 20), mode: "new", at: { x: 0, y: 0, z: r2(body) } },
          { op: "tube", ro: 14, ri: 6, h: 20, mode: "add", rotate: { x: 90, y: 0, z: 0 }, at: { x: 0, y: 10, z: r2(L) } },
          { op: "tube", ro: r2(D / 2 + 12), ri: r2(D * 0.2), h: 5, mode: "add", at: { x: 0, y: 0, z: r2(L - 40) } }] }
      ];
      if (p.spring) parts.push({ id: id("spring"), name: "نابض المساعد", material: "فولاذ", color: "#c62828", parent: outer, features: [{ op: "spring", d: r2(D * 0.22), D: r2(D + 12), pitch: r2((L - 85) / 7.5), turns: 7, mode: "new", at: { x: 0, y: 0, z: 45 } }] });
      return parts;
    }
  },
  {
    id: "car-battery", category: CAR, label: "بطارية سيارة 12V",
    fields: [{ key: "size", label: "الحجم", min: 1, max: 5, options: opts([[1, "L1 · 45-55Ah (207×175×190)"], [2, "L2 · 60Ah (242×175×190)"], [3, "L3 · 70Ah (278×175×190)"], [4, "L4 · 80Ah (315×175×190)"], [5, "L5 · 100Ah (353×175×190)"]]) }],
    defaults: { size: 2 },
    build: (p, id) => {
      const L = [207, 242, 278, 315, 353][p.size - 1] ?? 242, W = 175, H = 190;
      return [{ id: id("battery"), name: `بطارية 12V L${p.size}`, material: "بلاستيك ABS", color: "#202225", features: [
        { op: "box", w: L, d: W, h: H - 5, mode: "new" }, { op: "box", w: L - 6, d: W - 6, h: 8, mode: "add", at: { x: 0, y: 0, z: H - 8 } },
        ...[-1, 1].map((s): SolidFeature => ({ op: "cone", r1: 9.5, r2: 8, h: 18, mode: "add", at: { x: r2(s * (L / 2 - 30)), y: r2(W / 2 - 30), z: H - 2 } })),
        { op: "box", w: r2(L * 0.5), d: 30, h: 4, mode: "add", at: { x: 0, y: r2(-W / 2 + 30), z: H } }] }];
    }
  },
  {
    id: "blade-fuse", category: CAR, label: "فيوز سيارة (شفرة)",
    fields: [{ key: "size", label: "النوع", min: 1, max: 3, options: opts([[1, "ميني (Mini)"], [2, "عادي (ATO)"], [3, "ماكسي (Maxi)"]]) }, { key: "amp", label: "الأمبير", min: 2, max: 80, options: opts([[5, "5A بيج"], [7.5, "7.5A بني"], [10, "10A أحمر"], [15, "15A أزرق"], [20, "20A أصفر"], [25, "25A شفاف"], [30, "30A أخضر"], [40, "40A برتقالي"]]) }],
    defaults: { size: 2, amp: 10 },
    build: (p, id) => {
      const [w, d, h, leg] = p.size === 1 ? [10.9, 3.6, 8.7, 7.5] : p.size === 2 ? [19.1, 5.1, 12.4, 8.4] : [29.2, 8.5, 22, 11];
      const col: Record<number, string> = { 5: "#d2b48c", 7.5: "#8b4513", 10: "#d32f2f", 15: "#1f5aa6", 20: "#f2c200", 25: "#e8e8e8", 30: "#2e7d32", 40: "#f57c00" };
      return [{ id: id("fuse"), name: `فيوز ${p.amp}A`, material: "بلاستيك ABS", color: col[p.amp] ?? "#d32f2f", features: [
        { op: "box", w: r2(w), d: r2(d), h: r2(h), mode: "new", at: { x: 0, y: 0, z: r2(leg) } },
        ...[-1, 1].map((s): SolidFeature => ({ op: "box", w: r2(w * 0.22), d: r2(d * 0.15), h: r2(leg + 2), mode: "add", at: { x: r2(s * w * 0.3), y: 0, z: 0 } }))] }];
    }
  },
  {
    id: "auto-relay", category: CAR, label: "ريليه سيارة 12V (4 أو 5 أرجل)",
    fields: [{ key: "pins", label: "عدد الأرجل", min: 4, max: 5, options: opts([[4, "4 أرجل (30/85/86/87)"], [5, "5 أرجل (مع 87a)"]]) }],
    defaults: { pins: 4 },
    build: (p, id) => {
      const pins: [number, number, number][] = [[-7.5, -7.5, 0], [7.5, -7.5, 0], [0, 7.5, 90], [-7.5, 7.5 - 15, 90], [7.5, 0, 90]].slice(0, p.pins) as [number, number, number][];
      return [{ id: id("relay"), name: `ريليه ${p.pins} أرجل`, material: "بلاستيك ABS", color: "#111111", features: [
        { op: "box", w: 28, d: 28, h: 25, mode: "new", at: { x: 0, y: 0, z: 9 } }, { op: "box", w: 12, d: 4, h: 30, mode: "add", at: { x: 0, y: 16, z: 4 } },
        ...pins.map(([x, y, rz]): SolidFeature => ({ op: "box", w: 6.3, d: 0.8, h: 9.5, mode: "add", rotate: { x: 0, y: 0, z: rz }, at: { x, y, z: 0 } }))] }];
    }
  },
  {
    id: "hose", category: CAR, label: "خرطوم (مي، زيت، وقود) مع كلبسات",
    fields: [{ key: "id", label: "القطر الداخلي (mm)", min: 4, max: 80 }, { key: "wall", label: "سماكة الجدار (mm)", min: 2, max: 8 }, { key: "len", label: "الطول (mm)", min: 50, max: 2000 }, { key: "bend", label: "الانحناء (درجة)", min: 0, max: 180, step: 15 }],
    defaults: { id: 32, wall: 4.5, len: 300, bend: 90 },
    build: (p, id) => {
      const ro = p.id / 2 + p.wall, straight = p.bend ? p.len * 0.35 : p.len, bendR = Math.max(ro * 2.5, (p.len - 2 * straight) / (Math.PI * p.bend / 180) || ro * 3);
      const f: SolidFeature[] = [{ op: "tube", ro: r2(ro), ri: r2(p.id / 2), h: r2(straight), mode: "new" }];
      if (p.bend) {
        f.push({ op: "revolve", points: [{ x: r2(bendR - ro), y: r2(-ro) }, { x: r2(bendR + ro), y: r2(-ro) }, { x: r2(bendR + ro), y: r2(ro) }, { x: r2(bendR - ro), y: r2(ro) }], angle: p.bend, mode: "add", rotate: { x: 90, y: 0, z: 0 }, at: { x: r2(-bendR), y: 0, z: r2(straight) } });
        f.push({ op: "tube", ro: r2(ro), ri: r2(p.id / 2), h: r2(straight), mode: "add", rotate: { x: 0, y: -p.bend, z: 0 }, at: { x: r2(-bendR + bendR * Math.cos(p.bend * Math.PI / 180)), y: 0, z: r2(straight + bendR * Math.sin(p.bend * Math.PI / 180)) } });
      }
      return [
        { id: id("hose"), name: `خرطوم ${p.id} mm`, material: "مطاط", color: "#151515", features: f },
        { id: id("clamps"), name: "كلبسات (2)", material: "ستانلس", color: "#cfd4da", features: [
          { op: "tube", ro: r2(ro + 1.2), ri: r2(ro), h: 9, mode: "new", at: { x: 0, y: 0, z: 6 } },
          { op: "box", w: 10, d: 8, h: 9, mode: "add", at: { x: r2(ro + 4), y: 0, z: 6 } }] }
      ];
    }
  },
  {
    id: "radiator", category: CAR, label: "رادياتير (مبرّد) مع مروحة",
    fields: [{ key: "w", label: "العرض (mm)", min: 300, max: 900 }, { key: "h", label: "الارتفاع (mm)", min: 250, max: 700 }, { key: "t", label: "سماكة القلب (mm)", min: 16, max: 60 }],
    defaults: { w: 650, h: 420, t: 32 },
    build: (p, id) => {
      const core = id("core");
      return [
        { id: core, name: "قلب الرادياتير", material: "ألمنيوم", color: "#9da4ab", features: [
          { op: "box", w: r2(p.w), d: r2(p.t), h: r2(p.h), mode: "new" },
          ...Array.from({ length: Math.floor(p.h / 9) }, (_, i): SolidFeature => ({ op: "box", w: r2(p.w - 10), d: r2(p.t + 2), h: 3, mode: "cut", at: { x: 0, y: 0, z: r2(8 + i * 9) } })),
          ...[-1, 1].map((s): SolidFeature => ({ op: "box", w: 45, d: r2(p.t + 14), h: r2(p.h + 20), mode: "add", at: { x: r2(s * (p.w / 2 + 22)), y: 0, z: -10 } })),
          { op: "cylinder", r: 19, h: 50, mode: "add", rotate: { x: 0, y: 90, z: 0 }, at: { x: r2(p.w / 2 + 44), y: 0, z: r2(p.h * 0.8) } },
          { op: "cylinder", r: 19, h: 50, mode: "add", rotate: { x: 0, y: -90, z: 0 }, at: { x: r2(-p.w / 2 - 44), y: 0, z: r2(p.h * 0.2) } }] },
        { id: id("fan"), name: "مروحة التبريد", material: "بلاستيك ABS", color: "#1b1b1b", parent: core, joint: { type: "revolute", axis: "y", origin: { x: 0, y: 0, z: r2(p.h / 2) }, speed: 120 }, features: [
          { op: "cylinder", r: 30, h: 60, mode: "new", rotate: { x: 90, y: 0, z: 0 }, at: { x: 0, y: r2(p.t / 2 + 70), z: r2(p.h / 2) } },
          ...ring(7, (_, a): SolidFeature => ({ op: "box", w: r2(Math.min(p.w, p.h) * 0.4), d: 4, h: 45, mode: "add", rotate: { x: 90, y: a, z: 0 }, at: { x: r2(Math.min(p.w, p.h) * 0.22 * Math.cos(a * Math.PI / 180)), y: r2(p.t / 2 + 40), z: r2(p.h / 2 + Math.min(p.w, p.h) * 0.22 * Math.sin(a * Math.PI / 180)) } })),
          { op: "tube", ro: r2(Math.min(p.w, p.h) * 0.47), ri: r2(Math.min(p.w, p.h) * 0.45), h: 50, mode: "add", rotate: { x: 90, y: 0, z: 0 }, at: { x: 0, y: r2(p.t / 2 + 65), z: r2(p.h / 2) } }] }
      ];
    }
  },

  // ---------------- cables ----------------
  {
    id: "power-cable", category: CABLE, label: "كبل كهربا (عدة أسلاك معزولة)",
    fields: [{ key: "cores", label: "عدد الأسلاك", min: 1, max: 5, step: 1 }, { key: "mm2", label: "مقطع السلك", min: 0.5, max: 50, options: AWG_OR_MM2 }, { key: "len", label: "الطول المعروض (mm)", min: 20, max: 2000 }],
    defaults: { cores: 3, mm2: 2.5, len: 200 },
    build: (p, id) => {
      const n = Math.round(p.cores), cu = Math.sqrt(p.mm2 / Math.PI) * 1.08, ins = Math.max(0.6, 0.5 + p.mm2 * 0.035), coreR = cu + ins;
      const layR = n === 1 ? 0 : coreR / Math.sin(Math.PI / n);
      const sheathR = layR + coreR + Math.max(0.9, coreR * 0.45), strip = Math.min(40, p.len * 0.2);
      const solids: Solid[] = [{ id: id("sheath"), name: `غلاف كبل ${n}×${p.mm2} mm²`, material: "مطاط", color: "#e8e8e8", features: [{ op: "tube", ro: r2(sheathR), ri: r2(Math.max(sheathR - Math.max(0.9, coreR * 0.45), 0.2)), h: r2(p.len - strip), mode: "new" }] }];
      for (let i = 0; i < n; i++) {
        const c = n === 1 ? { x: 0, y: 0 } : polar(layR, 360 * i / n + 90);
        solids.push({ id: id("core-" + (i + 1)), name: "سلك " + (i + 1), material: "مطاط", color: CORE_COLOURS[n === 3 && i === 2 ? 4 : i % CORE_COLOURS.length], features: [{ op: "cylinder", r: r2(coreR), h: r2(p.len - 6), mode: "new", at: { ...c, z: 0 } }] });
        solids.push({ id: id("cu-" + (i + 1)), name: "ناقل نحاس " + (i + 1), material: "نحاس", color: "#c87533", features: [{ op: "cylinder", r: r2(cu), h: r2(p.len), mode: "new", at: { ...c, z: 0 } }] });
      }
      return solids;
    }
  },
  {
    id: "coax", category: CABLE, label: "كبل محوري (كواكس) مع رأس F",
    fields: [{ key: "type", label: "النوع", min: 6, max: 59, options: opts([[6, "RG6 (ستلايت وتلفزيون)"], [59, "RG59"], [58, "RG58 (50Ω لاسلكي)"]]) }, { key: "len", label: "الطول (mm)", min: 30, max: 1000 }],
    defaults: { type: 6, len: 150 },
    build: (p, id) => {
      const [od, diel, cu] = p.type === 6 ? [6.9, 4.6, 1.02] : p.type === 59 ? [6.1, 3.7, 0.81] : [5, 2.95, 0.9];
      return [
        { id: id("jacket"), name: `كبل ${p.type === 58 ? "RG58" : "RG" + p.type}`, material: "مطاط", color: "#141414", features: [{ op: "tube", ro: r2(od / 2), ri: r2(diel / 2 + 0.3), h: r2(p.len), mode: "new" }] },
        { id: id("braid"), name: "شبك تأريض", material: "ألمنيوم", color: "#bfc5cc", features: [{ op: "tube", ro: r2(diel / 2 + 0.3), ri: r2(diel / 2), h: r2(p.len + 2), mode: "new" }] },
        { id: id("diel"), name: "عازل داخلي", material: "بلاستيك ABS", color: "#f5f5f5", features: [{ op: "tube", ro: r2(diel / 2), ri: r2(cu / 2), h: r2(p.len + 4), mode: "new" }] },
        { id: id("conductor"), name: "ناقل وسطي", material: "نحاس", color: "#c87533", features: [{ op: "cylinder", r: r2(cu / 2), h: r2(p.len + 14), mode: "new" }] },
        { id: id("fconn"), name: "رأس F", material: "نحاس أصفر", color: "#c9b037", features: [
          { op: "tube", ro: r2(od / 2 + 1), ri: r2(od / 2), h: 9, mode: "new", at: { x: 0, y: 0, z: r2(p.len - 7) } },
          { op: "extrude", profile: { kind: "polygon", sides: 6, r: 6.4 }, h: 6, mode: "add", at: { x: 0, y: 0, z: r2(p.len + 2) } },
          { op: "cylinder", r: r2(diel / 2), h: 7, mode: "cut", at: { x: 0, y: 0, z: r2(p.len + 1) } }] }
      ];
    }
  },
  {
    id: "ethernet", category: CABLE, label: "كبل شبكة إنترنت (Cat6) مع رأس RJ45",
    fields: [{ key: "len", label: "الطول (mm)", min: 40, max: 1000 }],
    defaults: { len: 150 },
    build: (p, id) => {
      const pairs = ["#f57c00", "#2e7d32", "#1f5aa6", "#8b5a2b"];
      const solids: Solid[] = [
        { id: id("jacket"), name: "كبل Cat6", material: "مطاط", color: "#1f5aa6", features: [{ op: "tube", ro: 3.1, ri: 2.5, h: r2(p.len), mode: "new" }] },
        { id: id("rj45"), name: "رأس RJ45", material: "بلاستيك ABS", color: "#e6f0f8", features: [
          { op: "box", w: 11.7, d: 8, h: 21, mode: "new", at: { x: 0, y: 0, z: r2(p.len - 2) } },
          { op: "box", w: 4, d: 1.5, h: 12, mode: "add", rotate: { x: -12, y: 0, z: 0 }, at: { x: 0, y: 4.6, z: r2(p.len + 4) } },
          ...Array.from({ length: 8 }, (_, i): SolidFeature => ({ op: "box", w: 0.6, d: 1, h: 3, mode: "cut", at: { x: r2(-3.57 + i * 1.02), y: -3.6, z: r2(p.len + 16.5) } }))] }
      ];
      pairs.forEach((c, i) => solids.push({ id: id("pair-" + i), name: "زوج أسلاك " + (i + 1), material: "نحاس", color: c, features: [{ op: "spring", d: 0.9, D: 1.6, pitch: 12, turns: Math.max(1, Math.floor((p.len - 10) / 12)), mode: "new", at: { ...polar(1.25, 45 + i * 90), z: 0 } }] }));
      return solids;
    }
  },
  {
    id: "usb-cable", category: CABLE, label: "كبل USB (A إلى C)",
    fields: [{ key: "len", label: "الطول (mm)", min: 40, max: 1000 }],
    defaults: { len: 150 },
    build: (p, id) => [
      { id: id("cable"), name: "كبل USB", material: "مطاط", color: "#202020", features: [{ op: "cylinder", r: 2, h: r2(p.len), mode: "new", rotate: { x: 0, y: 90, z: 0 } }] },
      { id: id("a"), name: "رأس USB-A", material: "بلاستيك ABS", color: "#2a2a2a", features: [
        { op: "box", w: 28, d: 16, h: 8, mode: "new", at: { x: -14, y: 0, z: -4 } }, { op: "box", w: 13, d: 12, h: 4.5, mode: "add", at: { x: -34.5, y: 0, z: -2.25 } }, { op: "box", w: 12, d: 10.5, h: 2.6, mode: "cut", at: { x: -35, y: 0, z: -0.9 } }] },
      { id: id("c"), name: "رأس USB-C", material: "بلاستيك ABS", color: "#2a2a2a", features: [
        { op: "box", w: 24, d: 12, h: 7, mode: "new", at: { x: r2(p.len + 12), y: 0, z: -3.5 } },
        { op: "extrude", profile: { kind: "rect", w: 8.3, h: 2.5, r: 1.2 }, h: 6.5, mode: "add", rotate: { x: 0, y: 90, z: 0 }, at: { x: r2(p.len + 24), y: 0, z: 0 } }] }
    ]
  },
  {
    id: "wire-lug", category: CABLE, label: "طرف كبل (لُق نحاس) للتركيب على برغي",
    fields: [{ key: "mm2", label: "مقطع الكبل", min: 1.5, max: 50, options: AWG_OR_MM2.slice(3) }, { key: "bolt", label: "قطر البرغي (mm)", min: 4, max: 12, options: opts([[5, "M5"], [6, "M6"], [8, "M8"], [10, "M10"], [12, "M12"]]) }],
    defaults: { mm2: 16, bolt: 8 },
    build: (p, id) => {
      const barrel = Math.sqrt(p.mm2 / Math.PI) * 1.15 + 1, pad = Math.max(barrel * 1.2, p.bolt * 0.9 + 2);
      return [{ id: id("lug"), name: `لق ${p.mm2} mm² M${p.bolt}`, material: "نحاس", color: "#c87533", features: [
        { op: "tube", ro: r2(barrel + 0.8), ri: r2(barrel), h: r2(p.mm2 > 10 ? 18 : 12), mode: "new", rotate: { x: 0, y: 90, z: 0 } },
        { op: "box", w: r2(pad * 2), d: r2(pad * 2), h: 1.8, mode: "add", at: { x: r2(-pad - 1), y: 0, z: -0.9 } },
        { op: "cylinder", r: r2(pad), h: 1.8, mode: "add", at: { x: r2(-pad * 2 - 1), y: 0, z: -0.9 } },
        { op: "cylinder", r: r2(p.bolt / 2 + 0.3), h: 4, mode: "cut", at: { x: r2(-pad * 2 - 1), y: 0, z: -2 } }] }];
    }
  },

  // ---------------- electrical & electronics ----------------
  {
    id: "terminal-block", category: ELEC, label: "ترمنال توصيل (ترب) للبورد أو اللوحة",
    fields: [{ key: "ways", label: "عدد المداخل", min: 2, max: 12, step: 1 }, { key: "pitch", label: "الخطوة (mm)", min: 3.5, max: 10, options: opts([[5.08, "5.08 mm (بورد)"], [3.5, "3.5 mm (بورد)"], [7.5, "لوحة كهرباء (DIN)"]]) }],
    defaults: { ways: 3, pitch: 5.08 },
    build: (p, id) => {
      const n = Math.round(p.ways), W = n * p.pitch, din = p.pitch > 6;
      const h = din ? 42 : 10, d = din ? 45 : 8;
      return [{ id: id("tb"), name: `ترمنال ${n} مداخل`, material: "نايلون", color: din ? "#b8bec6" : "#1e7d32", features: [
        { op: "box", w: r2(W), d, h, mode: "new" },
        ...Array.from({ length: n }, (_, i): SolidFeature => ({ op: "cylinder", r: r2(p.pitch * 0.28), h: 4, mode: "cut", at: { x: r2(-W / 2 + p.pitch * (i + 0.5)), y: r2(-d * 0.15), z: r2(h - 3) } })),
        ...Array.from({ length: n }, (_, i): SolidFeature => ({ op: "box", w: r2(p.pitch * 0.6), d: 4, h: r2(h * 0.35), mode: "cut", at: { x: r2(-W / 2 + p.pitch * (i + 0.5)), y: r2(d / 2 - 1.9), z: r2(h * 0.3) } })),
        ...(din ? [] : Array.from({ length: n }, (_, i): SolidFeature => ({ op: "cylinder", r: 0.5, h: 3.5, mode: "add", at: { x: r2(-W / 2 + p.pitch * (i + 0.5)), y: 0, z: -3.5 } })))] }];
    }
  },
  {
    id: "pcb", category: ELEC, label: "بورد إلكترونيات (PCB) مع ثقوب تثبيت",
    fields: [{ key: "w", label: "العرض (mm)", min: 10, max: 400 }, { key: "d", label: "الطول (mm)", min: 10, max: 400 }, { key: "t", label: "السماكة (mm)", min: 0.4, max: 3.2, options: opts([[1.6, "1.6 mm"], [1, "1.0 mm"], [0.8, "0.8 mm"], [2, "2.0 mm"]]) }, { key: "hole", label: "ثقوب الزوايا (mm)", min: 0, max: 5 }],
    defaults: { w: 100, d: 70, t: 1.6, hole: 3.2 },
    build: (p, id) => [{ id: id("pcb"), name: `بورد ${p.w}×${p.d}`, material: "بلاستيك ABS", color: "#1d6b3a", features: [
      { op: "extrude", profile: { kind: "rect", w: r2(p.w), h: r2(p.d), r: 2 }, h: r2(p.t), mode: "new" },
      ...(p.hole > 0 ? [-1, 1].flatMap(sx => [-1, 1].map((sy): SolidFeature => ({ op: "cylinder", r: r2(p.hole / 2), h: r2(p.t + 2), mode: "cut", at: { x: r2(sx * (p.w / 2 - 4)), y: r2(sy * (p.d / 2 - 4)), z: -1 } }))) : [])] }]
  },
  {
    id: "breaker", category: ELEC, label: "قاطع كهربا (MCB) على سكة DIN",
    fields: [{ key: "poles", label: "عدد الأقطاب", min: 1, max: 4, step: 1 }, { key: "amp", label: "الأمبير", min: 6, max: 63, options: opts([[6, "6A"], [10, "10A"], [16, "16A"], [20, "20A"], [25, "25A"], [32, "32A"], [40, "40A"], [63, "63A"]]) }],
    defaults: { poles: 1, amp: 16 },
    build: (p, id) => {
      const W = 17.5 * p.poles, body = id("mcb");
      return [
        { id: body, name: `قاطع ${p.poles}P C${p.amp}`, material: "بلاستيك ABS", color: "#f2f2f0", features: [
          { op: "box", w: r2(W), d: 90, h: 50, mode: "new" }, { op: "box", w: r2(W), d: 45, h: 20, mode: "add", at: { x: 0, y: 0, z: 50 } },
          { op: "box", w: r2(W + 2), d: 35, h: 7.5, mode: "cut", at: { x: 0, y: 0, z: -1 } },
          ...Array.from({ length: p.poles }, (_, i): SolidFeature => ({ op: "cylinder", r: 3, h: 5, mode: "cut", at: { x: r2(-W / 2 + 8.75 + i * 17.5), y: 38, z: 46 } }))] },
        { id: id("lever"), name: "ذراع التشغيل", material: "بلاستيك ABS", color: "#1b1b1b", parent: body, joint: { type: "revolute", axis: "x", origin: { x: 0, y: 0, z: 68 }, min: -25, max: 25, speed: 10 }, features: [
          { op: "box", w: r2(W - 4), d: 8, h: 14, mode: "new", at: { x: 0, y: 0, z: 68 } }] }
      ];
    }
  },
  {
    id: "socket", category: ELEC, label: "بريزة كهربا (شوكو) مع إطار",
    fields: [{ key: "gangs", label: "عدد البرايز", min: 1, max: 3, step: 1 }],
    defaults: { gangs: 1 },
    build: (p, id) => {
      const n = Math.round(p.gangs), W = 71 * n + 9;
      return [{ id: id("socket"), name: `بريزة ×${n}`, material: "بلاستيك ABS", color: "#f4f4f2", features: [
        { op: "extrude", profile: { kind: "rect", w: r2(W), h: 80, r: 6 }, h: 9, mode: "new" },
        ...Array.from({ length: n }, (_, i): SolidFeature => ({ op: "cylinder", r: 19.5, h: 8, mode: "cut", at: { x: r2(-W / 2 + 40 + i * 71), y: 0, z: 3 } })),
        ...Array.from({ length: n }, (_, i): SolidFeature[] => [-1, 1].map((s): SolidFeature => ({ op: "cylinder", r: 2.4, h: 10, mode: "cut", at: { x: r2(-W / 2 + 40 + i * 71 + s * 9.5), y: 0, z: -1 } }))).flat()] }];
    }
  },
  {
    id: "led-strip", category: ELEC, label: "شريط ليد (LED strip)",
    fields: [{ key: "len", label: "الطول (mm)", min: 50, max: 2000 }, { key: "perM", label: "ليد بالمتر", min: 30, max: 120, options: opts([[30, "30"], [60, "60"], [120, "120"]]) }],
    defaults: { len: 300, perM: 60 },
    build: (p, id) => {
      const n = Math.max(1, Math.floor(p.len * p.perM / 1000)), step = p.len / n;
      return [
        { id: id("tape"), name: `شريط ليد ${p.len} mm`, material: "بلاستيك ABS", color: "#f5f5f5", features: [{ op: "box", w: r2(p.len), d: 10, h: 0.3, mode: "new", at: { x: r2(p.len / 2), y: 0, z: 0 } }] },
        { id: id("leds"), name: `${n} ليد 5050`, material: "بلاستيك ABS", color: "#fff8d6", features: Array.from({ length: Math.min(n, 95) }, (_, i): SolidFeature => ({ op: "box", w: 5, d: 5, h: 1.6, mode: i ? "add" : "new", at: { x: r2(step * (i + 0.5)), y: 0, z: 0.3 } })) }
      ];
    }
  }
];
