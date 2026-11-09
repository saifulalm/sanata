import { Request, Response } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { recordAudit } from "@/services/auditLog.service";
import * as templateService from "@/services/whatsappTemplate.service";
import {
  whatsappTemplateSchema,
  whatsappTemplateUpdateSchema,
} from "@/validators/whatsappTemplate.validator";

export const listTemplates = asyncHandler(async (req: Request, res: Response) => {
  const { search, category, isActive } = req.query as Record<string, string | undefined>;

  const templates = await templateService.listTemplates({
    search: search?.trim() || undefined,
    category: category?.trim() || undefined,
    isActive: isActive === undefined ? undefined : isActive === "true",
  });

  res.json({ success: true, data: templates });
});

export const getTemplate = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await templateService.getTemplate(req.params.id) });
});

export const createTemplate = asyncHandler(async (req: Request, res: Response) => {
  const input = whatsappTemplateSchema.parse(req.body);
  const template = await templateService.createTemplate(input);

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "WhatsAppTemplate",
    entityId: template.id,
    meta: { name: template.name, category: template.category },
  });

  res.status(201).json({ success: true, data: template });
});

export const updateTemplate = asyncHandler(async (req: Request, res: Response) => {
  const input = whatsappTemplateUpdateSchema.parse(req.body);
  const template = await templateService.updateTemplate(req.params.id, input);

  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "WhatsAppTemplate",
    entityId: template.id,
    meta: { name: template.name, isActive: template.isActive },
  });

  res.json({ success: true, data: template });
});

export const deleteTemplate = asyncHandler(async (req: Request, res: Response) => {
  const result = await templateService.deleteTemplate(req.params.id);

  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "WhatsAppTemplate",
    entityId: req.params.id,
  });

  res.json({ success: true, data: result });
});
