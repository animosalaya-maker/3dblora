"use client";

import { useState } from "react";
import {
  Box, ChevronDown, CircleHelp, Clock3, FilePlus2, FolderOpen,
  Globe2, LayoutDashboard, Plus, Search, Settings2, Sparkles,
  Users, WandSparkles
} from "lucide-react";

const projects = [
  { name: "خزانة ملابس رئيسية", type: "خزائن", dimensions: "240 × 220 × 60 cm", updated: "اليوم", status: "قيد التصميم", color: "sand" },
  { name: "مطبخ مودرن — L Shape", type: "مطابخ", dimensions: "360 × 240 cm", updated: "أمس", status: "مسودة", color: "olive" },
  { name: "وحدة تلفاز معلّقة", type: "غرف معيشة", dimensions: "220 × 45 × 38 cm", updated: "قبل 3 أيام", status: "جاهز للمراجعة", color: "slate" }
];

export default function Home() {
  const [language, setLanguage] = useState("العربية");
  const [query, setQuery] = useState("");
  const [showNew, setShowNew] = useState(false);
  const filtered = projects.filter((project) => project.name.includes(query) || project.type.includes(query));

  return (
    <main className="studio-shell">
      <aside className="sidebar">
        <a className="brand" href="#"><span className="brand-mark">B</span><span><b>BELORA</b><small>DESIGN STUDIO</small></span></a>
        <div className="workspace-label">مساحة العمل <ChevronDown size={15} /></div>
        <nav>
          <a className="nav-link active" href="#"><LayoutDashboard size={18}/> لوحة التحكم</a>
          <a className="nav-link" href="#projects"><FolderOpen size={18}/> مشاريعي</a>
          <a className="nav-link" href="#assistant"><WandSparkles size={18}/> مساعد التصميم <span className="nav-tag">AI</span></a>
          <a className="nav-link" href="#team"><Users size={18}/> الفريق</a>
        </nav>
        <div className="sidebar-bottom">
          <a className="nav-link" href="#settings"><Settings2 size={18}/> الإعدادات</a>
          <a className="nav-link" href="#help"><CircleHelp size={18}/> مركز المساعدة</a>
          <div className="profile-card"><div className="avatar">A</div><div><b>مساحة العمل</b><small>الخطة التجريبية</small></div><span className="online-dot"/></div>
        </div>
      </aside>

      <section className="main-area">
        <header className="topbar">
          <div className="breadcrumbs">مساحة العمل <span>/</span> <b>لوحة التحكم</b></div>
          <div className="top-actions">
            <button className="language-button" onClick={() => setLanguage(language === "العربية" ? "English" : language === "English" ? "Türkçe" : "العربية")}><Globe2 size={16}/>{language}</button>
            <button className="icon-button" aria-label="الإشعارات"><span className="notification-dot"/>◌</button>
            <div className="avatar small">A</div>
          </div>
        </header>

        <div className="content">
          <section className="welcome-row">
            <div><div className="eyebrow"><span/> مساحة التصميم الخاصة بك</div><h1>أهلاً بك في <em>BELORA</em></h1><p>حوّل أفكارك إلى تصاميم أثاث دقيقة وجاهزة للتنفيذ.</p></div>
            <button className="primary-button" onClick={() => setShowNew(true)}><Plus size={18}/> مشروع جديد</button>
          </section>

          <section className="stats-grid">
            <article className="stat-card"><div className="stat-icon gold"><FolderOpen size={19}/></div><span>إجمالي المشاريع</span><strong>12</strong><small>مشاريع محفوظة</small></article>
            <article className="stat-card"><div className="stat-icon"><Box size={19}/></div><span>التصاميم المكتملة</span><strong>08</strong><small>جاهزة للتصدير</small></article>
            <article className="stat-card"><div className="stat-icon"><Clock3 size={19}/></div><span>آخر نشاط</span><strong className="stat-word">اليوم</strong><small>آخر تعديل على مشروعك</small></article>
          </section>

          <section className="section-heading" id="projects"><div><h2>مشاريعك</h2><p>تابع أعمالك وافتح التصميم للمتابعة.</p></div><div className="project-tools"><label className="search-box"><Search size={17}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث عن مشروع..."/></label><button className="filter-button">كل المشاريع <ChevronDown size={15}/></button></div></section>

          <section className="project-grid">
            {filtered.map((project) => <article className="project-card" key={project.name}><div className={`project-preview ${project.color}`}><div className="cabinet-illustration"><div className="cabinet-top"/><div className="cabinet-body"><i/><i/><i/></div><div className="cabinet-base"/></div><span className="project-kind">{project.type}</span></div><div className="project-info"><div className="project-title"><h3>{project.name}</h3><button className="more-button">···</button></div><p>{project.dimensions}</p><div className="project-meta"><span>{project.status}</span><small>آخر تعديل: {project.updated}</small></div></div></article>)}
            {filtered.length === 0 && <div className="empty-state">لا توجد مشاريع مطابقة لبحثك.</div>}
          </section>

          <section className="assistant-banner" id="assistant"><div className="assistant-symbol"><Sparkles size={24}/></div><div><span className="eyebrow">BELORA INTELLIGENCE</span><h2>خلّي مساعد التصميم يبدأ معك</h2><p>اكتب وصف الأثاث الذي تريده، وسنحوّله إلى نموذج قابل للتعديل.</p></div><button onClick={() => setShowNew(true)}>ابدأ التصميم <WandSparkles size={17}/></button></section>
          <footer>© 2026 BELORA Studio <span>صُمّم للدقة والإبداع</span></footer>
        </div>
      </section>

      {showNew && <div className="modal-backdrop" onClick={() => setShowNew(false)}><div className="new-project-modal" onClick={(e) => e.stopPropagation()}><button className="modal-close" onClick={() => setShowNew(false)}>×</button><div className="stat-icon gold"><FilePlus2 size={21}/></div><h2>ابدأ مشروعاً جديداً</h2><p>إنشاء المشاريع وربطها بالمحرر الهندسي قيد التطوير في المرحلة التالية.</p><button className="primary-button full" onClick={() => setShowNew(false)}>حسناً، فهمت</button></div></div>}
    </main>
  );
}
