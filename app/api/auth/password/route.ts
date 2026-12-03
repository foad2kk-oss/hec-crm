import bcrypt from "bcryptjs";
import { authed, bad, ok } from "@/lib/api";
import { query, queryOne } from "@/lib/db";

export const POST = authed(async (req, _ctx, user) => {
  const { currentPassword, newPassword } = (await req.json().catch(() => ({}))) as {
    currentPassword?: string;
    newPassword?: string;
  };
  if (!currentPassword || !newPassword) return bad("Both passwords are required");
  if (newPassword.length < 8) return bad("New password must be at least 8 characters");

  const row = await queryOne<{ password_hash: string }>("select password_hash from profiles where id = $1", [user.id]);
  if (!row || !(await bcrypt.compare(currentPassword, row.password_hash))) {
    return bad("Current password is incorrect", 401);
  }

  await query("update profiles set password_hash = $1 where id = $2", [await bcrypt.hash(newPassword, 10), user.id]);
  return ok({ ok: true });
});
