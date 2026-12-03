// Shared helper for the maintenance scripts (not used by the Next.js app itself).
import pg from "pg";

export function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set. Add your Neon connection string to .env.local first.");
    process.exit(1);
  }
  return new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: true } });
}
