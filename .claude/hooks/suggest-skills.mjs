#!/usr/bin/env node
// Suggests project skills for a prompt. Runs on UserPromptSubmit; it must never block a prompt, so any failure exits 0 silently.

const RULES = [
  {
    skill: 'nestjs-auth',
    pattern: /\b(auth|authentication|authoriz\w*|login|sign[- ]?in|sign[- ]?up|jwt|token|refresh|api[- ]?key|permission|role|rbac|guard|policy|đăng nhập|xác thực|phân quyền)\b/i,
  },
  {
    skill: 'nestjs-data',
    pattern: /\b(entity|entities|migration|migrations|typeorm|drizzle|repository|database|schema|query|transaction|mysql|table|column)\b/i,
  },
  {
    skill: 'nestjs-feature',
    pattern: /\b(endpoint|endpoints|controller|route|api|dto|validation|validate|request|response|status code|sse|versioning)\b/i,
  },
  {
    skill: 'nestjs-testing',
    pattern: /\b(test|tests|testing|spec|e2e|vitest|supertest|mock|mocks|coverage)\b/i,
  },
  {
    skill: 'nestjs-production',
    pattern: /\b(production|deploy|deployment|health|readiness|logging|logs?|observ\w*|config|configuration|env|environment|throttl\w*|rate limit\w*|shutdown|openapi|swagger)\b/i,
  },
];

async function readPrompt() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  return typeof input.prompt === 'string' ? input.prompt : '';
}

try {
  const prompt = await readPrompt();
  const matched = RULES.filter((rule) => rule.pattern.test(prompt)).map((rule) => rule.skill);
  if (matched.length > 0) {
    const names = matched.map((name) => `"${name}"`).join(', ');
    const additionalContext = `This request matches the project skill(s) ${names}. Invoke the relevant skill with the Skill tool before writing code or answering.`;
    process.stdout.write(
      JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext } }),
    );
  }
} catch {
  // Fail open: a broken suggestion must not block the user's prompt.
}
