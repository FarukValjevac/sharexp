import type { ReactNode } from "react";
import { GroupNav } from "@/components/group-nav";
import { requireMembership } from "@/lib/groups/membership";

type Props = { children: ReactNode; params: Promise<{ id: string }> };

/** Every group page gets the group navigation; only members get past `requireMembership`. */
export default async function GroupLayout({ children, params }: Props) {
  const { group } = await requireMembership((await params).id);
  return (
    <>
      <GroupNav groupId={group.id} />
      {children}
    </>
  );
}
