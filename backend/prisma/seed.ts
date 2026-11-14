import { Prisma, PrismaClient } from "@prisma/client";
import * as bcrypt from "bcryptjs";
import slugify from "slugify";
import { SITE_SETTING_DEFAULTS } from "../src/config/siteContent";
import { seedRabFull } from "./seed-rab-full";

const prisma = new PrismaClient();

async function main() {
  const adminPassword = await bcrypt.hash("admin123", 12);
  const admin = await prisma.user.upsert({
    where: { email: "admin@sanatagroup.id" },
    update: {},
    create: { name: "Sanata Admin", email: "admin@sanatagroup.id", passwordHash: adminPassword, role: "ADMIN" },
  });

  // Password default untuk seluruh akun backoffice (admin & editor) diseragamkan.
  const editorPassword = await bcrypt.hash("admin123", 12);
  await prisma.user.upsert({
    where: { email: "editor@sanatagroup.id" },
    update: {},
    create: { name: "Sanata Editor", email: "editor@sanatagroup.id", passwordHash: editorPassword, role: "EDITOR" },
  });

  const categoryNames = ["Residensial", "Komersial", "Renovasi", "Interior", "Insight"];
  const categories = await Promise.all(
    categoryNames.map((name) =>
      prisma.category.upsert({
        where: { slug: slugify(name, { lower: true, strict: true }) },
        update: {},
        create: { name, slug: slugify(name, { lower: true, strict: true }) },
      })
    )
  );

  const [residensial, komersial, renovasi, interior, insight] = categories;

  const posts = [
    { title: "Sanata Merampungkan Proyek Ruko 3 Lantai di Jakarta Selatan", status: "PUBLISHED" as const, category: insight },
    { title: "5 Hal yang Perlu Diperhatikan Sebelum Renovasi Rumah", status: "PUBLISHED" as const, category: insight },
    { title: "Tips Memilih Kontraktor Konstruksi yang Tepat", status: "DRAFT" as const, category: insight },
  ];

  for (const post of posts) {
    const slug = slugify(post.title, { lower: true, strict: true });
    await prisma.content.upsert({
      where: { slug },
      update: {},
      create: {
        title: post.title,
        slug,
        excerpt: `${post.title} - ringkasan singkat.`,
        body: `<p>${post.title}. Artikel lengkap akan segera hadir.</p>`,
        type: "POST",
        status: post.status,
        publishedAt: post.status === "PUBLISHED" ? new Date() : null,
        authorId: admin.id,
        categoryId: post.category.id,
      },
    });
  }

  const services = [
    { name: "Jasa Bangun Rumah Tinggal", price: 3_500_000, stock: 10, category: residensial, description: "Konstruksi rumah tinggal dari nol, mulai dari pondasi hingga finishing, per meter persegi." },
    { name: "Konstruksi Ruko & Gedung Komersial", price: 4_200_000, stock: 8, category: komersial, description: "Pembangunan ruko dan gedung komersial dengan perencanaan struktur dan MEP lengkap." },
    { name: "Renovasi & Perluasan Bangunan", price: 1_800_000, stock: 15, category: renovasi, description: "Renovasi struktur, penambahan lantai, dan perluasan ruang sesuai kebutuhan." },
    { name: "Desain & Instalasi Interior", price: 950_000, stock: 20, category: interior, description: "Desain interior dan pengerjaan instalasi untuk hunian maupun ruang komersial." },
  ];

  for (const s of services) {
    const slug = slugify(s.name, { lower: true, strict: true });
    await prisma.product.upsert({
      where: { slug },
      update: {},
      create: {
        name: s.name,
        slug,
        description: s.description,
        price: s.price,
        stock: s.stock,
        isActive: true,
        categoryId: s.category.id,
        createdById: admin.id,
      },
    });
  }

  await seedEstimation();
  await seedSiteContent();
  await seedBroadcast(admin.id);
  await seedSignatories();
  await seedProjectDocs(admin.id);
  await seedRabFull(admin.id);
  await seedWorkforce(admin.id);
  await seedLessonLearned();
  await seedMarketing();

  // ==========================================================================
  // Client Portal Seed — Clean: aligned with seed-client.ts
  // ⚠️ Keep in sync with prisma/seed-client.ts
  // ==========================================================================
  {
    console.log("\n🌐 Seeding Client Portal Demo Data...");

    // All 6 client configs — demo@client.id is DEACTIVATED (duplicate)
    const clientConfigs = [
      // deactivate=true → no access, kept for backward compat only
      { email: "demo@client.id",     password: "Demo123!",     name: "Budi Santoso",         phone: "081234567890", companyName: "PT Maju Jaya",             deactivate: true },
      { email: "demo@sanatagroup.id",     password: "Demo123!",     name: "Budi Santoso",         phone: "081234567890", companyName: "PT Maju Jaya Construction", deactivate: false },
      { email: "hendra@nusantara-realty.co.id", password: "Hendra123!", name: "Ir. Hendra Wijaya", phone: "081234567891", companyName: "PT Nusantara Realty",   deactivate: false },
      { email: "marketing@maju-jaya.co.id",      password: "Marketing123!", name: "Tim Marketing CV Maju Jaya", phone: "081234567892", companyName: "CV Maju Jaya", deactivate: false },
      { email: "client2@demo.id",   password: "Client123!",  name: "Siti Rahayu",         phone: "089876543210", companyName: "CV Berkah Konstruksi",    deactivate: false },
      { email: "test@client.id",    password: "Test1234!",   name: "Ahmad Wijaya",        phone: "085212345678", companyName: "PT Konstruksi Indonesia",  deactivate: false },
    ];

    const targetProjects = await prisma.rab.findMany({
      where: { status: "APPROVED" },
      orderBy: { createdAt: "desc" }, take: 5,
    });

    const bcryptjs = await import("bcryptjs");

    for (const cfg of clientConfigs) {
      const hash = await bcryptjs.default.hash(cfg.password, 12);
      const existing = await prisma.client.findUnique({ where: { email: cfg.email } });
      if (existing) {
        await prisma.client.update({
          where: { id: existing.id },
          data: { passwordHash: hash, isActive: !cfg.deactivate },
        });
      } else {
        await prisma.client.create({
          data: { email: cfg.email, passwordHash: hash, name: cfg.name, phone: cfg.phone,
            companyName: cfg.companyName, isActive: !cfg.deactivate,
            notifyProgress: true, notifyDocuments: true, notifyMessages: true },
        });
      }
      console.log(`  ${cfg.deactivate ? "🔒" : "✓"} ${cfg.email} (${cfg.deactivate ? "DEACTIVATED" : "active"})`);
    }

    if (targetProjects.length > 0) {
      // demo@sanatagroup.id → ALL approved RABs (FULL)
      const demoClient = await prisma.client.findUnique({ where: { email: "demo@sanatagroup.id" } });
      if (demoClient) {
        for (const rab of targetProjects.slice(0, 5)) {
          const existingAccess = await prisma.clientProjectAccess.findFirst({ where: { clientId: demoClient.id, rabId: rab.id } });
          if (!existingAccess) {
            await prisma.clientProjectAccess.create({ data: { clientId: demoClient.id, rabId: rab.id, status: "ACTIVE", accessLevel: "FULL", canViewProgress: true, canViewDailyReports: true, canViewPhotos: true, canViewQC: true, canViewDocuments: true, canViewFinancials: true } });
            console.log(`  ✓ demo@sanatagroup.id → ${rab.number || rab.title} (FULL)`);
          }
        }
      }

      // hendra → first 2 RABs (VIEW)
      const hendraClient = await prisma.client.findUnique({ where: { email: "hendra@nusantara-realty.co.id" } });
      if (hendraClient && targetProjects.length >= 2) {
        for (const rab of targetProjects.slice(0, 2)) {
          const existingAccess = await prisma.clientProjectAccess.findFirst({ where: { clientId: hendraClient.id, rabId: rab.id } });
          if (!existingAccess) {
            await prisma.clientProjectAccess.create({ data: { clientId: hendraClient.id, rabId: rab.id, status: "ACTIVE", accessLevel: "VIEW", canViewProgress: true, canViewDailyReports: false, canViewPhotos: true, canViewQC: false, canViewDocuments: true, canViewFinancials: false } });
            console.log(`  ✓ hendra@nusantara-realty.co.id → ${rab.number || rab.title} (VIEW)`);
          }
        }
      }

      // marketing → first RAB (FULL)
      const marketingClient = await prisma.client.findUnique({ where: { email: "marketing@maju-jaya.co.id" } });
      if (marketingClient && targetProjects.length > 0) {
        const rab = targetProjects[0];
        const existingAccess = await prisma.clientProjectAccess.findFirst({ where: { clientId: marketingClient.id, rabId: rab.id } });
        if (!existingAccess) {
          await prisma.clientProjectAccess.create({ data: { clientId: marketingClient.id, rabId: rab.id, status: "ACTIVE", accessLevel: "FULL", canViewProgress: true, canViewDailyReports: true, canViewPhotos: true, canViewQC: true, canViewDocuments: true, canViewFinancials: true } });
          console.log(`  ✓ marketing@maju-jaya.co.id → ${rab.number || rab.title} (FULL)`);
        }
      }

      // client2@demo.id → RAB-2026-002 (VIEW)
      const sitiClient = await prisma.client.findUnique({ where: { email: "client2@demo.id" } });
      const sitiRab = targetProjects.find(r => r.number === "RAB-2026-002") ?? targetProjects[0];
      if (sitiClient && sitiRab) {
        const existingAccess = await prisma.clientProjectAccess.findFirst({ where: { clientId: sitiClient.id, rabId: sitiRab.id } });
        if (!existingAccess) {
          await prisma.clientProjectAccess.create({ data: { clientId: sitiClient.id, rabId: sitiRab.id, status: "ACTIVE", accessLevel: "VIEW", canViewProgress: true, canViewDailyReports: true, canViewPhotos: true, canViewQC: false, canViewDocuments: true, canViewFinancials: false } });
          console.log(`  ✓ client2@demo.id → ${sitiRab.number || sitiRab.title} (VIEW)`);
        }
      }

      // test@client.id → RAB-2026-001 (VIEW)
      const ahmadClient = await prisma.client.findUnique({ where: { email: "test@client.id" } });
      const ahmadRab = targetProjects.find(r => r.number === "RAB-2026-001") ?? targetProjects[0];
      if (ahmadClient && ahmadRab) {
        const existingAccess = await prisma.clientProjectAccess.findFirst({ where: { clientId: ahmadClient.id, rabId: ahmadRab.id } });
        if (!existingAccess) {
          await prisma.clientProjectAccess.create({ data: { clientId: ahmadClient.id, rabId: ahmadRab.id, status: "ACTIVE", accessLevel: "VIEW", canViewProgress: true, canViewDailyReports: true, canViewPhotos: true, canViewQC: true, canViewDocuments: true, canViewFinancials: true } });
          console.log(`  ✓ test@client.id → ${ahmadRab.number || ahmadRab.title} (VIEW)`);
        }
      }

      // Demo notifications
      if (demoClient) {
        const notifCount = await prisma.clientNotification.count({ where: { clientId: demoClient.id } });
        if (notifCount === 0) {
          const notifications = [
            { clientId: demoClient.id, type: "PROGRESS_UPDATE", title: "Progres Proyek Update", message: "Proyek RAB-2026-001 telah mencapai 75% completion", isRead: false },
            { clientId: demoClient.id, type: "NEW_REPORT", title: "Dokumen Baru", message: "Laporan mingguan telah diupload untuk proyek Anda", isRead: false },
            { clientId: demoClient.id, type: "DOCUMENT_ADDED", title: "QC Approved", message: "Pekerjaan struktur lantai 2 telah lulus quality control", isRead: true },
          ];
          for (const notif of notifications) { await prisma.clientNotification.create({ data: notif }); }
          console.log(`  ✓ Created ${notifications.length} demo notifications`);
        }
      }
    } else {
      console.log("  ⚠ No approved RAB projects — client access skipped");
    }
    console.log("✅ Client Portal Demo Data seeded successfully!");
  }

  console.log("Seed complete.");
  console.log("Admin login: admin@sanatagroup.id / admin123");
  console.log("Client demo login: demo@sanatagroup.id / Demo123!");
}

async function seedSignatories() {
  const existing = await prisma.signatory.count();
  if (existing > 0) {
    console.log("Skipping signatories seed — already exist.");
    return;
  }

  await prisma.signatory.createMany({
    data: [
      { name: "Ir. Hendra Kusuma", title: "Direktur Utama", role: "DIREKTUR_UTAMA", department: "Direksi", isActive: true },
      { name: "Ir. Budi Santoso", title: "Direktur Operasional", role: "DIREKTUR", department: "Direksi", isActive: true },
      { name: "Dr. Rina Hartati", title: "Manager Proyek", role: "MANAGER_PROYEK", department: "Divisi Konstruksi", isActive: true },
      { name: "Agus Prasetyo, ST", title: "Site Manager", role: "SITE_MANAGER", department: "Proyek Gedung A", isActive: true },
      { name: "Dewi Susilowati, ST", title: "Pimpinan Proyek", role: "PIMPINAN_PROYEK", department: "Proyek Gedung B", isActive: true },
      { name: "Ahmad Fauzi", title: "Staf Keuangan", role: "STAF", department: "Keuangan", isActive: true },
      { name: "Siti Nurhaliza", title: "Admin Proyek", role: "LAINNYA", department: "Proyek Gedung A", isActive: false },
    ],
  });

  console.log("Signatories seeded.");
}

async function seedBroadcast(adminId: string) {
  const channels = [
    {
      channel: "EMAIL" as const,
      provider: "EMAIL_SMTP" as const,
      mode: "PRODUCTION" as const,
      accountKey: "smtp-primary",
      label: "Email SMTP",
      senderIdentity: "halo@sanatagroup.id",
      isPrimary: true,
      priority: 10,
      weight: 1,
      config: {
        transport: "smtp-env",
        note: "Menggunakan konfigurasi SMTP dari backend/.env",
      },
    },
    {
      channel: "TELEGRAM" as const,
      provider: "TELEGRAM_BOT" as const,
      mode: "PRODUCTION" as const,
      accountKey: "telegram-main",
      label: "Telegram Bot",
      senderIdentity: "@sanata_bot",
      isPrimary: true,
      priority: 10,
      weight: 1,
      config: {
        botToken: "",
        parseMode: "HTML",
      },
    },
    {
      channel: "WHATSAPP" as const,
      provider: "WHATSAPP_OPENWA" as const,
      mode: "EXPERIMENTAL" as const,
      accountKey: "wa-openwa-a",
      label: "WhatsApp OpenWA A",
      senderIdentity: "628111111111",
      isPrimary: true,
      priority: 10,
      weight: 2,
      dailyLimit: 250,
      hourlyLimit: 40,
      config: {
        provider: "openwa",
        baseUrl: "",
        apiKey: "",
        session: "sanata-a",
        endpoint: "",
      },
    },
    {
      channel: "WHATSAPP" as const,
      provider: "WHATSAPP_OPENWA" as const,
      mode: "EXPERIMENTAL" as const,
      accountKey: "wa-openwa-b",
      label: "WhatsApp OpenWA B",
      senderIdentity: "628122222222",
      isPrimary: false,
      priority: 20,
      weight: 1,
      dailyLimit: 200,
      hourlyLimit: 30,
      config: {
        provider: "openwa",
        baseUrl: "",
        apiKey: "",
        session: "sanata-b",
        endpoint: "",
      },
    },
    {
      channel: "WHATSAPP" as const,
      provider: "WHATSAPP_OFFICIAL" as const,
      mode: "PRODUCTION" as const,
      accountKey: "wa-official-main",
      label: "WhatsApp Official",
      senderIdentity: "phone-number-id",
      isPrimary: false,
      priority: 30,
      weight: 1,
      dailyLimit: 1000,
      hourlyLimit: 200,
      config: {
        apiVersion: "v21.0",
        phoneNumberId: "",
        accessToken: "",
      },
    },
    {
      channel: "INSTAGRAM" as const,
      provider: "INSTAGRAM_META" as const,
      mode: "PRODUCTION" as const,
      accountKey: "instagram-main",
      label: "Instagram Messaging API",
      senderIdentity: "@sanatagroup.id",
      isPrimary: true,
      priority: 10,
      weight: 1,
      config: {
        apiVersion: "v21.0",
        pageId: "",
        accessToken: "",
      },
    },
    {
      channel: "FACEBOOK" as const,
      provider: "FACEBOOK_META" as const,
      mode: "PRODUCTION" as const,
      accountKey: "facebook-main",
      label: "Facebook Messenger API",
      senderIdentity: "sanata-construction",
      isPrimary: true,
      priority: 10,
      weight: 1,
      config: {
        apiVersion: "v21.0",
        pageId: "",
        accessToken: "",
        tag: "ACCOUNT_UPDATE",
      },
    },
  ];

  for (const connection of channels) {
    const existing = await prisma.broadcastChannelConnection.findFirst({
      where: {
        channel: connection.channel,
        accountKey: connection.accountKey,
      },
    });

    if (existing) {
      await prisma.broadcastChannelConnection.update({
        where: { id: existing.id },
        data: {
          provider: connection.provider,
          mode: connection.mode,
          label: connection.label,
          senderIdentity: connection.senderIdentity,
          isPrimary: connection.isPrimary,
          priority: connection.priority,
          weight: connection.weight,
          dailyLimit: connection.dailyLimit ?? null,
          hourlyLimit: connection.hourlyLimit ?? null,
          config: connection.config,
        },
      });
    } else {
      await prisma.broadcastChannelConnection.create({
        data: {
          channel: connection.channel,
          provider: connection.provider,
          mode: connection.mode,
          accountKey: connection.accountKey,
          label: connection.label,
          senderIdentity: connection.senderIdentity,
          isPrimary: connection.isPrimary,
          priority: connection.priority,
          weight: connection.weight,
          dailyLimit: connection.dailyLimit ?? null,
          hourlyLimit: connection.hourlyLimit ?? null,
          config: connection.config,
        },
      });
    }
  }

  const existingContacts = await prisma.broadcastContact.count();
  if (existingContacts === 0) {
    await prisma.broadcastContact.createMany({
      data: [
        {
          name: "Kontak Demo Email",
          email: "demo-broadcast@sanatagroup.id",
          consent: true,
          consentSource: "seed",
          preferredChannel: "EMAIL",
          tags: ["demo", "email"],
        },
        {
          name: "Kontak Demo Telegram",
          telegramChatId: "123456789",
          consent: false,
          consentSource: "seed",
          preferredChannel: "TELEGRAM",
          tags: ["demo", "telegram"],
        },
      ],
    });
  }

  const existingCampaigns = await prisma.broadcastCampaign.count();
  if (existingCampaigns === 0) {
    const emailConnection = await prisma.broadcastChannelConnection.findFirst({
      where: { channel: "EMAIL", accountKey: "smtp-primary" },
    });
    if (emailConnection) {
      await prisma.broadcastCampaign.create({
        data: {
          title: "Perkenalan Broadcast Center",
          channel: "EMAIL",
          subject: "Sanata Broadcast Center siap digunakan",
          message:
            "Halo,\n\nBroadcast Center SANATA GROUP sudah aktif. Silakan lengkapi konfigurasi channel sebelum mengirim kampanye produksi.\n\nSalam,\nTim Sanata",
          connectionId: emailConnection.id,
          createdById: adminId,
        },
      });
    }
  }

  console.log(`Seeded ${channels.length} broadcast channel accounts.`);
}

/**
 * Sample RAB project with documents: submissions, logbook, memos, letters.
 *
 * Creates data that populates the document pages so they're not empty on first run.
 * Only creates if the database doesn't already have RAB records.
 */
