// Builds the site's parts library from checkouts of open libraries:
//   FreeCAD Parts Library (CC-BY 3.0) and KiCad 3D models (CC-BY-SA 4.0 with the KiCad exception).
// Usage: node scripts/build-parts-library.mjs <out> [--freecad <dir>] [--kicad <dir>]
// Output: <out>/index.json, <out>/f/<id>.step.gz (gzip STEP, content-addressed), <out>/licenses/*.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, join, relative, sep } from "node:path";
import { gzipSync } from "node:zlib";

const args = process.argv.slice(2);
const out = args[0];
const option = name => { const i = args.indexOf("--" + name); return i > 0 ? args[i + 1] : undefined; };
if (!out) { console.error("usage: build-parts-library.mjs <out> [--freecad dir] [--kicad dir]"); process.exit(2); }

const MAX_BYTES = 30 * 1024 * 1024;

/** Arabic names for FreeCAD folders (others keep their original names). */
const FREECAD_AR = {
  "Mechanical Parts": "ميكانيك", "Electrical Parts": "كهرباء", "Electronics Parts": "إلكترونيات", "Architectural Parts": "عمارة",
  "Generic objects": "أغراض عامة", "Industrial Design": "تصميم صناعي", "Computing": "حواسيب", "Electro-pneumatic": "هواء مضغوط",
  "HVAC": "تكييف وتهوية", "Pipes and tubes": "مواسير وأنابيب", "Logistics": "نقل وتخزين", "Sensors": "حساسات", "Robots": "روبوتات",
  "Medical Parts": "طبي", "Sports": "رياضة", "Symbols": "رموز", "Vehicles": "مركبات", "Hydraulics": "هيدروليك",
  "Fasteners": "مثبتات", "Bolts & Screws": "براغي", "Washers": "ورد", "Nuts": "صواميل", "RetainingRings": "حلقات تثبيت", "T-nuts": "صواميل T",
  "Profiles EN": "بروفيلات حديد (EN)", "Bearings": "رولمانات", "Ball Bearings": "رولمان بلي", "linear_bearings": "رولمانات خطية", "Pulleys": "بكرات",
  "Chains": "جنازير", "Sprocket": "ترس جنزير", "Mountings": "قواعد تثبيت", "Wheels": "دواليب", "Motors": "مواتير", "Servos": "سيرفو", "Batteries": "بطاريات",
  "Push buttons": "أزرار ضغط", "fans": "مراوح", "Power Supplies": "مزودات طاقة", "Electrical Switches": "مفاتيح كهرباء", "Breakers": "قواطع", "Endstop": "حساسات نهاية",
  "Doors": "أبواب", "Windows": "شبابيك", "Construction blocks": "بلوك بناء", "Hydro equipment": "أدوات صحية", "Roof": "أسقف", "Electric equipment": "تجهيزات كهربائية",
  "Headers": "منافذ دبابيس", "IC": "شرائح", "Connectors": "موصلات", "Switch": "مفاتيح", "Displays": "شاشات", "Buttons": "أزرار", "LEDs": "ليدات",
  "Antennas": "هوائيات", "Ducts": "مجاري هواء", "Cylinders": "أسطوانات هوائية", "Manifolds": "موزعات", "Shelf": "رفوف", "Hand tools": "عدة يدوية",
  "Scale Models": "مجسمات", "Wood": "خشب", "Glass": "زجاج", "Metal": "معدن", "Generic": "عام", "Shutter": "شتر", "SingleBoardComputers": "حواسيب لوحية"
};

