// Production package: for every part of a solid model, how it is made (process, material, mass,
// operations in order), 2D drawings with overall dimensions, casting/moulding tool halves, and the
// assembly order. Everything is computed from the feature list and the B-rep; no AI is involved.
// The results are a starting point for a workshop or foundry, which must review them before use.
import { buildSolidShape, solidDensity, type Solid, type SolidContext, type SolidFeature } from "./solid-model";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Replicad = any;
type Shape = any;

export type Process = "cast" | "injection" | "rubber" | "turn" | "mill" | "router" | "print" | "glass" | "concrete" | "spring" | "bought";

export const PROCESS_LABELS: Record<Process, string> = {
  cast: "صب معدني ثم تشغيل", injection: "حقن بلاستيك بقالب", rubber: "كبس مطاط بقالب", turn: "خراطة (مخرطة)", mill: "تفريز CNC",
  router: "قص وتفريز خشب (راوتر CNC)", print: "طباعة ثلاثية الأبعاد", glass: "قص وتشطيب زجاج", concrete: "صب خرسانة في قالب",
  spring: "لف نابض (أو شراء جاهز)", bought: "قطعة جاهزة للشراء"
};

/** Processes that need a two-part mould or die. */
export const MOLDED: ReadonlySet<Process> = new Set(["cast", "injection", "rubber", "concrete"]);

export type PartPlan = {
  id: string; name: string; material: string; quantity: number;
  mass: number | null; volume: number | null; size: [number, number, number];
  process: Process; processLabel: string; alternatives: string[];
  ops: string[]; notes: string[]; needsMold: boolean;
};

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();
const isBody = (f: SolidFeature) => ["box", "cylinder", "tube", "sphere", "cone", "extrude", "revolve", "spring", "import", "library"].includes(f.op);
const METALS = ["فولاذ", "ستانلس", "حديد صب", "ألمنيوم", "نحاس", "نحاس أصفر"];

/** True when every body sits on the Z axis and is round, so the part can be made on a lathe. */
function isRotational(features: SolidFeature[]): boolean {
  let bodies = 0;
  for (const f of features) {
    if (f.op === "rotate" || f.op === "mirror") return false;
    if (f.op === "move" && (f.by.x || f.by.y)) return false;
    if (f.op === "hole" && (f.x || f.y)) return false;
    if (f.op === "holeCircle") continue;
    if (!isBody(f)) continue;
    bodies++;
    if (!["cylinder", "tube", "cone", "revolve", "sphere"].includes(f.op) && !(f.op === "extrude" && (f.profile.kind === "circle" || f.profile.kind === "ring"))) return false;
    const at = (f as { at?: { x: number; y: number } }).at, rot = (f as { rotate?: { x: number; y: number } }).rotate;
    if ((at && (at.x || at.y)) || (rot && (rot.x || rot.y))) return false;
  }
  return bodies > 0;
}

