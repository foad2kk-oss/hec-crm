import { NextResponse } from "next/server";
import { authed, notFound } from "@/lib/api";
import { queryOne } from "@/lib/db";

interface FileRow {
  name: string;
  mime_type: string | null;
  data: Buffer;
}

export const GET = authed(async (_req, { params }) => {
  const file = await queryOne<FileRow>("select name, mime_type, data from files where id = $1", [params.id]);
  if (!file) return notFound("File not found");

  return new NextResponse(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.mime_type || "application/octet-stream",
      // RFC 5987 encoding so Arabic file names survive.
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "Cache-Control": "private, max-age=300",
    },
  });
});
