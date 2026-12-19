// Nachgestellte Kursquelle für den lokalen Entwicklungs-Server: beantwortet die Abrufe, die die Kursfunktion sonst an
// OpenFIGI, Alpha Vantage und die EZB schickt, mit erfundenen Daten zu den Muster-Wertpapieren (test/fixtures/stand-basis.json).
// Jedes Muster-Wertpapier spielt einen Fall durch:
//   …0001 Xetra, Kurse am 04.12. (1 % unter dem Kurs der Bank), 07.12. (wie die Bank) und 11.12. (+2 %)
//   …0002 Symbol an Xetra unbekannt, in Frankfurt +5 % am 11.12.
//   …0003 Anleihe: kein Symbol
//   …0004 Kurse nur bis zum Tag des Bestands: Der Wert der Bank gilt
//   …0005 Kurs der Quelle passt nicht zum Kurs der Bank (falsches Symbol)
//   …0006 nur in den USA in Dollar: braucht die Wechselkurse der EZB
const ISIN = (n) => `XX000000000${n}`;
const FIGI = {
  [ISIN(1)]: [["MU1", "GY"], ["MU1", "GF"]], [ISIN(2)]: [["MU2", "GY"], ["MU2", "GF"]], [ISIN(3)]: [["MUB 2.5 12/15/28", "GF", "Govt"]],
  [ISIN(4)]: [["MU4", "GY"]], [ISIN(5)]: [["MU5", "GY"]], [ISIN(6)]: [["MUT", "US"]],
};
const REIHEN = {
  "MU1.DEX": [["2026-12-03", 108.5], ["2026-12-04", 109.1475], ["2026-12-07", 110.25], ["2026-12-11", 112.455]],
  "MU2.FRK": [["2026-12-04", 61.0], ["2026-12-07", 61.4], ["2026-12-11", 64.47]],
  "MU4.DEX": [["2026-12-04", 104.1], ["2026-12-07", 104.12]],
  "MU5.DEX": [["2026-12-04", 90], ["2026-12-11", 91]],
  "MUT": [["2026-12-04", 445.0356], ["2026-12-11", 460]],
};
const EZB = `<gesmes:Envelope><Cube><Cube time="2026-12-11"><Cube currency="USD" rate="1.06"/><Cube currency="JPY" rate="160.1"/></Cube>
<Cube time="2026-12-07"><Cube currency="USD" rate="1.07"/></Cube><Cube time="2026-12-04"><Cube currency="USD" rate="1.08"/></Cube></Cube></gesmes:Envelope>`;

/**
 * fetch-Ersatz. kontingent: Nach so vielen Kursabrufen meldet die Quelle, dass die Abrufe für heute aufgebraucht sind.
 * abgelehnt: Die Quelle lehnt den Schlüssel ab. wechsel: …0006 gibt es laut OpenFIGI auch an Xetra, dort aber ohne Kurse:
 * Die App wechselt im Lauf an den Börsenplatz in den USA und braucht erst dann den Dollarkurs.
 */
export function kursquelle({ kontingent = Infinity, abgelehnt = false, wechsel = false, log = () => {} } = {}) {
  const figi = wechsel ? { ...FIGI, [ISIN(6)]: [["MUT", "GY"], ["MUT", "US"]] } : FIGI;
  let abrufe = 0;
  return async (url, init) => {
    const u = String(url);
    if (u.startsWith("https://api.openfigi.com/")) {
      const jobs = JSON.parse(init.body);
      log(`figi ${jobs.length}`);
      return Response.json(jobs.map((j) => (figi[j.idValue] ? { data: figi[j.idValue].map(([ticker, exchCode, marketSector = "Equity"]) => ({ ticker, exchCode, marketSector })) } : { warning: "No identifier found." })));
    }
    if (u.startsWith("https://www.alphavantage.co/")) {
      const symbol = new URL(u).searchParams.get("symbol");
      log(`kurs ${symbol}`);
      if (abgelehnt) return Response.json({ "Error Message": "the parameter apikey is invalid or missing." });
      if (++abrufe > kontingent) return Response.json({ Information: "Our standard API rate limit is 25 requests per day." });
      const r = REIHEN[symbol];
      if (!r) return Response.json({ "Error Message": "Invalid API call. Please retry or visit the documentation for TIME_SERIES_DAILY." });
      return Response.json({ "Meta Data": { "2. Symbol": symbol }, "Time Series (Daily)": Object.fromEntries(r.map(([d, c]) => [d, { "1. open": String(c), "2. high": String(c), "3. low": String(c), "4. close": String(c), "5. volume": "1000" }])) });
    }
    if (u.startsWith("https://www.ecb.europa.eu/")) { log("fx"); return new Response(EZB); }
    return new Response("not found", { status: 404 });
  };
}
