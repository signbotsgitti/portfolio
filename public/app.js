// Tragweite – Steuerung. Schlüssel und Verschlüsselung: lib/crypto.js. Rechnung: lib/rechnung.js. Einstellungen: lib/plan.js.
// Drei Fächer in der Datenbank, alle verschlüsselt: „stand“ (Bankdaten, schreibt das Surface-Programm), „plan“
// (Einstellungen, schreibt die App) und „messung“ (Messpunkte für die erreichte Rendite, schreibt die App).
// Lesbar wird alles erst hier auf dem Gerät.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
import { normalizeKennwort, isKennwort, masterFromKennwort, keysFromMaster, encrypt, decrypt, toB64, fromB64, KENNWORT_LEN } from "./lib/crypto.js";
import { zeitpunkt, datum, pruefe, ergebnis, entnahmenJahr, eur, fehlbetrag, monatJahr as monatText, tageZwischen, bankdatenVon } from "./lib/stand.js";
import { ausStand, ausSpeicher, fuerSpeicher, mitStand, wirksam, formAusPlan, planAusForm, fuegeVersicherungenEin, gleich, rechnetUm, EMPFEHLUNG, MAX_ZIELE, zeigeProzent, leseTag, leseZahl } from "./lib/plan.js";
import { esc, icon, ABTEILUNGEN, htmlUeberblick, htmlVermoegen, htmlJahrBuchungen, htmlEntnahmen, htmlPlan, fuelleErfolg, zeigeAblesung, zeileBeiPunkt, wegeZurLuecke, zeichne as zeichneAnsicht } from "./ansichten.js";
import { themenZustand } from "./lib/zustand.js";
import { MODUL as HUB_MODUL, hubKonten, zuordnen, vorschlag, auswahlVon, mitBankhub, entnahmeWege, hubTage, messpunkt, jahreMitStart, jahresrendite, imUmfang, jahrZuTag, wertpapierSeit } from "./lib/bankhub.js";
import { mitKursen, faellig, frei, zaehle, mitSymbolen, mitFx, mitAntwort, passend, symbol } from "./lib/kurse.js";
import { vorgaenger, fuegeEin } from "./lib/messung.js";
import { htmlEinstellungen, htmlPruefung, htmlUnten, htmlZielUebersicht, zeigeThema, themaVon, themaDerKarte, gruppeDerKarte, zeigeAbhaengiges, leseForm, listeImForm, LEERE_ZEILE, THEMEN } from "./einstellungen.js";

const VERSION = "2.9.3";
const RPC_TIMEOUT_MS = 20000;
const VERALTET_AB_TAGEN = 3;

// Alle Apps unter derselben Adresse (…github.io) teilen sich im Browser einen Speicher: deshalb ein eigener Präfix.
const P = "portfolio:";
const LS = {
  get(k, d = null) { try { const v = localStorage.getItem(P + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(P + k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(P + k); } catch { /* egal */ } },
};
const $ = (sel, root = document) => root.querySelector(sel);

const S = {
  phase: "start",   // start | gesperrt | bereit | leer
  keys: null,       // { aes, token }
  stand: null, rev: 0, updatedAt: null,   // Bankdaten vom Surface
  hub: null,                              // Konten aus dem Bank-Hub: { eingerichtet, konten, stand, fehler } (ohne IBANs, nur im Speicher)
  hubTage: null,                          // Tagessummen der Entnahmen aus dem Bank-Hub, zuletzt gerechnet (auf dem Gerät verschlüsselt abgelegt)
  kurse: null, kurseRev: 0, kursLage: null, // Kurse der App (Fach „kurse“, siehe lib/kurse.js); kursLage: { bereit, name, limit, pause, laeuft } aus der Kursfunktion
  messung: null, messRev: 0,              // Messung (Fach „messung“): { v: 1, punkte: [...], start: { Jahr: { d, wert } }, jahre: { Jahr: Ergebnis },
                                          //   umfang: { ohne: [Kennung] }, uebertraege: [{ id, d, wert, ab }], zuordnung, ertragVon }
  plan: null, planRev: 0,                 // Einstellungen der App (null: noch keine, dann gilt der Plan im Stand)
  planAlt: false,                         // der Plan ist beim Laden umgerechnet und noch nicht neu gespeichert: "v08" (frühere Fassung) | "bedarf" (feste Ausgaben aus dem Betrag gelöst) | false
  wirk: null,                             // Stand mit angewendeten Einstellungen; damit wird gerechnet und angezeigt
  online: navigator.onLine,
  meldung: null, sperrText: null, gemerkt: true,
  tab: "ueberblick", vorher: "ueberblick", alleJahre: false, kaufkraft: true,
  planSicht: "klassen", planZeile: 0,     // Zeichnung im Plan: Assetklassen oder Bandbreite; gewählter Zeitpunkt (Zeile der Jahresrechnung)
  thema: "haushalt",                      // Thema der Einstellungen (Kacheln unten)
  offen: null,                            // Karte, deren Detaileingabe offen ist (Pfad im Formular wie "einnahmen|0"); null: die Übersicht des Themas
  auf: new Set(),                         // aufgeklappte Gruppen der Übersichten ("thema|gruppe")
  form: null,                             // Formular der Einstellungen, solange die Seite offen ist
};
S.tab = ABTEILUNGEN.some((a) => a.id === LS.get("tab")) ? LS.get("tab") : "ueberblick";

/** Heutiges Datum in Europe/Berlin als "YYYY-MM-DD". */
function heute() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
function ortszeit(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);
}

// ---------- Datenbank ----------
async function rpc(fn, params = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), RPC_TIMEOUT_MS);
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
      body: JSON.stringify(params),
      signal: ctl.signal,
      cache: "no-store",
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const e = new Error(body.message ?? `Fehler ${res.status}`);
      e.status = res.status; e.code = body.code;
      throw e;
    }
    return body;
  } finally { clearTimeout(timer); }
}
const istNetzfehler = (err) => !err.status && err.name !== "OperationError" && !(err instanceof SyntaxError);
function fehlertext(err) {
  if (err.name === "OperationError" || err instanceof SyntaxError) return "Die Daten lassen sich mit diesem Kennwort nicht lesen.";
  if (istNetzfehler(err)) return "Keine Verbindung. Netz prüfen und noch einmal versuchen.";
  if (err.code === "PGRST202" || err.code === "42501" || err.status === 404) return "Die Datenbank kennt die App noch nicht. In Supabase das Portfolio-SQL-Skript ausführen.";
  if (err.status === 412) return "Die App ist noch nicht eingerichtet. Zuerst das Programm auf dem Surface starten.";
  if (err.status === 401 || err.status === 403) return "Das Kennwort passt nicht.";
  return err.message || "Unbekannter Fehler.";
}

// ---------- Datenstand und Einstellungen ----------
/** Der Tag, ab dem gerechnet wird: der Stand der Bankdaten (ohne Datenstand der heutige Tag). */
const planTag = () => String(S.stand?.heute ?? heute()).slice(0, 10);
/** Gewählte Konten des Bank-Hubs und der Datenstand mit ihren Kontoständen (für einen Plan, auch den im Formular). */
const hubAuswahl = (plan) => auswahlVon(plan, S.hub?.konten, S.stand?.konten);
/** Konten, die nur vom Surface kommen (ohne Gegenstück im Hub): Überweisungen dorthin bleiben im Vermögen. */
function surfaceNr() {
  const zu = zuordnen(S.hub?.konten, S.stand?.konten), zugeordnet = new Set([...zu.values()].map((m) => m.konto).filter(Boolean));
  return (S.stand?.konten ?? []).filter((k) => !zugeordnet.has(k) && k.nr).map((k) => k.nr);
}
/**
 * Entnahmen aus dem Bank-Hub als Tagessummen für einen Plan (gewählte Konten, ohne markierte Buchungen); ohne geladene
 * Buchungen die zuletzt gerechneten (vom Gerät), sonst null (dann zählt der Datenstand vom Surface).
 */
function hubTageFuer(plan) {
  if (hubDaten && !hubAuswahl(plan).length) return null; // kein Konto aus dem Hub gewählt: es zählt der Datenstand vom Surface
  if (hubDaten) return { ...hubTage(hubDaten, { auswahl: hubAuswahl(plan), surfaceNr: surfaceNr(), ausgenommen: plan?.bankhub?.aus ?? [], heute: heute(), ...regelwerk() }), bis: heute() };
  return S.hubTage;
}
/** Berichtigungen des Nutzers an der Zuordnung von Buchungen (stehen in der Messung): je Buchung und je Gegenseite. */
function regelwerk() { return { zuordnung: S.messung?.zuordnung ?? {}, ertragVon: S.messung?.ertragVon ?? [] }; }
/**
 * Datenstand für einen Plan: Kontostände und, wenn es sie gibt, Entnahmen aus dem Bank-Hub (gezählt bis zu ihrem Abruf).
 * Zählt der Bank-Hub mit, kommt auch die gemessene Rendite aus den Messpunkten der App (statt aus dem Verlauf vom Surface).
 */
function mitHub(plan) {
  if (!S.stand || pruefe(S.stand)) return S.stand;
  // Depots zwischen zwei Abgleichen vom Surface mit den Kursen der App fortgerechnet (lib/kurse.js)
  const basis = { ...(S.kurse ? mitKursen(S.stand, S.kurse).stand : S.stand), kursInfo: S.kursLage ? { ...S.kursLage, aus: S.kurse?.aus === heute() } : null, depotHinweis: depotHinweis(plan) };
  const st = mitBankhub(basis, S.hub?.konten, hubAuswahl(plan)), ht = hubTageFuer(plan);
  return ht ? { ...st, tage: ht.tage, zaehlung: ht.zaehlung, tageBis: ht.bis, messung: S.messung?.punkte ?? [], messungStart: S.messung?.start ?? {}, messungJahre: S.messung?.jahre ?? {},
    messungUmfang: S.messung?.umfang?.ohne ?? [], messungUeber: S.messung?.uebertraege ?? [] } : st;
}
/** Wertpapierbuchungen seit dem ältesten Depotbestand vom Surface: Dann stimmen die Stückzahlen erst nach dem nächsten Abgleich. */
function depotHinweis(plan) {
  if (!hubDaten || !S.stand?.depots) return null;
  const tage = S.stand.depots.flatMap((d) => (d.positionen ?? []).map((p) => String(p.datum ?? S.stand.heute).slice(0, 10))).sort(), auswahl = hubAuswahl(plan);
  if (!tage.length || !auswahl.length) return null;
  const w = wertpapierSeit(hubDaten, { auswahl, surfaceNr: surfaceNr(), seit: tage[0], ...regelwerk() });
  return w.anzahl ? w : null;
}
/**
 * Alter des Depotbestands vom Surface in Tagen, so wie es für Hinweis oben und Kachel „Banken“ zählt: 0, solange eigene
 * Kurse aktuell sind (mit eigenen Kursen ist ein älterer Depotbestand der Normalfall; +2 Tage für Wochenende und Feiertage).
 */
