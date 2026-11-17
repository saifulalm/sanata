/**
 * Controller kredensial API.
 *
 * Semua mutasi dicatat di audit log karena nilainya berupa rahasia —
 * admin perlu bisa ditelusuri siapa yang menambah atau mengubah API key.
 */

import { Request, Response } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { recordAudit } from "@/services/auditLog.service";
import { aiService } from "@/services/ai.service";
import * as credentialService from "@/services/apiCredential.service";
import { listCredentialStatus as listCredentialStatusReport } from "@/services/credentialResolver.service";
import {
  apiCredentialCreateSchema,
  apiCredentialListSchema,
  apiCredentialUpdateSchema,
} from "@/validators/apiCredential.validator";

export const listCredentialStatus = asyncHandler(async (_req: Request, res: Response) => {
  res.json({ success: true, data: await listCredentialStatusReport() });
});

export const listCredentials = asyncHandler(async (req: Request, res: Response) => {
  const query = apiCredentialListSchema.parse(req.query);
  const data = await credentialService.listCredentials(query);
  res.json({ success: true, data });
});

export const getCredential = asyncHandler(async (req: Request, res: Response) => {
  res.json({ success: true, data: await credentialService.getCredential(req.params.id) });
});

export const createCredential = asyncHandler(async (req: Request, res: Response) => {
  const input = apiCredentialCreateSchema.parse(req.body);
  const credential = await credentialService.createCredential(input);

  // Kredensial AI baru harus langsung dipakai tanpa menunggu cache habis.
  aiService.invalidate();

  await recordAudit({
    userId: req.user!.sub,
    action: "CREATE",
    entity: "ApiCredential",
    entityId: credential.id,
    // Rahasia tidak ikut dicatat — cukup penyedia dan label-nya.
    meta: { provider: credential.provider, label: credential.label },
  });

  res.status(201).json({ success: true, data: credential });
});

export const updateCredential = asyncHandler(async (req: Request, res: Response) => {
  const input = apiCredentialUpdateSchema.parse(req.body);
  const credential = await credentialService.updateCredential(req.params.id, input);

  // Penyimpanan kredensial memengaruhi konfigurasi aktif — cache dibuang.
  aiService.invalidate();

  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "ApiCredential",
    entityId: credential.id,
    meta: {
      provider: credential.provider,
      label: credential.label,
      isEnabled: credential.isEnabled,
      secretChanged: input.secret !== undefined,
    },
  });

  res.json({ success: true, data: credential });
});

export const deleteCredential = asyncHandler(async (req: Request, res: Response) => {
  const result = await credentialService.deleteCredential(req.params.id);

  aiService.invalidate();

  await recordAudit({
    userId: req.user!.sub,
    action: "DELETE",
    entity: "ApiCredential",
    entityId: req.params.id,
  });

  res.json({ success: true, data: result });
});
