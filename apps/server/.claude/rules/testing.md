---
paths:
  - '**/*.spec.ts'
  - 'test/**/*.ts'
---

# Testing

- Unit tests live next to the code as `*.spec.ts`. End-to-end tests live in `test/` as `*.e2e-spec.ts`.
- Test cần database đang tạm dừng vì chưa có DB test cô lập; hành vi DB kiểm tra thủ công.
- Use Vitest. Mocks are `vi.fn()` (see AGENTS.md). Match the import style of the file you are editing.
- Test behavior that callers can observe: return values, thrown errors, HTTP status codes and response bodies, and calls to external boundaries. Do not assert on private methods or on the order of internal calls unless that order is the behavior.
- Name each test as a sentence that states the behavior, for example `returns 404 when the user does not exist`.
- Keep one behavior per test. Arrange, act, and assert in that order. Do not add comments to label those phases.
- Mock external boundaries such as databases, HTTP clients, and clocks. Do not mock the unit under test or its own helpers.
- Keep tests independent. Each test sets up its own state. Reset mocks between tests, and do not share mutable fixtures.
- Await every async assertion. Do not leave `.only` or `.skip` in committed code unless the reason is recorded in the test name.
- Cover the failure paths you introduce: invalid input, missing records, and downstream errors.
- Keep end-to-end tests focused on HTTP wiring, validation, and error mapping. Do not turn them into broad suites that repeat unit-level checks.
- A change to behavior needs a test. A change that only moves code does not need a new test, but must keep the existing tests passing.
