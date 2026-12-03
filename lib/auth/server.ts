import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS, verifySessionToken, type SessionUser } from "./token";

/** The signed-in user for this request, or null. Safe to call from route handlers and server components. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const token = cookies().get(SESSION_COOKIE)?.value;
  return verifySessionToken(token);
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}

export const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 });
export const forbidden = () => NextResponse.json({ error: "Forbidden" }, { status: 403 });

/**
 * Use at the top of an API route:
 *   const auth = await requireUser();
 *   if ("error" in auth) return auth.error;
 *   const { user } = auth;
 */
export async function requireUser(): Promise<{ user: SessionUser } | { error: NextResponse }> {
  const user = await getSessionUser();
  if (!user) return { error: unauthorized() };
  return { user };
}

/** Deletes (and a few other destructive actions) are limited to admins and managers. */
export function isAdminOrManager(user: SessionUser) {
  return user.role === "admin" || user.role === "manager";
}
