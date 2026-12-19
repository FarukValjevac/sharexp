import { describe, expect, it } from "vitest";
import { displayUser } from "./display";

describe("displayUser", () => {
  it("shows the email of an account", () => {
    expect(displayUser("ana@example.test", "Deleted member")).toBe("ana@example.test");
  });

  it("shows the label for a deleted account", () => {
    expect(displayUser(null, "Deleted member")).toBe("Deleted member");
    expect(displayUser(null, "Gelöschtes Mitglied")).toBe("Gelöschtes Mitglied");
  });
});