function depotAlter() {
  const bankTag = String(S.stand?.bankdaten ?? S.stand?.erstellt ?? "").slice(0, 10), kursTag = S.wirk?.kursTag;
  if (!bankTag || (kursTag && tageZwischen(kursTag, heute()) <= VERALTET_AB_TAGEN + 2)) return 0;
  return tageZwischen(bankTag, heute());
}
function setzeWirk() {
  S.wirk = S.stand && !pruefe(S.stand) ? wirksam(mitHub(S.plan), S.plan) : S.stand;
  if (hubDaten && S.keys) merkeHubTage(hubTageFuer(S.plan));
}
/** Die gerechneten Tagessummen verschlüsselt auf dem Gerät ablegen (wie den Datenstand), damit die Karte auch ohne Netz stimmt. */
async function merkeHubTage(ht) {
  const text = ht ? JSON.stringify(ht) : null;
  if (text === hubAbgelegt) return;
  S.hubTage = ht; hubAbgelegt = text;
  if (!ht) { LS.del("hubtage"); return; }
  try { LS.set("hubtage", await encrypt(S.keys.aes, "hubtage", text)); } catch { /* ohne Ablage geht es auch */ }
}

/** Entschlüsselt eine Zeile {rev, updated_at, data} des Fachs „stand“ und übernimmt sie. */
async function uebernimmStand(row, speichern) {
  S.stand = JSON.parse(await decrypt(S.keys.aes, "stand", row.data));
  S.rev = row.rev; S.updatedAt = row.updated_at; S.phase = "bereit";
  if (speichern) LS.set("stand", { rev: row.rev, updated_at: row.updated_at, data: row.data });
  setzeWirk();
}
async function uebernimmPlan(row, speichern) {
  const roh = JSON.parse(await decrypt(S.keys.aes, "plan", row.data));
  const abgelegt = roh?.v2 ?? roh;
  S.plan = ausSpeicher(roh, planTag()); S.planAlt = abgelegt?.v !== 2 ? "v08" : rechnetUm(abgelegt) ? "bedarf" : false;
  S.planRev = row.rev;
  if (speichern) LS.set("plan", { rev: row.rev, data: row.data });
  setzeWirk();
}
/** Messpunkte: aus der Datenbank übernehmen (verschlüsselt auch auf dem Gerät abgelegt). */
async function uebernimmMessung(row, speichern) {
  const m = JSON.parse(await decrypt(S.keys.aes, "messung", row.data));
  S.messung = m?.v === 1 && Array.isArray(m.punkte) ? m : null; S.messRev = row.rev;
  if (speichern) LS.set("messung", { rev: row.rev, data: row.data });
  setzeWirk();
}
// ---------- Kurse ----------
// Zwischen zwei Abgleichen vom Surface bewertet die App die Depots selbst: Stückzahlen vom Surface, Tagesschlusskurse über die
// Funktion „pf-kurse“ (Schlüssel der Kursquelle nur dort). Symbole und Kurse liegen verschlüsselt im Fach „kurse“.
const KURS_URL = `${SUPABASE_URL}/functions/v1/pf-kurse`;
async function kursFunktion(aktion, mehr = {}) {
  const res = await fetch(KURS_URL, { method: "POST", headers: { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY }, body: JSON.stringify({ aktion, token: S.keys.token, ...mehr }), cache: "no-store" });
  if (!res.ok) { const e = new Error(`pf-kurse ${res.status}`); e.status = res.status; throw e; }
  return res.json();
}
async function uebernimmKurse(row, speichern) {
  const k = JSON.parse(await decrypt(S.keys.aes, "kurse", row.data));
  S.kurse = k?.v === 1 ? k : null; S.kurseRev = row.rev;
  if (speichern) LS.set("kurse", { rev: row.rev, data: row.data });
  setzeWirk();
}
let kurseGeholt = false; // das Fach „kurse“ ist in dieser Sitzung schon einmal aus der Datenbank gelesen
async function holeKurse() {
  const r = await rpc("pf_get", { p_token: S.keys.token, p_slot: "kurse", p_known_rev: S.kurse ? S.kurseRev : null });
  kurseGeholt = true;
  if (r.unchanged) return;
  if (r.data) await uebernimmKurse(r, true);
  else if (S.kurse) { S.kurse = null; S.kurseRev = 0; LS.del("kurse"); setzeWirk(); } // Ablage wurde zurückgesetzt
}
/** Schreibt das Fach „kurse“. War ein anderes Gerät schneller, gilt dessen Stand (false). */
async function schreibeKurse(neu) {
  const keys = S.keys, data = await encrypt(keys.aes, "kurse", JSON.stringify(neu));
  try {
    const r = await rpc("pf_put", { p_token: keys.token, p_slot: "kurse", p_data: data, p_rev: S.kurseRev });
    if (S.keys !== keys) return false;
    S.kurse = neu; S.kurseRev = r.rev; LS.set("kurse", { rev: r.rev, data });
    setzeWirk();
    return true;
  } catch (err) {
    if (err.status !== 409 || S.keys !== keys) throw err;
    await holeKurse();
    return false;
  }
}
const warte = (ms) => new Promise((fertig) => setTimeout(fertig, ms));
let kursLauf = null; // laufender Abruf der Kurse
/**
 * Holt, was heute noch fehlt: Symbole zu neuen Wertpapieren, Wechselkurse, dann je Wertpapier die Schlusskurse – höchstens
 * so viele Abrufe am Tag, wie die Quelle erlaubt, mit der Pause, die sie braucht. Läuft im Hintergrund; nach jedem Abruf
 * wird das Fach geschrieben, damit kein Abruf doppelt verbraucht wird (auch nicht von einem zweiten Gerät). Ohne Schlüssel oder ohne Funktion bleibt
 * alles beim Datenstand vom Surface.
 */
function aktualisiereKurse() {
  if (!S.keys || !S.stand || pruefe(S.stand)) return Promise.resolve();
  kursLauf ??= (async () => {
    const keys = S.keys;
    let k = null, offen = 0; // offen: Änderungen, die noch nicht im Fach stehen
    const sichere = async () => { if (!offen) return true; offen = 0; const ok = await schreibeKurse(k); if (!ok) k = passend(S.kurse, S.kursLage.quelle); return ok; };
    // Seite neu zeichnen, aber niemandem die Eingabe nehmen: Wer gerade tippt, sieht die neuen Werte beim nächsten Wechsel
    const zeige = () => {
      const tippt = document.activeElement?.matches?.("input, select, textarea");
      if (S.tab === "einstellungen" && S.form && ungespeichert()) aktualisiereAktion(); else if (!tippt) render();
    };
    try {
      if (!kurseGeholt) { const vorher = S.kurse; await holeKurse(); if (S.keys === keys && S.kurse !== vorher) zeige(); } // erst lesen, was ein anderes Gerät heute schon geholt hat
      if (S.keys !== keys) return;
      if (!S.kursLage) { S.kursLage = await kursFunktion("status"); if (S.keys !== keys) return; setzeWirk(); if (!S.kursLage.bereit) zeige(); }
      if (!S.kursLage.bereit) return;
      const st = S.kursLage, tag = heute();
      k = passend(S.kurse, st.quelle);
      let f = faellig(S.stand, k, tag);
      if (!f.symbole.length && !f.fx.length && (!f.kurse.length || frei(k, tag, st.limit) <= 0)) return;
      S.kursLage = { ...st, laeuft: true };
      if (f.symbole.length) { k = mitSymbolen(k, (await kursFunktion("symbole", { isins: f.symbole })).symbole); offen++; f = faellig(S.stand, k, tag); }
      // Wechselkurse: am Anfang und wieder, sobald ein Wertpapier an einen Börsenplatz in anderer Währung wechselt (je Währung einmal im Lauf)
      const versucht = new Set();
      const holeFx = async () => {
        const fehlt = faellig(S.stand, k, tag).fx.filter((w) => !versucht.has(w));
        if (!fehlt.length) return;
        fehlt.forEach((w) => versucht.add(w));
        k = mitFx(k, (await kursFunktion("fx", { waehrungen: fehlt })).fx, tag); offen++;
      };
      if (f.fx.length) await holeFx();
      for (let n = 0; S.keys === keys; n++) {
        const isin = faellig(S.stand, k, tag).kurse[0];
        if (!isin || frei(k, tag, st.limit) <= 0) break;
        if (n > 0 && st.pause > 0) await warte(st.pause * 1000);
        if (S.keys !== keys) return;
        k = zaehle(k, tag);
        const antwort = await kursFunktion("kurs", { symbol: symbol(k, isin).s }), r = mitAntwort(k, isin, antwort, tag);
        k = r.kurse; offen++;
        if (antwort?.grund === "schluessel") S.kursLage = { ...S.kursLage, fehler: "Die Kursquelle lehnt den Schlüssel ab." };
        if (!r.weiter) break;
        try { await holeFx(); } catch { /* ohne Wechselkurs bleibt es dort beim Wert der Bank */ }
        await sichere(); // nach jedem Abruf ablegen: Wer die App vorher schließt, verbraucht den Abruf nicht noch einmal
      }
    } catch { /* keine Verbindung oder die Funktion gibt es nicht: Es bleibt beim Datenstand vom Surface */ }
    if (S.keys !== keys) return;
    try { if (k) await sichere(); } catch { /* beim nächsten Öffnen wieder */ }
    if (S.kursLage?.laeuft) {
      S.kursLage = { ...S.kursLage, laeuft: false };
      setzeWirk();
      try { await messe(); } catch { /* ohne neuen Messpunkt geht es auch */ }
      if (S.keys !== keys) return;
      zeige();
    }
  })().finally(() => { kursLauf = null; });
  return kursLauf;
}

