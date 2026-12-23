# BLORA CAD for Windows

A small Electron window onto https://belora.alaya.business (the site itself works offline through its service worker),
with a normal per-user installer, an entry in Windows "Apps" for uninstalling, and update notices.

- Build (Linux, no wine needed): `cd desktop && npm ci && node build-win.mjs` → `dist/BLORA-CAD-Setup.exe` + `dist/latest.yml`.
- Release: bump `version` in `package.json`, merge, then run the manual workflow **Windows app release** (`gh workflow run desktop-release.yml --ref main`). It builds on Linux and creates GitHub release `v<version>` with both files. It never deploys the website.
- The site links to `releases/latest/download/BLORA-CAD-Setup.exe`. Installed apps check GitHub Releases every 4 hours and show
  «يوجد تحديث» at the top right; clicking it downloads the new installer, which installs silently and reopens the app.
- The installer is not code-signed yet: Windows SmartScreen shows "Windows protected your PC" → More info → Run anyway.
  Planned later: Microsoft Store (Partner Center) package, which removes that warning.
