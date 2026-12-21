#!/usr/bin/env node
// Suggests project skills for a prompt. Runs on UserPromptSubmit; it must never block a prompt, so any failure exits 0 silently.

// \b treats letters such as "đ" as non-word characters, so word edges are matched by Unicode letter.
const words = (alternatives) =>
  new RegExp(`(?<![\\p{L}\\p{N}_])(${alternatives})(?![\\p{L}\\p{N}_])`, "iu");

// Skills live with their app (apps/<app>/.claude/skills) and are listed as "apps/<app>:<skill>".
const RULES = [
  {
    skill: "apps/server:nestjs-auth",
    pattern: words(
      "auth|authentication|authoriz\\w*|login|sign[- ]?in|sign[- ]?up|jwt|refresh token|api[- ]?key|permission|rbac|policy|đăng nhập|xác thực|phân quyền",
    ),
  },
  {
    skill: "apps/server:nestjs-data",
    pattern: words(
      "migration|migrations|knex|mysql|repository|transaction|cơ sở dữ liệu",
    ),
  },
  {
    skill: "apps/server:nestjs-feature",
    pattern: words(
      "endpoint|endpoints|controller|controllers|route|routes|dto|sse|versioning|status code",
    ),
  },
  {
    skill: "apps/server:nestjs-testing",
    pattern: words("test|tests|testing|spec|e2e|vitest|supertest|mock|mocks"),
  },
  {
    skill: "apps/server:nestjs-production",
    pattern: words(
      "production|deploy|deployment|readiness|shutdown|openapi|swagger|throttler|rate limit\\w*",
    ),
  },
  {
    skill: "apps/server:write-server-code",
    pattern: words(
      "refactor|refactoring|implement|implementation|viết code|sửa code|thêm tính năng|viết mã|sửa mã",
    ),
  },
  {
    skill: "apps/web:shadcn",
    pattern: words(
      "frontend|front[- ]end|next\\.?js|react|shadcn|tailwind|css|component|giao diện|màn hình|trang web|trang chủ",
    ),
  },
  {
    skill: "apps/web:migrate-radix-to-base",
    pattern: words("radix|base[- ]?ui"),
  },
];

async function readPrompt() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  return typeof input.prompt === "string" ? input.prompt : "";
}

try {
  const prompt = await readPrompt();
  const matched = RULES.filter((rule) => rule.pattern.test(prompt)).map(
    (rule) => rule.skill,
  );
  if (matched.length > 0) {
    const names = matched.map((name) => `"${name}"`).join(", ");
    const additionalContext = `This request matches the project skill(s) ${names}. Pick the app the task belongs to (see the root CLAUDE.md), work in that folder, and invoke only that app's skills with the Skill tool before writing code or answering.`;
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "UserPromptSubmit",
          additionalContext,
        },
      }),
    );
  }
} catch {
  // Fail open: a broken suggestion must not block the user's prompt.
}
