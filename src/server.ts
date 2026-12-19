import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { html } from "hono/html";
import { readFileSync } from "node:fs";
import { pool } from "./db.js";
import { validate, type Issue, type Vendor } from "./validate.js";
import type { Invoice } from "./schema.js";

const app = new Hono();

type Row = { id: number; file_name: string; status: string; extracted: Invoice; issues: Issue[]; vendor_id: string | null };
type Bank = NonNullable<Invoice["bank"]>;

const STATUS: Record<string, string> = {
  extracted: "承認待ち", needs_review: "要確認", registered: "登録済み", rejected: "差し戻し",
};

// 画面で直せる項目（明細は表示のみ。直す必要があれば差し戻す）
const FIELDS = [
  ["vendor_name", "請求元"], ["registration_number", "登録番号"], ["invoice_number", "請求書番号"],
  ["issue_date", "発行日"], ["due_date", "支払期日"], ["total", "合計（円）"],
  ["bank.bank_name", "銀行"], ["bank.branch_name", "支店"], ["bank.account_type", "種別"],
  ["bank.account_number", "口座番号"], ["bank.account_holder", "口座名義"],
] as const;

const get = (inv: Invoice, key: string): string => {
  const v = key.startsWith("bank.") ? inv.bank?.[key.slice(5) as keyof Bank] : (inv as any)[key];
  return v === null || v === undefined ? "" : String(v);
};

function applyForm(base: Invoice, form: Record<string, unknown>): Invoice {
  const inv: Invoice = structuredClone(base);
  for (const [key] of FIELDS) {
    const v = String(form[key] ?? "").trim();
    if (key.startsWith("bank.")) {
      inv.bank ??= { bank_name: "", branch_name: "", account_type: "", account_number: "", account_holder: "" };
      inv.bank[key.slice(5) as keyof Bank] = v;
    } else if (key === "total") {
      inv.total = v === "" ? null : Number(v.replace(/[,，]/g, ""));
    } else {
      (inv as any)[key] = v === "" ? null : v;
    }
  }
  inv.unreadable = []; // 人が確認したので「読めなかった」は解消。空欄なら missing で引っかかる
  return inv;
}

const loadInvoice = async (id: string) =>
  (await pool.query<Row>("select * from invoices where id = $1", [id])).rows[0];
const loadVendors = async () => (await pool.query<Vendor>("select * from vendors")).rows;

// hono/html の html`...` は、${} に入れた文字列を自動でエスケープする
// （請求書の中の文字が、HTMLやスクリプトとして動かない）
const page = (title: string, body: unknown) => html`<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><title>${title}</title><style>
body{font-family:sans-serif;margin:16px;color:#222}
table{border-collapse:collapse;margin:8px 0}td,th{border:1px solid #ccc;padding:4px 8px;font-size:14px}
.wrap{display:flex;gap:16px}.wrap iframe{width:50%;height:90vh;border:1px solid #ccc}
.form{flex:1}.f{margin-bottom:8px}.f label{display:block;font-size:12px;color:#555}
.f input{width:100%;padding:4px;font-size:14px;box-sizing:border-box}
.flag input{background:#fff3cd;border:2px solid #e0a800}.msg{font-size:12px;color:#a15c00}
.err{background:#fde2e2;padding:8px;margin:8px 0}.issues{background:#fff3cd;padding:8px;margin:8px 0}
</style></head><body>${body}</body></html>`;

