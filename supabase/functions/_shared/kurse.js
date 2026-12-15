// Tragweite – Kurse für die Bewertung der Depots zwischen zwei Abgleichen vom Surface.
// Fachliche Logik der Edge Function „pf-kurse“, ohne Deno: in Node getestet (test/kursfunktion.test.mjs).
//
// Die App kennt Stückzahlen und ISIN aus dem Datenstand vom Surface. Diese Funktion holt dazu Tagesschlusskurse bei einer
// Kursquelle mit Schlüssel. Der Schlüssel liegt nur hier als Secret; die App schickt ISIN oder Symbol und ihr Token.
// Abgelegt wird hier nichts: weder Wertpapiere noch Kurse. Was die App behält, liegt verschlüsselt im Fach „kurse“.
//
// Aufruf: POST, JSON { token, aktion, … }
//   status                        → { quelle, name, bereit, limit, pause }
//   symbole { isins: [ISIN] }     → { symbole: { ISIN: [{ s, w, platz }] }, offen: [ISIN] }   (über OpenFIGI, frei zugänglich)
//   kurs    { symbol }            → { ok: true, reihe: [[Tag, Schlusskurs]] } oder { ok: false, grund, hinweis }
//   fx      { waehrungen: [ISO] } → { fx: { USD: [[Tag, Kurs je Euro]] } }                     (Referenzkurse der EZB)
//
// Die Quelle ist austauschbar (Secret KURSE_QUELLE): alphavantage (Vorgabe) oder eodhd. Eine weitere Quelle braucht hier
// einen Eintrag in QUELLEN: Symbol je Börsenplatz, Adresse des Abrufs, Lesen der Antwort.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { ...CORS, "Content-Type": "application/json" } });

/** Höchstens so viele Schlusskurse je Wertpapier gehen an die App (genug, um auf einen älteren Bestand zu beziehen). */
export const FENSTER = 30;

/** Börsenplätze in der Reihenfolge des Vorrangs: Kennung bei OpenFIGI, Währung, Anhang des Symbols je Quelle. */
export const PLAETZE = [
  { code: "GY", platz: "Xetra", w: "EUR", alphavantage: ".DEX", eodhd: ".XETRA" },
  { code: "GF", platz: "Frankfurt", w: "EUR", alphavantage: ".FRK", eodhd: ".F" },
  { code: "NA", platz: "Amsterdam", w: "EUR", alphavantage: ".AMS", eodhd: ".AS" },
  { code: "US", platz: "USA", w: "USD", alphavantage: "", eodhd: ".US" },
];

const tagVor = (jetzt, tage) => new Date(jetzt.getTime() - tage * 86400000).toISOString().slice(0, 10);
const reihe = (paare) => paare.filter(([d, c]) => /^\d{4}-\d\d-\d\d$/.test(d) && Number.isFinite(c) && c > 0).sort((a, b) => a[0].localeCompare(b[0])).slice(-FENSTER);

