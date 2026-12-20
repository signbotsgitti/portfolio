// Tragweite – Depots zwischen zwei Abgleichen vom Surface selbst bewerten.
// Reine Rechnung ohne DOM und ohne Netz: läuft im Browser und in den Tests (test/kurse.test.mjs).
//
// Der Datenstand vom Surface liefert je Position Stückzahl, Kurs und Wert der Bank zum Tag des Bestands. Dazu holt die App
// über die Funktion „pf-kurse“ Tagesschlusskurse (lizenzierte Quelle mit Schlüssel, siehe supabase/functions/_shared/kurse.js)
// und rechnet den Wert der Bank mit der Kursänderung seit dem Tag des Bestands fort:
//   Wert heute = Wert der Bank × Kurs der Quelle heute ÷ Kurs der Quelle am Tag des Bestands   (beide in Euro)
// So bleibt der Wert der Bank der Anker, und Eigenheiten der Quelle (Börsenplatz, Rundung) fallen heraus. Als Probe muss der
// Kurs der Quelle am Tag des Bestands zum Kurs der Bank passen (TOLERANZ); sonst stimmt das Symbol oder die Währung nicht,
// und die Position bleibt beim Wert der Bank. Das gilt auch für alles ohne Symbol (Anleihen) und ohne Kurs.
// Käufe und Verkäufe kennt die App erst nach dem nächsten Abgleich vom Surface (siehe wertpapierSeit in lib/bankhub.js).
//
// Das Fach „kurse“ (verschlüsselt): { v: 1, q: Quelle,
//   sym: { ISIN: { l: [{ s, w, platz }], i } }   Symbole je Wertpapier, bester Börsenplatz zuerst; i: welches gilt
//   k:   { ISIN: { r: [[Tag, Schlusskurs]], w, s, am, fehler? } }   Kurse (aufsteigend), Währung, Symbol, Tag des Abrufs
//   fx:  { USD: [[Tag, Einheiten je Euro]] }, fxAm   Referenzkurse der EZB für Symbole in fremder Währung
//   n:   { tag, z }   Abrufe an diesem Tag (die Quelle erlaubt nur wenige);  aus: Tag, an dem das Kontingent erschöpft war }

/** So weit darf der Kurs der Quelle am Tag des Bestands vom Kurs der Bank abweichen. */
export const TOLERANZ = 0.05;
/** So viele Schlusskurse je Wertpapier bleiben im Fach (genug, um auf einen etwas älteren Bestand zu beziehen). */
export const BEHALTEN = 15;

const cent = (x) => Math.round(x * 100) / 100;
const runde = (x, n) => { const f = 10 ** n; return Math.round(x * f) / f; };
const tagVon = (x) => String(x ?? "").slice(0, 10);
/** Letzter Eintrag einer aufsteigenden Reihe [[Tag, Wert]] bis einschließlich tag. */
function letzterBis(reihe, tag) {
  let t = null;
  for (const e of reihe ?? []) { if (e[0] <= tag) t = e; else break; }
  return t;
}
function inEuro(kurse, w, tag, kurs) {
  if (w === "EUR") return kurs;
  const f = letzterBis(kurse.fx?.[w], tag);
  return f && f[1] > 0 ? kurs / f[1] : null;
}

export const leer = (quelle) => ({ v: 1, q: quelle, sym: {}, k: {}, fx: {}, fxAm: null, n: { tag: null, z: 0 }, aus: null });
/** Das Fach, wenn es zur Quelle gehört; sonst ein leeres (Symbole und Kurse gelten je Quelle). */
export const passend = (kurse, quelle) => (kurse?.v === 1 && kurse.q === quelle ? kurse : leer(quelle));
/** ISIN aller Positionen mit Bestand. */
export function isins(stand) {
  const s = new Set();
  for (const d of stand?.depots ?? []) for (const p of d.positionen ?? []) if (p.isin && p.anzahl > 0) s.add(p.isin);
  return [...s];
}
/** Das geltende Symbol eines Wertpapiers oder null. */
export function symbol(kurse, isin) { const e = kurse?.sym?.[isin]; return e?.l?.[e.i ?? 0] ?? null; }

