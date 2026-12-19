import { describe, expect, it } from "vitest";
import { canLeaveGroup, canRemoveMember, type Leaver } from "./leave";

const groupId = "6f1c2a4e-1b2c-4d3e-8f9a-0b1c2d3e4f5a";
const creatorId = "0d4b6a3e-6b1e-4f6c-9a7d-2e3f4a5b6c7d";
const memberId = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";

const creator: Leaver = { group: { id: groupId }, user: { id: creatorId }, role: "creator" };
const member: Leaver = { group: { id: groupId }, user: { id: memberId }, role: "member" };

describe("canLeaveGroup", () => {
  it("lets a member who is not the creator leave", async () => {
    await expect(canLeaveGroup(member)).resolves.toEqual({ allowed: true });
  });

  it("refuses the creator", async () => {
    await expect(canLeaveGroup(creator)).resolves.toEqual({ allowed: false, reason: "creator" });
  });
});

describe("canRemoveMember", () => {
  it("lets the creator remove another member", () => {
    expect(canRemoveMember(creator, memberId)).toBe(true);
  });

  it("refuses the creator removing themselves", () => {
    expect(canRemoveMember(creator, creatorId)).toBe(false);
  });

  it("refuses a member who is not the creator", () => {
    expect(canRemoveMember(member, creatorId)).toBe(false);
    expect(canRemoveMember(member, "1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e")).toBe(false);
    expect(canRemoveMember(member, memberId)).toBe(false);
  });
});
