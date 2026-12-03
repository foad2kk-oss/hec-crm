import { authed, ok } from "@/lib/api";
import { query } from "@/lib/db";

export const GET = authed(async () => {
  return ok(await query("select * from discovered_leads order by date_found desc"));
});
