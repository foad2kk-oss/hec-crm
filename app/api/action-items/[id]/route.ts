import { authed, bad, notFound, ok } from "@/lib/api";
import { queryOne } from "@/lib/db";

export const PATCH = authed(async (req, { params }) => {
  const { done } = (await req.json().catch(() => ({}))) as { done?: boolean };
  if (typeof done !== "boolean") return bad("done must be a boolean");
  const row = await queryOne("update meeting_action_items set done = $1 where id = $2 returning *", [done, params.id]);
  return row ? ok(row) : notFound();
});
