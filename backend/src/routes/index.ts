import { Router } from "express";
import authRoutes from "@/routes/auth.routes";
import aiRoutes from "@/routes/ai.routes";
import seoAiRoutes from "@/routes/seo-ai.routes";
import categoryRoutes from "@/routes/category.routes";
import contentRoutes from "@/routes/content.routes";
import productRoutes from "@/routes/product.routes";
import userRoutes from "@/routes/user.routes";
import mediaRoutes from "@/routes/media.routes";
import dashboardRoutes from "@/routes/dashboard.routes";
import inquiryRoutes from "@/routes/inquiry.routes";
import auditLogRoutes from "@/routes/auditLog.routes";
import priceItemRoutes from "@/routes/priceItem.routes";
import ahspRoutes from "@/routes/ahsp.routes";
import rabRoutes from "@/routes/rab.routes";
import siteContentRoutes from "@/routes/siteContent.routes";
import quotationRoutes from "@/routes/quotation.routes";
import broadcastRoutes from "@/routes/broadcast.routes";
import submissionRoutes from "@/routes/submission.routes";
import siteMemoRoutes from "@/routes/siteMemo.routes";
import letterRoutes from "@/routes/letter.routes";
import signatoryRoutes from "@/routes/signatory.routes";
import workforceRoleRoutes from "@/routes/workforceRole.routes";
import scraperRoutes from "@/routes/scraper.routes";
import santraRoutes from "@/routes/santra.routes";
import geoRoutes from "@/routes/geo.routes";
import clientRoutes from "@/routes/client.routes";
import marketingRoutes from "@/routes/marketing.routes";
import conversationRoutes from "@/routes/conversation.routes";
import hargaReferensiRoutes from "@/routes/hargaReferensi.routes";
import whatsappTemplateRoutes from "@/routes/whatsappTemplate.routes";
import socialRoutes from "@/routes/social.routes";
import apiCredentialRoutes from "@/routes/apiCredential.routes";

const router = Router();

router.use("/auth", authRoutes);
router.use("/ai", aiRoutes);
router.use("/ai/seo", seoAiRoutes);
router.use("/categories", categoryRoutes);
router.use("/contents", contentRoutes);
router.use("/products", productRoutes);
router.use("/users", userRoutes);
router.use("/media", mediaRoutes);
router.use("/dashboard", dashboardRoutes);
router.use("/inquiries", inquiryRoutes);
router.use("/audit-logs", auditLogRoutes);
router.use("/price-items", priceItemRoutes);
router.use("/ahsp", ahspRoutes);
router.use("/rab", rabRoutes);
router.use("/site-content", siteContentRoutes);
router.use("/quotations", quotationRoutes);
router.use("/broadcasts", broadcastRoutes);
router.use("/submissions", submissionRoutes);
router.use("/site-memos", siteMemoRoutes);
router.use("/letters", letterRoutes);
router.use("/signatories", signatoryRoutes);
router.use("/workforce-roles", workforceRoleRoutes);
router.use("/scraper", scraperRoutes);
router.use("/workforce", santraRoutes);
router.use("/assessments", santraRoutes);
router.use("/assignments", santraRoutes);
router.use("/executions", santraRoutes);
router.use("/qc", santraRoutes);
router.use("/kpis", santraRoutes);
router.use("/tools", santraRoutes);
router.use("/loans", santraRoutes);
router.use("/geo", geoRoutes);

// Client Portal Routes
router.use("/client", clientRoutes);

// Conversation Routes (client + admin)
router.use("/client", conversationRoutes);

// Admin Conversation Routes
router.use("/admin/conversations", conversationRoutes);

// Marketing Routes (Admin)
router.use("/admin/marketing", marketingRoutes);

// Harga Referensi Routes (Admin)
router.use("/harga-referensi", hargaReferensiRoutes);

// Template pesan WhatsApp (Admin) — dipakai semua perangkat yang tertaut.
router.use("/whatsapp-templates", whatsappTemplateRoutes);

// Media sosial opensource (Instagram / Threads / Facebook) — Admin.
router.use("/social", socialRoutes);

// Kredensial API terenkripsi (asisten virtual, gateway WhatsApp, email) — Admin.
router.use("/api-credentials", apiCredentialRoutes);

export default router;
