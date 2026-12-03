import { authed, bad, ok } from "@/lib/api";
import { insertRow, query } from "@/lib/db";
import { MEETING_FIELDS, emptyToNull } from "@/lib/fields";

// (not exported: Next.js route files may only export HTTP method handlers)
const MEETING_SELECT = `select m.*,
  case when c.id is null then null else json_build_object('id', c.id, 'company_name', c.company_name) end as client
  from meetings m left join clients c on c.id = m.client_id`;

export const GET = authed(async () => {
  return ok(await query(`${MEETING_SELECT} order by m.starts_at asc`));
});

export const POST = authed(async (req, _ctx, user) => {
  const body = emptyToNull(await req.json());
  if (!body.title || !body.starts_at || !body.ends_at) return bad("title, starts_at and ends_at are required");
  const row = await insertRow("meetings", { attendees: [], ...body, created_by: user.id }, [...MEETING_FIELDS, "created_by"]);
  return ok(row, 201);
});
