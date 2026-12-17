import pg from 'pg';
import { config } from './config.js';

const { Pool } = pg;
export const pool = new Pool({
  connectionString: config.DATABASE_URL,
  ssl: process.env.PGSSL === 'disable' ? false : true,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});
pool.on('error', (error) => console.error('Unexpected PostgreSQL pool error:', error));
export async function checkDatabase(): Promise<void> {
  await pool.query('SELECT 1');
}