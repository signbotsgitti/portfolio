// Testhelfer: PGlite mit dem Portfolio-Schema laden und pf_*-Funktionen wie PostgREST aufrufen.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

export const SCHEMA = new URL("../supabase/2026-12-07-portfolio-schema.sql", import.meta.url);
const ROLES = "do $$ begin if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if; if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if; end $$;";

export async function freshDb() {
  const db = new PGlite();
  await db.exec(ROLES);
  await db.exec(readFileSync(SCHEMA, "utf8"));
  return db;
}

/** Ruft eine pf_*-Funktion mit benannten Parametern auf. Wirft {status, message} wie PostgREST bei PTxxx. */
export async function rpc(db, fn, params = {}) {
  if (!/^pf_(setup|put|get)$/.test(fn)) { const e = new Error("Unbekannte Funktion"); e.status = 404; throw e; }
  const keys = Object.keys(params);
  try {
    const r = await db.query(`select public.${fn}(${keys.map((k, i) => `${k} := $${i + 1}`).join(", ")}) as result`, keys.map((k) => params[k]));
    return r.rows[0].result;
  } catch (err) {
    const code = err.code ?? "";
    const e = new Error(err.message?.replace(/^.*?error:\s*/i, "") ?? String(err));
    e.status = /^PT\d{3}$/.test(code) ? Number(code.slice(2)) : 400;
    e.code = code;
    throw e;
  }
}
