import fs from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { Pool, types, type PoolClient } from 'pg';

types.setTypeParser(20, Number);
types.setTypeParser(1700, Number);

export interface QueryResult<T> {
  rows: T[];
  rowCount: number;
}

export interface AppDatabase {
  readonly dialect: 'sqlite' | 'postgres';
  query<T extends object = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<QueryResult<T>>;
  execute(sql: string): Promise<void>;
  transaction<T>(callback: () => Promise<T>): Promise<T>;
  close(): Promise<void>;
  healthCheck(): Promise<void>;
}

function migrationFiles(): string[] {
  const migrationDir = path.resolve(process.cwd(), 'migrations');
  return fs
    .readdirSync(migrationDir)
    .filter((name) => /^\d+_.+\.sql$/.test(name))
    .sort()
    .map((name) => path.join(migrationDir, name));
}

function migrateSqlite(db: DatabaseSync): void {
  db.exec(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       name TEXT PRIMARY KEY,
       applied_at TEXT NOT NULL
     )`
  );
  const hasMigration = db.prepare('SELECT name FROM schema_migrations WHERE name = ?');
  const recordMigration = db.prepare(
    'INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)'
  );

  for (const migrationPath of migrationFiles()) {
    const name = path.basename(migrationPath);
    if (hasMigration.get(name)) continue;
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(fs.readFileSync(migrationPath, 'utf8'));
      recordMigration.run(name, new Date().toISOString());
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
}

function postgresPlaceholders(sql: string): string {
  let index = 0;
  return sql.replace(/\?/g, () => `$${++index}`);
}

class PostgresDatabase implements AppDatabase {
  readonly dialect = 'postgres' as const;
  private readonly pool: Pool;
  private readonly transactionClient = new AsyncLocalStorage<PoolClient>();
  private readonly ready: Promise<void>;

  constructor(connectionString: string) {
    this.pool = new Pool({ connectionString });
    this.pool.on('error', (error) => {
      console.error('PostgreSQL pool error:', error);
    });
    this.ready = this.migrate();
  }

  private async migrate(): Promise<void> {
    await this.pool.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         name TEXT PRIMARY KEY,
         applied_at TEXT NOT NULL
       )`
    );
    const applied = await this.pool.query<{ name: string }>(
      'SELECT name FROM schema_migrations'
    );
    const appliedNames = new Set(applied.rows.map((row) => row.name));

    for (const migrationPath of migrationFiles()) {
      const name = path.basename(migrationPath);
      if (appliedNames.has(name)) continue;
      const client = await this.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(fs.readFileSync(migrationPath, 'utf8'));
        await client.query(
          'INSERT INTO schema_migrations (name, applied_at) VALUES ($1, $2)',
          [name, new Date().toISOString()]
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    }
  }

  async query<T extends object = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<QueryResult<T>> {
    await this.ready;
    const client = this.transactionClient.getStore();
    const result = await (client || this.pool).query<T>(
      postgresPlaceholders(sql),
      params
    );
    return { rows: result.rows, rowCount: result.rowCount ?? 0 };
  }

  async execute(sql: string): Promise<void> {
    await this.ready;
    const client = this.transactionClient.getStore();
    await (client || this.pool).query(sql);
  }

  async transaction<T>(callback: () => Promise<T>): Promise<T> {
    await this.ready;
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await this.transactionClient.run(client, callback);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async healthCheck(): Promise<void> {
    await this.query('SELECT 1');
  }
}

class SqliteDatabase implements AppDatabase {
  readonly dialect = 'sqlite' as const;
  private readonly db: DatabaseSync;
  private readonly transactionContext = new AsyncLocalStorage<boolean>();
  private transactionTail: Promise<void> = Promise.resolve();

  constructor(databasePath: string) {
    if (databasePath !== ':memory:') {
      fs.mkdirSync(path.dirname(databasePath), { recursive: true });
    }
    this.db = new DatabaseSync(databasePath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    migrateSqlite(this.db);
  }

  async query<T extends object = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<QueryResult<T>> {
    if (!this.transactionContext.getStore()) await this.transactionTail;
    const statement = this.db.prepare(sql);
    const isRead = /^\s*(SELECT|WITH|PRAGMA)\b/i.test(sql);
    if (isRead) {
      const rows = statement.all(...(params as SQLInputValue[])) as T[];
      return { rows, rowCount: rows.length };
    }
    const result = statement.run(...(params as SQLInputValue[]));
    return { rows: [], rowCount: Number(result.changes) };
  }

  async execute(sql: string): Promise<void> {
    if (!this.transactionContext.getStore()) await this.transactionTail;
    this.db.exec(sql);
  }

  async transaction<T>(callback: () => Promise<T>): Promise<T> {
    const previous = this.transactionTail;
    let release!: () => void;
    this.transactionTail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      this.db.exec('BEGIN IMMEDIATE');
      const result = await this.transactionContext.run(true, callback);
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    } finally {
      release();
    }
  }

  async close(): Promise<void> {
    this.db.close();
  }

  async healthCheck(): Promise<void> {
    await this.query('SELECT 1');
  }
}

let dbInstance: AppDatabase | null = null;

export function getDb(customPath?: string): AppDatabase {
  if (customPath) {
    return new SqliteDatabase(customPath);
  }
  if (dbInstance) return dbInstance;

  const connectionString = process.env.DATABASE_URL?.trim();
  if (connectionString) {
    dbInstance = new PostgresDatabase(connectionString);
  } else {
    const dbPath =
      process.env.SCOPEVERDICT_DB_PATH ||
      path.resolve(process.cwd(), 'data', 'scopeverdict.db');
    dbInstance = new SqliteDatabase(dbPath);
  }
  return dbInstance;
}

export async function initializeDatabase(): Promise<void> {
  await getDb().healthCheck();
}

export async function closeDb(): Promise<void> {
  const db = dbInstance;
  dbInstance = null;
  if (db) await db.close();
}
