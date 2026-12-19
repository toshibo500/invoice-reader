import { readdirSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { validate, type Vendor } from "./validate.js";

const { values } = parseArgs({ options: { dir: { type: "string" } } });

const vendors: Vendor[] = JSON.parse(readFileSync("samples/vendors.json", "utf8"))
  .map((v: any) => ({ id: v.id, name: v.name, registration_number: v.registration_number, ...v.bank }));

let ok = 0;
const files = readdirSync("samples/truth").filter((f) => f.endsWith(".json")).sort();
for (const f of files) {
  const truth = JSON.parse(readFileSync(`samples/truth/${f}`, "utf8"));
  const inv = values.dir ? JSON.parse(readFileSync(`${values.dir}/${f}`, "utf8")).invoice : truth.invoice;
  const { issues } = validate(inv, vendors);
  const got = [...new Set(issues.map((i) => i.code))].sort();
  const exp = [...truth.expected_review].sort();
  const pass = JSON.stringify(got) === JSON.stringify(exp);
  if (pass) ok++;
  console.log(`${pass ? "○" : "×"} ${truth.id}  期待=[${exp}]  判定=[${got}]`);
  for (const i of issues) console.log(`    ${i.field}: ${i.message}`);
}
console.log(`\n${ok}/${files.length} 件が期待どおり`);