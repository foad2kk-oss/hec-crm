// Columns a request body is allowed to set, per table. Anything else (ids, timestamps,
// scores, created_by...) is controlled by the server and silently ignored if sent.

export const CLIENT_FIELDS = [
  "company_name", "contact_person", "position", "mobile", "email", "website",
  "commercial_registration", "industry", "factory_type", "city", "industrial_city",
  "project_status", "expected_construction_date", "estimated_budget", "estimated_area",
  "owner_name", "consultant", "contractor", "lead_source", "expected_revenue",
  "current_stage", "next_followup", "assigned_engineer_id", "notes", "tags",
  "last_contact", "source_discovered_lead_id",
] as const;

export const MEETING_FIELDS = [
  "client_id", "title", "starts_at", "ends_at", "location", "agenda", "minutes",
  "attendees", "assigned_engineer_id", "google_event_id",
] as const;

export const TASK_FIELDS = [
  "title", "description", "assigned_to", "client_id", "due_date", "priority", "status", "progress",
] as const;

/** Forms send "" for untouched inputs; the database wants NULL. */
export function emptyToNull(body: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body)) out[k] = v === "" ? null : v;
  return out;
}
