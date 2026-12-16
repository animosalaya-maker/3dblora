"use client";
import { useEffect,useState } from "react";
import Link from "next/link";
import { ArrowRight, ExternalLink, Ruler, ShieldCheck } from "lucide-react";
type Item={id:string;code:string;name:string;description:string;specialty:{name:string};type:{name:string};material:{name:string}|null;standard:{code:string;title:string}|null;source:{name:string;url:string};license:{name:string;termsUrl:string|null};accuracy:{label:string;note:string};measurements:{id:string;name:string;value:string|number;unit:{symbol:string;label:string}}[]};
export default function LibraryDetailClient({id}:{id:string}){
 const [item,setItem]=useState<Item|null>(null);const [error,setError]=useState("");
 useEffect(()=>{let live=true;fetch("/api/library/"+encodeURIComponent(id),{cache:"no-store"}).then(async r=>{if(!r.ok)throw new Error("العنصر غير موجود أو لا يمكن الوصول إليه.");return r.json()}).then(d=>{if(live)setItem(d.item)}).catch(e=>{if(live)setError(e instanceof Error?e.message:"تعذر تحميل العنصر.")});return()=>{live=false}},[id]);
 return <main className="library-shell"><header className="library-header"><Link href="/" className="library-brand"><span>BL</span><b>BLORA CAD</b></Link><Link href="/library" className="library-back"><ArrowRight size={16}/> العودة إلى المكتبة</Link></header>
 {error?<div className="library-error library-detail-error">{error}</div>:!item?<div className="library-empty">جارٍ تحميل تفاصيل العنصر...</div>:<section className="library-detail">
  <div className="library-kicker">ENGINEERING REFERENCE · {item.code}</div><h1>{item.name}</h1><p className="library-detail-description">{item.description}</p>
  <div className="library-detail-grid"><article><Ruler/><h2>المقاسات المسجلة</h2>{item.measurements.length?item.measurements.map(m=><div className="library-detail-row" key={m.id}><span>{m.name}</span><b>{Number(m.value).toLocaleString("en-US")} {m.unit.symbol}</b></div>):<p>لا توجد مقاسات منشورة لهذا العنصر.</p>}</article>
  <article><ShieldCheck/><h2>المرجعية والدقة</h2><div className="library-detail-row"><span>التخصص</span><b>{item.specialty.name}</b></div><div className="library-detail-row"><span>النوع</span><b>{item.type.name}</b></div><div className="library-detail-row"><span>المادة</span><b>{item.material?.name??"غير محددة"}</b></div><div className="library-detail-row"><span>المعيار المرجعي</span><b>{item.standard?item.standard.code+" — "+item.standard.title:"غير محدد"}</b></div><div className="library-accuracy"><b>{item.accuracy.label}</b><p>{item.accuracy.note}</p></div></article></div>
  <article className="library-source-panel"><h2>المصدر والترخيص</h2><p>{item.source.name}</p><a href={item.source.url} target="_blank" rel="noreferrer">فتح المصدر الرسمي <ExternalLink size={14}/></a><p>{item.license.name}</p>{item.license.termsUrl&&<a href={item.license.termsUrl} target="_blank" rel="noreferrer">شروط الاستخدام <ExternalLink size={14}/></a>}</article>
  <p className="library-disclaimer">هذه بيانات مرجعية وليست شهادة مطابقة أو اعتماد تصنيع. تحقق من رقم المنتج وإصدار المصدر والسماحات المطلوبة قبل الاستخدام الهندسي.</p>
 </section>}
 </main>;
}
