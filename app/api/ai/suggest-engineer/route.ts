import { authed, notFound, ok } from "@/lib/api";
import { query, queryOne } from "@/lib/db";
import { completeJson } from "@/lib/ai/clients";
import { aiErrorResponse } from "@/lib/ai/http";
import { assistantPrompts } from "@/lib/ai/prompts";
import type { Client } from "@/types/database";

export const POST = authed(async (req) => {
  const { clientId } = (await req.json()) as { clientId: string };

  const client = await queryOne<Client>("select * from clients where id = $1", [clientId]);
  if (!client) return notFound("Client not found");

  const engineers = await query<{ id: string; full_name: string; department: string | null }>(
    "select id, full_name, department from profiles"
  );

  try {
    const built = assistantPrompts.suggestEngineer(client, engineers);
    return ok(await completeJson<{ engineer_id: string; reason: string }>(built));
  } catch (err) {
    return aiErrorResponse(err);
  }
});
