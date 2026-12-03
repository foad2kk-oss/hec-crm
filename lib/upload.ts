import { queryOne } from "@/lib/db";

// Files are stored in Postgres (bytea). Vercel's request body limit is ~4.5 MB and the
// Neon HTTP driver sends bytea as hex (2x size), so keep uploads comfortably small.
export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;

export class UploadError extends Error {}

export async function readUpload(form: FormData, field = "file") {
  const file = form.get(field);
  if (!(file instanceof File)) throw new UploadError("No file was uploaded");
  if (file.size === 0) throw new UploadError("The file is empty");
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new UploadError(`File is too large (max ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB)`);
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  return { file, buffer };
}

/** Stores the bytes and returns the new file id. */
export async function saveFile(opts: { name: string; mimeType: string; buffer: Buffer; userId: string }) {
  const row = await queryOne<{ id: string }>(
    `insert into files (name, mime_type, size_bytes, data, uploaded_by)
     values ($1, $2, $3, $4::bytea, $5) returning id`,
    [opts.name, opts.mimeType || null, opts.buffer.length, "\\x" + opts.buffer.toString("hex"), opts.userId]
  );
  return row!.id;
}
