import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

// Membersihkan DOM antar test supaya query tidak menemukan elemen leftovers.
afterEach(() => {
  cleanup();
});