/** Arabic names for KiCad 3D folders, matched by prefix (longest first). */
const KICAD_AR = [
  ["Button_Switch", "أزرار ومفاتيح"], ["Capacitor_Tantalum", "مكثفات تنتالوم"], ["Capacitor", "مكثفات"], ["Connector_USB", "منافذ USB"], ["Connector_RJ", "منافذ شبكة RJ"],
  ["Connector_Pin", "دبابيس توصيل"], ["Connector", "موصلات"], ["Converter", "محولات جهد"], ["Crystal", "كريستال"], ["Diode", "ديودات"], ["Display", "شاشات"],
  ["Ferrite", "فيرايت"], ["Filter", "فلاتر"], ["Fuse", "فيوزات"], ["Heatsink", "مشتتات حرارة"], ["Inductor", "ملفات"], ["LED", "ليدات"], ["Module", "موديولات"],
  ["Mounting", "تثبيت"], ["OptoDevice", "حساسات ضوئية"], ["Oscillator", "مذبذبات"], ["Package_DIP", "شرائح DIP"], ["Package_TO_SOT", "ترانزستورات ومنظمات (TO/SOT)"],
  ["Package_QFP", "شرائح QFP"], ["Package_SO", "شرائح SO"], ["Package_BGA", "شرائح BGA"], ["Package", "شرائح"], ["Potentiometer", "مقاومات متغيرة"], ["RF", "ترددات راديو"],
  ["Relay", "ريليهات"], ["Resistor", "مقاومات"], ["Sensor", "حساسات"], ["Socket", "قواعد شرائح"], ["Speaker", "سماعات"], ["Buzzer", "بازر وسماعات"],
  ["TerminalBlock", "ترمنال (ترب توصيل)"], ["Transformer", "محولات"], ["Transistor", "ترانزستورات"], ["Valve", "صمامات"], ["Varistor", "فاريستور"], ["Battery", "بطاريات"],
  ["Jumper", "جمبر"], ["TestPoint", "نقاط فحص"], ["Symbol", "رموز"], ["Audio", "صوت"], ["Fiducial", "علامات"], ["NetTie", "توصيلات"]
];
const kicadAr = folder => { const name = folder.replace(/\.3dshapes$/, ""); const hit = KICAD_AR.find(([prefix]) => name.startsWith(prefix)); return hit ? hit[1] : name.replace(/_/g, " "); };

mkdirSync(join(out, "f"), { recursive: true });
mkdirSync(join(out, "licenses"), { recursive: true });
const items = [];
const seen = new Set();

function add(path, category, name) {
  const bytes = readFileSync(path);
  if (!/^\s*ISO-10303-21;/.test(bytes.subarray(0, 200).toString("latin1"))) return;
  const hash = createHash("sha1").update(bytes).digest("hex").slice(0, 16);
  if (seen.has(hash)) return;
  seen.add(hash);
  writeFileSync(join(out, "f", hash + ".step.gz"), gzipSync(bytes, { level: 9 }));
  items.push({ id: hash, name, category, size: bytes.length });
}

function steps(dir) {
  const found = [];
  (function walk(d) {
    for (const entry of readdirSync(d)) {
      if (entry.startsWith(".")) continue;
      const path = join(d, entry);
      const stat = statSync(path);
      if (stat.isDirectory()) walk(path);
      else if (/\.(step|stp)$/i.test(entry) && stat.size > 0 && stat.size <= MAX_BYTES) found.push(path);
    }
  })(dir);
  return found.sort();
}
const cleanName = file => basename(file, extname(file)).replace(/_+/g, " ").replace(/\s+/g, " ").trim();

const freecad = option("freecad");
if (freecad) {
  for (const path of steps(freecad)) {
    const rel = relative(freecad, path).split(sep).join("/");
    if (/Bolt Clearance Hole/i.test(rel)) continue; // drilling helpers, not parts
    const folders = rel.split("/").slice(0, -1);
    add(path, folders.slice(0, 3).map(folder => FREECAD_AR[folder] ?? folder.replace(/_/g, " ")), cleanName(rel));
  }
  for (const file of ["LICENSE-Assets"]) if (existsSync(join(freecad, file))) copyFileSync(join(freecad, file), join(out, "licenses", "FreeCAD-library-" + file + ".txt"));
}

const kicad = option("kicad");
if (kicad) {
  for (const path of steps(kicad)) {
    const rel = relative(kicad, path).split(sep).join("/");
    const folder = rel.split("/")[0];
    // Thousands of pin header/socket variants (half the collection's size) are generated parametrically instead.
    if (/^Connector_Pin(Header|Socket)_/.test(folder)) continue;
    add(path, ["إلكترونيات", kicadAr(folder)], cleanName(rel));
  }
  for (const file of ["LICENSE.md", "CREDITS.md"]) if (existsSync(join(kicad, file))) copyFileSync(join(kicad, file), join(out, "licenses", "KiCad-packages3D-" + file));
}

writeFileSync(join(out, "index.json"), JSON.stringify({ version: 2, count: items.length, items }));
console.log(`parts library: ${items.length} parts`);