export const QUELLEN = {
  alphavantage: {
    name: "Alpha Vantage", limit: 25, pause: 13, // kostenlos: 25 Abrufe am Tag; Abstand, um unter 5 je Minute zu bleiben
    url: (symbol, key) => `https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=${encodeURIComponent(symbol)}&outputsize=compact&apikey=${encodeURIComponent(key)}`,
    lies(status, text) {
      let j;
      try { j = JSON.parse(text); } catch { return { ok: false, grund: "unlesbar", hinweis: `Antwort ${status} ist kein JSON` }; }
      const name = Object.keys(j ?? {}).find((k) => /^Time Series/i.test(k));
      if (name && j[name] && typeof j[name] === "object") {
        const r = reihe(Object.entries(j[name]).map(([d, v]) => [d, Number(v?.[Object.keys(v ?? {}).find((k) => /close$/i.test(k))])]));
        return r.length ? { ok: true, reihe: r } : { ok: false, grund: "unlesbar", hinweis: "Zeitreihe ohne Schlusskurse" };
      }
      const meldung = String(j?.["Error Message"] ?? j?.Note ?? j?.Information ?? "");
      if (/apikey/i.test(meldung)) return { ok: false, grund: "schluessel", hinweis: meldung.slice(0, 160) };
      if (j?.["Error Message"] || (j && typeof j === "object" && !Object.keys(j).length)) return { ok: false, grund: "unbekannt", hinweis: (meldung || "leere Antwort").slice(0, 160) };
      if (/rate limit|requests per day|per minute|call frequency/i.test(meldung)) return { ok: false, grund: "kontingent", hinweis: meldung.slice(0, 160) };
      return { ok: false, grund: "unlesbar", hinweis: (meldung || `Felder: ${Object.keys(j ?? {}).join(", ")}`).slice(0, 160) };
    },
  },
  eodhd: {
    name: "EODHD", limit: 20, pause: 1, // kostenlos: 20 Abrufe am Tag; im bezahlten Tarif KURSE_TAGESLIMIT hochsetzen
    url: (symbol, key, jetzt) => `https://eodhd.com/api/eod/${encodeURIComponent(symbol)}?api_token=${encodeURIComponent(key)}&fmt=json&period=d&from=${tagVor(jetzt, 60)}`,
    lies(status, text) {
      if (status === 404) return { ok: false, grund: "unbekannt", hinweis: "Symbol nicht gefunden" };
      if (status === 401 || status === 403) return { ok: false, grund: "schluessel", hinweis: `Antwort ${status}` };
      if (status === 402 || status === 429) return { ok: false, grund: "kontingent", hinweis: `Antwort ${status}` };
      let j;
      try { j = JSON.parse(text); } catch { return { ok: false, grund: "unlesbar", hinweis: `Antwort ${status}: ${String(text).slice(0, 80)}` }; }
      if (!Array.isArray(j)) return { ok: false, grund: "unlesbar", hinweis: `Antwort ${status} ist keine Liste` };
      const r = reihe(j.map((z) => [String(z?.date ?? ""), Number(z?.close)]));
      return r.length ? { ok: true, reihe: r } : { ok: false, grund: "unbekannt", hinweis: "keine Kurse" };
    },
  },
};

/**
 * Symbole eines Wertpapiers bei einer Quelle, bester Börsenplatz zuerst. figiDaten: die Zeilen „data“ von OpenFIGI zu
 * einer ISIN. Nur Aktien und Fonds (marketSector Equity); Anleihen bekommen kein Symbol und bleiben beim Kurs der Bank.
 */
export function kandidaten(figiDaten, quelle) {
  const liste = [];
  for (const p of PLAETZE) {
    const z = (figiDaten ?? []).find((x) => x?.exchCode === p.code && x?.marketSector === "Equity" && /^[A-Z0-9]{1,8}([/.][A-Z])?$/.test(String(x?.ticker ?? "")));
    if (z && typeof p[quelle] === "string") liste.push({ s: String(z.ticker).replace(/[/.]/, "-") + p[quelle], w: p.w, platz: p.platz });
  }
  return liste;
}

