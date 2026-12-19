import { describe, expect, it, vi } from "vitest";

const set = vi.fn();
vi.mock("next/headers", () => ({ cookies: async () => ({ set }) }));

const { setLocale } = await import("./actions");

describe("setLocale", () => {
  it("stores a supported locale in the cookie", async () => {
    await setLocale("de");
    expect(set).toHaveBeenCalledWith("NEXT_LOCALE", "de", expect.objectContaining({ path: "/" }));
  });

  it("rejects an unsupported locale with a fixed message that does not echo the input", async () => {
    const error = await setLocale("<script>evil</script>").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe("Unsupported locale");
    expect((error as Error).message).not.toContain("evil");
  });
});
