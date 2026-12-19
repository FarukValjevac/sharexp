import { describe, expect, it } from "vitest";
import { inviteRevokedEntry, joinedEntry, membershipEndedEntry } from "./membership-activity";

const creator = "00000000-0000-4000-8000-000000000001";
const member = "00000000-0000-4000-8000-000000000002";

describe("membership activity entries", () => {
  it("records a join with the joiner as actor and no subject", () => {
    expect(joinedEntry(member)).toEqual({ kind: "joined", actorId: member, subjectId: null });
  });

  it("records a revoked invite with the revoker as actor", () => {
    expect(inviteRevokedEntry(creator)).toEqual({
      kind: "invite_revoked",
      actorId: creator,
      subjectId: null,
    });
  });

  it("records leaving when the member ends their own membership", () => {
    expect(membershipEndedEntry(member, member)).toEqual({
      kind: "left",
      actorId: member,
      subjectId: null,
    });
  });

  it("records a removal with the creator as actor and the removed member as subject", () => {
    expect(membershipEndedEntry(creator, member)).toEqual({
      kind: "removed",
      actorId: creator,
      subjectId: member,
    });
  });
});
