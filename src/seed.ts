import { readFileSync } from "node:fs";
import { pool } from "./db.js";

const vendors = JSON.parse(readFileSync("samples/vendors.json", "utf8"));
for (const v of vendors) {
  await pool.query(
    `insert into vendors values ($1, $2, $3, $4, $5, $6, $7, $8) on conflict (id) do nothing`,
    [v.id, v.name, v.registration_number, v.bank.bank_name, v.bank.branch_name,
     v.bank.account_type, v.bank.account_number, v.bank.account_holder],
  );
}
console.log(`取引先 ${vendors.length}件`);
await pool.end();