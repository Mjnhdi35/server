// PreToolUse hook: refuses a git commit or pull request text that carries an attribution line.
import { readFileSync } from "node:fs";

const ATTRIBUTION = /^\s*(co-authored-by:|generated with)/im;
const WRITES_TEXT = /\bgit\s+commit\b|\bgh\s+pr\s+(create|edit)\b/;

const input = JSON.parse(readFileSync(0, "utf8"));
const command = String(input.tool_input?.command ?? "");

if (WRITES_TEXT.test(command) && ATTRIBUTION.test(command)) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason:
          "Remove the Co-authored-by or Generated with line. Commit messages and pull request text carry no attribution (.claude/rules/git-workflow.md).",
      },
    }),
  );
}
