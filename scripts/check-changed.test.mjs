import assert from "node:assert/strict";
import { test } from "node:test";
import { affectedApps } from "./check-changed.mjs";

const apps = [
  {
    name: "server",
    dir: "apps/server",
    shared: [
      "libs/validation",
      "tooling/eslint-config",
      "tooling/prettier-config",
    ],
  },
  { name: "web", dir: "apps/web", shared: ["tooling/tsconfig"] },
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
    ["tooling/eslint-config/src/index.ts"],
    ["server", "web"],
  ],
  [
    "the shared Prettier configuration of the server",
    ["tooling/prettier-config/server.mjs"],
    ["server", "web"],
  ],
  [
    "the shared TypeScript configuration of the web",
    ["tooling/tsconfig/nextjs.json"],
    ["server", "web"],
  ],
  ["a deleted server file", ["apps/server/src/gone.ts"], ["server"]],
];

for (const [name, files, expected] of cases) {
  test(`${name} affects ${expected.join(" and ") || "no app"}`, () => {
    assert.deepEqual(affectedApps(files, apps), expected);
  });
}
