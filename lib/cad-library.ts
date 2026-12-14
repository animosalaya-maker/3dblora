export type CadLibraryKind = "plate" | "flange" | "shaft" | "bolt" | "washer" | "bearing" | "gear" | "pulley" | "bracket" | "spring" | "key";
export type CadLibraryShape = {
  id: number;
  type: "line" | "rect" | "circle" | "poly" | "pen";
  points: { x: number; y: number }[];
  layer: string;
};

type TemplateShape = { type: CadLibraryShape["type"]; points: { x: number; y: number }[] };
const circle = (center: {x:number;y:number}, radius: number): TemplateShape =>
  ({ type: "circle", points: [center, { x: center.x + radius, y: center.y }] });
const line = (a: {x:number;y:number}, b: {x:number;y:number}): TemplateShape =>
  ({ type: "line", points: [a, b] });

/** Returns reusable schematic 2D mechanical profiles in millimetres, not manufacturing-certified geometry. */
export function createCadLibraryShapes(
  kind: CadLibraryKind,
  startingId: number,
  layer: string
): CadLibraryShape[] {
  if (!Number.isSafeInteger(startingId) || startingId < 0) {
    throw new RangeError("CAD library starting ID must be a non-negative safe integer.");
  }
  if (!layer.trim() || layer.length > 255 || /[\u0000-\u001f\u007f]/.test(layer)) {
    throw new TypeError("CAD library layer name is invalid.");
  }

  const templates: Record<CadLibraryKind, TemplateShape[]> = {
    plate: [
      { type: "rect", points: [{ x: 380, y: 250 }, { x: 620, y: 370 }] },
      ...[{ x: 405, y: 275 }, { x: 595, y: 275 }, { x: 405, y: 345 }, { x: 595, y: 345 }]
        .map(point => circle(point, 9))
    ],
    flange: [
      circle({ x: 500, y: 310 }, 80), circle({ x: 500, y: 310 }, 25),
      ...[{ x: 500, y: 260 }, { x: 550, y: 310 }, { x: 500, y: 360 }, { x: 450, y: 310 }]
        .map(point => circle(point, 7))
    ],
    shaft: [
      { type: "rect", points: [{ x: 410, y: 295 }, { x: 590, y: 325 }] },
      line({ x: 390, y: 310 }, { x: 610, y: 310 }),
      line({ x: 410, y: 285 }, { x: 410, y: 335 }),
      line({ x: 590, y: 285 }, { x: 590, y: 335 })
    ],
    bolt: [
      { type: "poly", points: [{x:470,y:270},{x:530,y:270},{x:550,y:290},{x:550,y:330},{x:530,y:350},{x:470,y:350},{x:450,y:330},{x:450,y:290}] },
      { type: "rect", points: [{x:490,y:350},{x:510,y:470}] },
      line({x:490,y:390},{x:510,y:390}), line({x:490,y:410},{x:510,y:410}),
      line({x:490,y:430},{x:510,y:430}), line({x:490,y:450},{x:510,y:450})
    ],
    washer: [circle({x:500,y:310},70), circle({x:500,y:310},32)],
    bearing: [
      circle({x:500,y:310},90), circle({x:500,y:310},62), circle({x:500,y:310},28),
      ...Array.from({length:8},(_,i)=>{const a=i*Math.PI/4;return circle({x:500+45*Math.cos(a),y:310+45*Math.sin(a)},8);})
    ],
    gear: [{
      type:"poly",
      points:Array.from({length:32},(_,i)=>{const a=-Math.PI/2+i*Math.PI*2/32,r=i%4===0||i%4===1?95:78;return{x:500+r*Math.cos(a),y:310+r*Math.sin(a)};})
    },circle({x:500,y:310},22)],
    pulley: [circle({x:500,y:310},95),circle({x:500,y:310},72),circle({x:500,y:310},24)],
    bracket: [
      {type:"poly",points:[{x:420,y:250},{x:470,y:250},{x:470,y:390},{x:610,y:390},{x:610,y:440},{x:420,y:440}]},
      circle({x:445,y:285},10),circle({x:575,y:415},10)
    ],
    spring: [{
      type:"pen",
      points:Array.from({length:25},(_,i)=>({x:480+(i%2===0?-1:1)*22,y:230+i*7}))
    }],
    key: [
      {type:"rect",points:[{x:480,y:250},{x:520,y:430}]},
      line({x:480,y:310},{x:520,y:310}),line({x:480,y:370},{x:520,y:370})
    ]
  };

  const template = templates[kind];
  if (startingId + template.length - 1 > Number.MAX_SAFE_INTEGER) {
    throw new RangeError("CAD library shape IDs exceed the safe integer range.");
  }
  return template.map((shape, index) => ({ ...shape, id: startingId + index, layer }));
}
