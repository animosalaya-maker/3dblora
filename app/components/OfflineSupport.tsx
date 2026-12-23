"use client";
import { useEffect, useState } from "react";

/** Registers the offline service worker (production only) and shows a small notice while there is no internet. */
export function OfflineSupport() {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => { /* offline support is optional */ });
    }
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update); window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  if (!offline) return null;
  return <div className="offline-pill" role="status">بدون إنترنت — شغلك بينحفظ على الجهاز وبيتزامن لما يرجع الاتصال. المساعد بدو إنترنت.</div>;
}
