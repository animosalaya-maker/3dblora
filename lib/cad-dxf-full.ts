import { cadTextFrame } from "./cad-text";
import { DEFAULT_DIM_STYLE, formatDimension, linetypeDef, type CadLinetype } from "./cad-styles";
import { sanitizeCadLayerName, type CadExportShape, type CadExportStyles } from "./cad-drawing-export";

/**
 * A complete AutoCAD 2000 DXF (handles, owners, subclass markers, symbol tables, model/paper space block
 * records and the root dictionaries). This is the form other DWG/DXF readers — and the DWG converter — need;
 * the light DXF of `buildCadDrawingDxf` is enough for most CAD programs but not for writing DWG.
 */
export function buildCadDrawingDxfFull(shapes: CadExportShape[], styles: CadExportStyles = {}): string {
  const dimStyle = styles.dimStyle ?? DEFAULT_DIM_STYLE, layerStyles = styles.layerStyles ?? {}, custom = styles.linetypes ?? [];
  const out: string[] = [];
  let next = 0x20;
  const h = () => (next++).toString(16).toUpperCase();
  const str = (v: string) => v.replace(/[^\x20-\x7e]/g, c => "\\U+" + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0"));
  const n = (v: number) => String(Math.round(v * 1e6) / 1e6);
  const p = (...v: (string | number)[]) => { for (const x of v) out.push(typeof x === "number" ? n(x) : x); };
  const valid = shapes.filter(s => s.points.length >= 2 && s.points.every(q => Number.isFinite(q.x) && Number.isFinite(q.y)));

  // ---- names and handles decided up front (tables reference each other)
  const layerNames = [...new Set(["0", ...valid.map(s => sanitizeCadLayerName(s.layer)), ...Object.keys(layerStyles).map(sanitizeCadLayerName)])];
  const styleOfLayer = (name: string) => Object.entries(layerStyles).find(([k]) => sanitizeCadLayerName(k) === name)?.[1] ?? {};
  const usedTypes = new Set<CadLinetype>([...valid.flatMap(s => s.linetype ? [s.linetype] : []), ...Object.values(layerStyles).flatMap(l => l.linetype ? [l.linetype] : [])]);
  const ltypes = [...new Map([...usedTypes].map(t => linetypeDef(t, custom)).filter(d => d.name !== "CONTINUOUS").map(d => [d.name, d])).values()];
  const H = {
    vportTable: h(), vport: h(), ltypeTable: h(), byBlock: h(), byLayer: h(), continuous: h(), layerTable: h(), layer0: h(), styleTable: h(), standardStyle: h(),
    viewTable: h(), ucsTable: h(), appidTable: h(), acad: h(), dimTable: h(), standardDim: h(), brecTable: h(), modelRec: h(), paperRec: h(),
    modelBlock: h(), modelEnd: h(), paperBlock: h(), paperEnd: h(), root: h(), groups: h(), layouts: h(), modelLayout: h(), paperLayout: h()
  };


  const ltypeHandles = ltypes.map(() => h()), layerHandles = layerNames.map(name => name === "0" ? H.layer0 : h());

  const record = (table: string, handle: string, owner: string, subclass: string) => p("0", table, "5", handle, "330", owner, "100", "AcDbSymbolTableRecord", "100", subclass);
  const tableStart = (name: string, handle: string, count: number) => p("0", "TABLE", "2", name, "5", handle, "330", "0", "100", "AcDbSymbolTable", "70", String(count));

  // ---- header
  p("0", "SECTION", "2", "HEADER", "9", "$ACADVER", "1", "AC1015", "9", "$DWGCODEPAGE", "3", "ANSI_1252", "9", "$INSUNITS", "70", "4", "9", "$MEASUREMENT", "70", "1", "9", "$LWDISPLAY", "290", "1");
  const seedAt = out.length; p("9", "$HANDSEED", "5", "0");
  p("0", "ENDSEC");

  // ---- tables
  p("0", "SECTION", "2", "TABLES");
  tableStart("VPORT", H.vportTable, 1);
  record("VPORT", H.vport, H.vportTable, "AcDbViewportTableRecord");
  p("2", "*Active", "70", "0", "10", "0", "20", "0", "11", "1", "21", "1", "12", "0", "22", "0", "13", "0", "23", "0", "14", "10", "24", "10", "15", "10", "25", "10", "16", "0", "26", "0", "36", "1", "17", "0", "27", "0", "37", "0", "40", "1000", "41", "1.6", "42", "50", "43", "0", "44", "0", "50", "0", "51", "0", "71", "0", "72", "100", "73", "1", "74", "3", "75", "0", "76", "0", "77", "0", "78", "0");
  p("0", "ENDTAB");
  tableStart("LTYPE", H.ltypeTable, 3 + ltypes.length);
  for (const [name, handle] of [["ByBlock", H.byBlock], ["ByLayer", H.byLayer], ["Continuous", H.continuous]] as const) {
    record("LTYPE", handle, H.ltypeTable, "AcDbLinetypeTableRecord"); p("2", name, "70", "0", "3", name === "Continuous" ? "Solid line" : "", "72", "65", "73", "0", "40", "0");
  }
  ltypes.forEach((d, i) => {
    record("LTYPE", ltypeHandles[i], H.ltypeTable, "AcDbLinetypeTableRecord");
    p("2", str(d.name), "70", "0", "3", str(d.text), "72", "65", "73", String(d.pattern.length), "40", d.pattern.reduce((s, v) => s + Math.abs(v), 0));
    for (const v of d.pattern) p("49", v, "74", "0");
  });
  p("0", "ENDTAB");
  const ltName = (t?: CadLinetype) => { const d = linetypeDef(t, custom); return d.name === "CONTINUOUS" ? "Continuous" : str(d.name); };
  tableStart("LAYER", H.layerTable, layerNames.length);
  layerNames.forEach((name, i) => {
    const ls = styleOfLayer(name);
    record("LAYER", layerHandles[i], H.layerTable, "AcDbLayerTableRecord");
    p("2", str(name), "70", ls.locked ? "4" : "0", "62", "7", "6", ltName(ls.linetype), "370", ls.lineweight ? String(Math.round(ls.lineweight * 100)) : "-3", "390", "0");
    if (ls.color) p("420", String(parseInt(ls.color.slice(1), 16)));
  });
  p("0", "ENDTAB");
  tableStart("STYLE", H.styleTable, 1);
  record("STYLE", H.standardStyle, H.styleTable, "AcDbTextStyleTableRecord");
  p("2", "Standard", "70", "0", "40", "0", "41", "1", "50", "0", "71", "0", "42", "2.5", "3", "txt", "4", "");
  p("0", "ENDTAB");
  tableStart("VIEW", H.viewTable, 0); p("0", "ENDTAB");
  tableStart("UCS", H.ucsTable, 0); p("0", "ENDTAB");
  tableStart("APPID", H.appidTable, 1);
  record("APPID", H.acad, H.appidTable, "AcDbRegAppTableRecord"); p("2", "ACAD", "70", "0");
  p("0", "ENDTAB");
  p("0", "TABLE", "2", "DIMSTYLE", "5", H.dimTable, "330", "0", "100", "AcDbSymbolTable", "70", "1", "100", "AcDbDimStyleTable", "71", "0");
  p("0", "DIMSTYLE", "105", H.standardDim, "330", H.dimTable, "100", "AcDbSymbolTableRecord", "100", "AcDbDimStyleTableRecord", "2", "Standard", "70", "0", "271", String(dimStyle.precision), "140", dimStyle.textHeight, "340", H.standardStyle);
  p("0", "ENDTAB");
  tableStart("BLOCK_RECORD", H.brecTable, 2);
  record("BLOCK_RECORD", H.modelRec, H.brecTable, "AcDbBlockTableRecord"); p("2", "*Model_Space", "340", H.modelLayout);
  record("BLOCK_RECORD", H.paperRec, H.brecTable, "AcDbBlockTableRecord"); p("2", "*Paper_Space", "340", H.paperLayout);
  p("0", "ENDTAB", "0", "ENDSEC");

  // ---- blocks
  p("0", "SECTION", "2", "BLOCKS");
  for (const [name, b, e, owner, paper] of [["*Model_Space", H.modelBlock, H.modelEnd, H.modelRec, false], ["*Paper_Space", H.paperBlock, H.paperEnd, H.paperRec, true]] as const) {
    p("0", "BLOCK", "5", b, "330", owner, "100", "AcDbEntity", ...(paper ? ["67", "1"] : []), "8", "0", "100", "AcDbBlockBegin", "2", name, "70", "0", "10", "0", "20", "0", "30", "0", "3", name, "1", "");
    p("0", "ENDBLK", "5", e, "330", owner, "100", "AcDbEntity", ...(paper ? ["67", "1"] : []), "8", "0", "100", "AcDbBlockEnd");
  }
  p("0", "ENDSEC");

  // ---- entities (y is flipped: the board's y grows downwards)
  p("0", "SECTION", "2", "ENTITIES");
  const entity = (type: string, s: CadExportShape, subclass: string) => {
    p("0", type, "5", h(), "330", H.modelRec, "100", "AcDbEntity", "8", str(sanitizeCadLayerName(s.layer)));
    if (s.linetype) p("6", ltName(s.linetype));
    if (s.color) p("62", "256", "420", String(parseInt(s.color.slice(1), 16)));
    if (s.lineweight) p("370", String(Math.round(s.lineweight * 100)));
    p("100", subclass);
  };
  for (const s of valid) {
    const [a, b] = [s.points[0], s.points[s.points.length - 1]];
    if (s.type === "text") {
      const text = s.text ?? ""; if (!text) continue;
      const { anchor, height, rotation } = cadTextFrame(s.points);
      if (text.includes("\n")) {
        const ang = rotation * Math.PI / 180;
        entity("MTEXT", s, "AcDbMText");
        p("10", anchor.x - Math.sin(ang) * height, "20", -anchor.y + Math.cos(ang) * height, "30", "0", "40", height, "71", "1", "72", "5", "11", Math.cos(ang), "21", Math.sin(ang), "31", "0", "1", str(text.replace(/\\/g, "\\\\").replace(/\n/g, "\\P")), "7", "Standard");
      } else {
        entity("TEXT", s, "AcDbText");
        p("10", anchor.x, "20", -anchor.y, "30", "0", "40", height, "1", str(text), "50", rotation, "7", "Standard", "100", "AcDbText");
      }
      continue;
    }
    if (s.type === "line" || s.type === "dimension") {
      entity("LINE", s, "AcDbLine"); p("10", a.x, "20", -a.y, "30", "0", "11", b.x, "21", -b.y, "31", "0");
      if (s.type === "dimension") {
        entity("TEXT", s, "AcDbText");
        p("10", (a.x + b.x) / 2, "20", -(a.y + b.y) / 2, "30", "0", "40", Math.max(1, dimStyle.textHeight), "1", str(formatDimension(Math.hypot(b.x - a.x, b.y - a.y), dimStyle)), "7", "Standard", "100", "AcDbText");
      }
    } else if (s.type === "circle") {
      const r = Math.hypot(b.x - a.x, b.y - a.y); if (!(r > 0)) continue;
      entity("CIRCLE", s, "AcDbCircle"); p("10", a.x, "20", -a.y, "30", "0", "40", r);
    } else {
      const pts = s.type === "rect" ? [{ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y) }, { x: Math.max(a.x, b.x), y: Math.min(a.y, b.y) }, { x: Math.max(a.x, b.x), y: Math.max(a.y, b.y) }, { x: Math.min(a.x, b.x), y: Math.max(a.y, b.y) }] : s.points;
      entity("LWPOLYLINE", s, "AcDbPolyline"); p("90", String(pts.length), "70", s.type === "poly" || s.type === "rect" ? "1" : "0", "43", "0");
      for (const q of pts) p("10", q.x, "20", -q.y);
    }
  }
  p("0", "ENDSEC");

  // ---- objects: root dictionary, groups, layouts
  p("0", "SECTION", "2", "OBJECTS");
  p("0", "DICTIONARY", "5", H.root, "330", "0", "100", "AcDbDictionary", "281", "1", "3", "ACAD_GROUP", "350", H.groups, "3", "ACAD_LAYOUT", "350", H.layouts);
  p("0", "DICTIONARY", "5", H.groups, "330", H.root, "100", "AcDbDictionary", "281", "1");
  p("0", "DICTIONARY", "5", H.layouts, "330", H.root, "100", "AcDbDictionary", "281", "1", "3", "Model", "350", H.modelLayout, "3", "Layout1", "350", H.paperLayout);
  for (const [name, handle, rec, order] of [["Model", H.modelLayout, H.modelRec, "0"], ["Layout1", H.paperLayout, H.paperRec, "1"]] as const) {
    p("0", "LAYOUT", "5", handle, "330", H.layouts, "100", "AcDbPlotSettings", "1", "", "2", "none_device", "4", "", "6", "", "40", "0", "41", "0", "42", "0", "43", "0", "44", "0", "45", "0", "46", "0", "47", "0", "48", "0", "49", "0", "140", "0", "141", "0", "142", "1", "143", "1", "70", name === "Model" ? "1712" : "688", "72", "1", "73", "0", "74", "5", "7", "", "75", "16", "147", "1", "148", "0", "149", "0");
    p("100", "AcDbLayout", "1", name, "70", "1", "71", order, "10", "0", "20", "0", "11", "420", "21", "297", "12", "0", "22", "0", "32", "0", "14", "0", "24", "0", "34", "0", "15", "0", "25", "0", "35", "0", "146", "0", "13", "0", "23", "0", "33", "0", "16", "1", "26", "0", "36", "0", "17", "0", "27", "1", "37", "0", "76", "0", "330", rec);
  }
  p("0", "ENDSEC", "0", "EOF");
  out[seedAt + 3] = (next).toString(16).toUpperCase();
  return out.join("\r\n") + "\r\n";
}
