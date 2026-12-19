import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { extractInvoice, type Detail } from "./extract.js";

const { values } = parseArgs({ options: {
  model: { type: "string", default: "gpt-4.1-mini" },
  detail: { type: "string", default: "auto" },
  only: { type: "string" },
}});
const model = values.model!;
const detail = values.detail as Detail;

// 設定ごとにフォルダを分ける（土曜に low と high を比べるため）
const outDir = `samples/out/extracted/${model}-${detail}`;
mkdirSync(outDir, { recursive: true });

const ids = readdirSync("samples/pdf")
  .filter((f) => f.endsWith(".pdf"))
  .map((f) => f.replace(/\.pdf$/, ""))
  .filter((id) => !values.only || id.startsWith(values.only))
  .sort();

for (const id of ids) {
  try {
    const r = await extractInvoice(`samples/pdf/${id}.pdf`, model, detail);
    writeFileSync(`${outDir}/${id}.json`, JSON.stringify({ id, model, detail, ...r }, null, 2));
    console.log(`✓ ${id}  ${r.ms}ms  in=${r.usage.input} out=${r.usage.output}  ¥${r.cost_jpy?.toFixed(2)}`);
  } catch (e) {
    console.error(`✗ ${id}`, e instanceof Error ? e.message : e);
  }
}

const { values } = parseArgs({ options: {
  model: { type: "string", default: "gpt-4.1-mini" },
  detail: { type: "string", default: "low" },
  only: { type: "string" },
  run: { type: "string", default: "1" },
}});
// （中略）
const outDir = `samples/out/extracted/${model}-${detail}-run${values.run}`;