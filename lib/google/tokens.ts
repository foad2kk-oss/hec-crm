import { google } from "googleapis";
import { query, queryOne } from "@/lib/db";

export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/calendar",
  "https://www.googleapis.com/auth/gmail.send",
];

export function googleRedirectUri() {
  const base = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  return `${base.replace(/\/$/, "")}/api/google/callback`;
}

export function newGoogleOAuthClient() {
  return new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET, googleRedirectUri());
}

export function googleConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

/**
 * Returns a live Google OAuth2 client for the given user, refreshing the access token from the
 * stored refresh_token as needed. Returns null if the user never connected Google — callers treat
 * that as "Calendar/Gmail not connected" and prompt the user to connect it in Settings.
 */
export async function getGoogleClientForUser(userId: string) {
  const tokenRow = await queryOne<{ refresh_token: string }>(
    "select refresh_token from google_tokens where user_id = $1",
    [userId]
  );
  if (!tokenRow?.refresh_token) return null;

  const oauth2Client = newGoogleOAuthClient();
  oauth2Client.setCredentials({ refresh_token: tokenRow.refresh_token });

  oauth2Client.on("tokens", async (tokens) => {
    if (tokens.access_token) {
      await query(
        `update google_tokens set access_token = $1, access_token_expires_at = $2, updated_at = now() where user_id = $3`,
        [tokens.access_token, tokens.expiry_date ? new Date(tokens.expiry_date).toISOString() : null, userId]
      );
    }
  });

  return oauth2Client;
}
