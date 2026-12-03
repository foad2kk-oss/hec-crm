import { authed, bad, notFound, ok } from "@/lib/api";
import { query, queryOne } from "@/lib/db";
import { PIPELINE_STAGES } from "@/types/database";

export const POST = authed(async (req, { params }, user) => {
  const { stage } = (await req.json().catch(() => ({}))) as { stage?: string };
  if (!stage || !(PIPELINE_STAGES as string[]).includes(stage)) return bad("Invalid stage");

  const row = await queryOne("update clients set current_stage = $1::pipeline_stage where id = $2 returning id", [stage, params.id]);
  if (!row) return notFound("Client not found");

  await query(
    "insert into activity_log (entity_type, entity_id, action, actor_id, meta) values ('client', $1, 'stage_changed', $2, $3::jsonb)",
    [params.id, user.id, JSON.stringify({ stage })]
  );
  return ok({ ok: true });
});
