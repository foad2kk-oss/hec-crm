import { NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";
import { getSessionUser } from "@/lib/auth/server";
import { discoveryBatchSize, discoveryEngine, runDiscoveryBatch, sanitizeLead } from "@/lib/ai/discovery-run";
import { DISCOVERY_QUERIES } from "@/lib/ai/discovery-agent";
import { aiErrorResponse } from "@/lib/ai/http";

// Each click runs a small batch (a few web searches in parallel); give it room on Vercel.
export const maxDuration = 60;

// Single fixed id so the rotating position is stored in activity_log without any schema change.
const DISCOVERY_STATE_ID = "00000000-0000-0000-0000-0000000d15c0";

function normalizeName(name: string) {
  return name
    .toLowerCase()
    .replace(/[؀-ۿ\s]*شركة|مصنع|مؤسسة/g, "")
    .replace(/\b(co|company|inc|llc|ltd|factory|co\.)\b/g, "")
    .replace(/[^a-z0-9؀-ۿ]/g, "")
    .trim();
}

/** Tells the UI which engine the button will use, so it can warn before spending money. */
export async function GET() {
  if (!(await getSessionUser())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({
    engine: discoveryEngine(), // "free" (Tavily + Gemini) | "openai" (paid) | "none"
    batchSize: discoveryBatchSize(),
    totalQueries: DISCOVERY_QUERIES.length,
  });
}

/**
 * Triggered manually from the Discovery Feed UI ("Run discovery now"), or on a schedule
 * (GitHub Actions) with the CRON_SECRET bearer token. Runs the NEXT batch of queries, wrapping
 * around the list across clicks. Uses the free Tavily + Gemini engine when configured,
 * otherwise OpenAI's paid web_search.
 */
export async function POST(request: Request) {
  const isCron = !!process.env.CRON_SECRET && request.headers.get("authorization") === `Bearer ${process.env.CRON_SECRET}`;
  const user = isCron ? null : await getSessionUser();
  if (!isCron && !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const state = await queryOne<{ next_offset: string | null }>(
      `select meta->>'next_offset' as next_offset from activity_log
       where entity_type = 'discovery' order by created_at desc limit 1`
    );
    const offset = Number(state?.next_offset ?? 0) || 0;

    const batch = await runDiscoveryBatch(offset);

    const [existingLeads, existingClients] = await Promise.all([
      query<{ company: string }>("select company from discovered_leads order by created_at desc limit 2000"),
      query<{ company_name: string }>("select company_name from clients"),
    ]);
    const knownNames = new Set([
      ...existingLeads.map((r) => normalizeName(r.company)),
      ...existingClients.map((r) => normalizeName(r.company_name)),
    ]);

    let inserted = 0;
    for (const { query: searchQuery, leads } of batch.results) {
      for (const raw of leads) {
        const lead = sanitizeLead(raw);
        if (!lead.company) continue;
        const key = normalizeName(lead.company);
        if (!key || knownNames.has(key)) continue;
        knownNames.add(key);

        try {
          await query(
            `insert into discovered_leads
               (company, project, location, source_link, estimated_project_size, industry, investment_value,
                confidence_score, ai_summary, suggested_action, search_query, raw_result)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb)`,
            [
              lead.company, lead.project, lead.location, lead.source_link, lead.estimated_project_size,
              lead.industry, lead.investment_value, lead.confidence_score, lead.ai_summary,
              lead.suggested_action, searchQuery, JSON.stringify({ ...raw, engine: batch.engine }),
            ]
          );
          inserted++;
        } catch (rowErr) {
          console.error("discovery: skipped a lead that failed to insert", rowErr); // never let one bad row abort the batch
        }
      }
    }

    // Remember where the next click should continue from.
    await query(
      `insert into activity_log (entity_type, entity_id, action, actor_id, meta)
       values ('discovery', $1, 'discovery_run', $2, $3::jsonb)`,
      [DISCOVERY_STATE_ID, user?.id ?? null, JSON.stringify({ next_offset: batch.nextOffset, engine: batch.engine, inserted })]
    );

    return NextResponse.json({
      ok: true,
      engine: batch.engine,
      queriesRun: batch.results.length,
      leadsInserted: inserted,
      stoppedEarly: batch.stoppedEarly,
    });
  } catch (err) {
    return aiErrorResponse(err, "Discovery run failed");
  }
}
