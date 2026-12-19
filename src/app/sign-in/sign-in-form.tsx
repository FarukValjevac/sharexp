"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { requestSignInLink } from "@/lib/auth/actions";

/** Email field and submit; errors are shown as text under the field and announced. */
export function SignInForm({ next }: { next: string | null }) {
  const t = useTranslations("SignIn");
  const [state, action, pending] = useActionState(requestSignInLink, null);

  return (
    <form action={action} className="flex flex-col gap-3" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      <label htmlFor="email" className="text-sm font-medium">
        {t("emailLabel")}
      </label>
      <input
        id="email"
        name="email"
        type="email"
        autoComplete="email"
        required
        defaultValue={state?.email}
        aria-invalid={state ? true : undefined}
        aria-describedby={state ? "email-error" : undefined}
        className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive h-9 rounded-md border px-3 text-base outline-none focus-visible:ring-[3px]"
      />
      <p id="email-error" role="alert" className="text-destructive min-h-5 text-sm">
        {state && t(state.error === "limited" ? "errorLimited" : "errorInvalid")}
      </p>
      <Button type="submit" disabled={pending} className="self-start">
        {t("submit")}
      </Button>
    </form>
  );
}