/** Chooses how a part is made and lists the operations in shop order. */
export function planPart(solid: Solid, size: [number, number, number], volume: number | null): PartPlan {
  const material = solid.material ?? "";
  const f = solid.features;
  const bodies = f.filter(isBody);
  const [w, d, h] = size;
  const density = solidDensity(solid);
  const base = { id: solid.id, name: solid.name, material, quantity: solid.quantity ?? 1, size, volume, mass: volume !== null && density ? volume * 1e-9 * density : null };
  const ops: string[] = [], notes: string[] = [];
  let process: Process, alternatives: string[] = [];

  if (/\(جاهز\)$/.test(solid.name) || (bodies.length && bodies.every(b => b.op === "library" || b.op === "import"))) {
    process = "bought";
    ops.push("اطلبها جاهزة بالمقاس والمواصفة من المورّد", "افحص المقاسات عند الاستلام");
  } else if (f.some(x => x.op === "spring")) {
    const s = f.find(x => x.op === "spring") as Extract<SolidFeature, { op: "spring" }>;
    process = "spring";
    ops.push(`لف سلك Ø${fmt(s.d)} mm على قطر وسطي ${fmt(s.D)} mm، خطوة ${fmt(s.pitch)} mm، ${fmt(s.turns)} لفة`, "تسوية وطحن الطرفين", "معالجة حرارية لإزالة الإجهاد");
  } else if (material === "PLA") {
    process = "print"; alternatives = [PROCESS_LABELS.injection];
    ops.push("صدّر الملف STL وجهّزه في برنامج التقطيع", "اطبع بطبقة 0.2 mm و3 جدران على الأقل", "أزل الدعامات ونظّف السطح");
  } else if (material === "بلاستيك ABS" || material === "نايلون") {
    process = "injection"; alternatives = [PROCESS_LABELS.print, PROCESS_LABELS.mill];
    ops.push("صنّع قالب الحقن بنصفين (انظر القالب)", `حقن ${material} في القالب`, "تبريد ثم فتح القالب وإخراج القطعة", "قص فتحة الحقن وتنظيف الحواف");
    notes.push("أضف زاوية سحب 1° إلى 2° على الجدران العمودية وسماكة جدار منتظمة (1.5 إلى 3 mm).");
  } else if (material === "مطاط") {
    process = "rubber";
    ops.push("صنّع قالب الكبس بنصفين", "كبس المطاط وتسخينه حتى الفلكنة", "إزالة الزوائد");
  } else if (material === "خشب" || material === "MDF") {
    process = "router"; alternatives = ["قص يدوي بالمنشار والمثقب"];
    ops.push(`قص لوح ${fmt(w + 10)} × ${fmt(d + 10)} mm بسماكة ${fmt(h)} mm`, "تفريز الشكل بالراوتر");
  } else if (material === "زجاج") {
    process = "glass";
    ops.push(`قص زجاج ${fmt(w)} × ${fmt(d)} mm بسماكة ${fmt(h)} mm`, "تشطيب الحواف", "تقسية إذا لزم للأمان");
  } else if (material === "خرسانة") {
    process = "concrete";
    ops.push("جهّز القالب (الكوفراج) والتسليح", "صب الخرسانة ورجّها", "معالجة بالماء 7 أيام على الأقل ثم فك القالب");
  } else if (METALS.includes(material) || !material) {
    const big = Math.max(w, d, h) > 80;
    const complex = bodies.length >= 4 || f.some(x => x.op === "shell");
    if (material === "حديد صب" || ((material === "ألمنيوم" || material === "نحاس أصفر") && complex && big)) {
      process = "cast"; alternatives = [PROCESS_LABELS.mill];
      ops.push("صنّع نموذج الصب والقالب بنصفين مع مجرى الصب (انظر القالب)", `صب ${material}`, "كسر القالب وقص مجاري الصب والتغذية", "سفع رملي لتنظيف السطح");
      if (material === "ألمنيوم") ops.push("معالجة حرارية T6 إذا لزمت المتانة");
      ops.push("تشغيل أسطح التركيب والمقاعد بسماحية 2 mm من الصب");
      notes.push("أضف زاوية سحب 1° إلى 3° على الجدران العمودية، وسماحية تشغيل 1.5 إلى 3 mm على الأسطح المشغولة، وتدويراً داخلياً R3 على الأقل.");
    } else if (isRotational(f)) {
      process = "turn"; alternatives = [PROCESS_LABELS.mill];
      const dia = Math.max(w, d);
      ops.push(`قص قضيب ${material || "معدني"} Ø${fmt(dia + 4)} mm بطول ${fmt(h + 6)} mm`, "تثبيت في الظرف وتسوية الوجه", `خراطة خارجية إلى Ø${fmt(dia)} mm`);
      for (const x of f) {
        if (x.op === "tube") ops.push(`ثقب ثم خراطة داخلية إلى Ø${fmt(x.ri * 2)} mm`);
        if (x.op === "revolve") ops.push("خراطة البروفايل حسب الرسم (CNC أو قالب نسخ)");
        if (x.op === "cone") ops.push(`خراطة مخروطية من Ø${fmt(x.r1 * 2)} إلى Ø${fmt(x.r2 * 2)} mm`);
        if (x.op === "hole") ops.push(`ثقب مركزي Ø${fmt(x.r * 2)} mm${x.depth ? " بعمق " + fmt(x.depth) + " mm" : " نافذ"}`);
      }
      ops.push("قلب القطعة وتسوية الطرف التاني بالطول النهائي");
    } else {
      process = "mill"; alternatives = big && complex ? [PROCESS_LABELS.cast] : [];
      ops.push(`قص بلوك ${material || "معدني"} ${fmt(w + 6)} × ${fmt(d + 6)} × ${fmt(h + 6)} mm`, "تفريز الوجوه الستة للمقاس الخارجي");
      for (const x of f) {
        if (x.op === "shell") ops.push(`تفريز التجويف بجدار ${fmt(x.t)} mm`);
        if (x.op === "extrude" || x.op === "revolve") ops.push("تفريز الشكل حسب الرسم (CNC ثلاثي المحاور)");
      }
    }
    for (const x of f) {
      if (process === "turn" && x.op === "hole") continue;
      if (x.op === "hole") ops.push(`ثقب Ø${fmt(x.r * 2)} mm عند (${fmt(x.x)}، ${fmt(x.y)})${x.depth ? " بعمق " + fmt(x.depth) + " mm" : " نافذ"}`);
      if (x.op === "holeCircle") ops.push(`${x.count} ثقوب Ø${fmt(x.r * 2)} mm على دائرة نصف قطرها ${fmt(x.pitchR)} mm`);
      if (x.op === "fillet") ops.push(`تدوير الحواف R${fmt(x.r)} mm`);
      if (x.op === "chamfer") ops.push(`شطف الحواف ${fmt(x.d)} mm × 45°`);
    }
    ops.push("إزالة الرايش والحواف الحادة", "فحص المقاسات حسب الرسم");
    if (material === "فولاذ") notes.push("احمِ الفولاذ من الصدأ بطلاء أو تغطية بعد التشغيل.");
  } else {
    process = "mill";
    ops.push(`قص بلوك ${fmt(w + 6)} × ${fmt(d + 6)} × ${fmt(h + 6)} mm`, "تشغيل حسب الرسم");
  }
  if (!material && process !== "bought") notes.push("لم تُحدد المادة: افترضنا معدناً. اختر المادة لتحسب الوزن وطريقة التصنيع بدقة.");
  return { ...base, process, processLabel: PROCESS_LABELS[process], alternatives, ops, notes, needsMold: MOLDED.has(process) };
}

