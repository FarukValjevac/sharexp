import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { type CurrentUser, getCurrentUser } from "@/lib/auth/session";
import { listGroupsFor } from "@/lib/groups/queries";
import { APP_NAME } from "@/lib/site";

export default async function HomePage() {
  const [t, user] = await Promise.all([getTranslations("Home"), getCurrentUser()]);
  return (
    <main className="flex flex-1 flex-col justify-center gap-3 pb-24">
      <h1 className="text-4xl font-semibold tracking-tight">{APP_NAME}</h1>
      <p className="text-lg">{t("tagline")}</p>
      {user ? (
        <MyGroups user={user} />
      ) : (
        <div className="flex flex-col items-start gap-3">
          <p className="text-muted-foreground">{t("signInInvite")}</p>
          <Button asChild>
            <Link href="/sign-in">{t("signIn")}</Link>
          </Button>
        </div>
      )}
    </main>
  );
}

async function MyGroups({ user }: { user: CurrentUser }) {
  const [t, groups] = await Promise.all([getTranslations("Home"), listGroupsFor(user.id)]);
  return (
    <section aria-labelledby="your-groups" className="mt-6 flex flex-col items-start gap-3">
      <h2 id="your-groups" className="text-xl font-semibold">
        {t("yourGroups")}
      </h2>
      {groups.length === 0 ? (
        <p className="text-muted-foreground">{t("noGroups")}</p>
      ) : (
        <ul className="flex w-full flex-col gap-2">
          {groups.map((group) => (
            <li key={group.id}>
              <Link
                href={`/groups/${group.id}`}
                className="hover:bg-accent focus-visible:ring-ring/50 flex items-center justify-between gap-4 rounded-md border px-4 py-3 outline-none focus-visible:ring-[3px]"
              >
                <span className="font-medium break-words">{group.name}</span>
                <span className="text-muted-foreground text-sm">{group.currency}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Button asChild>
        <Link href="/groups/new">{t("newGroup")}</Link>
      </Button>
    </section>
  );
}
