"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requestSignInLink } from "@/lib/auth/actions";

const ERROR_KEYS = {
  invalid: "errorInvalid",
  limited: "errorLimited",
  limitedEmail: "errorLimitedEmail",
} as const;

/** Email field and submit; errors are shown as text under the field and announced. */
export function SignInForm({ next }: { next: string | null }) {
  const t = useTranslations("SignIn");
  const [state, action, pending] = useActionState(requestSignInLink, null);

  return (
    <form action={action} className="flex w-full flex-col gap-2" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      <label htmlFor="email" className="text-sm font-bold">
        {t("emailLabel")}
      </label>
      <Input
        id="email"
        name="email"
        type="email"
        autoComplete="email"
        required
        defaultValue={state?.email}
        aria-invalid={state ? true : undefined}
        aria-describedby={state ? "email-error" : undefined}
        className="h-11"
      />
      <p id="email-error" role="alert" className="text-destructive min-h-5 text-sm">
        {state && t(ERROR_KEYS[state.error])}
      </p>
      <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto sm:self-start">
        {t("submit")}
      </Button>
    </form>
  );
}
