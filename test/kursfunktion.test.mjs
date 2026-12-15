// Kursfunktion (supabase/functions/_shared/kurse.js): Symbole aus OpenFIGI, Lesen der Antworten der Kursquellen,
// Wechselkurse der EZB und der Ablauf eines Aufrufs. Alle Antworten sind erfunden und folgen der Form der Quellen.
import test from "node:test";
import assert from "node:assert/strict";
import { kurseHandler, kandidaten, leseFx, QUELLEN, FENSTER } from "../supabase/functions/_shared/kurse.js";

const TOKEN = "a".repeat(64);
const figi = (...zeilen) => zeilen.map(([ticker, exchCode, marketSector = "Equity"]) => ({ figi: "BBG000000000", ticker, exchCode, marketSector, name: "MUSTER" }));
const avReihe = (tage) => JSON.stringify({ "Meta Data": { "2. Symbol": "MUST.DEX" }, "Time Series (Daily)": Object.fromEntries(tage.map(([d, c]) => [d, { "1. open": "1.0", "2. high": "1.0", "3. low": "1.0", "4. close": String(c), "5. volume": "10" }])) });
const aufruf = (handler, body, methode = "POST") => handler(new Request("http://x/functions/v1/pf-kurse", { method: methode, ...(methode === "POST" ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}) }));

test("Symbole: bester Börsenplatz zuerst, je Quelle mit ihrem Anhang; Anleihen und Unpassendes ohne Symbol", () => {
  const d = figi(["MUSA", "US"], ["MUS", "GF"], ["MUS", "GY"], ["MUS", "GS"], ["MUSN", "NA"]);
  assert.deepEqual(kandidaten(d, "alphavantage"), [{ s: "MUS.DEX", w: "EUR", platz: "Xetra" }, { s: "MUS.FRK", w: "EUR", platz: "Frankfurt" }, { s: "MUSN.AMS", w: "EUR", platz: "Amsterdam" }, { s: "MUSA", w: "USD", platz: "USA" }]);
  assert.deepEqual(kandidaten(d, "eodhd").map((k) => k.s), ["MUS.XETRA", "MUS.F", "MUSN.AS", "MUSA.US"]);
  assert.deepEqual(kandidaten(figi(["MUS/B", "US"]), "alphavantage"), [{ s: "MUS-B", w: "USD", platz: "USA" }], "Gattung mit Schrägstrich");
  assert.deepEqual(kandidaten(figi(["MUB 3.5 12/15/28", "GF", "Corp"], ["MUB", "GY", "Corp"]), "alphavantage"), [], "Anleihe: kein Symbol");
  assert.deepEqual([kandidaten(figi(["MUS", "LN"], ["MUS", "JT"]), "eodhd"), kandidaten(undefined, "eodhd"), kandidaten(figi(["MUS", "GY"]), "gibtsnicht")], [[], [], []]);
});

test("Antworten der Kursquellen lesen: Kurse, unbekanntes Symbol, Kontingent, Schlüssel, Unlesbares", () => {
  const av = QUELLEN.alphavantage, eod = QUELLEN.eodhd;
  assert.deepEqual(av.lies(200, avReihe([["2026-12-14", 98.5], ["2026-12-11", 97.25], ["2026-12-10", 0], ["kaputt", 5]])), { ok: true, reihe: [["2026-12-11", 97.25], ["2026-12-14", 98.5]] }, "aufsteigend, nur gültige Tage und Kurse");
  const viele = Array.from({ length: 100 }, (_, i) => [`2026-${String(1 + Math.floor(i / 28)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`, 10 + i]);
  assert.equal(av.lies(200, avReihe(viele)).reihe.length, FENSTER, "höchstens das Fenster");
  assert.equal(av.lies(200, '{"Error Message":"Invalid API call. Please retry or visit the documentation for TIME_SERIES_DAILY."}').grund, "unbekannt");
  assert.equal(av.lies(200, '{"Information":"We have detected your API key and our standard API rate limit is 25 requests per day."}').grund, "kontingent");
  assert.equal(av.lies(200, '{"Note":"Thank you for using Alpha Vantage! Our standard API call frequency is limited."}').grund, "kontingent");
  assert.equal(av.lies(200, '{"Error Message":"the parameter apikey is invalid or missing."}').grund, "schluessel");
  assert.equal(av.lies(200, '{"Information":"This is a premium endpoint."}').grund, "unlesbar");
  assert.deepEqual(av.lies(200, "{}"), { ok: false, grund: "unbekannt", hinweis: "leere Antwort" }, "leere Antwort: Symbol gibt es dort nicht");
  assert.deepEqual([av.lies(200, "<html>").grund, av.lies(200, '{"Time Series (Daily)":{}}').grund, av.lies(200, '{"anders":1}').hinweis], ["unlesbar", "unlesbar", "Felder: anders"]);
  assert.deepEqual(eod.lies(200, JSON.stringify([{ date: "2026-12-11", close: 97.25, adjusted_close: 97 }, { date: "2026-12-14", close: 98.5 }])), { ok: true, reihe: [["2026-12-11", 97.25], ["2026-12-14", 98.5]] });
  assert.deepEqual([eod.lies(404, "Ticker Not Found.").grund, eod.lies(401, "Unauthenticated").grund, eod.lies(402, "").grund, eod.lies(429, "").grund, eod.lies(200, "[]").grund, eod.lies(200, '{"x":1}').grund, eod.lies(500, "oje").grund],
    ["unbekannt", "schluessel", "kontingent", "kontingent", "unbekannt", "unlesbar", "unlesbar"]);
  // die Adressen: Symbol und Schlüssel kodiert, bei EODHD ab 60 Tagen vor heute
  assert.equal(av.url("MUS.DEX", "s&1"), "https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=MUS.DEX&outputsize=compact&apikey=s%261");
  assert.equal(eod.url("MUS.XETRA", "k", new Date("2026-12-15T10:00:00Z")), "https://eodhd.com/api/eod/MUS.XETRA?api_token=k&fmt=json&period=d&from=2026-10-16");
});

