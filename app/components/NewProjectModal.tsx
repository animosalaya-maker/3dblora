"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Armchair, Box, Cog, Cpu, DoorOpen, Home, Search, Sofa, Sparkles, WandSparkles, X } from "lucide-react";
import { AREA_LABELS, type ProjectArea } from "@/lib/project-area";
import { FACADE_PRESETS, defaultFacade, facadeSolids } from "@/lib/joinery";

type Tile = { id: string; group: string; label: string; hint: string; icon: React.ReactNode; create: (name: string) => { body: Record<string, unknown>; open: (id: string) => string } };

const furniture = (category: string, label: string, hint: string, icon: React.ReactNode): Tile => ({
  id: "f-" + category, group: "أثاث وخزائن", label, hint, icon,
  create: name => ({ body: { name, category }, open: id => (["table", "chair", "bed", "shelf"].includes(category) ? "/editor/furniture" : "/editor") + "?project=" + encodeURIComponent(id) })
});
const engineering = (kind: string, label: string, hint: string, icon: React.ReactNode, dimensions: { width: number; height: number; depth: number }): Tile => ({
  id: "e-" + kind, group: "أو ابدأ من فاضي", label, hint, icon,
  create: name => ({ body: { name, category: kind, model: { schemaVersion: 1, domain: "engineering", kind, units: "mm", productName: name, dimensions, customParts: [], notes: "", area: "general" } }, open: id => "/engineering/workspace?project=" + encodeURIComponent(id) })
});

const blank = (area: ProjectArea, name: string, extra: Record<string, unknown> = {}) => ({ schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: name, dimensions: { width: 300, height: 300, depth: 300 }, customParts: [], notes: "", area, ...extra });

// Two areas only. General design starts from a description (the assistant builds it) or from a blank part;
// architecture and furniture keeps the room, furniture and door/window starts. Old project types still open.
const TILES: Tile[] = [
  engineering("custom-product", "منتج من الصفر", "ارسم وصمّم أي شي", <Sparkles size={22}/>, { width: 300, height: 300, depth: 300 }),
  engineering("mechanical", "قطعة ميكانيكية", "محاور وقواعد وثقوب", <Cog size={22}/>, { width: 100, height: 100, depth: 100 }),
  engineering("electronics", "بورد إلكتروني", "PCB وقطع وتوصيلات", <Cpu size={22}/>, { width: 100, height: 2, depth: 80 }),
  {
    id: "a-plan", group: "عمارة وبناء", label: "مخطط بيت أو مبنى", hint: "جدران وأبواب وكهرباء ومي وتدفئة", icon: <Home size={22}/>,
    create: name => ({ body: { name, category: "custom-product", model: blank("architecture", name, { dimensions: { width: 10000, height: 3000, depth: 8000 } }) }, open: id => "/engineering/workspace?mode=draft&project=" + encodeURIComponent(id) })
  },
  furniture("wardrobe", "خزانة ملابس", "قص ألواح ومفصلات وأدراج", <Box size={22}/>),
  furniture("kitchen", "مطبخ", "خزائن علوية وسفلية", <Box size={22}/>),
  furniture("bedroom", "غرفة نوم", "تخت وخزانة وكومودينو", <Sofa size={22}/>),
  furniture("desk", "مكتب", "طاولة مكتب وأدراج", <Box size={22}/>),
  furniture("cabinet", "خزانة / وحدة", "أي وحدة بالمقاس", <Box size={22}/>),
  furniture("table", "طاولة", "طاولة بالمقاس", <Box size={22}/>),
  furniture("chair", "كرسي", "كرسي خشب", <Armchair size={22}/>),
  furniture("shelf", "رف", "رفوف حائط", <Box size={22}/>),
  // doors, windows and shopfronts in aluminium / PVC, with cut lists and glass sizes
  ...FACADE_PRESETS.map((p): Tile => ({
    id: "f-" + p.id, group: "أبواب وشبابيك وواجهات (ألمنيوم و PVC)", label: p.label.split(":")[0], hint: p.label.includes(":") ? p.label.split(":")[1].trim() : "قائمة تقطيع وبلور وإكسسوار", icon: <DoorOpen size={22}/>,
    create: name => ({ body: { name, category: "custom-product", model: blank("architecture", name, { dimensions: { width: 3000, height: 2800, depth: 100 }, solids: facadeSolids(p.id.startsWith("shop") ? defaultFacade(p.id, 3000, 2800, "alu45") : p.id === "door" ? defaultFacade(p.id, 1000, 2200, "alu60") : p.id === "slide" ? defaultFacade(p.id, 2400, 2200, "aluslide") : defaultFacade(p.id, 1400, 1500, "pvc70"), "J1-") }) }, open: id => "/engineering/workspace?mode=solid&project=" + encodeURIComponent(id) })
  }))
];
const tileArea = (t: Tile): ProjectArea => t.id.startsWith("e-") ? "general" : "architecture";

