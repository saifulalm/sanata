import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { GrowthEngineCenter } from "./GrowthEngineCenter";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("@/lib/growthEngineSocket", () => ({
  useGrowthEngineSocket: () => ({ isConnected: false }),
}));
vi.mock("@/lib/growthEngineClient", () => ({
  getAutomationAccounts: vi.fn(),
  getBroadcastLogs: vi.fn(),
  getCampaigns: vi.fn(),
  getLeads: vi.fn(),
  getTrends: vi.fn(),
}));
vi.mock("./components/AccountManager", () => ({
  AccountManager: () => <div>panel-akun-lama</div>,
}));
vi.mock("./components/ChannelAccountPanel", () => ({
  ChannelAccountPanel: () => <div>panel-registry-lama</div>,
}));
vi.mock("./components/CampaignCenter", () => ({ CampaignCenter: () => <div>panel-kampanye-growth</div> }));
vi.mock("./components/CampaignForm", () => ({ CampaignForm: () => null }));
vi.mock("./components/ProjectWatchPanel", () => ({ ProjectWatchPanel: () => <div>panel-pantau-proyek</div> }));
vi.mock("./components/RadarScrapeForm", () => ({ RadarScrapeForm: () => <div>form-radar</div> }));
vi.mock("./components/RadarTables", () => ({
  LeadsTable: () => <div>tabel-prospek</div>,
  TrendsTable: () => <div>tabel-tren</div>,
}));

describe("GrowthEngineCenter", () => {
  it("mempertahankan radar tetapi memindahkan manajemen akun", () => {
    render(
      <GrowthEngineCenter
        initialAccounts={[]}
        initialTrends={[]}
        initialLeads={[]}
        initialCampaigns={[]}
        initialLogs={[]}
        initialMetrics={null}
        projectWatches={[]}
        projectSignals={[]}
        projectStatuses={[]}
      />,
    );

    expect(screen.getByText("form-radar")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Akun" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Akun Terpadu" })).not.toBeInTheDocument();
    expect(screen.queryByText("panel-akun-lama")).not.toBeInTheDocument();
    expect(screen.queryByText("panel-registry-lama")).not.toBeInTheDocument();
  });
});
