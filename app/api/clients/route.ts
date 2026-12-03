import { authed, bad, ok, profileJsonOrNull } from "@/lib/api";
import { insertRow, query } from "@/lib/db";
import { CLIENT_FIELDS, emptyToNull } from "@/lib/fields";

export const GET = authed(async (req) => {
  const q = new URL(req.url).searchParams.get("q")?.trim();
  const base = `select c.*, ${profileJsonOrNull("p")} as assigned_engineer
    from clients c left join profiles p on p.id = c.assigned_engineer_id`;

  if (q) {
    const rows = await query(
      `${base}
       where c.company_name ilike $1 or c.city ilike $1 or c.industry ilike $1 or c.notes ilike $1
       order by c.created_at desc limit 50`,
      [`%${q}%`]
    );
    return ok(rows);
  }
  return ok(await query(`${base} order by c.created_at desc`));
});

export const POST = authed(async (req, _ctx, user) => {
  const body = emptyToNull(await req.json());
  if (!body.company_name) return bad("company_name is required");

  const created = await insertRow<{ id: string }>("clients", { ...body, created_by: user.id }, [...CLIENT_FIELDS, "created_by"]);
  await query(
    "insert into activity_log (entity_type, entity_id, action, actor_id, meta) values ('client', $1, 'created', $2, '{}'::jsonb)",
    [created.id, user.id]
  );
  return ok(created, 201);
});
