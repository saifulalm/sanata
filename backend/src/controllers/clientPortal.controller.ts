/**
 * Client Portal Controller
 */

import { Request, Response, NextFunction } from "express";
import * as clientService from "@/services/clientPortal.service";
import { ApiError } from "@/utils/ApiError";

// Inline formatters
function fmtCurrency(amount: number): string {
  return new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(amount);
}
function fmtDate(d: Date | string): string {
  return new Date(d).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
}

// ============================================================
// AUTH
// ============================================================

export async function register(req: Request, res: Response, next: NextFunction) {
  try {
    const { email, password, name, phone, companyName } = req.body;

    if (!email || !password || !name) {
      throw ApiError.badRequest("Email, password, dan nama wajib diisi");
    }

    if (password.length < 8) {
      throw ApiError.badRequest("Password minimal 8 karakter");
    }

    const result = await clientService.registerClient({ email, password, name, phone, companyName });

    res.cookie("client_refresh", result.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict", // CSRF protection
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });

    res.json({
      success: true,
      data: {
        client: result.client,
        accessToken: result.accessToken,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      throw ApiError.badRequest("Email dan password wajib diisi");
    }

    const result = await clientService.loginClient({ email, password });

    res.cookie("client_refresh", result.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict", // CSRF protection
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });

    res.json({
      success: true,
      data: {
        client: result.client,
        accessToken: result.accessToken,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function refresh(req: Request, res: Response, next: NextFunction) {
  try {
    // Try cookie first
    let refreshToken = req.cookies?.client_refresh;

    // Fallback to body
    if (!refreshToken && req.body?.refreshToken) {
      refreshToken = req.body.refreshToken;
    }

    if (!refreshToken) {
      throw ApiError.unauthorized("Refresh token diperlukan");
    }

    const result = await clientService.refreshClientToken(refreshToken);

    res.cookie("client_refresh", result.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict", // CSRF protection
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    });

    res.json({
      success: true,
      data: {
        client: result.client,
        accessToken: result.accessToken,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction) {
  try {
    const refreshToken = req.cookies?.client_refresh || req.body?.refreshToken;

    if (refreshToken) {
      await clientService.logoutClient(refreshToken);
    }

    res.clearCookie("client_refresh");
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

export async function me(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const client = await clientService.getClientProfile(clientId);
    res.json({ success: true, data: client });
  } catch (err) {
    next(err);
  }
}

export async function updateProfile(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const client = await clientService.updateClientProfile(clientId, req.body);
    res.json({ success: true, data: client });
  } catch (err) {
    next(err);
  }
}

// ============================================================
// PASSWORD RESET (Public routes)
// ============================================================

export async function requestReset(req: Request, res: Response, next: NextFunction) {
  try {
    const { email } = req.body;

    if (!email) {
      throw ApiError.badRequest("Email wajib diisi");
    }

    // Selalu balas sukses agar tidak bisa dipakai untuk enumerasi email.
    //
    // Pesan yang berbeda antara "email terdaftar" dan "tidak terdaftar"
    // membocorkan keberadaan akun. Frontend `forgot-password` juga memakai
    // pesan generik — keduanya harus sama, jadi pesan tunggal di sini
    // adalah satu-satunya sumber kebenaran.
    await clientService.requestPasswordReset(email);

    res.json({
      success: true,
      message:
        "Jika email terdaftar, link reset password telah dikirim ke email Anda.",
    });
  } catch (err) {
    next(err);
  }
}

export async function confirmReset(req: Request, res: Response, next: NextFunction) {
  try {
    const { token, password } = req.body;

    if (!token || !password) {
      throw ApiError.badRequest("Token dan password baru wajib diisi");
    }

    if (password.length < 8) {
      throw ApiError.badRequest("Password minimal 8 karakter");
    }

    await clientService.resetPassword(token, password);

    res.json({
      success: true,
      message: "Password berhasil diubah. Silakan login dengan password baru.",
    });
  } catch (err) {
    next(err);
  }
}

// ============================================================
// S-CURVE DATA
// ============================================================

export async function getProjectSCurveData(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const { rabId } = req.params;
    const scurveData = await clientService.getProjectSCurve(clientId, rabId);
    res.json({ success: true, data: scurveData });
  } catch (err) {
    next(err);
  }
}

export async function getSectionLevelSCurveData(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const { rabId } = req.params;
    const scurveData = await clientService.getSectionLevelSCurve(clientId, rabId);
    res.json({ success: true, data: scurveData });
  } catch (err) {
    next(err);
  }
}

// ============================================================
// PROJECTS
// ============================================================

export async function getProjects(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const projects = await clientService.getClientProjects(clientId);
    res.json({ success: true, data: projects });
  } catch (err) {
    next(err);
  }
}

export async function getProjectDetails(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const { rabId } = req.params;
    const details = await clientService.getProjectDetails(clientId, rabId);
    res.json({ success: true, data: details });
  } catch (err) {
    next(err);
  }
}

export async function getProjectProgress(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const { rabId } = req.params;
    const progress = await clientService.getProjectProgressData(clientId, rabId);
    res.json({ success: true, data: progress });
  } catch (err) {
    next(err);
  }
}

// ============================================================
// DAILY REPORTS
// ============================================================

export async function getDailyReports(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const { rabId } = req.params;
    const { limit, offset, startDate, endDate } = req.query;

    const reports = await clientService.getProjectDailyReports(clientId, rabId, {
      limit: limit ? parseInt(limit as string) : undefined,
      offset: offset ? parseInt(offset as string) : undefined,
      startDate: startDate ? new Date(startDate as string) : undefined,
      endDate: endDate ? new Date(endDate as string) : undefined,
    });

    res.json({ success: true, data: reports });
  } catch (err) {
    next(err);
  }
}

// ============================================================
// QC RECORDS
// ============================================================

export async function getQCRecords(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const { rabId } = req.params;
    const { limit, offset, result } = req.query;

    const records = await clientService.getProjectQCRecords(clientId, rabId, {
      limit: limit ? parseInt(limit as string) : undefined,
      offset: offset ? parseInt(offset as string) : undefined,
      result: result as string,
    });

    res.json({ success: true, data: records });
  } catch (err) {
    next(err);
  }
}

// ============================================================
// DOCUMENTS
// ============================================================

export async function getDocuments(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const { rabId } = req.params;

    const documents = await clientService.getProjectDocuments(clientId, rabId);
    res.json({ success: true, data: documents });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /client/projects/:rabId/documents/:documentId/download
 * Generates and streams a PDF of the project letter (SPK, Invoice, Kwitansi, BAPP, BAST).
 */
export async function downloadDocument(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const { rabId, documentId } = req.params;

    const { letter } = await clientService.downloadDocument(clientId, rabId, documentId);

    // Dynamically import pdfkit (lazy load)
    const PDFDocument = (await import("pdfkit")).default;
    const doc = new PDFDocument({ margin: 50, size: "A4" });

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${letter.number.replace(/[^a-zA-Z0-9-_]/g, "_")}.pdf"`
    );

    doc.pipe(res);
    doc.fontSize(11);

    // --- Letter Type Header ---
    const typeLabels: Record<string, string> = {
      SPK: "SURAT PERJANJIAN KERJA",
      INVOICE: "INVOICE",
      KWITANSI: "KWITANSI",
      BAPP: "BERITA ACARA PENYELESAIAN PEKERJAAN",
      BAST: "BERITA ACARA SERAH TERIMA",
    };
    doc
      .fontSize(16)
      .font("Helvetica-Bold")
      .text(typeLabels[letter.type] || letter.type, { align: "center" })
      .moveDown(0.5);
    doc
      .fontSize(12)
      .font("Helvetica")
      .text(`Nomor: ${letter.number}`, { align: "center" })
      .moveDown(2);

    // --- Info block ---
    const info = [
      ["Tanggal", fmtDate(letter.letterDate)],
      ["Perihal", letter.subject],
      ["Kepada Yth.", letter.recipientName],
      ...(letter.recipientCompany ? [["Perusahaan", letter.recipientCompany]] : []),
      ...(letter.recipientAddress ? [["Alamat", letter.recipientAddress]] : []),
      ...(letter.attentionTo ? [["UP", letter.attentionTo]] : []),
    ];
    for (const [label, value] of info) {
      doc.font("Helvetica-Bold").text(`${label}: `, { continued: true });
      doc.font("Helvetica").text(value);
    }
    doc.moveDown(1);

    // --- Body ---
    const body = letter.body as Record<string, any>;
    if (letter.type === "SPK" && body.clauses) {
      if (body.opening) {
        doc.text(body.opening, { align: "justify" }).moveDown(1);
      }
      for (const clause of body.clauses) {
        doc.font("Helvetica-Bold").text(clause.title, { underline: false });
        doc.font("Helvetica").text(clause.text, { align: "justify" }).moveDown(0.5);
      }
      if (body.closing) {
        doc.moveDown(1).text(body.closing, { align: "justify" });
      }
    } else if (letter.type === "INVOICE" && body.lines) {
      // Table header
      const tableTop = doc.y;
      doc.font("Helvetica-Bold").text("No", 50, tableTop, { width: 30 });
      doc.text("Uraian", 80, tableTop, { width: 280 });
      doc.text("Jumlah", 370, tableTop, { width: 100, align: "right" });
      doc.moveTo(50, tableTop + 15).lineTo(470, tableTop + 15).stroke();
      let rowY = tableTop + 20;
      body.lines.forEach((line: any, i: number) => {
        doc.font("Helvetica").text(String(i + 1), 50, rowY, { width: 30 });
        doc.text(line.description, 80, rowY, { width: 280 });
        doc.text(fmtCurrency(line.amount), 370, rowY, { width: 100, align: "right" });
        rowY += 18;
      });
      doc.moveTo(50, rowY + 5).lineTo(470, rowY + 5).stroke();
      rowY += 15;
      const taxPctVal = Number(letter.taxPct);
      const amounts: Array<[string, number]> = [
        ["Subtotal", Number(letter.amount)],
        ["Retensi", Number(letter.retentionAmount)],
        [`PPN ${taxPctVal}%`, Number(letter.taxAmount)],
        ["TOTAL", Number(letter.totalAmount)],
      ];
      for (const [label, amount] of amounts) {
        doc.font("Helvetica-Bold").text(label, 290, rowY, { width: 80, align: "right" });
        doc.text(fmtCurrency(amount as number), 370, rowY, { width: 100, align: "right" });
        rowY += 16;
      }
      doc.moveDown(2);
      if (letter.amountInWords) {
        doc.font("Helvetica").text(`Terbilang: ${letter.amountInWords}`, { align: "justify" });
      }
    } else if (letter.type === "KWITANSI") {
      const lines2 = [
        ["Telah terima dari", letter.recipientName],
        ["Jumlah", fmtCurrency(Number(letter.totalAmount))],
        ["Terbilang", letter.amountInWords || ""],
        ["Untuk Pembayaran", letter.subject],
        ...(letter.paidAt ? [["Tgl. Bayar", fmtDate(letter.paidAt)]] : []),
      ];
      for (const [label, value] of lines2) {
        doc.font("Helvetica-Bold").text(`${label}: `, { continued: true });
        doc.font("Helvetica").text(value);
      }
    } else if (body.opening) {
      doc.text(body.opening, { align: "justify" }).moveDown(1);
      if (body.clauses) {
        for (const clause of body.clauses) {
          doc.font("Helvetica-Bold").text(clause.title);
          doc.font("Helvetica").text(clause.text, { align: "justify" }).moveDown(0.5);
        }
      }
      if (body.closing) {
        doc.moveDown(1).text(body.closing, { align: "justify" });
      }
    }

    doc.moveDown(3);

    // --- Signature block ---
    const sigX = 340;
    doc.text("Jakarta, " + fmtDate(letter.letterDate), sigX);
    doc.moveDown(1);
    doc.text(letter.signerName, sigX);
    doc.moveDown(3);
    doc.text("(" + "_".repeat(40) + ")", sigX);
    doc.text(letter.signerTitle, sigX);

    doc.end();
  } catch (err) {
    next(err);
  }
}

