// Builds the site's parts library from a checkout of the open FreeCAD Parts Library (CC-BY 3.0).
// Usage: node scripts/build-parts-library.mjs <source checkout> <output dir>
// Output: <out>/index.json and <out>/f/<id>.step.gz (gzip STEP files served as static assets).
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, join, relative, sep } from "node:path";
import { gzipSync } from "node:zlib";

const [source, out] = process.argv.slice(2);
if (!source || !out) { console.error("usage: build-parts-library.mjs <source> <out>"); process.exit(2); }

const MAX_BYTES = 8 * 1024 * 1024;
// Large or out-of-scope collections are left out.
const EXCLUDE = [/^Mechanical Parts\/Chains\//, /^Computing\/SingleBoardComputers\//, /^Medical Parts\//, /^Sports\//, /Bolt Clearance Hole/i, /^Symbols\//];

/** Arabic names for the folders people browse (others keep their original names). */
const AR = {
  "Mechanical Parts": "ميكانيك", "Electrical Parts": "كهرباء", "Electronics Parts": "إلكترونيات", "Architectural Parts": "عمارة",
  "Generic objects": "أغراض عامة", "Industrial Design": "تصميم صناعي", "Computing": "حواسيب", "Electro-pneumatic": "هواء مضغوط",
  "HVAC": "تكييف وتهوية", "Pipes and tubes": "مواسير وأنابيب", "Logistics": "نقل وتخزين", "Sensors": "حساسات", "Robots": "روبوتات",
  "Fasteners": "مثبتات", "Bolts & Screws": "براغي", "Washers": "ورد", "Nuts": "صواميل", "RetainingRings": "حلقات تثبيت", "T-nuts": "صواميل T",
  "Profiles EN": "بروفيلات حديد (EN)", "Bearings": "رولمانات", "Ball Bearings": "رولمان بلي", "linear_bearings": "رولمانات خطية", "Pulleys": "بكرات",
  "Mountings": "قواعد تثبيت", "Wheels": "دواليب", "Motors": "مواتير", "Servos": "سيرفو", "Batteries": "بطاريات", "Push buttons": "أزرار ضغط",
  "fans": "مراوح", "Power Supplies": "مزودات طاقة", "Electrical Switches": "مفاتيح كهرباء", "Breakers": "قواطع", "Endstop": "حساسات نهاية",
  "Doors": "أبواب", "Windows": "شبابيك", "Construction blocks": "بلوك بناء", "Hydro equipment": "أدوات صحية", "Roof": "أسقف", "Electric equipment": "تجهيزات كهربائية",
  "Headers": "منافذ دبابيس", "IC": "شرائح", "Connectors": "موصلات", "Switch": "مفاتيح", "Displays": "شاشات", "Buttons": "أزرار", "LEDs": "ليدات",
  "Antennas": "هوائيات", "Ducts": "مجاري هواء", "Cylinders": "أسطوانات هوائية", "Manifolds": "موزعات", "Shelf": "رفوف", "Hand tools": "عدة يدوية",
  "Scale Models": "مجسمات", "Wood": "خشب", "Glass": "زجاج", "Metal": "معدن", "Generic": "عام", "Shutter": "شتر"
};

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (name.startsWith(".")) continue;
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) walk(path);
    else if (/\.(step|stp)$/i.test(name) && stat.size > 0 && stat.size <= MAX_BYTES) files.push(path);
  }
})(source);

mkdirSync(join(out, "f"), { recursive: true });
const items = [];
const seen = new Set();
for (const path of files.sort()) {
  const rel = relative(source, path).split(sep).join("/");
  if (EXCLUDE.some(pattern => pattern.test(rel))) continue;
  const bytes = readFileSync(path);
  if (!/^\s*ISO-10303-21;/.test(bytes.subarray(0, 200).toString("latin1"))) continue;
  const hash = createHash("sha1").update(bytes).digest("hex").slice(0, 16);
  if (seen.has(hash)) continue; // identical file in two places
  seen.add(hash);
  writeFileSync(join(out, "f", hash + ".step.gz"), gzipSync(bytes, { level: 9 }));
  const folders = rel.split("/").slice(0, -1);
  const category = folders.slice(0, 3).map(folder => AR[folder] ?? folder.replace(/_/g, " "));
  const name = basename(rel, extname(rel)).replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
  items.push({ id: hash, name, category, size: bytes.length });
}
writeFileSync(join(out, "index.json"), JSON.stringify({ version: 1, count: items.length, items }));
console.log(`parts library: ${items.length} parts`);
