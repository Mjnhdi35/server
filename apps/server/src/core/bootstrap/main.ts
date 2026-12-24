import { loadEnv } from '../../config/load-env.js';
import { createCore } from '../container.js';

const core = createCore(await loadEnv());
try {
  const operations = await core.cradle.bootstrapService.run();
  console.log(
    operations === 0
      ? 'Registry is up to date'
      : `Registry bootstrapped: ${operations} operations`,
  );
} finally {
  await core.dispose();
}
