import type { Metadata } from "next";
import { requireAdminRole } from "@/lib/adminApi";
import { getSocialAccounts, getSocialPlatforms, getSocialPosts } from "@/lib/socialApi";
import { SocialMediaCenter } from "./SocialMediaCenter";

export const metadata: Metadata = { title: "Media Sosial" };

export default async function SocialMediaPage() {
  await requireAdminRole("ADMIN", "EDITOR");

  // Kegagalan pemuatan data tidak boleh membuat halaman kosong total —
  // panel tetap tampil dengan pesan error dan tombol muat ulang.
  const [platforms, accounts, posts] = await Promise.all([
    getSocialPlatforms().catch(() => []),
    getSocialAccounts({ limit: 50 }).catch(() => ({ data: [], meta: null })),
    getSocialPosts({ limit: 50 }).catch(() => ({ data: [], meta: null })),
  ]);

  return (
    <SocialMediaCenter
      platforms={platforms}
      initialAccounts={accounts.data}
      initialPosts={posts.data}
      accountsMeta={accounts.meta}
      postsMeta={posts.meta}
    />
  );
}
