import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { getSessionUser } from "@/lib/auth/server";
import { runFullDiscoverySweep } from "@/lib/ai/discovery-agent";
import { aiErrorResponse } from "@/lib/ai/http";

function normalizeName(name: string) {
  return name
    .toLowerCase()
    .replace(/[؀-ۿ\s]*شركة|مصنع|مؤسسة/g, "")
    .replace(/\b(co|company|inc|llc|ltd|factory|co\.)\b/g, "")
    .replace(/[^a-z0-9؀-ۿ]/g, "")
    .trim();
}

/**
 * Triggered manually from the Discovery Feed UI ("Run discovery now"), or on a schedule
 * (GitHub Actions) with the CRON_SECRET bearer token. Requires OPENAI_API_KEY (web_search tool).
 * NOTE: a full sweep runs dozens of paid web searches — schedule it sparingly.
 */
export async function POST(request: Request) {
  const isCron = request.headers.get("authorization") === `Bearer ${process.env.CRON_SECRET}` && !!process.env.CRON_SECRET;
  if (!isCron && !(await getSessionUser())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const sweep = await runFullDiscoverySweep();

    const [existingLeads, existingClients] = await Promise.all([
      query<{ company: string }>("select company from discovered_leads order by created_at desc limit 500"),
      query<{ company_name: string }>("select company_name from clients"),
    ]);
    const knownNames = new Set([
      ...existingLeads.map((r) => normalizeName(r.company)),
      ...existingClients.map((r) => normalizeName(r.company_name)),
    ]);

    let inserted = 0;
    for (const { query: searchQuery, leads } of sweep) {
      for (const lead of leads) {
        const key = normalizeName(lead.company);
        if (!key || knownNames.has(key)) continue;
        knownNames.add(key);

        await query(
          `insert into discovered_leads
             (company, project, location, source_link, estimated_project_size, industry, investment_value,
              confidence_score, ai_summary, suggested_action, search_query, raw_result)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)`,
          [
            lead.company, lead.project, lead.location, lead.source_link, lead.estimated_project_size,
            lead.industry, lead.investment_value, lead.confidence_score, lead.ai_summary,
            lead.suggested_action, searchQuery, JSON.stringify(lead),
          ]
        );
        inserted++;
      }
    }

    return NextResponse.json({ ok: true, queriesRun: sweep.length, leadsInserted: inserted });
  } catch (err) {
    return aiErrorResponse(err, "Discovery sweep failed");
  }
}
