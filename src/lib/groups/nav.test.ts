import { describe, expect, it } from "vitest";
import { activeGroupNavItem, groupNavItems } from "./nav";

const id = "5f0c6a52-1d2e-4c5b-9a1f-0b8f2d3e4c5a";
const group = `/groups/${id}`;

describe("groupNavItems", () => {
  it("links overview, expenses, activity and the settle-up section of the group page", () => {
    expect(groupNavItems(id)).toEqual([
      { key: "overview", href: group },
      { key: "expenses", href: `${group}/expenses` },
      { key: "activity", href: `${group}/activity` },
      { key: "settle", href: `${group}#settle-up` },
    ]);
  });
});

describe("activeGroupNavItem", () => {
  it("marks the overview on the group page", () => {
    expect(activeGroupNavItem(group, id)).toBe("overview");
    expect(activeGroupNavItem(`${group}/`, id)).toBe("overview");
  });

  it("marks expenses on the list, the search and every expense page", () => {
    expect(activeGroupNavItem(`${group}/expenses`, id)).toBe("expenses");
    expect(activeGroupNavItem(`${group}/expenses/new`, id)).toBe("expenses");
    expect(activeGroupNavItem(`${group}/expenses/abc/edit`, id)).toBe("expenses");
  });

  it("marks activity and settle up on their pages", () => {
    expect(activeGroupNavItem(`${group}/activity`, id)).toBe("activity");
    expect(activeGroupNavItem(`${group}/settle`, id)).toBe("settle");
  });

  it("marks nothing on other group pages and outside the group", () => {
    expect(activeGroupNavItem(`${group}/payments/new`, id)).toBeNull();
    expect(activeGroupNavItem(`${group}/leave`, id)).toBeNull();
    expect(activeGroupNavItem(`${group}/expensesx`, id)).toBeNull();
    expect(activeGroupNavItem("/groups/other/expenses", id)).toBeNull();
    expect(activeGroupNavItem("/", id)).toBeNull();
  });

  it("matches a group id in any letter case", () => {
    expect(activeGroupNavItem(`/groups/${id.toUpperCase()}/activity`, id)).toBe("activity");
  });
});
