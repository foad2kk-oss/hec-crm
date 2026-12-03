import { authed, bad, notFound, ok } from "@/lib/api";
import { queryOne } from "@/lib/db";
import { completeText } from "@/lib/ai/clients";
import { aiErrorResponse } from "@/lib/ai/http";
import { assistantPrompts } from "@/lib/ai/prompts";
import type { Client } from "@/types/database";

export const POST = authed(async (req) => {
  const { clientId, name, title, lang } = (await req.json()) as {
    clientId: string;
    name: string;
    title: string;
    lang?: "ar" | "en";
  };
  if (!clientId || !name) return bad("clientId and name are required");

  const client = await queryOne<Client>("select * from clients where id = $1", [clientId]);
  if (!client) return notFound("Client not found");

  try {
    const built = assistantPrompts.draftOutreachToPerson(client, { name, title: title || "-" }, lang === "en" ? "en" : "ar");
    return ok({ text: await completeText({ system: built.system, prompt: built.prompt }) });
  } catch (err) {
    return aiErrorResponse(err);
  }
});
