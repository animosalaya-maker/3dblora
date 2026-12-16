import { z } from "zod";
export const libraryMeasurementInput = z.object({
  name: z.string().trim().min(1).max(80),
  value: z.number().finite().positive().max(1_000_000),
  unitCode: z.string().trim().min(1).max(20)
}).strict();
export const libraryItemInput = z.object({
  code: z.string().trim().min(2).max(80).regex(/^[A-Za-z0-9_-]+$/),
  name: z.string().trim().min(2).max(180),
  description: z.string().trim().min(1).max(1000),
  specialtyCode: z.string().trim().min(1).max(40),
  typeCode: z.string().trim().min(1).max(40),
  materialCode: z.string().trim().max(40).nullable().optional(),
  standardCode: z.string().trim().max(80).nullable().optional(),
  sourceCode: z.string().trim().min(1).max(50),
  licenseCode: z.string().trim().min(1).max(50),
  accuracyCode: z.string().trim().min(1).max(50),
  unitCode: z.string().trim().min(1).max(20),
  studioShape: z.enum(["box","cylinder","ring"]).nullable().optional(),
  measurements: z.array(libraryMeasurementInput).max(30)
}).strict();
