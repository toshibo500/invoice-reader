import { readdirSync } from "node:fs";
import { pool } from "./db.js";
import { extractInvoice } from "./extract.js";
import { validate, type Vendor } from "./validate.js";

const MODEL = "gpt-4.1-mini";
const { rows: vendors } = await pool.query<Vendor>("select * from vendors");
const files = readdirSync("samples/pdf").filter((f) => f.endsWith(".pdf")).sort();

for (const file of files) {
  const r = await extractInvoice(`samples/pdf/${file}`, MODEL);
  if (!r.invoice) {
    console.error("✗ 読み取り失敗", file);
    continue;
  }
  const { issues, vendor } = validate(r.invoice, vendors);
  // ステータスを決めるのはコード。AIの出力では決めない
  const status = issues.length > 0 ? "needs_review" : "extracted";

  const client = await pool.connect();
  try {
    await client.query("begin");
    const { rows } = await client.query(
      `insert into invoices (file_name, status, vendor_id, extracted, issues)
       values ($1, $2, $3, $4, $5) returning id`,
      [file, status, vendor?.id ?? null, JSON.stringify(r.invoice), JSON.stringify(issues)],
    );
    await client.query(
      `insert into processing_logs (invoice_id, step, model, input_tokens, output_tokens, cost_jpy, ms, detail)
       values ($1, 'extract', $2, $3, $4, $5, $6, $7)`,
      [rows[0].id, MODEL, r.usage.input, r.usage.output, r.cost_jpy, r.ms,
       JSON.stringify({ issues: issues.map((i) => i.code) })],
    );
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
  console.log(`${status === "needs_review" ? "要確認" : "OK　　"}  ${file}  ${issues.map((i) => i.code).join(", ")}`);
}
await pool.end();