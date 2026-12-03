import { authed, bad, notFound, ok, profileJsonOrNull } from "@/lib/api";
import { query, queryOne, updateRow } from "@/lib/db";
import { CLIENT_FIELDS, emptyToNull } from "@/lib/fields";

export const GET = authed(async (_req, { params }) => {
  const row = await queryOne(
    `select c.*, ${profileJsonOrNull("p")} as assigned_engineer
     from clients c left join profiles p on p.id = c.assigned_engineer_id
     where c.id = $1`,
    [params.id]
  );
  return row ? ok(row) : notFound("Client not found");
});

export const PATCH = authed(async (req, { params }) => {
  const body = emptyToNull(await req.json());
  if ("company_name" in body && !body.company_name) return bad("company_name cannot be empty");
  const row = await updateRow("clients", params.id, body, CLIENT_FIELDS);
  return row ? ok(row) : notFound("Client not found");
});

// Deleting a client cascades to its meetings, attachments, scores and documents, so it is limited to admins/managers.
export const DELETE = authed(
  async (_req, { params }) => {
    await query("delete from clients where id = $1", [params.id]);
    return ok({ ok: true });
  },
  { adminOnly: true }
);
