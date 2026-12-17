import { Redis } from 'ioredis';

const redisUrl = process.env.REDIS_URL;
if (!redisUrl) {
  console.error('REDIS_URL is not set');
  process.exit(1);
}

const redis = new Redis(redisUrl);
let cursor = '0';
let removed = 0;
do {
  const [next, keys] = await redis.scan(
    cursor,
    'MATCH',
    'throttle:*',
    'COUNT',
    500,
  );
  cursor = next;
  if (keys.length > 0) {
    removed += await redis.del(...keys);
  }
} while (cursor !== '0');
await redis.quit();
console.log(`Removed ${removed} throttle keys`);
