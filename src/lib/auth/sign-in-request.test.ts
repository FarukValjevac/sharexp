import { describe, expect, it, vi } from "vitest";
import type { RateLimitDecision } from "./rate-limit";
import { requestSignIn, verifyLink, type SignInRequestDeps } from "./sign-in-request";

const TOKEN = "a".repeat(43);

function fakeDeps(decision: RateLimitDecision = { allowed: true }) {
  return {
    recordLoginRequest: vi.fn(async () => decision),
    createLoginToken: vi.fn(async () => TOKEN),
    sendLink: vi.fn(async () => {}),
    baseUrl: "https://sharexp.example",
  } satisfies SignInRequestDeps;
}

describe("requestSignIn", () => {
  it("mails a verify link for the normalised email and keeps next for the token", async () => {
    const deps = fakeDeps();

    const result = await requestSignIn(
      { email: "  Ana@Example.TEST ", next: "/groups/1", ip: "203.0.113.7" },
      deps,
    );

    expect(result).toEqual({ status: "sent" });
    expect(deps.recordLoginRequest).toHaveBeenCalledWith("ana@example.test", "203.0.113.7");
    expect(deps.createLoginToken).toHaveBeenCalledWith("ana@example.test", "/groups/1");
    expect(deps.sendLink).toHaveBeenCalledWith(
      "ana@example.test",
      `https://sharexp.example/sign-in/verify?token=${TOKEN}`,
    );
  });

  it("answers the same for any valid address, as it never looks up accounts", async () => {
    const known = await requestSignIn(
      { email: "known@example.test", next: null, ip: "x" },
      fakeDeps(),
    );
    const unknown = await requestSignIn(
      { email: "nobody@example.test", next: null, ip: "x" },
      fakeDeps(),
    );

    expect(known).toEqual(unknown);
  });

  it.each([undefined, "", "not-an-email", 42])(
    "refuses %j without counting or mailing",
    async (email) => {
      const deps = fakeDeps();

      expect(await requestSignIn({ email, next: null, ip: "x" }, deps)).toEqual({
        status: "invalid",
      });
      expect(deps.recordLoginRequest).not.toHaveBeenCalled();
      expect(deps.sendLink).not.toHaveBeenCalled();
    },
  );

  it.each(["email", "ip"] as const)(
    "over the %s limit creates no token and sends no mail",
    async (reason) => {
      const deps = fakeDeps({ allowed: false, reason });

      expect(await requestSignIn({ email: "a@example.test", next: null, ip: "x" }, deps)).toEqual({
        status: "limited",
      });
      expect(deps.createLoginToken).not.toHaveBeenCalled();
      expect(deps.sendLink).not.toHaveBeenCalled();
    },
  );
});

describe("verifyLink", () => {
  it("points at the confirm page, not at an action that signs in on GET", () => {
    expect(verifyLink("http://localhost:3000", TOKEN)).toBe(
      `http://localhost:3000/sign-in/verify?token=${TOKEN}`,
    );
  });
});
