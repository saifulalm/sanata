import type { Metadata } from "next";
import Link from "next/link";
import {
  Search,
  Users,
  Plus,
  Upload,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  PageHeader,
  Panel,
  Badge,
  btn,
  EmptyState,
  TableWrap,
  Th,
  Td,
  Tr,
} from "@/components/admin/ui";
import { requireAdminRole } from "@/lib/adminApi";
import { getMarketingContacts } from "@/lib/marketing";
import { formatDate } from "@/lib/format";
import { ContactRowActions } from "../components/MarketingActions";
import { deleteMarketingContactAction } from "../actions";
import { ContactForm, ContactImportForm } from "./ContactForms";

export const metadata: Metadata = { title: "Kontak Marketing" };

export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; q?: string }>;
}) {
  await requireAdminRole("ADMIN", "EDITOR");
  const params = await searchParams;
  const page = Number(params.page) || 1;

  const res = await getMarketingContacts({
    page,
    limit: 25,
    search: params.q,
  }).catch(() => null);

  const contacts = res?.data ?? [];
  const meta = res?.pagination;

  const buildHref = (nextPage: number) => {
    const qs = new URLSearchParams();
    if (nextPage > 1) qs.set("page", String(nextPage));
    if (params.q) qs.set("q", params.q);
    const suffix = qs.toString();
    return suffix ? `/admin/marketing/contacts?${suffix}` : "/admin/marketing/contacts";
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Marketing"
        title="Kontak"
        description="Basis prospek untuk kampanye WhatsApp, email, dan media sosial"
      />

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Panel
          title="Daftar Kontak"
          description={meta ? `${meta.total} kontak terdaftar` : undefined}
        >
          <form method="get" className="mb-4 flex items-center gap-3">
            <div className="relative flex-1">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-charcoal-500"
              />
              <input
                type="text"
                name="q"
                defaultValue={params.q ?? ""}
                placeholder="Cari nama, email, atau telepon..."
                className="w-full rounded-xl border border-white/10 bg-charcoal-900/80 py-2.5 pl-10 pr-3.5 text-sm text-charcoal-100 placeholder:text-charcoal-500 focus:border-desert-400/40 focus:outline-none focus:ring-2 focus:ring-desert-400/10"
              />
            </div>
            <button
              type="submit"
              className="rounded-full border border-white/10 bg-charcoal-700/60 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-100 transition hover:bg-charcoal-700"
            >
              Cari
            </button>
          </form>

          {contacts.length === 0 ? (
            <EmptyState
              icon={<Users size={22} />}
              title={params.q ? "Kontak tidak ditemukan" : "Belum ada kontak"}
              description={
                params.q
                  ? "Coba kata kunci lain."
                  : "Tambahkan kontak satu per satu atau impor dari CSV."
              }
            />
          ) : (
            <TableWrap>
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr>
                    <Th>Kontak</Th>
                    <Th>Kontakpreferensi</Th>
                    <Th>Tag</Th>
                    <Th>Status</Th>
                    <Th>Ditambahkan</Th>
                    <Th className="text-right">Aksi</Th>
                  </tr>
                </thead>
                <tbody>
                  {contacts.map((contact) => (
                    <Tr key={contact.id}>
                      <Td>
                        <p className="font-medium text-charcoal-100">
                          {contact.name}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-charcoal-500">
                          {contact.email ?? contact.phone ?? "—"}
                        </p>
                      </Td>
                      <Td className="text-xs text-charcoal-400">
                        {contact.preferredChannel ?? "—"}
                      </Td>
                      <Td>
                        <div className="flex flex-wrap gap-1">
                          {contact.tags.length === 0 ? (
                            <span className="text-xs text-charcoal-500">—</span>
                          ) : (
                            contact.tags.map((tag) => (
                              <Badge key={tag} tone="neutral">
                                {tag}
                              </Badge>
                            ))
                          )}
                        </div>
                      </Td>
                      <Td>
                        <Badge
                          tone={
                            contact.status === "ACTIVE" ? "success" : "neutral"
                          }
                        >
                          {contact.consentMarketing ? "Subscribed" : contact.status}
                        </Badge>
                      </Td>
                      <Td className="text-xs text-charcoal-500">
                        {formatDate(contact.createdAt)}
                      </Td>
                      <Td>
                        <ContactRowActions
                          contactId={contact.id}
                          phone={contact.phone}
                          email={contact.email}
                          onDelete={deleteMarketingContactAction}
                        />
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          )}

          {meta && meta.totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between text-xs text-charcoal-400">
              <span>
                Halaman {meta.page} dari {meta.totalPages} · {meta.total} kontak
              </span>
              <div className="flex items-center gap-2">
                <Link
                  href={buildHref(Math.max(1, page - 1))}
                  aria-disabled={page <= 1}
                  className={`inline-flex items-center gap-1 rounded-full border border-white/10 px-3 py-1.5 transition ${
                    page <= 1
                      ? "pointer-events-none opacity-40"
                      : "text-charcoal-200 hover:border-desert-400/30 hover:text-desert-300"
                  }`}
                >
                  <ChevronLeft size={14} /> Sebelumnya
                </Link>
                <Link
                  href={buildHref(Math.min(meta.totalPages, page + 1))}
                  aria-disabled={page >= meta.totalPages}
                  className={`inline-flex items-center gap-1 rounded-full border border-white/10 px-3 py-1.5 transition ${
                    page >= meta.totalPages
                      ? "pointer-events-none opacity-40"
                      : "text-charcoal-200 hover:border-desert-400/30 hover:text-desert-300"
                  }`}
                >
                  Berikutnya <ChevronRight size={14} />
                </Link>
              </div>
            </div>
          )}
        </Panel>

        <div className="space-y-6">
          <Panel title="Tambah Kontak" description="Satu per satu">
            <ContactForm />
          </Panel>

          <Panel title="Impor Massal" description="Dari CSV">
            <ContactImportForm />
          </Panel>
        </div>
      </div>
    </div>
  );
}
