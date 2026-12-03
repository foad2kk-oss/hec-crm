import { NextResponse } from "next/server";
import { isAdminOrManager, requireUser } from "@/lib/auth/server";
import type { SessionUser } from "@/lib/auth/token";

/** Safe public shape of a profile row — never includes password_hash. */
export const profileJson = (alias: string) => `json_build_object(
  'id', ${alias}.id, 'full_name', ${alias}.full_name, 'email', ${alias}.email,
  'role', ${alias}.role, 'department', ${alias}.department, 'avatar_url', ${alias}.avatar_url,
  'google_connected', ${alias}.google_connected, 'created_at', ${alias}.created_at
)`;

/** Like profileJson, but yields SQL NULL (not an object of nulls) when the LEFT JOIN found no profile. */
export const profileJsonOrNull = (alias: string) => `case when ${alias}.id is null then null else ${profileJson(alias)} end`;

type Ctx = { params: Record<string, string> };
type Handler = (req: Request, ctx: Ctx, user: SessionUser) => Promise<Response> | Response;

/**
 * Wraps a route handler: requires a signed-in user, and turns thrown errors into JSON 500s
 * (so the UI always gets `{ error }` instead of an HTML error page).
 */
export function authed(handler: Handler, opts: { adminOnly?: boolean } = {}) {
  return async (req: Request, ctx: Ctx): Promise<Response> => {
    const auth = await requireUser();
    if ("error" in auth) return auth.error;
    if (opts.adminOnly && !isAdminOrManager(auth.user)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    try {
      return await handler(req, ctx ?? { params: {} }, auth.user);
    } catch (err) {
      console.error(err);
      const message = err instanceof Error ? err.message : "Server error";
      return NextResponse.json({ error: message }, { status: 500 });
    }
  };
}

export const ok = (data: unknown, status = 200) => NextResponse.json(data, { status });
export const bad = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
export const notFound = (what = "Not found") => NextResponse.json({ error: what }, { status: 404 });