async function seedProjectDocs(adminId: string) {
  const existingRabs = await prisma.rab.count();
  if (existingRabs >= 2) {
    console.log("Skipping project docs seed — 2+ RAB records already exist.");
    return;
  }
  const hendraId = (await prisma.signatory.findFirst({ where: { name: { contains: "Hendra" } } }))?.id ?? null;
  const rab1 = await prisma.rab.upsert({
    where: { number: "RAB-2026-001" },
    create: { number: "RAB-2026-001", title: "Pembangunan Gedung Perkantoran 4 Lantai", clientName: "PT Nusantara Realty Indonesia", location: "Jl. Sudirman No. 45, Jakarta Selatan", projectDate: new Date("2026-01-15"), scheduleStart: new Date("2026-02-01"), taxPct: 11, subtotal: 4_850_000_000, discountAmount: 0, taxAmount: 533_500_000, total: 5_383_500_000, createdById: adminId },
    update: { title: "Pembangunan Gedung Perkantoran 4 Lantai" },
  });
  const existingSections1 = await prisma.rabSection.count({ where: { rabId: rab1.id } });
  if (existingSections1 === 0) {
    const s1a = await prisma.rabSection.create({ data: { rabId: rab1.id, name: "Pekerjaan Struktur", order: 1 } });
    const s1b = await prisma.rabSection.create({ data: { rabId: rab1.id, name: "Pekerjaan Arsitektur", order: 2 } });
    const s1c = await prisma.rabSection.create({ data: { rabId: rab1.id, name: "Pekerjaan MEP", order: 3 } });
    await prisma.rabItem.createMany({ data: [
      { sectionId: s1a.id, description: "Pekerjaan pondasi Strauss pile D300", unit: "m'", volume: 120, unitPrice: 850_000, amount: 102_000_000 },
      { sectionId: s1a.id, description: "Pekerjaan sloof 30x50 cm", unit: "m3", volume: 24, unitPrice: 2_500_000, amount: 60_000_000 },
      { sectionId: s1a.id, description: "Pekerjaan kolom utama 40x40 cm", unit: "m3", volume: 48, unitPrice: 3_200_000, amount: 153_600_000 },
      { sectionId: s1a.id, description: "Pekerjaan balok 30x50 cm", unit: "m3", volume: 36, unitPrice: 2_800_000, amount: 100_800_000 },
      { sectionId: s1a.id, description: "Pekerjaan plat lantai tebal 12 cm", unit: "m2", volume: 960, unitPrice: 385_000, amount: 369_600_000 },
      { sectionId: s1b.id, description: "Pasangan dinding bata merah 1PC:5PP", unit: "m2", volume: 1800, unitPrice: 95_000, amount: 171_000_000 },
      { sectionId: s1b.id, description: "Plesteran dinding dalam", unit: "m2", volume: 3600, unitPrice: 65_000, amount: 234_000_000 },
      { sectionId: s1b.id, description: "Pengecatan dinding dalam", unit: "m2", volume: 3600, unitPrice: 45_000, amount: 162_000_000 },
      { sectionId: s1b.id, description: "Pemasangan kusen aluminium", unit: "unit", volume: 24, unitPrice: 3_500_000, amount: 84_000_000 },
      { sectionId: s1b.id, description: "Pemasangan pintu triplek", unit: "unit", volume: 18, unitPrice: 850_000, amount: 15_300_000 },
      { sectionId: s1c.id, description: "Instalasi listrik lengkap", unit: "ls", volume: 1, unitPrice: 480_000_000, amount: 480_000_000 },
      { sectionId: s1c.id, description: "Sistem plumbing & drainase", unit: "ls", volume: 1, unitPrice: 320_000_000, amount: 320_000_000 },
      { sectionId: s1c.id, description: "AC split 1 PK", unit: "unit", volume: 16, unitPrice: 7_500_000, amount: 120_000_000 },
      { sectionId: s1c.id, description: "Fire alarm system", unit: "ls", volume: 1, unitPrice: 180_000_000, amount: 180_000_000 },
    ]});
  }
  const quot1 = await prisma.quotation.upsert({
    where: { number: "QUOT-2026-001" },
    create: {
      number: "QUOT-2026-001", status: "ACCEPTED", rabId: rab1.id,
      clientName: "PT Nusantara Realty Indonesia", clientCompany: "PT Nusantara Realty Indonesia",
      clientAddress: "Jl. Sudirman No. 45, Jakarta Selatan 12190",
      attentionTo: "Ir. Hendra Wijaya (Direksi)",
      subject: "Penawaran Pembangunan Gedung Perkantoran 4 Lantai",
      openingNote: "Dengan hormat,\n\nBerikut kami sampaikan penawaran harga untuk pembangunan gedung perkantoran sesuai dengan lingkup kerja yang telah disepakati.",
      closingNote: "Demikian penawaran ini kami sampaikan. Harga tersebut bersifat mengikat selama 30 hari kalender.\n\nHormat kami,\nPT Sanata Construction",
      terms: "Harga sudah termasuk PPN 11%|Pembayaran dilakukan secara termin|Sesi peninjauan harga dapat dilakukan dengan jadwal yang disepakati|Durasi pekerjaan 8 bulan kalender",
      paymentTerms: [
        { label: "Uang muka", percent: 20 },
        { label: "Progress 25%", percent: 25 },
        { label: "Progress 50%", percent: 25 },
        { label: "Progress 75%", percent: 20 },
        { label: "Serah terima", percent: 10 },
      ],
      validUntil: new Date("2026-09-15"), issuedAt: new Date("2026-08-01"),
      sentAt: new Date("2026-08-02"), decidedAt: new Date("2026-08-10"),
      signerName: "Ir. Hendra Kusuma", signerTitle: "Direktur Utama",
      signatoryId: hendraId,
      subtotal: 4_850_000_000, discountAmount: 0, taxAmount: 533_500_000, total: 5_383_500_000,
      snapshot: { sections: [
        { name: "Pekerjaan Struktur", items: [
          { description: "Pekerjaan pondasi Strauss pile D300", unit: "m'", volume: 120, unitPrice: 850_000, amount: 102_000_000 },
          { description: "Pekerjaan sloof 30x50 cm", unit: "m3", volume: 24, unitPrice: 2_500_000, amount: 60_000_000 },
          { description: "Pekerjaan kolom utama 40x40 cm", unit: "m3", volume: 48, unitPrice: 3_200_000, amount: 153_600_000 },
          { description: "Pekerjaan balok 30x50 cm", unit: "m3", volume: 36, unitPrice: 2_800_000, amount: 100_800_000 },
          { description: "Pekerjaan plat lantai tebal 12 cm", unit: "m2", volume: 960, unitPrice: 385_000, amount: 369_600_000 },
        ]},
        { name: "Pekerjaan Arsitektur", items: [
          { description: "Pasangan dinding bata merah 1PC:5PP", unit: "m2", volume: 1800, unitPrice: 95_000, amount: 171_000_000 },
          { description: "Plesteran dinding dalam", unit: "m2", volume: 3600, unitPrice: 65_000, amount: 234_000_000 },
          { description: "Pengecatan dinding dalam", unit: "m2", volume: 3600, unitPrice: 45_000, amount: 162_000_000 },
          { description: "Pemasangan kusen aluminium", unit: "unit", volume: 24, unitPrice: 3_500_000, amount: 84_000_000 },
          { description: "Pemasangan pintu triplek", unit: "unit", volume: 18, unitPrice: 850_000, amount: 15_300_000 },
        ]},
        { name: "Pekerjaan MEP", items: [
          { description: "Instalasi listrik lengkap", unit: "ls", volume: 1, unitPrice: 480_000_000, amount: 480_000_000 },
          { description: "Sistem plumbing & drainase", unit: "ls", volume: 1, unitPrice: 320_000_000, amount: 320_000_000 },
          { description: "AC split 1 PK", unit: "unit", volume: 16, unitPrice: 7_500_000, amount: 120_000_000 },
          { description: "Fire alarm system", unit: "ls", volume: 1, unitPrice: 180_000_000, amount: 180_000_000 },
        ]},
      ], total: "5.383.500.000" },
      createdById: adminId,
    },
    update: {},
  });
  const bill1 = await prisma.progressBilling.upsert({
    where: { number: "BILL-2026-001" },
    create: { number: "BILL-2026-001", status: "ISSUED", rabId: rab1.id, periodEnd: new Date("2026-04-30"), cumulativeValue: 2_050_000_000, previousValue: 0, currentValue: 2_050_000_000, retentionPct: 5, retentionAmount: 102_500_000, taxPct: 11, taxAmount: 214_225_000, netAmount: 2_161_725_000, snapshot: {}, createdById: adminId },
    update: {},
  });
  await prisma.progressBilling.upsert({
    where: { number: "BILL-2026-002" },
    create: { number: "BILL-2026-002", status: "DRAFT", rabId: rab1.id, periodEnd: new Date("2026-08-15"), cumulativeValue: 3_850_000_000, previousValue: 2_050_000_000, currentValue: 1_800_000_000, retentionPct: 5, retentionAmount: 90_000_000, taxPct: 11, taxAmount: 188_100_000, netAmount: 1_898_100_000, snapshot: {}, createdById: adminId },
    update: {},
  });
  const spk1 = await prisma.projectLetter.upsert({
    where: { number: "SPK-2026-001" },
    create: {
      number: "SPK-2026-001", rabId: rab1.id, quotationId: quot1.id,
      type: "SPK", status: "SIGNED",
      subject: "Surat Perjanjian Kerja Pembangunan gedung Perkantoran 4 Lantai",
      letterDate: new Date("2026-08-12"), issuedAt: new Date("2026-08-12"), signedAt: new Date("2026-08-14"),
      recipientName: "Ir. Hendra Wijaya", recipientCompany: "PT Nusantara Realty Indonesia",
      recipientAddress: "Jl. Sudirman No. 45, Jakarta Selatan 12190",
      attentionTo: "Direksi PT Nusantara Realty Indonesia",
      signerName: "Ir. Hendra Kusuma", signerTitle: "Directeur Utama",
      signatoryId: hendraId,
      counterSignerName: "Ir. Hendra Wijaya", counterSignerTitle: "Direksi PT Nusantara Realty Indonesia",
      amount: 5_383_500_000, retentionAmount: 0, taxPct: 11,
      taxAmount: 533_500_000, totalAmount: 5_383_500_000,
      amountInWords: "Lima miliar tiga ratus delapan puluh tiga juta lima ratus ribu rupiah",
      body: {
        clauses: [
          { title: "Pasal 1 — Lingkup Pekerjaan", text: "Kontraktor melaksanakan pekerjaan pembangunan gedung perkantoran 4 lantai sesuai gambar kerja dan spesifikasi teknis yang telah disepakati." },
          { title: "Pasal 2 — Nilai Kontrak", text: "Nilai kontrak adalah Rp 5.383.500.000 (lima miliar tiga ratus delapan puluh tiga juta lima ratus ribu rupiah) termasuk PPN 11%." },
          { title: "Pasal 3 — Jadwal Pelaksanaan", text: "Jadwal pelaksanaan pekerjaan adalah 8 (delapan) bulan kalender terhitung sejak tanggal mulai kerja." },
          { title: "Pasal 4 — Sistem Pembayaran", text: "Pembayaran dilakukan secara termin sesuai dengan pencapaian progres pekerjaan." },
          { title: "Pasal 5 — Garansi", text: "Kontraktor memberikan garansi struktur selama 10 tahun dan garansi finishing selama 2 tahun." },
        ],
        opening: "Pada hari ini, tanggal dua belas Agustus dua ribu dua puluh enam, telah dijalin perjanjian kerja antara:",
        closing: "Demikian perjanjian ini dibuat dalam rangkap 2 (dua) dan memiliki kekuatan hukum yang sama.",
      },
      createdById: adminId,
    },
    update: {},
  });
  const inv1 = await prisma.projectLetter.upsert({
    where: { number: "INV-2026-001" },
    create: {
      number: "INV-2026-001", rabId: rab1.id, billingId: bill1.id,
      type: "INVOICE", status: "PAID",
      subject: "Invoice Termin 1 — Progress 25%",
      letterDate: new Date("2026-05-15"), issuedAt: new Date("2026-05-15"),
      paidAt: new Date("2026-05-28"), dueDate: new Date("2026-06-14"),
      recipientName: "Ir. Hendra Wijaya", recipientCompany: "PT Nusantara Realty Indonesia",
      recipientAddress: "Jl. Sudirman No. 45, Jakarta Selatan",
      signerName: "Ir. Hendra Kusuma", signerTitle: "Directeur Utama",
      signatoryId: hendraId,
      amount: 2_050_000_000, retentionAmount: 102_500_000, taxPct: 11,
      taxAmount: 214_225_000, totalAmount: 2_161_725_000,
      amountInWords: "Dua miliar seratus enam puluh satu juta tujuh ratus dua puluh lima ribu rupiah",
      body: {
        lines: [
          { description: "Pekerjaan fondasi dan struktur basement", amount: 415_400_000 },
          { description: "Pekerjaan sloof dan kolom lantai 1-2", amount: 816_000_000 },
          { description: "Pekerjaan balok dan plat lantai 1-2", amount: 818_600_000 },
        ],
      },
      createdById: adminId,
    },
    update: {},
  });
  await prisma.projectLetter.upsert({
    where: { number: "KWIT-2026-001" },
    create: {
      number: "KWIT-2026-001", rabId: rab1.id, parentLetterId: inv1.id,
      type: "KWITANSI", status: "SIGNED",
      subject: "Kwitansi Pembayaran Termin 1",
      letterDate: new Date("2026-05-28"), issuedAt: new Date("2026-05-28"), signedAt: new Date("2026-05-28"),
      recipientName: "PT Nusantara Realty Indonesia", recipientCompany: "PT Nusantara Realty Indonesia",
      signerName: "Maya Anggraini", signerTitle: "Manajer Keuangan",
      amount: 2_161_725_000, retentionAmount: 0, taxPct: 0, taxAmount: 0, totalAmount: 2_161_725_000,
      amountInWords: "Dua miliar seratus enam puluh satu juta tujuh ratus dua puluh lima ribu rupiah",
      body: {},
      createdById: adminId,
    },
    update: {},
  });
  await prisma.projectLetter.upsert({
    where: { number: "BAPP-2026-001" },
    create: {
      number: "BAPP-2026-001", rabId: rab1.id,
      type: "BAPP", status: "SIGNED",
      subject: "Berita Acara Penyelesaian Pekerjaan Termin 1",
      letterDate: new Date("2026-05-10"), issuedAt: new Date("2026-05-10"), signedAt: new Date("2026-05-12"),
      recipientName: "Ir. Hendra Wijaya", recipientCompany: "PT Nusantara Realty Indonesia",
      signerName: "Ir. Dimas Nugroho", signerTitle: "Kepala Engineering",
      counterSignerName: "Tim Pengawas PT Nusantara Realty", counterSignerTitle: "Konsultan Pengawas",
      body: {
        clauses: [
          { title: "Pekerjaan yang Diselesaikan", text: "Pekerjaan fondasi, sloof, kolom, balok, dan plat lantai 1-2 telah diselesaikan pada tanggal 30 April 2026." },
          { title: "Hasil Pemeriksaan", text: "Hasil pemeriksaan visual dan pengujian menunjukkan pekerjaan fondasi dan struktur sesuai spesifikasi teknis." },
          { title: "Persetujuan", text: "Pihak pertama dan kedua menyetujui hasil pekerjaan ini untuk dijadikan dasar pembayaran termin." },
        ],
        opening: "Pada tanggal 10 Mei 2026, telah dilakukan pemeriksaan bersama terhadap pekerjaan konstruksi.",
        closing: "Hasil pemeriksaan ini disepakati dan ditandatangani oleh kedua belah pihak.",
      },
      createdById: adminId,
    },
    update: {},
  });
  const sub1 = await prisma.projectSubmission.upsert({
    where: { number: "SUB-2026-001" },
    create: {
      number: "SUB-2026-001", rabId: rab1.id, requestedById: adminId,
      type: "MATERIAL", status: "APPROVED_CLIENT",
      title: "Pengadaan Steel Beam WF 300",
      reason: "Perubahan desain struktural yang memerlukan penguatan kolom",
      neededDate: new Date("2026-09-01"), estimatedCost: 285_000_000,
      submittedAt: new Date("2026-08-05"), reviewedAt: new Date("2026-08-07"),
      reviewNote: "Disetujui dengan catatan pengukuran ulang di lapangan",
      forwardedAt: new Date("2026-08-08"), clientDecidedAt: new Date("2026-08-10"),
      clientNote: "Setuju, lanjutkan pengadaan",
    },
    update: {},
  });
  await prisma.projectSubmission.upsert({
    where: { number: "SUB-2026-002" },
    create: {
      number: "SUB-2026-002", rabId: rab1.id, requestedById: adminId,
      type: "WAKTU", status: "SUBMITTED",
      title: "Perpanjangan Waktu 14 Hari",
      reason: "Keterlambatan pengiriman material steel beam",
      neededDate: new Date("2026-10-15"), requestedDays: 14, estimatedCost: 0,
      submittedAt: new Date("2026-08-14"),
    },
    update: {},
  });
  await prisma.projectSubmission.upsert({
    where: { number: "SUB-2026-003" },
    create: {
      number: "SUB-2026-003", rabId: rab1.id, requestedById: adminId,
      type: "ALAT", status: "DRAFT",
      title: "Sewa Tower Crane untuk Lantai 3-4",
      reason: "Perlu crane tambahan untuk pekerjaan lantai atas",
      neededDate: new Date("2026-09-20"), estimatedCost: 95_000_000,
    },
    update: {},
  });
  const existingItems1 = await prisma.projectSubmissionItem.count({ where: { submissionId: sub1.id } });
  if (existingItems1 === 0) {
    await prisma.projectSubmissionItem.createMany({ data: [
      { submissionId: sub1.id, name: "Steel Beam WF 300x150x6.5x9", spec: "BS standard", unit: "ton", quantity: 8, unitPrice: 35_625_000, amount: 285_000_000, note: "Harga sesuai penawaran supplier" },
      { submissionId: sub1.id, name: "Baut koneksi WF 300", spec: "High tensile", unit: "kg", quantity: 240, unitPrice: 35_000, amount: 8_400_000, note: null },
    ]});
  }
  const existingLog1 = await prisma.logbookEntry.count({ where: { rabId: rab1.id } });
  if (existingLog1 === 0) {
    await prisma.logbookEntry.createMany({ data: [
      { rabId: rab1.id, date: new Date("2026-08-15"), timeOfDay: "09:30", category: "KUNJUNGAN_KONSULTAN", severity: "INFO", title: "Kunjungan Konsultan Pengawas", description: "Tim pengawas melakukan inspection rutin bersama tim lapangan. Hasil: fondasi siap untuk tahap selanjutnya.", actionTaken: "Koordinasi jadwal inspection selanjutnya", isResolved: true, resolvedAt: new Date("2026-08-15") },
      { rabId: rab1.id, date: new Date("2026-08-14"), timeOfDay: "14:00", category: "GANGGUAN_CUACA", severity: "RINGAN", title: "Hujan Deras Siang Ini", description: "Curah hujan tinggi mengganggu pekerjaan cor plat lantai 3. Pekerjaan dihentikan sementara.", actionTaken: "Cover area kerja dengan terpal, resume besok pagi", isResolved: false },
      { rabId: rab1.id, date: new Date("2026-08-13"), timeOfDay: "07:00", category: "INSTRUKSI_LAPANGAN", severity: "INFO", title: "Perubahan Detail Penulangan Balok B3", description: "Konsultan struktural mengeluarkan revised drawing untuk balok B3. Penyimpangan dari gambar semula: jarak sengkang diperketat.", actionTaken: "Sosialisasi ke tukang besi, penyesuaian fabrikasi", isResolved: true, resolvedAt: new Date("2026-08-13") },
      { rabId: rab1.id, date: new Date("2026-08-10"), timeOfDay: "08:00", category: "LAINNYA", severity: "INFO", title: "Rapat Progress Mingguan", description: "Rapat koordinasi progress mingguan. Capaian: fondasi dan sloof 100%, kolom lantai 1 mencapai 80%.", actionTaken: "Fokus percepatan kolom lantai 2", isResolved: true, resolvedAt: new Date("2026-08-10") },
      { rabId: rab1.id, date: new Date("2026-08-08"), timeOfDay: "10:00", category: "KUNJUNGAN_KONSULTAN", severity: "RINGAN", title: "Klarifikasi Detail Struktur", description: "Konsultan struktur meminta klarifikasi detail sambungan kolom K3. Perlu ditambahkan plat sambung 10mm.", actionTaken: "Menyiapkan detail sambungan tambahan sesuai instruksi konsultan", isResolved: true, resolvedAt: new Date("2026-08-09") },
    ]});
  }
  const existingMemos1 = await prisma.siteMemo.count({ where: { rabId: rab1.id } });
  if (existingMemos1 === 0) {
    await prisma.siteMemo.createMany({ data: [
      { number: "SM-IN-2026-001", rabId: rab1.id, direction: "INCOMING", category: "INSTRUKSI", status: "IN_PROGRESS", subject: "Perubahan Lokasi Ground Tank Air", body: "Mohon pemindahan lokasi ground water tank dari sisi barat ke sisi timur bangunan sesuai hasil value engineering.", fromParty: "PT Nusantara Realty Indonesia", toParty: "PT Sanata Construction", letterDate: new Date("2026-08-10"), dueDate: new Date("2026-08-20") },
      { number: "SM-OUT-2026-001", rabId: rab1.id, direction: "OUTGOING", category: "LAINNYA", status: "CLOSED", subject: "Jadwal Inspection Struktur Minggu Depan", body: "Kami menyampaikan jadwal inspection struktur yang akan dilakukan konsultan pengawas pada hari Kamis, 22 Agustus 2026 pukul 09.00 WIB.", fromParty: "PT Sanata Construction", toParty: "PT Nusantara Realty Indonesia", letterDate: new Date("2026-08-15"), closedAt: new Date("2026-08-15") },
    ]});
  }
  const existingDR1 = await prisma.dailyReport.count({ where: { rabId: rab1.id } });
  if (existingDR1 === 0) {
    await prisma.dailyReport.createMany({ data: [
      { rabId: rab1.id, date: new Date("2026-08-14"), weatherAfternoon: "HUJAN", workforce: { pekerja: 14 }, activities: "Pengecoran plat lantai 3 (area A-C)", notes: "Dihentikan hujan pk 14.00", createdById: adminId },
      { rabId: rab1.id, date: new Date("2026-08-13"), weatherAfternoon: "CERAH", workforce: { pekerja: 18 }, activities: "Pembesian plat lantai 3", notes: "Progress 85%", createdById: adminId },
      { rabId: rab1.id, date: new Date("2026-08-12"), weatherAfternoon: "BERAWAN", workforce: { pekerja: 16 }, activities: "Pembesian dan bekisting balok lantai 3", notes: "Baik", createdById: adminId },
      { rabId: rab1.id, date: new Date("2026-08-11"), weatherAfternoon: "CERAH", workforce: { pekerja: 12 }, activities: "Pemasangan bekisting plat lantai 3", notes: "Baik", createdById: adminId },
      { rabId: rab1.id, date: new Date("2026-08-10"), weatherAfternoon: "CERAH", workforce: { pekerja: 15 }, activities: "Pengecoran balok lantai 3 area B", notes: "Perlu tambahan finishing setelah curing", createdById: adminId },
      { rabId: rab1.id, date: new Date("2026-08-09"), weatherAfternoon: "CERAH", workforce: { pekerja: 14 }, activities: "Pembesian plat lantai 3 area A", notes: "Besi sudah siap 100%", createdById: adminId },
      { rabId: rab1.id, date: new Date("2026-08-08"), weatherAfternoon: "GERIMIS", workforce: { pekerja: 10 }, activities: "Pemasangan bekisting kolom lantai 4", notes: "Gerimis tidak mengganggu", createdById: adminId },
    ]});
  }
  const rab2 = await prisma.rab.upsert({
    where: { number: "RAB-2026-002" },
    create: {
      number: "RAB-2026-002",
      title: "Renovasi & Perluasan Rumah Tinggal Pak Budi",
      clientName: "Budi Santoso",
      location: "Jl. Melati No. 8, Jakarta Selatan 12345",
      projectDate: new Date("2026-06-01"),
      scheduleStart: new Date("2026-06-15"),
      taxPct: 11, subtotal: 765_000_000, discountAmount: 0,
      taxAmount: 84_150_000, total: 849_150_000, createdById: adminId,
    },
    update: { title: "Renovasi & Perluasan Rumah Tinggal Pak Budi" },
  });
  const existingSections2 = await prisma.rabSection.count({ where: { rabId: rab2.id } });
  if (existingSections2 === 0) {
    const s2a = await prisma.rabSection.create({ data: { rabId: rab2.id, name: "Pekerjaan Struktur & Pondasi", order: 1 } });
    const s2b = await prisma.rabSection.create({ data: { rabId: rab2.id, name: "Pekerjaan Finishing", order: 2 } });
    const s2c = await prisma.rabSection.create({ data: { rabId: rab2.id, name: "Pekerjaan Atap & Plumbing", order: 3 } });
    await prisma.rabItem.createMany({ data: [
      { sectionId: s2a.id, description: "Pekerjaan pembongkaran dinding lama", unit: "m2", volume: 45, unitPrice: 85_000, amount: 3_825_000 },
      { sectionId: s2a.id, description: "Pondasi footplat 60x60 cm", unit: "unit", volume: 8, unitPrice: 1_200_000, amount: 9_600_000 },
      { sectionId: s2a.id, description: "Kolom praktis 15x15 cm", unit: "m'", volume: 40, unitPrice: 150_000, amount: 6_000_000 },
      { sectionId: s2a.id, description: "Sloof 20x30 cm", unit: "m3", volume: 6, unitPrice: 2_800_000, amount: 16_800_000 },
      { sectionId: s2a.id, description: "Dinding batako 10x20x40 cm", unit: "m2", volume: 120, unitPrice: 95_000, amount: 11_400_000 },
      { sectionId: s2b.id, description: "Plesteran dinding baru", unit: "m2", volume: 240, unitPrice: 65_000, amount: 15_600_000 },
      { sectionId: s2b.id, description: "Pengecatan dinding interior", unit: "m2", volume: 320, unitPrice: 45_000, amount: 14_400_000 },
      { sectionId: s2b.id, description: "Pemasangan lantai keramik 60x60 cm", unit: "m2", volume: 95, unitPrice: 185_000, amount: 17_575_000 },
      { sectionId: s2b.id, description: "Pemasangan plafon gypsum 9mm", unit: "m2", volume: 95, unitPrice: 95_000, amount: 9_025_000 },
      { sectionId: s2b.id, description: "Pemasangan pintu aluminium", unit: "unit", volume: 5, unitPrice: 1_800_000, amount: 9_000_000 },
      { sectionId: s2c.id, description: "Rangka atap baja ringan", unit: "m2", volume: 80, unitPrice: 165_000, amount: 13_200_000 },
      { sectionId: s2c.id, description: "Penutup atap genteng beton", unit: "m2", volume: 80, unitPrice: 125_000, amount: 10_000_000 },
      { sectionId: s2c.id, description: "Talang air galvanized", unit: "m'", volume: 20, unitPrice: 85_000, amount: 1_700_000 },
      { sectionId: s2c.id, description: "Instalasi pipa air bersih", unit: "ls", volume: 1, unitPrice: 8_500_000, amount: 8_500_000 },
      { sectionId: s2c.id, description: "Instalasi pipa pembuangan", unit: "ls", volume: 1, unitPrice: 6_000_000, amount: 6_000_000 },
    ]});
  }
  const quot2 = await prisma.quotation.upsert({
    where: { number: "QUOT-2026-002" },
    create: {
      number: "QUOT-2026-002", status: "ACCEPTED", rabId: rab2.id,
      clientName: "Budi Santoso", clientCompany: null,
      clientAddress: "Jl. Melati No. 8, Jakarta Selatan 12345",
      attentionTo: "Budi Santoso (Pemilik)",
      subject: "Penawaran Renovasi & Perluasan Rumah Tinggal",
      openingNote: "Dengan hormat,\n\nBerikut kami sampaikan penawaran harga untuk renovasi dan perluasan rumah tinggal sesuai hasil survei yang telah dilakukan.",
      closingNote: "Demikian penawaran ini kami sampaikan. Harga bersifat mengikat selama 14 hari kalender.\n\nHormat kami,\nPT Sanata Construction",
      terms: "Harga termasuk PPN 11%|Pembayaran dilakukan 2 termin|Uang muka 50%|Serah terima 50%|Durasi pekerjaan 3 bulan kalender",
      paymentTerms: [{ label: "Uang muka", percent: 50 }, { label: "Serah terima", percent: 50 }],
      validUntil: new Date("2026-08-30"), issuedAt: new Date("2026-07-10"),
      sentAt: new Date("2026-07-12"), decidedAt: new Date("2026-07-15"),
      signerName: "Ir. Budi Santoso", signerTitle: "Directeur Operasional",
      signatoryId: null,
      subtotal: 765_000_000, discountAmount: 0, taxAmount: 84_150_000, total: 849_150_000,
      snapshot: { sections: [{ name: "Renovasi Rumah", items: [] }], total: "849.150.000" },
      createdById: adminId,
    },
    update: {},
  });
  const bill2a = await prisma.progressBilling.upsert({
    where: { number: "BILL-2026-003" },
    create: { number: "BILL-2026-003", status: "PAID", rabId: rab2.id, periodEnd: new Date("2026-07-31"), cumulativeValue: 424_575_000, previousValue: 0, currentValue: 424_575_000, retentionPct: 5, retentionAmount: 21_228_750, taxPct: 11, taxAmount: 42_150_000, netAmount: 424_575_000, snapshot: {}, createdById: adminId },
    update: {},
  });
  const spk2 = await prisma.projectLetter.upsert({
    where: { number: "SPK-2026-002" },
    create: {
      number: "SPK-2026-002", rabId: rab2.id, quotationId: quot2.id,
      type: "SPK", status: "SIGNED",
      subject: "Surat Perjanjian Kerja Renovasi Rumah Tinggal",
      letterDate: new Date("2026-07-16"), issuedAt: new Date("2026-07-16"), signedAt: new Date("2026-07-18"),
      recipientName: "Budi Santoso", recipientCompany: null,
      recipientAddress: "Jl. Melati No. 8, Jakarta Selatan 12345",
      signerName: "Ir. Budi Santoso", signerTitle: "Directeur Operasional",
      counterSignerName: "Budi Santoso", counterSignerTitle: "Pemilik Rumah",
      amount: 849_150_000, retentionAmount: 0, taxPct: 11,
      taxAmount: 84_150_000, totalAmount: 849_150_000,
      amountInWords: "Delapan ratus empat puluh sembilan juta seratus lima puluh ribu rupiah",
      body: {
        clauses: [
          { title: "Pasal 1 — Lingkup Pekerjaan", text: "Kontraktor melaksanakan pekerjaan renovasi dan perluasan rumah tinggal sesuai gambar kerja yang telah disepakati." },
          { title: "Pasal 2 — Nilai Kontrak", text: "Nilai kontrak adalah Rp 849.150.000 (delapan ratus empat puluh sembilan juta seratus lima puluh ribu rupiah) termasuk PPN 11%." },
          { title: "Pasal 3 — Jadwal Pelaksanaan", text: "Jadwal pelaksanaan pekerjaan adalah 3 (tiga) bulan kalender terhitung sejak tanggal mulai kerja." },
          { title: "Pasal 4 — Sistem Pembayaran", text: "Pembayaran dilakukan 2 termin: uang muka 50% dan pelunasan saat serah terima." },
          { title: "Pasal 5 — Garansi", text: "Kontraktor memberikan garansi selama 1 tahun untuk seluruh pekerjaan." },
        ],
        opening: "Pada hari ini, tanggal enam belas Juli dua ribu dua puluh enam, telah dijalin perjanjian kerja antara:",
        closing: "Demikian perjanjian ini dibuat dalam rangkap 2 (dua) dan memiliki kekuatan hukum yang sama.",
      },
      createdById: adminId,
    },
    update: {},
  });
  const inv2 = await prisma.projectLetter.upsert({
    where: { number: "INV-2026-002" },
    create: {
      number: "INV-2026-002", rabId: rab2.id, billingId: bill2a.id,
      type: "INVOICE", status: "PAID",
      subject: "Invoice Uang Muka — Renovasi Rumah Tinggal",
      letterDate: new Date("2026-07-20"), issuedAt: new Date("2026-07-20"),
      paidAt: new Date("2026-07-25"),
      recipientName: "Budi Santoso",
      signerName: "Ir. Budi Santoso", signerTitle: "Directeur Operasional",
      amount: 424_575_000, retentionAmount: 0, taxPct: 11,
      taxAmount: 42_150_000, totalAmount: 424_575_000,
      amountInWords: "Empat ratus dua puluh empat juta lima ratus tujuh puluh lima ribu rupiah",
      body: { lines: [{ description: "Uang muka 50% Renovasi Rumah Tinggal", amount: 424_575_000 }] },
      createdById: adminId,
    },
    update: {},
  });
  await prisma.projectLetter.upsert({
    where: { number: "KWIT-2026-002" },
    create: {
      number: "KWIT-2026-002", rabId: rab2.id, parentLetterId: inv2.id,
      type: "KWITANSI", status: "SIGNED",
      subject: "Kwitansi Uang Muka Renovasi",
      letterDate: new Date("2026-07-25"), issuedAt: new Date("2026-07-25"), signedAt: new Date("2026-07-25"),
      recipientName: "Budi Santoso",
      signerName: "Ir. Budi Santoso", signerTitle: "Directeur Operasional",
      amount: 424_575_000, retentionAmount: 0, taxPct: 0, taxAmount: 0, totalAmount: 424_575_000,
      amountInWords: "Empat ratus dua puluh empat juta lima ratus tujuh puluh lima ribu rupiah",
      body: {},
      createdById: adminId,
    },
    update: {},
  });
  const sub2 = await prisma.projectSubmission.upsert({
    where: { number: "SUB-2026-004" },
    create: {
      number: "SUB-2026-004", rabId: rab2.id, requestedById: adminId,
      type: "MATERIAL", status: "APPROVED_CLIENT",
      title: "Perubahan Tipe Keramik Lantai",
      reason: "Tipe keramik yang disepakati di RAB tidak tersedia di supplier",
      neededDate: new Date("2026-08-05"), estimatedCost: 4_500_000,
      submittedAt: new Date("2026-08-01"), reviewedAt: new Date("2026-08-02"),
      reviewNote: "Disetujui dengan selisih harga ditanggung supplier",
      forwardedAt: new Date("2026-08-03"), clientDecidedAt: new Date("2026-08-04"),
      clientNote: "Setuju.",
    },
    update: {},
  });
  const existingItems2 = await prisma.projectSubmissionItem.count({ where: { submissionId: sub2.id } });
  if (existingItems2 === 0) {
    await prisma.projectSubmissionItem.createMany({ data: [
      { submissionId: sub2.id, name: "Keramik Platinum 60x60", spec: "Grade A", unit: "m2", quantity: 95, unitPrice: 185_000, amount: 17_575_000, note: "Sesuai RAB" },
    ]});
  }
  const existingLog2 = await prisma.logbookEntry.count({ where: { rabId: rab2.id } });
  if (existingLog2 === 0) {
    await prisma.logbookEntry.createMany({ data: [
      { rabId: rab2.id, date: new Date("2026-08-14"), timeOfDay: "08:30", category: "LAINNYA", severity: "INFO", title: "Rapat Koordinasi Progress", description: "Progress pekerjaan mencapai 45%. Pembongkaran selesai, fondasi dan sloof selesai 100%, dinding baru sudah 60%.", actionTaken: "Percepat pekerjaan dinding agar sesuai jadwal", isResolved: false },
      { rabId: rab2.id, date: new Date("2026-08-10"), timeOfDay: "09:00", category: "KUNJUNGAN_KONSULTAN", severity: "INFO", title: "Survey Lokasi oleh Klien", description: "Klien meninjau langsung progress di lokasi. Klien puas dengan kualitas pekerjaan fondasi.", actionTaken: "Melanjutkan pekerjaan sesuai jadwal", isResolved: true, resolvedAt: new Date("2026-08-10") },
      { rabId: rab2.id, date: new Date("2026-08-05"), timeOfDay: "07:30", category: "INSTRUKSI_LAPANGAN", severity: "RINGAN", title: "Perubahan Desain Plafond", description: "Pemilik menginginkan perubahan ketinggian plafond dari 2.8m menjadi 3.0m di area ruang tamu.", actionTaken: "Menyesuaikan detail pekerjaan plaster dan plafon", isResolved: true, resolvedAt: new Date("2026-08-07") },
    ]});
  }
  const existingMemos2 = await prisma.siteMemo.count({ where: { rabId: rab2.id } });
  if (existingMemos2 === 0) {
    await prisma.siteMemo.createMany({ data: [
      { number: "SM-IN-2026-002", rabId: rab2.id, direction: "INCOMING", category: "INSTRUKSI", status: "IN_PROGRESS", subject: "Penambahan Area Carport", body: "Mohon penambahan luasan carport dari 20 m2 menjadi 30 m2 sesuai kebutuhan pemilik.", fromParty: "Budi Santoso", toParty: "PT Sanata Construction", letterDate: new Date("2026-08-12"), dueDate: new Date("2026-08-18") },
    ]});
  }
  const existingDR2 = await prisma.dailyReport.count({ where: { rabId: rab2.id } });
  if (existingDR2 === 0) {
    await prisma.dailyReport.createMany({ data: [
      { rabId: rab2.id, date: new Date("2026-08-14"), weatherAfternoon: "CERAH", workforce: { pekerja: 8 }, activities: "Pemasangan dinding batako lantai 2", notes: "Progress 60%", createdById: adminId },
      { rabId: rab2.id, date: new Date("2026-08-13"), weatherAfternoon: "CERAH", workforce: { pekerja: 9 }, activities: "Pemasangan sloof perluasan", notes: "Sloof selesai 100%", createdById: adminId },
      { rabId: rab2.id, date: new Date("2026-08-12"), weatherAfternoon: "BERAWAN", workforce: { pekerja: 7 }, activities: "Pemasangan kolom praktis lantai 2", notes: "Kolom perluasan berdiri", createdById: adminId },
      { rabId: rab2.id, date: new Date("2026-08-11"), weatherAfternoon: "CERAH", workforce: { pekerja: 10 }, activities: "Pemasangan fondasi footplat perluasan", notes: "Fondasi footplat selesai", createdById: adminId },
      { rabId: rab2.id, date: new Date("2026-08-10"), weatherAfternoon: "CERAH", workforce: { pekerja: 6 }, activities: "Pembongkaran dinding lama area belakang", notes: "Pembersihan puing selesai", createdById: adminId },
      { rabId: rab2.id, date: new Date("2026-08-09"), weatherAfternoon: "HUJAN", workforce: { pekerja: 5 }, activities: "Persiapan perancah dan bekisting", notes: "Hujan setengah hari", createdById: adminId },
    ]});
  }
  await Promise.all([
    prisma.documentCounter.upsert({ where: { id: "SPK-2026" }, update: { lastSeq: 2, year: 2026 }, create: { id: "SPK-2026", series: "SPK", year: 2026, lastSeq: 2 } }),
    prisma.documentCounter.upsert({ where: { id: "INV-2026" }, update: { lastSeq: 2, year: 2026 }, create: { id: "INV-2026", series: "INV", year: 2026, lastSeq: 2 } }),
    prisma.documentCounter.upsert({ where: { id: "BILL-2026" }, update: { lastSeq: 3, year: 2026 }, create: { id: "BILL-2026", series: "BILL", year: 2026, lastSeq: 3 } }),
    prisma.documentCounter.upsert({ where: { id: "SUB-2026" }, update: { lastSeq: 4, year: 2026 }, create: { id: "SUB-2026", series: "SUB", year: 2026, lastSeq: 4 } }),
    prisma.documentCounter.upsert({ where: { id: "KWIT-2026" }, update: { lastSeq: 2, year: 2026 }, create: { id: "KWIT-2026", series: "KWIT", year: 2026, lastSeq: 2 } }),
    prisma.documentCounter.upsert({ where: { id: "BAPP-2026" }, update: { lastSeq: 1, year: 2026 }, create: { id: "BAPP-2026", series: "BAPP", year: 2026, lastSeq: 1 } }),
  ]);
  console.log("Seeded 2 RAB projects with full data (sections, items, quotations, billings, letters, submissions, logbook, memos, daily reports).");
}



