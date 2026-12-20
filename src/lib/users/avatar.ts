/** The avatar colours of the theme (`--avatar-1` to `--avatar-6` in `globals.css`). */
export const AVATAR_COLOURS = [1, 2, 3, 4, 5, 6] as const;

export type AvatarColour = (typeof AVATAR_COLOURS)[number];

/**
 * Up to two letters for a user's avatar, from the label the app shows for them (`displayUser`): for an
 * email the part before the `@`, split at `.`, `_`, `-` and `+` ("anna.meier@…" → "AM", "david@…" →
 * "DA"); for any other label its first two words ("Deleted member" → "DM"). "?" when nothing is left.
 */
export function initials(label: string): string {
  const name = label.includes("@") ? label.slice(0, label.indexOf("@")) : label;
  const parts = name
    .split(/[\s._+-]+/u)
    .filter((part) => part.length > 0)
    .map((part) => Array.from(part));
  const [first, second] = parts;
  if (!first) return "?";
  const letters = second ? [first[0], second[0]] : first.slice(0, 2);
  return letters.join("").toLocaleUpperCase();
}

/** A colour that stays the same for a user id on every page (FNV-1a hash of the id). */
export function avatarColour(userId: string): AvatarColour {
  let hash = 0x811c9dc5;
  for (let i = 0; i < userId.length; i++) {
    hash ^= userId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return ((hash % AVATAR_COLOURS.length) + 1) as AvatarColour;
}