let messGeholt = false; // das Fach „messung“ ist in dieser Sitzung schon einmal aus der Datenbank gelesen
async function holeMessung() {
  const r = await rpc("pf_get", { p_token: S.keys.token, p_slot: "messung", p_known_rev: S.messung ? S.messRev : null });
  messGeholt = true;
  if (r.unchanged) return;
  if (r.data) await uebernimmMessung(r, true);
  else if (S.messung) { S.messung = null; S.messRev = 0; LS.del("messung"); setzeWirk(); } // Ablage wurde zurückgesetzt
}
/** Schreibt die Messung. Bei einem Konflikt (ein anderes Gerät war schneller) dessen Stand holen und beiKonflikt() versuchen. */
async function schreibeMessung(neu, beiKonflikt = null) {
  const keys = S.keys, data = await encrypt(keys.aes, "messung", JSON.stringify(neu));
  try {
    const r = await rpc("pf_put", { p_token: keys.token, p_slot: "messung", p_data: data, p_rev: S.messRev });
    if (S.keys !== keys) return;
    S.messung = neu; S.messRev = r.rev;
    LS.set("messung", { rev: r.rev, data });
    setzeWirk();
  } catch (err) {
    if (err.status === 409 && beiKonflikt && S.keys === keys) { await holeMessung(); await beiKonflikt(); } else throw err;
  }
}
/**
 * Hält zum Datenstand einen Messpunkt fest (Depotwerte, Kontostände, Geldflüsse seit dem vorigen Punkt) und rechnet die
 * Gesamtrendite der Jahre mit Startwert, sobald die Buchungen aus dem Bank-Hub da sind. Je Tag des Datenstands entsteht
 * ein Punkt (mit eigenen Kursen der Tag der Kurse, sonst der Lauf auf dem Surface); ändert sich nichts, wird nichts geschrieben.
 */
let messKette = Promise.resolve(); // Messläufe nacheinander: zwei gleichzeitige schrieben denselben Punkt zweimal
function messe() {
  const lauf = messKette.then(() => messeJetzt());
  messKette = lauf.catch(() => {});
  return lauf;
}
async function messeJetzt(nochmal = true) {
  if (!hubDaten || !S.keys || !S.stand || pruefe(S.stand) || !S.wirk) return;
  if (!messGeholt) await holeMessung(); // erst den Stand der Datenbank kennen, dann schreiben
  const auswahl = hubAuswahl(basisPlan()), nr = surfaceNr();
  if (!auswahl.length) return;
  const alt = S.messung, punkteAlt = alt?.punkte ?? [];
  const p = messpunkt(S.wirk, hubDaten, { auswahl, surfaceNr: nr, vorher: vorgaenger(punkteAlt, String(S.wirk.heute).slice(0, 10)), seit: hubGeladenSeit, heute: heute(), ...regelwerk() });
  const start = alt?.start ?? {};
  const neu = { ...(alt ?? {}), v: 1, punkte: fuegeEin(punkteAlt, p) }; // alles Übrige (Startwerte, Zuordnungen) bleibt
  if (Object.keys(start).length) {
    neu.start = start;
    // Startwert, Endwert und Geldflüsse für dieselben Depots und Konten: nur die, die zur Gesamtrendite zählen
    const u = imUmfang(S.wirk, hubDaten, { auswahl, surfaceNr: nr, ohne: alt?.umfang?.ohne ?? [], heute: heute() });
    neu.jahre = jahreMitStart(hubDaten, { start, jahreAlt: alt?.jahre ?? {}, punkt: u.punkt, auswahl: u.auswahl, surfaceNr: u.surfaceNr, geladenSeit: hubGeladenSeit, konten: u.konten, heute: heute(),
      uebertraege: alt?.uebertraege ?? [], ...regelwerk() });
  } else { delete neu.start; delete neu.jahre; }
  if (JSON.stringify(neu) === JSON.stringify(alt)) return;
  await schreibeMessung(neu, nochmal ? () => messeJetzt(false) : null);
}
/** Ändert die Messung (aendere(alt) liefert den neuen Stand) und schreibt sie; war ein anderes Gerät schneller, noch einmal auf dessen Stand. */
async function aendereMessung(aendere) {
  if (!messGeholt) await holeMessung();
  const schreibe = () => schreibeMessung(aendere(S.messung ?? { v: 1, punkte: [] }));
  try { await schreibe(); } catch (err) { if (err.status !== 409) throw err; await holeMessung(); await schreibe(); }
}
/**
 * Zuordnung von Buchungen berichtigen (Vermögen, Buchungen hinter der Gesamtrendite): einzelne Buchung als Ertrag, als
 * Geldfluss oder als intern, oder alle Eingänge einer Gegenseite als Ertrag. Gespeichert werden nur Kennungen, keine
 * Namen und keine Texte. Danach rechnen Entnahmen, Messpunkt und Gesamtrendite neu.
 */
async function berichtige(el, aendere, meldung) {
  el.disabled = true;
  try {
    await aendereMessung(aendere);
    setzeWirk();
    await messe();
    render();
    toast(meldung);
  } catch {
    el.disabled = false;
    toast("Das hat nicht geklappt. Bitte noch einmal versuchen.");
  }
}
function setzeZuordnung(el) {
  const id = el.dataset.id, art = el.dataset.art;
  berichtige(el, (m) => {
    const z = { ...(m.zuordnung ?? {}) }, neu = { ...m };
    if (art === "auto") delete z[id]; else z[id] = art;
    if (Object.keys(z).length) neu.zuordnung = z; else delete neu.zuordnung;
    return neu;
  }, art === "ertrag" ? "Als Ertrag zugeordnet." : art === "fluss" ? "Als Geldfluss zugeordnet." : art === "intern" ? "Zählt nicht mehr als Geldfluss." : "Zuordnung zurückgesetzt.");
}
function setzeQuelle(el) {
  const q = el.dataset.quelle, an = el.dataset.an === "1";
  berichtige(el, (m) => {
    const liste = (m.ertragVon ?? []).filter((x) => x !== q), neu = { ...m };
    if (an) liste.push(q);
    if (liste.length) neu.ertragVon = liste; else delete neu.ertragVon;
    return neu;
  }, an ? "Eingänge dieser Gegenseite gelten als Ertrag." : "Regel aufgehoben.");
}
/**
 * Startwert eines Jahres übernehmen (Wert von Depots und Konten zum Jahresbeginn) oder, mit leerem Wert, entfernen.
 * Er steht nur in der verschlüsselten Messung. Das Jahr und das Vorjahr (das an diesem Wert endet) werden neu gerechnet.
 */
async function setzeStartwert(form) {
  const jahr = Number(form.dataset.jahr), meldung = $("[data-meldung]", form), knopf = $("button[type=submit]", form);
  const tag = leseTag($('[name="tag"]', form).value), wertText = $('[name="wert"]', form).value.trim(), wert = leseZahl(wertText);
  const fehler = wertText === "" ? null : !tag ? `Bitte den Stichtag als Tag angeben, etwa 31.12.${jahr - 1}.` : tag < `${jahr - 1}-12-01` || tag > `${jahr}-01-31` ? `Der Stichtag muss um den Jahreswechsel ${jahr - 1}/${jahr} liegen.`
    : wert === null || !(wert > 0) ? "Bitte den Wert in Euro angeben, etwa 250.000." : null;
  if (fehler) { meldung.textContent = fehler; return; }
  knopf.disabled = true; meldung.textContent = "";
  try {
    if (!messGeholt) await holeMessung();
    const alt = S.messung ?? { v: 1, punkte: [] }, start = { ...(alt.start ?? {}) }, jahre = { ...(alt.jahre ?? {}) };
    if (wertText === "") delete start[jahr]; else start[jahr] = { d: tag, wert: Math.round(wert * 100) / 100 };
    delete jahre[jahr]; delete jahre[jahr - 1];
    const neu = { ...alt, start, jahre };
    if (!Object.keys(start).length) { delete neu.start; delete neu.jahre; }
    await schreibeMessung(neu);
    // reichen die geladenen Buchungen nicht bis zum Startwert zurück, den Bank-Hub neu laden; sonst gleich rechnen
    await rechneMessungNeu();
    render();
    toast(wertText === "" ? "Startwert entfernt." : "Startwert übernommen.");
  } catch {
    knopf.disabled = false;
    meldung.textContent = "Das hat nicht geklappt. Bitte noch einmal versuchen.";
  }
}

/** Nach einer Änderung an der Messung neu rechnen; reichen die geladenen Buchungen nicht weit genug zurück, den Bank-Hub neu laden. */
async function rechneMessungNeu() {
  if (hubDaten && hubSeit() < hubGeladenSeit) { hubDaten = null; await ladeHub(); } else await messe();
}
/**
 * Auswahl, welche Depots und Konten zur Gesamtrendite zählen (Vermögen, Wertentwicklung). Gespeichert werden die Kennungen
 * der ausgenommenen (letzte vier Ziffern oder Name, wie im Datenstand). Startwert, Endwert und Geldflüsse gelten dann für
 * dieselben Depots und Konten.
 */
async function setzeUmfang(form) {
  const meldung = $("[data-meldung]", form), knopf = $("button[type=submit]", form);
  const felder = [...form.querySelectorAll("select[data-key]")], ohne = felder.filter((f) => f.value === "nein").map((f) => f.dataset.key);
  if (felder.length && ohne.length === felder.length) { meldung.textContent = "Mindestens ein Depot oder Konto muss zählen."; return; }
  knopf.disabled = true; meldung.textContent = "";
  try {
    await aendereMessung((m) => { const neu = { ...m }; if (ohne.length) neu.umfang = { ohne }; else delete neu.umfang; return neu; });
    await messe();
    render();
    toast("Auswahl übernommen.");
  } catch {
    knopf.disabled = false;
    meldung.textContent = "Das hat nicht geklappt. Bitte noch einmal versuchen.";
  }
}
/**
 * Depotübertrag von Hand eintragen oder entfernen: Wertpapiere, die ohne Geldbuchung ins Depot kamen oder es verließen.
 * Er zählt wie ein Geldfluss seines Tages, in der Gesamtrendite seines Jahres und in der Messung. Das betroffene Jahr
 * wird neu gerechnet, wenn es das laufende oder das vorige ist (so weit zurück lädt die App die Buchungen); ein älteres
 * Jahr bleibt, wie es gerechnet wurde. Ergebnis: dieses ältere Jahr oder null.
 */