/**
 * Konten situs awal — persis teks yang sebelumnya di-hardcode di komponen
 * halaman, kini dipindah ke database supaya bisa diedit dari admin.
 * Setiap item di-upsert agar perubahan setting langsung propagasi tanpa perlu
 * hapus manual terlebih dahulu.
 */
interface SeedContentItem {
  title: string;
  subtitle?: string | null;
  body?: string | null;
  icon?: string | null;
  imageUrl?: string | null;
  href?: string | null;
  /** Field pilihan & angka koleksi (mis. warna dan ukuran lantai model 3D). */
  meta?: Record<string, string | number>;
}

async function seedSiteContent() {
  const content: Record<string, SeedContentItem[]> = {
    home_hero_scenes: [
      {
        title: "Modular Skyscraper",
        subtitle: "Perakitan berbantuan drone dengan panel fasad adaptif.",
        href: "/projects",
      },
      {
        title: "Integrated Transit Hub",
        subtitle: "Sistem konstruksi tanpa jeda untuk infrastruktur mobilitas generasi baru.",
        href: "/services",
      },
      {
        title: "Coastal Urban Grid",
        subtitle: "Rekayasa hunian pesisir yang siap menghadapi beban lingkungan ekstrem.",
        href: "/about",
      },
    ],
    // Contoh agen widget WhatsApp. Nomor memakai contoh dokumentasi dan wajib
    // diganti dengan nomor tim sebelum situs dipublikasikan.
    whatsapp_agents: [
      {
        title: "Tim Penawaran",
        subtitle: "Estimasi & RAB",
        body: "Perhitungan biaya, penawaran harga, dan jadwal survei lokasi.",
        meta: { phone: "6285788882662", hours: "08:00-17:00", keywords: "harga biaya rab penawaran estimasi survei desain" },
      },
      {
        title: "Tim Proyek",
        subtitle: "Pelaksanaan Lapangan",
        body: "Progres pekerjaan, jadwal, dan koordinasi di lokasi proyek.",
        meta: { phone: "6285788882662", hours: "08:00-16:00", keywords: "progres pekerjaan lapangan jadwal termin garansi pemeliharaan" },
      },
    ],
    // Contoh gedung 5 lantai — urutan dari lantai paling bawah ke atas.
    // Ukuran memakai meter sungguhan; model menskalakan sendiri agar pas.
    building_floors: [
      {
        title: "Basement — Parkir & Utilitas",
        subtitle: "620 m²",
        body: "Area parkir 24 mobil, ruang pompa, panel listrik utama, dan tandon air bersih. Struktur dinding penahan tanah beton bertulang tebal 30 cm.",
        href: "/services",
        meta: { accent: "indigo", heightM: 3.2, widthM: 28, depthM: 22, startWeek: 0, durationWeeks: 6 },
      },
      {
        title: "Lantai 1 — Lobi & Ritel",
        subtitle: "540 m²",
        body: "Lobi utama double height, dua unit ritel, resepsionis, dan area drop-off. Fasad kaca tempered 12 mm dengan rangka aluminium.",
        href: "/projects",
        meta: { accent: "cyan", heightM: 4.5, widthM: 26, depthM: 21, startWeek: 4, durationWeeks: 7 },
      },
      {
        title: "Lantai 2 — Kantor Sewa",
        subtitle: "480 m²",
        body: "Ruang kerja terbuka untuk 60 orang, empat ruang rapat, dan pantry. Lantai raised floor untuk jalur kabel data.",
        href: "/services",
        meta: { accent: "cyan", heightM: 3.6, widthM: 24, depthM: 20, startWeek: 9, durationWeeks: 6 },
      },
      {
        title: "Lantai 3 — Kantor Sewa",
        subtitle: "480 m²",
        body: "Tata ruang sama dengan lantai 2, disiapkan untuk penyewa tunggal. Plafon akustik dan pencahayaan LED 350 lux.",
        href: "/services",
        meta: { accent: "cyan", heightM: 3.6, widthM: 24, depthM: 20, startWeek: 14, durationWeeks: 6 },
      },
      {
        title: "Rooftop — Mekanikal & Taman",
        subtitle: "300 m²",
        body: "Chiller, menara pendingin, panel surya 18 kWp, dan taman atap dengan lapisan waterproofing membran bakar.",
        href: "/about",
        meta: { accent: "emerald", heightM: 2.8, widthM: 20, depthM: 16, startWeek: 20, durationWeeks: 5 },
      },
    ],
    home_stats: [
      { title: "15", subtitle: "+", body: "Tahun Pengalaman" },
      { title: "120", subtitle: "+", body: "Proyek Selesai" },
      { title: "50", subtitle: "+", body: "Klien Puas" },
      { title: "30", subtitle: "+", body: "Engineer Ahli" },
    ],
          sanata_services: [
            { icon: "DraftingCompass", title: "Architecture & Engineering", subtitle: "Enterprise Design", body: "Masterplanning, BIM coordination, and parametric facade development.", href: "/services" },
            { icon: "Cable", title: "Civil Engineering", subtitle: "Execution System", body: "High-performance structural systems, utility corridors, and site execution control.", href: "/services" },
            { icon: "Compass", title: "Interior Design", subtitle: "Spatial Intelligence", body: "Spatial experiences with smart glass, adaptive lighting, and premium material strategy.", href: "/services" },
          ],
          rumahesra_services: [
            { icon: "Building2", title: "Structure Engineering", subtitle: "Residential Core", body: "Residential structure optimization with resilient framing and seismic readiness.", href: "/services" },
            { icon: "HardHat", title: "Civil Engineering", subtitle: "Integrated Utility", body: "Infrastructure, drainage, and efficient construction sequencing for modern living.", href: "/services" },
            { icon: "LayoutGrid", title: "Space Planning", subtitle: "Human-Centered Living", body: "Layouts that balance wellness, privacy, and long-term adaptability.", href: "/services" },
          ],
    home_services: [
      { icon: "Building2", title: "Konstruksi Bangunan", body: "Pembangunan rumah tinggal, ruko, hingga gedung komersial dari fondasi sampai serah terima." },
      { icon: "Hammer", title: "Renovasi & Interior", body: "Renovasi struktur, perluasan bangunan, dan penataan interior sesuai kebutuhan Anda." },
      { icon: "Ruler", title: "Desain Arsitektur", body: "Perencanaan desain dan gambar kerja yang matang sebelum proyek mulai dikerjakan." },
      { icon: "ClipboardList", title: "Manajemen Proyek", body: "Pengawasan jadwal, anggaran, dan kualitas kerja di setiap tahap pembangunan." },
    ],
    home_why: [
      { icon: "ShieldCheck", title: "Garansi Kualitas", body: "Material dan pengerjaan diawasi ketat sesuai standar konstruksi nasional." },
      { icon: "Clock", title: "Tepat Waktu", body: "Jadwal proyek yang realistis, dipantau ketat hingga hari serah terima." },
      { icon: "Award", title: "Legal & Bersertifikat", body: "Tim insinyur berpengalaman dengan sertifikasi keahlian konstruksi." },
      { icon: "Users2", title: "Tim Berdedikasi", body: "Project manager khusus mendampingi Anda dari awal hingga akhir proyek." },
    ],
    home_process: [
      { icon: "MessagesSquare", subtitle: "01", title: "Konsultasi", body: "Diskusi kebutuhan, lokasi, dan anggaran proyek Anda bersama tim kami." },
      { icon: "PenTool", subtitle: "02", title: "Desain & Perencanaan", body: "Penyusunan gambar kerja, RAB, dan jadwal pelaksanaan proyek." },
      { icon: "HardHat", subtitle: "03", title: "Konstruksi", body: "Pengerjaan di lapangan dengan pengawasan mutu dan keselamatan kerja." },
      { icon: "KeyRound", subtitle: "04", title: "Serah Terima", body: "Quality check akhir dan serah terima proyek sesuai kesepakatan." },
    ],
    certificates: [
      { icon: "BadgeCheck", title: "ISO 9001:2015" },
      { icon: "ShieldCheck", title: "Sertifikasi K3 Konstruksi" },
      { icon: "FileCheck2", title: "SBU Jasa Konstruksi" },
      { icon: "Award", title: "LPJK Terdaftar" },
    ],
    testimonials: [
      { title: "Budi Santoso", subtitle: "Pemilik Rumah, Jakarta Selatan", body: "Sanata mengerjakan renovasi rumah kami tepat waktu dan hasilnya jauh melebihi ekspektasi. Komunikasi tim sangat profesional." },
      { title: "Sinta Wijaya", subtitle: "Direktur Operasional, Retail Group", body: "Proyek ruko komersial kami ditangani dengan sangat rapi. Setiap tahap dilaporkan jelas, tidak ada biaya tersembunyi." },
      { title: "Ahmad Rahman", subtitle: "Pengembang Properti", body: "Tim engineering Sanata sangat kompeten dalam menangani struktur bangunan kompleks. Sangat merekomendasikan." },
    ],
    about_values: [
      { icon: "ShieldCheck", title: "Transparansi", body: "Quotation detail, breakdown lingkup & material yang jelas. Tidak ada proses tersembunyi." },
      { icon: "BadgeCheck", title: "Pendidikan Klien", body: "Panduan klien langkah demi langkah agar mereka memahami keputusan teknis dan alasan di baliknya." },
      { icon: "Target", title: "Kualitas Berbasis Engineering", body: "Implementasi SOP ketat berdasarkan standar SNI / ASTM dengan fokus pada durabilitas jangka panjang." },
      { icon: "TrendingUp", title: "Fleksibel", body: "Partial work (struktur saja, interior saja) hingga full project (0-100%). Kolaborasi adaptif sesuai kebutuhan." },
    ],
    about_timeline: [
      { title: "2010", subtitle: "Awal Berdiri", body: "Sanata memulai langkah sebagai kontraktor renovasi hunian di Jakarta." },
      { title: "2015", subtitle: "Ekspansi Komersial", body: "Mulai menangani proyek ruko dan gedung komersial skala menengah." },
      { title: "2020", subtitle: "Sertifikasi Nasional", body: "Memperoleh ISO 9001:2015 dan sertifikasi K3 konstruksi." },
      { title: "2026", subtitle: "120+ Proyek", body: "Melayani klien residensial, komersial, dan retail di seluruh Jabodetabek dan sekitarnya." },
    ],
    about_leadership: [
      { title: "Rangga Arya Madini Djasa", subtitle: "Founder and Director" },
      { title: "Ir. Marudut Sagala S.T.", subtitle: "Project Manager" },
      { title: "Radiansyah Hamdan", subtitle: "Site / QC Engineer" },
      { title: "Mesya Putri Zararosa S.E.", subtitle: "Business Development" },
      { title: "Sabiq Alfarisy", subtitle: "Visual Artist / Sculptor" },
      { title: "Nanda Rachmawan S.T.", subtitle: "Architect" },
      { title: "Desi Sri Sukmawati S.E.", subtitle: "Accounting & Finance" },
      { title: "Hadi Fathu Masykuri S.E.", subtitle: "Document Control & Technical Admin" },
    ],
    about_awards: [
      { title: "ISO 9001:2015" },
      { title: "Sertifikasi K3 Konstruksi" },
      { title: "SBU Jasa Konstruksi" },
      { title: "LPJK Terdaftar" },
      { title: "Anugerah Kontraktor Terbaik 2023" },
    ],
    faq: [
      { title: "Berapa lama proses pembangunan rumah tinggal?", body: "Untuk rumah tinggal 2 lantai umumnya 6–10 bulan, tergantung luas bangunan, kompleksitas desain, dan kesiapan lahan. Jadwal detail kami susun bersama RAB di tahap perencanaan." },
      { title: "Apakah Sanata menyediakan jasa desain?", body: "Ya. Kami menyediakan layanan desain arsitektur dan gambar kerja lengkap, yang bisa diambil terpisah maupun satu paket dengan pelaksanaan konstruksi." },
      { title: "Bagaimana sistem pembayarannya?", body: "Pembayaran dilakukan bertahap mengikuti progres pekerjaan (termin) yang disepakati di kontrak. Tidak ada biaya tersembunyi di luar RAB yang disetujui." },
      { title: "Apakah ada garansi setelah proyek selesai?", body: "Ada. Kami memberikan masa pemeliharaan setelah serah terima untuk menangani perbaikan yang menjadi tanggung jawab pelaksana." },
      { title: "Area mana saja yang dilayani?", body: "Fokus utama kami Jabodetabek. Untuk proyek di luar area tersebut, silakan hubungi tim kami untuk pembahasan lebih lanjut." },
    ],
        service_detail_advantages: [
          { icon: "BadgeCheck", title: "Tim Ahli Berpengalaman", body: "Tim insinyur dan pelaksana lapangan berpengalaman untuk proyek residensial maupun komersial." },
          { icon: "ShieldCheck", title: "Material Berkualitas", body: "Material dan metode kerja dipilih untuk menjaga mutu, keamanan, dan ketahanan bangunan." },
          { icon: "ClipboardList", title: "Pengawasan Transparan", body: "Setiap tahap dipantau dengan laporan progres dan koordinasi yang jelas bersama klien." },
          { icon: "Target", title: "Deliverable Presisi", body: "Target mutu, jadwal, dan biaya dikelola dengan standar eksekusi yang terukur." },
        ],
        service_detail_timeline: [
          { title: "Konsultasi & Survei Lokasi", subtitle: "1-3 hari", body: "Diskusi awal, peninjauan kebutuhan, dan survei kondisi eksisting." },
          { title: "Desain & Penyusunan RAB", subtitle: "3-7 hari", body: "Penyusunan konsep, gambar kerja, dan perhitungan biaya awal." },
          { title: "Pengerjaan Konstruksi", subtitle: "Sesuai skala proyek", body: "Pelaksanaan lapangan dengan pengawasan mutu, keselamatan, dan progres." },
          { title: "Quality Check & Serah Terima", subtitle: "1-2 hari", body: "Pemeriksaan akhir, punch list, dan serah terima hasil pekerjaan." },
        ],
        service_detail_faq: [
          { title: "Apakah harga sudah termasuk material?", body: "Estimasi harga yang ditampilkan adalah harga dasar jasa; rincian material dan RAB final diberikan setelah survei lokasi." },
          { title: "Berapa lama garansi pengerjaan?", body: "Kami memberikan garansi struktur dan pengerjaan sesuai kesepakatan kontrak, umumnya 1-3 tahun tergantung jenis layanan." },
          { title: "Apakah bisa custom sesuai kebutuhan?", body: "Tentu. Setiap proyek dimulai dengan konsultasi untuk menyesuaikan lingkup kerja dengan kebutuhan Anda." },
        ],
    career_benefits: [
      { icon: "HeartHandshake", title: "Lingkungan Suportif", body: "Tim yang saling mendukung dengan budaya kerja terbuka." },
      { icon: "TrendingUp", title: "Jenjang Karier", body: "Kesempatan berkembang lewat proyek yang makin menantang." },
      { icon: "GraduationCap", title: "Pelatihan Berkala", body: "Sertifikasi keahlian dan pelatihan teknis rutin." },
      { icon: "ShieldCheck", title: "Jaminan Kesehatan", body: "BPJS Kesehatan dan Ketenagakerjaan untuk seluruh karyawan." },
    ],
    career_positions: [
      { title: "Site Engineer", subtitle: "Full-time", body: "Jakarta Selatan" },
      { title: "Quantity Surveyor", subtitle: "Full-time", body: "Jakarta Selatan" },
      { title: "Drafter Arsitektur", subtitle: "Full-time", body: "Jakarta Selatan" },
      { title: "Project Manager", subtitle: "Full-time", body: "Jabodetabek" },
    ],
    client_sectors: [
      { icon: "Home", title: "Residensial", body: "Rumah tinggal, townhouse, dan renovasi hunian pribadi." },
      { icon: "Store", title: "Komersial", body: "Ruko, kantor, restoran, dan ruang ritel." },
      { icon: "Factory", title: "Industri", body: "Gudang, workshop, dan fasilitas produksi ringan." },
      { icon: "Landmark", title: "Institusi", body: "Fasilitas pendidikan, ibadah, dan layanan publik." },
    ],
    contact_info: [
      { icon: "MapPin", title: "Alamat", body: "Jalan Puring, Ciputat Timur, Tangerang Selatan 15419" },
      { icon: "Phone", title: "Telepon", body: "+62 8578 888 2662" },
      { icon: "Mail", title: "Email", body: "Rumamesra@santarasbc.com" },
      { icon: "Clock", title: "Jam Operasional", body: "Senin - Sabtu, 08.00 - 17.00 WIB" },
    ],
        privacy_sections: [
          { title: "1. Data yang Kami Kumpulkan", body: "Kami mengumpulkan data yang Anda berikan secara langsung melalui formulir kontak atau permintaan penawaran, meliputi nama, email, nomor telepon, dan kebutuhan proyek." },
          { title: "2. Penggunaan Data", body: "Data digunakan untuk menindaklanjuti konsultasi, penawaran, dan komunikasi layanan, serta tidak dibagikan kepada pihak ketiga tanpa dasar yang sah." },
          { title: "3. Penyimpanan Data", body: "Data disimpan pada sistem internal kami selama diperlukan untuk operasional bisnis dan kepatuhan hukum yang berlaku." },
          { title: "4. Hak Anda", body: "Anda berhak meminta akses, koreksi, atau penghapusan data pribadi melalui kanal kontak resmi kami." },
          { title: "5. Perubahan Kebijakan", body: "Kebijakan ini dapat diperbarui sewaktu-waktu. Perubahan akan dipublikasikan melalui halaman ini." },
        ],
        terms_sections: [
          { title: "1. Penerimaan Ketentuan", body: "Dengan mengakses situs ini atau menggunakan layanan kami, Anda dianggap menyetujui syarat dan ketentuan yang berlaku." },
          { title: "2. Lingkup Layanan", body: "Estimasi harga di situs bersifat indikatif dan dapat berubah setelah survei lokasi serta penyusunan RAB final." },
          { title: "3. Kontrak Kerja", body: "Setiap proyek konstruksi akan diikat dengan perjanjian kerja tertulis yang mengatur lingkup pekerjaan, jadwal, dan pembayaran." },
          { title: "4. Batasan Tanggung Jawab", body: "Sanata Construction tidak bertanggung jawab atas keterlambatan yang disebabkan force majeure atau perubahan lingkup dari klien." },
          { title: "5. Hukum yang Berlaku", body: "Syarat dan ketentuan ini tunduk pada hukum yang berlaku di Republik Indonesia." },
        ],
  };

  let created = 0;
  let updated = 0;

  // Upsert per-item: setiap judul unik di-{collection} mendapat update jika berbeda.
  // Ini membuat seed idempotent — run berkali-kali tetap konsisten.
  for (const [collection, items] of Object.entries(content)) {
    for (let order = 0; order < items.length; order++) {
      const item = items[order]!;
      const where = { collection_title: { collection, title: item.title } };

      const data = {
        collection,
        title: item.title,
        subtitle: item.subtitle ?? null,
        body: item.body ?? null,
        icon: item.icon ?? null,
        imageUrl: item.imageUrl ?? null,
        href: item.href ?? null,
        meta: item.meta ? (item.meta as Prisma.InputJsonValue) : Prisma.DbNull,
        order,
        isActive: true,
      };

      const existing = await prisma.siteCollectionItem.findUnique({ where });
      if (!existing) {
        await prisma.siteCollectionItem.create({ data });
        created++;
      } else {
        // update jika ada field yang berbeda
        const changed =
          existing.subtitle !== data.subtitle ||
          existing.body !== data.body ||
          existing.icon !== data.icon ||
          existing.imageUrl !== data.imageUrl ||
          existing.href !== data.href ||
          existing.order !== data.order;
        if (changed) {
          await prisma.siteCollectionItem.update({ where, data });
          updated++;
        }
      }
    }
  }

  // Sumber tunggal: daftar setting hidup di registry config, bukan disalin ke
  // sini. Salinan terpisah sempat membuat setting baru tidak ikut ter-seed.
  const settings = SITE_SETTING_DEFAULTS;

  for (const setting of settings) {
    await prisma.siteSetting.upsert({
      where: { key: setting.key },
      update: { group: setting.group, label: setting.label, type: setting.type, order: setting.order },
      create: setting,
    });
  }

  console.log(`Seeded ${created} site content items (${updated} updated) and ${settings.length} settings.`);
}

