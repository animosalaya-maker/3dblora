import { NextRequest, NextResponse } from "next/server";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { db } from "@/lib/db";
import { accessibleProjectWhere } from "@/lib/project-access";
import { getCurrentUser } from "@/lib/auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { buildCabinetCutList } from "@/lib/cutlist";
import { buildFurnitureProductCutList, type FurnitureProductSpec } from "@/lib/furniture-products";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: Context) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "يلزم تسجيل الدخول." }, { status: 401 });
  try {
    const limit = await enforceRateLimit(user.id, "projects");
    if (!limit.success) return NextResponse.json({ error: "طلبات التصدير كثيرة، حاول لاحقاً." }, { status: 429 });
  } catch (error) {
    if (error instanceof Error && error.message === "RATE_LIMIT_NOT_CONFIGURED") return NextResponse.json({ error: "خدمة الحماية غير مهيأة بعد." }, { status: 503 });
    return NextResponse.json({ error: "تعذر التحقق من حدّ الطلبات." }, { status: 503 });
  }

  const { id } = await context.params;
  const project = await db.project.findFirst({
    where: { id, ...accessibleProjectWhere(user.id) },
    select: { id: true, name: true, model: true, updatedAt: true }
  });
  if (!project) return NextResponse.json({ error: "المشروع غير موجود." }, { status: 404 });
  let selectedModel = project.model;
  const sectionId = request.nextUrl.searchParams.get("sectionId");
  if (sectionId) {
    const section = await db.projectSection.findFirst({
      where: { id: sectionId, projectId: id },
      select: { model: true }
    });
    if (!section) return NextResponse.json({ error: "قسم المشروع غير موجود." }, { status: 404 });
    selectedModel = section.model;
  }

  try {
    const model = selectedModel as Record<string, unknown>;
    const savedFurniture = model.furniture && typeof model.furniture === "object"
      ? model.furniture as Record<string, unknown>
      : model;
    if (savedFurniture.kind === "table" || savedFurniture.kind === "chair" || savedFurniture.kind === "bed" || savedFurniture.kind === "shelf") {
      const furniture = savedFurniture as unknown as FurnitureProductSpec;
      const cutList = buildFurnitureProductCutList(furniture);
      const pdf = await PDFDocument.create();
      pdf.setTitle("BLORA CAD - " + project.name);
      pdf.setSubject("Preliminary furniture technical sheet");
      pdf.setCreator("BLORA CAD");
      const page = pdf.addPage([842, 595]);
      const regular = await pdf.embedFont(StandardFonts.Helvetica);
      const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
      const gold = rgb(0.72, 0.58, 0.32);
      const ink = rgb(0.12, 0.13, 0.12);
      const muted = rgb(0.38, 0.39, 0.36);
      page.drawRectangle({ x: 0, y: 0, width: 842, height: 595, color: rgb(0.98, 0.975, 0.95) });
      page.drawText("BLORA CAD", { x: 42, y: 548, size: 22, font: bold, color: gold });
      page.drawText("FURNITURE TECHNICAL SHEET", { x: 42, y: 526, size: 9, font: bold, color: muted });
      const printableName = /^[\x20-\x7E]*$/.test(project.name) ? project.name.slice(0, 70) : "Furniture project";
      page.drawText(printableName, { x: 42, y: 493, size: 16, font: bold, color: ink });
      page.drawText("TYPE: " + furniture.kind.toUpperCase() + "  |  UNITS: mm  |  PRELIMINARY CONCEPT", { x: 42, y: 474, size: 8, font: regular, color: muted });
      page.drawText("OVERALL DIMENSIONS", { x: 42, y: 438, size: 9, font: bold, color: ink });
      page.drawText("WIDTH: " + furniture.widthMm + " mm", { x: 42, y: 418, size: 8, font: regular, color: muted });
      const depthValue = furniture.kind === "bed" ? furniture.lengthMm : furniture.depthMm;
      const heightValue = furniture.kind === "bed" ? furniture.headboardHeightMm : furniture.heightMm;
      page.drawText((furniture.kind === "bed" ? "LENGTH: " : "DEPTH: ") + depthValue + " mm", { x: 42, y: 402, size: 8, font: regular, color: muted });
      page.drawText((furniture.kind === "bed" ? "HEADBOARD: " : "HEIGHT: ") + heightValue + " mm", { x: 42, y: 386, size: 8, font: regular, color: muted });
      page.drawText("PRELIMINARY CUT LIST", { x: 300, y: 438, size: 9, font: bold, color: ink });
      const columns = [300, 465, 505, 575, 650, 720];
      const headings = ["PART", "QTY", "L (mm)", "W (mm)", "T (mm)", "MATERIAL"];
      headings.forEach((heading, i) => page.drawText(heading, { x: columns[i], y: 418, size: 7, font: bold, color: gold }));
      cutList.parts.forEach((part, index) => {
        const y = 400 - index * 17;
        const values = [part.part.slice(0, 24), String(part.quantity), String(part.lengthMm), String(part.widthMm), String(part.thicknessMm), part.material.slice(0, 14)];
        values.forEach((value, i) => page.drawText(value, { x: columns[i], y, size: 7, font: regular, color: ink }));
      });
      page.drawLine({ start: { x: 42, y: 142 }, end: { x: 800, y: 142 }, thickness: 0.7, color: gold });
      page.drawText("DESIGN ASSUMPTIONS / WARNINGS", { x: 42, y: 125, size: 8, font: bold, color: ink });
      cutList.warnings.slice(0, 4).forEach((warning, index) => {
        const safeWarning = warning.replace(/[^\x20-\x7E]/g, "?").slice(0, 145);
        page.drawText((index + 1) + ". " + safeWarning, { x: 42, y: 108 - index * 13, size: 6.5, font: regular, color: muted });
      });
      page.drawText("Not certified for structural safety or production. Verify joinery, loads, tolerances, stock, grain, kerf and hardware with a qualified professional.", {
        x: 42, y: 32, size: 7, font: bold, color: muted, maxWidth: 758
      });
      const bytes = await pdf.save();
      return new NextResponse(Buffer.from(bytes), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": 'attachment; filename="blora-furniture-technical-sheet.pdf"',
          "Cache-Control": "no-store"
        }
      });
    }
    const cabinetModel = {
      width: model.width, height: model.height, depth: model.depth,
      doors: model.doors, shelves: model.shelves, thickness: model.thickness, finish: model.finish
    };
    const parts = buildCabinetCutList(cabinetModel);
    const pdf = await PDFDocument.create();
    pdf.setTitle("BLORA CAD - " + project.name);
    pdf.setSubject("Furniture dimensions and preliminary cut list");
    pdf.setCreator("BLORA CAD");
    const page = pdf.addPage([842, 595]);
    const regular = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const gold = rgb(0.72, 0.58, 0.32);
    const ink = rgb(0.12, 0.13, 0.12);
    const muted = rgb(0.38, 0.39, 0.36);
    page.drawRectangle({ x: 0, y: 0, width: 842, height: 595, color: rgb(0.98, 0.975, 0.95) });
    page.drawText("BLORA CAD", { x: 42, y: 548, size: 22, font: bold, color: gold });
    page.drawText("FURNITURE TECHNICAL SHEET", { x: 42, y: 526, size: 9, font: bold, color: muted });
    const printableName = /^[\x20-\x7E]*$/.test(project.name) ? project.name.slice(0, 70) : "Furniture project";
    page.drawText(printableName, { x: 42, y: 488, size: 17, font: bold, color: ink });
    page.drawText("All dimensions in millimeters (mm)", { x: 42, y: 468, size: 9, font: regular, color: muted });

    const width = Number(model.width), height = Number(model.height), depth = Number(model.depth);
    const frontScale = Math.min(250 / width, 165 / height);
    const fw = width * frontScale, fh = height * frontScale;
    const fx = 60, fy = 265;
    page.drawText("FRONT ELEVATION", { x: fx, y: fy + fh + 17, size: 9, font: bold, color: ink });
    page.drawRectangle({ x: fx, y: fy, width: fw, height: fh, borderColor: ink, borderWidth: 1.3 });
    const doors = Number(model.doors);
    for (let i = 1; i < doors; i++) {
      const dx = fx + fw * i / doors;
      page.drawLine({ start: { x: dx, y: fy }, end: { x: dx, y: fy + fh }, thickness: 0.8, color: gold });
    }
    page.drawText("W: " + width + " mm", { x: fx, y: fy - 16, size: 8, font: regular, color: muted });
    page.drawText("H: " + height + " mm", { x: fx, y: fy + fh + 4, size: 8, font: regular, color: muted });

    const sideScale = Math.min(95 / depth, 165 / height);
    const sw = depth * sideScale, sh = height * sideScale, sx = 390, sy = 265;
    page.drawText("SIDE ELEVATION", { x: sx, y: sy + sh + 17, size: 9, font: bold, color: ink });
    page.drawRectangle({ x: sx, y: sy, width: sw, height: sh, borderColor: ink, borderWidth: 1.3 });
    page.drawText("D: " + depth + " mm", { x: sx, y: sy - 16, size: 8, font: regular, color: muted });

    page.drawText("PRELIMINARY CUT LIST", { x: 530, y: 450, size: 10, font: bold, color: ink });
    const columns = [530, 635, 675, 725, 775];
    const headings = ["PART", "QTY", "L (mm)", "W (mm)", "T (mm)"];
    headings.forEach((heading, i) => page.drawText(heading, { x: columns[i], y: 428, size: 7, font: bold, color: gold }));
    let rowY = 408;
    for (const part of parts) {
      const values = [part.part.slice(0, 16), String(part.quantity), String(part.lengthMm), String(part.widthMm), String(part.thicknessMm)];
      values.forEach((value, i) => page.drawText(value, { x: columns[i], y: rowY, size: 7, font: regular, color: ink }));
      rowY -= 18;
    }
    page.drawLine({ start: { x: 42, y: 70 }, end: { x: 800, y: 70 }, thickness: 0.7, color: gold });
    page.drawText("Preliminary planning document - verify joinery, clearances, hardware and manufacturing allowances before production.", {
      x: 42, y: 52, size: 8, font: regular, color: muted, maxWidth: 750
    });
    page.drawText("BLORA CAD  |  " + project.updatedAt.toISOString().slice(0, 10), { x: 42, y: 30, size: 7, font: regular, color: muted });

    const bytes = await pdf.save();
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="belora-technical-sheet.pdf"',
        "Cache-Control": "no-store"
      }
    });
  } catch {
    return NextResponse.json({ error: "تعذر إنشاء ملف PDF. تحقق من مواصفات التصميم." }, { status: 422 });
  }
}
