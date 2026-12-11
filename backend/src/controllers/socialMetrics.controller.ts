/**
 * Controller metrik search share untuk `SocialPost`.
 *
 * Endpoint ini hanya menerima post milik Sanata sendiri — service yang
 * memutuskan. Controller ini hanya parses payload, memanggil service, lalu
 * mengembalikan bentuk `{ success: true, data }`.
 */

import { Request, Response } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { recordAudit } from "@/services/auditLog.service";
import { updateOwnPostMetrics } from "@/services/socialMetrics.service";
import { socialPostMetricsSchema } from "@/validators/socialMetrics.validator";

/**
 * PATCH /api/social/posts/:id/metrics
 *
 * Menyimpan metrik traffic pencarian untuk satu post. `searchShare` tidak
 * pernah diterima dari klien — schema memakai `strict()` sehingga field
 * asing (termasuk `searchShare`) ditolak sebelum menyentuh database.
 */
export const updatePostMetrics = asyncHandler(async (req: Request, res: Response) => {
  const input = socialPostMetricsSchema.parse(req.body);
  const data = await updateOwnPostMetrics(req.params.id, input);

  await recordAudit({
    userId: req.user!.sub,
    action: "UPDATE",
    entity: "SocialPost",
    entityId: data.postId,
    meta: {
      searchViews: data.searchViews,
      totalViews: data.totalViews,
      searchShare: data.searchShare,
    },
  });

  res.json({ success: true, data });
});