async function aendereUebertraege(aendere, tag) {
  const grenze = Number(heute().slice(0, 4)) - 1;
  let bleibt = null;
  await aendereMessung((m) => {
    const neu = { ...m }, liste = aendere(m.uebertraege ?? []), jahr = jahrZuTag(m.start, tag);
    if (liste.length) neu.uebertraege = liste; else delete neu.uebertraege;
    bleibt = jahr && neu.jahre?.[jahr] && Number(jahr) < grenze ? jahr : null;
    if (jahr && neu.jahre?.[jahr] && !bleibt) { neu.jahre = { ...neu.jahre }; delete neu.jahre[jahr]; }
    return neu;
  });
  await rechneMessungNeu();
  return bleibt;
}
async function setzeUebertrag(form) {
  const meldung = $("[data-meldung]", form), knopf = $("button[type=submit]", form);
  const tag = leseTag($('[name="am"]', form).value), wert = leseZahl($('[name="betrag"]', form).value), ab = $('[name="richtung"]', form).value === "ab";
  const fehler = !tag ? "Bitte den Tag der Einbuchung angeben, etwa 15.03.2026." : tag > heute() ? "Der Tag liegt in der Zukunft."
    : wert === null || !(wert > 0) ? "Bitte den Wert in Euro angeben, etwa 50.000." : null;
  if (fehler) { meldung.textContent = fehler; return; }
  knopf.disabled = true; meldung.textContent = "";
  const eintrag = { id: Math.random().toString(36).slice(2, 10), d: tag, wert: Math.round(wert * 100) / 100, ...(ab ? { ab: 1 } : {}) };
  try {
    const bleibt = await aendereUebertraege((liste) => [...liste, eintrag].sort((x, y) => x.d.localeCompare(y.d)), tag);
    render();
    toast(bleibt ? `Eingetragen. Das Jahr ${bleibt} liegt zu weit zurück und wird nicht neu gerechnet.` : "Depotübertrag eingetragen.");
  } catch {
    knopf.disabled = false;
    meldung.textContent = "Das hat nicht geklappt. Bitte noch einmal versuchen.";
  }
}
async function entferneUebertrag(el) {
  const id = el.dataset.id, alt = (S.messung?.uebertraege ?? []).find((x) => x.id === id);
  if (!alt) return;
  el.disabled = true;
  try {
    const bleibt = await aendereUebertraege((liste) => liste.filter((x) => x.id !== id), alt.d);
    render();
    toast(bleibt ? `Entfernt. Das Jahr ${bleibt} liegt zu weit zurück und wird nicht neu gerechnet.` : "Depotübertrag entfernt.");
  } catch {
    el.disabled = false;
    toast("Das hat nicht geklappt. Bitte noch einmal versuchen.");
  }
}

/** Schreibt die Einstellungen. erwartet = bisherige Nummer des Fachs (0: noch leer); bei Abweichung Fehler 409. */
async function schreibePlan(plan, erwartet) {
  const data = await encrypt(S.keys.aes, "plan", JSON.stringify(fuerSpeicher(plan)));
  const r = await rpc("pf_put", { p_token: S.keys.token, p_slot: "plan", p_data: data, p_rev: erwartet });
  S.plan = plan; S.planRev = r.rev; S.planAlt = false;
  LS.set("plan", { rev: r.rev, data });
  setzeWirk();
}

async function holeStand(keys = S.keys) {
  let r = await rpc("pf_get", { p_token: keys.token, p_slot: "stand", p_known_rev: S.stand ? S.rev : null });
  // Gleiche Nummer, anderer Zeitpunkt: Die Ablage wurde neu eingerichtet. Dann den Stand vollständig holen.
  if (r.unchanged && r.updated_at !== S.updatedAt) r = await rpc("pf_get", { p_token: keys.token, p_slot: "stand" });
  return r;
}
/** Einstellungen holen; gibt es noch keine, entstehen sie einmalig aus dem Stand des Surface-Programms. */
async function holePlan() {
  const r = await rpc("pf_get", { p_token: S.keys.token, p_slot: "plan", p_known_rev: S.plan ? S.planRev : null });
  if (r.unchanged) return false;
  if (r.data) { await uebernimmPlan(r, true); return true; }
  if (S.plan) { S.plan = null; S.planRev = 0; S.planAlt = false; LS.del("plan"); setzeWirk(); } // Ablage wurde zurückgesetzt
  if (!S.stand || pruefe(S.stand)) return false;
  try { await schreibePlan(ausStand(S.stand), 0); }
  catch (err) { if (err.status !== 409) throw err; await uebernimmPlan(await rpc("pf_get", { p_token: S.keys.token, p_slot: "plan" }), true); }
  return true;
}

let laufend = null; // laufendes Neuladen; weitere Aufrufe warten auf dasselbe Ergebnis
function aktualisiere(manuell = false) {
  if (!S.keys) return Promise.resolve();
  laufend ??= lade(manuell).finally(() => { laufend = null; ladeHub(); });
  return laufend;
}
async function lade(manuell) {
  try {
    const r = await holeStand();
    let neu = false;
    if (r.data) { await uebernimmStand(r, true); neu = true; }
    else if (!r.unchanged) S.phase = S.stand ? "bereit" : "leer";
    const planNeu = await holePlan();
    try { await holeMessung(); } catch { /* die Messung ist Zugabe: ohne sie geht alles andere weiter */ }
    try { await holeKurse(); } catch { /* ebenso die Kurse */ }
    S.online = true; S.meldung = null;
    if (planNeu && S.tab === "einstellungen" && !ungespeichert()) S.form = S.plan ? formAusPlan(S.plan) : null;
    if (manuell) toast(neu ? "Neuer Stand geladen." : planNeu ? "Einstellungen neu geladen." : S.stand ? "Der Stand ist aktuell." : "Noch kein Datenstand vorhanden.");
  } catch (err) {
    if (err.status === 401 || err.status === 403) { abmelden("Das gespeicherte Kennwort gilt nicht mehr. Bitte das aktuelle Kennwort eingeben."); return; }
    if (istNetzfehler(err)) { S.online = false; if (manuell) toast("Keine Verbindung."); }
    else S.meldung = fehlertext(err);
  }
  // Solange jemand in den Einstellungen tippt, bleibt die Seite stehen (sonst gingen Eingaben verloren).
  if (S.tab === "einstellungen" && S.form && ungespeichert()) aktualisiereAktion(); else render();
}

// ---------- Bank-Hub ----------
// Konten und Kontostände kommen täglich aus dem Bank-Hub (gleiche Datenbank, gleiches Kennwort) über sein Modul. Was es
// liefert, enthält IBANs, Empfänger und Buchungstexte: Das bleibt im Speicher; abgelegt wird nichts davon.
let hubModul = null, hubLaeuft = null, hubDaten = null, hubAbgelegt = null; // hubDaten: Konten und Buchungen des Jahres, nur im Speicher
let pruefung = null; // { daten, jahr } für „Entnahmen prüfen“, nur solange die Einstellungen offen sind
async function hubLaden(seit, fortschritt = null) {
  hubModul ??= await import(HUB_MODUL);
  return hubModul.bankhubLaden({ token: S.keys.token, aes: S.keys.aes, seit, fortschritt });
}
function hubFehler(err) {
  if (err?.code === "PT401" || err?.status === 401 || err?.status === 403) return "Der Bank-Hub ist mit einem anderen Kennwort eingerichtet.";
  if (err?.name === "OperationError") return "Die Daten des Bank-Hubs lassen sich mit diesem Kennwort nicht lesen.";
  return "Der Bank-Hub ist gerade nicht erreichbar.";
}
/**
 * Ab diesem Tag werden die Buchungen aus dem Bank-Hub geladen: Dezember des Vorjahres; früher, wenn ein Startwert des
 * laufenden oder des vorigen Jahres weiter zurückliegt und dessen Jahr noch nicht abgeschlossen ist (auch, wenn sein
 * Ergebnis nach einem nachgetragenen Depotübertrag neu zu rechnen ist).
 */
function hubSeit() {
  const jahr = Number(heute().slice(0, 4));
  let seit = `${jahr - 1}-12-01`;
  for (const [j, s] of Object.entries(S.messung?.start ?? {})) if (Number(j) >= jahr - 1 && !S.messung?.jahre?.[j]?.fest && s.d < seit) seit = s.d;
  return seit;
}
let hubGeladenSeit = null; // ab diesem Tag sind die Buchungen in hubDaten geladen
/** Konten, Kontostände und die Buchungen des laufenden Jahres holen (ab Dezember davor: reichen sie so weit, zählt das Jahr ab 1. Januar). */
function ladeHub() {
  if (!S.keys) return Promise.resolve();
  hubLaeuft ??= (async () => {
    const keys = S.keys;
    try {
      const seit = hubSeit(), d = await hubLaden(seit);
      if (S.keys !== keys) return;
      hubDaten = d.eingerichtet ? d : null; hubGeladenSeit = seit;
      S.hub = { eingerichtet: d.eingerichtet, konten: hubKonten(d), stand: d.stand, fehler: null };
      setzeWirk();
      try { await messe(); } catch { /* ohne neuen Messpunkt geht es auch */ }
      if (S.keys !== keys) return;
    } catch (err) {
      if (S.keys !== keys) return;
      S.hub = { ...(S.hub ?? { konten: [] }), fehler: hubFehler(err) };
    }
    setzeWirk();
    if (S.tab === "einstellungen" && S.form && ungespeichert()) aktualisiereAktion(); else render();
    aktualisiereKurse(); // im Hintergrund; danach entsteht der Messpunkt mit den neuen Kursen
  })().finally(() => { hubLaeuft = null; });
  return hubLaeuft;
}
function hubInfo() {
  const st = S.stand?.konten ?? [];
  return { ...(S.hub ?? {}), zuordnung: zuordnen(S.hub?.konten, st), vorschlag: vorschlag(S.hub?.konten, st) };
}
/** Plan, wie er gerade im Formular steht (sonst der gespeicherte). */
const planJetzt = () => (S.form ? planAusForm(S.form, planTag(), basisPlan()).plan : basisPlan());
async function pruefeEntnahmen() {
  const ziel = $("[data-pruefung]");
  if (!ziel || !S.keys) return;
  const jahr = Number(heute().slice(0, 4));
  ziel.innerHTML = `<p class="klein" data-fortschritt>Umsätze ${jahr} werden geladen …</p>`;
  try {
    const daten = hubDaten ?? await hubLaden(`${jahr}-01-01`, (n, gesamt) => { const p = $("[data-fortschritt]"); if (p) p.textContent = `Umsätze werden gelesen: ${n} von ${gesamt}`; });
    if (S.tab !== "einstellungen") return;
    pruefung = { daten, jahr };
    zeigePruefung();
  } catch (err) {
    const z = $("[data-pruefung]");
    if (z) z.innerHTML = `<p class="hinweis">${esc(hubFehler(err))}</p>`;
  }
}
function zeigePruefung() {
  const ziel = $("[data-pruefung]");
  if (!ziel || !pruefung) return;
  const plan = planJetzt();
  ziel.innerHTML = htmlPruefung(entnahmeWege(pruefung.daten, { auswahl: hubAuswahl(plan), von: plan?.bankhub?.von, an: plan?.bankhub?.an,
    jahr: pruefung.jahr, heute: heute(), tage: S.stand?.tage ?? [], surfaceNr: surfaceNr(), ausgenommen: plan?.bankhub?.aus ?? [], ...regelwerk() }));
}

