import pg from "pg";
import OpenAI from "openai";

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const { rows } = await db.query("select version()");
console.log("DB:", rows[0].version.split(",")[0]);
await db.end();

const client = new OpenAI();
const res = await client.responses.create({
  model: "gpt-4.1-mini",
  input: "「OK」とだけ返してください",
});
console.log("OpenAI:", res.output_text);