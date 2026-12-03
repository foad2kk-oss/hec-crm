import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { query } from "@/lib/db";
import { getSessionUser } from "@/lib/auth/server";
import { GOOGLE_SCOPES, newGoogleOAuthClient } from "@/lib/google/tokens";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const user = await getSessionUser();
  if (!user) return NextResponse.redirect(`${origin}/login`);

  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const expectedState = cookies().get("hec_google_state")?.value;

  const fail = (reason: string) => NextResponse.redirect(`${origin}/settings?google=${reason}`);
  if (!code || !state || !expectedState || state !== expectedState) return fail("invalid_state");

  try {
    const { tokens } = await newGoogleOAuthClient().getToken(code);
    if (!tokens.refresh_token) return fail("no_refresh_token");

    await query(
      `insert into google_tokens (user_id, refresh_token, access_token, access_token_expires_at, scope, updated_at)
       values ($1, $2, $3, $4, $5, now())
       on conflict (user_id) do update set
         refresh_token = excluded.refresh_token,
         access_token = excluded.access_token,
         access_token_expires_at = excluded.access_token_expires_at,
         scope = excluded.scope,
         updated_at = now()`,
      [
        user.id,
        tokens.refresh_token,
        tokens.access_token ?? null,
        tokens.expiry_date ? new Date(tokens.expiry_date).toISOString() : null,
        GOOGLE_SCOPES.join(" "),
      ]
    );
    await query("update profiles set google_connected = true where id = $1", [user.id]);

    const res = NextResponse.redirect(`${origin}/settings?google=connected`);
    res.cookies.set("hec_google_state", "", { path: "/", maxAge: 0 });
    return res;
  } catch (err) {
    console.error(err);
    return fail("failed");
  }
}
