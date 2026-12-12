import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BELORA — Furniture Design Studio",
  description: "Parametric furniture design, 3D visualization, and production-ready drawings."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
