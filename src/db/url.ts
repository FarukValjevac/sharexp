/** Local Docker Compose database (see docker-compose.yml); override with DATABASE_URL. */
export const DEFAULT_DATABASE_URL = "postgres://sharexp:sharexp@localhost:5433/sharexp";

export function databaseUrl(env: Record<string, string | undefined> = process.env): string {
  return env.DATABASE_URL || DEFAULT_DATABASE_URL;
}
