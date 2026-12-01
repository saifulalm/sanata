import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ProjectWatchPanel } from "./ProjectWatchPanel";
import type {
  ProjectSignalView,
  ProjectSourceOutcome,
  ProjectWatchRecord,
} from "@/lib/projectMonitorResources";

const watches: ProjectWatchRecord[] = [
  {
    id: "w1",
    name: "Bangun Rumah Jawa",
    keyword: "bangun rumah",
    tags: ["bangunrumah", "rumah"],
    instagramHandles: ["sudutsipil"],
    isActive: true,
    cronExpression: "17 6 * * *",
    timezone: "Asia/Jakarta",
    lastRunAt: "2026-12-01T06:17:00.000Z",
    lastStatus: "SUCCESS",
    lastMessage: "3 signal baru, 2 prospek baru",
    lastSignalCount: 3,
    nextRunAt: "2026-12-02T06:17:00.000Z",
    createdAt: "2026-11-30T00:00:00.000Z",
    updatedAt: "2026-12-01T06:17:00.000Z",
  },
];

const signals: ProjectSignalView[] = [
  {
    id: "s1",
    watchId: "w1",
    platform: "THREADS",
    username: "sarhid17",
    displayName: "Sarif Hidayat",
    profileUrl: "https://www.threads.net/@sarhid17",
    evidenceText: "Budget bangun rumah sekitar 350 juta, tanah sudah tersedia",
    evidenceChannel: "POST",
    evidenceUrl: "https://www.threads.net/@sarhid17/post/DgMLempEiaq",
    publishedAt: "2026-11-26T03:50:29.000Z",
    role: "PEMILIK_PROYEK",
    intentScore: 80,
    intentLabel: "HOT_LEAD",
    locationText: "sleman",
    whatsapp: "6281234567890",
    email: null,
    notes: "Peran: PEMILIK_PROYEK | Skor: 80",
    leadProfileId: "lead1",
    lastSeenAt: "2026-12-01T06:17:00.000Z",
    createdAt: "2026-12-01T06:17:00.000Z",
    updatedAt: "2026-12-01T06:17:00.000Z",
  },
];

const statuses: ProjectSourceOutcome[] = [
  {
    label: "Threads #bangunrumah",
    platform: "THREADS",
    status: "OK",
    itemCount: 12,
  },
  {
    label: "Instagram (profil & komentar)",
    platform: "INSTAGRAM",
    status: "BELUM_DIJALANKAN",
    itemCount: 0,
    message: "Sumber ini belum pernah dijalankan.",
  },
  {
    label: "Facebook (pencarian & grup)",
    platform: "FACEBOOK",
    status: "TIDAK_DIIZINKAN",
    itemCount: 0,
    message: "robots.txt facebook.com melarang pengambilan otomatis.",
  },
];

describe("ProjectWatchPanel", () => {
  it(" menampilkan nama pantauan", () => {
    render(
      <ProjectWatchPanel
        initialWatches={watches}
        initialSignals={signals}
        initialStatuses={statuses}
      />
    );
    expect(screen.getByText("Bangun Rumah Jawa")).toBeTruthy();
  });

  it(" menampilkan signal beserta perannya", () => {
    render(
      <ProjectWatchPanel
        initialWatches={watches}
        initialSignals={signals}
        initialStatuses={statuses}
      />
    );
    expect(screen.getByText("@sarhid17")).toBeTruthy();
    expect(screen.getByText("Pemilik Proyek")).toBeTruthy();
  });

  it(" menampilkan sumber yang diblokir beserta alasannya", () => {
    render(
      <ProjectWatchPanel
        initialWatches={watches}
        initialSignals={signals}
        initialStatuses={statuses}
      />
    );
    expect(screen.getByText(/Tidak Diizinkan/)).toBeTruthy();
    // Alasan penolakan tampil — admin tahu kenapa sumber tak dipakai,
    // bukan sekadar melihat "0 item".
    expect(screen.getAllByText(/robots.txt/).length).toBeGreaterThan(0);
  });

  it(" menampilkan sumber AKTIF beserta jumlah itemnya", () => {
    render(
      <ProjectWatchPanel
        initialWatches={watches}
        initialSignals={signals}
        initialStatuses={statuses}
      />
    );
    // Spec §10.2: kartu per sumber — sumber yang hidup wajib tampil
    // dengan jumlah itemnya, bukan hanya sumber yang diblokir.
    expect(screen.getByText("Threads #bangunrumah")).toBeTruthy();
    expect(screen.getByText("12 item")).toBeTruthy();
  });

  it(" membedakan sumber yang belum pernah dijalankan dari sumber mati", () => {
    render(
      <ProjectWatchPanel
        initialWatches={watches}
        initialSignals={signals}
        initialStatuses={statuses}
      />
    );
    // "Belum Dijalankan" tak boleh tampil sebagai "Gagal" — admin akan
    // mencari masalah yang tak ada.
    expect(screen.getByText("Belum Dijalankan")).toBeTruthy();
    expect(screen.queryByText("Gagal")).toBeNull();
  });

  it(" menampilkan pesan kosong saat tak ada signal", () => {
    render(
      <ProjectWatchPanel
        initialWatches={watches}
        initialSignals={[]}
        initialStatuses={statuses}
      />
    );
    expect(screen.getByText(/Belum ada signal/)).toBeTruthy();
  });

  it(" menampilkan tombol Jadikan Prospek hanya untuk signal tanpa prospek", () => {
    render(
      <ProjectWatchPanel
        initialWatches={watches}
        initialSignals={[
          ...signals,
          {
            ...signals[0],
            id: "s2",
            username: "komentator",
            role: "KOMENTATOR",
            intentLabel: "GENERAL_DISCUSSION",
            intentScore: 25,
            leadProfileId: null,
          },
        ]}
        initialStatuses={statuses}
      />
    );
    // Signal yang sudah jadi prospek tak punya tombol aksi.
    expect(screen.getAllByText("Prospek").length).toBe(1);
    expect(screen.getByText("Jadikan Prospek")).toBeTruthy();
  });
});
