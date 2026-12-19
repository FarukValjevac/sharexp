/** Cookie that carries the session token; the database only knows its hash. */
export const SESSION_COOKIE = "sharexp_session";

export type SessionCookieOptions = {
  httpOnly: true;
  sameSite: "lax";
  secure: boolean;
  path: "/";
  expires: Date;
};

/** httpOnly, sameSite=lax, path=/, secure in production, expiring with the session. */
export function sessionCookieOptions(opts: {
  production: boolean;
  expiresAt: Date;
}): SessionCookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: opts.production,
    path: "/",
    expires: opts.expiresAt,
  };
}
