"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Armchair, Bike, Box, Bus, Cog, Cpu, CupSoda, DoorOpen, Factory, Flame, Gauge, Microwave, Search, Sofa, Sparkles, Wrench, X } from "lucide-react";
import { DEVICE_TEMPLATES, buildDeviceTemplate } from "@/lib/device-templates";
import { MACHINE_TEMPLATES } from "@/lib/machine-generator";
import { FACADE_PRESETS, defaultFacade, facadeSolids } from "@/lib/joinery";

type Tile = { id: string; group: string; label: string; hint: string; icon: React.ReactNode; create: (name: string) => { body: Record<string, unknown>; open: (id: string) => string } };

const furniture = (category: string, label: string, hint: string, icon: React.ReactNode): Tile => ({
  id: "f-" + category, group: "أثاث وخزائن", label, hint, icon,
  create: name => ({ body: { name, category }, open: id => (["table", "chair", "bed", "shelf"].includes(category) ? "/editor/furniture" : "/editor") + "?project=" + encodeURIComponent(id) })
});
const engineering = (kind: string, label: string, hint: string, icon: React.ReactNode, dimensions: { width: number; height: number; depth: number }): Tile => ({
  id: "e-" + kind, group: "هندسة ومنتجات", label, hint, icon,
  create: name => ({ body: { name, category: kind, model: { schemaVersion: 1, domain: "engineering", kind, units: "mm", productName: name, dimensions, customParts: [], notes: "" } }, open: id => "/engineering/workspace?project=" + encodeURIComponent(id) })
});

const TILES: Tile[] = [
  furniture("wardrobe", "خزانة ملابس", "قص ألواح ومفصلات وأدراج", <Box size={22}/>),
  furniture("kitchen", "مطبخ", "خزائن علوية وسفلية", <Box size={22}/>),
  furniture("bedroom", "غرفة نوم", "تخت وخزانة وكومودينو", <Sofa size={22}/>),
  furniture("desk", "مكتب", "طاولة مكتب وأدراج", <Box size={22}/>),
  furniture("cabinet", "خزانة / وحدة", "أي وحدة بالمقاس", <Box size={22}/>),
  furniture("table", "طاولة", "طاولة بالمقاس", <Box size={22}/>),
  furniture("chair", "كرسي", "كرسي خشب", <Armchair size={22}/>),
  furniture("shelf", "رف", "رفوف حائط", <Box size={22}/>),
  engineering("custom-product", "منتج من الصفر", "ارسم وصمّم أي شي", <Sparkles size={22}/>, { width: 300, height: 300, depth: 300 }),
  engineering("mechanical", "قطعة ميكانيكية", "محاور وقواعد وثقوب", <Cog size={22}/>, { width: 100, height: 100, depth: 100 }),
  engineering("electronics", "بورد إلكتروني", "PCB وقطع وتوصيلات", <Cpu size={22}/>, { width: 100, height: 2, depth: 80 }),
  engineering("wheelchair", "كرسي متحرك", "عجلات ومقعد", <Armchair size={22}/>, { width: 650, height: 950, depth: 1050 }),
  engineering("bicycle", "دراجة هوائية", "هيكل وعجلات", <Bike size={22}/>, { width: 600, height: 1050, depth: 1700 }),
  engineering("scooter", "سكوتر", "كهربائي أو عادي", <Bike size={22}/>, { width: 450, height: 1100, depth: 1200 }),
  engineering("bus-model", "باص", "ركاب ومقاعد وأبواب", <Bus size={22}/>, { width: 2500, height: 3200, depth: 12000 }),
  engineering("caravan", "كرفان", "نوم ومي وطاقة شمسية", <Bus size={22}/>, { width: 2300, height: 2800, depth: 7000 }),
  engineering("electric-heater", "صوبة كهربائية", "قدرة ومستويات", <Flame size={22}/>, { width: 450, height: 650, depth: 250 }),
  engineering("microwave", "ميكروويف", "قدرة وسعة", <Microwave size={22}/>, { width: 500, height: 300, depth: 400 }),
  engineering("cup", "كاسة وأواني", "سعة وسماكة", <CupSoda size={22}/>, { width: 85, height: 110, depth: 85 }),
  engineering("hydraulic-seat", "مقعد هيدروليكي", "رفع للمركبات", <Gauge size={22}/>, { width: 650, height: 1100, depth: 900 }),
  // doors, windows and shopfronts in aluminium / PVC, with cut lists and glass sizes
  ...FACADE_PRESETS.map((p): Tile => ({
    id: "f-" + p.id, group: "أبواب وشبابيك وواجهات (ألمنيوم و PVC)", label: p.label.split(":")[0], hint: p.label.includes(":") ? p.label.split(":")[1].trim() : "قائمة تقطيع وبلور وإكسسوار", icon: <DoorOpen size={22}/>,
    create: name => ({ body: { name, category: "custom-product", model: { schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: name, dimensions: { width: 3000, height: 2800, depth: 100 }, customParts: [], notes: "", solids: facadeSolids(p.id.startsWith("shop") ? defaultFacade(p.id, 3000, 2800, "alu45") : p.id === "door" ? defaultFacade(p.id, 1000, 2200, "alu60") : p.id === "slide" ? defaultFacade(p.id, 2400, 2200, "aluslide") : defaultFacade(p.id, 1400, 1500, "pvc70"), "J1-") } }, open: id => "/engineering/workspace?mode=solid&project=" + encodeURIComponent(id) })
  })),
  // industrial machines: designed here, then handed to a machine builder with the production package
  ...MACHINE_TEMPLATES.filter(t => t.id.startsWith("machine-")).map((t): Tile => ({
    id: "m-" + t.id, group: "آلات ومكائن تصنيع", label: t.label.split("(")[0].trim(), hint: t.label.includes("(") ? t.label.slice(t.label.indexOf("(") + 1).replace(/\)$/, "") : "كل القطع والحركة وملف التصنيع", icon: <Factory size={22}/>,
    create: name => ({ body: { name, category: "custom-product", model: { schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: name, dimensions: { width: 300, height: 300, depth: 300 }, customParts: [], notes: "", solids: buildDeviceTemplate(t.id, {}, "m") } }, open: id => "/engineering/workspace?mode=solid&project=" + encodeURIComponent(id) })
  })),
  // ready-made machines open straight in Solid mode with all their parts
  ...DEVICE_TEMPLATES.map((t): Tile => ({
    id: "d-" + t.id, group: "أجهزة جاهزة بقطعها", label: t.label.split("(")[0].trim(), hint: t.label.includes("(") ? t.label.slice(t.label.indexOf("(") + 1).replace(/\)$/, "") : "جاهز وقابل للتعديل", icon: <Wrench size={22}/>,
    create: name => ({ body: { name, category: "custom-product", model: { schemaVersion: 1, domain: "engineering", kind: "custom-product", units: "mm", productName: name, dimensions: { width: 300, height: 300, depth: 300 }, customParts: [], notes: "", solids: buildDeviceTemplate(t.id, {}, t.id.slice(0, 6)) } }, open: id => "/engineering/workspace?mode=solid&project=" + encodeURIComponent(id) })
  }))
];

