
import { buildApp } from './app.js';
import { migrate, pool } from './db.js';
import { config } from './config.js';

async function main() {
  await migrate();
  const app = await buildApp();
  await app.listen({ port: config.port, host: '0.0.0.0' });
  async function shutdown() {
    await app.close();
    await pool.end();
  }
  process.on('SIGINT', () => { void shutdown(); });
  process.on('SIGTERM', () => { void shutdown(); });
}
main().catch(error => {
  console.error('WebChatBot could not start:', error);
  process.exitCode = 1;
});