/** One place to start any project: general design (describe it, or start blank) or architecture and furniture. */
export function NewProjectModal({ onClose, initialArea = "general" }: { onClose: () => void; initialArea?: ProjectArea }) {
  const router = useRouter();
  const [area, setArea] = useState<ProjectArea>(initialArea);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Tile | null>(null);
  const [describe, setDescribe] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const shown = useMemo(() => TILES.filter(t => tileArea(t) === area && (!query.trim() || (t.label + " " + t.hint + " " + t.group).includes(query.trim()))), [query, area]);
  const groups = [...new Set(shown.map(t => t.group))];
  const fromDescription = area === "general" && !picked && describe.trim().length > 0;

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (busy || (!picked && !fromDescription)) return;
    setBusy(true); setError("");
    const text = describe.trim().slice(0, 2000);
    const finalName = name.trim() || (picked ? picked.label : text.slice(0, 60));
    // a description opens an empty design in Solid mode and hands the description to the assistant
    const { body, open } = picked ? picked.create(finalName) : {
      body: { name: finalName, category: "custom-product", model: blank("general", finalName) },
      open: (id: string) => "/engineering/workspace?mode=solid&project=" + encodeURIComponent(id) + "&ask=" + encodeURIComponent(text)
    };
    try {
      const response = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر إنشاء المشروع.");
      router.push(open(data.project.id));
    } catch (e) { setError(e instanceof Error ? e.message : "تعذر إنشاء المشروع."); setBusy(false); }
  }

  return <div className="modal-backdrop" onClick={onClose}>
    <form className="np-modal" onSubmit={create} onClick={e => e.stopPropagation()} aria-label="مشروع جديد">
      <header><div><h2>مشروع جديد</h2><p>قسمين: تصميم عام لأي آلة أو قطعة أو جهاز، وعمارة وموبيليا.</p></div><button type="button" className="np-close" onClick={onClose} aria-label="إغلاق"><X size={18}/></button></header>
      <div className="np-areas" role="tablist" aria-label="قسم المشروع">
        {(["general", "architecture"] as ProjectArea[]).map(a => <button type="button" role="tab" key={a} aria-selected={area === a} className={area === a ? "on" : ""} onClick={() => { setArea(a); setPicked(null); setQuery(""); }}>{AREA_LABELS[a]}</button>)}
      </div>
      {area === "general" && <label className="np-describe"><span><WandSparkles size={16}/> اوصف شو بدك تصمم، والمساعد بيبنيه قطعة قطعة</span>
        <textarea value={describe} onChange={e => { setDescribe(e.target.value); if (e.target.value.trim()) setPicked(null); }} maxLength={2000} rows={3} aria-label="وصف التصميم"
          placeholder="مثلاً: بدي مكبس حراري لفحمات فرامل السيارة، مقاس الفحمة 13×5 سم، والقالب بيتبدل"/></label>}
      {area === "architecture" && <label className="np-search"><Search size={16}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="ابحث: مطبخ، شباك، بيت…" aria-label="بحث عن نوع المشروع"/></label>}
      <div className="np-groups">
        {groups.map(g => <section key={g}><h3>{g}</h3><div className="np-grid">
          {shown.filter(t => t.group === g).map(t => <button type="button" key={t.id} className={"np-tile" + (picked?.id === t.id ? " on" : "")} aria-pressed={picked?.id === t.id} onClick={() => { setPicked(picked?.id === t.id ? null : t); }}>
            <span className="np-icon">{t.icon}</span><b>{t.label}</b><small>{t.hint}</small></button>)}
        </div></section>)}
        {!shown.length && <p className="np-empty">ما في نتائج.</p>}
      </div>
      <footer>
        <input value={name} onChange={e => setName(e.target.value)} maxLength={120} placeholder={picked ? "اسم المشروع (اختياري): " + picked.label : fromDescription ? "اسم المشروع (اختياري)" : area === "general" ? "اكتب الوصف أو اختر بداية فاضية" : "اختر نوع المشروع أولاً"} aria-label="اسم المشروع" disabled={!picked && !fromDescription}/>
        {error && <span className="np-error" role="alert">{error}</span>}
        <button className="primary-button" type="submit" disabled={(!picked && !fromDescription) || busy}>{busy ? "جارٍ الإنشاء…" : fromDescription ? "صمّم من الوصف" : "إنشاء وفتح"}</button>
      </footer>
    </form>
  </div>;
}
