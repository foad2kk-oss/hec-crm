import { authed, ok } from "@/lib/api";
import { query } from "@/lib/db";

// Removes the document and its stored file bytes together.
export const DELETE = authed(
  async (_req, { params }) => {
    await query(
      `with d as (delete from documents where id = $1 returning file_id)
       delete from files where id in (select file_id from d)`,
      [params.id]
    );
    return ok({ ok: true });
  },
  { adminOnly: true }
);
