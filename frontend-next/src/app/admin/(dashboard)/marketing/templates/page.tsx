import type { Metadata } from "next";
import { FileText, Megaphone } from "lucide-react";
import {
  PageHeader,
  Panel,
  Badge,
  EmptyState,
} from "@/components/admin/ui";
import { requireAdminRole } from "@/lib/adminApi";
import { getMarketingTemplates } from "@/lib/marketing";
import {
  MARKETING_CHANNELS,
  marketingChannelLabel,
  type MarketingChannelKey,
} from "@/lib/marketingChannels";
import { formatDate } from "@/lib/format";
import { DeleteRowButton } from "../components/MarketingActions";
import { deleteMarketingTemplateAction } from "../actions";
import { TemplateForm } from "./TemplateForm";

export const metadata: Metadata = { title: "Template Pesan" };

function ChannelIcon({ channel }: { channel: string }) {
  const meta = MARKETING_CHANNELS[channel as MarketingChannelKey];
  const Icon = meta?.icon ?? Megaphone;
  return <Icon size={14} />;
}

export default async function TemplatesPage() {
  await requireAdminRole("ADMIN", "EDITOR");

  const res = await getMarketingTemplates({ page: 1, limit: 100 }).catch(() => null);
  const templates = res?.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Marketing"
        title="Template Pesan"
        description="Siapkan sekali, pakai berulang untuk semua kampanye"
      />

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Panel
          title="Daftar Template"
          description={res ? `${templates.length} template` : undefined}
        >
          {templates.length === 0 ? (
            <EmptyState
              icon={<FileText size={22} />}
              title="Belum ada template"
              description="Buat template pesan agar kampanye berikutnya bisa dikirim lebih cepat."
            />
          ) : (
            <div className="space-y-3">
              {templates.map((template) => (
                <article
                  key={template.id}
                  className="rounded-xl border border-white/[0.07] p-4 transition hover:border-desert-400/20"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-medium text-charcoal-100">
                          {template.name}
                        </h3>
                        <Badge tone="neutral">
                          <ChannelIcon channel={template.type} />
                          {marketingChannelLabel(template.type)}
                        </Badge>
                        {template.category && (
                          <Badge tone="info">{template.category}</Badge>
                        )}
                      </div>
                      {template.subject && (
                        <p className="mt-1 text-xs text-charcoal-400">
                          {template.subject}
                        </p>
                      )}
                    </div>
                    <DeleteRowButton
                      id={template.id}
                      label={`Hapus template ${template.name}`}
                      action={deleteMarketingTemplateAction}
                    />
                  </div>
                  <p className="mt-3 line-clamp-3 whitespace-pre-wrap text-sm leading-6 text-charcoal-300">
                    {template.content}
                  </p>
                  <p className="mt-2 text-[11px] text-charcoal-500">
                    Diperbarui {formatDate(template.updatedAt)}
                  </p>
                </article>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Template Baru">
          <TemplateForm />
        </Panel>
      </div>
    </div>
  );
}
