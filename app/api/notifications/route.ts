import { authed, ok } from "@/lib/api";
import { query } from "@/lib/db";

export const GET = authed(async (_req, _ctx, user) => {
  return ok(await query("select * from notifications where user_id = $1 order by created_at desc limit 30", [user.id]));
});

// Body: { ids: string[] } marks those read; { all: true } marks every unread notification read.
export const PATCH = authed(async (req, _ctx, user) => {
  const { ids, all } = (await req.json().catch(() => ({}))) as { ids?: string[]; all?: boolean };
  if (all) {
    await query("update notifications set read = true where user_id = $1 and read = false", [user.id]);
  } else if (ids?.length) {
    await query("update notifications set read = true where user_id = $1 and id = any($2::uuid[])", [user.id, ids]);
  }
  return ok({ ok: true });
});