/**
 * Der jüngste Tag, für den es einen Schlusskurs geben kann: werktags heute (nach Börsenschluss), am Samstag und Sonntag
 * der Freitag davor. Börsenfeiertage kennt die App nicht; an ihnen wird wie an einem Werktag einmal abgerufen.
 */
export function juengsterBoersentag(heute) {
  const [j, m, t] = tagVon(heute).split("-").map(Number), d = new Date(Date.UTC(j, m - 1, t)), wt = d.getUTCDay(); // 0 Sonntag, 6 Samstag
  if (wt === 0) d.setUTCDate(d.getUTCDate() - 2); else if (wt === 6) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
const juengster = (reihe) => (reihe?.length ? reihe[reihe.length - 1][0] : "");
/**
 * Was heute noch zu holen ist: symbole (ISIN ohne Zuordnung), kurse (ISIN mit Symbol, heute noch nicht abgerufen und ohne
 * den jüngsten möglichen Schlusskurs; am längsten nicht abgerufene zuerst), fx (fremde Währungen ohne Kurse oder, einmal
 * am Tag, ohne den jüngsten möglichen Referenzkurs). Am Wochenende ist mit den Freitagskursen nichts fällig.
 */
export function faellig(stand, kurse, heute) {
  const alle = isins(stand), mit = alle.filter((i) => symbol(kurse, i)), moeglich = juengsterBoersentag(heute);
  const waehrungen = [...new Set(mit.map((i) => symbol(kurse, i).w).filter((w) => w !== "EUR"))];
  return {
    symbole: alle.filter((i) => !kurse.sym?.[i]),
    kurse: mit.filter((i) => kurse.k?.[i]?.am !== heute && juengster(kurse.k?.[i]?.r) < moeglich)
      .sort((a, b) => String(kurse.k?.[a]?.am ?? "").localeCompare(String(kurse.k?.[b]?.am ?? ""))),
    // jede Währung ohne Kurse sofort (auch wenn ein Wertpapier im Lauf an einen Börsenplatz in anderer Währung wechselt)
    fx: waehrungen.filter((w) => !kurse.fx?.[w]?.length || (kurse.fxAm !== heute && juengster(kurse.fx[w]) < moeglich)),
  };
}
/** Noch freie Abrufe heute. */
export const frei = (kurse, heute, limit) => (kurse.aus === heute ? 0 : Math.max(0, limit - (kurse.n?.tag === heute ? kurse.n.z : 0)));
/** Einen Abruf zählen. */
export const zaehle = (kurse, heute) => ({ ...kurse, n: { tag: heute, z: (kurse.n?.tag === heute ? kurse.n.z : 0) + 1 } });
/** Antwort der Funktion auf „symbole“ übernehmen. */
export function mitSymbolen(kurse, symbole) {
  const sym = { ...kurse.sym };
  for (const [isin, l] of Object.entries(symbole ?? {})) sym[isin] = { l: (l ?? []).map(({ s, w, platz }) => ({ s, w, platz })), i: 0 };
  return { ...kurse, sym };
}
/** Antwort der Funktion auf „fx“ übernehmen. */
export const mitFx = (kurse, fx, heute) => ({ ...kurse, fx: { ...kurse.fx, ...Object.fromEntries(Object.entries(fx ?? {}).filter(([, r]) => r?.length).map(([w, r]) => [w, r.slice(-2 * BEHALTEN)])) }, fxAm: heute });
/**
 * Antwort der Funktion auf „kurs“ für ein Wertpapier übernehmen. Ergebnis: { kurse, weiter }.
 * ok: Kurse merken. unbekannt: zum nächsten Börsenplatz wechseln (der Abruf folgt in derselben Runde). kontingent: für
 * heute Schluss. schluessel: Schluss, bis ein Schlüssel hinterlegt ist. unlesbar: für heute merken, morgen wieder.
 */
export function mitAntwort(kurse, isin, antwort, heute) {
  const s = symbol(kurse, isin), alt = kurse.k?.[isin];
  if (antwort?.ok && antwort.reihe?.length && s)
    return { kurse: { ...kurse, k: { ...kurse.k, [isin]: { r: antwort.reihe.slice(-BEHALTEN), w: s.w, s: s.s, am: heute } } }, weiter: true };
  if (antwort?.grund === "unbekannt" && kurse.sym?.[isin])
    return { kurse: { ...kurse, sym: { ...kurse.sym, [isin]: { ...kurse.sym[isin], i: (kurse.sym[isin].i ?? 0) + 1 } } }, weiter: true };
  if (antwort?.grund === "kontingent") return { kurse: { ...kurse, aus: heute }, weiter: false };
  if (antwort?.grund === "schluessel") return { kurse, weiter: false };
  return { kurse: { ...kurse, k: { ...kurse.k, [isin]: { ...(alt ?? { r: [], w: s?.w ?? "EUR", s: s?.s ?? "" }), am: heute, fehler: String(antwort?.hinweis ?? "keine Antwort").slice(0, 160) } } }, weiter: true };
}

/**
 * Datenstand mit fortgerechneten Depotwerten. Ergebnis: { stand, tag, lage }.
 *   stand: wie der Datenstand; fortgerechnete Positionen tragen den neuen Kurs und Wert, datum = Tag des Kurses und dazu
 *          bankWert und bankDatum. heute rückt auf den jüngsten Kurstag vor (auf diesen Tag rechnet die App auch die
 *          Kontostände). Dazu kursTag (jüngster Kurstag oder null) und bestandTag (Tag des Datenstands vom Surface).
 *   lage:  je ISIN { art, s?, tag?, … } mit art: kurs (fortgerechnet), bank (Bestand so neu wie der Kurs), offen (noch kein
 *          Abruf), ohneSymbol (z. B. Anleihe), ohneBezug (Bestand älter als die Kurse), ohneFx, weichtAb (Probe nicht bestanden).
 */
export function mitKursen(stand, kurse) {
  const lage = {};
  if (!stand?.depots || kurse?.v !== 1) return { stand, tag: null, lage };
  const bestandTag = tagVon(stand.heute);
  let tag = null;
  const depots = stand.depots.map((depot) => ({ ...depot, positionen: (depot.positionen ?? []).map((p) => {
    if (!p.isin) return p;
    const k = kurse.k?.[p.isin], sym = kurse.sym?.[p.isin];
    const bleibt = (art, mehr = {}) => { lage[p.isin] = { art, ...(k?.s ? { s: k.s } : {}), ...mehr }; return p; };
    if (!k?.r?.length) return bleibt(sym && !symbol(kurse, p.isin) ? "ohneSymbol" : "offen", k?.fehler ? { fehler: k.fehler } : {});
    const neu = k.r[k.r.length - 1], bank = tagVon(p.datum ?? stand.heute);
    if (neu[0] <= bank) return bleibt("bank");
    const bezug = letzterBis(k.r, bank);
    if (!bezug) return bleibt("ohneBezug");
    const a = inEuro(kurse, k.w, bezug[0], bezug[1]), b = inEuro(kurse, k.w, neu[0], neu[1]);
    if (a === null || b === null) return bleibt("ohneFx");
    if (!(p.anzahl > 0) || !(p.wert > 0)) return bleibt("offen");
    const jeStueck = p.wert / p.anzahl;
    if (Math.abs(a / jeStueck - 1) > TOLERANZ) return bleibt("weichtAb", { quelle: runde(a, 4), bank: runde(jeStueck, 4), tag: bezug[0] });
    const f = b / a;
    if (!tag || neu[0] > tag) tag = neu[0];
    lage[p.isin] = { art: "kurs", s: k.s, tag: neu[0] };
    return { ...p, kurs: runde((p.kurs ?? jeStueck) * f, 4), wert: cent(p.wert * f), datum: neu[0], bankWert: p.wert, bankDatum: bank };
  }) }));
  return { stand: { ...stand, depots, heute: tag && tag > bestandTag ? tag : stand.heute, kursTag: tag, bestandTag, kursLage: lage }, tag, lage };
}