function detailPage(row: Row, inv: Invoice, issues: Issue[], error?: string) {
  const editable = row.status === "extracted" || row.status === "needs_review";
  const flagged = (key: string) =>
    issues.filter((i) => i.field === key || (key.startsWith("bank.") && i.field === "bank"));
  return page(`請求書 ${row.id}`, html`
    <p><a href="/">← 一覧へ</a></p>
    <h1>請求書 ${row.id}（${STATUS[row.status]}）</h1>
    ${error ? html`<div class="err">${error}</div>` : ""}
    ${issues.length ? html`<div class="issues"><b>要確認</b><ul>
      ${issues.map((i) => html`<li>${i.field}：${i.message}</li>`)}</ul></div>` : ""}
    <div class="wrap">
      <iframe src="/invoices/${row.id}/pdf"></iframe>
      <div class="form">
        <form method="post" action="/invoices/${row.id}/approve">
          ${FIELDS.map(([key, label]) => {
            const f = flagged(key);
            return html`<div class="f ${f.length ? "flag" : ""}"><label>${label}</label>
              <input name="${key}" value="${get(inv, key)}" ${editable ? "" : "disabled"}>
              ${f.map((i) => html`<div class="msg">${i.message}</div>`)}</div>`;
          })}
          <h3>明細</h3>
          <table><tr><th>品目</th><th>数量</th><th>単価</th><th>税率</th><th>金額</th></tr>
            ${inv.lines.map((l) => html`<tr><td>${l.description}</td><td>${l.quantity}</td>
              <td>${l.unit_price}</td><td>${l.tax_rate}%</td><td>${l.amount}</td></tr>`)}</table>
          <table>${inv.tax_summary.map((t) => html`<tr><th>${t.rate}%対象</th><td>${t.subtotal}</td>
            <th>消費税</th><td>${t.tax}</td></tr>`)}</table>
          ${editable ? html`
            <p><label><input type="checkbox" name="confirm" value="1"> 要確認の項目をPDFと見比べて確認した</label></p>
            <p><input name="note" placeholder="メモ（任意）" style="width:100%"></p>
            <button>承認して登録</button>` : ""}
        </form>
        ${editable ? html`
          <form method="post" action="/invoices/${row.id}/reject" style="margin-top:16px">
            <input name="reason" placeholder="差し戻しの理由" required style="width:70%"> <button>差し戻し</button>
          </form>
          ${issues.some((i) => i.code === "unknown_vendor") ? html`
            <form method="post" action="/invoices/${row.id}/register-vendor" style="margin-top:16px">
              <button>この請求元を取引先マスタに登録</button></form>` : ""}` : ""}
      </div>
    </div>`);
}

// 一覧
app.get("/", async (c) => {
  const { rows } = await pool.query(
    `select i.id, i.file_name, i.status, i.issues, v.name as vendor
     from invoices i left join vendors v on v.id = i.vendor_id order by i.id`);
  return c.html(page("請求書一覧", html`<h1>請求書一覧</h1>
    <table><tr><th>ID</th><th>ファイル</th><th>取引先</th><th>状態</th><th>要確認の理由</th></tr>
    ${rows.map((r) => html`<tr><td><a href="/invoices/${r.id}">${r.id}</a></td><td>${r.file_name}</td>
      <td>${r.vendor ?? "（マスタにない）"}</td><td>${STATUS[r.status]}</td>
      <td>${r.issues.map((i: Issue) => i.code).join(", ")}</td></tr>`)}</table>`));
});

// PDF（ファイル名はURLから受け取らず、DBから引く。パスの書き換えを防ぐ）
app.get("/invoices/:id/pdf", async (c) => {
  const row = await loadInvoice(c.req.param("id"));
  if (!row) return c.notFound();
  return c.body(readFileSync(`samples/pdf/${row.file_name}`), 200, { "Content-Type": "application/pdf" });
});

// 詳細
app.get("/invoices/:id", async (c) => {
  const row = await loadInvoice(c.req.param("id"));
  if (!row) return c.notFound();
  return c.html(detailPage(row, row.extracted, row.issues));
});

