import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { validate, type Vendor } from "./validate.js";

const { values } = parseArgs({ options: {
  dir: { type: "string", default: "samples/out/extracted/gpt-4.1-mini-auto" },
  run: { type: "string", default: "1" },
}});
const dir = values.dir!;
const setting = dir.split("/").pop()!;

const vendors: Vendor[] = JSON.parse(readFileSync("samples/vendors.json", "utf8"))
  .map((v: any) => ({ id: v.id, name: v.name, registration_number: v.registration_number, ...v.bank }));

const norm = (v: unknown) => (typeof v === "string" ? v.normalize("NFKC").replace(/\s/g, "") : v);
function flatten(v: unknown, key = ""): Record<string, unknown> {
  if (v === null || typeof v !== "object") return { [key]: v };
  return Object.entries(v).reduce(
    (acc, [k, child]) => ({ ...acc, ...flatten(child, key ? `${key}.${k}` : k) }),
    {} as Record<string, unknown>);
}
const groupOf = (k: string) =>
  k.startsWith("bank.") ? "振込先" : k.startsWith("lines.") ? "明細"
  : k.startsWith("tax_summary.") ? "税率別小計" : "ヘッダー";

const acc: Record<string, { ok: number; all: number }> = {};
let shouldDetect = 0, detected = 0, clean = 0, falseAlarm = 0, cost = 0, ms = 0;
const cases: object[] = [];

const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
for (const f of files) {
  const r = JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
  const truth = JSON.parse(readFileSync(`samples/truth/${f}`, "utf8"));
  const { unreadable: _, ...t } = truth.invoice;
  const expected = flatten(t);
  const got = flatten(r.invoice ?? {});

  // 1. 読み取りの正答率（グループごと）
  let ok = 0;
  const misses: string[] = [];                                    // ← ①追加
  for (const [k, v] of Object.entries(expected)) {
    const g = groupOf(k);
    acc[g] ??= { ok: 0, all: 0 };
    acc[g].all++;
    if (norm(got[k]) === norm(v)) { acc[g].ok++; ok++; }
    else misses.push(`${k}: 正解=${JSON.stringify(v)} 読み取り=${JSON.stringify(got[k])}`);  // ← ②追加
  }

  // 2. 要確認の判定（AIの読み取り → 検証ルール）
  const codes = r.invoice ? [...new Set(validate(r.invoice, vendors).issues.map((i) => i.code))] : ["extract_failed"];
  const exp: string[] = truth.expected_review;
  let judge = "○";
  if (exp.length > 0) {
    shouldDetect++;
    if (exp.every((c) => codes.includes(c))) detected++; else judge = "見逃し";
  } else {
    clean++;
    if (codes.length > 0) { falseAlarm++; judge = "誤検知"; }
  }

  cost += r.cost_jpy ?? 0;
  ms += r.ms;
  cases.push({ id: truth.id, 項目: `${ok}/${Object.keys(expected).length}`, 判定: judge,
    要確認: codes.join(","), 入力トークン: r.usage.input, ms: r.ms, misses });
}

const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : "-");
const all = Object.values(acc).reduce((s, v) => ({ ok: s.ok + v.ok, all: s.all + v.all }), { ok: 0, all: 0 });
const summary = {
  setting, run: values.run, n: files.length,
  正答率: { 全体: pct(all.ok, all.all), ...Object.fromEntries(Object.entries(acc).map(([g, v]) => [g, pct(v.ok, v.all)])) },
  要確認の検出: `${detected}/${shouldDetect}`,
  誤検知: `${falseAlarm}/${clean}`,
  "1件あたりの費用（円）": +(cost / files.length).toFixed(3),
  "1件あたりの時間（ms）": Math.round(ms / files.length),
};

console.table(cases);
console.log(summary);
mkdirSync("eval/results", { recursive: true });
writeFileSync(`eval/results/${setting}-run${values.run}.json`, JSON.stringify({ summary, cases }, null, 2));