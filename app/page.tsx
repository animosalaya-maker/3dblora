"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Box, ChevronDown, Clock3, FilePlus2, FolderOpen,
  Globe2, LayoutDashboard, Plus, Search, Sparkles,
  WandSparkles, LogOut, ShieldCheck, Trash2, Cpu, Cog, Bike, Armchair, CupSoda, Gauge, UserCog, BookOpen } from "lucide-react";

type Project = {
  id: string; name: string; category: string; status: string;
  model: Record<string, unknown>; createdAt: string; updatedAt: string;
  role?: "OWNER" | "EDITOR" | "REVIEWER" | "VIEWER"; ownerName?: string | null;
};
const sharedRoleLabels: Record<string, string> = { EDITOR: "محرر", REVIEWER: "مراجع", VIEWER: "مشاهد" };
type User = { id: string; email: string; displayName: string | null; role: string };

function projectDimensionsLabel(model: Record<string, unknown>): string {
  const furniture = typeof model.furniture === "object" && model.furniture !== null
    ? model.furniture as Record<string, unknown>
    : model;
  const kind = furniture.kind;
  if (["table", "chair", "bed", "shelf"].includes(String(kind))) {
    const width = furniture.widthMm;
    const depth = kind === "bed" ? furniture.lengthMm : furniture.depthMm;
    const height = kind === "bed"
      ? Number(furniture.headboardHeightMm) + Number(furniture.platformHeightMm)
      : furniture.heightMm;
    if ([width, depth, height].every((value) => typeof value === "number" && Number.isFinite(value) && value > 0)) {
      return [width, depth, height].map((value) => (value as number).toLocaleString("en-US")).join(" × ") + " mm";
    }
  }
  const nested = typeof model.dimensions === "object" && model.dimensions !== null
    ? model.dimensions as Record<string, unknown>
    : model;
  const width = nested.width;
  const height = nested.height;
  const depth = nested.depth;
  if (![width, height, depth].every((value) => typeof value === "number" && Number.isFinite(value) && value > 0)) {
    return "افتح المشروع لمتابعة التصميم";
  }
  return [width, height, depth].map((value) => (value as number).toLocaleString("en-US")).join(" × ") + " mm";
}

const categoryNames: Record<string, string> = {
  table: "طاولة", chair: "كرسي", bed: "سرير", shelf: "رف",
  wardrobe: "خزائن", kitchen: "مطابخ", bedroom: "غرف نوم", desk: "مكاتب", cabinet: "خزائن ووحدات", electronics: "تصميم إلكتروني", wheelchair: "كرسي متحرك", mechanical: "قطع ميكانيكية", "hydraulic-seat": "مقعد هيدروليكي", bicycle: "دراجة هوائية", scooter: "سكوتر", cup: "أكواب وأواني", "bus-model": "موديل باص", caravan: "كرفان", "electric-heater": "صوبة كهربائية", microwave: "ميكروويف", "custom-product": "منتج مخصص"
};

function projectEditorHref(project: Pick<Project, "id" | "category">): string {
  const engineeringCategories = ["electronics", "wheelchair", "mechanical", "hydraulic-seat", "bicycle", "scooter", "cup", "bus-model", "caravan", "electric-heater", "microwave", "custom-product"];
  const furnitureCategories = ["table", "chair", "bed", "shelf"];
  const editorPath = engineeringCategories.includes(project.category)
    ? "/engineering/workspace"
    : furnitureCategories.includes(project.category) ? "/editor/furniture" : "/editor";
  return editorPath + "?project=" + encodeURIComponent(project.id);
}

function ProjectArtwork({ category }: { category: string }) {
  const isEngineering = ["electronics", "wheelchair", "mechanical", "hydraulic-seat", "bicycle", "scooter", "cup", "bus-model", "caravan", "electric-heater", "microwave", "custom-product"].includes(category);
  if (!isEngineering) {
    return <div className="cabinet-illustration"><div className="cabinet-top"/><div className="cabinet-body"><i/><i/><i/></div><div className="cabinet-base"/></div>;
  }
  const Icon = category === "electronics" ? Cpu
    : category === "wheelchair" ? Armchair
    : category === "mechanical" ? Cog
    : category === "bicycle" ? Bike
    : category === "cup" ? CupSoda
    : Gauge;
  return <div className="project-engineering-artwork"><Icon size={58} strokeWidth={1.25}/><small>ENGINEERING MODEL</small></div>;
}

