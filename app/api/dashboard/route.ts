import { authed, ok } from "@/lib/api";
import { query, queryOne } from "@/lib/db";

// One round trip for everything the dashboard (and the reports page) needs.
export const GET = authed(async () => {
  const [kpis, funnel, bySource, byCity, byIndustry, engineerPerf, upcomingFollowups] = await Promise.all([
    queryOne("select * from v_dashboard_kpis"),
    query("select * from v_pipeline_funnel"),
    query("select * from v_leads_by_source"),
    query("select * from v_leads_by_city limit 8"),
    query("select * from v_leads_by_industry"),
    query("select * from v_engineer_performance order by won_revenue desc"),
    query(
      `select id, company_name, next_followup from clients
       where next_followup is not null and next_followup >= now()
       order by next_followup asc limit 6`
    ),
  ]);
  return ok({ kpis, funnel, bySource, byCity, byIndustry, engineerPerf, upcomingFollowups });
});
