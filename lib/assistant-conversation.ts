import { z } from "zod";

export const assistantConversationTargetSchema = z.object({
  scope: z.enum(["ACCOUNT", "PROJECT_PRIVATE"]),
  projectId: z.string().uuid().optional()
}).strict().superRefine((value, context) => {
  if (value.scope === "ACCOUNT" && value.projectId !== undefined) {
    context.addIssue({ code: "custom", path: ["projectId"], message: "Account conversations cannot reference a project." });
  }
  if (value.scope === "PROJECT_PRIVATE" && value.projectId === undefined) {
    context.addIssue({ code: "custom", path: ["projectId"], message: "A project is required for a private project conversation." });
  }
});

export type AssistantConversationTarget = z.infer<typeof assistantConversationTargetSchema>;
