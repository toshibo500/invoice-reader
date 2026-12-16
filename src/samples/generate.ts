import { chromium } from "playwright";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { cases } from "./cases.js";
import { vendors } from "./data.js";
import { renderHtml } from "../render.js";

for (const d of ["samples/pdf", "samples/truth", "samples/out"]) mkdirSync(d, { recursive: true });
writeFileSync("samples/vendors.json", JSON.stringify(vendors, null, 2));

const margin = { top: "20mm", bottom: "20mm", left: "15mm", right: "15mm" };
const browser = await chromium.launch();
const page = await browser.newPage();

for (const c of cases) {
  await page.setContent(renderHtml(c.invoice, c.note));
  const out = `samples/pdf/${c.id}.pdf`;
  if (c.scan) {
    // 一度PDFにしてから画像に変換し、画像だけのPDFに戻す（文字データが消える）
    const tmp = `samples/out/${c.id}`;
    await page.pdf({ path: `${tmp}.pdf`, format: "A4", margin });
    execFileSync("pdftoppm", ["-r", "100", "-gray", "-jpeg", "-jpegopt", "quality=60", `${tmp}.pdf`, tmp]);
    const imgs = readdirSync("samples/out")
      .filter((f) => f.startsWith(`${c.id}-`) && f.endsWith(".jpg")).sort()
      .map((f) => `samples/out/${f}`);
    execFileSync("img2pdf", [...imgs, "-o", out]);
  } else {
    await page.pdf({ path: out, format: "A4", margin });
  }
  const { id, title, expected_review, invoice } = c;
  writeFileSync(`samples/truth/${id}.json`, JSON.stringify({ id, title, expected_review, invoice }, null, 2));
  console.log("✓", id, title);
}
await browser.close();