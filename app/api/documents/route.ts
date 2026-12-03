import { authed, bad, ok } from "@/lib/api";
import { query, queryOne } from "@/lib/db";
import { UploadError, readUpload, saveFile } from "@/lib/upload";

const DOC_TYPES = [
  "company_profile", "brochure", "technical_proposal", "financial_proposal",
  "contract", "meeting_minutes", "presentation", "other",
];

export const GET = authed(async () => {
  return ok(
    await query(
      `select d.*,
         case when c.id is null then null else json_build_object('company_name', c.company_name) end as client
       from documents d left join clients c on c.id = d.client_id
       order by d.created_at desc`
    )
  );
});

// multipart/form-data: file, name, type, client_id (optional)
export const POST = authed(async (req, _ctx, user) => {
  try {
    const form = await req.formData();
    const { file, buffer } = await readUpload(form);
    const type = String(form.get("type") ?? "other");
    if (!DOC_TYPES.includes(type)) return bad("Invalid document type");
    const name = String(form.get("name") || file.name);
    const clientId = (form.get("client_id") as string) || null;

    const fileId = await saveFile({ name: file.name, mimeType: file.type, buffer, userId: user.id });
    const doc = await queryOne(
      `insert into documents (client_id, name, type, file_id, created_by)
       values ($1, $2, $3::document_type, $4, $5) returning *`,
      [clientId, name, type, fileId, user.id]
    );
    return ok(doc, 201);
  } catch (err) {
    if (err instanceof UploadError) return bad(err.message);
    throw err;
  }
});
