import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { DevicesCenter } from "./DevicesCenter";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("./actions", () => ({
  deleteWhatsappDeviceAction: vi.fn(),
  deleteSocialAccountAction: vi.fn(),
}));
vi.mock("./WhatsAppPanel", () => ({
  WhatsAppPanel: () => <div>panel-whatsapp</div>,
}));
vi.mock("./SocialAccountsPanel", () => ({
  SocialAccountsPanel: () => <div>panel-publikasi-sosial</div>,
}));
vi.mock("./CredentialsPanel", () => ({
  CredentialsPanel: () => <div>panel-kredensial</div>,
}));
vi.mock("../broadcasts/SenderAccountsPanel", () => ({
  AddConnectionPanel: () => <div>form-koneksi-kanal</div>,
  SenderAccountsPanel: ({ connections }: { connections: Array<{ channel: string }> }) => (
    <div>
      {connections.map((connection) => (
        <span key={connection.channel}>pengirim:{connection.channel}</span>
      ))}
    </div>
  ),
}));
vi.mock("../broadcasts/WhatsAppQrDialog", () => ({
  WhatsAppQrDialog: () => null,
}));
vi.mock("../growth-engine/components/AccountManager", () => ({
  AccountManager: () => <div>panel-akun-radar</div>,
}));
vi.mock("../growth-engine/components/ChannelAccountPanel", () => ({
  ChannelAccountPanel: () => <div>panel-registry-kanal</div>,
}));
vi.mock("@/components/admin/ConfirmDialog", () => ({
  ConfirmDialog: () => null,
  useConfirm: () => ({ ask: vi.fn(), dialogProps: {} }),
}));

const connections = [
  { id: "wa-1", channel: "WHATSAPP", accountKey: "wa-1" },
  { id: "email-1", channel: "EMAIL", accountKey: "email-1" },
] as never;

function renderCenter() {
  return render(
    <DevicesCenter
      credentials={[]}
      slotStatus={[]}
      whatsappConnections={[]}
      socialAccounts={[]}
      automationAccounts={[]}
      channelAccounts={[]}
      connections={connections}
      broadcastSocialAccounts={[]}
    />,
  );
}

describe("DevicesCenter", () => {
  it("memusatkan pengirim tanpa menduplikasi kartu WhatsApp", () => {
    renderCenter();

    expect(screen.getByText("panel-whatsapp")).toBeInTheDocument();
    expect(screen.getByText("pengirim:EMAIL")).toBeInTheDocument();
    expect(screen.queryByText("pengirim:WHATSAPP")).not.toBeInTheDocument();
  });

  it("memuat sosial, radar, registry, dan kredensial dalam satu pusat", async () => {
    const user = userEvent.setup();
    renderCenter();

    await user.click(screen.getByRole("button", { name: /^Media Sosial/ }));
    expect(screen.getByText("panel-publikasi-sosial")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Radar & Scraping/ }));
    expect(screen.getByText("panel-akun-radar")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Registry Kanal/ }));
    expect(screen.getByText("panel-registry-kanal")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Kredensial API/ }));
    expect(screen.getByText("panel-kredensial")).toBeInTheDocument();
  });
});
