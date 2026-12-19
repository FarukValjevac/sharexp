export const APP_NAME = "sharexp";

/** Browser tab title: "<page> · sharexp", or just "sharexp" without a page. */
export function pageTitle(page?: string): string {
  const name = page?.trim();
  return name ? `${name} · ${APP_NAME}` : APP_NAME;
}
