import type { Metadata } from "next";
import { requireAdminRole } from "@/lib/adminApi";
import { getSocialAccounts, getSocialPosts } from "@/lib/socialApi";
import { SocialMediaCenter } from "./SocialMediaCenter";

export const metadata: Metadata = { title: "Publikasi Sosial" };

export default async function SocialMediaPage() {
  await requireAdminRole("ADMIN", "EDITOR");

  // Akun hanya menjadi tujuan publikasi; pengelolaannya ada di Konektivitas.
  const [accounts, posts] = await Promise.all([
    getSocialAccounts({ limit: 50 }).catch(() => ({ data: [], meta: null })),
    getSocialPosts({ limit: 50 }).catch(() => ({ data: [], meta: null })),
  ]);

  return (
    <SocialMediaCenter
      initialAccounts={accounts.data}
      initialPosts={posts.data}
      postsMeta={posts.meta}
    />
  );
}
