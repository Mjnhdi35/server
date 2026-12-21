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
      "auth|authentication|authoriz\\w*|login|sign[- ]?in|sign[- ]?up|jwt|token|refresh|api[- ]?key|permission|role|rbac|guard|policy|đăng nhập|xác thực|phân quyền",
    ),
  },
  {
    skill: "apps/server:nestjs-data",
    pattern: words(
      "migration|migrations|knex|repository|database|db|schema|query|transaction|mysql|table|column|registry|cơ sở dữ liệu|bảng|cột",
    ),
  },
  {
    skill: "apps/server:nestjs-feature",
    pattern: words(
      "endpoint|endpoints|controller|route|api|dto|validation|validate|request|response|status code|sse|versioning|backend",
    ),
  },
  {
    skill: "apps/server:nestjs-testing",
    pattern: words(
      "test|tests|testing|spec|e2e|vitest|supertest|mock|mocks|coverage",
    ),
  },
  {
    skill: "apps/server:nestjs-production",
    pattern: words(
      "production|deploy|deployment|health|readiness|logging|logs?|observ\\w*|config|configuration|env|environment|throttl\\w*|rate limit\\w*|shutdown|openapi|swagger",
    ),
  },
  {
    skill: "apps/web:shadcn",
    pattern: words(
      "frontend|front[- ]end|web|ui|page|screen|component|form|layout|style|css|tailwind|shadcn|next\\.?js|react|giao diện|trang|màn hình",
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
