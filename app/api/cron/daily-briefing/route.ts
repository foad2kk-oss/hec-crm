import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { sendGmail } from "@/lib/google/gmail";

interface Profile {
  id: string;
  full_name: string;
  email: string;
  google_connected: boolean;
}

/**
 * Daily morning briefing (Module 11): for every engineer, gathers today's meetings, due/overdue
 * follow-ups, and recently-found hot leads assigned to them — creates an in-app notification, and
 * emails a summary if they've connected Gmail. Triggered on a schedule (GitHub Actions) with CRON_SECRET.
 */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(startOfDay);
  endOfDay.setDate(endOfDay.getDate() + 1);

  const profiles = await query<Profile>("select id, full_name, email, google_connected from profiles");
  let emailsSent = 0;
  let notificationsCreated = 0;

  for (const profile of profiles) {
    const [meetings, followups, hotLeads] = await Promise.all([
      query<{ title: string; starts_at: string }>(
        "select title, starts_at from meetings where assigned_engineer_id = $1 and starts_at >= $2 and starts_at < $3",
        [profile.id, startOfDay.toISOString(), endOfDay.toISOString()]
      ),
      query<{ company_name: string }>(
        "select company_name from clients where assigned_engineer_id = $1 and next_followup <= $2",
        [profile.id, endOfDay.toISOString()]
      ),
      query<{ company_name: string }>(
        `select company_name from clients
         where assigned_engineer_id = $1 and priority = 'hot' and created_at >= now() - interval '24 hours'`,
        [profile.id]
      ),
    ]);

    const items = [
      ...meetings.map((m) => `📅 ${m.title} (${new Date(m.starts_at).toLocaleTimeString()})`),
      ...followups.map((f) => `🔔 متابعة: ${f.company_name}`),
      ...hotLeads.map((h) => `🔥 عميل ساخن جديد: ${h.company_name}`),
    ];
    if (items.length === 0) continue;

    await query(
      `insert into notifications (user_id, type, title, body, link)
       values ($1, 'system', 'ملخص الصباح', $2, '/dashboard')`,
      [profile.id, items.join(" · ")]
    );
    notificationsCreated++;

    if (profile.google_connected) {
      const html = `<h3>صباح الخير، ${profile.full_name}</h3><ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>`;
      const sent = await sendGmail(profile.id, profile.email, "ملخص الصباح — HEC CRM", html).catch(() => false);
      if (sent) emailsSent++;
    }
  }

  return NextResponse.json({ ok: true, notificationsCreated, emailsSent });
}
