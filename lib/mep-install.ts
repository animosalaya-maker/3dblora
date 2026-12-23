// Installation guide for the routed electricity and water (lib/cad-mep.ts): where to chase the walls (DIN 18015-3
// installation zones), conduit and chase sizes, cable types, breakers and RCDs, voltage drop, junction boxes and
// connectors, pipe materials, fittings, drain falls, pressure test, step-by-step order of work, and how much cable
// and pipe the chosen routing saves against running every point separately from the source.
import { decodeRun, mepItems, type MepShape, type RunInfo } from "./cad-mep";

type Pt = { x: number; y: number };
const len = (pts: Pt[]) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - pts[i].x, p.y - pts[i].y), 0);
const manhattan = (a: Pt, b: Pt) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const m = (mm: number) => Math.round(mm / 100) / 10;

/** DIN 18015-3 installation zones (mm). */
export const ZONES = {
  top: { from: 150, to: 450, centre: 300, text: "منطقة أفقية علوية: 15–45 سم تحت السقف (المحور 30 سم)" },
  bottom: { from: 150, to: 450, centre: 300, text: "منطقة أفقية سفلية: 15–45 سم فوق الأرض المشطّبة (المحور 30 سم)" },
  worktop: { from: 1000, to: 1300, centre: 1150, text: "منطقة المطبخ والحمام: 100–130 سم فوق الأرض" },
  vertical: { from: 100, to: 300, centre: 150, text: "مناطق عمودية: 10–30 سم جنب حلق الباب والشباك وزوايا الغرفة (المحور 15 سم)" }
} as const;

const CONDUIT: Record<string, { d: number; chase: string }> = { "1.5": { d: 16, chase: "25×25 مم" }, "2.5": { d: 20, chase: "30×30 مم" }, "4": { d: 25, chase: "35×35 مم" }, "6": { d: 25, chase: "35×35 مم" }, "10": { d: 32, chase: "45×45 مم" } };
const RHO = 0.0178; // Ω·mm²/m, copper

export type CircuitGuide = {
  system: "light" | "power"; circuit: string; size: number; amps: number; points: number;
  cableM: number; horizontalM: number; verticalM: number; starM: number; savingPct: number;
  cable: string; conduit: number; chase: string; breaker: string; rcd: boolean; dropPct: number; boxes: number; connectors: number; warnings: string[];
};
export type PipeGuide = {
  system: "cold" | "hot" | "drain"; circuit: string; size: number; points: number; pipeM: number; starM: number; savingPct: number;
  material: string; elbows: number; tees: number; wallElbows: number; slopePct?: number; dropMm?: number; warnings: string[];
};
export type InstallGuide = { electrical: CircuitGuide[]; plumbing: PipeGuide[]; steps: { title: string; items: string[] }[]; totals: { cableM: number; cableStarM: number; pipeM: number; pipeStarM: number }; warnings: string[] };

type Run = { info: RunInfo; points: Pt[] };