function abmelden(text = null) {
  LS.del("key"); LS.del("stand"); LS.del("plan"); LS.del("hubtage"); LS.del("messung"); LS.del("kurse");
  pruefung = null; hubDaten = null; hubAbgelegt = null; messGeholt = false; kurseGeholt = false; hubGeladenSeit = null; jahrBuchungen = null;
  Object.assign(S, { hub: null, hubTage: null, kurse: null, kurseRev: 0, kursLage: null, messung: null, messRev: 0, keys: null, stand: null, rev: 0, updatedAt: null, plan: null, planRev: 0, planAlt: false, wirk: null, form: null, meldung: null, phase: "gesperrt", sperrText: text });
  if (S.tab === "einstellungen") S.tab = S.vorher;
  schliesseBlatt();
  render();
}

// ---------- Entsperren ----------
let beschaeftigt = false;
function setBeschaeftigt(on) { beschaeftigt = on; document.documentElement.classList.toggle("beschaeftigt", on); }

async function entsperren(form) {
  if (beschaeftigt) return;
  const feld = $("#kennwort", form), meldung = $("[data-meldung]", form), knopf = $("button[type=submit]", form);
  const kw = normalizeKennwort(feld.value);
  if (!isKennwort(kw)) {
    meldung.textContent = kw.length !== KENNWORT_LEN
      ? `Das Kennwort hat ${KENNWORT_LEN} Zeichen, eingegeben sind ${kw.length}.`
      : "Das Kennwort enthält ein Zeichen, das nicht vorkommt (zum Beispiel U).";
    feld.focus();
    return;
  }
  setBeschaeftigt(true); knopf.disabled = true; knopf.textContent = "Prüfe …"; meldung.textContent = "";
  try {
    const master = await masterFromKennwort(kw);
    const keys = await keysFromMaster(master);
    const r = await holeStand(keys);
    S.keys = keys; S.sperrText = null; S.meldung = null; S.online = true;
    S.gemerkt = LS.set("key", toB64(master));
    if (r.data) await uebernimmStand(r, true); else S.phase = "leer";
    try { await holePlan(); } catch (err) { if (!istNetzfehler(err)) S.meldung = fehlertext(err); }
    try { await holeKurse(); } catch { /* die Kurse sind Zugabe: ohne sie gilt der Datenstand vom Surface */ }
    render();
    ladeHub();
  } catch (err) {
    S.keys = null;
    meldung.textContent = fehlertext(err);
    knopf.disabled = false; knopf.textContent = "Entsperren";
  } finally { setBeschaeftigt(false); }
}

// ---------- Einstellungen bearbeiten ----------
const basisPlan = () => S.plan ?? (S.stand && !pruefe(S.stand) ? ausStand(S.stand) : null);
function ungespeichert() {
  if (!S.form || !basisPlan()) return false;
  const { plan, fehler } = planAusForm(S.form, planTag(), basisPlan());
  return fehler.length > 0 || !gleich(plan, basisPlan()) || S.form.startNeu === "ja";
}
/** Wirkung der Eingaben zeigen und die Knöpfe passend schalten; das Formular selbst bleibt unangetastet. */
function aktualisiereAktion() {
  const unten = $("[data-unten]");
  if (!unten || !S.form) { passeUntenAn(); return; }
  zeigeAbhaengiges($("#app"));
  const wirkung = $("[data-wirkung]", unten), sp = $('[data-akt="speichern"]', unten), vw = $('[data-akt="verwerfen"]', unten);
  const { plan, fehler, themen } = planAusForm(S.form, planTag(), basisPlan());
  zeigeZustand(unten, plan, themen);
  const dirty = fehler.length > 0 || !gleich(plan, basisPlan()) || S.form.startNeu === "ja";
  vw.disabled = !dirty; sp.disabled = (!dirty && !S.planAlt) || fehler.length > 0; // ein umgerechneter Plan lässt sich auch unverändert speichern
  wirkung.classList.toggle("fehler", fehler.length > 0);
  const st = fehler.length ? null : wirksam(mitHub(plan), plan), r = st ? ergebnis(st) : null, j = st ? entnahmenJahr(st) : null;
  wirkung.classList.toggle("achtung", !!r && !!(r.aufgebrauchtAb || r.lueckeAb)); // Lücke oder aufgebraucht: in Orange
  // dazu, wo das Jahr mit diesem Plan steht (dieselbe Rechnung wie die Jahreskarte)
  const imJahr = j && j.status !== "offen" ? ` ${j.jahr}: ${Math.abs(j.differenz) < 0.5 ? "genau im Plan" : `${eur(Math.abs(j.differenz))} ${j.differenz > 0 ? "über" : "unter"} Plan`}.` : "";
  if (fehler.length) wirkung.textContent = fehler[0] + (fehler.length > 1 ? ` (und ${fehler.length - 1} weitere)` : "");
  else wirkung.textContent = (dirty ? "Noch nicht gespeichert. " : "")
      + (r.aufgebrauchtAb ? `Vermögen aufgebraucht ${monatText(r.aufgebrauchtAb)}.` : r.lueckeAb ? `Lücke ab ${monatText(r.lueckeAb)}.` : `Reicht ohne Lücke bis ${monatText(r.ende)}.`) + imJahr;
  // Übersicht unter „Ziele“: Einnahmen, fixe Ausgaben, Geld zum Leben und die Entnahme, die sich daraus ergibt
  const uebersicht = $("[data-ziel-uebersicht]");
  if (uebersicht) uebersicht.innerHTML = htmlZielUebersicht(r);
  passeUntenAn();
}
/** Punkte auf den Kacheln: grün „in Ordnung“, orange „bitte prüfen“, ohne Punkt bei leeren Themen (lib/zustand.js). */
function zeigeZustand(unten, plan, themen) {
  const z = themenZustand({ plan, fehlerThemen: themen, jetzt: planTag().slice(0, 7), heute: heute(), standDa: Boolean(S.stand),
    tageAlt: depotAlter(), veraltetAb: VERALTET_AB_TAGEN, hub: S.hub });
  for (const k of unten.querySelectorAll('[data-akt="thema"]')) {
    const zustand = z[k.dataset.thema] ?? null, name = (THEMEN.find((t) => t.id === k.dataset.thema)?.name ?? "").replace(/\u00ad/g, "");
    if (zustand) { k.dataset.status = zustand; k.setAttribute("aria-label", `${name}, ${zustand === "ok" ? "in Ordnung" : "bitte prüfen"}`); }
    else { delete k.dataset.status; k.removeAttribute("aria-label"); }
  }
}
/** Der untere Teil steht fest über der Seite; die Seite hält unten so viel Platz frei, wie er hoch ist. */
function passeUntenAn() {
  const unten = $("[data-unten]");
  if (unten) document.documentElement.style.setProperty("--unten-h", `${unten.offsetHeight}px`);
  else document.documentElement.style.removeProperty("--unten-h");
}
async function speichern() {
  if (beschaeftigt || !S.form) return;
  S.form = leseForm($("#app"));
  const { plan: gelesen, fehler } = planAusForm(S.form, planTag(), basisPlan());
  if (fehler.length) { aktualisiereAktion(); return; }
  const plan = mitStand(gelesen, ergebnis(wirksam(S.stand, gelesen))); // Planstand: was der Plan heute vorhersagt
  if (!navigator.onLine) { toast("Offline. Speichern geht nur mit Verbindung."); return; }
  setBeschaeftigt(true);
  try {
    await schreibePlan(plan, S.planRev);
    S.form = formAusPlan(plan); S.offen = null; // nach dem Speichern zurück zur Übersicht (die Reihenfolge der Karten kann sich ändern)
    render(); window.scrollTo(0, 0); toast("Gespeichert.");
  } catch (err) {
    if (err.status === 409) {
      try { await uebernimmPlan(await rpc("pf_get", { p_token: S.keys.token, p_slot: "plan" }), true); } catch { /* beim nächsten Laden */ }
      S.form = S.plan ? formAusPlan(S.plan) : S.form; S.offen = null;
      render(); toast("Inzwischen auf einem anderen Gerät geändert. Neu geladen, bitte die Änderung wiederholen.");
    } else if (err.status === 401 || err.status === 403) abmelden("Das gespeicherte Kennwort gilt nicht mehr. Bitte das aktuelle Kennwort eingeben.");
    else toast(fehlertext(err));
  } finally { setBeschaeftigt(false); }
}
/**
 * Eine gerechnete Variante des Plans in die Einstellungen eintragen: dort ansehen, ändern, speichern oder verwerfen.
 * thema: Thema, das gezeigt wird; mit id stattdessen das Thema, in dem die Karte dieses Objekts steht.
 */
function uebernimmVariante(plan, thema, was, id = null) {
  if (S.tab !== "einstellungen") S.vorher = S.tab;
  S.tab = "einstellungen"; S.thema = thema; S.offen = null; S.form = formAusPlan(plan);
  render(); window.scrollTo(0, 0);
  if (id !== null) zeigeObjekt(id);
  toast(`Eingetragen: ${was}. Gültig mit „Speichern“.`);
}
/** Karte eines Objekts in den Einstellungen zeigen: ihr Thema öffnen und sie in die Mitte holen. */
function zeigeObjekt(id) {
  let app = $("#app");
  const thema = themaVon(app, id);
  if (!thema) return;
  // steht die Karte in einem Thema mit Übersicht, wird ihre Detaileingabe geöffnet
  const pfad = [...app.querySelectorAll('[data-f$="|id"]')].find((x) => x.value === id)?.closest("[data-karte]")?.dataset.karte ?? null;
  if (thema !== S.thema || pfad !== S.offen) { S.thema = thema; S.offen = pfad; render(); app = $("#app"); }
  const karte = [...app.querySelectorAll('[data-f$="|id"]')].find((x) => x.value === id)?.closest(".karte");
  const feld = karte?.querySelector('[data-fm$="|verkauf"]') ?? karte;
  if (feld) { feld.scrollIntoView({ block: "center" }); if (feld !== karte) feld.focus({ preventScroll: true }); }
}
/** Erstes Objekt, dessen Verkauf oder Auszahlung eine Variante gegenüber dem geltenden Plan ändert (für den Sprung zur Karte). */
function geaendertesObjekt(plan) {
  const bisher = new Map((basisPlan()?.werte ?? []).map((w) => [w.id, w.verkauf ?? null]));
  return (plan.werte ?? []).find((w) => bisher.has(w.id) && bisher.get(w.id) !== (w.verkauf ?? null))?.id ?? null;
}
function oeffneEinstellungen() {
  if (S.tab === "einstellungen") { if (ungespeichert()) { toast("Erst speichern oder verwerfen."); return; } S.tab = S.vorher; S.form = null; }
  else { S.vorher = S.tab; S.tab = "einstellungen"; S.form = basisPlan() ? formAusPlan(basisPlan()) : null; S.auf.clear(); }
  render(); window.scrollTo(0, 0);
}