export default function Home() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [category, setCategory] = useState("wardrobe");
  const [projects, setProjects] = useState<Project[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Project | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingProjectId, setDeletingProjectId] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const meResponse = await fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" });
      if (!meResponse.ok) {
        router.replace("/login");
        return;
      }
      const me = await meResponse.json();
      setUser(me.user);
      const response = await fetch("/api/projects", { credentials: "same-origin", cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر تحميل المشاريع.");
      setProjects(data.projects || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "حدث خطأ أثناء تحميل مساحة العمل.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { void loadWorkspace(); }, [loadWorkspace]);

  async function createProject(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreating(true);
    setError("");
    try {
      const response = await fetch("/api/projects", {
        method: "POST", headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ name: projectName, category })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر إنشاء المشروع.");
      router.push("/editor?project=" + encodeURIComponent(data.project.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر إنشاء المشروع.");
      setCreating(false);
    }
  }

  async function deleteProject() {
    if (!deleteTarget || deleteConfirmText.trim() !== deleteTarget.name.trim() || deletingProjectId) return;
    setDeletingProjectId(deleteTarget.id);
    setError("");
    try {
      const response = await fetch("/api/projects/" + encodeURIComponent(deleteTarget.id), { method: "DELETE", credentials: "same-origin" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر حذف المشروع.");
      setProjects((current) => current.filter((project) => project.id !== deleteTarget.id));
      setDeleteTarget(null);
      setDeleteConfirmText("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذر حذف المشروع.");
    } finally {
      setDeletingProjectId(null);
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
    router.replace("/login");
    router.refresh();
  }

  const filtered = useMemo(() => projects.filter((project) =>
    project.name.toLowerCase().includes(query.toLowerCase()) ||
    (categoryNames[project.category] || project.category).includes(query)
  ), [projects, query]);
  const inProgress = projects.filter((project) => project.status !== "ARCHIVED").length;

  return (
    <main className="studio-shell">
      <aside className="sidebar">
        <Link className="brand" href="/"><span className="brand-mark"><img className="brand-logo" src="/brand/blora-cad-logo-64.png" alt="" width={36} height={36}/></span><span><b>BLORA CAD</b><small>DESIGN STUDIO</small></span></Link>
        <div className="workspace-label">مساحة العمل <ChevronDown size={15} /></div>
        <nav>
          <Link className="nav-link active" href="/"><LayoutDashboard size={18}/> لوحة التحكم</Link>
          <a className="nav-link" href="#projects"><FolderOpen size={18}/> مشاريعي</a>
          <Link className="nav-link" href="/engineering"><Box size={18}/> الهندسة العامة</Link>
          <Link className="nav-link" href="/library"><BookOpen size={18}/> المكتبة الهندسية</Link>
          <a className="nav-link" href="#assistant"><WandSparkles size={18}/> مساعد التصميم <span className="nav-tag">AI</span></a>
          {user?.role === "ADMIN" && <Link className="nav-link" href="/admin"><ShieldCheck size={18}/> لوحة الإدارة</Link>}
          <Link className="nav-link" href="/account"><UserCog size={18}/> حسابي</Link>
        </nav>
        <div className="sidebar-bottom">
          <div className="profile-card"><div className="avatar">{(user?.displayName || user?.email || "B").slice(0,1).toUpperCase()}</div><div><b>{user?.displayName || "مساحة العمل"}</b><small>{user?.email || "BLORA CAD"}</small></div><button className="logout-button" onClick={logout} aria-label="تسجيل الخروج"><LogOut size={15}/></button></div>
        </div>
      </aside>

      <section className="main-area">
        <header className="topbar">
          <div className="breadcrumbs">مساحة العمل <span>/</span> <b>لوحة التحكم</b></div>
          <div className="top-actions">
            <span className="language-button" aria-label="لغة الواجهة الحالية"><Globe2 size={16}/>العربية</span>
            <div className="avatar small">{(user?.displayName || user?.email || "B").slice(0,1).toUpperCase()}</div>
          </div>
        </header>

        <div className="content">
          <section className="welcome-row">
            <div><div className="eyebrow"><span/> مساحة التصميم الخاصة بك</div><h1>أهلاً بك في <em>BLORA CAD</em></h1><p>حوّل أفكارك إلى تصاميم أثاث دقيقة وجاهزة للتنفيذ.</p></div>
            <button className="primary-button" onClick={() => setShowNew(true)}><Plus size={18}/> مشروع جديد</button>
          </section>

          {error && <div className="workspace-error" role="alert">{error}</div>}
          <section className="stats-grid">
            <article className="stat-card"><div className="stat-icon gold"><FolderOpen size={19}/></div><span>إجمالي المشاريع</span><strong>{loading ? "—" : projects.length.toLocaleString("en-US")}</strong><small>مشاريع محفوظة</small></article>
            <article className="stat-card"><div className="stat-icon"><Box size={19}/></div><span>المشاريع قيد العمل</span><strong>{loading ? "—" : inProgress.toLocaleString("en-US")}</strong><small>مشاريع غير مؤرشفة</small></article>
            <article className="stat-card"><div className="stat-icon"><Clock3 size={19}/></div><span>آخر نشاط</span><strong className="stat-word">{loading ? "..." : projects.length ? new Date(projects[0].updatedAt).toLocaleDateString("en-US") : "—"}</strong><small>آخر تعديل محفوظ</small></article>
          </section>

          <section className="section-heading" id="projects"><div><h2>مشاريعك</h2><p>تابع أعمالك وافتح التصميم للمتابعة.</p></div><div className="project-tools"><label className="search-box"><Search size={17}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث عن مشروع..."/></label></div></section>

          <section className="project-grid">
            {loading && <div className="empty-state">جارٍ تحميل مشاريعك...</div>}
            {!loading && filtered.map((project, index) => <article className="project-card" key={project.id}><Link className={"project-preview " + ["sand","olive","slate"][index % 3]} href={projectEditorHref(project)}><ProjectArtwork category={project.category}/><span className="project-kind">{categoryNames[project.category] || project.category}</span></Link><div className="project-info"><div className="project-title"><h3>{project.name}</h3><div className="project-card-actions"><Link className="more-button" href={projectEditorHref(project)} aria-label="فتح المشروع">↗</Link>{(project.role??"OWNER")==="OWNER"&&<button type="button" className="project-delete-button" aria-label={"حذف "+project.name} title="حذف المشروع" onClick={()=>{setDeleteTarget(project);setDeleteConfirmText("");}}><Trash2 size={15}/></button>}</div></div><p>{projectDimensionsLabel(project.model || {})}</p><div className="project-meta"><span>{project.status === "ACTIVE" ? "نشط" : project.status === "ARCHIVED" ? "مؤرشف" : "مسودة"}</span>{project.role&&project.role!=="OWNER"&&<span className="project-shared-badge" title={project.ownerName?"مشترك من "+project.ownerName:"مشروع مشترك"}>مشترك · {sharedRoleLabels[project.role]}</span>}<small>آخر تعديل: {new Date(project.updatedAt).toLocaleDateString("en-US")}</small></div></div></article>)}
            {!loading && filtered.length === 0 && <div className="empty-state">لا توجد مشاريع بعد. أنشئ أول مشروع لتبدأ التصميم.</div>}
          </section>

          <section className="assistant-banner" id="assistant"><div className="assistant-symbol"><Sparkles size={24}/></div><div><span className="eyebrow">BLORA CAD AI</span><h2>خلّي مساعد التصميم يبدأ معك</h2><p>مساعد التصميم الذكي سيتم ربطه بمحرك النمذجة في المرحلة القادمة.</p></div><button onClick={() => setShowNew(true)}>ابدأ التصميم <WandSparkles size={17}/></button></section>
          <footer>© 2026 BLORA CAD <span>صُمّم للدقة والإبداع</span></footer>
        </div>
      </section>

      {deleteTarget && <div className="modal-backdrop project-delete-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !deletingProjectId) setDeleteTarget(null); }}><section className="project-delete-modal" role="alertdialog" aria-modal="true" aria-labelledby="dashboard-delete-title" aria-describedby="dashboard-delete-description"><div className="project-delete-icon"><Trash2 size={21}/></div><h2 id="dashboard-delete-title">حذف المشروع</h2><p id="dashboard-delete-description">سيتم حذف <strong>{deleteTarget.name}</strong> مع سجل نسخه المحفوظة. لا يمكن التراجع عن هذه العملية.</p><label>اكتب اسم المشروع للتأكيد<input autoFocus value={deleteConfirmText} onChange={(event)=>setDeleteConfirmText(event.target.value)} placeholder={deleteTarget.name} disabled={deletingProjectId!==null}/></label><div className="project-delete-actions"><button type="button" onClick={()=>setDeleteTarget(null)} disabled={deletingProjectId!==null}>إلغاء</button><button type="button" onClick={()=>void deleteProject()} disabled={deletingProjectId!==null||deleteConfirmText.trim()!==deleteTarget.name.trim()}>{deletingProjectId===deleteTarget.id?"جارٍ الحذف...":"تأكيد الحذف"}</button></div></section></div>}
      {showNew && <div className="modal-backdrop" onClick={() => setShowNew(false)}><form className="new-project-modal" onSubmit={createProject} onClick={(e) => e.stopPropagation()}><button type="button" className="modal-close" onClick={() => setShowNew(false)}>×</button><div className="stat-icon gold"><FilePlus2 size={21}/></div><h2>ابدأ مشروعاً جديداً</h2><p>أدخل اسم المشروع واختر نوع الأثاث.</p><label className="new-project-field">اسم المشروع<input value={projectName} onChange={e=>setProjectName(e.target.value)} required minLength={1} maxLength={120} placeholder="مثلاً: خزانة غرفة النوم"/></label><label className="new-project-field">نوع المشروع<select value={category} onChange={e=>setCategory(e.target.value)}><option value="wardrobe">خزانة ملابس</option><option value="kitchen">مطبخ</option><option value="bedroom">غرفة نوم</option><option value="desk">مكتب</option><option value="cabinet">خزانة / وحدة</option></select></label>{error && <p className="modal-error">{error}</p>}<button className="primary-button full" type="submit" disabled={creating}>{creating ? "جارٍ إنشاء المشروع..." : "إنشاء وفتح المحرر"}</button></form></div>}
    </main>
  );
}
