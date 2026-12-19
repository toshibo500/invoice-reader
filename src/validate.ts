import type { Invoice } from "./schema.js";

export type Vendor = {
  id: string; name: string; registration_number: string;
  bank_name: string; branch_name: string; account_type: string;
  account_number: string; account_holder: string;
};
export type Issue = { code: string; field: string; message: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const REG = /^T\d{13}$/;
const RATES = [8, 10];
const yen = (n: number) => `${n.toLocaleString("ja-JP")}円`;
const norm = (s: string) => s.normalize("NFKC").replace(/\s/g, "");

// 名前の照合用：全角半角、空白、括弧、法人の略記（カ）（カ など）の揺れをなくす
// 括弧と隣り合う略記だけを消すので、「カワサキ」のような名前は削らない
export function normalizeName(s: string) {
  return s.normalize("NFKC")
    .replace(/\((カ|ユ|ド|ザイ)\)?|(カ|ユ|ド|ザイ)\)/g, "")
    .replace(/株式会社|合同会社|有限会社/g, "")
    .replace(/[\s()]/g, "");
}

export function validate(inv: Invoice, vendors: Vendor[]) {
  const issues: Issue[] = [];
  const add = (code: string, field: string, message: string) => issues.push({ code, field, message });

  // 1. 形式
  for (const f of inv.unreadable) add("unreadable", f, "AIが読み取れなかった");
  const required = ["vendor_name", "registration_number", "invoice_number", "issue_date", "due_date", "total", "bank"] as const;
  for (const f of required) {
    if (inv[f] === null && !inv.unreadable.includes(f)) add("missing", f, "記載がない");
  }
  if (inv.lines.length === 0) add("missing", "lines", "明細がない");
  if (inv.registration_number && !REG.test(inv.registration_number)) {
    add("registration_format", "registration_number", "登録番号は T＋13桁");
  }
  for (const f of ["issue_date", "due_date"] as const) {
    const v = inv[f];
    if (v && !DATE.test(v)) add("date_format", f, "日付の形式が正しくない");
  }

  // 2. 計算
  inv.lines.forEach((l, i) => {
    if (!RATES.includes(l.tax_rate)) add("tax_rate_invalid", `lines.${i}.tax_rate`, `税率が ${l.tax_rate}%`);
    if (l.quantity * l.unit_price !== l.amount) {
      add("line_amount_mismatch", `lines.${i}.amount`, `数量×単価は ${yen(l.quantity * l.unit_price)}`);
    }
  });
  for (const t of inv.tax_summary) {
    const sub = inv.lines.filter((l) => l.tax_rate === t.rate).reduce((s, l) => s + l.amount, 0);
    if (sub !== t.subtotal) add("subtotal_mismatch", `tax_summary.${t.rate}`, `${t.rate}%の明細の合計は ${yen(sub)}`);
    // 端数処理は請求元によって違うので、切り捨て・四捨五入・切り上げのどれかに合えばよい
    const raw = (t.subtotal * t.rate) / 100;
    if (![Math.floor(raw), Math.round(raw), Math.ceil(raw)].includes(t.tax)) {
      add("tax_mismatch", `tax_summary.${t.rate}`, `${t.rate}%の消費税は ${yen(Math.floor(raw))}〜${yen(Math.ceil(raw))}`);
    }
  }
  const sum = inv.tax_summary.reduce((s, t) => s + t.subtotal + t.tax, 0);
  if (inv.total !== null && inv.total !== sum) add("total_mismatch", "total", `小計＋消費税は ${yen(sum)}`);

  // 3. 論理
  if (inv.issue_date && inv.due_date && DATE.test(inv.issue_date) && DATE.test(inv.due_date)
      && inv.due_date < inv.issue_date) {
    add("due_before_issue", "due_date", "支払期日が発行日より前");
  }

  // 4. マスタ照合：登録番号で探し、なければ名前で探す
  const vendor =
    vendors.find((v) => v.registration_number === inv.registration_number) ??
    vendors.find((v) => inv.vendor_name && normalizeName(v.name) === normalizeName(inv.vendor_name)) ??
    null;
  if (!vendor) {
    add("unknown_vendor", "vendor_name", "取引先マスタにない");
  } else if (inv.bank) {
    // 口座番号・銀行・支店は厳密に、名義だけは表記の揺れを吸収して比べる
    const b = inv.bank;
    const same =
      norm(b.bank_name) === norm(vendor.bank_name) &&
      norm(b.branch_name) === norm(vendor.branch_name) &&
      norm(b.account_type) === norm(vendor.account_type) &&
      norm(b.account_number) === norm(vendor.account_number) &&
      normalizeName(b.account_holder) === normalizeName(vendor.account_holder);
    if (!same) {
      add("bank_mismatch", "bank",
        `マスタの振込先：${vendor.bank_name} ${vendor.branch_name} ${vendor.account_type} ${vendor.account_number} ${vendor.account_holder}`);
    }
  }

  return { issues, vendor };
}