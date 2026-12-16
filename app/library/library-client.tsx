"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpen, Boxes, ExternalLink, Search, SlidersHorizontal } from "lucide-react";
type Option = { code: string; name?: string; title?: string };
type Measurement = { name: string; value: string | number; unit: { symbol: string } };
type Item = {
 id: string; code: string; name: string; description: string; measurements: Measurement[];
 specialty: Option; type: Option; material: Option | null; standard: Option | null;
 source: { name: string; url: string }; accuracy: { label: string; note: string };
};
type Payload = { items: Item[]; page: number; pages: number; total: number; filters: { specialties: Option[]; types: Option[]; materials: Option[]; standards: Option[]; sources: Option[] } };
export default function LibraryClient() {
 const [data,setData]=useState<Payload|null>(null);
 const [q,setQ]=useState("");
 const [filters,setFilters]=useState({specialty:"",type:"",material:"",standard:"",source:"",size:""});
 const [page,setPage]=useState(1);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  const params=new URLSearchParams({page:String(page)});
  if(q.trim())params.set("q",q.trim());
  Object.entries(filters).forEach(([k,v])=>{if(v)params.set(k,v)});
  try{
   const response=await fetch("/api/library?"+params.toString(),{credentials:"same-origin",cache:"no-store"});
   if(!response.ok)throw new Error(response.status===401?"سجّل الدخول لفتح المكتبة.":"تعذر تحميل نتائج المكتبة.");
   setData(await response.json());
  }catch(e){setError(e instanceof Error?e.message:"حدث خطأ غير متوقع.");}
  finally{setLoading(false);}
 },[q,filters,page]);
 useEffect(()=>{void load()},[load]);
 const changeFilter=(key:keyof typeof filters,value:string)=>{setPage(1);setFilters(old=>({...old,[key]:value}))};
 const select=(key:keyof typeof filters,label:string,options:Option[])=><label className="library-filter">{label}<select value={filters[key]} onChange={e=>changeFilter(key,e.target.value)}><option value="">الكل</option>{options.map(o=><option key={o.code} value={o.code}>{o.name??o.title??o.code}</option>)}</select></label>;
 return <main className="library-shell">
  <header className="library-header"><Link href="/" className="library-brand"><span>BL</span><b>BLORA CAD</b></Link><Link href="/" className="library-back">العودة إلى المشاريع <ArrowLeft size={16}/></Link></header>
  <section className="library-hero"><div className="library-kicker"><Boxes size={15}/> ENGINEERING COMPONENT LIBRARY</div><h1>المكتبة <em>الهندسية</em></h1><p>مكونات ومواد ومرجعيات هندسية قابلة للبحث، مع توثيق المصدر والمقاسات وحدود الدقة.</p></section>
  <section className="library-content">
   <div className="library-toolbar"><label className="library-search"><Search size={18}/><input value={q} onChange={e=>{setPage(1);setQ(e.target.value)}} placeholder="ابحث بالاسم أو الرمز أو الوصف..."/>{q&&<button onClick={()=>setQ("")}>مسح</button>}</label><span className="library-total">{data?.total??0} عنصر مرجعي</span></div>
   <div className="library-filters"><span><SlidersHorizontal size={15}/> تصفية حسب</span>{data&&select("specialty","التخصص",data.filters.specialties)}{data&&select("type","النوع",data.filters.types)}{data&&select("material","المادة",data.filters.materials)}{data&&select("standard","المعيار",data.filters.standards)}{data&&select("source","المصدر",data.filters.sources)}<label className="library-filter">مقاس رقمي<input type="number" min="0" step="any" value={filters.size} onChange={e=>changeFilter("size",e.target.value)} placeholder="مثلاً 8"/></label></div>
   {error&&<div className="library-error">{error}</div>}
   {loading?<div className="library-empty">جارٍ تحميل عناصر المكتبة...</div>:<div className="library-grid">{data?.items.map(item=><article className="library-card" key={item.id}>
    <div className="library-card-top"><span>{item.specialty.name}</span><small>{item.code}</small></div><h2>{item.name}</h2><p>{item.description}</p>
    <div className="library-card-tags"><span>{item.type.name}</span>{item.material&&<span>{item.material.name}</span>}{item.standard&&<span>{item.standard.code}</span>}</div>
    <div className="library-measurements">{item.measurements.slice(0,4).map((m,i)=><div key={i}><span>{m.name}</span><b>{Number(m.value).toLocaleString("en-US")} {m.unit.symbol}</b></div>)}</div>
    <div className="library-source"><span>المصدر: {item.source.name}</span><a href={item.source.url} target="_blank" rel="noreferrer" aria-label="فتح المصدر"><ExternalLink size={13}/></a></div>
    <Link href={"/library/"+item.id} className="library-details">عرض التفاصيل <ArrowLeft size={15}/></Link>
   </article>)}</div>}
   {!loading&&data&&data.items.length===0&&<div className="library-empty"><BookOpen size={28}/> لا توجد عناصر مطابقة للفلاتر الحالية.</div>}
   {data&&data.pages>1&&<nav className="library-pagination"><button disabled={page<=1} onClick={()=>setPage(p=>p-1)}><ArrowRight size={15}/> السابق</button><span>صفحة {page} من {data.pages}</span><button disabled={page>=data.pages} onClick={()=>setPage(p=>p+1)}>التالي <ArrowLeft size={15}/></button></nav>}
  </section>
  <footer className="library-footer">BLORA CAD <span>بيانات مرجعية — تحقق من المصدر قبل التصنيع أو الاعتماد الهندسي.</span></footer>
 </main>;
}
