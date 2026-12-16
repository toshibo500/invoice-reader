import type { Invoice } from "./schema.js";

const yen = (n: number) => n.toLocaleString("ja-JP");
const jp = (s: string) => { const [y, m, d] = s.split("-"); return `${y}年${+m}月${+d}日`; };

export function renderHtml(inv: Invoice, note?: string) {
  const b = inv.bank!;
  const rows = inv.lines.map((l) => `<tr><td>${l.description}${l.tax_rate === 8 ? " ※" : ""}</td>
    <td class="n">${l.quantity}</td><td class="n">${yen(l.unit_price)}</td>
    <td class="n">${l.tax_rate}%</td><td class="n">${yen(l.amount)}</td></tr>`).join("");
  const sums = inv.tax_summary.map((t) => `<tr><th>${t.rate}%対象</th><td class="n">${yen(t.subtotal)}</td>
    <th>消費税</th><td class="n">${yen(t.tax)}</td></tr>`).join("");
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><style>
    body{font-family:"Noto Sans CJK JP",sans-serif;font-size:10.5pt;color:#222}
    h1{text-align:center;letter-spacing:.5em;font-size:22pt}
    .row{display:flex;justify-content:space-between;gap:24px}
    table{width:100%;border-collapse:collapse;margin-top:12px}
    th,td{border:1px solid #888;padding:4px 6px} th{background:#eee;font-weight:normal}
    .n{text-align:right} .big{font-size:16pt;font-weight:bold} .note{font-size:8pt;color:#666}
  </style></head><body>
    <h1>請求書</h1>
    <div class="row">
      <div><p>株式会社サンプル商事 御中</p><p class="big">ご請求金額 ¥${yen(inv.total!)}-（税込）</p></div>
      <div><p>請求書番号：${inv.invoice_number}<br>発行日：${jp(inv.issue_date!)}<br>お支払期限：${jp(inv.due_date!)}</p>
        <p>${inv.vendor_name}<br>登録番号：${inv.registration_number}</p></div>
    </div>
    <table><thead><tr><th>品目</th><th>数量</th><th>単価</th><th>税率</th><th>金額</th></tr></thead><tbody>${rows}</tbody></table>
    <table style="width:60%;margin-left:auto">${sums}<tr><th colspan="3">合計</th><td class="n">${yen(inv.total!)}</td></tr></table>
    ${inv.tax_summary.some((t) => t.rate === 8) ? "<p>※は軽減税率（8%）対象</p>" : ""}
    <p>お振込先：${b.bank_name} ${b.branch_name} ${b.account_type} ${b.account_number}<br>口座名義：${b.account_holder}</p>
    ${note ? `<p class="note">${note}</p>` : ""}
  </body></html>`;
}