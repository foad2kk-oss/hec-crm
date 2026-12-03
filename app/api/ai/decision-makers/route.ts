import { authed, bad, notFound, ok } from "@/lib/api";
import { queryOne } from "@/lib/db";
import { completeJson } from "@/lib/ai/clients";
import { aiErrorResponse } from "@/lib/ai/http";
import { assistantPrompts } from "@/lib/ai/prompts";
import { searchDecisionMakersOnline } from "@/lib/ai/decision-makers";
import type { Client } from "@/types/database";

export const POST = authed(async (req) => {
  const { text, clientId } = (await req.json()) as { text?: string; clientId?: string };

  try {
    // Mode 1: automatic web search for a saved client (no manual paste needed)
    if (clientId) {
      const client = await queryOne<Client>("select * from clients where id = $1", [clientId]);
      if (!client) return notFound("Client not found");
      return ok({ decision_makers: await searchDecisionMakersOnline(client) });
    }

    // Mode 2: extract from manually pasted text (LinkedIn snippet, company page, etc.)
    if (text && typeof text === "string" && text.trim()) {
      const built = assistantPrompts.extractDecisionMakers(text);
      return ok(await completeJson<{ decision_makers: { name: string; title: string; relevance: string }[] }>(built));
    }

    return bad("clientId or text is required");
  } catch (err) {
    return aiErrorResponse(err);
  }
});
