// Lokaler Entwicklungs-Server ohne Supabase: statische Dateien aus public/ und die pf_*-Funktionen
// wie bei PostgREST, auf einer PGlite-Datenbank (Daten nur im Speicher).
// Start: node scripts/dev-server.mjs [port]
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { kurseHandler } from "../supabase/functions/_shared/kurse.js";
import { kursquelle } from "./dev-kursquelle.mjs";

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

// Ersatz für die Edge Function „pf-kurse“: dieselbe Logik mit einer nachgestellten Kursquelle (scripts/dev-kursquelle.mjs).
// DEV_KURSE=an: Schlüssel hinterlegt; DEV_KURSE=<Zahl>: ebenso, nach so vielen Abrufen ist das Kontingent der Quelle
// erschöpft; DEV_KURSE=abgelehnt: die Quelle lehnt den Schlüssel ab; DEV_KURSE=404: die Funktion gibt es nicht;
// DEV_KURSE=wechsel: ein Wertpapier wechselt im Lauf an einen Börsenplatz in Dollar (siehe dev-kursquelle.mjs).
// Ohne Angabe: Funktion da, aber noch kein Schlüssel hinterlegt.
const KURSE = process.env.DEV_KURSE || "ohne";
const kurse = KURSE !== "404" ? kurseHandler({
  pruefeToken: async (token) => { await db.query("select public.pf_check($1)", [token]); },
  quelle: "alphavantage", schluessel: { alphavantage: KURSE === "ohne" ? "" : "dev" }, pause: 0, limit: Number(process.env.DEV_KURSE_LIMIT) || undefined,
  fetch: kursquelle({ kontingent: /^\d+$/.test(KURSE) ? Number(KURSE) : Infinity, abgelehnt: KURSE === "abgelehnt", wechsel: KURSE === "wechsel", log: (t) => console.log(`KURSQUELLE ${t}`) }),
}) : null;

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const send = (status, body, type = "application/json") => { res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" }); res.end(body); };
  if (url.pathname.startsWith("/rest/v1/rpc/") && req.method === "POST") {
    let raw = ""; for await (const c of req) raw += c;
    const [status, body] = await rpc(url.pathname.slice("/rest/v1/rpc/".length), raw ? JSON.parse(raw) : {});
    console.log(`${req.method} ${url.pathname} ${status}`);
    return send(status, JSON.stringify(body));
  }
  if (url.pathname === "/functions/v1/pf-kurse") {
    if (!kurse) return send(404, "not found", "text/plain");
    let raw = ""; for await (const c of req) raw += c;
    const antwort = await kurse(new Request(`http://localhost${url.pathname}`, { method: req.method, ...(req.method === "POST" ? { body: raw } : {}) }));
    console.log(`${req.method} ${url.pathname} ${antwort.status} ${(() => { try { return JSON.parse(raw).aktion; } catch { return ""; } })()}`);
    return send(antwort.status, await antwort.text());
  }
  // Ersatz für das Modul des Bank-Hubs (liegt im Betrieb unter …github.io/bankhub/): DEV_BANKHUB=<Datei> liefert sie,
  // DEV_BANKHUB=404 spielt einen nicht erreichbaren Hub; ohne Angabe ist der Hub „noch nicht eingerichtet“.
  if (url.pathname === "/bankhub/lib/anbindung-v1.js") {
    const hub = process.env.DEV_BANKHUB;
    if (hub === "404") return send(404, "not found", "text/plain");
    if (hub) return send(200, readFileSync(hub), MIME[".js"]);
    return send(200, 'export async function bankhubLaden() { return { schnittstelle: "bankhub-anbindung/1", stand: new Date().toISOString(), eingerichtet: false, freigaben: [], konten: [], umsaetze: [], uebersprungen: 0 }; }', MIME[".js"]);
  }
  if (url.pathname === "/config.js") return send(200, 'export const SUPABASE_URL = ""; export const SUPABASE_ANON_KEY = "dev";', MIME[".js"]);
  let file = normalize(join(ROOT, decodeURIComponent(url.pathname)));
  if (!file.startsWith(ROOT)) return send(403, "forbidden", "text/plain");
  if (file.endsWith("/")) file += "index.html";
  if (!existsSync(file)) return send(404, "not found", "text/plain");
  send(200, readFileSync(file), MIME[extname(file)] ?? "application/octet-stream");
}).listen(PORT, "127.0.0.1", () => console.log(`Dev-Server: http://127.0.0.1:${PORT}/`));