export type AssemblyStep = { n: number; part: string; onto: string | null; text: string };

/** Assembly order: a part goes on after the part it is mounted on (base parts first, bought parts last on each level). */
/** Tightening torque (N·m) for metric coarse screws, μ ≈ 0.12–0.14 (VDI 2230 reference values). */
export const TORQUE: Record<string, Record<string, number>> = {
  "8.8": { M3: 1.3, M4: 3, M5: 6, M6: 10, M8: 25, M10: 49, M12: 85, M14: 135, M16: 210, M20: 410, M24: 710, M30: 1400 },
  "10.9": { M3: 1.8, M4: 4.1, M5: 8.1, M6: 14, M8: 35, M10: 69, M12: 120, M14: 190, M16: 295, M20: 580, M24: 1000, M30: 2000 },
  "12.9": { M3: 2.1, M4: 4.9, M5: 9.5, M6: 16.5, M8: 41, M10: 81, M12: 140, M14: 225, M16: 345, M20: 670, M24: 1150, M30: 2350 },
  "A2-70": { M3: 1.1, M4: 2.6, M5: 5.1, M6: 8.8, M8: 21, M10: 42, M12: 70, M14: 110, M16: 170, M20: 340, M24: 580, M30: 1150 },
  "A4-80": { M3: 1.5, M4: 3.4, M5: 6.8, M6: 11.7, M8: 28, M10: 56, M12: 93, M14: 147, M16: 226, M20: 453, M24: 773, M30: 1530 }
};
const NUT_TO_BOLT: Record<string, string> = { "8": "8.8", "10": "10.9", "04": "8.8", "05": "10.9", "A2-035": "A2-70", "A2-70": "A2-70", "A4-80": "A4-80" };

/** Fitting / tightening instruction for a part from the standards library (screws, nuts, bearings, pins, keys). */
export function fittingNote(solid: Pick<Solid, "standard">): string {
  const st = solid.standard;
  if (!st) return "";
  const size = String(st.params.size ?? ""), grade = String(st.params.grade ?? "");
  if (["iso4762", "iso4017", "iso4014", "iso7380", "iso10642"].includes(st.id)) {
    const t = TORQUE[grade]?.[size];
    return t ? `شدّ بعزم ${t} N·m (${size} درجة ${grade})، بمفتاح عزم وعلى مرحلتين متقاطعة إذا كانت أكتر من برغي.` : "";
  }
  if (["iso4032", "iso4035", "din985"].includes(st.id)) {
    const t = TORQUE[NUT_TO_BOLT[grade] ?? "8.8"]?.[size];
    return t ? `الصامولة بتنشد مع البرغي بعزم ${st.id === "iso4035" ? Math.round(t * 0.5 * 10) / 10 : t} N·m${st.id === "din985" ? "؛ صامولة النايلون لا تُعاد استعمالها بعد فكها" : ""}.` : "";
  }
  if (st.id === "din913") return "برغي الدودة على الجهة المسطحة من العمود، مع لاصق تثبيت متوسط القوة.";
  if (st.id === "iso15" || st.id === "iso104") return "الرولمان بيتركّب بالكبس على الحلقة اللي عليها التوافق (العمود k5/j6، البيت H7)، وممنوع الطرق على الحلقة التانية أو على الكريات.";
  if (st.id === "iso2338") return `الخابور بثقب مقوّر H7 (توافق ${st.params.tol ?? "m6"}/H7)، يتركّب بالكبس.`;
  if (st.id === "din6885") return "مجرى الخابور بالعمود N9 أو P9 وبالجزء المقابل JS9؛ الخابور يدخل بالكبس الخفيف.";
  return "";
}

export function assemblyOrder(solids: Solid[], plans: PartPlan[]): AssemblyStep[] {
  const byId = new Map(solids.map(s => [s.id, s]));
  const plan = new Map(plans.map(p => [p.id, p]));
  const depth = (s: Solid): number => { let n = 0; for (let p = s.parent; p && n < 60; p = byId.get(p)?.parent) n++; return n; };
  const ordered = [...solids].sort((a, b) => depth(a) - depth(b) || Number(plan.get(a.id)?.process === "bought") - Number(plan.get(b.id)?.process === "bought"));
  return ordered.map((s, i) => {
    const parent = s.parent ? byId.get(s.parent) : undefined;
    const qty = (s.quantity ?? 1) > 1 ? ` (${s.quantity} قطع)` : "";
    const move = s.joint ? (s.joint.type === "revolute" ? `، بحيث تدور حول المحور ${s.joint.axis.toUpperCase()}` : `، بحيث تنزلق على المحور ${s.joint.axis.toUpperCase()}`) : "";
    const fit = fittingNote(s);
    const text = (parent ? `ركّب «${s.name}»${qty} على «${parent.name}»${move}.` : i === 0 ? `ثبّت «${s.name}»${qty} كقاعدة للتجميع.` : `ضع «${s.name}»${qty} في مكانه${move}.`) + (fit ? " " + fit : "");
    return { n: i + 1, part: s.name, onto: parent?.name ?? null, text };
  });
}

