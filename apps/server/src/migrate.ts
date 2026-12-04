
import { migrate, pool } from './db.js';
migrate().then(() => {
  console.log('Database schema is ready.');
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(async () => { await pool.end(); });