export function installationGuide(shapes: MepShape[]): InstallGuide {
  const runs: Run[] = shapes.flatMap(s => { const info = decodeRun(s.text); return info && s.points.length >= 2 ? [{ info, points: s.points }] : []; });
  const byCircuit = new Map<string, Run[]>();
  for (const r of runs) { const key = r.info.system + "|" + r.info.circuit; byCircuit.set(key, [...(byCircuit.get(key) ?? []), r]); }
  const items = mepItems(shapes);
  const electrical: CircuitGuide[] = [], plumbing: PipeGuide[] = [], warnings: string[] = [];
  for (const [key, list] of byCircuit) {
    const sys = key.split("|")[0] as RunInfo["system"], info = list[0].info;
    const source = list[0].points[0];
    const horizontal = list.reduce((s, r) => s + len(r.points), 0), vertical = list.reduce((s, r) => s + r.info.vertical, 0);
    // a separate run from the source to every point along the same wall paths: point i needs everything up to it
    let prefix = 0;
    const star = list.reduce((s, r) => { prefix += len(r.points); return s + Math.max(prefix, manhattan(source, r.points[r.points.length - 1])) + r.info.vertical; }, 0);
    const total = horizontal + vertical;
    const saving = star > 0 ? Math.max(0, Math.round(100 * (1 - total / star))) : 0;
    if (sys === "light" || sys === "power") {
      const size = info.size, amps = info.amps ?? (size >= 6 ? 32 : size >= 4 ? 25 : size >= 2.5 ? 16 : 10);
      const conduit = CONDUIT[String(size)] ?? CONDUIT["2.5"];
      const lengthM = total / 1000;
      const drop = 100 * (2 * lengthM * amps * RHO / size) / 230;
      const w: string[] = [];
      if (drop > 3) w.push(`هبوط الجهد ${drop.toFixed(1)}% أكتر من 3% — كبّر الكبل لـ ${size < 2.5 ? 2.5 : size < 4 ? 4 : 6} مم² أو قسّم الدارة.`);
      const lights = list.filter(r => { const end = r.points[r.points.length - 1]; const it = items.find(i => Math.hypot(i.at.x - end.x, i.at.y - end.y) < 1); return it?.kind === "light"; }).length;
      electrical.push({
        system: sys, circuit: info.circuit, size, amps, points: list.length,
        cableM: m(total * 1.1), horizontalM: m(horizontal), verticalM: m(vertical), starM: m(star * 1.1), savingPct: saving,
        cable: `NYM-J 3×${size} مم² (H07V-U داخل البوري)`, conduit: conduit.d, chase: conduit.chase,
        breaker: `قاطع B${amps} A`, rcd: sys === "power" || info.circuit.startsWith("D"),
        dropPct: Math.round(drop * 100) / 100,
        // lighting: a ceiling junction box at every light; sockets are looped in their own boxes
        boxes: sys === "light" ? Math.max(1, lights) : 0, connectors: (sys === "light" ? Math.max(1, lights) : list.length) * 3, warnings: w
      });
    } else if (sys === "cold" || sys === "hot" || sys === "drain") {
      const corners = list.reduce((s, r) => s + Math.max(0, r.points.length - 2), 0);
      const w: string[] = [];
      let slopePct: number | undefined, dropMm: number | undefined;
      if (sys === "drain") {
        slopePct = info.size >= 100 ? 1 : 2;
        dropMm = Math.round(horizontal * slopePct / 100);
        if (info.vertical > 0 && dropMm > info.vertical) w.push(`الصرف ${info.circuit} بده فرق منسوب ${dropMm} مم وخروج الجهاز على ${info.vertical} مم — نزّل الخط بالأرض أو ارفع الجهاز.`);
        if (horizontal > 4000 && info.size < 100) w.push(`خط الصرف ${info.circuit} أطول من 4 م بقطر ${info.size} — كبّر القطر أو ضيف تهوية.`);
      }
      plumbing.push({
        system: sys, circuit: info.circuit, size: info.size, points: list.length, pipeM: m(total * 1.1), starM: m(star * 1.1), savingPct: saving,
        material: sys === "drain" ? `PVC/PP صرف Ø${info.size}` : sys === "hot" ? `PPR PN20 (حراري) Ø${info.size}` : `PPR PN20 Ø${info.size}`,
        elbows: corners + (sys === "drain" ? list.length : list.length * 2), tees: sys === "drain" ? Math.max(0, list.length - 1) : Math.max(0, list.length - 1), wallElbows: sys === "drain" ? 0 : list.length,
        slopePct, dropMm, warnings: w
      });
    }
  }
  for (const c of [...electrical, ...plumbing]) warnings.push(...c.warnings);
  const cableM = electrical.reduce((s, c) => s + c.cableM, 0), cableStarM = electrical.reduce((s, c) => s + c.starM, 0);
  const pipeM = plumbing.reduce((s, c) => s + c.pipeM, 0), pipeStarM = plumbing.reduce((s, c) => s + c.starM, 0);
  const hasWet = items.some(i => ["shower", "toilet", "washer", "sink", "dishwasher"].includes(i.kind));
  const steps = [
    {
      title: "الكهربا — قبل البخش", items: [
        "علّم مكان الطبلون والنقاط على الحيطان حسب الرسمة: المفاتيح على 105–110 سم جنب الباب من جهة المسكة، البرايز على 30 سم، برايز المطبخ فوق سطح الشغل على 115 سم.",
        `علّم خطوط البخش بس ضمن مناطق التمديد (DIN 18015-3): ${ZONES.top.text}؛ ${ZONES.bottom.text}؛ ${ZONES.vertical.text}.`,
        "الخط النازل لأي مفتاح أو بريزة بيكون عمودي تماماً فوقها أو تحتها، ممنوع بخش مايل.",
        "بالحيط الحامل: البخش الأفقي عمقه ما بيزيد عن 15–20 مم والعمودي عن 30 مم (EN 1996-1-1)، والأفضل تمرير الأفقي بالسقف أو بالأرض."
      ]
    },
    {
      title: "الكهربا — التمديد", items: [
        "بخّش بالمقص الكهربائي (مش بالشاكوش) بعرض وعمق البوري: Ø16 للإنارة (بخش 25×25 مم)، Ø20 للبرايز (30×30 مم)، Ø25 للفرن والسخان (35×35 مم).",
        "ثبّت البوري الحلزوني بالجبصين كل 50–60 سم، وعلب البرايز بمستوى وش اللياسة.",
        "الإنارة: علبة توصيل بالسقف عند كل لمبة ومنها للمفتاح؛ البرايز: توصيل من علبة لعلبة (loop-in) بدون علب وسطية.",
        "اسحب الكبل بالسلك الساحب، واترك 15–20 سم زيادة بكل علبة و50 سم بالطبلون.",
        "الوصلات بس بكلامب (WAGO 221 أو ما يعادله) جوّا العلب، ممنوع اللف بالشريط أو الوصل داخل البوري.",
        "الألوان: بني/أسود فاز، أزرق نول، أصفر-أخضر أرضي، ولا تبدّلها.",
        "كل دارة على قاطع حسب الجدول، والبرايز والحمام والمطبخ والأجهزة على قاطع تفاضلي 30 mA (RCD)."
      ]
    },
    {
      title: "الكهربا — الفحص قبل اللياسة", items: [
        "قيس العزل بين الأسلاك (≥ 1 MΩ على 500 V)، واستمرارية الأرضي لكل بريزة، وصوّر الحيطان قبل اللياسة مع المتر للأرشيف.",
        "بعد التشطيب: فحص زر الـ RCD، والقطبية، وزمن الفصل."
      ]
    },
    {
      title: "المي — التمديد", items: [
        "المي الباردة والسخنة PPR PN20 (أو PEX-AL-PEX)، والخط الرئيسي Ø25 والفروع Ø20. السخن بيبعد عن البارد 10 سم على الأقل وفوقه إذا كانوا فوق بعض.",
        "مسارات المي بالأرض أو بمنطقة التمديد السفلية، والطلعات عمودية لكل جهاز، ونهاية كل طلعة كوع حيط (نبل) مثبت بالمسافة الصح: بارد يمين وسخن يسار.",
        "اللحام الحراري بالحرارة والوقت حسب القطر (Ø20 ≈ 5 ث، Ø25 ≈ 7 ث على 260°م)، ولا تحرك الوصلة وهي سخنة.",
        "عزل الأنابيب السخنة بجورب عازل، والأنابيب بالحيط الخارجي ضد الصقيع."
      ]
    },
    {
      title: "الصرف", items: [
        "ميل الصرف 2% (2 سم بالمتر) لأقطار 40–50 مم، و1–2% للتواليت Ø100. ممنوع الكوع 90° على الأرض — استعمل كوعين 45°.",
        "كل جهاز إله سيفون (كوع مي)، وخطوط الصرف الطويلة إلها تهوية.",
        "ثبّت الأنابيب بحمّالات كل 10 مرات القطر بالخط الأفقي."
      ]
    },
    {
      title: "فحص الضغط قبل التلبيس", items: [
        "فحص المي: ضغط 1.5 مرة ضغط التشغيل وما لا يقل عن 10 بار لمدة 30 دقيقة بدون نزول (EN 806-4)، وبعدين شطف الشبكة.",
        "فحص الصرف: سد الفتحات وتعبئة بالمي ومراقبة التسريب."
      ]
    },
    ...(hasWet ? [{ title: "الحمام والمطبخ", items: ["بالحمام: مناطق الأمان حول البانيو والدوش (IEC 60364-7-701) — ما في برايز داخل المنطقة 0 و1، والإنارة فيها IPX4 على الأقل.", "عزل مائي للأرض والحيطان حول الدوش (30 سم على الحيط، 2 م ورا الدوش) قبل البلاط."] }] : [])
  ];
  return { electrical, plumbing, steps, totals: { cableM: Math.round(cableM * 10) / 10, cableStarM: Math.round(cableStarM * 10) / 10, pipeM: Math.round(pipeM * 10) / 10, pipeStarM: Math.round(pipeStarM * 10) / 10 }, warnings };
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]!));

