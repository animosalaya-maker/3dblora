"use client";
import { createLocalProject, listLocalProjects } from "@/lib/offline-projects";
import { WindowsDownload } from "../components/OfflineSupport";
import { isNetworkFailure } from "@/lib/offline-drafts";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Cpu, Cog, Accessibility, Sparkles, ShieldCheck, Bike, Armchair, CupSoda, Gauge } from "lucide-react";

type ProjectKind = "electronics" | "wheelchair" | "mechanical" | "hydraulic-seat" | "bicycle" | "scooter" | "cup" | "bus-model" | "caravan" | "electric-heater" | "microwave" | "custom-product";
const projects: Record<ProjectKind,{title:string;name:string;category:string;dimensions:{width:number;height:number;depth:number}}> = {
  electronics:{title:"مشروع إلكتروني",name:"مشروع إلكتروني جديد",category:"electronics",dimensions:{width:100,height:2,depth:80}},
  wheelchair:{title:"كرسي متحرك",name:"تصميم كرسي متحرك جديد",category:"wheelchair",dimensions:{width:650,height:950,depth:1050}},
  mechanical:{title:"قطعة ميكانيكية",name:"قطعة ميكانيكية جديدة",category:"mechanical",dimensions:{width:100,height:100,depth:100}},
  "hydraulic-seat":{title:"مقعد رفع هيدروليكي للمركبات",name:"تصميم مقعد رفع هيدروليكي جديد",category:"hydraulic-seat",dimensions:{width:650,height:1100,depth:900}},
  bicycle:{title:"دراجة هوائية",name:"تصميم دراجة هوائية جديدة",category:"bicycle",dimensions:{width:600,height:1050,depth:1700}},
  scooter:{title:"سكوتر",name:"تصميم سكوتر جديد",category:"scooter",dimensions:{width:450,height:1100,depth:1200}},
  cup:{title:"كاسة وأواني",name:"تصميم كاسة جديدة",category:"cup",dimensions:{width:85,height:110,depth:85}},
  "bus-model":{title:"موديل باص",name:"تصميم موديل باص جديد",category:"bus-model",dimensions:{width:2500,height:3200,depth:12000}},
  caravan:{title:"كرفان",name:"تصميم كرفان جديد",category:"caravan",dimensions:{width:2300,height:2800,depth:7000}},
  "electric-heater":{title:"صوبة كهربائية",name:"تصميم صوبة كهربائية جديدة",category:"electric-heater",dimensions:{width:450,height:650,depth:250}},
  microwave:{title:"ميكروويف",name:"تصميم ميكروويف جديد",category:"microwave",dimensions:{width:500,height:300,depth:400}},
  "custom-product":{title:"منتج جديد من الصفر",name:"منتج مخصص جديد",category:"custom-product",dimensions:{width:300,height:300,depth:300}}
};

