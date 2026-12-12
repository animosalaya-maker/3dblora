"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Cpu, Cog, Accessibility, Sparkles, ShieldCheck } from "lucide-react";

const modules = [
  { id: "electronics", title: "التصميم الإلكتروني", subtitle: "لوحات PCB ومكونات وأغلفة أجهزة", detail: "تخطيط اللوحات، مواقع المكونات، الأبعاد، نقاط التوصيل وتصميم غلاف الجهاز.", icon: Cpu, scope: "تصميم إلكتروني" },
  { id: "wheelchair", title: "كرسي متحرك هندسي", subtitle: "تصميم كامل للهيكل والأجزاء", detail: "هيكل، عجلات، مقعد، مساند، نقاط تثبيت، أبعاد وقيود الثبات والحركة.", icon: Accessibility, scope: "تصميم أجهزة مساعدة" },
  { id: "mechanical", title: "قطع ميكانيكية", subtitle: "أجزاء منفردة وتجميعات", detail: "محاور، تروس، وصلات، حوامل، أغلفة وتجميع القطع معاً.", icon: Cog, scope: "تصميم ميكانيكي" }
] as const;

export default function EngineeringStudio() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function startProject(kind: typeof modules[number]["id"]) {
    setBusy(kind);
    setError("");
    const defaults = kind === "wheelchair"
      ? { width: 650, height: 950, depth: 1050 }
      : kind === "electronics"
        ? { width: 100, height: 2, depth: 80 }
        : { width: 100, height: 100, depth: 100 };
    try {
      const response = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          name: modules.find((item) => item.id === kind)?.title + " جديد",
          category: kind,
          model: { schemaVersion: 1, domain: "engineering", kind, units: "mm", dimensions: defaults, notes: "" }
        })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر إنشاء المشروع الهندسي.");
      router.push("/engineering/workspace?project=" + encodeURIComponent(data.project.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "حدث خطأ أثناء إنشاء المشروع.");
      setBusy(null);
    }
  }

  return <main className="engineering-shell">
    <header className="engineering-header">
      <Link href="/" className="engineering-brand"><span>B</span><b>BELORA</b><small>ENGINEERING STUDIO</small></Link>
      <Link href="/" className="engineering-back"><ArrowRight size={16}/> العودة لمساحة العمل</Link>
    </header>
    <section className="engineering-hero">
      <div className="engineering-eyebrow"><Sparkles size={15}/> BELORA ENGINEERING</div>
      <h1>من الأثاث إلى <em>الهندسة الشاملة</em></h1>
      <p>مساحة مستقلة لتصميم المنتجات والأنظمة الإلكترونية والميكانيكية، مع نماذج بارامترية قابلة للتطوير.</p>
    </section>
    {error && <div className="engineering-error" role="alert">{error}</div>}
    <section className="engineering-grid">
      {modules.map((module) => {
        const Icon = module.icon;
        return <article className="engineering-card" key={module.id}>
          <div className="engineering-card-icon"><Icon size={25}/></div>
          <span className="engineering-card-scope">{module.scope}</span>
          <h2>{module.title}</h2>
          <h3>{module.subtitle}</h3>
          <p>{module.detail}</p>
          <button onClick={() => startProject(module.id)} disabled={busy !== null}>
            {busy === module.id ? "جارٍ إنشاء مساحة التصميم..." : "إنشاء مشروع"} <ArrowRight size={16}/>
          </button>
        </article>;
      })}
    </section>
    <section className="engineering-note">
      <ShieldCheck size={19}/>
      <div><b>سلامة التصميم والتحقق الهندسي</b><p>هذه مساحة تأسيسية للمشاريع الهندسية. النماذج الأولية لا تُعد اعتماداً تصنيعياً أو طبياً؛ خصوصاً الكرسي المتحرك، الذي يحتاج لاحقاً إلى تحليل أحمال وثبات وفرامل واختبارات سلامة ومراجعة مختصين قبل استخدامه.</p></div>
    </section>
  </main>;
}
