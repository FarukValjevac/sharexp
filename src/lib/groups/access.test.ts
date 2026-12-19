import { describe, expect, it } from "vitest";
import { decideMembership, isGroupId } from "./access";

const alice = "0b6d3c1e-4f5a-4b6c-8d7e-9f0a1b2c3d4e";
const bob = "1c7e4d2f-5a6b-4c7d-9e8f-0a1b2c3d4e5f";

describe("isGroupId", () => {
  it("accepts a uuid", () => {
    expect(isGroupId(alice)).toBe(true);
    expect(isGroupId(alice.toUpperCase())).toBe(true);
  });

  it("rejects anything else", () => {
    for (const value of ["", "123", "not-a-uuid", `${alice}x`, ` ${alice}`, undefined, null, 1]) {
      expect(isGroupId(value)).toBe(false);
    }
  });
});

describe("decideMembership", () => {
  it("refuses an unknown group", () => {
    expect(decideMembership(alice, undefined)).toBeNull();
  });

  it("refuses a user who is not a member", () => {
    expect(decideMembership(bob, { createdBy: alice, memberUserId: null })).toBeNull();
  });

  it("refuses a membership row of another user", () => {
    expect(decideMembership(bob, { createdBy: alice, memberUserId: alice })).toBeNull();
  });

  it("refuses the creator once they are no longer a member", () => {
    expect(decideMembership(alice, { createdBy: alice, memberUserId: null })).toBeNull();
  });

  it("marks the creator", () => {
    expect(decideMembership(alice, { createdBy: alice, memberUserId: alice })).toBe("creator");
  });

  it("lets other members in as members", () => {
    expect(decideMembership(bob, { createdBy: alice, memberUserId: bob })).toBe("member");
  });
});
