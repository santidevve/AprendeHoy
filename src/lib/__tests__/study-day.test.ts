import { describe, expect, it } from "vitest";
import {
  DEFAULT_STUDY_TIMEZONE,
  getZonedDateDaysAgo,
  getZonedDayStartIso,
  getZonedDayString,
  normalizeTimeZone,
  shiftIsoDate,
} from "@/lib/studyDay";

describe("Study day helpers (time zone aware)", () => {
  it("keeps the same UTC day near midnight for UTC time zones", () => {
    // 2026-12-22T23:30:00Z is still Dec 22 in UTC but already Dec 22 late
    // evening in Caracas (UTC-4 => 19:30) and Dec 23 in Tokyo (UTC+9).
    const instant = new Date("2026-12-22T23:30:00Z");
    expect(getZonedDayString("UTC", instant)).toBe("2026-12-22");
    expect(getZonedDayString("America/Caracas", instant)).toBe("2026-12-22");
    expect(getZonedDayString("Asia/Tokyo", instant)).toBe("2026-12-23");
  });

  it("rolls the study day over at local midnight, not UTC midnight", () => {
    // 2026-12-23T02:00:00Z is 22:00 on Dec 22 in Caracas: still "yesterday".
    const instant = new Date("2026-12-23T02:00:00Z");
    expect(getZonedDayString("UTC", instant)).toBe("2026-12-23");
    expect(getZonedDayString("America/Caracas", instant)).toBe("2026-12-22");
  });

  it("defaults to the student's time zone when none is set", () => {
    expect(normalizeTimeZone(undefined)).toBe(DEFAULT_STUDY_TIMEZONE);
    expect(normalizeTimeZone("")).toBe(DEFAULT_STUDY_TIMEZONE);
    expect(normalizeTimeZone("Mars/Olympus")).toBe(DEFAULT_STUDY_TIMEZONE);
    expect(normalizeTimeZone(" Europe/Madrid ")).toBe("Europe/Madrid");
  });

  it("shifts ISO calendar dates without crossing month boundaries wrongly", () => {
    expect(shiftIsoDate("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftIsoDate("2026-01-01", -1)).toBe("2025-12-31");
    expect(shiftIsoDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(getZonedDateDaysAgo(6, "UTC", new Date("2026-12-22T12:00:00Z"))).toBe(
      "2026-12-16"
    );
  });

  it("computes the local-midnight instant for timestamp ranges", () => {
    // Caracas (UTC-4, no DST): local midnight Dec 16 == 04:00 UTC Dec 16.
    const startIso = getZonedDayStartIso(
      6,
      "America/Caracas",
      new Date("2026-12-22T12:00:00Z")
    );
    expect(startIso).toBe("2026-12-16T04:00:00.000Z");

    // Tokyo (UTC+9): local midnight Dec 16 == 15:00 UTC Dec 15.
    const tokyoStart = getZonedDayStartIso(
      6,
      "Asia/Tokyo",
      new Date("2026-12-22T12:00:00Z")
    );
    expect(tokyoStart).toBe("2026-12-15T15:00:00.000Z");
  });
});
