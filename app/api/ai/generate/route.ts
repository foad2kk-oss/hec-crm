import { authed, bad, notFound, ok } from "@/lib/api";
import { queryOne } from "@/lib/db";
import { completeText } from "@/lib/ai/clients";
import { aiErrorResponse } from "@/lib/ai/http";
import { assistantPrompts } from "@/lib/ai/prompts";
import type { Client } from "@/types/database";

type ActionType = "summarize" | "meeting_prep" | "email_ar" | "email_en" | "proposal" | "follow_up" | "next_action";

export const POST = authed(async (req) => {
  const { type, clientId, purpose } = (await req.json()) as { type: ActionType; clientId: string; purpose?: string };

  const c = await queryOne<Client>("select * from clients where id = $1", [clientId]);
  if (!c) return notFound("Client not found");

  let built: { system: string; prompt: string };
  switch (type) {
    case "summarize":
      built = assistantPrompts.summarizeCompany(c);
      break;
    case "meeting_prep":
      built = assistantPrompts.meetingPrep(c);
      break;
    case "email_ar":
      built = assistantPrompts.draftEmail(c, "ar", purpose || "متابعة عامة");
      break;
    case "email_en":
      built = assistantPrompts.draftEmail(c, "en", purpose || "general follow-up");
      break;
    case "proposal":
      built = assistantPrompts.proposalDraft(c);
      break;
    case "follow_up":
      built = assistantPrompts.followUpEmail(c);
      break;
    case "next_action":
      built = assistantPrompts.suggestNextAction(c);
      break;
    default:
      return bad("Unknown action type");
  }

  try {
    return ok({ text: await completeText({ system: built.system, prompt: built.prompt }) });
  } catch (err) {
    return aiErrorResponse(err, "AI generation failed");
  }
});
