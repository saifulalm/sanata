import type { ComponentProps } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { BroadcastCenter } from "./BroadcastCenter";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("./CampaignComposerPanel", () => ({
  CampaignComposerPanel: () => <div>panel-komposer-kampanye</div>,
}));
vi.mock("./CampaignQueuePanel", () => ({
  CampaignQueuePanel: () => <div>panel-antrean</div>,
}));
vi.mock("./AudiencePanel", () => ({ AudiencePanel: () => <div>panel-audiens</div> }));
vi.mock("./WhatsAppTemplatePanel", () => ({
  WhatsAppTemplatePanel: () => <div>panel-template</div>,
}));
vi.mock("./BroadcastOssStackPanel", () => ({
  BroadcastOssStackPanel: () => <div>panel-oss</div>,
}));
vi.mock("./SenderAccountsPanel", () => ({
  AddConnectionPanel: () => null,
  SenderAccountsPanel: () => <div>panel-pengirim-lama</div>,
}));
vi.mock("./WhatsAppQrDialog", () => ({ WhatsAppQrDialog: () => null }));

const overview = {
  summary: { activeChannels: 0, enabledConnections: 0, consentedContacts: 0 },
  campaigns: [],
  contacts: [],
  connections: [],
};

describe("BroadcastCenter", () => {
  it("membuka Kampanye dan tidak lagi menyediakan tab Perangkat", () => {
    const props = { overview, templates: [], socialAccounts: [] } as unknown as ComponentProps<typeof BroadcastCenter>;
    render(<BroadcastCenter {...props} />);

    expect(screen.getByText("panel-komposer-kampanye")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Perangkat" })).not.toBeInTheDocument();
    expect(screen.queryByText("panel-pengirim-lama")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Antrean" })).toBeInTheDocument();
  });
});
