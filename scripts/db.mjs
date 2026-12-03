// Shared helper for the maintenance scripts (not used by the Next.js app itself).
import pg from "pg";

export function connect() {
  // Maintenance scripts run DDL and long transactions, so prefer the direct (non-pooled) connection
  // that `neon deploy` writes as DATABASE_URL_UNPOOLED. The app itself uses the pooled DATABASE_URL.
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set. Run `neon deploy` (or add your Neon connection string) to .env.local first.");
    process.exit(1);
  }
  return new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: true } });
}