/** The whole guide as a printable Arabic page. */
export function installationGuideHtml(shapes: MepShape[], title = "دليل تمديد الكهربا والمي"): string {
  const g = installationGuide(shapes);
  const table = (head: string[], rows: (string | number)[][]) => `<table><tr>${head.map(h => `<th>${esc(h)}</th>`).join("")}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${esc(String(c))}</td>`).join("")}</tr>`).join("")}</table>`;
  const sys = (s: string) => ({ light: "إنارة", power: "برايز وأجهزة", cold: "مي باردة", hot: "مي سخنة", drain: "صرف" } as Record<string, string>)[s] ?? s;
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:sans-serif;margin:18px;color:#111}table{border-collapse:collapse;width:100%;margin:8px 0 16px;font-size:12px}td,th{border:1px solid #999;padding:4px 6px;text-align:start}th{background:#f1ede4}h2{margin:18px 0 6px}.save{background:#e9f6ec;border:1px solid #9ccfa8;padding:8px 10px;border-radius:6px}.warn{background:#fdecea;border:1px solid #f0a8a0;padding:8px 10px;border-radius:6px}ol li{margin:4px 0}</style></head><body>
<h1>${esc(title)}</h1>
<p class="save">الاختصار: كبل ${g.totals.cableM} م بدل ${g.totals.cableStarM} م لو انمدّت كل نقطة لحالها من الطبلون، ومي وصرف ${g.totals.pipeM} م بدل ${g.totals.pipeStarM} م (الأطوال مع الطلعات و10% هدر؛ المقارنة تقديرية).</p>
${g.warnings.length ? `<div class="warn"><b>تنبيهات:</b><ul>${g.warnings.map(w => `<li>${esc(w)}</li>`).join("")}</ul></div>` : ""}
<h2>مناطق البخش (DIN 18015-3)</h2><ul>${Object.values(ZONES).map(z => `<li>${esc(z.text)}</li>`).join("")}</ul>
<h2>دارات الكهربا</h2>${table(["الدارة", "النوع", "النقاط", "الكبل", "الطول م", "منها أفقي / عمودي", "البوري", "البخش", "القاطع", "RCD 30mA", "هبوط الجهد", "علب / كلامب", "التوفير"], g.electrical.map(c => [c.circuit, sys(c.system), c.points, c.cable, c.cableM, `${c.horizontalM} / ${c.verticalM}`, "Ø" + c.conduit, c.chase, c.breaker, c.rcd ? "نعم" : "—", c.dropPct + "%", `${c.boxes} / ${c.connectors}`, c.savingPct + "%"]))}
<h2>المي والصرف</h2>${table(["الخط", "النوع", "النقاط", "الأنبوب", "الطول م", "أكواع", "T", "نبل حيط", "الميل", "فرق المنسوب", "التوفير"], g.plumbing.map(c => [c.circuit, sys(c.system), c.points, c.material, c.pipeM, c.elbows, c.tees, c.wallElbows, c.slopePct !== undefined ? c.slopePct + "%" : "—", c.dropMm !== undefined ? c.dropMm + " مم" : "—", c.savingPct + "%"]))}
${g.steps.map(s => `<h2>${esc(s.title)}</h2><ol>${s.items.map(i => `<li>${esc(i)}</li>`).join("")}</ol>`).join("")}
<p style="color:#666;font-size:12px">الدليل مبني على المواصفات المذكورة وعلى التمديد المرسوم بالموقع. القرار النهائي وتطبيق كود البلد المحلي على المهندس والفني المرخّص.</p></body></html>`;
}

/** One-line saving note for the quantities panel. */
export function savingNote(shapes: MepShape[]): string {
  const t = installationGuide(shapes).totals;
  if (!t.cableM && !t.pipeM) return "";
  const pct = (a: number, b: number) => b > 0 ? Math.max(0, Math.round(100 * (1 - a / b))) : 0;
  return `الاختصار: كبل ${t.cableM} م بدل ${t.cableStarM} م (توفير ${pct(t.cableM, t.cableStarM)}%)، ومواسير ${t.pipeM} م بدل ${t.pipeStarM} م (توفير ${pct(t.pipeM, t.pipeStarM)}%).`;
}

