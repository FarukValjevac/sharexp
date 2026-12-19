import { expect } from "@playwright/test";

// Mailpit web UI and HTTP API (docker-compose.yml, port MAIL_UI_PORT); the app sends to its SMTP port.
const mailpitUrl = (process.env.MAILPIT_URL || "http://localhost:8025").replace(/\/+$/, "");

type MessageSummary = { ID: string; Created: string };

async function mailpit(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(`${mailpitUrl}/api/v1${path}`, init);
  if (!response.ok) {
    throw new Error(`Mailpit ${init?.method ?? "GET"} ${path} answered ${response.status}`);
  }
  return response;
}

const toQuery = (email: string) => new URLSearchParams({ query: `to:"${email}"` }).toString();

/** Messages sent to `email`, newest first. */
async function messagesTo(email: string): Promise<MessageSummary[]> {
  const body = (await (await mailpit(`/search?${toQuery(email)}`)).json()) as {
    messages: MessageSummary[];
  };
  return body.messages.toSorted((a, b) => Date.parse(b.Created) - Date.parse(a.Created));
}

/** The first http(s) link in a plain-text mail body without a sentence's closing punctuation, or undefined. */
export function firstLink(text: string): string | undefined {
  return text.match(/https?:\/\/[^\s<>"')\]]+/)?.[0].replace(/[.,;:!?]+$/, "");
}

/**
 * Waits until a mail to `email` has arrived and returns the first link in the newest one.
 * Use a unique address per test so parallel runs never read each other's mail.
 */
export async function latestLinkFor(email: string, timeout = 10_000): Promise<string> {
  let link: string | undefined;
  await expect
    .poll(
      async () => {
        const [latest] = await messagesTo(email);
        if (!latest) return undefined;
        const message = (await (await mailpit(`/message/${latest.ID}`)).json()) as {
          Text: string;
        };
        link = firstLink(message.Text);
        return link;
      },
      { message: `no mail with a link arrived for ${email}`, timeout },
    )
    .toBeDefined();
  return link as string;
}

/** Deletes every mail sent to `email`, so the next `latestLinkFor` only sees new ones. */
export async function deleteMessagesFor(email: string): Promise<void> {
  await mailpit(`/search?${toQuery(email)}`, { method: "DELETE" });
}
