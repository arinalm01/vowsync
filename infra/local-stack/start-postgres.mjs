import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import EmbeddedPostgres from "embedded-postgres";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");
const dataDir = path.join(__dirname, ".pg-data");
const migrationPath = path.join(rootDir, "supabase/migrations/0001_initial_schema.sql");

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: "vowsync",
  password: "vowsync_dev_pass",
  port: 5432,
  persistent: true,
});

async function main() {
  if (!fs.existsSync(path.join(dataDir, "PG_VERSION"))) {
    await pg.initialise();
  }
  await pg.start();

  const client = pg.getPgClient("postgres");
  await client.connect();
  const dbExists = await client.query(
    "SELECT 1 FROM pg_database WHERE datname = 'vowsync'"
  );
  if (dbExists.rowCount === 0) {
    await client.query("CREATE DATABASE vowsync OWNER vowsync");
  }
  await client.end();

  const appClient = pg.getPgClient("vowsync");
  await appClient.connect();
  const sql = fs.readFileSync(migrationPath, "utf8");
  await appClient.query(sql);
  await appClient.end();

  console.log("PostgreSQL ready on 127.0.0.1:5432 (db=vowsync)");

  const shutdown = async () => {
    await pg.stop();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
