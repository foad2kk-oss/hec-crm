import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { queryOne } from "@/lib/db";
import { SESSION_COOKIE, signSessionToken, type SessionUser } from "@/lib/auth/token";
import { sessionCookieOptions } from "@/lib/auth/server";

const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

interface ProfileRow extends SessionUser {
  password_hash: string;
  full_name: string;
}

export async function POST(request: Request) {
  const { email, password } = (await request.json().catch(() => ({}))) as { email?: string; password?: string };
  if (!email || !password) {
    return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
  }

  const row = await queryOne<ProfileRow>(
    "select id, email, full_name, role, password_hash from profiles where lower(email) = lower($1)",
    [email.trim()]
  );

  // Compare against a dummy hash when the user doesn't exist so response time doesn't reveal which emails are registered.
  const hash = row?.password_hash ?? DUMMY_HASH;
  const valid = await bcrypt.compare(password, hash);
  if (!row || !valid) {
    return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
  }

  const user: SessionUser = { id: row.id, email: row.email, name: row.full_name, role: row.role };
  const token = await signSessionToken(user);
  const res = NextResponse.json({ user });
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
  return res;
}
