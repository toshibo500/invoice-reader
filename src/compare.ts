import { readdirSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: {
  dir: { type: "string", default: "samples/out/extracted/gpt-4.1-mini-auto" },
}});
const dir = values.dir!;

// 全角・半角と空白の違いは同じとみなす
const norm = (v: unknown) => (typeof v === "string" ? v.normalize("NFKC").replace(/\s/g, "") : v);

// { bank: { branch_name } , lines: [{ amount }] } → { "bank.branch_name", "lines.0.amount" }
function flatten(v: unknown, key = ""): Record<string, unknown> {
  if (v === null || typeof v !== "object") return { [key]: v };
  return Object.entries(v).reduce(
    (acc, [k, child]) => ({ ...acc, ...flatten(child, key ? `${key}.${k}` : k) }),
    {} as Record<string, unknown>,
  );
}

let fields = 0, correct = 0, perfect = 0, cost = 0, ms = 0;
const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();

for (const f of files) {
  const r = JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
  const truth = JSON.parse(readFileSync(`samples/truth/${f}`, "utf8"));
  const { unreadable: _, ...t } = truth.invoice;
  const expected = flatten(t);
  const got = flatten(r.invoice ?? {});

  const misses: string[] = [];
  for (const [k, v] of Object.entries(expected)) {
    fields++;
    if (norm(got[k]) === norm(v)) correct++;
    else misses.push(`${k}: 正解=${JSON.stringify(v)} 読み取り=${JSON.stringify(got[k])}`);
  }
  const extra = (r.invoice?.lines?.length ?? 0) - t.lines.length;
  if (extra > 0) misses.push(`lines: 余分な行が${extra}行`);

  if (misses.length === 0) perfect++;
  cost += r.cost_jpy ?? 0;
  ms += r.ms;
  const unread = r.invoice?.unreadable?.length ? `  unreadable=${r.invoice.unreadable.join(",")}` : "";
  console.log(`${misses.length === 0 ? "○" : "×"} ${truth.id}（${truth.title}）${unread}`);
  for (const m of misses.slice(0, 10)) console.log(`    ${m}`);
}

const n = files.length;
console.log(`\n項目の正答率 ${((correct / fields) * 100).toFixed(1)}%（${correct}/${fields}）`);
console.log(`全項目が正解の請求書 ${perfect}/${n}`);
console.log(`1件あたり ¥${(cost / n).toFixed(2)}、${Math.round(ms / n)}ms`);