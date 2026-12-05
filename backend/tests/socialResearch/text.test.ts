/**
 * Test regresi untuk sanitasi teks riset.
 *
 * Bug yang dicegah (2026-12-01): teks media sosial dipotong per code unit
 * UTF-16 sehingga pasangan emoji pecah → PostgreSQL menolak INSERT dengan
 * "unexpected end of hex escape" dan satu topik bermasalah menggagalkan
 * seluruh permintaan.
 */

import { describe, expect, it } from "vitest";

import {
  bersihkanDanPotong,
  potongTeks,
  punyaLoneSurrogate,
  sanitizeTeks,
} from "@/services/socialResearch/text";

describe("riset — sanitasi teks", () => {
  it("memotong per code point sehingga emoji tidak terpotong", () => {
    const text = "abc\u{1F600}def";
    const result = potongTeks(text, 5);

    expect(result).toContain("\u{1F600}");
    expect(punyaLoneSurrogate(result)).toBe(false);
  });

  it("menambahkan elipsis saat dipotong", () => {
    expect(potongTeks("abcdefghij", 5)).toBe("abcd…");
  });

  it("tidak mengubah teks yang lebih pendek dari batas", () => {
    expect(potongTeks("abc", 10)).toBe("abc");
  });

  it("mengganti lone surrogate dari sumber data", () => {
    const bad = `halo ${String.fromCharCode(0xd83d)}dunia`;
    expect(punyaLoneSurrogate(bad)).toBe(true);

    const cleaned = sanitizeTeks(bad);
    expect(punyaLoneSurrogate(cleaned)).toBe(false);
    expect(cleaned).toContain("halo");
    expect(cleaned).toContain("dunia");
  });

  it("menjaga string valid tetap utuh", () => {
    const ok = "Pembangunan \u{1F600} LOVO";
    expect(sanitizeTeks(ok)).toBe(ok);
  });

  it("membersihkan sekaligus memotong dalam satu langkah", () => {
    const bad = `x${String.fromCharCode(0xd83e)}` + "y".repeat(50);
    const result = bersihkanDanPotong(bad, 10);

    expect(result).not.toBeNull();
    expect(punyaLoneSurrogate(result!)).toBe(false);
    expect(result!.length).toBeLessThanOrEqual(10);
  });

  it("mengembalikan null untuk input null", () => {
    expect(bersihkanDanPotong(null, 10)).toBeNull();
  });
});
