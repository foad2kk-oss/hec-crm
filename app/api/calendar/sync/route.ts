import { authed, bad, notFound, ok } from "@/lib/api";
import { query, queryOne } from "@/lib/db";
import { syncMeetingToGoogleCalendar } from "@/lib/google/calendar";
import type { Meeting } from "@/types/database";

export const POST = authed(async (req, _ctx, user) => {
  const { meetingId } = (await req.json().catch(() => ({}))) as { meetingId?: string };
  if (!meetingId) return bad("meetingId is required");

  const meeting = await queryOne<Meeting>("select * from meetings where id = $1", [meetingId]);
  if (!meeting) return notFound("Meeting not found");

  const googleEventId = await syncMeetingToGoogleCalendar(user.id, meeting);
  if (!googleEventId) {
    return bad("Google Calendar not connected. Connect Google from Settings to enable sync.", 501);
  }

  await query("update meetings set google_event_id = $1 where id = $2", [googleEventId, meetingId]);
  return ok({ ok: true, googleEventId });
});
