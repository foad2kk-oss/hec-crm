import { authed, notFound, ok } from "@/lib/api";
import { query, queryOne } from "@/lib/db";

interface LeadRow {
  id: string;
  company: string;
  industry: string | null;
  location: string | null;
  project: string | null;
  investment_value: number | null;
  ai_summary: string | null;
  status: string;
}

// Turns a discovered lead into a real client and marks the lead as converted (idempotent).
export const POST = authed(async (_req, { params }, user) => {
  const lead = await queryOne<LeadRow>("select * from discovered_leads where id = $1", [params.id]);
  if (!lead) return notFound("Lead not found");

  const existing = await queryOne<{ id: string }>("select id from clients where source_discovered_lead_id = $1", [lead.id]);
  if (existing) return ok({ id: existing.id });

  const client = await queryOne<{ id: string }>(
    `insert into clients
       (company_name, industry, city, project_status, estimated_budget, lead_source, notes,
        current_stage, source_discovered_lead_id, created_by, tags)
     values ($1, $2, $3, $4, $5, 'AI Discovery', $6, 'new_lead', $7, $8, array['ai-discovered'])
     returning id`,
    [lead.company, lead.industry, lead.location, lead.project, lead.investment_value, lead.ai_summary, lead.id, user.id]
  );

  await query("update discovered_leads set status = 'converted', converted_client_id = $1 where id = $2", [client!.id, lead.id]);
  return ok(client, 201);
});