// ============================================================
// NOTIFICATIONS
// ============================================================

export async function getNotifications(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const { unreadOnly, limit } = req.query;

    const result = await clientService.getClientNotifications(clientId, {
      unreadOnly: unreadOnly === "true",
      limit: limit ? parseInt(limit as string) : undefined,
    });

    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function markRead(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const { id } = req.params;

    await clientService.markNotificationRead(clientId, id);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

export async function markAllRead(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    await clientService.markAllNotificationsRead(clientId);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

// ============================================================
// RECENT DOCUMENTS
// ============================================================

export async function getRecentDocuments(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const { limit } = req.query;
    const documents = await clientService.getRecentDocuments(clientId, limit ? parseInt(limit as string) : 5);
    res.json({ success: true, data: documents });
  } catch (err) {
    next(err);
  }
}

// ============================================================
// DASHBOARD STATS
// ============================================================

export async function getStats(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const stats = await clientService.getClientDashboardStats(clientId);
    res.json({ success: true, data: stats });
  } catch (err) {
    next(err);
  }
}

// ============================================================
// PROJECT TEAM
// ============================================================

export async function getTeam(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const { rabId } = req.params;
    const team = await clientService.getProjectTeam(clientId, rabId);
    res.json({ success: true, data: team });
  } catch (err) {
    next(err);
  }
}

