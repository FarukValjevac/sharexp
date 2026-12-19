/** All leaf keys of a nested messages object as sorted dotted paths, e.g. "Home.title". */
export function messageKeys(messages: object, prefix = ""): string[] {
  return Object.entries(messages)
    .flatMap(([key, value]) =>
      value !== null && typeof value === "object"
        ? messageKeys(value as object, `${prefix}${key}.`)
        : [`${prefix}${key}`],
    )
    .sort();
}
