import type { Metadata } from "next";
import { cookies } from "next/headers";
import "./globals.css";
import { LanguageRoot, LanguageSwitcher } from "./components/LanguageRoot";
import { OfflineSupport } from "./components/OfflineSupport";
import { LOCALE_COOKIE, isLocale, localeDir, type Locale } from "@/lib/i18n/translate";

export const metadata: Metadata = {
  title: "BLORA CAD — بلورا كاد للتصميم الهندسي",
  description: "BLORA CAD: منصة تصميم هندسي ثنائي وثلاثي الأبعاد للأثاث والآلات والمنتجات، مع رسومات وملفات تصنيع جاهزة."
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale: Locale = isLocale(value) ? value : "ar";
  return (
    <html lang={locale} dir={localeDir(locale)}>
      <body>
        {children}
        <LanguageRoot locale={locale}/>
        <LanguageSwitcher locale={locale}/>
        <OfflineSupport/>
      </body>
    </html>
  );
}
