import { z } from "zod";

export const engineeringCategorySchema = z.enum(["electronics", "wheelchair", "mechanical"]);

export const engineeringProjectModelSchema = z.object({
  schemaVersion: z.literal(1),
  domain: z.literal("engineering"),
  kind: engineeringCategorySchema,
  units: z.enum(["mm", "inch"]).default("mm"),
  dimensions: z.object({
    width: z.number().positive().max(10000),
    height: z.number().positive().max(10000),
    depth: z.number().positive().max(10000)
  }).strict(),
  notes: z.string().max(4000).default("")
}).strict();

export type EngineeringProjectModel = z.infer<typeof engineeringProjectModelSchema>;

export const engineeringKinds = [
  { id: "electronics", title: "التصميم الإلكتروني", subtitle: "لوحات PCB وتوزيع المكونات والأغلفة", description: "مخططات الدوائر، أبعاد اللوحة، مواقع المكونات، نقاط التوصيل، وغلاف الجهاز." },
  { id: "wheelchair", title: "كرسي متحرك هندسي", subtitle: "هيكل وعجلات ومقعد وأنظمة حركة", description: "تصميم الهيكل، قاعدة المقعد، العجلات، مساند القدمين واليدين، مع فحص الثبات والخلوص." },
  { id: "mechanical", title: "قطع ميكانيكية", subtitle: "محاور وتروس ووصلات وتجميعات", description: "أجزاء ميكانيكية بارامترية وتجميعها وفحص الأبعاد والتداخلات." }
] as const;
