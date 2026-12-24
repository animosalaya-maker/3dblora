import { readFile } from "node:fs/promises";
import { join } from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { StandardFonts, type PDFDocument, type PDFPage, type PDFFont } from "pdf-lib";

const LATIN_PARTNER=new WeakMap<PDFFont,PDFFont>();
/** Helvetica (WinAnsi) cannot encode everything; unknown characters become "?". */
const winAnsiSafe=(v:string)=>v.replace(/[^\x20-\x7e\u00a0-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac]/g,"?");

export { shapeArabicText } from "./pdf-arabic";
import { hasArabicText, pdfVisualRuns } from "./pdf-arabic";

/** Draws a line of text; Arabic is shaped by the embedded font (fontkit) and mixed Arabic/Latin is ordered right to left. */
export function drawPdfText(page:PDFPage,value:string,options:Parameters<PDFPage["drawText"]>[1]):void {
  const font=options?.font,latin=font?LATIN_PARTNER.get(font):undefined;
  if(!font||(!latin&&!hasArabicText(value))){page.drawText(value,options);return;}
  const size=options.size??12,angle=((options.rotate&&"angle" in options.rotate)?options.rotate.angle:0)*Math.PI/180;
  let x=options.x??0,y=options.y??0;
  const runs=pdfVisualRuns(value);
  for(const run of runs){
    const runFont=latin&&!hasArabicText(run)?latin:font,text=runFont===latin?winAnsiSafe(run):run;
    page.drawText(text,{...options,font:runFont,x,y,...(runs.length>1?{maxWidth:undefined}:{})});
    const w=runFont.widthOfTextAtSize(text,size);
    x+=Math.cos(angle)*w;y+=Math.sin(angle)*w;
  }
}

export async function embedArabicPdfFonts(pdf:PDFDocument):Promise<{regular:PDFFont;bold:PDFFont}> {
  pdf.registerFontkit(fontkit);
  const directory=join(process.cwd(),"public","fonts");
  const [regularBytes,boldBytes]=await Promise.all([
    readFile(join(directory,"NotoSansArabic-Regular.ttf")),
    readFile(join(directory,"NotoSansArabic-Bold.ttf"))
  ]);
  const [regular,bold]=await Promise.all([
    pdf.embedFont(regularBytes,{subset:true}),
    pdf.embedFont(boldBytes,{subset:true})
  ]);
  // Noto Sans Arabic has no Latin letters: Latin runs drawn "in" these fonts use Helvetica instead.
  const [latin,latinBold]=await Promise.all([pdf.embedFont(StandardFonts.Helvetica),pdf.embedFont(StandardFonts.HelveticaBold)]);
  LATIN_PARTNER.set(regular,latin);LATIN_PARTNER.set(bold,latinBold);
  return {regular,bold};
}
