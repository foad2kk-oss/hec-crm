import { authed, ok, profileJson } from "@/lib/api";
import { query } from "@/lib/db";

// Team directory (assignee dropdowns, "current user" lookups). Never returns password hashes.
export const GET = authed(async (req, _ctx, user) => {
  const me = new URL(req.url).searchParams.get("me");
  if (me) {
    const rows = await query(`select ${profileJson("p")} as profile from profiles p where p.id = $1`, [user.id]);
    return ok((rows[0] as { profile: unknown } | undefined)?.profile ?? null);
  }
  const rows = await query<{ profile: unknown }>(`select ${profileJson("p")} as profile from profiles p order by p.full_name`);
  return ok(rows.map((r) => r.profile));
});