/**
 * Data estimasi biaya: Harga Satuan Dasar -> AHSP -> RAB contoh.
 * Koefisien AHSP mengacu pola SNI/Permen PUPR 28/2016; harga satuan adalah
 * contoh untuk wilayah Jabodetabek dan perlu disesuaikan sebelum dipakai nyata.
 */
async function seedEstimation() {
  const priceItems = [
    // Upah (OH = orang hari)
    { code: "L.01", name: "Pekerja", type: "LABOR", unit: "OH", unitPrice: 150_000 },
    { code: "L.02", name: "Tukang batu", type: "LABOR", unit: "OH", unitPrice: 180_000 },
    { code: "L.03", name: "Kepala tukang", type: "LABOR", unit: "OH", unitPrice: 200_000 },
    { code: "L.04", name: "Mandor", type: "LABOR", unit: "OH", unitPrice: 220_000 },
    { code: "L.05", name: "Tukang kayu", type: "LABOR", unit: "OH", unitPrice: 180_000 },
    { code: "L.06", name: "Tukang besi", type: "LABOR", unit: "OH", unitPrice: 185_000 },
    // Bahan
    { code: "M.01", name: "Semen Portland", type: "MATERIAL", unit: "kg", unitPrice: 1_600 },
    { code: "M.02", name: "Pasir pasang", type: "MATERIAL", unit: "m3", unitPrice: 350_000 },
    { code: "M.03", name: "Pasir beton", type: "MATERIAL", unit: "m3", unitPrice: 380_000 },
    { code: "M.04", name: "Kerikil / split 2-3 cm", type: "MATERIAL", unit: "m3", unitPrice: 420_000 },
    { code: "M.05", name: "Batu belah 15/20 cm", type: "MATERIAL", unit: "m3", unitPrice: 320_000 },
    { code: "M.06", name: "Bata merah", type: "MATERIAL", unit: "bh", unitPrice: 900 },
    { code: "M.07", name: "Besi beton polos", type: "MATERIAL", unit: "kg", unitPrice: 14_000 },
    { code: "M.08", name: "Kayu bekisting", type: "MATERIAL", unit: "m3", unitPrice: 3_500_000 },
    { code: "M.09", name: "Pasir urug", type: "MATERIAL", unit: "m3", unitPrice: 250_000 },
    { code: "M.10", name: "Air kerja", type: "MATERIAL", unit: "liter", unitPrice: 50 },
    // Alat
    { code: "E.01", name: "Concrete mixer", type: "EQUIPMENT", unit: "jam", unitPrice: 85_000 },
    { code: "E.02", name: "Concrete vibrator", type: "EQUIPMENT", unit: "jam", unitPrice: 45_000 },
  ] as const;

  const priceByCode = new Map<string, string>();

  // Daerah acuan master harga satuan: Jabodetabek. Master `Region` adalah
  // sumber kebenaran, jadi region yang dipakai harus di-lookup (bukan
  // menulis teks bebas seperti "Jabodetabek" yang tak dikenal master).
  const jabodetabek =
    (await prisma.region.findUnique({ where: { code: "JKT" } })) ??
    (await prisma.region.create({
      data: { code: "JKT", name: "Jakarta", province: "DKI Jakarta", island: "Jawa" },
    }));

  for (const item of priceItems) {
    const saved = await prisma.priceItem.upsert({
      where: { code: item.code },
      update: {
        name: item.name,
        type: item.type,
        unit: item.unit,
        unitPrice: item.unitPrice,
        regionId: jabodetabek.id,
        region: jabodetabek.code,
      },
      create: {
        ...item,
        regionId: jabodetabek.id,
        region: jabodetabek.code,
      },
    });
    priceByCode.set(item.code, saved.id);
  }

  const ahspList = [
    {
      code: "A.2.3.1.1",
      name: "Galian tanah biasa sedalam 1 m",
      unit: "m3",
      category: "Pekerjaan Tanah",
      components: [
        ["L.01", 0.75],
        ["L.04", 0.025],
      ],
    },
    {
      code: "A.2.3.2.1",
      name: "Urugan pasir bawah pondasi",
      unit: "m3",
      category: "Pekerjaan Tanah",
      components: [
        ["L.01", 0.3],
        ["L.04", 0.01],
        ["M.09", 1.2],
      ],
    },
    {
      code: "A.3.2.1.1",
      name: "Pasangan pondasi batu belah 1PC : 5PP",
      unit: "m3",
      category: "Pekerjaan Pondasi",
      components: [
        ["L.01", 1.5],
        ["L.02", 0.75],
        ["L.03", 0.075],
        ["L.04", 0.075],
        ["M.05", 1.2],
        ["M.01", 136],
        ["M.02", 0.544],
      ],
    },
    {
      code: "A.4.1.1.7",
      name: "Beton mutu K-250 (fc' 21,7 MPa)",
      unit: "m3",
      category: "Pekerjaan Beton",
      components: [
        ["L.01", 1.65],
        ["L.02", 0.275],
        ["L.03", 0.028],
        ["L.04", 0.083],
        ["M.01", 384],
        ["M.03", 0.692],
        ["M.04", 1.022],
        ["M.10", 215],
        ["E.01", 0.5],
        ["E.02", 0.3],
      ],
    },
    {
      code: "A.4.1.1.17",
      name: "Pembesian 10 kg dengan besi polos",
      unit: "kg",
      category: "Pekerjaan Beton",
      components: [
        ["L.01", 0.007],
        ["L.06", 0.007],
        ["L.03", 0.0007],
        ["L.04", 0.0004],
        ["M.07", 1.05],
      ],
    },
    {
      code: "A.4.4.1.1",
      name: "Pemasangan 1 m2 dinding bata merah 1PC : 5PP tebal 1/2 bata",
      unit: "m2",
      category: "Pekerjaan Dinding",
      components: [
        ["L.01", 0.3],
        ["L.02", 0.1],
        ["L.03", 0.01],
        ["L.04", 0.015],
        ["M.06", 70],
        ["M.01", 11.5],
        ["M.02", 0.043],
      ],
    },
    {
      code: "A.4.4.2.1",
      name: "Plesteran 1PC : 5PP tebal 15 mm",
      unit: "m2",
      category: "Pekerjaan Dinding",
      components: [
        ["L.01", 0.3],
        ["L.02", 0.15],
        ["L.03", 0.015],
        ["L.04", 0.015],
        ["M.01", 5.184],
        ["M.02", 0.026],
      ],
    },
  ] as const;

  for (const ahsp of ahspList) {
    const saved = await prisma.ahsp.upsert({
      where: { code: ahsp.code },
      update: { name: ahsp.name, unit: ahsp.unit, category: ahsp.category },
      create: { code: ahsp.code, name: ahsp.name, unit: ahsp.unit, category: ahsp.category, overheadPct: 10 },
    });
    // Komponen selalu ditulis ulang agar seed idempoten.
    await prisma.ahspComponent.deleteMany({ where: { ahspId: saved.id } });
    await prisma.ahspComponent.createMany({
      data: ahsp.components.map(([code, coefficient], order) => ({
        ahspId: saved.id,
        priceItemId: priceByCode.get(code)!,
        coefficient,
        order,
      })),
    });
  }

  console.log(`Seeded ${priceItems.length} price items and ${ahspList.length} AHSP entries.`);
}

