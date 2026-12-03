import { authed, bad, notFound, ok } from "@/lib/api";
import { query, queryOne } from "@/lib/db";
import { scoreClient } from "@/lib/ai/scoring";
import { aiErrorResponse } from "@/lib/ai/http";
import type { Client } from "@/types/database";

export const POST = authed(async (req, _ctx, user) => {
  const { clientId } = (await req.json().catch(() => ({}))) as { clientId?: string };
  if (!clientId) return bad("clientId is required");

  const client = await queryOne<Client>("select * from clients where id = $1", [clientId]);
  if (!client) return notFound("Client not found");

  try {
    const result = await scoreClient(client);

    await query(
      `insert into lead_scores (client_id, score, priority, factors, recommended_action, model)
       values ($1, $2, $3::lead_priority, $4::jsonb, $5, $6)`,
      [
        clientId,
        result.score,
        result.priority,
        JSON.stringify(result.factors),
        result.recommended_action,
        process.env.AI_PROVIDER === "anthropic" ? process.env.ANTHROPIC_MODEL : process.env.OPENAI_MODEL,
      ]
    );

    await query(
      "update clients set lead_score = $1, priority = $2::lead_priority, probability = $3 where id = $4",
      [result.score, result.priority, Math.min(100, Math.round(result.score)), clientId]
    );

    await query(
      "insert into activity_log (entity_type, entity_id, action, actor_id, meta) values ('client', $1, 'scored', $2, $3::jsonb)",
      [clientId, user.id, JSON.stringify({ score: result.score, priority: result.priority })]
    );

    if (result.priority === "hot" && client.priority !== "hot" && client.assigned_engineer_id) {
      await query(
        `insert into notifications (user_id, type, title, body, link)
         values ($1, 'hot_lead', 'عميل ساخن جديد 🔥', $2, $3)`,
        [client.assigned_engineer_id, `${client.company_name} — ${result.recommended_action}`, `/clients/${clientId}`]
      );
    }

    return ok(result);
  } catch (err) {
    return aiErrorResponse(err, "Scoring failed");
  }
});