// ============================================================
// PROJECT MILESTONES
// ============================================================

export async function getMilestones(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const { rabId } = req.params;
    const milestones = await clientService.getProjectMilestones(clientId, rabId);
    res.json({ success: true, data: milestones });
  } catch (err) {
    next(err);
  }
}

// ============================================================
// S-CURVE DATA
// ============================================================

export async function getSCurve(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const { rabId } = req.params;
    const sCurve = await clientService.getProjectSCurve(clientId, rabId);
    res.json({ success: true, data: sCurve });
  } catch (err) {
    next(err);
  }
}

// ============================================================
// PROJECT PHOTOS
// ============================================================

export async function getPhotos(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const { rabId } = req.params;
    const { limit } = req.query;
    const photos = await clientService.getProjectPhotos(clientId, rabId, limit ? parseInt(limit as string) : 20);
    res.json({ success: true, data: photos });
  } catch (err) {
    next(err);
  }
}

// ============================================================
// PASSWORD CHANGE
// ============================================================

export async function changePassword(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      throw ApiError.badRequest("Password saat ini dan password baru wajib diisi");
    }

    const result = await clientService.changeClientPassword(clientId, currentPassword, newPassword);
    res.json({ success: true, message: result.message });
  } catch (err) {
    next(err);
  }
}

// ============================================================
// NOTIFICATION PREFERENCES
// ============================================================

export async function getPreferences(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const preferences = await clientService.getNotificationPreferences(clientId);
    res.json({ success: true, data: preferences });
  } catch (err) {
    next(err);
  }
}

export async function updatePreferences(req: Request, res: Response, next: NextFunction) {
  try {
    const clientId = req.user!.sub;
    const { preferences } = req.body;

    if (!preferences || !Array.isArray(preferences)) {
      throw ApiError.badRequest("Preferensi harus berupa array");
    }

    const result = await clientService.updateNotificationPreferences(clientId, preferences);
    res.json({ success: true, message: result.message });
  } catch (err) {
    next(err);
  }
}
