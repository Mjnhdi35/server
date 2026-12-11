# Coding standards

## Comments

Write code that explains itself through names, structure, and types. Add a comment only when the code cannot show the reason on its own.

Write a comment only to explain:

- WHY a non-obvious decision was made.
- A business constraint or external requirement that the code does not show.
- A security consideration.
- A technical behavior that is not obvious, such as a library quirk or an ordering requirement.

Do not write comments that:

- Restate what the code does, such as `// increment counter` above `counter++`.
- Describe a function, variable, or control flow that is already clear from its name.
- Repeat a type signature in prose.
- Add JSDoc to every function. Add JSDoc only to a public API whose contract is not obvious from its signature.
- Mark work to be done later. Do not add `TODO`, `FIXME`, or `HACK`. Finish the implementation, or record the follow-up in an issue.
- Stand in for a better name or a smaller function.

When you find a useless comment in code you are already changing, remove it.

## Naming and structure

- Name functions after what they return or do, and variables after what they hold. Avoid abbreviations except widely known ones such as `id`, `url`, and `dto`.
- Use early returns to reduce nesting. Keep functions short enough to read without scrolling. Split a function when it does two jobs, not when it is merely long.
- Do not duplicate logic. Extract a shared function only after the same logic appears in two or more places, and only when the extraction is simpler than the duplication.
- Do not create an abstraction, interface, or base class before a second implementation or a concrete need exists.

## Separation of concerns

- Controllers translate HTTP into calls to services and back. They do not contain business rules or database queries.
- Services contain business logic. They depend on abstractions for infrastructure, such as repositories or API clients, injected through the constructor.
- Infrastructure code (database access, external HTTP clients, queues, file storage) lives in its own provider, separate from business rules.
- Pure logic, such as calculations and mapping, stays in plain functions that need no framework to test.

## NestJS

- Follow the module layout already in the repository and the conventions in AGENTS.md. Create a new module for each feature area, not for each class.
- Inject dependencies through the constructor. Do not instantiate services with `new` inside application code.
- Do not create a module, service, or provider that has no caller yet.
- Validate every external input at the boundary: request bodies, parameters, query strings, headers, and environment variables. Services receive validated, typed data.
- Report errors with Nest's `HttpException` subclasses or with domain errors mapped by an exception filter. Use one error response shape for the whole application.
- Do not return internal error messages, stack traces, or database details to clients. Log them on the server.
- Fail fast on invalid configuration at startup. Do not fall back silently to a default for a required secret or endpoint.

## Security

- Never commit secrets, tokens, or credentials. Read them from the environment.
- Never log passwords, tokens, personal data, or full request bodies that may contain them.
- Treat every value from a request, a file, or an external service as untrusted until it has been validated.