// ---------- Erfolgsquote: rechnet im Hintergrund, die Seite wartet nicht darauf ----------
const Z = { fuer: null, nr: 0, erfolg: null, tabelle: null, vorschlaege: null, sicher: null, fehler: false, worker: null, ohneWorker: false };
/** Ergebnisse zum gezeigten Stand, sonst null (dann zeigt die Seite „wird gerechnet“). */
const zufall = () => (S.wirk && Z.fuer === S.wirk ? Z : null);
function nimmZufall(nr, art, daten) {
  if (nr !== Z.nr) return; // gehört zu einem älteren Stand
  if (art === "erfolg") Z.erfolg = daten; else if (art === "tabelle") Z.tabelle = daten; else if (art === "vorschlaege") Z.vorschlaege = daten; else if (art === "sicher") Z.sicher = daten; else Z.fehler = true;
  if (S.phase !== "bereit" || S.tab === "einstellungen" || Z.fuer !== S.wirk) return;
  fuelleErfolg($("#app"), S.wirk, Z);
  if (art === "erfolg") zeichne();
}
/** Ersatzweg ohne Web Worker: dieselbe Rechnung hier, in Schritten. */
function rechneHier(nr, stand) {
  const melde = (art, daten) => nimmZufall(nr, art, daten), gilt = () => nr === Z.nr;
  Promise.all([import("./lib/zufall.js"), import("./lib/optimierung.js"), new Promise((fertig) => setTimeout(fertig, 50))])
    .then(([z, o]) => z.rechneSchrittweise(stand, melde, gilt).then(() => o.vorschlaegeSchrittweise(stand, melde, gilt)).then(() => z.sicherSchrittweise(stand, melde, gilt)))
    .catch(() => nimmZufall(nr, "fehler", null));
}
function starteZufall() {
  const stand = S.wirk;
  if (!stand || Z.fuer === stand) return;
  Object.assign(Z, { fuer: stand, erfolg: null, tabelle: null, vorschlaege: null, sicher: null, fehler: false });
  const nr = ++Z.nr;
  if (!Z.ohneWorker) {
    try {
      if (!Z.worker) {
        Z.worker = new Worker(new URL("./rechner.js", import.meta.url), { type: "module" });
        Z.worker.onmessage = (ev) => nimmZufall(ev.data.nr, ev.data.art, ev.data.daten);
        Z.worker.onerror = (ev) => { ev.preventDefault?.(); Z.ohneWorker = true; Z.worker?.terminate(); Z.worker = null; if (Z.fuer) rechneHier(Z.nr, Z.fuer); };
      }
      Z.worker.postMessage({ nr, stand });
      return;
    } catch { Z.ohneWorker = true; Z.worker = null; }
  }
  rechneHier(nr, stand);
}

// ---------- Darstellung ----------
function render() {
  const app = $("#app");
  document.body.classList.remove("mit-leiste", "mit-unten");
  if (S.phase === "start") { app.innerHTML = ""; return; }
  if (S.phase === "gesperrt") { app.innerHTML = htmlSchloss(); $("#kennwort")?.focus({ preventScroll: true }); return; }
  const fehler = S.stand ? pruefe(S.stand) : null;
  const brauchbar = S.phase === "bereit" && S.stand && !fehler;
  if (S.tab === "einstellungen") {
    const mitForm = brauchbar && S.form;
    document.body.classList.toggle("mit-leiste", Boolean(brauchbar && !mitForm));
    document.body.classList.toggle("mit-unten", Boolean(mitForm));
    app.innerHTML = htmlKopf() + `<main class="seite seite-einstellungen">${htmlEinstellungen(mitForm ? S.stand : null, S.form, { ...geraetInfo(), hub: hubInfo() }, S.thema, S.offen, S.auf)}</main>`
      + (mitForm ? htmlUnten(S.thema, true) : brauchbar ? htmlLeiste() : "");
    aktualisiereAktion();
    zeigePruefung();
    beobachteUnten();
    return;
  }
  pruefung = null; // die gelesenen Umsätze nicht länger als nötig im Speicher halten
  if (!brauchbar) { app.innerHTML = htmlKopf() + (fehler ? `<p class="hinweis fehler">${esc(fehler)}</p>` : htmlLeer()); return; }
  const t = heute(), st = S.wirk;
  starteZufall();
  const inhalt = S.tab === "vermoegen" ? htmlVermoegen(st) : S.tab === "entnahmen" ? htmlEntnahmen(st, t) : S.tab === "plan" ? htmlPlan(st, S.alleJahre, S.kaufkraft, zufall(), S.planSicht, S.planZeile) : htmlUeberblick(st, t, zufall());
  document.body.classList.add("mit-leiste");
  app.innerHTML = htmlKopf() + `<main class="seite seite-${S.tab}">${inhalt}
    <p class="fuss">Rechnung mit den Annahmen aus den Einstellungen, keine Prognose und keine Anlageberatung.</p></main>` + htmlLeiste();
  zeichne();
  zeigeJahrBuchungen();
}
/**
 * Einzelne Buchungen hinter der Gesamtrendite eines Jahres zeigen (Vermögen, Wertentwicklung). Sie werden aus den geladenen
 * Buchungen des Bank-Hubs gerechnet und stehen nur auf dem Bildschirm; abgelegt wird davon nichts.
 */
let jahrBuchungen = null; // das Jahr, dessen Buchungen gerade aufgeklappt sind
function zeigeJahrBuchungen() {
  if (S.tab !== "vermoegen") { jahrBuchungen = null; return; }
  const ziel = jahrBuchungen === null ? null : $(`[data-jahr-buchungen="${jahrBuchungen}"]`), knopf = $('[data-akt="jahr-buchungen"]');
  if (!ziel) { jahrBuchungen = null; return; }
  const s = S.messung?.start?.[jahrBuchungen], j = S.messung?.jahre?.[jahrBuchungen];
  const u = hubDaten && S.wirk ? imUmfang(S.wirk, hubDaten, { auswahl: hubAuswahl(basisPlan()), surfaceNr: surfaceNr(), ohne: S.messung?.umfang?.ohne ?? [], heute: heute() }) : null;
  const x = u && s && j && s.d >= hubGeladenSeit
    ? jahresrendite(hubDaten, { start: s, ende: { d: j.bis, wert: j.ende }, auswahl: u.auswahl, surfaceNr: u.surfaceNr, einzeln: true, uebertraege: S.messung?.uebertraege ?? [], ...regelwerk() }) : null;
  ziel.innerHTML = htmlJahrBuchungen(x);
  if (knopf) knopf.textContent = "Buchungen ausblenden";
}
/** Ändert der untere Teil seine Höhe (etwa durch eine längere Meldung), zieht der freie Platz der Seite mit. */
const untenBeobachter = typeof ResizeObserver === "function" ? new ResizeObserver(passeUntenAn) : null;
function beobachteUnten() {
  untenBeobachter?.disconnect();
  const unten = $("[data-unten]");
  if (unten) untenBeobachter?.observe(unten);
}
function zeichne() {
  if (S.phase !== "bereit" || !S.wirk || pruefe(S.stand) || S.tab === "einstellungen") return;
  zeichneAnsicht($("#app"), S.wirk, heute(), S.kaufkraft, zufall(), S.planZeile);
}
function htmlLeiste() {
  return `<nav class="leiste" aria-label="Abteilungen">${ABTEILUNGEN.map((a) =>
    `<button type="button" data-akt="tab" data-tab="${a.id}" ${a.id === S.tab ? 'aria-current="page"' : ""}>${icon(a.icon)}<span>${a.name}</span></button>`).join("")}</nav>`;
}
function geraetInfo() {
  const st = S.stand, plan = basisPlan(), staende = plan?.staende ?? [];
  return { zeilen: [
    ["Depotbestand vom", st ? zeitpunkt(st.bankdaten ?? st.erstellt) : "–"],
    ["Hochgeladen", S.updatedAt ? ortszeit(S.updatedAt) : "–"],
    ["Surface-Programm", st?.programm ? `Version ${String(st.programm).split(" ")[0]}` : "–"],
    ["App", `Version ${VERSION}`],
  ], umgestellt: S.planAlt || null, startplan: staende.length > 0,
  projekt: [["Beginn", plan?.beginn ? monatText(plan.beginn) : "–"], ["Startplan", staende.length ? `vom ${datum(staende[0].d)}` : "entsteht beim Speichern"], ["Planstände", String(staende.length)]] };
}

const istIos = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const istInstalliert = window.navigator.standalone === true || window.matchMedia?.("(display-mode: standalone)").matches;

function htmlSchloss() {
  const tipp = istIos && !istInstalliert
    ? `<p class="tipp">${icon("i-info")}<span>Am iPhone zuerst über „Teilen“ zum Home-Bildschirm hinzufügen und das Kennwort dann in der App vom Home-Bildschirm eingeben. Safari und die App merken es sich getrennt.</span></p>`
    : "";
  return `<main class="schloss">
    <div class="siegel">${icon("i-lock")}</div>
    <h1>Tragweite entsperren</h1>
    <p>${esc(S.sperrText ?? "Das Kennwort steht im Programm auf dem Surface: Einstellungen, ganz unten. Es wird auf diesem Gerät nur einmal gebraucht.")}</p>
    <form data-form="entsperren" novalidate>
      <label for="kennwort">Kennwort</label>
      <input class="eingabe" id="kennwort" name="code" type="text" inputmode="text" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false"
             placeholder="XXXX-XXXX-XXXX-XXXX-XXXX" aria-describedby="kennwort-zaehler kennwort-meldung">
      <p class="zaehler" id="kennwort-zaehler" data-zaehler>0 von ${KENNWORT_LEN} Zeichen</p>
      <button class="knopf" type="submit">Entsperren</button>
      <p class="meldung" id="kennwort-meldung" data-meldung role="alert"></p>
    </form>
    ${tipp}
    <p class="version">App-Version ${VERSION}</p>
  </main>`;
}