// ---------- Drawings ----------

const VIEWS = [["front", "منظر أمامي"], ["top", "منظر علوي"], ["right", "منظر جانبي"]] as const;
const SCALES = [10, 5, 2, 1, 1 / 2, 1 / 5, 1 / 10, 1 / 20, 1 / 50, 1 / 100, 1 / 200, 1 / 500];
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]!));
const safePaths = (d: any): string[] => { try { return (d.toSVGPaths() as unknown[]).flat(2) as string[]; } catch { return []; } };
const scaleLabel = (s: number) => s >= 1 ? `${s}:1` : `1:${Math.round(1 / s)}`;

/** A4 landscape drawing (SVG, mm) with three projected views, hidden lines dashed, overall dimensions and a title block. */
function extent(drawing: { boundingBox: { bounds: number[][] } }) {
  const [[x0, y0], [x1, y1]] = drawing.boundingBox.bounds as [[number, number], [number, number]];
  return { x0, y0, w: Math.max(x1 - x0, 0.01), h: Math.max(y1 - y0, 0.01) };
}

export function partDrawingSvg(R: Replicad, shape: Shape, plan: PartPlan): string {
  const mass = plan.mass === null ? "—" : plan.mass >= 1 ? fmt(plan.mass) + " kg" : fmt(plan.mass * 1000) + " g";
  return drawingSheetSvg(R, shape, [["القطعة", plan.name], ["المادة", plan.material || "—"], ["الوزن", mass], ["العدد", String(plan.quantity)], ["التصنيع", plan.processLabel], ["الأبعاد الكلية", plan.size.map(fmt).join(" × ") + " mm"]]);
}

