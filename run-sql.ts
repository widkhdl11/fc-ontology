import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";

async function main(): Promise<void> {
  const fileArg = process.argv[2];
  if (!fileArg) {
    console.error("Usage: pnpm run-sql <path-to-.sql-file>");
    process.exitCode = 1;
    return;
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("DATABASE_URL is not set (run via `node --env-file=.env`).");
    process.exitCode = 1;
    return;
  }

  const sqlPath = resolve(process.cwd(), fileArg);
  const sql = await readFile(sqlPath, "utf8");

  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    // A .sql file may hold several statements; the simple-query protocol
    // returns one result per statement, so normalize to an array.
    const raw = await client.query(sql);
    const results = Array.isArray(raw) ? raw : [raw];

    results.forEach((result, index) => {
      const label = results.length > 1 ? `[statement ${index + 1}] ` : "";
      console.log(`${label}${result.command ?? "OK"} — ${result.rowCount ?? 0} row(s)`);
      if (result.rows.length > 0) {
        console.table(result.rows);
      }
    });
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
