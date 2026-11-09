import type { Metadata } from "next";
import { Star, Percent, Calendar, Tag, Users } from "lucide-react";
import {
  PageHeader,
  Panel,
  Badge,
  EmptyState,
} from "@/components/admin/ui";
import { requireAdminRole } from "@/lib/adminApi";
import { getMarketingOffers } from "@/lib/marketing";
import { formatDate, formatRupiah } from "@/lib/format";
import { DeleteRowButton } from "../components/MarketingActions";
import { deleteMarketingOfferAction } from "../actions";
import { OfferForm } from "./OfferForm";

export const metadata: Metadata = { title: "Penawaran Marketing" };

const DISCOUNT_LABEL: Record<string, string> = {
  PERCENTAGE: "Persentase",
  FIXED_AMOUNT: "Nominal",
  FREE_SERVICE: "Gratis Item",
  BUNDLE: "Paket",
};

const STATUS_TONE: Record<string, "success" | "warning" | "neutral" | "danger"> = {
  ACTIVE: "success",
  DRAFT: "neutral",
  PAUSED: "warning",
  EXPIRED: "danger",
};

export default async function OffersPage() {
  await requireAdminRole("ADMIN", "EDITOR");

  const res = await getMarketingOffers({ page: 1, limit: 100 }).catch(() => null);
  const offers = res?.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Marketing"
        title="Penawaran"
        description="Promo dan diskon yang bisa dipakai pada materi kampanye"
      />

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Panel
          title="Daftar Penawaran"
          description={res ? `${offers.length} penawaran` : undefined}
        >
          {offers.length === 0 ? (
            <EmptyState
              icon={<Star size={22} />}
              title="Belum ada penawaran"
              description="Buat promo untuk disisipkan ke materi kampanye."
            />
          ) : (
            <div className="space-y-3">
              {offers.map((offer) => {
                const value = Number(offer.discountValue ?? 0);
                const isPercent = offer.discountType === "PERCENTAGE";
                return (
                  <article
                    key={offer.id}
                    className="rounded-xl border border-white/[0.07] p-4 transition hover:border-desert-400/20"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-medium text-charcoal-100">
                            {offer.title}
                          </h3>
                          <Badge tone={STATUS_TONE[offer.status] ?? "neutral"}>
                            {offer.status}
                          </Badge>
                          {offer.offerCode && (
                            <Badge tone="info">
                              <Tag size={11} />
                              {offer.offerCode}
                            </Badge>
                          )}
                        </div>
                        <p className="mt-1 line-clamp-2 text-sm text-charcoal-400">
                          {offer.description}
                        </p>
                      </div>
                      <DeleteRowButton
                        id={offer.id}
                        label={`Hapus penawaran ${offer.title}`}
                        action={deleteMarketingOfferAction}
                      />
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-charcoal-500">
                      <span className="inline-flex items-center gap-1.5 text-desert-300">
                        <Percent size={13} />
                        {isPercent ? `${value}%` : formatRupiah(value)}
                        <span className="text-charcoal-500">
                          · {DISCOUNT_LABEL[offer.discountType] ?? offer.discountType}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar size={13} />
                        {offer.validFrom ? formatDate(offer.validFrom) : "—"} →{" "}
                        {offer.validUntil ? formatDate(offer.validUntil) : "—"}
                      </span>
                      {offer.minimumOrder && (
                        <span className="inline-flex items-center gap-1.5">
                          <Users size={13} /> Min. {formatRupiah(Number(offer.minimumOrder))}
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </Panel>

        <Panel title="Penawaran Baru">
          <OfferForm />
        </Panel>
      </div>
    </div>
  );
}
