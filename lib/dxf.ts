import { cabinetModelSchema, buildCabinetCutListDetailed } from "@/lib/cutlist";
import { buildFurnitureProductCutList, type FurnitureProductSpec } from "@/lib/furniture-products";

type Entity = string[];

function line(x1: number, y1: number, x2: number, y2: number, layer = "OUTLINE"): Entity {
  return ["0","LINE","8",layer,"10",String(x1),"20",String(y1),"30","0","11",String(x2),"21",String(y2),"31","0"];
}
function textEntity(value: string, x: number, y: number, height = 35, layer = "ANNOTATION"): Entity {
  const safe = value.replace(/[\r\n]/g, " ").replace(/[<>]/g, "");
  return ["0","TEXT","8",layer,"10",String(x),"20",String(y),"30","0","40",String(height),"1",safe];
}
function horizontalDimension(x1: number, x2: number, y: number, referenceY: number, value: number): Entity[] {
  const arrow = 22;
  const mid = (x1 + x2) / 2;
  return [
    line(x1, referenceY, x1, y - 18, "ANNOTATION"),
    line(x2, referenceY, x2, y - 18, "ANNOTATION"),
    line(x1, y, x2, y, "ANNOTATION"),
    line(x1, y, x1 + arrow, y + arrow / 2, "ANNOTATION"),
    line(x1, y, x1 + arrow, y - arrow / 2, "ANNOTATION"),
    line(x2, y, x2 - arrow, y + arrow / 2, "ANNOTATION"),
    line(x2, y, x2 - arrow, y - arrow / 2, "ANNOTATION"),
    textEntity(String(value) + " mm", mid - String(value).length * 9, y + 24, 28, "ANNOTATION")
  ];
}
function verticalDimension(y1: number, y2: number, x: number, referenceX: number, value: number): Entity[] {
  const arrow = 22;
  const mid = (y1 + y2) / 2;
  return [
    line(referenceX, y1, x + 18, y1, "ANNOTATION"),
    line(referenceX, y2, x + 18, y2, "ANNOTATION"),
    line(x, y1, x, y2, "ANNOTATION"),
    line(x, y1, x + arrow / 2, y1 + arrow, "ANNOTATION"),
    line(x, y1, x - arrow / 2, y1 + arrow, "ANNOTATION"),
    line(x, y2, x + arrow / 2, y2 - arrow, "ANNOTATION"),
    line(x, y2, x - arrow / 2, y2 - arrow, "ANNOTATION"),
    textEntity(String(value) + " mm", x + 30, mid, 28, "ANNOTATION")
  ];
}
function rectangle(x: number, y: number, width: number, height: number, layer = "OUTLINE"): Entity[] {
  return [line(x,y,x+width,y,layer),line(x+width,y,x+width,y+height,layer),line(x+width,y+height,x,y+height,layer),line(x,y+height,x,y,layer)];
}

export function buildCabinetDxf(input: unknown): string {
  const s = cabinetModelSchema.parse(input);
  const entities: Entity[] = [];
  const x = 0, y = 0, gap = 3;
  const doorWidth = (s.width - gap * (s.doors + 1)) / s.doors;
  entities.push(...rectangle(x,y,s.width,s.height));
  for (let i=1;i<s.doors;i++) {
    const dx = gap + i * doorWidth + (i-1) * gap;
    entities.push(line(dx,y,dx,y+s.height,"DOORS"));
  }
  for(let i=0;i<s.shelves;i++){
    const sy = (s.height/(s.shelves+1))*(i+1);
    entities.push(line(s.thickness,sy,s.width-s.thickness,sy,"SHELVES"));
  }
  entities.push(...rectangle(s.width+500,y,s.depth,s.height,"SIDE"));
  entities.push(...horizontalDimension(0, s.width, -210, 0, s.width));
  entities.push(...verticalDimension(0, s.height, s.width + 210, s.width, s.height));
  entities.push(...horizontalDimension(s.width + 500, s.width + 500 + s.depth, -210, 0, s.depth));
  entities.push(textEntity("BLORA CAD - FRONT ELEVATION",0,s.height+140));
  entities.push(textEntity("WIDTH: "+s.width+" mm",0,-100));
  entities.push(textEntity("HEIGHT: "+s.height+" mm",s.width+40,s.height/2));
  entities.push(textEntity("SIDE DEPTH: "+s.depth+" mm",s.width+500,-100));
  entities.push(textEntity("UNITS: MILLIMETERS",0,s.height+220,25,"ANNOTATION"));
  entities.push(textEntity("INDIVIDUAL PART DETAILS - SCHEMATIC SCALE",0,-520,32,"ANNOTATION"));
  const cutParts = buildCabinetCutListDetailed(s).parts;
  cutParts.forEach((part, index) => {
    const col = index % 3;
    const row = Math.floor(index / 3);
    const px = col * 1250;
    const py = -700 - row * 720;
    const scale = Math.min(0.12, 850 / part.lengthMm, 350 / part.widthMm);
    const pw = part.lengthMm * scale;
    const ph = part.widthMm * scale;
    entities.push(textEntity(part.part.toUpperCase() + " x" + part.quantity, px, py + ph + 65, 25, "ANNOTATION"));
    entities.push(...rectangle(px, py, pw, ph, "OUTLINE"));
    entities.push(...horizontalDimension(px, px + pw, py - 65, py, part.lengthMm));
    entities.push(...verticalDimension(py, py + ph, px + pw + 55, px + pw, part.widthMm));
    entities.push(textEntity("THK: " + part.thicknessMm + " mm", px, py - 125, 20, "ANNOTATION"));
  });
  const header = ["0","SECTION","2","HEADER","9","$ACADVER","1","AC1009","9","$INSUNITS","70","4","0","ENDSEC","0","SECTION","2","TABLES","0","TABLE","2","LAYER","70","5"];
  const layers = ["OUTLINE","DOORS","SHELVES","SIDE","ANNOTATION"];
  const table = layers.flatMap((name,index)=>["0","LAYER","2",name,"70","0","62",String(index===0?7:index===1?3:index===2?4:index===3?5:2),"6","CONTINUOUS"]);
  const footer = ["0","ENDTAB","0","ENDSEC","0","SECTION","2","ENTITIES",...entities.flat(),"0","ENDSEC","0","EOF"];
  return [...header,...table,...footer].join("\r\n")+"\r\n";
}


