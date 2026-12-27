import type { ComponentProps } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { SocialMediaCenter } from "./SocialMediaCenter";

vi.mock("@/lib/socialClient", () => ({
  createSocialAccount: vi.fn(),
  deleteSocialAccount: vi.fn(),
  getSocialAccounts: vi.fn(),
  getSocialPosts: vi.fn(),
  loginSocialAccount: vi.fn(),
  logoutSocialAccount: vi.fn(),
  publishSocialPost: vi.fn(),
  scrapeSocialUrl: vi.fn(),
  syncSocialAccount: vi.fn(),
  updateSocialAccount: vi.fn(),
}));
vi.mock("./SocialScrapePanel", () => ({ SocialScrapePanel: () => null }));
vi.mock("@/components/admin/ResponsiveTable", () => ({
  ResponsiveTable: ({ ariaLabel }: { ariaLabel: string }) => <div>{ariaLabel}</div>,
}));

const account = {
  id: "social-1",
  platform: "INSTAGRAM",
  username: "sanata",
  sessionStatus: "CONNECTED",
  isEnabled: true,
};

describe("SocialMediaCenter", () => {
  it("menyisakan publikasi dan mengarahkan pengelolaan ke Konektivitas", async () => {
    const user = userEvent.setup();
    const props = {
      platforms: [],
      initialAccounts: [account],
      initialPosts: [],
      accountsMeta: null,
      postsMeta: null,
    } as unknown as ComponentProps<typeof SocialMediaCenter>;
    render(<SocialMediaCenter {...props} />);

    expect(screen.getByRole("link", { name: "Kelola Konektivitas" })).toHaveAttribute(
      "href",
      "/admin/devices",
    );
    expect(screen.queryByRole("button", { name: /Tambah Akun/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Akun Terdaftar")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Login" })).not.toBeInTheDocument();

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Akun publikasi" }),
      "social-1",
    );
    expect(screen.getByText("Publish ke @sanata")).toBeInTheDocument();
  });
});
