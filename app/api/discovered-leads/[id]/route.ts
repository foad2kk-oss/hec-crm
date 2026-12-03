import { authed, bad, notFound, ok } from "@/lib/api";
import { queryOne } from "@/lib/db";

const STATUSES = ["new", "reviewed", "converted", "dismissed"];

export const PATCH = authed(async (req, { params }) => {
  const { status } = (await req.json().catch(() => ({}))) as { status?: string };
  if (!status || !STATUSES.includes(status)) return bad("Invalid status");
  const row = await queryOne("update discovered_leads set status = $1::discovery_status where id = $2 returning *", [status, params.id]);
  return row ? ok(row) : notFound();
});
