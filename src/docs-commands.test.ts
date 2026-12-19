import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(import.meta.dirname, "..");
// `.claude/skills` is a link to `skills/`; read the real folder.
const skillPath = "skills/sharexp-stack";
const skillDir = join(root, skillPath);

/** Docs an agent or developer copies commands from: the project skill (with references), AGENTS.md, README.md. */
const docs = [
  ...readdirSync(skillDir, { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".md"))
    .map((file) => join(skillPath, file)),
  "AGENTS.md",
  "README.md",
];

/** Script names used as `npm run <script>` in a text. */
function npmRunScripts(text: string): string[] {
  return [...text.matchAll(/npm run ([\w:.-]+)/g)].map(([, script]) => script ?? "");
}

const scripts = Object.keys(
  (JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { scripts: object }).scripts,
);

describe("npmRunScripts", () => {
  it("finds every script name, with colons and after flags", () => {
    expect(
      npmRunScripts("`npm run db:up`, then npm run test:e2e and `npm run start -- -p 3001`"),
    ).toEqual(["db:up", "test:e2e", "start"]);
  });

  it("ignores other npm commands", () => {
    expect(npmRunScripts("npm ci, npm test, npx vitest run")).toEqual([]);
  });
});

describe("documented commands", () => {
  it("reads the skill, AGENTS.md and README.md", () => {
    expect(docs).toContain("skills/sharexp-stack/SKILL.md");
    expect(docs).toEqual(expect.arrayContaining(["AGENTS.md", "README.md"]));
  });

  it.each(docs)("every `npm run <script>` in %s exists in package.json", (doc) => {
    const named = npmRunScripts(readFileSync(join(root, doc), "utf8"));
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter((script) => !scripts.includes(script))).toEqual([]);
  });
});