// 承認して登録
app.post("/invoices/:id/approve", async (c) => {
  const row = await loadInvoice(c.req.param("id"));
  if (!row) return c.notFound();
  const form = await c.req.parseBody();
  const inv = applyForm(row.extracted, form);

  // 人が直した値で、もう一度検証する
  const { issues, vendor } = validate(inv, await loadVendors());
  if (!vendor) {
    return c.html(detailPage(row, inv, issues, "取引先マスタに登録してから承認してください"));
  }
  if (issues.length > 0 && form.confirm !== "1") {
    return c.html(detailPage(row, inv, issues,
      "要確認の項目が残っています。PDFと見比べて確認したら、チェックを入れて承認してください"));
  }

  const corrections = FIELDS.map(([k]) => k)
    .filter((k) => get(row.extracted, k) !== get(inv, k))
    .map((k) => ({ field: k, ai: get(row.extracted, k), human: get(inv, k) }));

  const client = await pool.connect();
  try {
    await client.query("begin");
    // status の条件で、二重承認（2人が同時に押すなど）を防ぐ
    const upd = await client.query(
      `update invoices set status = 'registered', vendor_id = $2, invoice_number = $3, issue_date = $4,
         due_date = $5, total = $6, bank = $7, tax_summary = $8, reviewed_at = now(), review_note = $9
       where id = $1 and status in ('extracted', 'needs_review')`,
      [row.id, vendor.id, inv.invoice_number, inv.issue_date, inv.due_date, inv.total,
       JSON.stringify(inv.bank), JSON.stringify(inv.tax_summary), String(form.note ?? "") || null]);
    if (upd.rowCount === 0) throw new Error("この請求書はすでに処理されています");
    for (const [n, l] of inv.lines.entries()) {
      await client.query(`insert into invoice_lines values ($1, $2, $3, $4, $5, $6, $7)`,
        [row.id, n + 1, l.description, l.quantity, l.unit_price, l.amount, l.tax_rate]);
    }
    for (const x of corrections) {
      await client.query(
        `insert into corrections (invoice_id, field, ai_value, human_value) values ($1, $2, $3, $4)`,
        [row.id, x.field, JSON.stringify(x.ai), JSON.stringify(x.human)]);
    }
    await client.query(`insert into processing_logs (invoice_id, step, detail) values ($1, 'approve', $2)`,
      [row.id, JSON.stringify({ remaining_issues: issues.map((i) => i.code), corrections: corrections.length })]);
    await client.query("commit");
  } catch (e: any) {
    await client.query("rollback");
    const msg = e.code === "23505"
      ? "同じ取引先・請求書番号の請求書がすでに登録されています（二重登録）" : e.message;
    return c.html(detailPage(row, inv, issues, msg));
  } finally {
    client.release();
  }
  return c.redirect("/");
});

// 差し戻し
app.post("/invoices/:id/reject", async (c) => {
  const id = c.req.param("id");
  const { reason } = await c.req.parseBody();
  const upd = await pool.query(
    `update invoices set status = 'rejected', reviewed_at = now(), review_note = $2
     where id = $1 and status in ('extracted', 'needs_review')`, [id, String(reason)]);
  if (upd.rowCount) {
    await pool.query(`insert into processing_logs (invoice_id, step, detail) values ($1, 'reject', $2)`,
      [id, JSON.stringify({ reason })]);
  }
  return c.redirect("/");
});

// マスタにない請求元をマスタに登録し、検証し直す
// ※実務では、請求書を処理する人とマスタを登録する人を分ける（不正な口座の登録を防ぐため）
app.post("/invoices/:id/register-vendor", async (c) => {
  const row = await loadInvoice(c.req.param("id"));
  if (!row) return c.notFound();
  const inv = row.extracted;
  if (!inv.vendor_name || !inv.bank) {
    return c.html(detailPage(row, inv, row.issues, "請求元と振込先が読み取れていないため登録できません"));
  }
  const { rows } = await pool.query("select count(*)::int as n from vendors");
  const id = `V${String(rows[0].n + 1).padStart(3, "0")}`;
  const b = inv.bank;
  await pool.query(`insert into vendors values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [id, inv.vendor_name, inv.registration_number, b.bank_name, b.branch_name,
     b.account_type, b.account_number, b.account_holder]);
  const { issues, vendor } = validate(inv, await loadVendors());
  await pool.query(`update invoices set issues = $2, vendor_id = $3, status = $4 where id = $1`,
    [row.id, JSON.stringify(issues), vendor?.id ?? null, issues.length ? "needs_review" : "extracted"]);
  await pool.query(`insert into processing_logs (invoice_id, step, detail) values ($1, 'register_vendor', $2)`,
    [row.id, JSON.stringify({ vendor_id: id, name: inv.vendor_name, account_number: b.account_number })]);
  return c.redirect(`/invoices/${row.id}`);
});

serve({ fetch: app.fetch, port: 3000, hostname: "0.0.0.0" });
console.log("http://localhost:3000");