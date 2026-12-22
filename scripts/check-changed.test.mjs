import assert from "node:assert/strict";
import { test } from "node:test";
import { affectedApps } from "./check-changed.mjs";

const apps = [
  { name: "server", dir: "apps/server", libs: ["libs/validation"] },
  { name: "web", dir: "apps/web", libs: ["libs/tsconfig"] },
];

const cases = [
  ["a server source file", ["apps/server/src/main.ts"], ["server"]],
  ["a web source file", ["apps/web/src/app/page.tsx"], ["web"]],
  ["documents only", ["docs/a.md", "apps/server/docs/b.md"], []],
  ["agent configuration only", [".claude/x.json", "apps/web/.claude/y.js"], []],
  ["a library one app uses", ["libs/validation/src/index.ts"], ["server"]],
  ["the lockfile", ["pnpm-lock.yaml"], ["server", "web"]],
  [
    "the shared lint configuration",
    ["libs/eslint-config/src/index.ts"],
    ["server", "web"],
  ],
  ["a deleted server file", ["apps/server/src/gone.ts"], ["server"]],
];

for (const [name, files, expected] of cases) {
  test(`${name} affects ${expected.join(" and ") || "no app"}`, () => {
    assert.deepEqual(affectedApps(files, apps), expected);
  });
}
