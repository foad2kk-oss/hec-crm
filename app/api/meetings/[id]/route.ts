import { authed, notFound, ok } from "@/lib/api";
import { query, queryOne, updateRow } from "@/lib/db";
import { MEETING_FIELDS, emptyToNull } from "@/lib/fields";

export const GET = authed(async (_req, { params }) => {
  const row = await queryOne(
    `select m.*,
       case when c.id is null then null else json_build_object('id', c.id, 'company_name', c.company_name) end as client,
       coalesce((select json_agg(a order by a.created_at) from meeting_action_items a where a.meeting_id = m.id), '[]'::json) as action_items
     from meetings m left join clients c on c.id = m.client_id
     where m.id = $1`,
    [params.id]
  );
  return row ? ok(row) : notFound("Meeting not found");
});

export const PATCH = authed(async (req, { params }) => {
  const row = await updateRow("meetings", params.id, emptyToNull(await req.json()), MEETING_FIELDS);
  return row ? ok(row) : notFound("Meeting not found");
});

export const DELETE = authed(
  async (_req, { params }) => {
    await query("delete from meetings where id = $1", [params.id]);
    return ok({ ok: true });
  },
  { adminOnly: true }
);
