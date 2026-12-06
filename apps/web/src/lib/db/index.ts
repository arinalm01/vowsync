import { Pool, type PoolClient } from "pg";
import { getEnv } from "@/lib/config/env";

declare global {
  // eslint-disable-next-line no-var
  var __vowsyncPgPool: Pool | undefined;
}

export function getPool(): Pool {
  if (!globalThis.__vowsyncPgPool) {
    globalThis.__vowsyncPgPool = new Pool({
      connectionString: getEnv().databaseUrl,
      max: 15,
    });
  }
  return globalThis.__vowsyncPgPool;
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
