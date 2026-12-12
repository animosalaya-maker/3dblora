"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Cpu, Cog, Accessibility, Sparkles, ShieldCheck } from "lucide-react";

type ProjectKind = "electronics" | "wheelchair" | "mechanical";
const projects: Record<ProjectKind,{title:string;name:string;category:string;dimensions:{width:number;height:number;depth:number}}> = {
  electronics:{title:"مشروع إلكتروني",name:"مشروع إلكتروني جديد",category:"electronics",dimensions:{width:100,height:2,depth:80}},
  wheelchair:{title:"كرسي متحرك",name:"تصميم كرسي متحرك جديد",category:"wheelchair",dimensions:{width:650,height:950,depth:1050}},
  mechanical:{title:"قطعة ميكانيكية",name:"قطعة ميكانيكية جديدة",category:"mechanical",dimensions:{width:100,height:100,depth:100}}
};

export default function EngineeringStudio() {
  const router=useRouter();
  const [busy,setBusy]=useState<ProjectKind|null>(null);
  const [error,setError]=useState("");

  async function startProject(kind:ProjectKind) {
    setBusy(kind);setError("");
    const item=projects[kind];
    try {
      const response=await fetch("/api/projects",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({
        name:item.name,category:item.category,
        model:{schemaVersion:1,domain:"engineering",kind,units:"mm",dimensions:item.dimensions,notes:""}
      })});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"تعذر إنشاء المشروع.");
      router.push("/engineering/workspace?project="+encodeURIComponent(data.project.id));
    } catch(e) {setError(e instanceof Error?e.message:"حدث خطأ.");setBusy(null);}
  }

  return <main className="engineering-shell">
    <header className="engineering-header">
      <Link href="/" className="engineering-brand"><span>B</span><b>BELORA</b><small>ENGINEERING STUDIO</small></Link>
      <Link href="/" className="engineering-back"><ArrowRight size={16}/> العودة لمساحة العمل</Link>
    </header>
    <section className="engineering-hero">
      <div className="engineering-eyebrow"><Sparkles size={15}/> BELORA ENGINEERING</div>
      <h1>اختر <em>قسم الهندسة</em></h1>
      <p>كل تخصص هندسي له مساحة مستقلة وأدواته ومشاريعه، بدون خلط بين التصميم الإلكتروني والتصميم الميكانيكي.</p>
    </section>
    {error&&<div className="engineering-error" role="alert">{error}</div>}
    <section className="engineering-grid engineering-departments">
      <article className="engineering-card engineering-department">
        <div className="engineering-card-icon"><Cog size={26}/></div>
        <span className="engineering-card-scope">MECHANICAL ENGINEERING</span>
        <h2>قسم الهندسة الميكانيكية</h2>
        <p>قسم مستقل لتصميم الأجزاء والمنتجات الميكانيكية والتجميعات ثلاثية الأبعاد.</p>
        <div className="engineering-subprojects">
          <div><Accessibility size={18}/><span><b>الكراسي المتحركة</b><small>الهيكل، العجلات، المقعد، المساند وأنظمة الحركة.</small></span><button onClick={()=>startProject("wheelchair")} disabled={busy!==null}>{busy==="wheelchair"?"جارٍ الإنشاء":"مشروع جديد"}</button></div>
          <div><Cog size={18}/><span><b>القطع الميكانيكية</b><small>تروس، محاور، وصلات، حوامل وأجزاء وتجميعات.</small></span><button onClick={()=>startProject("mechanical")} disabled={busy!==null}>{busy==="mechanical"?"جارٍ الإنشاء":"مشروع جديد"}</button></div>
        </div>
      </article>
      <article className="engineering-card engineering-department">
        <div className="engineering-card-icon"><Cpu size={26}/></div>
        <span className="engineering-card-scope">ELECTRONICS ENGINEERING</span>
        <h2>قسم الهندسة الإلكترونية</h2>
        <p>قسم مستقل تماماً للدوائر والأنظمة الإلكترونية وتصميم لوحات PCB والأجهزة.</p>
        <div className="engineering-subprojects">
          <div><Cpu size={18}/><span><b>الدوائر واللوحات الإلكترونية</b><small>مخططات الدوائر، PCB، مواقع المكونات، التوصيلات وأغلفة الأجهزة.</small></span><button onClick={()=>startProject("electronics")} disabled={busy!==null}>{busy==="electronics"?"جارٍ الإنشاء":"مشروع جديد"}</button></div>
        </div>
      </article>
    </section>
    <section className="engineering-note"><ShieldCheck size={19}/><div><b>السلامة والتحقق الهندسي</b><p>التصاميم الأولية ليست اعتماداً تصنيعياً أو طبياً. الكرسي المتحرك يحتاج إلى تحليل أحمال وثبات وفرامل واختبارات سلامة ومراجعة مهندسين مختصين قبل التصنيع أو الاستخدام.</p></div></section>
  </main>;
}