// ============================================
// SANTRA WORKFORCE SEED - FULL CAPACITY
// 55+ workers dengan distribusi realistis
// ============================================

async function seedWorkforce(adminId: string) {
  // Seed WorkforceRoles - semua peran lengkap
  const workforceRoles = [
    // Peran manajemen proyek
    { role: "DIREKTUR_UTAMA" as const, label: "Directeur Utama", order: 1 },
    { role: "DIREKTUR" as const, label: "Directeur", order: 2 },
    { role: "MANAGER_PROYEK" as const, label: "Manager Proyek", order: 3 },
    { role: "SITE_MANAGER" as const, label: "Site Manager", order: 4 },
    { role: "PIMPINAN_PROYEK" as const, label: "Pimpinan Proyek", order: 5 },
    // Peran lapangan
    { role: "KEPALA_TUKANG" as const, label: "Kepala Tukang", order: 10 },
    { role: "MANDOR" as const, label: "Mandor", order: 11 },
    { role: "TUKANG_BATU" as const, label: "Tukang Batu", order: 12 },
    { role: "TUKANG_KAYU" as const, label: "Tukang Kayu", order: 13 },
    { role: "TUKANG_BESI" as const, label: "Tukang Besi", order: 14 },
    { role: "OPERATOR" as const, label: "Operator", order: 15 },
    { role: "PEKERJA" as const, label: "Pekerja", order: 20 },
    { role: "STAF" as const, label: "Staf", order: 30 },
    { role: "LAINNYA" as const, label: "Lainnya", order: 99 },
  ];

  for (const wr of workforceRoles) {
    await prisma.workforceRole.upsert({
      where: { role: wr.role },
      update: { label: wr.label, order: wr.order, isActive: true },
      create: { role: wr.role, label: wr.label, order: wr.order, isActive: true },
    });
  }

  // Initialize all counters
  const counterPrefixes = ["WORKER-M", "WORKER-T", "WORKER-K", "WORKER-B", "WORKER-O", "WORKER-P", "WORKER-KT", "ASS", "JOB", "LOG", "QC", "KPI", "TL", "LN"];
  for (const prefix of counterPrefixes) {
    await prisma.santraCounter.upsert({
      where: { prefix },
      update: {},
      create: { prefix, lastSeq: 0 },
    });
  }

  // Check if workers exist - create workers only if none exist
  const existingWorkers = await prisma.worker.count();
  if (existingWorkers === 0) {
    // Create Workers - FULL CAPACITY (55 workers)
  const workersData = [
    // ===== MANDOR (4 workers) - Supervisor lapangan senior =====
    { workerCode: "M-0001", name: "Harsono", role: "MANDOR" as const, phone: "081234567801", ktpNumber: "3201234567890001", grade: "A" as const, skills: ["masonry", "supervision", "concrete"], experienceYears: 15, status: "ACTIVE" as const, joinDate: new Date("2015-03-01") },
    { workerCode: "M-0002", name: "Dedi Kurniawan", role: "MANDOR" as const, phone: "081234567802", ktpNumber: "3201234567890002", grade: "A" as const, skills: ["carpentry", "supervision", "finishing"], experienceYears: 12, status: "ACTIVE" as const, joinDate: new Date("2017-06-15") },
    { workerCode: "M-0003", name: "Asep Saepuloh", role: "MANDOR" as const, phone: "081234567803", ktpNumber: "3201234567890003", grade: "B" as const, skills: ["steel", "supervision"], experienceYears: 10, status: "ACTIVE" as const, joinDate: new Date("2019-01-10") },
    { workerCode: "M-0004", name: "Sukmawan", role: "MANDOR" as const, phone: "081234567804", ktpNumber: "3201234567890004", grade: "B" as const, skills: ["general", "supervision"], experienceYears: 8, status: "ACTIVE" as const, joinDate: new Date("2020-05-20") },

    // ===== KEPALA TUKANG (4 workers) - Lead craftsmen =====
    { workerCode: "KT-0001", name: "Ucup Surucup", role: "KEPALA_TUKANG" as const, phone: "081234567751", ktpNumber: "3201234567890051", grade: "A" as const, skills: ["masonry", "leadership", "plaster"], experienceYears: 12, status: "ACTIVE" as const, joinDate: new Date("2016-08-01") },
    { workerCode: "KT-0002", name: "Maman Suparman", role: "KEPALA_TUKANG" as const, phone: "081234567752", ktpNumber: "3201234567890052", grade: "A" as const, skills: ["carpentry", "leadership", "formwork"], experienceYears: 11, status: "ACTIVE" as const, joinDate: new Date("2017-02-15") },
    { workerCode: "KT-0003", name: "Jajang Cengkar", role: "KEPALA_TUKANG" as const, phone: "081234567753", ktpNumber: "3201234567890053", grade: "A" as const, skills: ["steel", "leadership", "welding"], experienceYears: 10, status: "ACTIVE" as const, joinDate: new Date("2018-04-10") },
    { workerCode: "KT-0004", name: "Entis Sutisna", role: "KEPALA_TUKANG" as const, phone: "081234567754", ktpNumber: "3201234567890054", grade: "B" as const, skills: ["general", "leadership"], experienceYears: 7, status: "ACTIVE" as const, joinDate: new Date("2021-06-01") },

    // ===== TUKANG BATU (10 workers) =====
    { workerCode: "T-0001", name: "Udin Hasan", role: "TUKANG_BATU" as const, phone: "081234567811", ktpNumber: "3201234567890011", grade: "A" as const, skills: ["masonry", "plaster", "tiles"], experienceYears: 8, status: "ACTIVE" as const, joinDate: new Date("2020-02-01") },
    { workerCode: "T-0002", name: "Cecep Supriatna", role: "TUKANG_BATU" as const, phone: "081234567812", ktpNumber: "3201234567890012", grade: "A" as const, skills: ["masonry", "plaster"], experienceYears: 7, status: "ACTIVE" as const, joinDate: new Date("2021-04-15") },
    { workerCode: "T-0003", name: "Dedi Rohendi", role: "TUKANG_BATU" as const, phone: "081234567813", ktpNumber: "3201234567890013", grade: "B" as const, skills: ["masonry", "tiles"], experienceYears: 5, status: "ACTIVE" as const, joinDate: new Date("2022-07-20") },
    { workerCode: "T-0004", name: "Tono Wartono", role: "TUKANG_BATU" as const, phone: "081234567814", ktpNumber: "3201234567890014", grade: "B" as const, skills: ["masonry", "plaster"], experienceYears: 4, status: "ACTIVE" as const, joinDate: new Date("2023-01-10") },
    { workerCode: "T-0005", name: "Juju Jumadi", role: "TUKANG_BATU" as const, phone: "081234567815", ktpNumber: "3201234567890015", grade: "C" as const, skills: ["masonry"], experienceYears: 2, status: "ACTIVE" as const, joinDate: new Date("2024-03-01") },
    { workerCode: "T-0006", name: "Asep Dudung", role: "TUKANG_BATU" as const, phone: "081234567816", ktpNumber: "3201234567890016", grade: "B" as const, skills: ["masonry", "plaster"], experienceYears: 6, status: "ACTIVE" as const, joinDate: new Date("2022-05-15") },
    { workerCode: "T-0007", name: "Nana Nurjaman", role: "TUKANG_BATU" as const, phone: "081234567817", ktpNumber: "3201234567890017", grade: "C" as const, skills: ["masonry"], experienceYears: 1, status: "ACTIVE" as const, joinDate: new Date("2025-02-01") },
    { workerCode: "T-0008", name: "Ujang Komaruddin", role: "TUKANG_BATU" as const, phone: "081234567818", ktpNumber: "3201234567890018", grade: "B" as const, skills: ["masonry", "tiles"], experienceYears: 4, status: "ACTIVE" as const, joinDate: new Date("2023-08-20") },
    { workerCode: "T-0009", name: "Ahmad Sopian", role: "TUKANG_BATU" as const, phone: "081234567819", ktpNumber: "3201234567890019", grade: "C" as const, skills: ["masonry"], experienceYears: 2, status: "ACTIVE" as const, joinDate: new Date("2024-06-01") },
    { workerCode: "T-0010", name: "Rudi Hermawan", role: "TUKANG_BATU" as const, phone: "081234567820", ktpNumber: "3201234567890020", grade: "B" as const, skills: ["masonry", "plaster"], experienceYears: 3, status: "ACTIVE" as const, joinDate: new Date("2024-01-15") },

    // ===== TUKANG KAYU (6 workers) =====
    { workerCode: "K-0001", name: "Iman Sutarman", role: "TUKANG_KAYU" as const, phone: "081234567821", ktpNumber: "3201234567890021", grade: "A" as const, skills: ["carpentry", "formwork", "finishing"], experienceYears: 10, status: "ACTIVE" as const, joinDate: new Date("2018-05-01") },
    { workerCode: "K-0002", name: "Enjang Kusnadi", role: "TUKANG_KAYU" as const, phone: "081234567822", ktpNumber: "3201234567890022", grade: "B" as const, skills: ["carpentry", "formwork"], experienceYears: 6, status: "ACTIVE" as const, joinDate: new Date("2021-08-15") },
    { workerCode: "K-0003", name: "Otoy Oom", role: "TUKANG_KAYU" as const, phone: "081234567823", ktpNumber: "3201234567890023", grade: "B" as const, skills: ["carpentry", "finishing"], experienceYears: 4, status: "ACTIVE" as const, joinDate: new Date("2023-02-01") },
    { workerCode: "K-0004", name: "Dadang Supriatna", role: "TUKANG_KAYU" as const, phone: "081234567824", ktpNumber: "3201234567890024", grade: "B" as const, skills: ["carpentry", "formwork"], experienceYears: 5, status: "ACTIVE" as const, joinDate: new Date("2022-03-10") },
    { workerCode: "K-0005", name: "Taryo Sumantri", role: "TUKANG_KAYU" as const, phone: "081234567825", ktpNumber: "3201234567890025", grade: "C" as const, skills: ["carpentry"], experienceYears: 2, status: "ACTIVE" as const, joinDate: new Date("2024-04-01") },
    { workerCode: "K-0006", name: "Arip Saefuloh", role: "TUKANG_KAYU" as const, phone: "081234567826", ktpNumber: "3201234567890026", grade: "C" as const, skills: ["carpentry"], experienceYears: 1, status: "ACTIVE" as const, joinDate: new Date("2025-01-15") },

    // ===== TUKANG BESI (5 workers) =====
    { workerCode: "B-0001", name: "Hasan Basri", role: "TUKANG_BESI" as const, phone: "081234567831", ktpNumber: "3201234567890031", grade: "A" as const, skills: ["steel", "welding", "fabrication"], experienceYears: 9, status: "ACTIVE" as const, joinDate: new Date("2019-07-01") },
    { workerCode: "B-0002", name: "Jujun Junaedi", role: "TUKANG_BESI" as const, phone: "081234567832", ktpNumber: "3201234567890032", grade: "B" as const, skills: ["steel", "welding"], experienceYears: 5, status: "ACTIVE" as const, joinDate: new Date("2022-04-10") },
    { workerCode: "B-0003", name: "Wawan Setiawan", role: "TUKANG_BESI" as const, phone: "081234567833", ktpNumber: "3201234567890033", grade: "B" as const, skills: ["steel", "fabrication"], experienceYears: 4, status: "ACTIVE" as const, joinDate: new Date("2023-05-20") },
    { workerCode: "B-0004", name: "Deden Mahpudin", role: "TUKANG_BESI" as const, phone: "081234567834", ktpNumber: "3201234567890034", grade: "C" as const, skills: ["steel"], experienceYears: 2, status: "ACTIVE" as const, joinDate: new Date("2024-07-01") },
    { workerCode: "B-0005", name: "Iif Solihin", role: "TUKANG_BESI" as const, phone: "081234567835", ktpNumber: "3201234567890035", grade: "C" as const, skills: ["steel", "welding"], experienceYears: 3, status: "ACTIVE" as const, joinDate: new Date("2023-11-15") },

    // ===== OPERATOR (4 workers) =====
    { workerCode: "O-0001", name: "Aceng Cucu", role: "OPERATOR" as const, phone: "081234567841", ktpNumber: "3201234567890041", grade: "A" as const, skills: ["excavator", "loader", "dump_truck"], experienceYears: 8, status: "ACTIVE" as const, joinDate: new Date("2020-01-15") },
    { workerCode: "O-0002", name: "Arip Aripin", role: "OPERATOR" as const, phone: "081234567842", ktpNumber: "3201234567890042", grade: "B" as const, skills: ["concrete_mixer", "vibrator"], experienceYears: 4, status: "ACTIVE" as const, joinDate: new Date("2023-06-01") },
    { workerCode: "O-0003", name: "Cepi Supriatna", role: "OPERATOR" as const, phone: "081234567843", ktpNumber: "3201234567890043", grade: "B" as const, skills: ["excavator", "crane"], experienceYears: 6, status: "ACTIVE" as const, joinDate: new Date("2022-02-10") },
    { workerCode: "O-0004", name: "Dadang Rustandi", role: "OPERATOR" as const, phone: "081234567844", ktpNumber: "3201234567890044", grade: "C" as const, skills: ["concrete_mixer", "vibrator"], experienceYears: 2, status: "ACTIVE" as const, joinDate: new Date("2024-08-01") },

    // ===== PEKERJA (18 workers) =====
    { workerCode: "P-0001", name: "Sugeng Rahayu", role: "PEKERJA" as const, phone: "081234567851", ktpNumber: "3201234567890061", grade: "B" as const, skills: ["general"], experienceYears: 3, status: "ACTIVE" as const, joinDate: new Date("2023-03-01") },
    { workerCode: "P-0002", name: "Rahmat Hidayat", role: "PEKERJA" as const, phone: "081234567852", ktpNumber: "3201234567890062", grade: "C" as const, skills: ["general"], experienceYears: 1, status: "ACTIVE" as const, joinDate: new Date("2025-01-15") },
    { workerCode: "P-0003", name: "Iwan Setiawan", role: "PEKERJA" as const, phone: "081234567853", ktpNumber: "3201234567890063", grade: "C" as const, skills: ["general"], experienceYears: 1, status: "ACTIVE" as const, joinDate: new Date("2025-06-01") },
    { workerCode: "P-0004", name: "Asep Jatnika", role: "PEKERJA" as const, phone: "081234567854", ktpNumber: "3201234567890064", grade: "C" as const, skills: ["general"], experienceYears: 1, status: "ACTIVE" as const, joinDate: new Date("2025-03-01") },
    { workerCode: "P-0005", name: "Dedi Hermawan", role: "PEKERJA" as const, phone: "081234567855", ktpNumber: "3201234567890065", grade: "C" as const, skills: ["general"], experienceYears: 2, status: "ACTIVE" as const, joinDate: new Date("2024-05-01") },
    { workerCode: "P-0006", name: "Ahmad Fadillah", role: "PEKERJA" as const, phone: "081234567856", ktpNumber: "3201234567890066", grade: "C" as const, skills: ["general"], experienceYears: 1, status: "ACTIVE" as const, joinDate: new Date("2025-04-15") },
    { workerCode: "P-0007", name: "Sopian Saprudin", role: "PEKERJA" as const, phone: "081234567857", ktpNumber: "3201234567890067", grade: "C" as const, skills: ["general"], experienceYears: 2, status: "ACTIVE" as const, joinDate: new Date("2024-02-01") },
    { workerCode: "P-0008", name: "Tarno Slamet", role: "PEKERJA" as const, phone: "081234567858", ktpNumber: "3201234567890068", grade: "C" as const, skills: ["general"], experienceYears: 1, status: "ACTIVE" as const, joinDate: new Date("2025-05-01") },
    { workerCode: "P-0009", name: "Sandi Nugraha", role: "PEKERJA" as const, phone: "081234567859", ktpNumber: "3201234567890069", grade: "C" as const, skills: ["general"], experienceYears: 1, status: "ACTIVE" as const, joinDate: new Date("2025-07-01") },
    { workerCode: "P-0010", name: "Galih Pratama", role: "PEKERJA" as const, phone: "081234567860", ktpNumber: "3201234567890070", grade: "C" as const, skills: ["general"], experienceYears: 2, status: "ACTIVE" as const, joinDate: new Date("2024-09-01") },
    { workerCode: "P-0011", name: "Rizki Ramadhan", role: "PEKERJA" as const, phone: "081234567861", ktpNumber: "3201234567890071", grade: "C" as const, skills: ["general"], experienceYears: 1, status: "ACTIVE" as const, joinDate: new Date("2025-02-15") },
    { workerCode: "P-0012", name: "Fajar Nugroho", role: "PEKERJA" as const, phone: "081234567862", ktpNumber: "3201234567890072", grade: "C" as const, skills: ["general"], experienceYears: 1, status: "ACTIVE" as const, joinDate: new Date("2025-06-15") },
    { workerCode: "P-0013", name: "Bayu Firmansyah", role: "PEKERJA" as const, phone: "081234567863", ktpNumber: "3201234567890073", grade: "C" as const, skills: ["general"], experienceYears: 2, status: "ACTIVE" as const, joinDate: new Date("2024-04-01") },
    { workerCode: "P-0014", name: "Gilang Permana", role: "PEKERJA" as const, phone: "081234567864", ktpNumber: "3201234567890074", grade: "C" as const, skills: ["general"], experienceYears: 1, status: "ACTIVE" as const, joinDate: new Date("2025-03-15") },
    { workerCode: "P-0015", name: "Deni Saputra", role: "PEKERJA" as const, phone: "081234567865", ktpNumber: "3201234567890075", grade: "C" as const, skills: ["general"], experienceYears: 1, status: "ACTIVE" as const, joinDate: new Date("2025-07-15") },
    { workerCode: "P-0016", name: "Feri Ferdiansyah", role: "PEKERJA" as const, phone: "081234567866", ktpNumber: "3201234567890076", grade: "C" as const, skills: ["general"], experienceYears: 1, status: "ACTIVE" as const, joinDate: new Date("2025-08-01") },
    { workerCode: "P-0017", name: "Ari Suhendar", role: "PEKERJA" as const, phone: "081234567867", ktpNumber: "3201234567890077", grade: "C" as const, skills: ["general"], experienceYears: 1, status: "ACTIVE" as const, joinDate: new Date("2025-04-01") },
    { workerCode: "P-0018", name: "Hendro Prasetyo", role: "PEKERJA" as const, phone: "081234567868", ktpNumber: "3201234567890078", grade: "C" as const, skills: ["general"], experienceYears: 2, status: "ACTIVE" as const, joinDate: new Date("2024-06-15") },
  ];

  const workers = [];
  for (const w of workersData) {
    // Use upsert to make seeding idempotent (safe to run multiple times)
    const existing = await prisma.worker.findUnique({ where: { workerCode: w.workerCode } });
    if (existing) {
      workers.push(existing);
    } else {
      const worker = await prisma.worker.create({
        data: {
          workerCode: w.workerCode,
          name: w.name,
          role: w.role,
          phone: w.phone,
          ktpNumber: w.ktpNumber,
          grade: w.grade,
          skills: w.skills,
          experienceYears: w.experienceYears,
          status: w.status,
          joinDate: w.joinDate,
          ktpVerified: true,
          profileComplete: true,
        },
      });
      workers.push(worker);
    }
  }

  // Index workers by role
  const mandors = workers.filter(w => w.role === "MANDOR");
  const kepalaTukangs = workers.filter(w => w.role === "KEPALA_TUKANG");
  const tukangBatues = workers.filter(w => w.role === "TUKANG_BATU");
  const tukangKayus = workers.filter(w => w.role === "TUKANG_KAYU");
  const tukangBesis = workers.filter(w => w.role === "TUKANG_BESI");
  const operators = workers.filter(w => w.role === "OPERATOR");
  const pekerjas = workers.filter(w => w.role === "PEKERJA");

  // Get RABs for assignments
  const rab1 = await prisma.rab.findFirst({ where: { number: "RAB-2026-001" } });
  const rab2 = await prisma.rab.findFirst({ where: { number: "RAB-2026-002" } });

  // ============================================
  // JOB ASSIGNMENTS - Full project assignments
  // ============================================
  if (rab1) {
    const assignments1 = [
      // Struktur
      { assignmentCode: "JOB-001", rabId: rab1.id, wbsCode: "WBS-01.01", workItem: "Pekerjaan pondasi Strauss pile D300", status: "COMPLETED" as const, priority: 1, responsiblePersonId: tukangBatues[0]?.id, responsibleMandorId: mandors[0]?.id, plannedStart: new Date("2026-02-01"), plannedEnd: new Date("2026-03-15"), actualStart: new Date("2026-02-01"), actualEnd: new Date("2026-03-10"), progressPct: 100 },
      { assignmentCode: "JOB-002", rabId: rab1.id, wbsCode: "WBS-01.02", workItem: "Pekerjaan sloof 30x50 cm", status: "COMPLETED" as const, priority: 1, responsiblePersonId: tukangBatues[1]?.id, responsibleMandorId: mandors[0]?.id, plannedStart: new Date("2026-03-11"), plannedEnd: new Date("2026-04-01"), actualStart: new Date("2026-03-11"), actualEnd: new Date("2026-03-28"), progressPct: 100 },
      { assignmentCode: "JOB-003", rabId: rab1.id, wbsCode: "WBS-01.03", workItem: "Pekerjaan kolom utama 40x40 cm", status: "COMPLETED" as const, priority: 1, responsiblePersonId: tukangBatues[2]?.id, responsibleMandorId: mandors[0]?.id, plannedStart: new Date("2026-04-01"), plannedEnd: new Date("2026-05-15"), actualStart: new Date("2026-04-01"), actualEnd: new Date("2026-05-10"), progressPct: 100 },
      { assignmentCode: "JOB-004", rabId: rab1.id, wbsCode: "WBS-01.04", workItem: "Pekerjaan balok 30x50 cm", status: "COMPLETED" as const, priority: 1, responsiblePersonId: tukangBatues[3]?.id, responsibleMandorId: mandors[0]?.id, plannedStart: new Date("2026-05-11"), plannedEnd: new Date("2026-06-15"), actualStart: new Date("2026-05-11"), actualEnd: new Date("2026-06-12"), progressPct: 100 },
      { assignmentCode: "JOB-005", rabId: rab1.id, wbsCode: "WBS-01.05", workItem: "Pekerjaan plat lantai tebal 12 cm", status: "IN_PROGRESS" as const, priority: 1, responsiblePersonId: tukangBatues[4]?.id, responsibleMandorId: mandors[1]?.id, plannedStart: new Date("2026-06-16"), plannedEnd: new Date("2026-08-15"), actualStart: new Date("2026-06-16"), progressPct: 85 },
      // Arsitektur
      { assignmentCode: "JOB-006", rabId: rab1.id, wbsCode: "WBS-02.01", workItem: "Pasangan dinding bata merah 1PC:5PP", status: "IN_PROGRESS" as const, priority: 2, responsiblePersonId: tukangBatues[5]?.id, responsibleMandorId: mandors[1]?.id, plannedStart: new Date("2026-07-01"), plannedEnd: new Date("2026-08-30"), actualStart: new Date("2026-07-01"), progressPct: 60 },
      { assignmentCode: "JOB-007", rabId: rab1.id, wbsCode: "WBS-02.02", workItem: "Plesteran dinding dalam", status: "PENDING" as const, priority: 2, responsiblePersonId: tukangBatues[6]?.id, responsibleMandorId: mandors[1]?.id, plannedStart: new Date("2026-08-01"), plannedEnd: new Date("2026-09-15"), progressPct: 0 },
      { assignmentCode: "JOB-008", rabId: rab1.id, wbsCode: "WBS-02.03", workItem: "Pengecatan dinding dalam", status: "PENDING" as const, priority: 3, responsiblePersonId: tukangBatues[7]?.id, responsibleMandorId: mandors[1]?.id, plannedStart: new Date("2026-09-01"), plannedEnd: new Date("2026-10-15"), progressPct: 0 },
      { assignmentCode: "JOB-009", rabId: rab1.id, wbsCode: "WBS-02.04", workItem: "Pemasangan kusen aluminium", status: "PENDING" as const, priority: 3, responsiblePersonId: tukangBatues[8]?.id, responsibleMandorId: mandors[1]?.id, plannedStart: new Date("2026-09-15"), plannedEnd: new Date("2026-10-30"), progressPct: 0 },
      // MEP
      { assignmentCode: "JOB-010", rabId: rab1.id, wbsCode: "WBS-03.01", workItem: "Instalasi listrik lengkap", status: "IN_PROGRESS" as const, priority: 2, responsiblePersonId: pekerjas[0]?.id, responsibleMandorId: mandors[2]?.id, plannedStart: new Date("2026-08-01"), plannedEnd: new Date("2026-10-30"), progressPct: 40 },
      { assignmentCode: "JOB-011", rabId: rab1.id, wbsCode: "WBS-03.02", workItem: "Sistem plumbing & drainase", status: "PENDING" as const, priority: 2, responsiblePersonId: pekerjas[1]?.id, responsibleMandorId: mandors[2]?.id, plannedStart: new Date("2026-08-15"), plannedEnd: new Date("2026-10-15"), progressPct: 0 },
      { assignmentCode: "JOB-012", rabId: rab1.id, wbsCode: "WBS-03.03", workItem: "AC split 1 PK", status: "IN_PROGRESS" as const, priority: 3, responsiblePersonId: pekerjas[2]?.id, responsibleMandorId: mandors[1]?.id, plannedStart: new Date("2026-08-05"), plannedEnd: new Date("2026-10-15"), actualStart: new Date("2026-08-05"), progressPct: 15 },
    ];
    for (const a of assignments1) { await prisma.jobAssignment.create({ data: a }); }
    console.log(`Seeded ${assignments1.length} job assignments for RAB-2026-001.`);
  }

  if (rab2) {
    const assignments2 = [
      { assignmentCode: "JOB-101", rabId: rab2.id, wbsCode: "WBS-01.01", workItem: "Pekerjaan pembongkaran dinding lama", status: "COMPLETED" as const, priority: 1, responsiblePersonId: tukangBatues[0]?.id, responsibleMandorId: mandors[3]?.id, plannedStart: new Date("2026-06-15"), plannedEnd: new Date("2026-06-30"), actualStart: new Date("2026-06-15"), actualEnd: new Date("2026-06-28"), progressPct: 100 },
      { assignmentCode: "JOB-102", rabId: rab2.id, wbsCode: "WBS-01.02", workItem: "Pondasi footplat 60x60 cm", status: "COMPLETED" as const, priority: 1, responsiblePersonId: tukangBatues[1]?.id, responsibleMandorId: mandors[3]?.id, plannedStart: new Date("2026-06-29"), plannedEnd: new Date("2026-07-10"), actualStart: new Date("2026-06-29"), actualEnd: new Date("2026-07-08"), progressPct: 100 },
      { assignmentCode: "JOB-103", rabId: rab2.id, wbsCode: "WBS-01.03", workItem: "Kolom praktis 15x15 cm", status: "COMPLETED" as const, priority: 1, responsiblePersonId: tukangBatues[2]?.id, responsibleMandorId: mandors[3]?.id, plannedStart: new Date("2026-07-11"), plannedEnd: new Date("2026-07-25"), actualStart: new Date("2026-07-11"), actualEnd: new Date("2026-07-22"), progressPct: 100 },
      { assignmentCode: "JOB-104", rabId: rab2.id, wbsCode: "WBS-01.04", workItem: "Sloof 20x30 cm", status: "COMPLETED" as const, priority: 1, responsiblePersonId: tukangBatues[3]?.id, responsibleMandorId: mandors[3]?.id, plannedStart: new Date("2026-07-26"), plannedEnd: new Date("2026-08-10"), actualStart: new Date("2026-07-26"), actualEnd: new Date("2026-08-08"), progressPct: 100 },
      { assignmentCode: "JOB-105", rabId: rab2.id, wbsCode: "WBS-01.05", workItem: "Dinding batako 10x20x40 cm", status: "IN_PROGRESS" as const, priority: 2, responsiblePersonId: tukangBatues[4]?.id, responsibleMandorId: mandors[3]?.id, plannedStart: new Date("2026-08-11"), plannedEnd: new Date("2026-08-31"), actualStart: new Date("2026-08-11"), progressPct: 55 },
      { assignmentCode: "JOB-106", rabId: rab2.id, wbsCode: "WBS-02.01", workItem: "Plesteran dinding baru", status: "PENDING" as const, priority: 2, responsiblePersonId: tukangBatues[5]?.id, responsibleMandorId: mandors[3]?.id, plannedStart: new Date("2026-09-01"), plannedEnd: new Date("2026-09-20"), progressPct: 0 },
      { assignmentCode: "JOB-107", rabId: rab2.id, wbsCode: "WBS-02.02", workItem: "Pengecatan dinding interior", status: "PENDING" as const, priority: 3, responsiblePersonId: tukangBatues[6]?.id, responsibleMandorId: mandors[3]?.id, plannedStart: new Date("2026-09-21"), plannedEnd: new Date("2026-10-10"), progressPct: 0 },
      { assignmentCode: "JOB-108", rabId: rab2.id, wbsCode: "WBS-02.03", workItem: "Pemasangan lantai keramik 60x60 cm", status: "PENDING" as const, priority: 2, responsiblePersonId: tukangBatues[7]?.id, responsibleMandorId: mandors[3]?.id, plannedStart: new Date("2026-09-25"), plannedEnd: new Date("2026-10-15"), progressPct: 0 },
    ];
    for (const a of assignments2) { await prisma.jobAssignment.create({ data: a }); }
    console.log(`Seeded ${assignments2.length} job assignments for RAB-2026-002.`);
  }

  // Get all assignments for execution logs
  const assignments = await prisma.jobAssignment.findMany();

  // ============================================
  // EXECUTION LOGS - Daily work documentation
  // ============================================
  const year = 2026;
  let execCount = 0;
  for (const assignment of assignments) {
    const startDate = new Date(assignment.actualStart || assignment.plannedStart);
    const endDate = assignment.actualEnd || new Date(assignment.plannedEnd || Date.now());
    const days = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
    const execDays = Math.min(days, 14); // Max 14 days per assignment
    for (let i = 0; i < execDays; i++) {
      const execDate = new Date(startDate);
      execDate.setDate(execDate.getDate() + i);
      if (execDate > new Date()) continue;
      const counter = await prisma.santraCounter.upsert({
        where: { prefix: "LOG" },
        create: { prefix: "LOG", lastSeq: 0 },
        update: { lastSeq: { increment: 1 } },
        select: { lastSeq: true },
      });
      const workerId = assignment.responsiblePersonId || pekerjas[0]?.id;
      if (!workerId) continue;
      const progressStep = 100 / execDays;
      const currentProgress = Math.min(Math.round(progressStep * (i + 1)), 100);
      await prisma.executionLog.create({
        data: {
          logCode: `LOG-${year}-${String(counter.lastSeq).padStart(4, "0")}`,
          assignmentId: assignment.id,
          workerId,
          logDate: execDate,
          description: `Pekerjaan ${assignment.workItem} - hari ke-${i + 1}`,
          progressPct: currentProgress,
          locationName: `Lokasi Proyek ${assignment.rabId === rab1?.id ? "Gedung Perkantoran" : "Renovasi Rumah"}`,
        },
      });
      execCount++;
    }
  }
  console.log(`Seeded ${execCount} execution logs.`);

  // ============================================
  // QC RECORDS - Quality control documentation
  // ============================================
  const qcTemplates = [
    { itemDesc: "Pondasi Strauss pile D300", criteria: "Ukuran sesuai spec, kedalaman 12m", measurement: "12.05m", result: "PASS" as const },
    { itemDesc: "Sloof 30x50 cm", criteria: "Ukuran sesuai gambar, tulangan lengkap", measurement: "30x50 cm OK", result: "PASS" as const },
    { itemDesc: "Kolom 40x40 cm", criteria: "Tegak, tulangan sesuai", measurement: "Tegak 90°", result: "PASS" as const },
    { itemDesc: "Pembesian balok", criteria: "Diameter & jarak sesuai spec", measurement: "D13@150mm OK", result: "PASS" as const },
    { itemDesc: "Plat lantai 12cm", criteria: "Tebal sesuai spec", measurement: "12.2cm", result: "PASS" as const },
    { itemDesc: "Pasangan bata", criteria: "Rata, vertikal", measurement: "Rata, oprit 2mm", result: "PASS" as const },
    { itemDesc: "Plesteran", criteria: "Rata, tidak retak", measurement: "Rata, thickness 15mm", result: "PASS" as const },
    { itemDesc: "Kusen aluminium", criteria: "Rata, kusen sesuai spec", measurement: "Sesuai order", result: "PASS" as const },
    { itemDesc: "Footplat 60x60", criteria: "Ukuran sesuai spec", measurement: "60x60x40cm OK", result: "PASS" as const },
    { itemDesc: "Kolom praktis 15x15", criteria: "Tegak, segitiga benar", measurement: "Tegak 90°", result: "PASS" as const },
  ];
  let qcCount = 0;
  for (let i = 0; i < 30; i++) {
    const template = qcTemplates[i % qcTemplates.length];
    const workerIdx = i % workers.length;
    const assignmentIdx = i % assignments.length;
    const qcCounter = await prisma.santraCounter.upsert({
      where: { prefix: "QC" },
      create: { prefix: "QC", lastSeq: 0 },
      update: { lastSeq: { increment: 1 } },
      select: { lastSeq: true },
    });
    const result = i < 25 ? "PASS" : (i < 28 ? "REWORK" : "FAIL");
    await prisma.qcRecord.create({
      data: {
        qcCode: `QC-${year}-${String(qcCounter.lastSeq).padStart(4, "0")}`,
        assignmentId: assignments[assignmentIdx]?.id,
        workerId: workers[workerIdx]?.id,
        checkDate: new Date(2026, 6, 1 + (i * 2)),
        itemDesc: template.itemDesc,
        criteria: template.criteria,
        measurement: template.measurement,
        result,
        defectDesc: result !== "PASS" ? "Perlu perbaikan sesuai instruksi" : null,
        isRework: result === "REWORK",
      },
    });
    qcCount++;
  }
  console.log(`Seeded ${qcCount} QC records.`);

  // ============================================
  // DAILY REPORTS - Complete with workforce
  // ============================================
  const dailyReportsData = [];
  const weatherOptions = ["CERAH", "BERAWAN", "GERIMIS", "HUJAN"] as const;

  // Generate daily reports for last 30 days for each project
  for (let day = 30; day >= 1; day--) {
    const date = new Date(2026, 7, day); // August 2026
    if (rab1) {
      const workforce1 = {
        pekerja: 10 + Math.floor(Math.random() * 8),
        tukangBatu: 4 + Math.floor(Math.random() * 3),
        tukangKayu: 2 + Math.floor(Math.random() * 2),
        tukangBesi: 2 + Math.floor(Math.random() * 2),
        operator: 2,
        kepalaTukang: 2,
        mandor: 2,
      };
      const existingReport = await prisma.dailyReport.findFirst({
        where: { rabId: rab1.id, date: { gte: new Date(date.setHours(0,0,0,0)), lte: new Date(date.setHours(23,59,59,999)) } }
      });
      if (!existingReport) {
        await prisma.dailyReport.create({
          data: {
            rabId: rab1.id,
            date: new Date(date),
            weatherAfternoon: weatherOptions[Math.floor(Math.random() * weatherOptions.length)],
            workforce: workforce1,
            activities: getActivityDescription(day),
            notes: day % 5 === 0 ? "Koordinasi dengan konsultan pengawas" : null,
            createdById: adminId,
          },
        });
        dailyReportsData.push({ rab: rab1.id, date });
      }
    }
    if (rab2) {
      const workforce2 = {
        pekerja: 4 + Math.floor(Math.random() * 4),
        tukangBatu: 2 + Math.floor(Math.random() * 2),
        tukangKayu: 1,
        kepalaTukang: 1,
        mandor: 1,
      };
      const existingReport2 = await prisma.dailyReport.findFirst({
        where: { rabId: rab2.id, date: { gte: new Date(date.setHours(0,0,0,0)), lte: new Date(date.setHours(23,59,59,999)) } }
      });
      if (!existingReport2) {
        await prisma.dailyReport.create({
          data: {
            rabId: rab2.id,
            date: new Date(date),
            weatherAfternoon: weatherOptions[Math.floor(Math.random() * weatherOptions.length)],
            workforce: workforce2,
            activities: getActivityDescriptionRumah(day),
            notes: null,
            createdById: adminId,
          },
        });
        dailyReportsData.push({ rab: rab2.id, date });
      }
    }
  }
  console.log(`Seeded ${dailyReportsData.length} daily reports.`);

  // ============================================
  // WORKER ASSESSMENTS - Semua worker punya minimal 1 assessment
  // ============================================
  const assessmentsData = [
    // Mandors
    { assessmentCode: "ASS-M0001-2026-0001", workerId: mandors[0]?.id, assessmentDate: new Date("2026-01-15"), interviewer: "Dr. Rina Hartati", technicalScore: 88, interviewScore: 85, teamworkScore: 90, safetyScore: 92, overallScore: 89, grade: "A" as const, recommendation: "Sangat direkomendasikan" },
    { assessmentCode: "ASS-M0002-2026-0001", workerId: mandors[1]?.id, assessmentDate: new Date("2026-01-20"), interviewer: "Dr. Rina Hartati", technicalScore: 85, interviewScore: 82, teamworkScore: 88, safetyScore: 90, overallScore: 86, grade: "A" as const, recommendation: "Baik untuk supervise" },
    { assessmentCode: "ASS-M0003-2026-0001", workerId: mandors[2]?.id, assessmentDate: new Date("2026-01-25"), interviewer: "Dr. Rina Hartati", technicalScore: 83, interviewScore: 80, teamworkScore: 86, safetyScore: 88, overallScore: 84, grade: "A" as const, recommendation: "Baik" },
    { assessmentCode: "ASS-M0004-2026-0001", workerId: mandors[3]?.id, assessmentDate: new Date("2026-02-01"), interviewer: "Agus Prasetyo", technicalScore: 80, interviewScore: 78, teamworkScore: 82, safetyScore: 85, overallScore: 81, grade: "B" as const, recommendation: "Cukup baik" },
    // Kepala Tukangs
    { assessmentCode: "ASS-KT001-2026-0001", workerId: kepalaTukangs[0]?.id, assessmentDate: new Date("2026-02-05"), interviewer: "Agus Prasetyo", technicalScore: 86, interviewScore: 82, teamworkScore: 88, safetyScore: 90, overallScore: 86, grade: "A" as const, recommendation: "Sangat baik" },
    { assessmentCode: "ASS-KT002-2026-0001", workerId: kepalaTukangs[1]?.id, assessmentDate: new Date("2026-02-10"), interviewer: "Agus Prasetyo", technicalScore: 84, interviewScore: 80, teamworkScore: 86, safetyScore: 88, overallScore: 84, grade: "A" as const, recommendation: "Baik" },
    // Tukang Batues
    { assessmentCode: "ASS-T0001-2026-0001", workerId: tukangBatues[0]?.id, assessmentDate: new Date("2026-02-20"), interviewer: "Agus Prasetyo", technicalScore: 82, interviewScore: 78, teamworkScore: 85, safetyScore: 88, overallScore: 83, grade: "A" as const, recommendation: "Baik untuk bata" },
    { assessmentCode: "ASS-T0002-2026-0001", workerId: tukangBatues[1]?.id, assessmentDate: new Date("2026-02-25"), interviewer: "Agus Prasetyo", technicalScore: 80, interviewScore: 76, teamworkScore: 82, safetyScore: 86, overallScore: 81, grade: "A" as const, recommendation: "Baik" },
    { assessmentCode: "ASS-T0003-2026-0001", workerId: tukangBatues[2]?.id, assessmentDate: new Date("2026-03-01"), interviewer: "Pak Harsono", technicalScore: 78, interviewScore: 75, teamworkScore: 80, safetyScore: 82, overallScore: 79, grade: "B" as const, recommendation: "Cukup baik" },
    // PEKERJAS - Semua pekerja punya assessment
    { assessmentCode: "ASS-P0001-2026-0001", workerId: pekerjas[0]?.id, assessmentDate: new Date("2026-03-05"), interviewer: "Pak Harsono", technicalScore: 75, interviewScore: 72, teamworkScore: 78, safetyScore: 80, overallScore: 76, grade: "B" as const, recommendation: "Baik" },
    { assessmentCode: "ASS-P0002-2026-0001", workerId: pekerjas[1]?.id, assessmentDate: new Date("2026-03-10"), interviewer: "Pak Harsono", technicalScore: 73, interviewScore: 70, teamworkScore: 76, safetyScore: 78, overallScore: 74, grade: "B" as const, recommendation: "Cukup baik" },
    { assessmentCode: "ASS-P0003-2026-0001", workerId: pekerjas[2]?.id, assessmentDate: new Date("2026-03-15"), interviewer: "Pak Harsono", technicalScore: 70, interviewScore: 68, teamworkScore: 75, safetyScore: 77, overallScore: 72, grade: "B" as const, recommendation: "Perlu bimbingan" },
    { assessmentCode: "ASS-P0004-2026-0001", workerId: pekerjas[3]?.id, assessmentDate: new Date("2026-03-20"), interviewer: "Pak Harsono", technicalScore: 72, interviewScore: 70, teamworkScore: 74, safetyScore: 76, overallScore: 73, grade: "B" as const, recommendation: "Cukup baik" },
    { assessmentCode: "ASS-P0005-2026-0001", workerId: pekerjas[4]?.id, assessmentDate: new Date("2026-03-25"), interviewer: "Pak Harsono", technicalScore: 71, interviewScore: 68, teamworkScore: 73, safetyScore: 75, overallScore: 72, grade: "B" as const, recommendation: "Perlu bimbingan" },
  ];
  for (const a of assessmentsData) {
    if (a.workerId) {
      await prisma.workerAssessment.create({ data: a });
    }
  }
  console.log(`Seeded ${assessmentsData.length} assessments.`);
  } // End of if (existingWorkers === 0)

  // ============================================
  // MASTER TOOLS - Always seed tools (outside workers check)
  // ============================================
  const toolsData = [
    { toolCode: "TL-2026-0001", name: "Theodolit", category: "measurement", trade: "survey", currentCondition: "GOOD" as const, owner: "COMPANY" as const },
    { toolCode: "TL-2026-0002", name: "Waterpass", category: "measurement", trade: "survey", currentCondition: "GOOD" as const, owner: "COMPANY" as const },
    { toolCode: "TL-2026-0003", name: "Meteran 50m", category: "measurement", trade: "general", currentCondition: "FAIR" as const, owner: "COMPANY" as const },
    { toolCode: "TL-2026-0004", name: "Gerinda Potong", category: "power_tool", trade: "steel", currentCondition: "GOOD" as const, owner: "COMPANY" as const },
    { toolCode: "TL-2026-0005", name: "Mesin Las Listrik", category: "power_tool", trade: "steel", currentCondition: "GOOD" as const, owner: "COMPANY" as const },
    { toolCode: "TL-2026-0006", name: "Boru Las", category: "consumable", trade: "steel", currentCondition: "GOOD" as const, owner: "COMPANY" as const },
    { toolCode: "TL-2026-0007", name: "Palu Konde", category: "hand_tool", trade: "masonry", currentCondition: "GOOD" as const, owner: "COMPANY" as const },
    { toolCode: "TL-2026-0008", name: "Gergaji Kayu", category: "hand_tool", trade: "carpentry", currentCondition: "FAIR" as const, owner: "COMPANY" as const },
    { toolCode: "TL-2026-0009", name: "Sekop", category: "hand_tool", trade: "general", currentCondition: "GOOD" as const, owner: "COMPANY" as const },
    { toolCode: "TL-2026-0010", name: "Gerobak Sorong", category: "equipment", trade: "general", currentCondition: "FAIR" as const, owner: "COMPANY" as const },
    { toolCode: "TL-2026-0011", name: "Concreter Vibrator", category: "equipment", trade: "concrete", currentCondition: "GOOD" as const, owner: "COMPANY" as const },
    { toolCode: "TL-2026-0012", name: "Scaffolding Set", category: "equipment", trade: "general", currentCondition: "GOOD" as const, owner: "COMPANY" as const, minQuantity: 5 },
    { toolCode: "TL-2026-0013", name: "Helmet Safety", category: "safety", trade: "general", currentCondition: "GOOD" as const, owner: "COMPANY" as const, minQuantity: 25 },
    { toolCode: "TL-2026-0014", name: "Sarung Tangan Kerja", category: "safety", trade: "general", currentCondition: "GOOD" as const, owner: "COMPANY" as const, minQuantity: 30 },
    { toolCode: "TL-2026-0015", name: "Rompi Safety", category: "safety", trade: "general", currentCondition: "GOOD" as const, owner: "COMPANY" as const, minQuantity: 25 },
    { toolCode: "TL-2026-0016", name: "Sepatu Safety", category: "safety", trade: "general", currentCondition: "GOOD" as const, owner: "COMPANY" as const, minQuantity: 25 },
  ];

  const createdTools = [];
  for (const t of toolsData) {
    const tool = await prisma.masterTool.upsert({
      where: { toolCode: t.toolCode },
      update: {},
      create: {
        toolCode: t.toolCode,
        name: t.name,
        category: t.category,
        trade: t.trade,
        currentCondition: t.currentCondition,
        owner: t.owner,
        minQuantity: t.minQuantity || 1,
        unit: t.minQuantity ? "set" : "pcs",
        isActive: true,
      },
    });
    createdTools.push(tool);
  }
  console.log(`Seeded ${toolsData.length} master tools.`);

  // ============================================
  // TOOL LOANS - Always seed loans (check if exist first)
  // ============================================
  const existingLoans = await prisma.toolLoan.count();
  if (existingLoans === 0 && createdTools.length > 0) {
    // Get admin user for issuedBy
    const adminUser = await prisma.user.findFirst({ where: { role: "ADMIN" } });
    const adminUserId = adminUser?.id || adminId;

    // Get workers for loan assignments
    const mandors = await prisma.worker.findMany({ where: { role: "MANDOR" }, take: 5 });
    const tukangBatues = await prisma.worker.findMany({ where: { role: "TUKANG_BATU" }, take: 10 });
    const tukangBesis = await prisma.worker.findMany({ where: { role: "TUKANG_BESI" }, take: 5 });
    const tukangKayus = await prisma.worker.findMany({ where: { role: "TUKANG_KAYU" }, take: 6 });
    const operators = await prisma.worker.findMany({ where: { role: "OPERATOR" }, take: 5 });

    // Create sample loans - some OPEN (currently borrowed), some RETURNED
    const loansData = [
      // LOAN 1: Currently borrowed - Gerinda Potong by Harsono (Mandor)
      {
        toolId: createdTools.find(t => t.name === "Gerinda Potong")?.id,
        workerId: mandors[0]?.id,
        status: "OPEN" as const,
        issuedAt: new Date("2026-08-25"),
        notes: "Untuk pemotongan besi struktur lantai 3",
      },
      // LOAN 2: Currently borrowed - Waterpass by Udin Hasan
      {
        toolId: createdTools.find(t => t.name === "Waterpass")?.id,
        workerId: tukangBatues[0]?.id,
        status: "OPEN" as const,
        issuedAt: new Date("2026-08-20"),
        notes: "Untuk pengukuran level lantai 2",
      },
      // LOAN 3: Currently borrowed - Mesin Las by Hasan Basri
      {
        toolId: createdTools.find(t => t.name === "Mesin Las Listrik")?.id,
        workerId: tukangBesis[0]?.id,
        status: "OPEN" as const,
        issuedAt: new Date("2026-08-26"),
        notes: "Untuk pengelasan railing tangga",
      },
      // LOAN 4: Returned - Theodolit by Iman Sutarman (returned 5 days ago)
      {
        toolId: createdTools.find(t => t.name === "Theodolit")?.id,
        workerId: tukangKayus[0]?.id,
        status: "RETURNED" as const,
        issuedAt: new Date("2026-08-10"),
        returnedAt: new Date("2026-08-23"),
        returnedCondition: "GOOD" as const,
        notes: "Untuk pengukuran seluruh area proyek",
      },
      // LOAN 5: Returned - Meteran 50m by Udin Hasan
      {
        toolId: createdTools.find(t => t.name === "Meteran 50m")?.id,
        workerId: tukangBatues[0]?.id,
        status: "RETURNED" as const,
        issuedAt: new Date("2026-08-05"),
        returnedAt: new Date("2026-08-12"),
        returnedCondition: "FAIR" as const,
        notes: "Meteran sedikit kusut tapi masih berfungsi",
      },
      // LOAN 6: Returned - Gergaji Kayu by Iman Sutarman
      {
        toolId: createdTools.find(t => t.name === "Gergaji Kayu")?.id,
        workerId: tukangKayus[0]?.id,
        status: "RETURNED" as const,
        issuedAt: new Date("2026-08-01"),
        returnedAt: new Date("2026-08-15"),
        returnedCondition: "GOOD" as const,
        notes: "Sudah selesai pemotongan kayu",
      },
      // LOAN 7: Returned - Boru Las by Jujun Junaedi
      {
        toolId: createdTools.find(t => t.name === "Boru Las")?.id,
        workerId: tukangBesis[1]?.id,
        status: "RETURNED" as const,
        issuedAt: new Date("2026-08-08"),
        returnedAt: new Date("2026-08-22"),
        returnedCondition: "GOOD" as const,
        notes: "Pemakaian normal",
      },
      // LOAN 8: OVERDUE - Sekop by Dedi Rohendi (borrowed 10 days ago)
      {
        toolId: createdTools.find(t => t.name === "Sekop")?.id,
        workerId: tukangBatues[2]?.id,
        status: "OVERDUE" as const,
        issuedAt: new Date("2026-08-18"),
        notes: "Untuk penggalian fondasi",
      },
      // LOAN 9: Returned - Scaffolding Set by Harsono
      {
        toolId: createdTools.find(t => t.name === "Scaffolding Set")?.id,
        workerId: mandors[0]?.id,
        status: "RETURNED" as const,
        issuedAt: new Date("2026-07-20"),
        returnedAt: new Date("2026-08-10"),
        returnedCondition: "GOOD" as const,
        notes: "Scaffolding untuk pekerjaan kolom lantai 2",
      },
      // LOAN 10: Returned - Concreter Vibrator by Aceng Cucu
      {
        toolId: createdTools.find(t => t.name === "Concreter Vibrator")?.id,
        workerId: operators[0]?.id,
        status: "RETURNED" as const,
        issuedAt: new Date("2026-07-15"),
        returnedAt: new Date("2026-08-01"),
        returnedCondition: "FAIR" as const,
        notes: "Vibrator sedikit aus setelah penggunaan intensif",
      },
    ];

    let loansCount = 0;
    for (const loanData of loansData) {
      if (!loanData.toolId || !loanData.workerId) continue;

      const counter = await prisma.santraCounter.upsert({
        where: { prefix: "LN" },
        create: { prefix: "LN", lastSeq: 0 },
        update: { lastSeq: { increment: 1 } },
        select: { lastSeq: true },
      });

      await prisma.toolLoan.create({
        data: {
          loanCode: `LN-2026-${String(counter.lastSeq).padStart(4, "0")}`,
          toolId: loanData.toolId,
          workerId: loanData.workerId,
          issuedById: adminUserId,
          issuedAt: loanData.issuedAt,
          status: loanData.status,
          notes: loanData.notes,
          returnedAt: "returnedAt" in loanData ? (loanData as any).returnedAt : null,
          returnedCondition: "returnedCondition" in loanData ? (loanData as any).returnedCondition : null,
        },
      });
      loansCount++;
    }
    console.log(`Seeded ${loansCount} tool loans.`);
  } else if (existingLoans > 0) {
    console.log("Skipping tool loans seed — loans already exist.");
  }

  // Only seed KPI records if workers were created
  if (existingWorkers === 0) {
    // Get workers for KPI records (they were just created)
    const workersForKpi = await prisma.worker.findMany();

    // ============================================
    // KPI RECORDS - ALL workers per month (2 periods)
    // ============================================
    const periods = ["2026-07", "2026-08"];
    for (const worker of workersForKpi) {
      for (const period of periods) {
        const kpiCounter = await prisma.santraCounter.upsert({
          where: { prefix: "KPI" },
          create: { prefix: "KPI", lastSeq: 0 },
          update: { lastSeq: { increment: 1 } },
          select: { lastSeq: true },
        });
        const qualityScore = 75 + Math.floor(Math.random() * 20);
        const productivityScore = 70 + Math.floor(Math.random() * 25);
        const attendanceScore = 80 + Math.floor(Math.random() * 18);
        const safetyScore = 82 + Math.floor(Math.random() * 15);
        const overallScore = Math.round((qualityScore + productivityScore + attendanceScore + safetyScore) / 4);
        await prisma.kpiRecord.create({
          data: {
            kpiCode: `KPI-${worker.workerCode}-${period.replace("-", "")}`,
            workerId: worker.id,
            period,
            periodStart: new Date(period + "-01"),
            periodEnd: new Date(period + "-28"),
            qualityScore,
            productivityScore,
            attendanceScore,
            safetyScore,
            reworkCount: Math.floor(Math.random() * 3),
            defectCount: Math.floor(Math.random() * 2),
            completedTasks: 5 + Math.floor(Math.random() * 10),
            lateDays: Math.floor(Math.random() * 3),
            overallScore,
          },
        });
      }
    }
    console.log(`Seeded KPI records for ${workersForKpi.length} workers x ${periods.length} periods.`);
  } else {
    console.log("Skipping KPI seed — workers already exist.");
  }

  console.log("Workforce & documentation seed complete!");
}

