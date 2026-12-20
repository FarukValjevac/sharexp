/** The sections of a group's navigation, in the order they show. */
export type GroupNavKey = "overview" | "expenses" | "activity" | "settle";

export type GroupNavItem = { key: GroupNavKey; href: string };

/** Overview, expenses, activity and settle up; settle up is a section of the group page, not a page. */
export function groupNavItems(groupId: string): GroupNavItem[] {
  const base = `/groups/${groupId}`;
  return [
    { key: "overview", href: base },
    { key: "expenses", href: `${base}/expenses` },
    { key: "activity", href: `${base}/activity` },
    { key: "settle", href: `${base}#settle-up` },
  ];
}

/**
 * The item to mark with `aria-current="page"` for `pathname`: the group page is the overview, every
 * page under `expenses` is expenses, the settle-up confirm page is settle up. Other group pages
 * (payments, leaving, removing a member) mark nothing.
 */
export function activeGroupNavItem(pathname: string, groupId: string): GroupNavKey | null {
  const base = `/groups/${groupId}`.toLowerCase();
  const path = pathname.toLowerCase().replace(/\/+$/, "");
  if (path === base) return "overview";
  if (!path.startsWith(`${base}/`)) return null;
  const section = path.slice(base.length + 1).split("/")[0];
  if (section === "expenses") return "expenses";
  if (section === "activity") return "activity";
  if (section === "settle") return "settle";
  return null;
}
