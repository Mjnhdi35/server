---
paths:
  - 'src/**/*.ts'
  - 'test/**/*.ts'
---

# Node.js 26

- The runtime is Node.js 26 LTS only (see `.nvmrc` and `engines` in `package.json`). Do not add code paths, polyfills, or dependencies for older Node.js versions.
- Use built-in APIs before adding a package:
  - `fetch` for HTTP clients, with `AbortSignal.timeout()` for every outbound call.
  - `structuredClone` for deep copies.
  - `node:`-prefixed imports for built-in modules, such as `node:crypto` and `node:fs/promises`.
  - `import.meta.dirname` and `import.meta.filename` instead of `__dirname` and `__filename`.
- Never block the event loop in request handling or background work:
  - Use the promise-based APIs (`node:fs/promises`, `node:crypto` async functions), not the `*Sync` variants.
  - Move CPU-heavy work such as large hashing or parsing to a worker thread or a queue.
- Handle every promise. Await it, return it, or attach a rejection handler. Lint rule `typescript/no-floating-promises` enforces this.
- Make long-running or external operations cancellable and time-bounded with `AbortSignal`. Pass the signal down to the call that does the work.
- Release resources you acquire: clear timers and intervals, close streams, database pools, and servers. In NestJS, do this in `onModuleDestroy` or `onApplicationShutdown`, not at module load.
- For independent async work, use `Promise.all` when one failure should fail the whole operation, and `Promise.allSettled` when partial results are acceptable. Bound concurrency when fanning out over a large collection.
- Do not add a dependency for something a built-in API already does well. Check the Node.js API first.
