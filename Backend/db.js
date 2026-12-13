import './loadEnv.js';
import { Pool } from 'pg';

// DATABASE_URL is how this app is actually configured. The discrete DB_* variables
// remain supported, but only when DB_NAME is given explicitly: defaulting the host to
// 127.0.0.1 meant an empty environment opened a pool against whatever local Postgres
// happened to be running, rather than failing. A stale copy of this database still
// exists on the dev machine, and Django silently connecting to it once already caused
// password changes to write one database while login checked another.
if (!process.env.DATABASE_URL && !process.env.DB_NAME) {
  throw new Error(
    'DATABASE_URL is not set. Check Backend/.env — refusing to start rather than ' +
      'falling back to a local database that may hold stale data.',
  );
}

const databaseConfig = process.env.DATABASE_URL
  ? {
      connectionString: process.env.DATABASE_URL,
    }
  : {
      host: process.env.DB_HOST || '127.0.0.1',
      port: Number(process.env.DB_PORT || 5432),
      user: String(process.env.DB_USER || 'postgres'),
      password: String(process.env.DB_PASSWORD ?? ''),
      database: String(process.env.DB_NAME),
    };

const pool = new Pool(databaseConfig);

/**
 * Keep a dropped idle connection from taking the whole server down.
 *
 * pg emits 'error' on the Pool when a connection sitting idle in it dies. Supabase's
 * pooler closes idle connections as a matter of course, so this fires in normal
 * operation - and with no listener attached, node treats it as an unhandled 'error'
 * event and exits the process. The backend was dying that way mid-session with
 * "read ECONNRESET", which looks like a crash but is only a discarded idle socket:
 * the pool replaces it on the next query, and nothing else needs to happen here.
 */
pool.on('error', (err) => {
  console.error('Postgres idle client error (connection discarded, pool continues):', err.message);
});

export { pool };
