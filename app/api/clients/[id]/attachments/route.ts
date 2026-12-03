import { authed, bad, ok } from "@/lib/api";
import { query, queryOne } from "@/lib/db";
import { UploadError, readUpload, saveFile } from "@/lib/upload";

export const GET = authed(async (_req, { params }) => {
  return ok(await query("select * from attachments where client_id = $1 order by created_at desc", [params.id]));
});

export const POST = authed(async (req, { params }, user) => {
  try {
    const { file, buffer } = await readUpload(await req.formData());
    const fileId = await saveFile({ name: file.name, mimeType: file.type, buffer, userId: user.id });
    const row = await queryOne(
      `insert into attachments (client_id, file_id, file_name, mime_type, size_bytes, uploaded_by)
       values ($1, $2, $3, $4, $5, $6) returning *`,
      [params.id, fileId, file.name, file.type || null, buffer.length, user.id]
    );
    return ok(row, 201);
  } catch (err) {
    if (err instanceof UploadError) return bad(err.message);
    throw err;
  }
});
