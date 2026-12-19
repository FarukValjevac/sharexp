import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // AGENTS.md is ours (see "Traps" in AGENTS.md); stop `next dev` from writing its managed blocks into it.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

// Reads src/i18n/request.ts: locale from the NEXT_LOCALE cookie, no locale in the URL.
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