/** A3-landscape-proportioned sheet (297 × 210 units) with front, side and top views, overall dimensions and a title block. */
export function drawingSheetSvg(R: Replicad, shape: Shape, info: [string, string][], hiddenLines = true): string {
  const views = VIEWS.map(([camera, title]) => {
    const { visible, hidden } = R.drawProjection(shape, camera);
    if (!hiddenLines) return { title, visible: safePaths(visible), hidden: [] as string[], ...extent(visible) };
    return { title, visible: safePaths(visible), hidden: safePaths(hidden), ...extent(visible) };
  });
  const [front, top, right] = views;
  // first-angle-free simple layout: front top-left, side to its right, top view below the front view.
  const cellW = 120, cellH = 75;
  const need = Math.max(front.w / cellW, right.w / cellW, top.w / cellW, front.h / cellH, right.h / cellH, top.h / cellH);
  const scale = SCALES.find(s => s <= 1 / need) ?? SCALES[SCALES.length - 1];
  const cells = [{ v: front, cx: 80, cy: 60 }, { v: right, cx: 215, cy: 60 }, { v: top, cx: 80, cy: 150 }];
  let body = "";
  for (const { v, cx, cy } of cells) {
    const ox = cx - (v.x0 + v.w / 2) * scale, oy = cy + (v.y0 + v.h / 2) * scale;
    const g = `transform="translate(${ox.toFixed(2)} ${oy.toFixed(2)}) scale(${scale} ${scale})"`;
    body += `<g ${g} fill="none" stroke="#000" stroke-width="${(0.35 / scale).toFixed(4)}" stroke-linecap="round">${v.visible.map(d => `<path d="${d}"/>`).join("")}</g>`;
    if (v.hidden.length) body += `<g ${g} fill="none" stroke="#555" stroke-width="${(0.18 / scale).toFixed(4)}" stroke-dasharray="${(1.5 / scale).toFixed(3)} ${(1 / scale).toFixed(3)}">${v.hidden.map(d => `<path d="${d}"/>`).join("")}</g>`;
    // overall dimensions: width under the view, height on its left
    const L = cx - v.w * scale / 2, Rr = cx + v.w * scale / 2, T = cy - v.h * scale / 2, B = cy + v.h * scale / 2;
    const yd = B + 7, xd = L - 7;
    body += `<g stroke="#1a4fd0" stroke-width="0.18" fill="#1a4fd0" font-size="3" font-family="sans-serif">`
      + `<line x1="${L}" y1="${B + 1}" x2="${L}" y2="${yd + 1}"/><line x1="${Rr}" y1="${B + 1}" x2="${Rr}" y2="${yd + 1}"/><line x1="${L}" y1="${yd}" x2="${Rr}" y2="${yd}" marker-start="url(#a)" marker-end="url(#a)"/>`
      + `<text x="${(L + Rr) / 2}" y="${yd - 1}" text-anchor="middle" stroke="none">${fmt(v.w)}</text>`
      + `<line x1="${L - 1}" y1="${T}" x2="${xd - 1}" y2="${T}"/><line x1="${L - 1}" y1="${B}" x2="${xd - 1}" y2="${B}"/><line x1="${xd}" y1="${T}" x2="${xd}" y2="${B}" marker-start="url(#a)" marker-end="url(#a)"/>`
      + `<text x="${xd - 1}" y="${(T + B) / 2}" text-anchor="middle" stroke="none" transform="rotate(-90 ${xd - 1} ${(T + B) / 2})">${fmt(v.h)}</text></g>`;
    body += `<text x="${cx}" y="${Math.min(B + 14, 200)}" text-anchor="middle" font-size="3.5" font-family="sans-serif">${v.title}</text>`;
  }
  const rows: [string, string][] = [...info.slice(0, 5), ["المقياس", scaleLabel(scale)], ...info.slice(5, 7)];
  const tb = rows.map(([k, v], i) => `<text x="285" y="${132 + i * 9}" text-anchor="start" font-size="3.2" font-family="sans-serif" direction="rtl"><tspan font-weight="bold">${esc(k)}: </tspan>${esc(v)}</text>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="297mm" height="210mm" viewBox="0 0 297 210">`
    + `<defs><marker id="a" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0 0L6 3L0 6z" fill="#1a4fd0"/></marker></defs>`
    + `<rect width="297" height="210" fill="#fff"/><rect x="5" y="5" width="287" height="200" fill="none" stroke="#000" stroke-width="0.5"/>`
    + `<rect x="160" y="124" width="132" height="81" fill="none" stroke="#000" stroke-width="0.35"/>${tb}`
    + `<text x="285" y="192" text-anchor="start" font-size="2.8" font-family="sans-serif" direction="rtl">التفاوتات العامة ISO 2768-m · النعومة Ra 3.2 µm · حواف مكسورة 0.5×45° — إلا إذا ذُكر غير ذلك</text>`
    + `<text x="285" y="198" text-anchor="start" font-size="2.6" fill="#666" font-family="sans-serif" direction="rtl">رسم مبدئي — راجعه مع الورشة قبل التصنيع. المقاسات بالـ mm.</text>`
    + body + `</svg>`;
}

// ---------- Moulds ----------

export type MoldResult = { lower: Shape; upper: Shape; pullAxis: "x" | "y" | "z"; partingAt: number; wall: number; notes: string[] };

export type MoldKind = "injection" | "casting" | "diecast" | "stamping" | "compression" | "concrete" | "none";
export const MOLD_KIND_LABELS: Record<MoldKind, string> = {
  injection: "قالب حقن بلاستيك", casting: "قالب صب رملي (موديل)", diecast: "قالب صب معدني تحت الضغط", stamping: "قالب كبس صاج (ذكر وأنثى)",
  compression: "قالب كبس مطاط", concrete: "قالب صب خرسانة", none: "بدون قالب"
};
const PLASTIC_SHRINK: Record<string, number> = { "بلاستيك ABS": 0.006, "نايلون": 0.015, "بولي بروبيلين": 0.018, "بولي كربونات": 0.006, "PLA": 0.004 };
const METAL_SHRINK: Record<string, number> = { "فولاذ": 0.02, "ستانلس": 0.02, "فولاذ عدة": 0.02, "حديد صب": 0.01, "ألمنيوم": 0.013, "نحاس": 0.015, "نحاس أصفر": 0.015 };

export type MoldChoice = { kind: MoldKind; label: string; shrink: number; reason: string };

/** Which kind of mould or die suits a part, from its material and shape. */
export function moldKind(solid: Pick<Solid, "name" | "material" | "features">, size: [number, number, number], process?: Process): MoldChoice {
  const material = solid.material ?? "";
  const pick = (kind: MoldKind, shrink: number, reason: string): MoldChoice => ({ kind, label: MOLD_KIND_LABELS[kind], shrink, reason });
  const bodies = solid.features.filter(isBody);
  if (/\(جاهز\)$/.test(solid.name) || (bodies.length && bodies.every(b => b.op === "library" || b.op === "import"))) return pick("none", 0, "قطعة جاهزة تُشترى، ما بدها قالب.");
  if (material in PLASTIC_SHRINK) return pick("injection", PLASTIC_SHRINK[material], `بلاستيك: حقن، انكماش ${fmt(PLASTIC_SHRINK[material] * 100)}%.`);
  if (material === "مطاط") return pick("compression", 0.015, "مطاط: كبس بقالب مسخّن، انكماش 1.5%.");
  if (material === "خرسانة") return pick("concrete", 0, "خرسانة: قالب صب بنصفين.");
  if (material in METAL_SHRINK) {
    const sorted = [...size].sort((a, b) => a - b);
    if (sorted[0] > 0 && sorted[0] <= 6 && sorted[2] >= sorted[0] * 10) return pick("stamping", 0, `صاج سماكة ${fmt(sorted[0])} mm: كبس بذكر وأنثى.`);
    if (process && !MOLDED.has(process)) return pick("none", 0, `${PROCESS_LABELS[process]}، ما بدها قالب.`);
    if (material === "ألمنيوم" || material === "نحاس أصفر") return pick("diecast", METAL_SHRINK[material], `${material}: صب تحت الضغط، انكماش ${fmt(METAL_SHRINK[material] * 100)}%.`);
    return pick("casting", METAL_SHRINK[material], `${material}: صب رملي ثم تشغيل، انكماش ${fmt(METAL_SHRINK[material] * 100)}%.`);
  }
  return pick("none", 0, material ? `${material}: يُصنع بالقص والتشغيل، ما بده قالب.` : "حدّد المادة لنختار نوع القالب.");
}

/** Lays several part shapes side by side along X (20 mm apart) so one mould holds them all. */
export function combineForMold(R: Replicad, shapes: Shape[]): Shape {
  if (shapes.length === 1) return shapes[0];
  let x = 0, out: Shape = null;
  for (const shape of shapes) {
    const [[x0, y0, z0], [x1, y1, z1]] = shape.boundingBox.bounds;
    const moved = shape.clone().translate([x - x0, -(y0 + y1) / 2, -(z0 + z1) / 2]);
    out = out ? out.fuse(moved) : moved;
    x += x1 - x0 + 20;
  }
  return out;
}

function grow(shape: Shape, shrink: number): Shape {
  if (!shrink) return shape;
  const [[x0, y0, z0], [x1, y1, z1]] = shape.boundingBox.bounds;
  return shape.clone().scale(1 + shrink, [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]);
}

/**
 * A simple two-part mould for one part (or several laid side by side): a block around the part with the
 * part cut out, split at the largest cross-section, with a sprue, runner, vent and locating pins.
 * Stamped sheet parts get a punch and die instead.
 */
export function moldFor(R: Replicad, raw: Shape, choice: MoldChoice = { kind: "casting", label: MOLD_KIND_LABELS.casting, shrink: 0, reason: "" }, count = 1): MoldResult {
  const part = grow(raw, choice.shrink);
  const [[x0, y0, z0], [x1, y1, z1]] = part.boundingBox.bounds as [[number, number, number], [number, number, number]];
  const ext = [x1 - x0, y1 - y0, z1 - z0];
  const axis = ext.indexOf(Math.min(...ext)) as 0 | 1 | 2; // pull along the thinnest direction
  const wall = Math.max(15, Math.max(...ext) * 0.2);
  const names = ["X", "Y", "Z"];
  const dir: [number, number, number] = [0, 0, 0]; dir[axis] = 1;
  const other = [0, 1, 2].filter(i => i !== axis);
  const lo = [x0 - wall, y0 - wall, z0 - wall], hi = [x1 + wall, y1 + wall, z1 + wall];
  const a0 = [x0, y0, z0][axis], a1 = [x1, y1, z1][axis];
  if (choice.kind === "stamping") {
    // die: a plate with the part's outline sunk into it; punch: the part on a backing plate
    const dieLo = [...lo], dieHi = [...hi]; dieLo[axis] = a0 - wall; dieHi[axis] = a1;
    const lower = R.makeBox(dieLo, dieHi).cut(part.clone());
    const pLo = [...lo], pHi = [...hi]; pLo[axis] = a1; pHi[axis] = a1 + wall;
    for (const i of other) { pLo[i] += wall * 0.5; pHi[i] -= wall * 0.5; }
    const upper = R.makeBox(pLo, pHi).fuse(part.clone());
    return {
      lower, upper, pullAxis: (["x", "y", "z"] as const)[axis], partingAt: a1, wall,
      notes: [`نوع القالب: ${choice.label}. اتجاه الكبس: المحور ${names[axis]}.`, `الأنثى (Die) بسماكة ${fmt(wall)} mm والذكر (Punch) مركّب على لوح تثبيت.`,
        "اترك خلوص بين الذكر والأنثى نحو 5% إلى 10% من سماكة الصاج، ونصف قطر ثني لا يقل عن السماكة."]
    };
  }
  // parting plane at the largest cross-section (sampled), so both halves release
  let best = (a0 + a1) / 2, bestArea = -1, bestI = 5;
  const areas: number[] = [];
  for (let i = 1; i < 10; i++) {
    const at = a0 + (a1 - a0) * i / 10, slabLo = [...lo], slabHi = [...hi];
    slabLo[axis] = at - 0.05; slabHi[axis] = at + 0.05;
    let v = 0;
    try { v = R.measureVolume(part.clone().intersect(R.makeBox(slabLo, slabHi))); } catch { /* empty slice */ }
    areas.push(v);
    if (v > bestArea) { bestArea = v; best = at; bestI = i - 1; }
  }
  // demoulding check: moving away from the parting plane the section must not grow again (that would be an undercut)
  let undercut = false;
  for (let i = bestI + 1; i < areas.length; i++) if (areas[i] > areas[i - 1] * 1.08 && areas[i] > bestArea * 0.05) undercut = true;
  for (let i = bestI - 1; i >= 0; i--) if (areas[i] > areas[i + 1] * 1.08 && areas[i] > bestArea * 0.05) undercut = true;
  const block = R.makeBox(lo, hi).cut(part.clone());
  const splitLo = [...hi], splitHi = [...lo];
  splitLo[axis] = best; splitHi[axis] = best;
  let lower = block.clone().intersect(R.makeBox(lo, splitLo));
  let upper = block.intersect(R.makeBox(splitHi, hi));
  const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  const sprueR = Math.max(4, Math.min(12, Math.min(...ext) * 0.15));
  if (choice.kind !== "compression") {
    // sprue and vent from the outer face of the upper half down to the part
    const sprueAt = [...c]; sprueAt[axis] = best;
    upper = upper.cut(R.makeCylinder(sprueR, hi[axis] - best + 1, sprueAt, dir));
    const ventAt = [...c]; ventAt[other[0]] = [x0, y0, z0][other[0]] + ext[other[0]] * 0.1; ventAt[axis] = best;
    upper = upper.cut(R.makeCylinder(Math.max(1.5, sprueR / 3), hi[axis] - best + 1, ventAt, dir));
    if (count > 1) {
      // runner along the row of cavities, cut into the upper half at the parting plane
      const rLo = [...c], rHi = [...c];
      rLo[0] = x0; rHi[0] = x1; rLo[1] -= sprueR * 0.6; rHi[1] += sprueR * 0.6;
      if (axis !== 0) { rLo[axis] = best; rHi[axis] = best + sprueR; upper = upper.cut(R.makeBox(rLo, rHi)); }
    }
  } else {
    // flash groove around the cavity for the extra rubber
    const gLo = [x0 - 6, y0 - 6, z0 - 6], gHi = [x1 + 6, y1 + 6, z1 + 6];
    gLo[axis] = best; gHi[axis] = best + 2;
    upper = upper.cut(R.makeBox(gLo, gHi).cut(R.makeBox([x0 - 3, y0 - 3, z0 - 3], [x1 + 3, y1 + 3, z1 + 3])));
  }
  // locating pins: pins on the lower half, matching holes in the upper half
  const pinR = Math.max(3, wall / 5), pinH = Math.min(wall, 20);
  for (const s0 of [0.25, 0.75]) for (const s1 of [0.25, 0.75]) {
    const p = [0, 0, 0];
    p[other[0]] = lo[other[0]] + (s0 < 0.5 ? wall / 2 : hi[other[0]] - lo[other[0]] - wall / 2);
    p[other[1]] = lo[other[1]] + (s1 < 0.5 ? wall / 2 : hi[other[1]] - lo[other[1]] - wall / 2);
    p[axis] = best;
    lower = lower.fuse(R.makeCylinder(pinR, pinH, p, dir));
    upper = upper.cut(R.makeCylinder(pinR + 0.2, pinH + 1, p, dir));
  }
  // ejector pins through the moving (lower) half, and cooling channels in both halves clear of the cavity
  const ejR = Math.max(1.5, Math.min(5, Math.min(ext[other[0]], ext[other[1]]) * 0.04));
  if (choice.kind === "injection" || choice.kind === "diecast") {
    for (const s0 of [-0.25, 0.25]) for (const s1 of [-0.25, 0.25]) {
      const p = [...c]; p[other[0]] += s0 * ext[other[0]]; p[other[1]] += s1 * ext[other[1]]; p[axis] = lo[axis] - 1;
      lower = lower.cut(R.makeCylinder(ejR, best - lo[axis] + 1, p, dir));
    }
    const chR = Math.max(3, Math.min(6, wall * 0.15)), along: [number, number, number] = [0, 0, 0]; along[other[0]] = 1;
    for (const [half, depth] of [["lower", a0 - wall * 0.45], ["upper", a1 + wall * 0.45]] as const) for (const s1 of [-0.3, 0.3]) {
      const p = [...c]; p[other[0]] = lo[other[0]] - 1; p[other[1]] += s1 * ext[other[1]]; p[axis] = depth;
      const ch = R.makeCylinder(chR, hi[other[0]] - lo[other[0]] + 2, p, along);
      if (half === "lower") lower = lower.cut(ch); else upper = upper.cut(ch);
    }
  }
  const notes = [
    ...(undercut ? ["⚠ القطعة فيها جزء أعرض بعيد عن خط الفتح (undercut): ما بتطلع من قالب بنصّين بس — بدها سحّابة جانبية أو تعديل التصميم."] : []),
    `نوع القالب: ${choice.label}${count > 1 ? ` لـ ${count} قطع بقالب واحد مع مجرى توزيع` : ""}.`,
    `اتجاه فتح القالب: المحور ${names[axis]}، وخط الفتح عند ${fmt(best)} mm حيث أكبر مقطع للقطعة.`,
    choice.kind === "compression" ? `سماكة جدار القالب ${fmt(wall)} mm، مجرى للزيادة حول التجويف، و4 دبابيس توجيه.` : `سماكة جدار القالب ${fmt(wall)} mm، مجرى صب Ø${fmt(sprueR * 2)} mm وفتحة تنفيس، و4 دبابيس توجيه.`,
    choice.shrink ? `التجويف مكبّر ${fmt(choice.shrink * 100)}% لتعويض انكماش المادة.` : "",
    choice.kind === "casting" ? "للصب الرملي: القالب هنا هو الموديل وصندوقا الرمل؛ زوايا سحب 1° إلى 3° على الجدران الموازية لاتجاه الفتح، ومغذيات ورايزر حسب المسبك." :
      choice.kind === "injection" || choice.kind === "diecast" ? `فيه 4 دبابيس قذف Ø${fmt(ejR * 2)} بالنص المتحرك و4 قنوات تبريد بالنصين. زاوية السحب 1° إلى 2° على الجدران الموازية لاتجاه الفتح، وسماكة الجدار متساوية قدر الإمكان (البلاستيك 1.5–3 مم).` :
        "راجع القالب مع الورشة قبل التصنيع."
  ].filter(Boolean);
  return { lower, upper, pullAxis: (["x", "y", "z"] as const)[axis], partingAt: best, wall, notes };
}

// ---------- Whole package ----------

export type PackagePart = PartPlan & { drawingSvg?: string; drawingError?: string; moldNotes?: string[] };

/** Plans and drawings for every visible part (mould shapes are made on request, they are slower). */
export function productionPlan(R: Replicad, solids: Solid[], ctx: SolidContext = {}): { parts: PackagePart[]; assembly: AssemblyStep[] } {
  const parts: PackagePart[] = [];
  for (const solid of solids.filter(s => !s.hidden)) {
    let shape: Shape, volume: number | null = null, size: [number, number, number] = [0, 0, 0];
    try {
      shape = buildSolidShape(R, solid, ctx);
      const [[a, b, c], [d, e, f]] = shape.boundingBox.bounds;
      size = [d - a, e - b, f - c];
      try { volume = R.measureVolume(shape); } catch { /* open shape */ }
    } catch (error) {
      parts.push({ ...planPart(solid, size, null), drawingError: error instanceof Error ? error.message : "تعذر بناء القطعة." });
      continue;
    }
    const plan: PackagePart = planPart(solid, size, volume);
    try { plan.drawingSvg = partDrawingSvg(R, shape, plan); } catch { plan.drawingError = "تعذر رسم المساقط لهذه القطعة."; }
    parts.push(plan);
  }
  return { parts, assembly: assemblyOrder(solids.filter(s => !s.hidden), parts) };
}

// ---------- ZIP (stored, no compression; STEP/SVG compress well later if needed) ----------

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(data: Uint8Array): number { let c = 0xffffffff; for (const b of data) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

/** A ZIP archive (store method, UTF-8 names). */
export function zipFiles(files: { name: string; data: Uint8Array | string }[]): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [], central: Uint8Array[] = [];
  let offset = 0;
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const file of files) {
    const name = enc.encode(file.name), data = typeof file.data === "string" ? enc.encode(file.data) : file.data, crc = crc32(data);
    const local = new Uint8Array(30 + name.length), lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true); lv.setUint16(10, dosTime, true); lv.setUint16(12, dosDate, true); lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true); lv.setUint32(22, data.length, true); lv.setUint16(26, name.length, true); local.set(name, 30);
    const cen = new Uint8Array(46 + name.length), cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true); cv.setUint16(12, dosTime, true); cv.setUint16(14, dosDate, true); cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, name.length, true); cv.setUint32(42, offset, true); cen.set(name, 46);
    chunks.push(local, data); central.push(cen); offset += local.length + data.length;
  }
  const size = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, size, true); ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + size + 22);
  let p = 0; for (const c of [...chunks, ...central, end]) { out.set(c, p); p += c.length; }
  return out;
}

