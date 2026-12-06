import { describe, it, expect } from "vitest";
import { matchRundownForTimestamp } from "@/lib/domain/rundown";
import { isReservedSlug, computeDefaultSlaDeadline } from "@/lib/domain/project-rules";
import { buildCaptionWithVendors } from "@/lib/domain/caption";

describe("domain rules", () => {
  const rundowns = [
    { id: "r1", title: "Morning Prep", start_time: "06:00:00", end_time: "09:00:00", sort_order: 1 },
    { id: "r2", title: "Afterparty", start_time: "22:00:00", end_time: "01:30:00", sort_order: 2 },
  ];

  it("matches normal time window using project timezone", () => {
    const recorded = new Date("2026-12-10T00:30:00Z"); // 07:30 WIB
    expect(matchRundownForTimestamp(recorded, "Asia/Jakarta", rundowns)).toBe("r1");
  });

  it("matches cross-midnight window after 00:00 local time", () => {
    const recorded = new Date("2026-12-10T17:45:00Z"); // 00:45 WIB
    expect(matchRundownForTimestamp(recorded, "Asia/Jakarta", rundowns)).toBe("r2");
  });

  it("returns null when timestamp falls outside all windows", () => {
    const recorded = new Date("2026-12-10T05:00:00Z"); // 12:00 WIB
    expect(matchRundownForTimestamp(recorded, "Asia/Jakarta", rundowns)).toBeNull();
  });

  it("rejects reserved Next.js top-level slugs", () => {
    expect(isReservedSlug("dashboard")).toBe(true);
    expect(isReservedSlug("api")).toBe(true);
    expect(isReservedSlug("andi-sinta-wedding")).toBe(false);
  });

  it("computes SLA deadline as event_date 23:59:59 local + 24 hours", () => {
    const sla = computeDefaultSlaDeadline("2026-12-10", "Asia/Jakarta");
    expect(sla.toISOString()).toBe("2026-12-11T16:59:59.000Z");
  });

  it("appends vendor IG/TikTok credits without duplicating existing tags", () => {
    const out = buildCaptionWithVendors("Golden hour vows @mua_rani", [
      { role: "MUA", vendor_name: "Rani", instagram_handle: "@mua_rani", tiktok_handle: null },
      { role: "Venue", vendor_name: "Glasshouse", instagram_handle: "glasshouse.id", tiktok_handle: "@glasshouse.tt" },
    ]);
    expect(out.match(/@mua_rani/g)?.length).toBe(1);
    expect(out).toContain("Venue: @glasshouse.id (TikTok: @glasshouse.tt)");
  });
});
