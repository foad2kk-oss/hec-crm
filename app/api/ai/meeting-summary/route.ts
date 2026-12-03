import { authed, notFound, ok } from "@/lib/api";
import { query, queryOne } from "@/lib/db";
import { completeText } from "@/lib/ai/clients";
import { aiErrorResponse } from "@/lib/ai/http";
import { assistantPrompts } from "@/lib/ai/prompts";
import type { Meeting } from "@/types/database";

export const POST = authed(async (req) => {
  const { meetingId, notes } = (await req.json()) as { meetingId: string; notes?: string };

  const meeting = await queryOne<Meeting>("select * from meetings where id = $1", [meetingId]);
  if (!meeting) return notFound("Meeting not found");

  try {
    const built = assistantPrompts.meetingSummary(meeting, notes || meeting.agenda || "");
    const text = await completeText({ system: built.system, prompt: built.prompt });
    await query("update meetings set minutes = $1 where id = $2", [text, meetingId]);
    return ok({ text });
  } catch (err) {
    return aiErrorResponse(err);
  }
});