function htmlKopf() {
  const st = S.stand;
  let zeile = "Noch kein Datenstand", hinweise = "";
  if (st) {
    const ok = !pruefe(st);
    const kursTag = ok ? S.wirk?.kursTag : null;
    // Zwei Zeilen: Kontostände (Bank-Hub, sonst Surface) und wie die Depots bewertet sind (eigene Kurse, sonst der Abgleich vom Surface)
    const surface = String(st.bankdaten ?? st.erstellt ?? ""), bank = ok ? bankdatenVon(S.wirk) : surface;
    zeile = `<span data-bankdaten>Bankdaten vom <b>${esc(zeitpunkt(bank || surface))}</b></span>`;
    if (kursTag) zeile += `<span data-kurstag>Kurse vom <b>${esc(datum(kursTag))}</b></span>`;
    else if (ok && st.depots?.length && bank.slice(0, 10) !== surface.slice(0, 10)) zeile += `<span data-depottag>Depots vom <b>${esc(datum(surface))}</b></span>`;
    const alt = ok ? depotAlter() : 0; // mit aktuellen eigenen Kursen kein Hinweis (wie die Kachel „Banken“)
    if (alt >= VERALTET_AB_TAGEN) hinweise += `<p class="hinweis">Der Depotbestand ist ${alt} Tage alt. Einen neuen gibt es, wenn das Programm auf dem Surface läuft.</p>`;
  }
  if (!S.online) hinweise += `<p class="hinweis">Keine Verbindung. Zu sehen ist der zuletzt geladene Stand.</p>`;
  if (S.meldung) hinweise += `<p class="hinweis fehler">${esc(S.meldung)}</p>`;
  if (st && !pruefe(st) && S.tab !== "einstellungen") {
    // Im Plan steht etwas, dessen Monat vorbei ist: Der Wert zählt nicht mehr mit. Das soll niemand übersehen.
    const r = ergebnis(S.wirk), vorbei = r.erledigt.filter((x) => x.art === "verkauf" || x.art === "auszahlung");
    if (vorbei.length) hinweise += `<p class="hinweis">Im Plan vorbei: ${vorbei.map((x) => `${x.art === "auszahlung" ? "Auszahlung" : "Verkauf"} ${esc(x.name)} (${monatText(x.monat)})`).join(", ")}. ${vorbei.length === 1 ? "Der Wert zählt" : "Die Werte zählen"} nicht mehr mit. In den Einstellungen entfernen, samt Krediten und Mieten, oder den Monat ändern.</p>`;
    if (r.hinweise.length) hinweise += `<p class="hinweis">Vertragsende vorbei: ${r.hinweise.map((x) => `${esc(x.name)} (${monatText(x.monat)})`).join(", ")}. Die Restschuld gilt als im nächsten Monat fällig. In den Einstellungen entfernen oder das Vertragsende ändern.</p>`;
  }
  if (S.planAlt && st && S.tab !== "einstellungen") hinweise += S.planAlt === "bedarf"
    ? `<p class="hinweis">Neue Fassung der App: Die festen Ausgaben kommen jetzt zum Betrag zum Leben dazu; euer Betrag ist entsprechend gekürzt. Bitte in den Einstellungen unter „Ziele“ prüfen und speichern.</p>`
    : `<p class="hinweis">Neue Fassung der App: Der Plan ist umgerechnet. Bitte in den Einstellungen prüfen und speichern.</p>`;
  if (!S.gemerkt) hinweise += `<p class="hinweis">Dieses Gerät kann das Kennwort nicht speichern (privater Modus?). Es wird beim nächsten Öffnen wieder gebraucht.</p>`;
  const offen = S.tab === "einstellungen";
  return `<header class="kopf"><p class="stand">${zeile}</p><div class="kopf-knoepfe">
    ${st && !offen ? `<button class="rund" type="button" data-akt="aktualisieren" aria-label="Bankdaten neu laden">${icon("i-refresh")}</button>` : ""}
    <button class="rund" type="button" data-akt="einstellungen" aria-label="${offen ? "Einstellungen schließen" : "Einstellungen"}" aria-pressed="${offen}">${icon(offen ? "i-close" : "i-gear")}</button></div></header>${hinweise}`;
}

function htmlLeer() {
  return `<section class="leer-zustand"><h2>Noch kein Datenstand</h2>
    <p>Starte das Programm auf dem Surface. Es liest die Bankdaten aus Hibiscus, verschlüsselt sie und lädt sie hoch. Danach hier aktualisieren.</p>
    <div class="reihe"><button class="knopf" type="button" data-akt="aktualisieren">Jetzt aktualisieren</button></div></section>`;
}

// ---------- Rückfrage (Abmelden) ----------
function frageAbmelden() {
  const b = $("#blatt");
  b.innerHTML = `<div class="blatt-innen"><div class="blatt-kopf"><h2 id="blatt-titel">Dieses Gerät abmelden?</h2>
    <button class="rund" type="button" data-akt="blatt-zu" aria-label="Schließen">${icon("i-close")}</button></div>
    <p class="satz">Danach braucht dieses Gerät das Kennwort erneut. Die Daten in der Datenbank bleiben erhalten.</p>
    <div class="reihe"><button class="knopf gefahr" type="button" data-akt="abmelden-ja">Abmelden</button><button class="knopf zweit" type="button" data-akt="blatt-zu">Abbrechen</button></div></div>`;
  if (!b.open) b.showModal();
}
function schliesseBlatt() { const b = $("#blatt"); if (b?.open) b.close(); }

let toastTimer = null;
function toast(text) {
  const t = $("#toast");
  t.textContent = text; t.classList.add("sichtbar");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("sichtbar"), 3200);
}

