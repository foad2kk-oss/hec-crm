// One-off: copies all data from the old Supabase project into Neon (keeps the same UUIDs so relations stay intact).
//   npm run db:migrate           -> copies data
// Needs, in .env.local:  DATABASE_URL (Neon)  +  NEXT_PUBLIC_SUPABASE_URL  +  SUPABASE_SERVICE_ROLE_KEY (old project)
// Safe to re-run: rows that already exist (same id) are skipped.
//
// Supabase password hashes are not readable through the API, so every migrated user gets a random temporary
// password, printed at the end. Sign in with it, then change it in Settings.
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { connect } from "./db.mjs";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set (the old Supabase project).");
  process.exit(1);
}

const headers = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` };

async function fetchAll(table) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    // Order by the primary key: it exists on every table (e.g. lead_scores has scored_at, not created_at)
    // and keeps pagination stable.
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?select=*&order=id.asc`, {
      headers: { ...headers, Range: `${from}-${from + 999}`, "Range-Unit": "items" },
    });
    if (!res.ok) throw new Error(`Failed to read ${table} from Supabase: ${res.status} ${await res.text()}`);
    const page = await res.json();
    rows.push(...page);
    if (page.length < 1000) break;
  }
  return rows;
}

// Columns that are jsonb in Postgres — they must be sent as JSON text, not as pg arrays.
const JSON_COLUMNS = new Set(["attendees", "factors", "meta", "raw_result"]);

async function insertRows(client, table, rows, { skipColumns = [], extra = () => ({}) } = {}) {
  let inserted = 0;
  for (const original of rows) {
    const row = { ...original, ...extra(original) };
    for (const c of skipColumns) delete row[c];
    const cols = Object.keys(row);
    const values = cols.map((c) => (JSON_COLUMNS.has(c) && row[c] !== null ? JSON.stringify(row[c]) : row[c]));
    const placeholders = cols.map((c, i) => `$${i + 1}${JSON_COLUMNS.has(c) ? "::jsonb" : ""}`);
    const res = await client.query(
      `insert into ${table} (${cols.join(", ")}) values (${placeholders.join(", ")}) on conflict (id) do nothing`,
      values
    );
    inserted += res.rowCount ?? 0;
  }
  console.log(`  ${table}: ${inserted} inserted, ${rows.length - inserted} already present`);
}

async function copyStorageFile(client, storagePath, uploadedBy) {
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/authenticated/documents/${storagePath}`, { headers });
  if (!res.ok) {
    console.warn(`  ! could not download ${storagePath} (${res.status}) — skipping`);
    return null;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const name = storagePath.split("/").pop().replace(/^\d+-/, "");
  const { rows } = await client.query(
    "insert into files (name, mime_type, size_bytes, data, uploaded_by) values ($1, $2, $3, $4, $5) returning id",
    [name, res.headers.get("content-type"), buf.length, buf, uploadedBy]
  );
  return rows[0].id;
}

const client = connect();
await client.connect();

try {
  await client.query("begin");
  console.log("Copying data from Supabase to Neon...");

  // profiles (users): add a temporary password hash for each
  const profiles = await fetchAll("profiles");
  const tempPasswords = [];
  const hashes = new Map();
  for (const p of profiles) {
    const temp = randomBytes(6).toString("base64url");
    tempPasswords.push({ email: p.email, password: temp });
    hashes.set(p.id, await bcrypt.hash(temp, 10));
  }
  await insertRows(client, "profiles", profiles, { extra: (p) => ({ password_hash: hashes.get(p.id) }) });

  await insertRows(client, "clients", await fetchAll("clients"));
  await insertRows(client, "discovered_leads", await fetchAll("discovered_leads"));
  await insertRows(client, "lead_scores", await fetchAll("lead_scores"));
  await insertRows(client, "meetings", await fetchAll("meetings"));
  await insertRows(client, "meeting_action_items", await fetchAll("meeting_action_items"));
  await insertRows(client, "tasks", await fetchAll("tasks"));
  await insertRows(client, "notifications", await fetchAll("notifications"));
  await insertRows(client, "activity_log", await fetchAll("activity_log"));

  // attachments / documents: re-upload the file bytes from Supabase Storage into the `files` table
  for (const table of ["attachments", "documents"]) {
    const rows = await fetchAll(table);
    let copied = 0;
    for (const r of rows) {
      const exists = await client.query(`select 1 from ${table} where id = $1`, [r.id]);
      if (exists.rowCount) continue;
      const fileId = await copyStorageFile(client, r.storage_path, r.uploaded_by ?? r.created_by ?? null);
      if (!fileId) continue;
      const { storage_path, ...rest } = r;
      const cols = [...Object.keys(rest), "file_id"];
      const vals = [...Object.values(rest), fileId];
      await client.query(
        `insert into ${table} (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")})`,
        vals
      );
      copied++;
    }
    console.log(`  ${table}: ${copied} copied (${rows.length} in Supabase)`);
  }

  await client.query("commit");

  console.log("\nDone. Temporary passwords (change them in Settings after signing in):");
  for (const t of tempPasswords) console.log(`  ${t.email}  ->  ${t.password}`);
  console.log("\nNote: Google Calendar/Gmail connections are not copied — reconnect Google from Settings.");
} catch (err) {
  await client.query("rollback");
  console.error("\nMigration failed and was rolled back:", err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
