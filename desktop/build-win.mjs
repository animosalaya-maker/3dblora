// Builds the Windows installer on Linux without wine:
// electron-builder (unpacked app) → resedit (exe icon/version) → makensis (installer.nsi) → latest.yml for updates.
// Usage: node build-win.mjs            (build into dist/)
//        node build-win.mjs --publish  (also create the GitHub release v<version> with the installer and latest.yml; needs gh)
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import * as ResEdit from "resedit";
import * as PELibrary from "pe-library";

const here = new URL(".", import.meta.url).pathname;
const pkg = JSON.parse(readFileSync(join(here, "package.json"), "utf8"));
const version = pkg.version, dist = join(here, "dist"), unpacked = join(dist, "win-unpacked");
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: "inherit", cwd: here, ...opts });

rmSync(dist, { recursive: true, force: true });
run("npx", ["electron-builder", "--win", "dir", "--x64", "-c.win.signAndEditExecutable=false"]);

// icon + version info on the app's own exe
const exePath = join(unpacked, "BLORA CAD.exe"), icoPath = join(here, "icon.ico");
const exe = PELibrary.NtExecutable.from(readFileSync(exePath), { ignoreCert: true });
const res = PELibrary.NtExecutableResource.from(exe);
const ico = ResEdit.Data.IconFile.from(readFileSync(icoPath));
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, 1, 1033, ico.icons.map(i => i.data));
const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0] ?? ResEdit.Resource.VersionInfo.createEmpty();
const [a, b, c] = version.split(".").map(Number);
vi.setFileVersion(a, b, c, 0, 1033); vi.setProductVersion(a, b, c, 0, 1033);
vi.setStringValues({ lang: 1033, codepage: 1200 }, { ProductName: "BLORA CAD", FileDescription: "BLORA CAD", CompanyName: "Alaya Business", LegalCopyright: "© Alaya Business", OriginalFilename: "BLORA CAD.exe", InternalName: "BLORA CAD" });
vi.outputToResourceEntries(res.entries);
res.outputResource(exe);
writeFileSync(exePath, Buffer.from(exe.generate()));

// where the app looks for updates (GitHub Releases of this repository)
writeFileSync(join(unpacked, "resources", "app-update.yml"), "owner: animosalaya-maker\nrepo: 3dblora\nprovider: github\nupdaterCacheDirName: blora-cad-updater\n");

// installer
// makensis: electron-builder's bundled copy when present, otherwise the system one (apt install nsis)
const nsisRoot = join(homedir(), ".cache", "electron-builder", "nsis-3.0.4.1");
const cached = existsSync(nsisRoot) ? readdirSync(nsisRoot).find(d => d.startsWith("nsis-")) : undefined;
const nsisDir = cached ? join(nsisRoot, cached) : null;
const setup = join(dist, "BLORA-CAD-Setup.exe");
run(nsisDir ? join(nsisDir, "linux", "makensis") : "makensis", ["-V2", `-DVERSION=${version}`, `-DSRC=${unpacked}`, `-DOUTFILE=${setup}`, `-DICON=${icoPath}`, join(here, "installer.nsi")], { env: nsisDir ? { ...process.env, NSISDIR: nsisDir } : process.env });

// update description read by electron-updater
const data = readFileSync(setup), sha512 = createHash("sha512").update(data).digest("base64"), size = statSync(setup).size;
writeFileSync(join(dist, "latest.yml"), `version: ${version}\nfiles:\n  - url: BLORA-CAD-Setup.exe\n    sha512: ${sha512}\n    size: ${size}\npath: BLORA-CAD-Setup.exe\nsha512: ${sha512}\nreleaseDate: '${new Date().toISOString()}'\n`);
console.log("built", setup, Math.round(size / 1048576) + " MB");

if (process.argv.includes("--publish")) {
  run("gh", ["release", "create", "v" + version, setup, join(dist, "latest.yml"), "--repo", "animosalaya-maker/3dblora", "--title", "BLORA CAD " + version + " (Windows)", "--notes", "برنامج BLORA CAD لويندوز — نزّل BLORA-CAD-Setup.exe وثبّته. التحديثات بتوصل لحالها."]);
}