/** One place to start any project: pick a tile, name it, and it opens in the right editor. */
export function NewProjectModal({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Tile | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const shown = useMemo(() => TILES.filter(t => !query.trim() || (t.label + " " + t.hint + " " + t.group).includes(query.trim())), [query]);
  const groups = [...new Set(shown.map(t => t.group))];

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (!picked || busy) return;
    setBusy(true); setError("");
    const finalName = name.trim() || picked.label;
    const { body, open } = picked.create(finalName);
    try {
      const response = await fetch("/api/projects", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر إنشاء المشروع.");
      router.push(open(data.project.id));
    } catch (e) { setError(e instanceof Error ? e.message : "تعذر إنشاء المشروع."); setBusy(false); }
  }

  return <div className="modal-backdrop" onClick={onClose}>
    <form className="np-modal" onSubmit={create} onClick={e => e.stopPropagation()} aria-label="مشروع جديد">
      <header><div><h2>مشروع جديد</h2><p>اختر شو بدك تصمم، وسمّيه، وبيفتح عالمحرر المناسب.</p></div><button type="button" className="np-close" onClick={onClose} aria-label="إغلاق"><X size={18}/></button></header>
      <label className="np-search"><Search size={16}/><input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="ابحث: مطبخ، محرك، دراجة…" aria-label="بحث عن نوع المشروع"/></label>
      <div className="np-groups">
        {groups.map(g => <section key={g}><h3>{g}</h3><div className="np-grid">
          {shown.filter(t => t.group === g).map(t => <button type="button" key={t.id} className={"np-tile" + (picked?.id === t.id ? " on" : "")} aria-pressed={picked?.id === t.id} onClick={() => { setPicked(t); if (!name.trim()) setName(""); }}>
            <span className="np-icon">{t.icon}</span><b>{t.label}</b><small>{t.hint}</small></button>)}
        </div></section>)}
        {!shown.length && <p className="np-empty">ما في نتائج. جرّب «منتج من الصفر».</p>}
      </div>
      <footer>
        <input value={name} onChange={e => setName(e.target.value)} maxLength={120} placeholder={picked ? "اسم المشروع (اختياري): " + picked.label : "اختر نوع المشروع أولاً"} aria-label="اسم المشروع" disabled={!picked}/>
        {error && <span className="np-error" role="alert">{error}</span>}
        <button className="primary-button" type="submit" disabled={!picked || busy}>{busy ? "جارٍ الإنشاء…" : "إنشاء وفتح"}</button>
      </footer>
    </form>
  </div>;
}
