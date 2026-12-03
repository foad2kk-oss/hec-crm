import { authed, bad, ok, profileJson } from "@/lib/api";
import { insertRow, query } from "@/lib/db";
import { TASK_FIELDS, emptyToNull } from "@/lib/fields";

export const GET = authed(async () => {
  return ok(
    await query(
      `select t.*,
         case when p.id is null then null else ${profileJson("p")} end as assignee,
         case when c.id is null then null else json_build_object('id', c.id, 'company_name', c.company_name) end as client
       from tasks t
       left join profiles p on p.id = t.assigned_to
       left join clients c on c.id = t.client_id
       order by t.due_date asc nulls last, t.created_at desc`
    )
  );
});

export const POST = authed(async (req, _ctx, user) => {
  const body = emptyToNull(await req.json());
  if (!body.title) return bad("title is required");

  const task = await insertRow<{ id: string; title: string; assigned_to: string | null }>(
    "tasks",
    { ...body, created_by: user.id },
    [...TASK_FIELDS, "created_by"]
  );

  if (task.assigned_to) {
    await query(
      `insert into notifications (user_id, type, title, body, link)
       values ($1, 'task_assigned', 'مهمة جديدة', $2, '/tasks')`,
      [task.assigned_to, task.title]
    );
  }
  return ok(task, 201);
});