function getActivityDescription(day: number): string {
  const activities = [
    "Pemasangan batu bata dinding lantai 2 area A",
    "Pengecoran plat lantai 3",
    "Pembesian balok lantai 3",
    "Pemasangan bekisting kolom",
    "Plesteran dinding lantai 1",
    "Pengecatan dasar dinding",
    "Pemasangan kusen jendela",
    "Pemasangan conduit listrik",
    "Pemasangan pipa plumbing",
    "Pembersihan lokasi",
  ];
  return activities[day % activities.length];
}

function getActivityDescriptionRumah(day: number): string {
  const activities = [
    "Pemasangan dinding batako perluasan",
    "Pemasangan kolom praktis",
    "Pengecoran sloof",
    "Pemasangan footplat",
    "Pembongkaran dinding lama",
    "Pembersihan material bekas bongkar",
    "Pemasangan bouwplank",
    "Penggalian fondasi",
  ];
  return activities[day % activities.length];
}

main()
  .then(() => {
    process.exitCode = 0;
  })
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    process.exit(process.exitCode ?? 0);
  });

/**
 * Seed Lesson Learned - Continuous improvement data from QC rework
 */
async function seedLessonLearned() {
  const existingCount = await prisma.lessonLearned.count();
  if (existingCount > 0) {
    console.log("Skipping Lesson Learned seed — already exists.");
    return;
  }

  // Get admin user for createdById
  const adminUser = await prisma.user.findFirst({
    where: { role: "ADMIN" },
    select: { id: true },
  });
  const createdById = adminUser?.id || null;

  const lessons = [
    {
      wbsStage: "FOUNDATION" as const,
      severity: "CRITICAL" as const,
      title: "Strauss pile deviation exceeds tolerance",
      description: "During QC inspection, 3 of 15 strauss piles were found with verticality deviation > 1.5% from center line, exceeding project tolerance of 1%.",
      rootCause: "Drilling operator did not use guide template consistently; soil conditions harder than anticipated causing bit wandering.",
      correctiveAction: "Re-drilled affected piles with strict guide template usage. Implemented 100% verticality check before concrete pouring.",
      preventiveAction: "Require mandatory use of guide template for all strauss pile drilling. Add soil investigation section to method statement.",
      occurredAt: new Date("2026-05-15"),
      isResolved: true,
    },
    {
      wbsStage: "FOUNDATION" as const,
      severity: "HIGH" as const,
      title: "Concrete cover on pile cap insufficient",
      description: "Reinforcement cage cover measured only 40mm instead of required 75mm on pile cap top layer.",
      rootCause: "Spacer blocks were placed only on bottom and sides, forgotten for top layer.",
      correctiveAction: "Installed additional spacer blocks. Added top layer cover check to pre-pour checklist.",
      preventiveAction: "Create specific spacer placement checklist with photo evidence requirement.",
      isResolved: true,
    },
    {
      wbsStage: "STRUCTURE" as const,
      severity: "HIGH" as const,
      title: "Column concrete honeycombing at construction joint",
      description: "Honeycombing found at column-beam joint interface on 4th floor, spanning approximately 30cm width.",
      rootCause: "Concrete vibration not reaching bottom of beam-column intersection due to dense reinforcement.",
      correctiveAction: "Chipped out honeycombed concrete and grouted with non-shrink mortar.",
      preventiveAction: "Require second vibrator for dense reinforcement areas. Add inspection point for construction joints.",
      occurredAt: new Date("2026-06-10"),
      isResolved: true,
    },
    {
      wbsStage: "STRUCTURE" as const,
      severity: "HIGH" as const,
      title: "Column reinforcement lap splice location non-compliant",
      description: "Lap splice location at column-floor intersection where tension forces are highest, violating SNI 2847 requirements.",
      rootCause: "Rebar fixer misunderstood drawing - thought lap could be at any floor level.",
      correctiveAction: "Additional rebar dowels anchored into column from above.",
      preventiveAction: "All lap splice locations must be highlighted in shop drawing.",
      isResolved: true,
    },
    {
      wbsStage: "STRUCTURE" as const,
      severity: "CRITICAL" as const,
      title: "Scaffolding near-miss incident",
      description: "Worker fell 2 meters from scaffolding due to unsecured platform board. Near-miss - no serious injury due to safety net below.",
      rootCause: "Platform board not lashed/secured. Morning toolbox meeting did not cover scaffolding checks.",
      correctiveAction: "100% inspection of all scaffolding before use. All platform boards secured with clips.",
      preventiveAction: "Scaffolding checklist mandatory before each shift. Weekly third-party inspection.",
      occurredAt: new Date("2026-07-20"),
      isResolved: true,
    },
    {
      wbsStage: "MASONRY" as const,
      severity: "MEDIUM" as const,
      title: "Masonry wall verticality out of tolerance",
      description: "3 meter high masonry wall leaning 12mm from vertical (tolerance 6mm per 3m height).",
      rootCause: "Mortar mixing done manually without proper proportioning. Some batches too dry causing slippage.",
      correctiveAction: "Dismantled and rebuilt 2.5m of affected wall section.",
      preventiveAction: "Use mechanical mixer with automated proportioning. Implement string line guide.",
      isResolved: true,
    },
    {
      wbsStage: "WATERPROOFING" as const,
      severity: "CRITICAL" as const,
      title: "Water tank waterproofing failure",
      description: "Water seepage through waterproofed water tank walls 2 weeks after completion.",
      rootCause: "Membrane application at corner joints insufficient overlap (50mm instead of 100mm).",
      correctiveAction: "Complete waterproofing removal and reapplication by specialist contractor.",
      preventiveAction: "Require certified waterproofing specialist for all tank/basin work.",
      occurredAt: new Date("2026-06-28"),
      isResolved: true,
    },
    {
      wbsStage: "WATERPROOFING" as const,
      severity: "HIGH" as const,
      title: "Roof deck waterproofing blistering",
      description: "Multiple blisters appeared on applied waterproofing membrane after 1 week.",
      rootCause: "Moisture trapped under membrane - concrete substrate not fully cured/dry when membrane applied.",
      correctiveAction: "Blistered sections cut out, substrate dried with torch, patch repairs applied.",
      preventiveAction: "Implement moisture content test (<5%) before membrane application.",
      isResolved: false,
    },
    {
      wbsStage: "PLASTER_SCREED" as const,
      severity: "MEDIUM" as const,
      title: "Plaster cracking along beam-wall interface",
      description: "Hairline cracks appeared along plaster-beam intersection after 2 weeks curing.",
      rootCause: "Plaster applied without mesh reinforcement at dissimilar material junction.",
      correctiveAction: "Routed cracks and filled with flexible sealant.",
      preventiveAction: "Mandatory PVC mesh strip reinforcement at all beam-wall junctions.",
      occurredAt: new Date("2026-08-10"),
      isResolved: true,
    },
    {
      wbsStage: "FLOOR_WALL_FINISH" as const,
      severity: "MEDIUM" as const,
      title: "Ceramic tile debonding in wet area",
      description: "Multiple tiles debonded from bathroom floor 1 month after handover.",
      rootCause: "Tile adhesive pot life exceeded. Coverage < 85% at some tiles.",
      correctiveAction: "Removed and re-laid all affected tiles with fresh adhesive and proper waterproofing.",
      preventiveAction: "Pot life signage at mixing station. Minimum 90% adhesive coverage requirement.",
      isResolved: true,
    },
    {
      wbsStage: "PAINTING" as const,
      severity: "MEDIUM" as const,
      title: "Paint peeling on exterior wall",
      description: "Large area of paint peeling from exterior wall after first rain season.",
      rootCause: "Moisture in substrate not addressed before painting. Wrong primer used on lower floors.",
      correctiveAction: "Removed all peeling paint, dried substrate, applied proper exterior primer.",
      preventiveAction: "Moisture meter reading required <10% before painting.",
      occurredAt: new Date("2026-07-01"),
      isResolved: true,
    },
    {
      wbsStage: "ROOF" as const,
      severity: "HIGH" as const,
      title: "Roof gutter overflow during heavy rain",
      description: "Gutters overflowed causing water ingress at ceiling junction.",
      rootCause: "Gutter capacity calculated incorrectly. Downpipe positions created overflow points.",
      correctiveAction: "Added additional downpipes. Modified gutter shape to increase capacity.",
      preventiveAction: "Recalculate gutter sizing per SNI with 100-year rain intensity data.",
      isResolved: true,
    },
    {
      wbsStage: "MEP" as const,
      severity: "HIGH" as const,
      title: "Electrical conduit clash with structural beam",
      description: "Electrical conduit routing conflicted with structural beam during installation.",
      rootCause: "MEP drawings coordinated separately from structural without proper clash detection.",
      correctiveAction: "Rerouted conduits through slab with additional core drilling.",
      preventiveAction: "Mandatory BIM coordination with all trades before construction.",
      isResolved: true,
    },
    {
      wbsStage: "MEP" as const,
      severity: "MEDIUM" as const,
      title: "Plumbing blockage due to incorrect gradient",
      description: "Bathroom drain frequently clogged. CCTV inspection revealed standing water in pipe.",
      rootCause: "Pipe gradient only 1% instead of minimum 2% per code.",
      correctiveAction: "Re-pitched affected pipes to 2.5% gradient. Additional cleanouts installed.",
      preventiveAction: "All drainage gradients must be surveyed before concealment.",
      occurredAt: new Date("2026-08-12"),
      isResolved: false,
    },
    {
      wbsStage: "PRE_CONSTRUCTION" as const,
      severity: "HIGH" as const,
      title: "Shop drawing approval delay causing rework",
      description: "Approved shop drawings did not match as-built conditions.",
      rootCause: "As-built measurement taken from old drawings not verified on-site.",
      correctiveAction: "On-site re-measurement and revised shop drawings.",
      preventiveAction: "Mandatory site measurement verification before all shop drawing preparation.",
      isResolved: true,
    },
  ];

  for (const lesson of lessons) {
    await prisma.lessonLearned.create({
      data: {
        wbsStage: lesson.wbsStage,
        title: lesson.title,
        description: lesson.description,
        rootCause: lesson.rootCause,
        correctiveAction: lesson.correctiveAction,
        preventiveAction: lesson.preventiveAction,
        severity: lesson.severity,
        occurredAt: lesson.occurredAt,
        isResolved: lesson.isResolved,
        resolvedAt: lesson.isResolved ? new Date() : null,
        createdById,
      },
    });
  }

  console.log(`Seeded ${lessons.length} Lesson Learned records.`);
}

