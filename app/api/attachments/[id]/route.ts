import { authed, ok } from "@/lib/api";
import { query } from "@/lib/db";

export const DELETE = authed(
  async (_req, { params }) => {
    await query(
      `with a as (delete from attachments where id = $1 returning file_id)
       delete from files where id in (select file_id from a)`,
      [params.id]
    );
    return ok({ ok: true });
  },
  { adminOnly: true }
);