test("Wechselkurse der EZB: je Währung aufsteigend, nur die gefragten", () => {
  const xml = `<gesmes:Envelope><Cube>
    <Cube time="2026-12-14"><Cube currency="USD" rate="1.0850"/><Cube currency="JPY" rate="162.31"/><Cube currency="GBP" rate="0.83"/></Cube>
    <Cube time='2026-12-11'><Cube currency='USD' rate='1.0800'/><Cube currency='JPY' rate='161.5'/></Cube>
  </Cube></gesmes:Envelope>`;
  assert.deepEqual(leseFx(xml, ["USD", "JPY", "CHF"]), { USD: [["2026-12-11", 1.08], ["2026-12-14", 1.085]], JPY: [["2026-12-11", 161.5], ["2026-12-14", 162.31]], CHF: [] });
  assert.deepEqual(leseFx("kein xml", ["USD"]), { USD: [] });
});

test("Aufruf: nur mit Kennwort; Status, Symbole, Kurs und Wechselkurse; der Schlüssel geht nur an die Quelle", async () => {
  const rufe = [];
  const netz = async (url, init) => {
    rufe.push([String(url), init?.method ?? "GET", init?.body ?? null]);
    if (String(url).startsWith("https://api.openfigi.com/")) {
      const jobs = JSON.parse(init.body);
      if (jobs.some((j) => j.idValue === "XX0000000091")) return new Response('{"error":"Rate limit reached. Please back off your requests."}', { status: 429 });
      return Response.json(jobs.map((j) => (j.idValue === "XX0000000002" ? { warning: "No identifier found." } : { data: figi(["MUS", "GY"], ["MUSA", "US"]) })));
    }
    if (String(url).startsWith("https://www.alphavantage.co/")) return new Response(String(url).includes("symbol=FEHLT") ? '{"Error Message":"Invalid API call."}' : avReihe([["2026-12-11", 97.25], ["2026-12-14", 98.5]]));
    if (String(url).startsWith("https://eodhd.com/")) return Response.json([{ date: "2026-12-14", close: 55.5 }]);
    if (String(url).startsWith("https://www.ecb.europa.eu/")) return new Response('<Cube time="2026-12-14"><Cube currency="USD" rate="1.0850"/></Cube>');
    throw new Error("unerwartete Adresse " + url);
  };
  const deps = { pruefeToken: async (t) => { if (t !== TOKEN) throw new Error("PT401"); }, quelle: "alphavantage", schluessel: { alphavantage: "geheim-av", eodhd: "geheim-eod" }, fetch: netz, jetzt: new Date("2026-12-15T10:00:00Z") };
  const h = kurseHandler(deps), lies = async (r) => [r.status, await r.json()];
  // Zugang
  assert.equal((await aufruf(h, null, "OPTIONS")).headers.get("Access-Control-Allow-Origin"), "*");
  assert.equal((await aufruf(h, null, "GET")).status, 405);
  assert.equal((await aufruf(h, "kein json")).status, 400);
  assert.deepEqual([(await aufruf(h, { aktion: "status" })).status, (await aufruf(h, { token: "b".repeat(64), aktion: "status" })).status, (await aufruf(h, { token: "kurz", aktion: "kurs", symbol: "MUS.DEX" })).status], [401, 401, 401]);
  assert.equal(rufe.length, 0, "ohne Kennwort geht nichts hinaus");
  // Status
  assert.deepEqual(await lies(await aufruf(h, { token: TOKEN, aktion: "status" })), [200, { quelle: "alphavantage", name: "Alpha Vantage", bereit: true, limit: 25, pause: 13 }]);
  assert.deepEqual((await lies(await aufruf(kurseHandler({ ...deps, quelle: "eodhd", schluessel: {}, limit: 500, pause: 0 }), { token: TOKEN, aktion: "status" })))[1], { quelle: "eodhd", name: "EODHD", bereit: false, limit: 500, pause: 0 });
  assert.equal((await lies(await aufruf(kurseHandler({ ...deps, quelle: "unbekannt" }), { token: TOKEN, aktion: "status" })))[1].quelle, "alphavantage", "unbekannte Quelle: Vorgabe");
  // Symbole: in Paketen zu fünf; nach einer Absage von OpenFIGI bleibt der Rest offen
  const isins = ["XX0000000001", "XX0000000002", "XX0000000003", "XX0000000004", "XX0000000005", "XX0000000006"];
  let [st, a] = await lies(await aufruf(h, { token: TOKEN, aktion: "symbole", isins }));
  assert.deepEqual([st, Object.keys(a.symbole), a.offen, a.symbole.XX0000000001, a.symbole.XX0000000002], [200, isins, [], [{ s: "MUS.DEX", w: "EUR", platz: "Xetra" }, { s: "MUSA", w: "USD", platz: "USA" }], []]);
  assert.deepEqual(rufe.map((r) => JSON.parse(r[2]).length), [5, 1]); assert.deepEqual(JSON.parse(rufe[0][2])[0], { idType: "ID_ISIN", idValue: "XX0000000001" });
  rufe.length = 0;
  [st, a] = await lies(await aufruf(h, { token: TOKEN, aktion: "symbole", isins: ["XX0000000091", ...isins] }));
  assert.deepEqual([st, a.symbole, a.offen.length, rufe.length], [200, {}, 7, 1], "Grenze erreicht: alles offen, kein zweiter Versuch");
  assert.deepEqual([(await aufruf(h, { token: TOKEN, aktion: "symbole", isins: [] })).status, (await aufruf(h, { token: TOKEN, aktion: "symbole", isins: ["keine"] })).status, (await aufruf(h, { token: TOKEN, aktion: "symbole" })).status], [400, 400, 400]);
  // Kurs
  rufe.length = 0;
  assert.deepEqual(await lies(await aufruf(h, { token: TOKEN, aktion: "kurs", symbol: "MUS.DEX" })), [200, { ok: true, reihe: [["2026-12-11", 97.25], ["2026-12-14", 98.5]] }]);
  assert.match(rufe[0][0], /symbol=MUS\.DEX&outputsize=compact&apikey=geheim-av$/);
  assert.equal((await lies(await aufruf(h, { token: TOKEN, aktion: "kurs", symbol: "FEHLT" })))[1].grund, "unbekannt");
  assert.deepEqual([(await aufruf(h, { token: TOKEN, aktion: "kurs", symbol: "a b" })).status, (await aufruf(h, { token: TOKEN, aktion: "kurs", symbol: "../x" })).status, (await aufruf(h, { token: TOKEN, aktion: "kurs" })).status], [400, 400, 400]);
  rufe.length = 0;
  assert.deepEqual((await lies(await aufruf(kurseHandler({ ...deps, schluessel: {} }), { token: TOKEN, aktion: "kurs", symbol: "MUS.DEX" })))[1], { ok: false, grund: "schluessel", hinweis: "kein Schlüssel hinterlegt" });
  assert.equal(rufe.length, 0, "ohne Schlüssel kein Abruf");
  assert.deepEqual((await lies(await aufruf(kurseHandler({ ...deps, quelle: "eodhd" }), { token: TOKEN, aktion: "kurs", symbol: "MUS.XETRA" })))[1], { ok: true, reihe: [["2026-12-14", 55.5]] });
  assert.match(rufe[0][0], /^https:\/\/eodhd\.com\/api\/eod\/MUS\.XETRA\?api_token=geheim-eod&/);
  // Wechselkurse
  assert.deepEqual(await lies(await aufruf(h, { token: TOKEN, aktion: "fx", waehrungen: ["USD"] })), [200, { fx: { USD: [["2026-12-14", 1.085]] } }]);
  assert.deepEqual([(await aufruf(h, { token: TOKEN, aktion: "fx", waehrungen: ["usd"] })).status, (await aufruf(h, { token: TOKEN, aktion: "fx" })).status, (await aufruf(h, { token: TOKEN, aktion: "anders" })).status], [400, 400, 400]);
  // Störung der Quelle: eigene Meldung, kein Absturz; in keiner Antwort steht der Schlüssel
  const kaputt = kurseHandler({ ...deps, fetch: async () => { throw new TypeError("fetch failed"); } });
  assert.deepEqual(await lies(await aufruf(kaputt, { token: TOKEN, aktion: "kurs", symbol: "MUS.DEX" })), [502, { fehler: "Abruf fehlgeschlagen" }]);
  for (const body of [{ aktion: "status" }, { aktion: "kurs", symbol: "MUS.DEX" }, { aktion: "kurs", symbol: "FEHLT" }]) assert.doesNotMatch(await (await aufruf(h, { token: TOKEN, ...body })).text(), /geheim/);
});
