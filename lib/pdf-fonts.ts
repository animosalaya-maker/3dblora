import { readFile } from "node:fs/promises";
import { join } from "node:path";
import fontkit from "@pdf-lib/fontkit";
import type { PDFDocument, PDFPage, PDFFont } from "pdf-lib";

export { shapeArabicText } from "./pdf-arabic";
import { shapeArabicText } from "./pdf-arabic";

export function drawPdfText(page:PDFPage,value:string,options:Parameters<PDFPage["drawText"]>[1]):void {
  page.drawText(shapeArabicText(value),options);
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
  return {regular,bold};
}
