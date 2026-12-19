import { describe, expect, it } from "vitest";
import { sessionCookieOptions } from "./session-cookie";

const EXPIRES = new Date("2026-03-31T12:00:00Z");

describe("sessionCookieOptions", () => {
  it("is httpOnly, sameSite=lax, path=/ and secure in production", () => {
    expect(sessionCookieOptions({ production: true, expiresAt: EXPIRES })).toEqual({
      httpOnly: true,
      sameSite: "lax",
      secure: true,
      path: "/",
      expires: EXPIRES,
    });
  });

  it("is not secure outside production so http://localhost works", () => {
    expect(sessionCookieOptions({ production: false, expiresAt: EXPIRES })).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      secure: false,
      path: "/",
    });
  });
});
