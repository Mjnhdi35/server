import 'reflect-metadata';
import { createAppContainer } from './app/container.js';
import { loadEnv } from './config/load-env.js';
import { healthRouter } from './health/health.routes.js';
import { createHttpApp } from './http/app.js';

const env = await loadEnv();
const container = createAppContainer(env);
const services = container.cradle;

await services.store.subscribe();
const app = createHttpApp({
  routers: [
    healthRouter({ knex: services.knex, redis: services.redisService }),
  ],
  rateLimits: services.rateLimits,
});

const server = app.listen(env.PORT);

async function shutdown(): Promise<void> {
  server.close();
  await services.store.close();
  await container.dispose();
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void shutdown().then(
      () => process.exit(0),
      (error: unknown) => {
        console.error(error);
        process.exit(1);
      },
    );
  });
}