// ---------- Ereignisse ----------
document.addEventListener("submit", (e) => {
  const form = e.target.closest("[data-form]");
  if (!form) return;
  e.preventDefault();
  if (form.dataset.form === "entsperren") entsperren(form);
  else if (form.dataset.form === "einstellungen") speichern();
  else if (form.dataset.form === "startwert") setzeStartwert(form);
  else if (form.dataset.form === "umfang") setzeUmfang(form);
  else if (form.dataset.form === "uebertrag") setzeUebertrag(form);
});
function beiEingabe(e) {
  if (e.target.matches?.("[data-alter-regler]")) { S.planZeile = Number(e.target.value) || 0; zeigeAblesung($("#app"), S.wirk, S.planZeile, S.kaufkraft); return; }
  if (e.target.id === "kennwort") {
    // Das Feld selbst bleibt beim Tippen unangetastet (iOS verträgt Eingriffe während der Eingabe schlecht).
    const z = $("[data-zaehler]");
    if (z) z.textContent = `${normalizeKennwort(e.target.value).length} von ${KENNWORT_LEN} Zeichen`;
  } else if (e.target.closest?.('[data-form="einstellungen"]')) {
    if (e.type === "change") zeigeAbhaengiges($("#app"), e.target); // Auswahl gewechselt: abhängige Felder ein- oder ausblenden
    if (e.target.matches?.('[data-f^="bankhub|konten|"]')) { const eigen = $('[data-f="bankhub|eigen"]'); if (eigen) eigen.value = "ja"; } // eigene Wahl statt Vorbelegung
    S.form = leseForm($("#app"));
    aktualisiereAktion();
    if (e.target.matches?.('[data-f^="bankhub|"]')) zeigePruefung();
  }
}
document.addEventListener("input", beiEingabe);
document.addEventListener("change", beiEingabe);
document.addEventListener("click", async (e) => {
  if (e.target.id === "blatt") { schliesseBlatt(); return; } // Tipp neben das Blatt
  const el = e.target.closest("[data-akt]");
  if (!el || beschaeftigt) return;
  const akt = el.dataset.akt;
  if (akt === "tab") {
    if (S.tab === "einstellungen" && ungespeichert()) { toast("Erst speichern oder verwerfen."); return; }
    if (el.dataset.tab !== S.tab) { S.tab = el.dataset.tab; S.form = null; LS.set("tab", S.tab); render(); window.scrollTo(0, 0); }
    // aus dem Überblick direkt zu einer Karte (etwa „Lücke schließen“)
    const ziel = el.dataset.ziel ? document.getElementById(el.dataset.ziel) : null;
    if (ziel) ziel.scrollIntoView({ block: "start" });
  } else if (akt === "thema") {
    // Wechsel des Themas; ein Tipp auf das Thema selbst führt aus der Detaileingabe zurück zur Übersicht
    if (THEMEN.some((t) => t.id === el.dataset.thema) && (el.dataset.thema !== S.thema || S.offen !== null)) {
      const neuZeichnen = S.offen !== null;
      S.thema = el.dataset.thema; S.offen = null;
      if (neuZeichnen) { S.form = leseForm($("#app")); render(); } else zeigeThema($("#app"), S.thema);
      window.scrollTo(0, 0);
    }
  } else if (akt === "karte-auf" || akt === "zur-uebersicht") {
    // zurück aus der Eingabe: die Gruppe des Eintrags ist aufgeklappt (auch wenn er eben neu zugeordnet wurde)
    const zurueckVon = akt === "zur-uebersicht" ? S.offen : null;
    S.form = leseForm($("#app")); S.offen = akt === "karte-auf" ? el.dataset.karte : null;
    // die Karte kann in einem anderen Thema stehen (Rente aus einer Versicherung): dann dorthin wechseln
    const themaKarte = S.offen ? themaDerKarte(S.form, S.offen) : null; if (themaKarte) S.thema = themaKarte;
    const gruppe = zurueckVon ? gruppeDerKarte(S.form, zurueckVon) : null; if (gruppe) S.auf.add(gruppe);
    render(); window.scrollTo(0, 0);
  } else if (akt === "einfuegen-auf" || akt === "einfuegen-zu") {
    // Feld für den Textblock mit Verträgen zeigen oder schließen
    const feld = $("#app").querySelector("[data-einfuegen]"); if (!feld) return;
    feld.hidden = akt === "einfuegen-zu";
    if (!feld.hidden) { const t = feld.querySelector("textarea"); t.scrollIntoView({ block: "center" }); t.focus({ preventScroll: true }); } else feld.querySelector("textarea").value = "";
  } else if (akt === "einfuegen") {
    // Verträge aus dem Textblock ins Formular übernehmen (gültig erst mit „Speichern“)
    const e = fuegeVersicherungenEin(leseForm($("#app")), $("#app").querySelector("[data-einfuegen] textarea")?.value ?? "");
    if (e.fehler) { toast(e.fehler); return; }
    S.form = e.form; S.offen = null;
    S.auf.add("versicherungen|"); Object.values(S.form.personen ?? {}).forEach((_, i) => S.auf.add(`versicherungen|${i}`)); // alle Gruppen offen: das Eingefügte ist zu sehen
    render(); window.scrollTo(0, 0);
    toast([e.neu.length ? `${e.neu.length} neu` : "", e.geaendert.length ? `${e.geaendert.length} geändert` : ""].filter(Boolean).join(", ") + ". Gültig mit „Speichern“.");
  } else if (akt === "gruppe") {
    // Gruppe der Übersicht auf- oder zuklappen (ohne neu zu zeichnen)
    const auf = !S.auf.has(el.dataset.gruppe);
    if (auf) S.auf.add(el.dataset.gruppe); else S.auf.delete(el.dataset.gruppe);
    el.setAttribute("aria-expanded", String(auf)); if (el.nextElementSibling) el.nextElementSibling.hidden = !auf;
  } else if (akt === "empfehlungen") {
    const y = window.scrollY;
    S.form = leseForm($("#app"));
    S.form.renditeAllgemein = zeigeProzent(EMPFEHLUNG.renditeAllgemein);
    for (const [k, v] of Object.entries(EMPFEHLUNG.renditen)) S.form.renditen[k] = zeigeProzent(v);
    render(); window.scrollTo(0, y); toast("Empfehlungen eingetragen. Gültig mit „Speichern“.");
  }
  else if (akt === "start-neu") { const y = window.scrollY; S.form = leseForm($("#app")); S.form.startNeu = "ja"; render(); window.scrollTo(0, y); }
  else if (akt === "jahre") { const y = window.scrollY; S.alleJahre = !S.alleJahre; render(); window.scrollTo(0, y); }
  else if (akt === "plan-sicht") { const y = window.scrollY; S.planSicht = S.planSicht === "band" ? "klassen" : "band"; render(); window.scrollTo(0, y); }
  else if (akt === "objekt-aendern") {
    // vom Plan direkt zur Karte dieses Objekts in den Einstellungen
    if (S.tab !== "einstellungen") oeffneEinstellungen();
    zeigeObjekt(el.dataset.id);
  }
  else if (akt === "weg") {
    // ein Weg, die Lücke zu schließen: mit dem geänderten Plan in die Einstellungen
    const w = S.wirk ? wegeZurLuecke(S.wirk)[Number(el.dataset.weg)] : null;
    if (w) uebernimmVariante(w.plan, w.art === "senken" ? "ziele" : "immobilien", w.titel, w.id ?? null);
  }
  else if (akt === "vorschlag") {
    const v = zufall()?.vorschlaege?.liste[Number(el.dataset.nr)];
    if (v) uebernimmVariante(v.plan, v.art === "verkauf" ? "immobilien" : "ziele", `${v.schritte.length} ${v.schritte.length === 1 ? "Änderung" : "Änderungen"}`, v.art === "verkauf" ? geaendertesObjekt(v.plan) : null);
  }
  else if (akt === "kaufkraft") { const y = window.scrollY; S.kaufkraft = !S.kaufkraft; render(); window.scrollTo(0, y); }
  else if (akt === "einstellungen") oeffneEinstellungen();
  else if (akt === "weg-fragen" || akt === "weg-nein") {
    // Nachfrage vor dem Entfernen ein- oder ausblenden (das Kreuz allein löscht nichts)
    const kopf = akt === "weg-fragen" ? el.closest(".k-kopf") : el.closest("[data-frage]").previousElementSibling, frage = kopf.nextElementSibling, fragen = akt === "weg-fragen";
    if (fragen) {
      const name = kopf.parentElement.querySelector('[data-f$="|name"]')?.value?.trim();
      if (name) frage.querySelector("[data-frage-text]").textContent = `„${name}“ entfernen?`;
    }
    frage.hidden = !fragen; kopf.querySelector(".x").hidden = fragen;
    (fragen ? frage.querySelector('[data-akt="weg-nein"]') : kopf.querySelector(".x")).focus({ preventScroll: true });
    if (fragen) frage.scrollIntoView({ block: "nearest" });
  } else if (akt === "zeile-dazu" || akt === "zeile-weg") {
    const y = window.scrollY;
    S.form = leseForm($("#app"));
    const zeilen = listeImForm(S.form, el.dataset.pfad);
    if (akt === "zeile-dazu") { if (el.dataset.art === "ziel" && zeilen.length >= MAX_ZIELE) return; zeilen.push(LEERE_ZEILE[el.dataset.art]()); }
    else zeilen.splice(Number(el.dataset.i), 1);
    // Themen mit Übersicht: Ein neuer Eintrag öffnet seine Detaileingabe, nach dem Entfernen geht es zurück zur Übersicht
    const karte = `${el.dataset.pfad}|${akt === "zeile-dazu" ? zeilen.length - 1 : el.dataset.i}`, oben = !el.dataset.pfad.includes("|") && (akt === "zeile-weg" ? S.offen === karte : themaDerKarte(S.form, karte) !== null);
    if (oben) S.offen = akt === "zeile-dazu" ? karte : null;
    render(); window.scrollTo(0, oben ? 0 : y);
    if (akt === "zeile-dazu" && el.dataset.art !== "ziel") { const neu = $(`input[type="text"][data-f^="${CSS.escape(`${el.dataset.pfad}|${zeilen.length - 1}|`)}"]`); neu?.scrollIntoView({ block: "center" }); neu?.focus({ preventScroll: true }); }
    if (akt === "zeile-weg") toast("Entfernt. „Verwerfen“ holt den Eintrag zurück, solange nicht gespeichert ist.");
  } else if (akt === "speichern") speichern();
  else if (akt === "verwerfen") { S.form = basisPlan() ? formAusPlan(basisPlan()) : null; S.offen = null; render(); toast("Änderungen verworfen."); }
  else if (akt === "blatt-zu") schliesseBlatt();
  else if (akt === "abmelden") frageAbmelden();
  else if (akt === "abmelden-ja") abmelden();
  else if (akt === "keine-entnahme" || akt === "doch-entnahme") {
    // Buchung als „keine Entnahme“ markieren oder zurücknehmen: verdecktes Feld im Formular, gespeichert wird wie sonst
    const ablage = $("[data-ausnahmen]"), pfad = `bankhub|aus|${el.dataset.id}`;
    if (!ablage) return;
    const da = [...ablage.querySelectorAll("input")].find((x) => x.dataset.f === pfad);
    if (akt === "keine-entnahme" && !da) { const x = document.createElement("input"); x.type = "hidden"; x.dataset.f = pfad; x.value = "ja"; ablage.append(x); }
    if (akt === "doch-entnahme") da?.remove();
    S.form = leseForm($("#app"));
    aktualisiereAktion();
    zeigePruefung();
    toast(akt === "keine-entnahme" ? "Als keine Entnahme markiert. Zum Übernehmen speichern." : "Zählt wieder als Entnahme. Zum Übernehmen speichern.");
  }
  else if (akt === "buchung-art") setzeZuordnung(el);
  else if (akt === "quelle-ertrag") setzeQuelle(el);
  else if (akt === "uebertrag-weg") entferneUebertrag(el);
  else if (akt === "jahr-buchungen") {
    const jahr = Number(el.dataset.jahr);
    if (jahrBuchungen === jahr) { jahrBuchungen = null; render(); } else { jahrBuchungen = jahr; zeigeJahrBuchungen(); }
  }
  else if (akt === "entnahmen-pruefen") {
    setBeschaeftigt(true);
    try { await pruefeEntnahmen(); } finally { setBeschaeftigt(false); }
  }
  else if (akt === "aktualisieren") {
    setBeschaeftigt(true);
    try { await aktualisiere(true); } finally { setBeschaeftigt(false); }
  }
});

// Zeichnung im Plan: Tippen oder Ziehen wählt den Zeitpunkt (senkrechtes Wischen rollt weiter die Seite)
function beiZeiger(e) {
  const svg = e.target.closest?.('[data-zeichnung="verlauf"][data-sicht="klassen"]');
  if (!svg || !S.wirk || (e.type === "pointermove" && e.pointerType === "mouse" && e.buttons === 0)) return;
  const zeile = zeileBeiPunkt(svg, e.clientX, S.wirk);
  if (zeile !== S.planZeile) { S.planZeile = zeile; zeigeAblesung($("#app"), S.wirk, zeile, S.kaufkraft); }
}
document.addEventListener("pointerdown", beiZeiger);
document.addEventListener("pointermove", beiZeiger);

let letztePruefung = 0;
function leise() {
  if (!S.keys || document.visibilityState !== "visible" || Date.now() - letztePruefung < 60000) return;
  letztePruefung = Date.now();
  aktualisiere(false);
}
document.addEventListener("visibilitychange", leise);
window.addEventListener("online", () => { S.online = true; letztePruefung = 0; leise(); });
window.addEventListener("offline", () => { S.online = false; if (S.phase !== "gesperrt" && !(S.tab === "einstellungen" && ungespeichert())) render(); });
window.addEventListener("beforeunload", (e) => { if (S.tab === "einstellungen" && ungespeichert()) e.preventDefault(); });
let resizeTimer = null;
window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(zeichne, 120); });

// ---------- Start ----------
async function start() {
  const key = LS.get("key");
  if (key) {
    try {
      S.keys = await keysFromMaster(fromB64(key));
      const cache = LS.get("stand");
      if (cache?.data) await uebernimmStand(cache, false); else S.phase = "leer";
      const planCache = LS.get("plan");
      if (planCache?.data) { try { await uebernimmPlan(planCache, false); } catch { LS.del("plan"); S.plan = null; S.planRev = 0; setzeWirk(); } }
      const messCache = LS.get("messung"); // Messpunkte vom letzten Mal
      if (messCache?.data) { try { await uebernimmMessung(messCache, false); } catch { LS.del("messung"); S.messung = null; S.messRev = 0; } }
      const kursCache = LS.get("kurse"); // Kurse vom letzten Mal
      if (kursCache?.data) { try { await uebernimmKurse(kursCache, false); } catch { LS.del("kurse"); S.kurse = null; S.kurseRev = 0; } }
      const hubCache = LS.get("hubtage"); // Entnahmen aus dem Bank-Hub vom letzten Mal, bis neue geladen sind
      if (hubCache) { try { S.hubTage = JSON.parse(await decrypt(S.keys.aes, "hubtage", hubCache)); setzeWirk(); } catch { LS.del("hubtage"); } }
    } catch {
      // gespeicherter Stand passt nicht zum Schlüssel: Stand verwerfen, Schlüssel behalten und neu laden
      LS.del("stand"); LS.del("plan");
      if (S.keys) Object.assign(S, { stand: null, rev: 0, updatedAt: null, plan: null, planRev: 0, wirk: null, phase: "leer" }); else { LS.del("key"); S.phase = "gesperrt"; }
    }
  } else S.phase = "gesperrt";
  render();
  if (S.keys) { letztePruefung = Date.now(); aktualisiere(false); }
}
start();

if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
  navigator.serviceWorker.register("./sw.js").catch(() => { /* ohne Offline-Kopie geht es auch */ });
}
