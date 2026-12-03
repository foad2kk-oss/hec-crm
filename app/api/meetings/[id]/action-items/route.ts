import { authed, bad, ok } from "@/lib/api";
import { queryOne } from "@/lib/db";

export const POST = authed(async (req, { params }) => {
  const { description, assigned_to, due_date } = (await req.json().catch(() => ({}))) as {
    description?: string;
    assigned_to?: string | null;
    due_date?: string | null;
  };
  if (!description?.trim()) return bad("description is required");

  const row = await queryOne(
    `insert into meeting_action_items (meeting_id, description, assigned_to, due_date)
     values ($1, $2, $3, $4) returning *`,
    [params.id, description.trim(), assigned_to || null, due_date || null]
  );
  return ok(row, 201);
});
