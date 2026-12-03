import { neon, types as pgTypes } from "@neondatabase/serverless";

// Postgres returns `numeric` and `bigint` (count/sum) as strings by default.
// The UI expects real numbers (it did with PostgREST), so parse them here.
const NUMERIC_OID = 1700;
const INT8_OID = 20;

const typeParsers = {
  getTypeParser: (oid: number, format?: unknown) => {
    if (oid === NUMERIC_OID || oid === INT8_OID) return (v: string) => (v === null ? null : Number(v));
    return pgTypes.getTypeParser(oid, format as never);
  },
};

type Sql = ReturnType<typeof neon>;
let cached: Sql | null = null;

function getSql(): Sql {
  if (cached) return cached;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Add your Neon connection string to .env.local");
  cached = neon(url);
  return cached;
}

export type Row = Record<string, unknown>;

/** Run a parameterized query ($1, $2, ...) and return the rows. */
export async function query<T = Row>(text: string, params: unknown[] = []): Promise<T[]> {
  // `types` is a per-query option of the HTTP driver (it is ignored when passed to neon() itself).
  const rows = await getSql().query(text, params, { types: typeParsers as never });
  return rows as unknown as T[];
}

/** Run a query that is expected to return a single row (or none). */
export async function queryOne<T = Row>(text: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] ?? null;
}

/**
 * Build a safe `insert ... returning *` / `update ... returning *` from a plain object.
 * Column names are validated against `allowed` so request bodies can never inject SQL
 * or touch columns they shouldn't (e.g. ids, timestamps).
 */
export function pickColumns(input: Record<string, unknown>, allowed: readonly string[]) {
  const cols: string[] = [];
  const vals: unknown[] = [];
  for (const key of allowed) {
    if (Object.prototype.hasOwnProperty.call(input, key) && input[key] !== undefined) {
      cols.push(key);
      vals.push(input[key]);
    }
  }
  return { cols, vals };
}

export async function insertRow<T = Row>(table: string, input: Record<string, unknown>, allowed: readonly string[]) {
  const { cols, vals } = pickColumns(input, allowed);
  if (cols.length === 0) throw new Error("No valid fields provided");
  const placeholders = cols.map((c, i) => `$${i + 1}${jsonColumns.has(c) ? "::jsonb" : ""}`).join(", ");
  const rows = await query<T>(
    `insert into ${table} (${cols.join(", ")}) values (${placeholders}) returning *`,
    vals.map((v, i) => serialize(cols[i], v))
  );
  return rows[0];
}

export async function updateRow<T = Row>(table: string, id: string, input: Record<string, unknown>, allowed: readonly string[]) {
  const { cols, vals } = pickColumns(input, allowed);
  if (cols.length === 0) throw new Error("No valid fields provided");
  const sets = cols.map((c, i) => `${c} = $${i + 1}${jsonColumns.has(c) ? "::jsonb" : ""}`).join(", ");
  const rows = await query<T>(
    `update ${table} set ${sets} where id = $${cols.length + 1} returning *`,
    [...vals.map((v, i) => serialize(cols[i], v)), id]
  );
  return rows[0] ?? null;
}

// Columns stored as jsonb need their value JSON-stringified before being sent over HTTP.
const jsonColumns = new Set(["attendees", "factors", "meta", "raw_result"]);
function serialize(col: string, value: unknown) {
  return jsonColumns.has(col) && value !== null ? JSON.stringify(value) : value;
}
