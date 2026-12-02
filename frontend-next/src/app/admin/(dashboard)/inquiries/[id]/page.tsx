import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAdminRole, AdminApiError } from "@/lib/adminApi";
import { getAdminInquiry } from "@/lib/adminResources";
import { InquiryDetailClient } from "./InquiryDetailClient";

export const metadata: Metadata = { title: "Detail Pesan" };

interface Props {
  params: Promise<{ id: string }>;
}

export default async function InquiryDetailPage({ params }: Props) {
  await requireAdminRole("ADMIN", "EDITOR");

  const { id } = await params;

  let inquiry: Awaited<ReturnType<typeof getAdminInquiry>>;
  try {
    inquiry = await getAdminInquiry(id);
  } catch (err) {
    // Inquiry tak ada = 404 yang wajar. Galat lain (backend mati, token
    // kedaluwarsa) dibiarkan naik ke error boundary supaya admin melihat
    // "Gagal memuat halaman" beserta kode digestnya.
    if (err instanceof AdminApiError && err.status === 404) notFound();
    throw err;
  }

  return <InquiryDetailClient inquiry={inquiry} />;
}
