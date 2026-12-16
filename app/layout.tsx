import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BLORA CAD — بلورا كاد للتصميم الهندسي",
  description: "BLORA CAD: منصة تصميم هندسي ثنائي وثلاثي الأبعاد للأثاث والآلات والمنتجات، مع رسومات وملفات تصنيع جاهزة."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
