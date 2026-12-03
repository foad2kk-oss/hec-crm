// Applies neon/schema.sql to the database in DATABASE_URL.  Usage: npm run db:apply
import { readFileSync } from "node:fs";
import { connect } from "./db.mjs";

const client = connect();
await client.connect();

const { rows } = await client.query("select to_regclass('public.profiles') as t");
if (rows[0].t) {
  console.log("Schema already applied (table `profiles` exists) — nothing to do.");
  await client.end();
  process.exit(0);
}

const sql = readFileSync(new URL("../neon/schema.sql", import.meta.url), "utf8");
try {
  await client.query("begin");
  await client.query(sql); // simple-query protocol: multiple statements in one call
  await client.query("commit");
  console.log("Schema applied successfully.");
} catch (err) {
  await client.query("rollback");
  console.error("Failed to apply schema (rolled back):", err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
