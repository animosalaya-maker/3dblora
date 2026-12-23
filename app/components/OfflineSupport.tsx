"use client";
import { useEffect, useState } from "react";
import { Download, RefreshCw } from "lucide-react";

type Desktop = { version: () => Promise<string>; installUpdate: () => Promise<boolean>; onUpdate: (cb: (info: { version: string }) => void) => () => void; onProgress: (cb: (percent: number) => void) => () => void };
const BUILD = process.env.NEXT_PUBLIC_BUILD_ID ?? "dev";
const desktop = () => (typeof window === "undefined" ? undefined : (window as unknown as { bloraDesktop?: Desktop }).bloraDesktop);

/**
 * Offline service worker, the "no internet" notice and the «يوجد تحديث» notice at the top right:
 * for the website when a newer version is deployed, and for the Windows app when a new installer is released.
 */
export function OfflineSupport() {
  const [offline, setOffline] = useState(false);
  const [siteUpdate, setSiteUpdate] = useState(false);
  const [appUpdate, setAppUpdate] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js?v=" + encodeURIComponent(BUILD), { scope: "/" }).catch(() => { /* offline support is optional */ });
    }
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update); window.addEventListener("offline", update);
    // a newer website version
    const check = () => {
      if (process.env.NODE_ENV !== "production" || !navigator.onLine) return;
      fetch("/api/version", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(d => { if (d?.build && d.build !== BUILD) setSiteUpdate(true); }).catch(() => undefined);
    };
    const timer = setInterval(check, 10 * 60 * 1000);
    const onFocus = () => check();
    window.addEventListener("focus", onFocus);
    // a newer Windows app
    const app = desktop();
    const offUpdate = app?.onUpdate(info => setAppUpdate(info.version));
    const offProgress = app?.onProgress(p => setProgress(p));
    return () => {
      window.removeEventListener("online", update); window.removeEventListener("offline", update);
      window.removeEventListener("focus", onFocus); clearInterval(timer); offUpdate?.(); offProgress?.();
    };
  }, []);
  const installApp = () => { setProgress(0); void desktop()?.installUpdate().catch(() => setProgress(-1)); };
  return <>
    {(appUpdate || siteUpdate) && <div className="update-notice" role="status">
      {appUpdate
        ? progress === null ? <button type="button" onClick={installApp}><Download size={15}/> يوجد تحديث — نسخة {appUpdate}</button>
          : progress < 0 ? <button type="button" onClick={installApp}><Download size={15}/> فشل تنزيل التحديث — جرّب مرة تانية</button>
            : <span><Download size={15}/> عم ينزل التحديث… {progress}% — البرنامج رح يرجع يفتح لحاله</span>
        : <button type="button" onClick={() => location.reload()}><RefreshCw size={15}/> يوجد تحديث — اكبس للتحديث</button>}
    </div>}
    {offline && <div className="offline-pill" role="status">بدون إنترنت — شغلك بينحفظ على الجهاز وبيتزامن لما يرجع الاتصال. المساعد بدو إنترنت.</div>}
  </>;
}

/** Link to the Windows installer, hidden inside the Windows app itself. */
export function WindowsDownload({ className }: { className?: string }) {
  const [inApp, setInApp] = useState(true);
  useEffect(() => setInApp(!!desktop()), []);
  if (inApp) return null;
  return <a className={className} href="https://github.com/animosalaya-maker/3dblora/releases/latest/download/BLORA-CAD-Setup.exe" rel="noopener">⊞ برنامج ويندوز</a>;
}
