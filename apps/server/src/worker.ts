
import { migrate, pool } from './db.js';
import { enqueueDueFeeds, workerTick } from './jobs.js';

async function main() {
  await migrate();
  console.log('WebChatBot job worker started');
  let lastSchedule = 0;
  let stopping = false;
  process.on('SIGTERM', () => { stopping = true; });
  process.on('SIGINT', () => { stopping = true; });
  while (!stopping) {
    try {
      if (Date.now() - lastSchedule > 60000) {
        await enqueueDueFeeds();
        lastSchedule = Date.now();
      }
      await workerTick();
    } catch (error) {
      console.error('Worker tick failed:', error);
    }
    await new Promise(resolve => setTimeout(resolve, 900));
  }
  await pool.end();
}
main().catch(error => { console.error(error); process.exitCode = 1; });
