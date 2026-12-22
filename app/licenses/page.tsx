import Link from "next/link";

export const metadata = { title: "التراخيص والمصادر · BLORA CAD" };

/** Credits required by the open licences of components and content used on the site. */
export default function LicensesPage() {
  return <main style={{ maxWidth: 820, margin: "40px auto", padding: "0 20px", lineHeight: 1.8 }}>
    <h1>التراخيص والمصادر</h1>
    <p>يستخدم الموقع مكونات ومحتوى مفتوحاً وفق تراخيصها:</p>
    <ul>
      <li><b>مكتبة القطع:</b> مبنية على FreeCAD Parts Library، بترخيص <a href="https://creativecommons.org/licenses/by/3.0/" rel="noreferrer">CC-BY 3.0</a>. حقوق كل قطعة لمؤلفها كما هو مسجل في <a href="https://github.com/FreeCAD/FreeCAD-library" rel="noreferrer">سجل المشروع</a>. عُدّلت الملفات بالضغط وإعادة التسمية والتصنيف.</li>
      <li><b>محرك المجسمات:</b> Open CASCADE Technology (LGPL-2.1 مع استثناء OCCT) عبر replicad-opencascadejs، يُحمّل كملف WebAssembly منفصل غير معدّل. المصدر: <a href="https://github.com/Open-Cascade-SAS/OCCT" rel="noreferrer">OCCT</a>.</li>
      <li><b>replicad</b> و<b>three.js</b>: ترخيص MIT.</li>
    </ul>
    <p><Link href="/">العودة إلى الرئيسية</Link></p>
  </main>;
}
