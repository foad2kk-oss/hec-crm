import { authed, notFound, ok } from "@/lib/api";
import { query, queryOne } from "@/lib/db";
import { AiNotConfiguredError, AiQuotaExceededError, completeJson } from "@/lib/ai/clients";
import { aiErrorResponse } from "@/lib/ai/http";
import type { Client } from "@/types/database";

export const POST = authed(async (req) => {
  const { clientId } = (await req.json()) as { clientId: string };

  const c = await queryOne<Client>("select * from clients where id = $1", [clientId]);
  if (!c) return notFound("Client not found");

  // Candidates share the target's industry or city.
  const candidates = await query<{ id: string; company_name: string }>(
    `select id, company_name, industry, city, factory_type, estimated_budget, current_stage
     from clients
     where id <> $1 and (($2::text is not null and industry = $2) or ($3::text is not null and city = $3))
     limit 15`,
    [clientId, c.industry, c.city]
  );

  if (candidates.length === 0) return ok({ similar: [] });

  try {
    return ok(
      await completeJson<{ similar: { id: string; company_name: string; reason: string }[] }>({
        system:
          "You rank which of these candidate clients are most similar to the target client and explain why in one short Arabic sentence each. Respond with strict JSON: { similar: [{id, company_name, reason}] }. Return at most 5, most similar first.",
        prompt: `Target client:\n${JSON.stringify(
          { industry: c.industry, city: c.city, factory_type: c.factory_type, estimated_budget: c.estimated_budget },
          null,
          2
        )}\n\nCandidates:\n${JSON.stringify(candidates, null, 2)}`,
      })
    );
  } catch (err) {
    if (err instanceof AiNotConfiguredError || err instanceof AiQuotaExceededError) {
      // Graceful fallback: return the raw candidates without AI ranking/reasons.
      return ok({ similar: candidates.slice(0, 5).map((x) => ({ id: x.id, company_name: x.company_name, reason: "" })) });
    }
    return aiErrorResponse(err);
  }
});
