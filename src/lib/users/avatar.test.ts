import { describe, expect, it } from "vitest";
import { AVATAR_COLOURS, avatarColour, initials } from "./avatar";

describe("initials", () => {
  it("takes the first letters of two name parts of an email", () => {
    expect(initials("anna.meier@example.com")).toBe("AM");
    expect(initials("ben_kraus@example.com")).toBe("BK");
    expect(initials("clara-wolf+trip@example.com")).toBe("CW");
  });

  it("takes the first two letters of a single-part email", () => {
    expect(initials("david@example.com")).toBe("DA");
  });

  it("takes the first letters of the first two words of a label", () => {
    expect(initials("Deleted member")).toBe("DM");
    expect(initials("Gelöschtes Mitglied")).toBe("GM");
  });

  it("keeps letters outside ASCII whole and upper-cases them", () => {
    expect(initials("élise.ølsen@example.com")).toBe("ÉØ");
    expect(initials("😀x@example.com")).toBe("😀X");
  });

  it("falls back to a question mark for an empty label", () => {
    expect(initials("")).toBe("?");
    expect(initials("  ")).toBe("?");
    expect(initials("@example.com")).toBe("?");
  });
});

describe("avatarColour", () => {
  it("is stable for the same user id", () => {
    const id = "5f0c6a52-1d2e-4c5b-9a1f-0b8f2d3e4c5a";
    expect(avatarColour(id)).toBe(avatarColour(id));
  });

  it("is one of the palette colours", () => {
    for (const id of ["a", "b", "c", "", "0b8f2d3e-0000-4000-8000-000000000000"]) {
      expect(AVATAR_COLOURS).toContain(avatarColour(id));
    }
  });

  it("spreads ids over every colour", () => {
    const seen = new Set<number>();
    for (let i = 0; i < 200; i++)
      seen.add(avatarColour(`00000000-0000-4000-8000-${String(i).padStart(12, "0")}`));
    expect(seen.size).toBe(AVATAR_COLOURS.length);
  });
});
