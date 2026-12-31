// Talks to the database. Online: Postgres (Neon). On your computer: a small local copy in .data
import "server-only";
import { mkdirSync } from "node:fs";

type Row = Record<string, any>;
type Db = { query: (sql: string, params?: unknown[]) => Promise<{ rows: Row[] }> };

const SCHEMA = `
create table if not exists trips (
  id text primary key,
  name text not null,
  currency text not null,
  organizer_hash text not null,
  status text not null default 'collecting',
  ai_count int not null default 0,
  gen_id text,
  gen_started timestamptz,
  winner_id text,
  created_at timestamptz not null default now()
);
create table if not exists people (
  id text primary key,
  trip_id text not null references trips(id) on delete cascade,
  key_hash text not null,
  name text not null,
  budget int not null,
  city text not null,
  interests text not null,
  dates jsonb not null,
  created_at timestamptz not null default now(),
  unique (trip_id, key_hash)
);
create table if not exists options (
  id text primary key,
  trip_id text not null references trips(id) on delete cascade,
  position int not null,
  idea jsonb not null
);
create index if not exists options_trip on options(trip_id);
create table if not exists votes (
  person_id text primary key references people(id) on delete cascade,
  option_id text not null references options(id) on delete cascade
);
create table if not exists ai_usage (day date primary key, count int not null);
`;

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = (await import("pg")).default;
    const pool = new Pool({ connectionString: url, max: 5, idleTimeoutMillis: 10_000 });
    pool.on("error", (e) => console.error("Database connection dropped:", e.message));
    // The lock stops two servers creating the tables at the same moment.
    await pool.query("begin; select pg_advisory_xact_lock(727274);" + SCHEMA + "commit;");
    return pool;
  }
  if (process.env.VERCEL) throw new Error("DATABASE_URL is missing. Connect a database in Vercel, then redeploy.");
  const { PGlite } = await import("@electric-sql/pglite");
  mkdirSync(".data", { recursive: true });
  const local = new PGlite(".data/db");
  await local.exec(SCHEMA);
  return local as unknown as Db;
}

const store = globalThis as unknown as { tripDb?: Promise<Db> };

export async function sql(text: string, params: unknown[] = []): Promise<Row[]> {
  store.tripDb ??= connect().catch((e) => {
    store.tripDb = undefined; // try again next time
    throw e;
  });
  return (await (await store.tripDb).query(text, params)).rows;
}
