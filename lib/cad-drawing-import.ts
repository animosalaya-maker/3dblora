export type CadDrawingImportShape = {
  id: number;
  type: "pen" | "line" | "rect" | "circle" | "arc" | "dimension" | "poly";
  points: { x: number; y: number }[];
  layer: string;
};

export type CadDrawingImport = {
  shapes: CadDrawingImportShape[];
  layers: string[];
  warnings?: string[];
};

const validLayerName = (value: unknown): value is string =>
  typeof value === "string" &&
  value.trim().length > 0 &&
  value.length <= 255 &&
  !/[\u0000-\u001f\u007f]/.test(value);

/** Validates a BELORA CAD JSON payload against the workspace's persistence limits. */
export function parseCadDrawingImport(value: unknown): CadDrawingImport | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  if (data.format !== "BELORA-CAD" || data.version !== 1 || !Array.isArray(data.shapes)) return null;
  if (data.shapes.length > 5000) return null;

  const sourceLayers = data.layers ?? [];
  if (!Array.isArray(sourceLayers) || sourceLayers.length > 100 || !sourceLayers.every(validLayerName)) return null;

  const ids = new Set<number>();
  let pointCount = 0;
  const validTypes = new Set(["pen", "line", "rect", "circle", "arc", "dimension", "poly"]);
  const shapes: CadDrawingImportShape[] = [];

  for (const candidate of data.shapes) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return null;
    const shape = candidate as Record<string, unknown>;
    if (
      !Number.isSafeInteger(shape.id) ||
      ids.has(shape.id as number) ||
      typeof shape.type !== "string" ||
      !validTypes.has(shape.type) ||
      !validLayerName(shape.layer) ||
      !Array.isArray(shape.points) ||
      shape.points.length < 2 ||
      shape.points.length > 10000
    ) return null;

    const points: { x: number; y: number }[] = [];
    for (const candidatePoint of shape.points) {
      if (!candidatePoint || typeof candidatePoint !== "object" || Array.isArray(candidatePoint)) return null;
      const point = candidatePoint as Record<string, unknown>;
      if (
        typeof point.x !== "number" ||
        typeof point.y !== "number" ||
        !Number.isFinite(point.x) ||
        !Number.isFinite(point.y) ||
        Math.abs(point.x) > 10000000 ||
        Math.abs(point.y) > 10000000
      ) return null;
      points.push({ x: point.x, y: point.y });
    }

    pointCount += points.length;
    if (pointCount > 20000) return null;
    ids.add(shape.id as number);
    shapes.push({
      id: shape.id as number,
      type: shape.type as CadDrawingImportShape["type"],
      points,
      layer: shape.layer
    });
  }

  const layers = [...new Set(["0", ...sourceLayers, ...shapes.map(shape => shape.layer)])];
  if (layers.length > 100) return null;
  return { shapes, layers };
}


