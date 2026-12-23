import type { MetadataRoute } from "next";

/** Lets people install BLORA CAD as an app that also opens without internet (see public/sw.js). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BLORA CAD — بلورا كاد",
    short_name: "BLORA CAD",
    description: "تصميم هندسي ثنائي وثلاثي الأبعاد، يشتغل حتى بدون إنترنت.",
    start_url: "/engineering",
    scope: "/",
    display: "standalone",
    dir: "rtl",
    lang: "ar",
    background_color: "#15160f",
    theme_color: "#15160f",
    icons: [
      { src: "/brand/blora-cad-logo-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/brand/blora-cad-logo-512.png", sizes: "512x512", type: "image/png", purpose: "any" }
    ]
  };
}
