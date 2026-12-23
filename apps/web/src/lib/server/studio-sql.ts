import mysql, { type Pool, type PoolConnection, type RowDataPacket } from "mysql2/promise";

export type SqlRow = Record<string, unknown>;
export interface StudioSql {
  (strings: TemplateStringsArray, ...values: unknown[]): Promise<SqlRow[]>;
  json(value: unknown): string;
  begin<T>(work: (transaction: StudioSql) => Promise<T>): Promise<T>;
  end(options?: { timeout: number }): Promise<void>;
  statement(text: string): Promise<void>;
}
export function mysqlOptions(address: string) {
  const url = new URL(address);
  if (url.protocol !== "mysql:") throw new Error("DATABASE_URL must use a MySQL-compatible connection for TiDB.");
  const local = ["127.0.0.1", "localhost", "::1"].includes(url.hostname);
  const database = decodeURIComponent(url.pathname.slice(1));
  if (!/^brainstorm_(studio|test)$/.test(database)) throw new Error("Use an isolated brainstorm_studio or brainstorm_test database.");
  return { host: url.hostname, port: Number(url.port || 3306), user: decodeURIComponent(url.username), password: decodeURIComponent(url.password),
    database, connectionLimit: 3, waitForConnections: true, connectTimeout: 20_000,
    timezone: "Z", charset: "utf8mb4", multipleStatements: false,
    ...(!local ? { ssl: { rejectUnauthorized: true } } : {}) };
}
function tagged(target: Pool | PoolConnection, pool: Pool): StudioSql {
  const sql = (async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join("?");
    const [rows] = await target.query<RowDataPacket[]>(text, values);
    return Array.isArray(rows) ? rows as SqlRow[] : [];
  }) as StudioSql;
  sql.json = (value) => JSON.stringify(value);
  sql.statement = async (text) => { await target.query(text); };
  sql.begin = async (work) => {
    const connection = await pool.getConnection();
    try {
      // TiDB's queued writers must see writes committed before their row lock.
      await connection.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
      await connection.beginTransaction();
      const result = await work(tagged(connection, pool));
      await connection.commit(); return result;
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  };
  sql.end = async () => { await pool.end(); };
  return sql;
}
export function connectStudioSql(address: string): StudioSql {
  const pool = mysql.createPool(mysqlOptions(address));
  return tagged(pool, pool);
}