type DxfPair = { code: number; value: string };
const dxfNumber = (pairs: DxfPair[], code: number): number | null => {
  const value = pairs.find(pair => pair.code === code)?.value;
  if (value === undefined || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/** Imports common ASCII DXF entities emitted by BELORA and basic external CAD tools. */
export function parseCadDxfImport(source: string): CadDrawingImport | null {
  if (typeof source !== "string" || source.length > 5 * 1024 * 1024 || source.includes("\u0000")) return null;
  const lines = source.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
  while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
  // Keep pair/record allocation bounded even when a small DXF contains a huge
  // number of unsupported or empty entities.
  if (lines.length < 4 || lines.length % 2 !== 0 || lines.length / 2 > 100_000) return null;

  const pairs: DxfPair[] = [];
  for (let index = 0; index < lines.length; index += 2) {
    const code = Number(lines[index].trim());
    if (!Number.isInteger(code) || code < 0 || code > 1071) return null;
    pairs.push({ code, value: lines[index + 1].trim() });
  }

  // Reject truncated streams instead of silently importing partial drawings.
  if (pairs[pairs.length - 1]?.code !== 0 || pairs[pairs.length - 1]?.value.toUpperCase() !== "EOF") return null;

  // DXF coordinates are converted into BELORA's millimeter workspace units.
  const unitsVariableIndex = pairs.findIndex(pair => pair.code === 9 && pair.value.toUpperCase() === "$INSUNITS");
  let unitsValue: string | undefined;
  if (unitsVariableIndex >= 0) {
    // Header variables are delimited by the next group-code 9. Do not let a
    // later variable's group-code 70 accidentally become the INSUNITS value.
    for (let index = unitsVariableIndex + 1; index < pairs.length; index++) {
      const pair = pairs[index];
      if (pair.code === 9 || pair.code === 0) break;
      if (pair.code === 70) {
        unitsValue = pair.value;
        break;
      }
    }
  }
  const parsedUnitsCode = unitsValue === undefined ? null : Number(unitsValue);
  const unitsCode = parsedUnitsCode !== null && Number.isInteger(parsedUnitsCode) && parsedUnitsCode >= 0
    ? parsedUnitsCode
    : null;
  const millimetersPerUnit: Record<number, number> = {
    1: 25.4,       // inches
    2: 304.8,      // feet
    3: 1609344,    // miles
    4: 1,          // millimeters
    5: 10,         // centimeters
    6: 1000,       // meters
    7: 1000000,    // kilometers
    8: 0.0000254,  // microinches
    9: 0.0254,     // mils
    10: 914.4      // yards
  };
  const unitScale = unitsCode !== null && Number.isFinite(unitsCode)
    ? millimetersPerUnit[unitsCode] ?? 1
    : 1;

  let inEntities = false;
  let sawEntitiesSection = false;
  let closedEntitiesSection = false;
  const records: Array<{ type: string; pairs: DxfPair[] }> = [];
  let current: { type: string; pairs: DxfPair[] } | null = null;
  for (let index = 0; index < pairs.length; index++) {
    const pair = pairs[index];
    if (pair.code === 0 && pair.value === "SECTION" && pairs[index + 1]?.code === 2) {
      inEntities = pairs[index + 1].value.toUpperCase() === "ENTITIES";
      if (inEntities) {
        if (sawEntitiesSection) return null;
        sawEntitiesSection = true;
      }
      index++;
      continue;
    }
    if (!inEntities) continue;
    if (pair.code === 0 && pair.value === "ENDSEC") {
      if (current) records.push(current);
      current = null;
      inEntities = false;
      if (sawEntitiesSection) closedEntitiesSection = true;
      continue;
    }
    if (pair.code === 0) {
      if (current) records.push(current);
      current = { type: pair.value.toUpperCase(), pairs: [] };
    } else if (current) current.pairs.push(pair);
  }

  if (!sawEntitiesSection || !closedEntitiesSection || inEntities || current) return null;

  const shapes: CadDrawingImportShape[] = [];
  const layers = new Set<string>(["0"]);
  const warnings: string[] = [];
  const unsupported = new Map<string, number>();
  let pointCount = 0;
  const addWarning = (message: string) => {
    if (!warnings.includes(message) && warnings.length < 20) warnings.push(message);
  };
  const addShape = (type: CadDrawingImportShape["type"], points: {x:number;y:number}[], layer: string): boolean => {
    if (points.length < 2 || shapes.length >= 5000 || points.some(point =>
      !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
      Math.abs(point.x) > 10000000 || Math.abs(point.y) > 10000000
    )) return false;
    const normalizeCoordinate = (value: number) => {
      const scaled = value * unitScale;
      return scaled === 0 ? 0 : scaled;
    };
    const normalizedPoints = points.map(point => ({
      x: normalizeCoordinate(point.x),
      y: normalizeCoordinate(point.y)
    }));
    if (normalizedPoints.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y) ||
      Math.abs(point.x) > 10000000 || Math.abs(point.y) > 10000000)) return false;
    const safeLayer = validLayerName(layer) ? layer : "0";
    if (pointCount + normalizedPoints.length > 20000) return false;
    layers.add(safeLayer);
    pointCount += normalizedPoints.length;
    shapes.push({ id: shapes.length + 1, type, points: normalizedPoints, layer: safeLayer });
    return true;
  };

  for (let recordIndex = 0; recordIndex < records.length; recordIndex++) {
    const record = records[recordIndex];
    const layer = record.pairs.find(pair => pair.code === 8)?.value ?? "0";
    let imported = false;
    if (record.type === "LINE") {
      const x1 = dxfNumber(record.pairs, 10), y1 = dxfNumber(record.pairs, 20);
      const x2 = dxfNumber(record.pairs, 11), y2 = dxfNumber(record.pairs, 21);
      imported = x1 !== null && y1 !== null && x2 !== null && y2 !== null &&
        addShape("line", [{x:x1,y:-y1},{x:x2,y:-y2}], layer);
      if (!imported) addWarning("تم تخطي LINE لوجود إحداثيات غير صالحة أو حدود غير مسموحة.");
    } else if (record.type === "CIRCLE") {
      const x = dxfNumber(record.pairs, 10), y = dxfNumber(record.pairs, 20), radius = dxfNumber(record.pairs, 40);
      imported = x !== null && y !== null && radius !== null && radius > 0 &&
        addShape("circle", [{x,y:-y},{x:x+radius,y:-y}], layer);
      if (!imported) addWarning("تم تخطي CIRCLE لوجود مركز أو نصف قطر غير صالح.");
    } else if (record.type === "LWPOLYLINE") {
      const vertices: Array<{ x: number; y: number; bulge: number }> = [];
      let pendingX: number | null = null;
      let pendingBulge = 0;
      let invalidPolylineData = false;
      for (const pair of record.pairs) {
        if (pair.code === 10) {
          if (pendingX !== null) invalidPolylineData = true;
          const x = Number(pair.value);
          pendingX = Number.isFinite(x) ? x : null;
          if (pendingX === null) invalidPolylineData = true;
          pendingBulge = 0;
        } else if (pair.code === 20) {
          const y = Number(pair.value);
          if (pendingX === null || !Number.isFinite(y)) {
            invalidPolylineData = true;
          } else {
            vertices.push({ x: pendingX, y: y === 0 ? 0 : -y, bulge: pendingBulge });
          }
          pendingX = null;
        } else if (pair.code === 42) {
          const bulge = Number(pair.value);
          if (!Number.isFinite(bulge)) {
            invalidPolylineData = true;
          } else if (pendingX !== null) {
            pendingBulge = bulge;
          } else if (vertices.length) {
            vertices[vertices.length - 1].bulge = bulge;
          } else {
            invalidPolylineData = true;
          }
        }
      }
      if (pendingX !== null) invalidPolylineData = true;
      const declaredVertexCount = dxfNumber(record.pairs, 90);
      if (declaredVertexCount !== null && declaredVertexCount !== vertices.length) invalidPolylineData = true;
      const flags = dxfNumber(record.pairs, 70) ?? 0;
      const closed = (Math.trunc(flags) & 1) === 1;
      const expanded: { x: number; y: number }[] = [];
      // Enforce both the per-shape persistence cap and remaining drawing budget
      // while tessellating, not only after allocating the expanded point array.
      const maxExpandedPoints = Math.min(10000, 20000 - pointCount);
      let expansionLimitExceeded = false;
      const segmentCount = closed ? vertices.length : Math.max(0, vertices.length - 1);
      for (let index = 0; index < vertices.length; index++) {
        if (expanded.length >= maxExpandedPoints) {
          expansionLimitExceeded = true;
          break;
        }
        const start = vertices[index];
        expanded.push({ x: start.x, y: start.y });
        if (index >= segmentCount || start.bulge === 0) continue;
        const end = vertices[(index + 1) % vertices.length];
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const chord = Math.hypot(dx, dy);
        if (chord === 0) continue;
        const sweep = 4 * Math.atan(start.bulge);
        const radius = chord * (1 + start.bulge * start.bulge) / (4 * Math.abs(start.bulge));
        const midpointX = (start.x + end.x) / 2;
        const midpointY = (start.y + end.y) / 2;
        const offset = chord * (1 - start.bulge * start.bulge) / (4 * start.bulge);
        const centerX = midpointX - (dy / chord) * offset;
        const centerY = midpointY + (dx / chord) * offset;
        const startAngle = Math.atan2(start.y - centerY, start.x - centerX);
        const maxStepFromAngle = Math.PI / 18;
        const maxStepFromError = radius > 0.5
          ? 2 * Math.acos(Math.max(-1, 1 - Math.min(0.5 / unitScale, radius) / radius))
          : Math.PI / 18;
        const step = Math.max(0.01, Math.min(maxStepFromAngle, maxStepFromError));
        const steps = Math.min(2048, Math.max(1, Math.ceil(Math.abs(sweep) / step)));
        for (let part = 1; part < steps; part++) {
          if (expanded.length >= maxExpandedPoints) {
            expansionLimitExceeded = true;
            break;
          }
          const angle = startAngle + sweep * part / steps;
          expanded.push({ x: centerX + radius * Math.cos(angle), y: centerY + radius * Math.sin(angle) });
        }
        if (expansionLimitExceeded) break;
      }
      if (expansionLimitExceeded) {
        addWarning("تم تخطي LWPOLYLINE لأن تقسيم الأقواس يتجاوز حد النقاط المسموح للرسم.");
      }
      imported = !invalidPolylineData && !expansionLimitExceeded && vertices.length >= 2 && addShape(
        closed && vertices.length >= 3 ? "poly" : "pen",
        expanded,
        layer
      );
      if (!imported && !expansionLimitExceeded) addWarning("تم تخطي LWPOLYLINE لعدم كفاية الرؤوس أو لوجود بيانات غير صالحة أو غير مكتملة.");
    } else if (record.type === "POLYLINE") {
      // Classic POLYLINE is a parent entity followed by VERTEX records and
      // one SEQEND marker. Only planar 2D polylines are representable here.
      const flags = Math.trunc(dxfNumber(record.pairs, 70) ?? 0);
      const extrusionX = dxfNumber(record.pairs, 210) ?? 0;
      const extrusionY = dxfNumber(record.pairs, 220) ?? 0;
      const extrusionZ = dxfNumber(record.pairs, 230) ?? 1;
      const vertices: Array<{x:number;y:number;bulge:number;z:number}> = [];
      let cursor = recordIndex + 1;
      while (cursor < records.length && records[cursor].type === "VERTEX") {
        const vertex = records[cursor];
        const x = dxfNumber(vertex.pairs, 10);
        const y = dxfNumber(vertex.pairs, 20);
        const z = dxfNumber(vertex.pairs, 30) ?? 0;
        const bulge = dxfNumber(vertex.pairs, 42) ?? 0;
        if (x === null || y === null || !Number.isFinite(z) || !Number.isFinite(bulge)) {
          vertices.length = 0;
          break;
        }
        vertices.push({x,y:-y,z,bulge});
        cursor++;
      }
      const hasSeqEnd = cursor < records.length && records[cursor].type === "SEQEND";
      if (hasSeqEnd) recordIndex = cursor;
      const unsupportedFlags = (flags & (2 | 4 | 8 | 16 | 64)) !== 0;
      const planar = vertices.length >= 2 && vertices.every(vertex => Math.abs(vertex.z - vertices[0].z) <= 1e-8);
      const standardExtrusion = Math.abs(extrusionX) <= 1e-8 && Math.abs(extrusionY) <= 1e-8 && Math.abs(extrusionZ - 1) <= 1e-8;
      const closed = (flags & 1) === 1;
      const expanded: {x:number;y:number}[] = [];
      const maxExpandedPoints = Math.min(10000, 20000 - pointCount);
      let expansionLimitExceeded = false;
      const segmentCount = closed ? vertices.length : Math.max(0, vertices.length - 1);
      for (let index = 0; index < vertices.length && !expansionLimitExceeded; index++) {
        const start = vertices[index];
        if (expanded.length >= maxExpandedPoints) {
          expansionLimitExceeded = true;
          break;
        }
        expanded.push({x:start.x,y:start.y});
        if (index >= segmentCount || start.bulge === 0) continue;
        const end = vertices[(index + 1) % vertices.length];
        const dx = end.x - start.x, dy = end.y - start.y;
        const chord = Math.hypot(dx,dy);
        if (chord === 0) continue;
        const sweep = 4 * Math.atan(start.bulge);
        const radius = chord * (1 + start.bulge * start.bulge) / (4 * Math.abs(start.bulge));
        const offset = chord * (1 - start.bulge * start.bulge) / (4 * start.bulge);
        const centerX = (start.x + end.x) / 2 - (dy / chord) * offset;
        const centerY = (start.y + end.y) / 2 + (dx / chord) * offset;
        const startAngle = Math.atan2(start.y-centerY,start.x-centerX);
        const step = Math.max(0.01, Math.min(Math.PI/18, radius > 0.5
          ? 2*Math.acos(Math.max(-1,1-Math.min(0.5/unitScale,radius)/radius))
          : Math.PI/18));
        const steps = Math.min(2048,Math.max(1,Math.ceil(Math.abs(sweep)/step)));
        for (let part=1;part<steps;part++) {
          if (expanded.length >= maxExpandedPoints) {
            expansionLimitExceeded = true;
            break;
          }
          const angle=startAngle+sweep*part/steps;
          expanded.push({x:centerX+radius*Math.cos(angle),y:centerY+radius*Math.sin(angle)});
        }
      }
      imported = hasSeqEnd && !unsupportedFlags && standardExtrusion && planar &&
        !expansionLimitExceeded && vertices.length >= 2 &&
        addShape(closed && vertices.length >= 3 ? "poly" : "pen",expanded,layer);
      if (expansionLimitExceeded) {
        addWarning("تم تخطي POLYLINE لأن تقسيم الأقواس يتجاوز حد النقاط المسموح للرسم.");
      } else if (!imported) {
        addWarning("تم تخطي POLYLINE غير مكتمل أو ثلاثي الأبعاد أو غير مستوٍ أو يستخدم اتجاه Extrusion غير مدعوم.");
      }
    } else if (record.type === "ELLIPSE") {
      const cx=dxfNumber(record.pairs,10), cy=dxfNumber(record.pairs,20);
      const majorX=dxfNumber(record.pairs,11), majorY=dxfNumber(record.pairs,21);
      const ratio=dxfNumber(record.pairs,40);
      const start=dxfNumber(record.pairs,41) ?? 0;
      const end=dxfNumber(record.pairs,42) ?? 2*Math.PI;
      const extrusionX=dxfNumber(record.pairs,210) ?? 0;
      const extrusionY=dxfNumber(record.pairs,220) ?? 0;
      const extrusionZ=dxfNumber(record.pairs,230) ?? 1;
      if (cx !== null && cy !== null && majorX !== null && majorY !== null &&
          Math.hypot(majorX,majorY) > 0 && ratio !== null && ratio > 0 && ratio <= 1 &&
          Number.isFinite(start) && Number.isFinite(end) &&
          Math.abs(extrusionX) <= 1e-8 && Math.abs(extrusionY) <= 1e-8 && Math.abs(extrusionZ-1) <= 1e-8) {
        const majorLength=Math.hypot(majorX,majorY);
        let sweep=end-start;
        if (Math.abs(sweep) < 1e-10) sweep=2*Math.PI;
        else if (sweep < 0) sweep += 2*Math.PI;
        if (sweep > 2*Math.PI + 1e-8) sweep = Number.NaN;
        const maxRadius=majorLength;
        const estimatedSteps=Math.ceil(Math.abs(sweep)/(Math.PI/36));
        const steps=Math.max(24,Math.min(720,estimatedSteps));
        const closed=Math.abs(Math.abs(sweep)-2*Math.PI)<1e-8;
        const sampleCount=closed?steps:steps+1;
        const points:{x:number;y:number}[]=[];
        for(let index=0;index<sampleCount;index++){
          const angle=start+sweep*index/steps;
          const cos=Math.cos(angle),sin=Math.sin(angle);
          points.push({
            x:cx+majorX*cos-majorY*ratio*sin,
            y:-(cy+majorY*cos+majorX*ratio*sin)
          });
        }
        imported=addShape(closed?"poly":"arc",points,layer);
      }
      if(!imported) addWarning("تم تخطي ELLIPSE لوجود محاور أو نسبة أو اتجاه غير صالح أو حدود نقاط غير مسموحة.");
    } else if (record.type === "ARC") {
      const x = dxfNumber(record.pairs, 10), y = dxfNumber(record.pairs, 20);
      const radius = dxfNumber(record.pairs, 40), startAngle = dxfNumber(record.pairs, 50), endAngle = dxfNumber(record.pairs, 51);
      if (x !== null && y !== null && radius !== null && radius > 0 && startAngle !== null && endAngle !== null) {
        let sweep = (endAngle - startAngle + 360) % 360;
        if (sweep === 0) sweep = 360;
        const points = Array.from({length:33},(_,index)=>{
          const angle=(startAngle+sweep*index/32)*Math.PI/180;
          return {x:x+radius*Math.cos(angle),y:-(y+radius*Math.sin(angle))};
        });
        imported = addShape("arc", points, layer);
      }
      if (!imported) addWarning("تم تخطي ARC لوجود مركز أو نصف قطر أو زوايا غير صالحة.");
    } else if (record.type !== "SEQEND" && record.type !== "ENDSEC") {
      unsupported.set(record.type, (unsupported.get(record.type) ?? 0) + 1);
    }
    if (shapes.length >= 5000) {
      addWarning("تم الوصول إلى الحد الأقصى البالغ 5,000 عنصر؛ لم تتم معالجة بقية الملف.");
      break;
    }
  }

  // Unit assumptions matter only when the file actually contains entities.
  // Keep structurally empty DXF files classified as empty rather than warning-only imports.
  if (records.length > 0) {
    if (unitsCode === 0) {
      addWarning("ملف DXF يحدد وحدات غير معرّفة؛ تم تفسير القيم على أنها mm.");
    } else if (unitsCode === null) {
      addWarning("ملف DXF لا يحدد قيمة INSUNITS صالحة؛ تم افتراض mm. تحقق من الوحدات الأصلية قبل اعتماد الأبعاد.");
    } else if (!Object.prototype.hasOwnProperty.call(millimetersPerUnit, unitsCode)) {
      addWarning("وحدة DXF غير مدعومة للتحويل؛ تم تفسير القيم على أنها mm.");
    }
  }

  if (unsupported.size) {
    const summary = [...unsupported.entries()].map(([type,count]) => `${type} (${count})`).join("، ");
    addWarning(`عناصر DXF غير مدعومة وتم تجاهلها: ${summary}. الأنواع المدعومة حالياً: LINE وCIRCLE وLWPOLYLINE وPOLYLINE وELLIPSE وARC.`);
  }
  if (layers.size > 100) return null;
  if (pointCount >= 20000) addWarning("تم الوصول إلى حد 20,000 نقطة؛ قد تكون بعض العناصر قد تخطّيت.");
  if (!shapes.length && !warnings.length) return null;
  return { shapes, layers: [...layers], warnings };
}
