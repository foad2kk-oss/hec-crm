import { authed, bad, ok } from "@/lib/api";
import { query } from "@/lib/db";
import { completeJson } from "@/lib/ai/clients";
import { aiErrorResponse } from "@/lib/ai/http";
import { PIPELINE_STAGES } from "@/types/database";

interface AiSearchFilters {
  industry: string | null;
  city: string | null;
  factory_type: string | null;
  min_budget: number | null;
  min_area: number | null;
  stage: string | null;
  lead_source: string | null;
}

export const POST = authed(async (req) => {
  const { query: userQuery } = (await req.json()) as { query?: string };
  if (!userQuery) return bad("query is required");

  let filters: AiSearchFilters;
  try {
    filters = await completeJson<AiSearchFilters>({
      system:
        "You translate natural-language searches (Arabic or English) over an industrial-leads CRM into a structured filter object. Respond with strict JSON: { industry, city, factory_type, min_budget, min_area, stage, lead_source } — use null for any field not mentioned. `stage` must be one of: new_lead, qualified, contacted, meeting_scheduled, proposal_requested, proposal_sent, negotiation, won, lost, delayed (or null).",
      prompt: `Query: "${userQuery}"`,
      maxTokens: 300,
    });
  } catch (err) {
    return aiErrorResponse(err);
  }

  // Build the WHERE clause from only the filters the model filled in. Values are always bound parameters.
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: (p: string) => string, value: unknown) => {
    params.push(value);
    where.push(sql(`$${params.length}`));
  };
  if (filters.industry) add((p) => `industry ilike ${p}`, `%${filters.industry}%`);
  if (filters.city) add((p) => `city ilike ${p}`, `%${filters.city}%`);
  if (filters.factory_type) add((p) => `factory_type ilike ${p}`, `%${filters.factory_type}%`);
  if (filters.min_budget) add((p) => `estimated_budget >= ${p}`, filters.min_budget);
  if (filters.min_area) add((p) => `estimated_area >= ${p}`, filters.min_area);
  // The model can hallucinate a stage name; an invalid enum value would make Postgres error out.
  if (filters.stage && (PIPELINE_STAGES as string[]).includes(filters.stage)) {
    add((p) => `current_stage = ${p}::pipeline_stage`, filters.stage);
  }
  if (filters.lead_source) add((p) => `lead_source ilike ${p}`, `%${filters.lead_source}%`);

  const results = await query(
    `select * from clients ${where.length ? "where " + where.join(" and ") : ""} order by created_at desc limit 50`,
    params
  );
  return ok({ filters, results });
});
