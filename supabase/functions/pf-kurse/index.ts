// Edge Function "pf-kurse": Tagesschlusskurse für die Bewertung der Depots in Tragweite. Logik: ../_shared/kurse.js
// Secrets: ALPHAVANTAGE_KEY oder EODHD_KEY (Schlüssel der Kursquelle), KURSE_QUELLE (alphavantage | eodhd; Vorgabe
// alphavantage), wahlweise KURSE_TAGESLIMIT und KURSE_PAUSE (Sekunden zwischen zwei Abrufen), OPENFIGI_KEY.
// Läuft ohne Supabase-JWT und prüft selbst das Token des App-Kennworts (pf_check).
import postgres from "npm:postgres@3.4.5";
import { kurseHandler } from "../_shared/kurse.js";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL") ?? "", { prepare: false, max: 2 });
const zahl = (name: string) => { const t = Deno.env.get(name); return t && /^\d+$/.test(t) ? Number(t) : undefined; };
Deno.serve(kurseHandler({
  pruefeToken: async (token: string) => { await sql.unsafe("select public.pf_check($1)", [token]); },
  quelle: Deno.env.get("KURSE_QUELLE") || "alphavantage",
  schluessel: { alphavantage: Deno.env.get("ALPHAVANTAGE_KEY") ?? "", eodhd: Deno.env.get("EODHD_KEY") ?? "" },
  limit: zahl("KURSE_TAGESLIMIT"),
  pause: zahl("KURSE_PAUSE"),
  figiKey: Deno.env.get("OPENFIGI_KEY") || undefined,
}));
