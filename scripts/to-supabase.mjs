// Copies Flamingo's progress from a folder (the PC's .data/live, or a backup) into Supabase.
// Never overwrites: a row that already exists in Supabase stays as it is, so running it twice
// is safe. At the end it counts what's in Supabase, to compare with the folder.
//
//   node scripts/to-supabase.mjs [folder]            (default: .data/live)
//   node scripts/to-supabase.mjs [folder] --replace  the folder wins: updates rows that changed
//                                                    (only right before a server switches to Supabase)
//
// Reads SUPABASE_URL and SUPABASE_SECRET_KEY from the environment or .env.local (never prints them).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const replace = process.argv.includes("--replace");
const folder = path.resolve(process.argv.slice(2).find((a) => !a.startsWith("--")) ?? ".data/live");
if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = /^(SUPABASE_URL|SUPABASE_SECRET_KEY)=(.*)$/.exec(line.trim());
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
  }
}
const url = process.env.SUPABASE_URL?.replace(/\/+$/, "");
const key = process.env.SUPABASE_SECRET_KEY;
if (!url || !key) {
  console.error("Faltan SUPABASE_URL y SUPABASE_SECRET_KEY (en .env.local o en el entorno).");
  process.exit(1);
}
const headers = {
  apikey: key,
  ...(key.startsWith("eyJ") ? { authorization: `Bearer ${key}` } : {}),
  "content-type": "application/json",
};

const docs = [];
for (const dir of ["learners", "accounts"]) {
  const full = path.join(folder, dir);
  if (!existsSync(full)) continue;
  for (const name of readdirSync(full).filter((f) => f.endsWith(".json"))) {
    docs.push({ path: `${dir}/${name}`, body: JSON.parse(readFileSync(path.join(full, name), "utf8")), version: 1 });
  }
}
console.log(`En la carpeta: ${docs.filter((d) => d.path.startsWith("learners/")).length} alumnos, ${docs.filter((d) => d.path.startsWith("accounts/")).length} cuentas.`);

for (let i = 0; i < docs.length; i += 100) {
  const res = await fetch(`${url}/rest/v1/flamingo_docs`, {
    method: "POST",
    headers: { ...headers, prefer: `resolution=${replace ? "merge-duplicates" : "ignore-duplicates"},return=minimal` },
    body: JSON.stringify(docs.slice(i, i + 100)),
  });
  if (!res.ok) {
    console.error(`Falló al subir (${res.status}): ${(await res.text()).slice(0, 300)}`);
    process.exit(1);
  }
}

async function count(prefix) {
  const res = await fetch(`${url}/rest/v1/flamingo_docs?path=like.${prefix}*&select=path`, {
    headers: { ...headers, prefer: "count=exact", range: "0-0" },
  });
  return Number(res.headers.get("content-range")?.split("/")[1] ?? NaN);
}
console.log(`En Supabase: ${await count("learners/")} alumnos, ${await count("accounts/")} cuentas.`);