/** Safe file name for a part (letters of any language, digits, spaces, dot, dash, underscore). */
export function partFileName(name: string, index: number): string {
  const clean = name.replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 60);
  return String(index + 1).padStart(2, "0") + " " + (clean || "part");
}

/** Plain-text production sheet of the whole model (in Arabic), for the package. */
export function productionSheetText(parts: PackagePart[], assembly: AssemblyStep[]): string {
  const lines = ["ملف الإنتاج", "=========", ""];
  parts.forEach((p, i) => {
    lines.push(`${i + 1}. ${p.name} × ${p.quantity}`, `   المادة: ${p.material || "—"} · الوزن: ${p.mass === null ? "—" : fmt(p.mass) + " kg"} · الأبعاد: ${p.size.map(fmt).join(" × ")} mm`, `   التصنيع: ${p.processLabel}${p.alternatives.length ? " (بدائل: " + p.alternatives.join("، ") + ")" : ""}`);
    p.ops.forEach((op, j) => lines.push(`   ${j + 1}) ${op}`));
    [...p.notes, ...(p.moldNotes ?? [])].forEach(n => lines.push(`   ملاحظة: ${n}`));
    lines.push("");
  });
  lines.push("خطوات التركيب", "-------------", ...assembly.map(s => `${s.n}. ${s.text}`), "", "هذا ملف مبدئي محسوب آلياً. راجعه مع مهندس أو ورشة مختصة قبل التصنيع والاستعمال.");
  return lines.join("\n");
}
