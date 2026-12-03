// Creates (or resets the password of) a user.
//   node --env-file=.env.local scripts/create-user.mjs <email> "<Full Name>" <role> <password>
// role: admin | manager | sales_engineer   (default: sales_engineer)
// Tip: passing the password on the command line leaves it in your shell history — change it in Settings afterwards.
import bcrypt from "bcryptjs";
import { connect } from "./db.mjs";

const [email, fullName, role = "sales_engineer", password] = process.argv.slice(2);
if (!email || !fullName || !password) {
  console.error('Usage: node --env-file=.env.local scripts/create-user.mjs <email> "<Full Name>" <role> <password>');
  process.exit(1);
}
if (!["admin", "manager", "sales_engineer"].includes(role)) {
  console.error("role must be admin, manager or sales_engineer");
  process.exit(1);
}
if (password.length < 8) {
  console.error("Password must be at least 8 characters");
  process.exit(1);
}

const client = connect();
await client.connect();
const hash = await bcrypt.hash(password, 10);
const { rows } = await client.query(
  `insert into profiles (email, full_name, role, password_hash)
   values ($1, $2, $3::user_role, $4)
   on conflict (email) do update set full_name = excluded.full_name, role = excluded.role, password_hash = excluded.password_hash
   returning id, email, role`,
  [email.trim().toLowerCase(), fullName, role, hash]
);
console.log("User ready:", rows[0]);
await client.end();