/** Creates a millimetre DXF concept sheet for table/chair elevations and individual cut parts. */
/** Creates a millimetre DXF concept sheet for all supported configurable furniture types. */
export function buildFurnitureProductDxf(input: FurnitureProductSpec): string {
  const spec = input;
  const cutList = buildFurnitureProductCutList(spec);
  const entities: Entity[] = [];
  const width = spec.widthMm;
  const depth = spec.kind === "bed" ? spec.lengthMm : spec.depthMm;
  const height = spec.kind === "bed" ? spec.headboardHeightMm : spec.heightMm;

  entities.push(...rectangle(0, 0, width, height));
  entities.push(...rectangle(width + 500, 0, depth, height, "SIDE"));

  if (spec.kind === "table") {
    const legInset = spec.legInsetMm + spec.legSectionMm;
    for (const x of [legInset, width - legInset - spec.legSectionMm]) {
      entities.push(...rectangle(x, 0, spec.legSectionMm, height - spec.topThicknessMm, "PARTS"));
    }
    entities.push(line(0, height - spec.topThicknessMm, width, height - spec.topThicknessMm, "PARTS"));
  } else if (spec.kind === "chair") {
    entities.push(line(0, spec.seatHeightMm, width, spec.seatHeightMm, "PARTS"));
    entities.push(line(0, spec.heightMm - 100, width, spec.heightMm - 100, "PARTS"));
    entities.push(line(width + 500, spec.seatHeightMm, width + 500 + depth, spec.seatHeightMm, "PARTS"));
  } else if (spec.kind === "bed") {
    const railTop = spec.platformHeightMm;
    entities.push(line(0, railTop, width, railTop, "PARTS"));
    entities.push(line(width + 500, railTop, width + 500 + depth, railTop, "PARTS"));
    entities.push(line(0, height, width, height, "PARTS"));
    entities.push(textEntity("SLATS: " + spec.slatCount, 0, height + 65, 25, "ANNOTATION"));
  } else {
    const shelfGap = height / (spec.shelfCount + 1);
    for (let i = 1; i <= spec.shelfCount; i++) {
      const y = shelfGap * i;
      entities.push(line(spec.boardThicknessMm, y, width - spec.boardThicknessMm, y, "PARTS"));
      entities.push(line(width + 500 + spec.boardThicknessMm, y, width + 500 + depth - spec.boardThicknessMm, y, "PARTS"));
    }
  }

  entities.push(...horizontalDimension(0, width, -210, 0, width));
  entities.push(...verticalDimension(0, height, width + 210, width, height));
  entities.push(...horizontalDimension(width + 500, width + 500 + depth, -210, 0, depth));
  entities.push(textEntity("BLORA CAD - " + spec.kind.toUpperCase() + " FRONT ELEVATION", 0, height + 140));
  entities.push(textEntity("SIDE ELEVATION", width + 500, height + 140));
  entities.push(textEntity("UNITS: MILLIMETERS - CONCEPT ONLY", 0, height + 220, 25, "ANNOTATION"));
  entities.push(textEntity("INDIVIDUAL CUT PARTS", 0, -520, 32, "ANNOTATION"));

  cutList.parts.forEach((part, index) => {
    const col = index % 3;
    const row = Math.floor(index / 3);
    const px = col * 1250;
    const py = -700 - row * 720;
    const scale = Math.min(0.12, 850 / part.lengthMm, 350 / part.widthMm);
    const pw = part.lengthMm * scale;
    const ph = part.widthMm * scale;
    entities.push(textEntity(part.part.toUpperCase() + " x" + part.quantity, px, py + ph + 65, 25, "ANNOTATION"));
    entities.push(...rectangle(px, py, pw, ph, "PARTS"));
    entities.push(...horizontalDimension(px, px + pw, py - 65, py, part.lengthMm));
    entities.push(...verticalDimension(py, py + ph, px + pw + 55, px + pw, part.widthMm));
    entities.push(textEntity("THK: " + part.thicknessMm + " mm", px, py - 125, 20, "ANNOTATION"));
  });

  const layers = ["OUTLINE", "SIDE", "PARTS", "ANNOTATION"];
  const header = ["0","SECTION","2","HEADER","9","$ACADVER","1","AC1009","9","$INSUNITS","70","4","0","ENDSEC","0","SECTION","2","TABLES","0","TABLE","2","LAYER","70",String(layers.length)];
  const table = layers.flatMap((name,index)=>["0","LAYER","2",name,"70","0","62",String(index===0?7:index===1?5:index===2?3:2),"6","CONTINUOUS"]);
  const footer = ["0","ENDTAB","0","ENDSEC","0","SECTION","2","ENTITIES",...entities.flat(),"0","ENDSEC","0","EOF"];
  return [...header,...table,...footer].join("\\r\\n")+"\\r\\n";
}
