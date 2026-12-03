import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { getSessionUser } from "@/lib/auth/server";
import { GOOGLE_SCOPES, googleConfigured, newGoogleOAuthClient } from "@/lib/google/tokens";

// Starts the "Connect Google (Calendar + Gmail)" flow. Navigated to from Settings.
export async function GET(request: Request) {
  const origin = new URL(request.url).origin;
  const user = await getSessionUser();
  if (!user) return NextResponse.redirect(`${origin}/login`);

  if (!googleConfigured()) {
    return NextResponse.redirect(`${origin}/settings?google=not_configured`);
  }

  const state = randomBytes(16).toString("hex");
  const url = newGoogleOAuthClient().generateAuthUrl({
    access_type: "offline",
    prompt: "consent", // forces Google to return a refresh_token every time
    scope: GOOGLE_SCOPES,
    state,
  });

  const res = NextResponse.redirect(url);
  res.cookies.set("hec_google_state", state, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 600, secure: process.env.NODE_ENV === "production" });
  return res;
}