/** Referenzkurse der EZB (XML der letzten 90 Tage): je Währung [[Tag, Einheiten je Euro]], aufsteigend. */
export function leseFx(xml, waehrungen) {
  const fx = Object.fromEntries(waehrungen.map((w) => [w, []]));
  for (const m of String(xml).matchAll(/<Cube\s+time=['"](\d{4}-\d\d-\d\d)['"]\s*>([\s\S]*?)<\/Cube>/g))
    for (const k of m[2].matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) if (fx[k[1]]) fx[k[1]].push([m[1], Number(k[2])]);
  for (const w of waehrungen) fx[w] = reihe(fx[w]);
  return fx;
}

const FIGI = "https://api.openfigi.com/v3/mapping", EZB = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml";
const ISIN = /^[A-Z]{2}[A-Z0-9]{9}\d$/, SYMBOL = /^[A-Z0-9][A-Z0-9.\-]{0,19}$/;

/**
 * deps: pruefeToken(token) wirft bei falschem Kennwort; quelle; schluessel { alphavantage, eodhd }; optional limit, pause,
 * figiKey, fetch und jetzt (für Tests).
 */
export function kurseHandler(deps) {
  const holen = deps.fetch ?? fetch;
  const mitFrist = (url, init = {}) => holen(url, { ...init, signal: AbortSignal.timeout(20000) });
  return async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
    if (req.method !== "POST") return json(405, { fehler: "Nur POST" });
    let body;
    try { body = await req.json(); } catch { return json(400, { fehler: "Rumpf ist kein JSON" }); }
    const token = String(body?.token ?? "");
    if (!/^[0-9a-f]{64}$/.test(token)) return json(401, { fehler: "Kennwort passt nicht" });
    try { await deps.pruefeToken(token); } catch { return json(401, { fehler: "Kennwort passt nicht" }); }
    const quelle = QUELLEN[deps.quelle] ? deps.quelle : "alphavantage", q = QUELLEN[quelle], key = String(deps.schluessel?.[quelle] ?? "");
    const jetzt = deps.jetzt ?? new Date();
    try {
      switch (body.aktion) {
        case "status":
          return json(200, { quelle, name: q.name, bereit: !!key, limit: deps.limit > 0 ? deps.limit : q.limit, pause: deps.pause >= 0 ? deps.pause : q.pause });
        case "symbole": {
          const isins = [...new Set(Array.isArray(body.isins) ? body.isins.map(String) : [])];
          if (!isins.length || isins.length > 40 || isins.some((i) => !ISIN.test(i))) return json(400, { fehler: "isins: 1 bis 40 gültige ISIN" });
          const symbole = {}, offen = [];
          for (let i = 0; i < isins.length; i += 5) {
            const teil = isins.slice(i, i + 5);
            let antwort = null;
            if (!offen.length) {
              const res = await mitFrist(FIGI, { method: "POST", headers: { "Content-Type": "application/json", ...(deps.figiKey ? { "X-OPENFIGI-APIKEY": deps.figiKey } : {}) },
                body: JSON.stringify(teil.map((idValue) => ({ idType: "ID_ISIN", idValue }))) });
              if (res.ok) { const j = await res.json(); if (Array.isArray(j) && j.length === teil.length) antwort = j; }
            }
            if (!antwort) { offen.push(...teil); continue; } // Grenze erreicht oder nicht lesbar: später noch einmal
            teil.forEach((isin, n) => { symbole[isin] = kandidaten(antwort[n]?.data, quelle); });
          }
          return json(200, { symbole, offen });
        }
        case "kurs": {
          const symbol = String(body.symbol ?? "");
          if (!SYMBOL.test(symbol)) return json(400, { fehler: "symbol fehlt oder ist ungültig" });
          if (!key) return json(200, { ok: false, grund: "schluessel", hinweis: "kein Schlüssel hinterlegt" });
          const res = await mitFrist(q.url(symbol, key, jetzt));
          return json(200, q.lies(res.status, await res.text()));
        }
        case "fx": {
          const waehrungen = [...new Set(Array.isArray(body.waehrungen) ? body.waehrungen.map(String) : [])];
          if (!waehrungen.length || waehrungen.length > 10 || waehrungen.some((w) => !/^[A-Z]{3}$/.test(w))) return json(400, { fehler: "waehrungen: 1 bis 10 Kürzel" });
          const res = await mitFrist(EZB);
          if (!res.ok) return json(502, { fehler: `EZB antwortet mit ${res.status}` });
          return json(200, { fx: leseFx(await res.text(), waehrungen) });
        }
        default:
          return json(400, { fehler: "Unbekannte Aktion" });
      }
    } catch (err) {
      return json(502, { fehler: err?.name === "TimeoutError" ? "Die Kursquelle antwortet nicht" : "Abruf fehlgeschlagen" });
    }
  };
}
