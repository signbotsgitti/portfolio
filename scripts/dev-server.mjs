// Lokaler Entwicklungs-Server ohne Supabase: statische Dateien aus public/ und die pf_*-Funktionen
// wie bei PostgREST, auf einer PGlite-Datenbank (Daten nur im Speicher).
// Start: node scripts/dev-server.mjs [port]
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const PORT = Number(process.argv[2] ?? 8790);
const ROOT = new URL("../public/", import.meta.url).pathname;
const MIME = { ".html": "text/html; charset=utf-8", ".js": "application/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml" };

const db = new PGlite();
await db.exec("do $$ begin if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if; if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if; end $$;");
if (!process.env.DEV_OHNE_SCHEMA) await db.exec(readFileSync(new URL("../supabase/2026-12-07-portfolio-schema.sql", import.meta.url), "utf8"));

async function rpc(fn, params) {
  if (!/^pf_[a-z_]+$/.test(fn)) return [404, { code: "PGRST202", message: "Could not find the function" }];
  const keys = Object.keys(params ?? {});
  try {
    const r = await db.query(`select public.${fn}(${keys.map((k, i) => `${k} := $${i + 1}`).join(", ")}) as result`, keys.map((k) => params[k]));
    return [200, r.rows[0].result];
  } catch (err) {
    const code = err.code ?? "";
    if (code === "42883") return [404, { code: "PGRST202", message: `Could not find the function public.${fn}` }];
    return [/^PT\d{3}$/.test(code) ? Number(code.slice(2)) : 400, { message: err.message?.replace(/^.*?error:\s*/i, ""), code }];
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const send = (status, body, type = "application/json") => { res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" }); res.end(body); };
  if (url.pathname.startsWith("/rest/v1/rpc/") && req.method === "POST") {
    let raw = ""; for await (const c of req) raw += c;
    const [status, body] = await rpc(url.pathname.slice("/rest/v1/rpc/".length), raw ? JSON.parse(raw) : {});
    console.log(`${req.method} ${url.pathname} ${status}`);
    return send(status, JSON.stringify(body));
  }
  if (url.pathname === "/config.js") return send(200, 'export const SUPABASE_URL = ""; export const SUPABASE_ANON_KEY = "dev";', MIME[".js"]);
  let file = normalize(join(ROOT, decodeURIComponent(url.pathname)));
  if (!file.startsWith(ROOT)) return send(403, "forbidden", "text/plain");
  if (file.endsWith("/")) file += "index.html";
  if (!existsSync(file)) return send(404, "not found", "text/plain");
  send(200, readFileSync(file), MIME[extname(file)] ?? "application/octet-stream");
}).listen(PORT, "127.0.0.1", () => console.log(`Dev-Server: http://127.0.0.1:${PORT}/`));
