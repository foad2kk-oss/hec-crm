import { authed, notFound, ok } from "@/lib/api";
import { query, updateRow } from "@/lib/db";
import { TASK_FIELDS, emptyToNull } from "@/lib/fields";

export const PATCH = authed(async (req, { params }) => {
  const body = emptyToNull(await req.json());

  // Keep progress and status consistent no matter which one the UI changed.
  if (typeof body.progress === "number" && body.status === undefined) {
    body.status = body.progress >= 100 ? "done" : body.progress > 0 ? "in_progress" : "todo";
  } else if (body.status === "done" && body.progress === undefined) {
    body.progress = 100;
  } else if (body.status === "todo" && body.progress === undefined) {
    body.progress = 0;
  }

  const row = await updateRow("tasks", params.id, body, TASK_FIELDS);
  return row ? ok(row) : notFound("Task not found");
});

export const DELETE = authed(
  async (_req, { params }) => {
    await query("delete from tasks where id = $1", [params.id]);
    return ok({ ok: true });
  },
  { adminOnly: true }
);
