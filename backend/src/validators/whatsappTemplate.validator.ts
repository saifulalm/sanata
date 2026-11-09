import { z } from "zod";

/**
 * Template pesan WhatsApp.
 *
 * Placeholder ditulis dalam kurung kurung ganda, contoh `{{nama}}`.
 * Bila `variables` dikosongkan, server mendeteksi placeholder sendiri.
 */
export const whatsappTemplateSchema = z.object({
  name: z.string().min(2).max(120),
  category: z.string().max(60).optional().nullable(),
  content: z.string().min(5).max(10000),
  variables: z.array(z.string().min(1).max(60)).max(30).optional(),
  isActive: z.boolean().optional(),
});

export const whatsappTemplateUpdateSchema = whatsappTemplateSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Setidaknya satu field template harus dikirim.",
  });

export type WhatsappTemplateInput = z.infer<typeof whatsappTemplateSchema>;
export type WhatsappTemplateUpdateInput = z.infer<typeof whatsappTemplateUpdateSchema>;
