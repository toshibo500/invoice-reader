import type { Invoice } from "../schema.js";

type Bank = NonNullable<Invoice["bank"]>;
export type Vendor = { id: string; name: string; registration_number: string; bank: Bank };

const bank = (branch: string, num: string, holder: string): Bank => ({
  bank_name: "サンプル銀行", branch_name: branch, account_type: "普通",
  account_number: num, account_holder: holder,
});

// 取引先マスタ（木曜にDBへ入れる）。会社名・銀行はすべて架空
export const vendors: Vendor[] = [
  { id: "V001", name: "株式会社みなとデザイン", registration_number: "T1010001000001", bank: bank("本店", "1234567", "カ）ミナトデザイン") },
  { id: "V002", name: "あおば印刷株式会社", registration_number: "T2010001000002", bank: bank("東口支店", "2345678", "アオバインサツ（カ") },
  { id: "V003", name: "株式会社さくらオフィスサプライ", registration_number: "T3010001000003", bank: bank("西支店", "3456789", "カ）サクラオフィスサプライ") },
  { id: "V004", name: "合同会社ひかりシステム", registration_number: "T4010001000004", bank: bank("本店", "4567890", "ド）ヒカリシステム") },
];

type Item = [description: string, quantity: number, unit_price: number, tax_rate: 8 | 10];
type Rounding = "floor" | "round" | "ceil";

export function makeInvoice(
  v: Vendor, no: string, issue: string, due: string, items: Item[], rounding: Rounding = "floor",
): Invoice {
  const lines = items.map(([description, quantity, unit_price, tax_rate]) =>
    ({ description, quantity, unit_price, amount: quantity * unit_price, tax_rate }));
  const tax_summary = [10, 8].flatMap((rate) => {
    const subtotal = lines.filter((l) => l.tax_rate === rate).reduce((s, l) => s + l.amount, 0);
    return subtotal === 0 ? [] : [{ rate, subtotal, tax: Math[rounding]((subtotal * rate) / 100) }];
  });
  const total = tax_summary.reduce((s, t) => s + t.subtotal + t.tax, 0);
  return {
    vendor_name: v.name, registration_number: v.registration_number, invoice_number: no,
    issue_date: issue, due_date: due, bank: structuredClone(v.bank),
    lines, tax_summary, total, unreadable: [],
  };
}

export const edit = (inv: Invoice, f: (i: Invoice) => void) => { f(inv); return inv; };