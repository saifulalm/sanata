import { describe, it, expect } from "vitest";
import { allowedRolesForPath } from "@/lib/adminRoleGuards";

describe("allowedRolesForPath", () => {
  it("halaman khusus admin hanya boleh untuk ADMIN", () => {
    expect(allowedRolesForPath("/admin/users")).toEqual(["ADMIN"]);
    expect(allowedRolesForPath("/admin/roles")).toEqual(["ADMIN"]);
    expect(allowedRolesForPath("/admin/audit-log")).toEqual(["ADMIN"]);
  });

  it("halaman umum boleh untuk admin dan editor", () => {
    expect(allowedRolesForPath("/admin/rab")).toEqual(["ADMIN", "EDITOR"]);
    expect(allowedRolesForPath("/admin/workforce/workers")).toEqual(["ADMIN", "EDITOR"]);
  });

  it("halaman cash advance boleh untuk admin dan editor", () => {
    expect(allowedRolesForPath("/admin/cash-advances")).toEqual(["ADMIN", "EDITOR"]);
  });

  it("path tak terdaftar default ke ADMIN", () => {
    expect(allowedRolesForPath("/admin/fitur-baru-yang-belum-ada")).toEqual(["ADMIN"]);
  });

  it("prefix terpanjang menang", () => {
    expect(allowedRolesForPath("/admin/users/abc")).toEqual(["ADMIN"]);
  });
});