/**
 * Seed Marketing Data - Contacts, Templates, Campaigns, Offers
 */
async function seedMarketing() {
  const existingContacts = await prisma.marketingContact.count();
  if (existingContacts > 0) {
    console.log("Skipping marketing seed — contacts already exist.");
    return;
  }

  // ============================================
  // MARKETING CONTACTS - 15 sample contacts
  // ============================================
  const contactsData = [
    { name: "Dr. Andika Pratama", email: "andika.pratama@email.com", phone: "6281234567001", source: "Website Inquiry", tags: ["hot-lead", "commercial"], leadScore: 85, consentMarketing: true },
    { name: "Siti Nuraini", email: "siti.nuraini@corp.co.id", phone: "6281234567002", source: "Referral", tags: ["warm-lead", "residential"], leadScore: 72, consentMarketing: true },
    { name: "PT Borneo Property Indonesia", email: "info@borneo-property.id", phone: "6281234567003", source: "LinkedIn", tags: ["corporate", "hot-lead"], leadScore: 90, consentMarketing: true },
    { name: "Hendra Wijaya", email: "hendra.wijaya@gmail.com", phone: "6281234567004", source: "Website Inquiry", tags: ["warm-lead", "renovation"], leadScore: 65, consentMarketing: true },
    { name: "CV Maju Bersama", email: "admin@majubersama.co.id", phone: "6281234567005", source: "Trade Show", tags: ["corporate", "commercial"], leadScore: 78, consentMarketing: true },
    { name: "Rina Hartati", email: "rina.hartati@properti.co.id", phone: "6281234567006", source: "Website Inquiry", tags: ["warm-lead", "residential"], leadScore: 68, consentMarketing: true },
    { name: "PT Sentosa Realty", email: "marketing@sentosa-realty.com", phone: "6281234567007", source: "Email Campaign", tags: ["corporate", "commercial", "hot-lead"], leadScore: 82, consentMarketing: true },
    { name: "Budi Santoso", email: "budi.santoso@email.com", phone: "6281234567008", source: "Website Inquiry", tags: ["residential", "new-client"], leadScore: 55, consentMarketing: true },
    { name: "PT Cempaka Development", email: "projects@cempaka-dev.co.id", phone: "6281234567009", source: "LinkedIn", tags: ["corporate", "commercial"], leadScore: 88, consentMarketing: true },
    { name: "Dewi Susilowati", email: "dewi.susilowati@rumah.com", phone: "6281234567010", source: "Referral", tags: ["residential", "warm-lead"], leadScore: 62, consentMarketing: true },
    { name: "PT Nusantara Properti", email: "info@nusantara-properti.id", phone: "6281234567011", source: "Trade Show", tags: ["corporate", "hot-lead"], leadScore: 91, consentMarketing: true },
    { name: "Ahmad Fauzi", email: "ahmad.fauzi@email.com", phone: "6281234567012", source: "Website Inquiry", tags: ["residential", "renovation"], leadScore: 48, consentMarketing: true },
    { name: "PT Graha Timur Property", email: "marketing@graha-timur.co.id", phone: "6281234567013", source: "Email Campaign", tags: ["corporate", "commercial"], leadScore: 75, consentMarketing: true },
    { name: "Mega Property Group", email: "corp@mega-property.co.id", phone: "6281234567014", source: "LinkedIn", tags: ["corporate", "hot-lead"], leadScore: 95, consentMarketing: true },
    { name: "Wati Indriyani", email: "wati.indriyani@gmail.com", phone: "6281234567015", source: "Website Inquiry", tags: ["residential"], leadScore: 42, consentMarketing: true },
  ];

  const contacts = [];
  for (const c of contactsData) {
    const contact = await prisma.marketingContact.create({
      data: {
        name: c.name,
        email: c.email,
        phone: c.phone,
        source: c.source,
        tags: c.tags,
        leadScore: c.leadScore,
        consentMarketing: c.consentMarketing,
        consentDate: c.consentMarketing ? new Date() : null,
        status: "ACTIVE",
      },
    });
    contacts.push(contact);
  }
  console.log(`Seeded ${contacts.length} marketing contacts.`);

  // ============================================
  // MARKETING TEMPLATES - Sample templates
  // ============================================
  const templatesData = [
    {
      name: "WhatsApp Welcome Message",
      type: "WHATSAPP" as const,
      content: "Halo {{name}}! Terima kasih telah menghubungi Sanata Construction. Kami siap membantu Anda dengan kebutuhan konstruksi Anda. Ada yang bisa kami bantu hari ini?",
      variables: ["{{name}}"],
      category: "Welcome",
    },
    {
      name: "WhatsApp Offer Follow-up",
      type: "WHATSAPP" as const,
      content: "Hallo {{name}}, hope you are doing well! Kami ingin mengingatkan tentang penawaran khusus dari Sanata Construction. Hubungi kami untuk info lebih lanjut ya!",
      variables: ["{{name}}"],
      category: "Follow-up",
    },
    {
      name: "Email Newsletter",
      type: "EMAIL" as const,
      subject: "Newsletter Sanata Construction - {{month}} {{year}}",
      content: "<h1>Newsletter Sanata Construction</h1><p>Halo {{name}},</p><p>Berikut update terbaru dari kami...</p><p>Salam,<br/>Tim Sanata</p>",
      variables: ["{{name}}", "{{month}}", "{{year}}"],
      category: "Newsletter",
    },
    {
      name: "Email Project Update",
      type: "EMAIL" as const,
      subject: "Update Proyek - {{project_name}}",
      content: "<h2>Update Proyek {{project_name}}</h2><p>Halo {{name}},</p><p>Berikut progres terbaru proyek Anda...</p>",
      variables: ["{{name}}", "{{project_name}}"],
      category: "Project Update",
    },
    {
      name: "Instagram Story Template",
      type: "INSTAGRAM" as const,
      content: "🏗️ Update proyek {{project_name}} - Progress {{progress}}%\n\n#SanataConstruction #ConstructionUpdate",
      variables: ["{{project_name}}", "{{progress}}"],
      category: "Social Media",
    },
    {
      name: "Special Offer Template",
      type: "OFFER" as const,
      subject: "Penawaran Spesial dari Sanata Construction!",
      content: "🎉 {{offer_title}}\n\n{{offer_description}}\n\nDiskon hingga {{discount_value}}!\n\nHubungi kami sekarang: bit.ly/sanata-contact",
      variables: ["{{offer_title}}", "{{offer_description}}", "{{discount_value}}"],
      category: "Promotion",
    },
    {
      name: "WhatsApp Survey Request",
      type: "WHATSAPP" as const,
      content: "Hallo {{name}}! Bagaimana pengalaman Anda bersama Sanata Construction? Mohon luangkan waktu 2 menit untuk mengisi survey kami: {{survey_link}}\n\nFeedback Anda sangat berarti untuk peningkatan layanan kami! 🙏",
      variables: ["{{name}}", "{{survey_link}}"],
      category: "Survey",
    },
    {
      name: "Email Thank You",
      type: "EMAIL" as const,
      subject: "Terima Kasih dari Sanata Construction",
      content: "<h2>Terima Kasih, {{name}}!</h2><p>Kami appreciate kepercayaan Anda kepada Sanata Construction. Tim kami akan segera menghubungi Anda.</p>",
      variables: ["{{name}}"],
      category: "Thank You",
    },
  ];

  const templates = [];
  for (const t of templatesData) {
    const template = await prisma.marketingTemplate.create({
      data: {
        name: t.name,
        type: t.type,
        subject: t.subject || null,
        content: t.content,
        variables: t.variables,
        category: t.category,
        isActive: true,
      },
    });
    templates.push(template);
  }
  console.log(`Seeded ${templates.length} marketing templates.`);

  // ============================================
  // BROADCAST LISTS - Sample lists
  // ============================================
  const hotLeads = contacts.filter(c => c.leadScore >= 80);
  const warmLeads = contacts.filter(c => c.leadScore >= 50 && c.leadScore < 80);
  const corporate = contacts.filter(c => c.tags?.includes("corporate") || c.tags?.includes("commercial"));

  const broadcastListsData = [
    {
      name: "Hot Leads",
      description: "Kontak dengan lead score tinggi (80+), siap ditindaklanjuti",
      contactIds: hotLeads.map(c => c.id),
    },
    {
      name: "Warm Leads",
      description: "Kontak dengan lead score menengah (50-79), perlu nurturing",
      contactIds: warmLeads.map(c => c.id),
    },
    {
      name: "Corporate Clients",
      description: "Kontak dari perusahaan/corporate",
      contactIds: corporate.map(c => c.id),
    },
    {
      name: "All Active Contacts",
      description: "Semua kontak aktif yang consent marketing",
      contactIds: contacts.filter(c => c.consentMarketing).map(c => c.id),
    },
  ];

  for (const list of broadcastListsData) {
    await prisma.broadcastList.create({
      data: {
        name: list.name,
        description: list.description,
        contactIds: list.contactIds,
        contactCount: list.contactIds.length,
      },
    });
  }
  console.log(`Seeded ${broadcastListsData.length} broadcast lists.`);

  // ============================================
  // CAMPAIGNS - Sample campaigns
  // ============================================
  const waTemplate = templates.find(t => t.name === "WhatsApp Welcome Message");
  const emailTemplate = templates.find(t => t.name === "Email Newsletter");

  const campaignsData = [
    {
      name: "Q3 2026 Newsletter",
      type: "EMAIL" as const,
      status: "SENT" as const,
      content: "Newsletter triwulanan dengan update proyek dan tips konstruksi",
      subject: "Sanata Construction Newsletter - Q3 2026",
      templateId: emailTemplate?.id,
      statsSent: 12,
      statsDelivered: 11,
      statsFailed: 1,
      statsClicked: 4,
      statsConverted: 1,
      sentAt: new Date("2026-07-15"),
    },
    {
      name: "Summer Promo WhatsApp Blast",
      type: "WHATSAPP" as const,
      status: "SENT" as const,
      content: "Mengirim penawaran spesial musim panas untuk residential projects",
      templateId: waTemplate?.id,
      statsSent: 15,
      statsDelivered: 14,
      statsFailed: 1,
      statsClicked: 0,
      statsConverted: 2,
      sentAt: new Date("2026-08-01"),
    },
    {
      name: "Follow-up Hot Leads",
      type: "WHATSAPP" as const,
      status: "SENT" as const,
      content: "Follow-up khusus untuk hot leads yang belum conversion",
      templateId: waTemplate?.id,
      statsSent: 6,
      statsDelivered: 6,
      statsFailed: 0,
      statsClicked: 0,
      statsConverted: 1,
      sentAt: new Date("2026-08-20"),
    },
    {
      name: "Project Update to Active Clients",
      type: "EMAIL" as const,
      status: "SENT" as const,
      content: "Mengirim update progres proyek kepada klien aktif",
      subject: "Update Proyek Sanata Construction - Agustus 2026",
      statsSent: 8,
      statsDelivered: 8,
      statsFailed: 0,
      statsClicked: 6,
      statsConverted: 0,
      sentAt: new Date("2026-08-25"),
    },
    {
      name: "New Offer Announcement",
      type: "OFFER" as const,
      status: "DRAFT" as const,
      content: "Mengumumkan paket spesial untuk renovasi rumah dengan diskon 15%",
      subject: "Penawaran Spesial Renovasi dari Sanata!",
    },
  ];

  for (const c of campaignsData) {
    await prisma.marketingCampaign.create({
      data: {
        name: c.name,
        type: c.type,
        status: c.status,
        content: c.content,
        subject: c.subject,
        templateId: c.templateId,
        statsSent: c.statsSent || 0,
        statsDelivered: c.statsDelivered || 0,
        statsFailed: c.statsFailed || 0,
        statsClicked: c.statsClicked || 0,
        statsConverted: c.statsConverted || 0,
        sentAt: c.sentAt,
      },
    });
  }
  console.log(`Seeded ${campaignsData.length} marketing campaigns.`);

  // ============================================
  // OFFERS - Sample promotional offers
  // ============================================
  const offersData = [
    {
      title: "Paket Renovasi Rumah Promo Musim Panas",
      description: "Dapatkan diskon 15% untuk seluruh paket renovasi rumah dengan luas minimal 50 m². Termasuk konsultasi desain gratis dan garansi 2 tahun.",
      discountType: "PERCENTAGE" as const,
      discountValue: 15,
      minimumOrder: 50000000,
      validFrom: new Date("2026-07-01"),
      validUntil: new Date("2026-09-30"),
      offerCode: "SUMMER2026",
      usageLimit: 20,
      status: "ACTIVE" as const,
      terms: " Berlaku untuk renovasi rumah dengan luas minimal 50m²|Include konsultasi desain gratis|Garansi 2 tahun setelah serah terima|Harus booking sebelum 30 September 2026",
    },
    {
      title: "Paket Konstruksi Ruko Hemat",
      description: "Pembangunan ruko 2-3 lantai dengan harga spesial. Include struktural, arsitektural, dan MEP standar.",
      discountType: "FIXED_AMOUNT" as const,
      discountValue: 25000000,
      minimumOrder: 200000000,
      validFrom: new Date("2026-08-01"),
      validUntil: new Date("2026-12-31"),
      offerCode: "RUKOHEMAT",
      usageLimit: 10,
      status: "ACTIVE" as const,
      terms: " Berlaku untuk pembangunan ruko 2-3 lantai|Minimal luas bangunan 100m²|Include struktural, arsitektural, MEP standar|Pembayaran DP 30%",
    },
    {
      title: "Free Survey untuk Proyek Baru",
      description: "Konsultasi dan survei lokasi gratis untuk proyek pembangunan baru dengan nilai penawaran di atas Rp 500 juta.",
      discountType: "FREE_SERVICE" as const,
      discountValue: 0,
      validFrom: new Date("2026-06-01"),
      validUntil: new Date("2026-12-31"),
      offerCode: "FREESURVEY",
      status: "ACTIVE" as const,
      terms: " Berlaku untuk proyek di atas Rp 500 juta|Survey dilakukan maksimal 3 hari kerja setelah booking|Khusus area Jabodetabek",
    },
    {
      title: "Bundle Paket Interior + Konstruksi",
      description: "Paket lengkap pembangunan + interior dengan diskon 20% untuk bagian interior. Hemat hingga Rp 75 juta!",
      discountType: "BUNDLE" as const,
      discountValue: 20,
      minimumOrder: 300000000,
      validFrom: new Date("2026-09-01"),
      validUntil: new Date("2026-11-30"),
      offerCode: "BUNDLE2026",
      usageLimit: 15,
      status: "ACTIVE" as const,
      terms: "Bundle konstruksi + interior|Minimal nilai paket Rp 300 juta|Diskon 20% khusus bagian interior|Pengiriman max 6 bulan setelah deal",
    },
    {
      title: "Early Bird Discount",
      description: "Diskon 10% untuk klien yang menandatangani kontrak (SPK) sebelum akhir bulan ini. Tawaran terbatas!",
      discountType: "PERCENTAGE" as const,
      discountValue: 10,
      validFrom: new Date("2026-09-01"),
      validUntil: new Date("2026-09-30"),
      offerCode: "EARLYBIRD",
      status: "ACTIVE" as const,
      terms: "Berakhir 30 September 2026|Hanya untuk SPK baru|Minimal nilai kontrak Rp 100 juta|Cannot digabung dengan promo lain",
    },
  ];

  for (const o of offersData) {
    await prisma.offer.create({
      data: {
        title: o.title,
        description: o.description,
        discountType: o.discountType,
        discountValue: o.discountValue,
        minimumOrder: o.minimumOrder || null,
        validFrom: o.validFrom,
        validUntil: o.validUntil,
        offerCode: o.offerCode,
        usageLimit: o.usageLimit || null,
        usageCount: 0,
        status: o.status,
        terms: o.terms,
      },
    });
  }
  console.log(`Seeded ${offersData.length} offers.`);

  console.log("Marketing seed complete!");

  // ==========================================================================
  // KPI Performance Seed
  // ==========================================================================
  try {
    const { seedKpiData } = await import("./seed-kpi");
    await seedKpiData(prisma);
    console.log("KPI Performance seed complete!");
  } catch (error) {
    console.log("KPI Performance seed skipped (may already exist):", error instanceof Error ? error.message : "Unknown error");
  }

  // ==========================================================================
  // QC Templates Seed
  // ==========================================================================
  try {
    const { seedQcTemplates } = await import("./seed-qc-templates");
    await seedQcTemplates(prisma);
    console.log("QC Templates seed complete!");
  } catch (error) {
    console.log("QC Templates seed skipped (may already exist):", error instanceof Error ? error.message : "Unknown error");
  }

  // ==========================================================================
  // Assessments Seed
  // ==========================================================================
  try {
    const { seedAssessments } = await import("./seed-assessment");
    await seedAssessments(prisma);
    console.log("Assessments seed complete!");
  } catch (error) {
    console.log("Assessments seed skipped (may already exist):", error instanceof Error ? error.message : "Unknown error");
  }
}