export default function EngineeringStudio() {
  const router=useRouter();
  const [busy,setBusy]=useState<ProjectKind|null>(null);
  const [error,setError]=useState("");
  const [customName,setCustomName]=useState("");
  const [localProjects,setLocalProjects]=useState<{id:string;name:string;createdAt:string}[]>([]);
  useEffect(()=>{setLocalProjects(listLocalProjects());},[]);

  async function startProject(kind:ProjectKind) {
    setBusy(kind);setError("");
    const item=projects[kind];
    try {
      const payload={
        name:kind==="custom-product" && customName.trim()?customName.trim():item.name,category:item.category,
        model:{schemaVersion:1,domain:"engineering",kind,units:"mm",productName:kind==="custom-product"?(customName.trim()||"منتج مخصص جديد"):item.name,dimensions:item.dimensions,customParts:[],notes:""}
      };
      let response:Response;
      try{response=await fetch("/api/projects",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify(payload)});}
      catch(networkError){
        // no internet: start the project on this device; it is created on the server when the connection is back
        const localId=isNetworkFailure(networkError)?createLocalProject(payload):null;
        if(!localId)throw networkError;
        router.push("/engineering/workspace?project="+encodeURIComponent(localId));return;
      }
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"تعذر إنشاء المشروع.");
      router.push("/engineering/workspace?project="+encodeURIComponent(data.project.id));
    } catch(e) {setError(e instanceof Error?e.message:"حدث خطأ.");setBusy(null);}
  }

  return <main className="engineering-shell">
    <header className="engineering-header">
      <Link href="/" className="engineering-brand"><span className="brand-mark-logo"><img className="brand-logo" src="/brand/blora-cad-logo-64.png" alt="" width={32} height={32}/></span><b>BLORA CAD</b><small>ENGINEERING STUDIO</small></Link>
      <WindowsDownload className="engineering-back"/>
      <Link href="/" className="engineering-back"><ArrowRight size={16}/> العودة لمساحة العمل</Link>
    </header>
    {localProjects.length>0&&<section className="local-projects" aria-label="مشاريع على هالجهاز"><b>مشاريع بدأتها بدون إنترنت (محفوظة على هالجهاز، بتترفع لحالها لما يرجع الاتصال)</b>{localProjects.map(item=><Link key={item.id} href={"/engineering/workspace?project="+encodeURIComponent(item.id)}>{item.name}<small>{new Date(item.createdAt).toLocaleString("ar")}</small></Link>)}</section>}
    <section className="engineering-hero">
      <div className="engineering-eyebrow"><Sparkles size={15}/> BLORA CAD ENGINEERING</div>
      <h1>اختر <em>قسم الهندسة</em></h1>
      <p>اختر تخصصاً جاهزاً أو ابدأ منتجاً حراً من الصفر؛ لا توجد قائمة مغلقة للأفكار التي يمكنك تصميمها.</p>
    </section>
    {error&&<div className="engineering-error" role="alert">{error}</div>}
    <section className="engineering-card engineering-department" style={{marginBottom:24}}>
      <div className="engineering-card-icon"><Cog size={26}/></div>
      <span className="engineering-card-scope">FURNITURE MANUFACTURING</span>
      <h2>تصنيع الخزائن والأثاث</h2>
      <p>أنشئ قائمة قص تفصيلية، احسب الألواح والمفصلات والبراغي وتلبيس الحواف، ووزّع القطع على ألواح الخام مع تصدير PDF وDXF.</p>
      <Link href="/engineering/cabinet" className="engineering-back">افتح مساحة تصنيع الخزائن</Link>
    </section>
    <section className="engineering-card engineering-department" style={{marginBottom:24}}><div className="engineering-card-icon"><Sparkles size={26}/></div><span className="engineering-card-scope">UNIVERSAL PRODUCT DESIGN</span><h2>صمّم أي شيء يخطر ببالك</h2><p>اكتب اسم المنتج حتى لو لم يكن موجوداً في الأقسام الجاهزة، وابدأ مشروعاً عاماً تضيف إليه القطع والأبعاد والخامات.</p><input aria-label="اسم المنتج" placeholder="مثلاً: صوبة كهربائية، ميكروويف، كرسي Gaming، طاولة..." value={customName} onChange={e=>setCustomName(e.target.value)} maxLength={120}/><button onClick={()=>startProject("custom-product")} disabled={busy!==null}>{busy==="custom-product"?"جارٍ إنشاء المشروع":"ابدأ تصميم منتج جديد"}</button></section>
    <section className="engineering-grid engineering-departments">
      <article className="engineering-card engineering-department">
        <div className="engineering-card-icon"><Cog size={26}/></div>
        <span className="engineering-card-scope">MECHANICAL ENGINEERING</span>
        <h2>قسم الهندسة الميكانيكية</h2>
        <p>قسم مستقل لتصميم وسائل التنقل ومقاعد الرفع الهيدروليكية والمنتجات والقطع الميكانيكية بتخصصات منفصلة.</p>
        <div className="engineering-subprojects">
          <div><Armchair size={18}/><span><b>مقعد رفع هيدروليكي للسيارات والباصات</b><small>منصة مقعد، رفع وخفض، أسطوانة ومضخة، سكك انزلاق وأقفال أمان.</small></span><button onClick={()=>startProject("hydraulic-seat")} disabled={busy!==null}>{busy==="hydraulic-seat"?"جارٍ الإنشاء":"مشروع جديد"}</button></div>
          <div><Bike size={18}/><span><b>دراجة هوائية (سكليت)</b><small>هيكل، عجلات، شوكة، كرنك، سلسلة، تروس وفرامل.</small></span><button onClick={()=>startProject("bicycle")} disabled={busy!==null}>{busy==="bicycle"?"جارٍ الإنشاء":"مشروع جديد"}</button></div>
          <div><Gauge size={18}/><span><b>سكوتر</b><small>هيكل، عجلات، محرك، بطارية، مقود وفرامل.</small></span><button onClick={()=>startProject("scooter")} disabled={busy!==null}>{busy==="scooter"?"جارٍ الإنشاء":"مشروع جديد"}</button></div>
          <div><Accessibility size={18}/><span><b>كرسي متحرك يدوي</b><small>كرسي تنقل مستقل بعجلات ومقعد ومساند وفرامل.</small></span><button onClick={()=>startProject("wheelchair")} disabled={busy!==null}>{busy==="wheelchair"?"جارٍ الإنشاء":"مشروع جديد"}</button></div>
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
    <article className="engineering-card engineering-department"><div className="engineering-card-icon"><CupSoda size={26}/></div><span className="engineering-card-scope">PRODUCT DESIGN</span><h2>تصميم المنتجات والأواني</h2><p>تصميم منتجات يومية بأبعاد ومواد وأجزاء قابلة للتخصيص.</p><div className="engineering-subprojects"><div><CupSoda size={18}/><span><b>كاسة وأكواب وأوعية</b><small>الحجم، الارتفاع، القطر، سماكة الجدار، القاعدة والمقبض.</small></span><button onClick={()=>startProject("cup")} disabled={busy!==null}>{busy==="cup"?"جارٍ الإنشاء":"مشروع جديد"}</button></div></div></article>
      <article className="engineering-card engineering-department"><div className="engineering-card-icon"><Cog size={26}/></div><span className="engineering-card-scope">VEHICLE & BUS DESIGN</span><h2>تصميم موديلات الباصات</h2><p>أنشئ موديلات باصات نقل وسياحية ومدرسية وميني باص، مع هيكل خارجي وتوزيع داخلي قابل للتطوير.</p><div className="engineering-subprojects"><div><Armchair size={18}/><span><b>موديل باص جديد</b><small>الطول والعرض والارتفاع، الهيكل، الأبواب، النوافذ، المقاعد، المحاور والعجلات.</small></span><button onClick={()=>startProject("bus-model")} disabled={busy!==null}>{busy==="bus-model"?"جارٍ الإنشاء":"ابدأ تصميم الباص"}</button></div></div></article>
    <article className="engineering-card engineering-department"><div className="engineering-card-icon"><Gauge size={26}/></div><span className="engineering-card-scope">CARAVAN & MOTORHOME DESIGN</span><h2>تصميم الكرفانات والمنازل المتنقلة</h2><p>صمّم كرفان سحب أو موتور هوم مع توزيع المساحة الداخلية ومناطق النوم والمطبخ والحمام والتخزين والطاقة.</p><div className="engineering-subprojects"><div><Armchair size={18}/><span><b>مشروع كرفان جديد</b><small>الأبعاد، الشاسيه، المحاور، العجلات، النوافذ، الأبواب، الأسرة، المطبخ، الحمام والخزانات.</small></span><button onClick={()=>startProject("caravan")} disabled={busy!==null}>{busy==="caravan"?"جارٍ الإنشاء":"ابدأ تصميم الكرفان"}</button></div></div></article>
    <section className="engineering-grid engineering-departments">
      <article className="engineering-card engineering-department"><div className="engineering-card-icon"><Gauge size={26}/></div><span className="engineering-card-scope">HOME APPLIANCE DESIGN</span><h2>تصميم الأجهزة المنزلية</h2><p>نماذج تصورية قابلة لتعديل الأبعاد والمكونات والإعدادات.</p><div className="engineering-subprojects">
        <div><Gauge size={18}/><span><b>صوبة كهربائية</b><small>القدرة المستهدفة، مستويات التسخين، الهيكل، عنصر التسخين وشبكة الحماية.</small></span><button onClick={()=>startProject("electric-heater")} disabled={busy!==null}>{busy==="electric-heater"?"جارٍ الإنشاء":"ابدأ تصميم الصوبة"}</button></div>
        <div><Cpu size={18}/><span><b>ميكروويف</b><small>السعة، القدرة المستهدفة، قطر الصحن، الغلاف، الباب والحجرة الداخلية.</small></span><button onClick={()=>startProject("microwave")} disabled={busy!==null}>{busy==="microwave"?"جارٍ الإنشاء":"ابدأ تصميم الميكروويف"}</button></div>
      </div></article>
    </section>
    <section className="engineering-note"><ShieldCheck size={19}/><div><b>السلامة والتحقق الهندسي</b><p>التصاميم الأولية ليست اعتماداً تصنيعياً أو طبياً. الكرسي المتحرك يحتاج إلى تحليل أحمال وثبات وفرامل واختبارات سلامة ومراجعة مهندسين مختصين قبل التصنيع أو الاستخدام.</p></div></section>
  </main>;
}
