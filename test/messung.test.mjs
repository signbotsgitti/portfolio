// Messung: Messpunkte bilden (aus Datenstand und Buchungen des Bank-Hubs), aufbewahren und auswerten. Alle Daten erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { auswertung, fuegeEin, duenne, vorgaenger, tageZwischen, VOLL_TAGE, JAHRESWERT_AB, kontoKennung, depotKennung, uebertragNetto } from "../public/lib/messung.js";
import { messpunkt, mitBankhub, hubKonten, regeln, jahresrendite, jahreMitStart, kontenAm, quelleVon, hubTage, entnahmeWege, imUmfang, jahrZuTag } from "../public/lib/bankhub.js";
import { wirksam, mitStand, vorhersage, vorhersageFluessig } from "../public/lib/plan.js";
import { rechne } from "../public/lib/rechnung.js";
import { erreichteRenditen, faelle, sichereEntnahme, verlaeufe } from "../public/lib/zufall.js";
import { muster, AKTIEN, ANLEIHEN } from "./_muster.mjs";
import { hubDaten, ID, IBAN } from "./_bankhub-muster.mjs";

const nahe = (a, b, was, tol = 1e-9) => assert.ok(Math.abs(a - b) < tol, `${was}: ${a} statt ${b}`);
const A = "XX0000000001", B = "XX0000000002", C = "XX0000000003";
/** Messpunkt von Hand: Depots aus den Positionen, dazu Konten und Flüsse. */
const punkt = (d, pos, kon, mehr = {}) => ({ d, dep: Object.values(pos).reduce((s, x) => s + x[1], 0), kon, s: "x", pos, nf: 0, ...mehr });

test("Auswertung: zeitgewichtet zusammen, je Klasse am Wert je Stück; Käufe und Abflüsse sind keine Rendite", () => {
  assert.deepEqual(auswertung([]).twr, null); assert.equal(auswertung([punkt("2026-01-01", {}, 100, { neu: 1 })]).tage, 0);
  // 100 Tage: Aktie A +10 %, Anleihe C −2 %; dazwischen 50 Stück A zugekauft (5.500 € vom Konto) und 1.000 € entnommen
  const p0 = punkt("2026-01-01", { [A]: [100, 10000, "aktien"], [C]: [10, 5000, "anleihen"] }, 20000, { neu: 1 });
  const p1 = punkt("2026-04-11", { [A]: [150, 16500, "aktien"], [C]: [10, 4900, "anleihen"] }, 13500, { nf: 1000 });
  let m = auswertung([p0, p1]);
  assert.deepEqual([m.punkte, m.erster, m.seit, m.bis, m.tage, m.uebersprungen], [2, "2026-01-01", "2026-01-01", "2026-04-11", 100, 0]);
  nahe(m.klassen.aktien.kurs, 0.10, "Aktien: Wert je Stück 100 -> 110, der Zukauf zählt nicht"); nahe(m.klassen.anleihen.kurs, -0.02, "Anleihen");
  nahe(m.ertrag, 34900 - 35000 + 1000, "Ertrag in €: Endwert − Anfangswert + Abfluss", 0.005); nahe(m.twr, 35900 / 35000 - 1, "zusammen"); assert.equal(m.fluss, 1000);
  assert.deepEqual([m.twrProJahr, m.klassen.aktien.proJahr], [null, null], "unter 180 Tagen kein Jahreswert");
  nahe(m.klassen.konten.gesamt, 0, "Konten ohne Zinsen: 0 %"); assert.equal(m.klassen.konten.kurs, null);
  // Ausschüttung und Zinsen: zählen zur Klasse, nicht zum Kurs
  m = auswertung([p0, { ...p1, aus: { [C]: 75 }, zins: 100, ausOhne: 40 }]);
  nahe(m.klassen.anleihen.kurs, -0.02, "Kurs unverändert"); nahe(m.klassen.anleihen.gesamt, (-100 + 75) / 5000, "mit Ausschüttung"); assert.equal(m.klassen.anleihen.ausschuettung, 75);
  nahe(m.klassen.konten.gesamt, 100 / 20000, "Zinsen auf den Anfangsstand der Konten"); assert.equal(m.ausOhne, 40);
  // verkettet über drei Punkte, ab 180 Tagen mit Jahreswert
  const p2 = punkt("2026-08-09", { [A]: [150, 15000, "aktien"], [C]: [10, 5000, "anleihen"] }, 13500);
  m = auswertung([p0, p1, p2]);
  nahe(m.klassen.aktien.kurs, 1.10 * (100 / 110) - 1, "erst +10 %, dann zurück auf 100 je Stück"); assert.equal(m.tage, 220);
  nahe(m.twr, (35900 / 35000) * (33500 / 34900) - 1, "zusammen verkettet"); nahe(m.twrProJahr, Math.pow(1 + m.twr, 365.25 / 220) - 1, "pro Jahr");
  nahe(m.klassen.anleihen.proJahr, Math.pow(1.0, 365.25 / 220) - 1, "Anleihen wieder beim Ausgangswert"); assert.ok(JAHRESWERT_AB === 180);
  // die Klasse eines Papiers gilt wie heute zugeordnet (klasseVon), für die ganze Messung
  m = auswertung([p0, p1], (isin, kurz) => (isin === C ? "aktien" : kurz));
  nahe(m.klassen.aktien.kurs, (10000 * 0.10 + 5000 * -0.02) / 15000, "beide als Aktien, gewichtet mit dem Wert am Anfang"); assert.equal(m.klassen.anleihen, undefined);
});

test("Auswertung: neues Papier, verkauftes Papier, Split, Lücke in der Messung", () => {
  const p0 = punkt("2026-01-01", { [A]: [100, 10000, "aktien"], [B]: [10, 2000, "aktien"] }, 1000, { neu: 1 });
  // B ganz verkauft, C neu gekauft: Beide zählen in diesem Zeitraum nicht (kein Wert an beiden Enden)
  const p1 = punkt("2026-02-01", { [A]: [100, 10500, "aktien"], [C]: [20, 3000, "aktien"] }, 0);
  let m = auswertung([p0, p1]);
  nahe(m.klassen.aktien.kurs, 0.05, "nur A");
  // Split 1:4 bei A (400 Stück, Wert bleibt), C +10 %
  const p2 = punkt("2026-03-01", { [A]: [400, 10500, "aktien"], [C]: [20, 3300, "aktien"] }, 0);
  m = auswertung([p0, p1, p2]);
  nahe(m.klassen.aktien.kurs, 1.05 * (1 + 300 / 13500) - 1, "der Split ist kein Kurssturz");
  // Zusammenlegung 10:1 mit etwas Kursbewegung
  nahe(auswertung([punkt("2026-01-01", { [A]: [1000, 1000, "aktien"] }, 0, { neu: 1 }), punkt("2026-01-08", { [A]: [100, 1030, "aktien"] }, 0)]).klassen.aktien.kurs, 0.03, "Zusammenlegung");
  // Kontenauswahl geändert (neu: 1): der Zeitraum davor zählt nicht, danach geht es weiter
  const p3 = punkt("2026-04-01", { [A]: [400, 10500, "aktien"], [C]: [20, 3300, "aktien"] }, 50000, { neu: 1 });
  const p4 = punkt("2026-05-01", { [A]: [400, 11550, "aktien"], [C]: [20, 3300, "aktien"] }, 50000);
  m = auswertung([p0, p1, p2, p3, p4]);
  assert.deepEqual([m.tage, m.uebersprungen], [31 + 28 + 30, 31]);
  nahe(m.klassen.aktien.kurs, 1.05 * (1 + 300 / 13500) * (1 + 1050 / 13800) - 1, "über die Lücke hinweg verkettet");
  // Depots und Konten leer am Anfang: nicht messbar, kein Fehler
  m = auswertung([punkt("2026-01-01", {}, 0, { neu: 1 }), punkt("2026-02-01", { [A]: [1, 100, "aktien"] }, 0, { nf: -100 })]);
  assert.deepEqual([m.tage, m.twr, m.uebersprungen], [0, null, 31]);
});

test("Messpunkte aufbewahren: gleicher Tag ersetzt, älterer Tag ändert nichts, Ausdünnen behält die Flüsse", () => {
  const p = (d, mehr = {}) => punkt(d, { [A]: [1, 100, "aktien"] }, 0, mehr);
  let f = fuegeEin([], p("2026-01-01", { neu: 1 }));
  f = fuegeEin(f, p("2026-01-02", { nf: 10 })); f = fuegeEin(f, p("2026-01-02", { nf: 12 }));
  assert.deepEqual(f.map((x) => [x.d, x.nf]), [["2026-01-01", 0], ["2026-01-02", 12]], "derselbe Tag ersetzt den letzten Punkt");
  assert.equal(fuegeEin(f, p("2026-01-01")), f, "ein älterer Datenstand ändert nichts");
  assert.equal(vorgaenger(f, "2026-01-02").d, "2026-01-01"); assert.equal(vorgaenger(f, "2026-01-01"), null); assert.equal(vorgaenger(null, "2026-01-01"), null);
  // tägliche Punkte über 100 Tage: die letzten 45 Tage bleiben alle, davor der erste und der letzte je Monat
  let alle = [];
  for (let i = 0; i < 100; i++) { const d = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10); alle = fuegeEin(alle, p(d, i === 0 ? { neu: 1 } : { nf: 1, aus: { [A]: 2 }, zins: 0.5 })); }
  const letzte = alle[alle.length - 1].d; assert.equal(letzte, "2026-04-10");
  const alt = alle.filter((x) => tageZwischen(x.d, letzte) > VOLL_TAGE).map((x) => x.d);
  assert.deepEqual(alt, ["2026-01-01", "2026-01-31"], "vor dem 24.02.: der erste Punkt und der letzte im Januar");
  assert.equal(alle.filter((x) => tageZwischen(x.d, letzte) <= VOLL_TAGE).length, 46);
  nahe(alle.reduce((s, x) => s + x.nf, 0), 99, "kein Fluss geht verloren"); nahe(alle.reduce((s, x) => s + (x.aus?.[A] ?? 0), 0), 198, "keine Ausschüttung"); nahe(alle.reduce((s, x) => s + (x.zins ?? 0), 0), 49.5, "kein Zins");
  assert.deepEqual(duenne(alle), alle, "noch einmal ausdünnen ändert nichts");
  // ein ausgelassener Punkt mit Neubeginn: der nächste trägt ihn weiter
  const mitBruch = duenne([p("2026-01-01", { neu: 1 }), p("2026-01-05", { neu: 1 }), p("2026-01-20"), p("2026-06-01")]);
  assert.deepEqual(mitBruch.map((x) => [x.d, x.neu ?? 0]), [["2026-01-01", 1], ["2026-01-20", 1], ["2026-06-01", 0]]);
});

test("Messpunkt aus Datenstand und Bank-Hub: Bewertung zum Tag der Bankdaten, Flüsse, Erträge, keine IBAN", () => {
  const d = hubDaten(), plan = { ...muster().plan, bankhub: { konten: [ID.a, ID.b, ID.c], von: null, an: null } };
  const auswahl = [ID.a, ID.b, ID.c], st = wirksam(mitBankhub(muster(), hubKonten(d), auswahl), plan);
  // erster Punkt: Neubeginn, ohne Flüsse
  const p0 = messpunkt(st, d, { auswahl, surfaceNr: ["…0055"], heute: "2026-12-07" });
  assert.deepEqual([p0.d, p0.neu, p0.nf], ["2026-12-07", 1, 0]); nahe(p0.dep, rechne(st).depots, "Depots", 0.005);
  nahe(p0.kon, 25600.4 + 80100 + 6400.5, "Konten: zwei aus dem Hub, eines vom Surface", 0.005);
  const pos = st.depots.flatMap((x) => x.positionen); assert.equal(Object.keys(p0.pos).length, new Set(pos.map((x) => x.isin)).size);
  const eine = pos[0]; assert.deepEqual(p0.pos[eine.isin].slice(0, 2), [pos.filter((x) => x.isin === eine.isin).reduce((s, x) => s + x.anzahl, 0), pos.filter((x) => x.isin === eine.isin).reduce((s, x) => s + x.wert, 0)]);
  assert.ok(["aktien", "anleihen", "geldmarkt", "gold", "sonstiges"].includes(p0.pos[eine.isin][2]));
  assert.ok(!/DE00\d{6}|Muster|Haushalt|Rechnung/.test(JSON.stringify(p0)), "keine IBAN, keine Namen, keine Texte");
  // Kontostand aus dem Hub ist neuer als die Bankdaten: Buchungen danach werden zurückgerechnet (heute 21.12.: Haushalt −3.000 am 20.12.)
  const p0b = messpunkt(st, d, { auswahl, surfaceNr: ["…0055"], heute: "2026-12-21" });
  nahe(p0b.kon - p0.kon, 3000, "die Abbuchung nach dem Tag der Bankdaten ist im Hub-Stand schon enthalten", 0.005);
  // zweiter Punkt eine Woche später, mit einem Punkt vom 30.06. davor: Flüsse und Erträge seitdem
  const vorher = { ...p0, d: "2026-06-30", neu: undefined };
  const spaet = { ...st, heute: "2026-12-07T18:00:00" };
  let p1 = messpunkt(spaet, d, { auswahl, surfaceNr: ["…0055"], vorher, seit: "2025-12-01", heute: "2026-12-07" });
  // Juli bis 7. Dezember: sechsmal Haushalt 3.000, Autohaus 12.000, Karte 89,90; nicht: Orderabrechnung, Übertrag an …0055; die Dividende (200) ist Ertrag
  assert.equal(p1.neu, undefined); nahe(p1.nf, 6 * 3000 + 12000 + 89.9, "Abflüsse; die Dividende ist kein Fluss", 0.005);
  assert.equal(p1.ausOhne, 200, "ohne ISIN: Ertrag zusammen, aber keiner Klasse zugeordnet"); assert.equal(p1.aus, undefined);
  // dieselbe Dividende mit ISIN im Text: der Position zugeordnet, kein Fluss
  const mitIsin = hubDaten(); mitIsin.umsaetze.find((u) => u.verwendungszweck === "Dividende").verwendungszweck = `Dividende ${eine.isin} Muster`;
  p1 = messpunkt(spaet, mitIsin, { auswahl, surfaceNr: ["…0055"], vorher, seit: "2025-12-01", heute: "2026-12-07" });
  assert.deepEqual(p1.aus, { [eine.isin]: 200 }); nahe(p1.nf, 6 * 3000 + 12000 + 89.9, "ohne die Dividende", 0.005); assert.equal(p1.ausOhne, undefined);
  // über die WKN erkannt; ein Betrag über 15 % des Positionswerts gilt nicht als Ausschüttung
  const mitWkn = hubDaten(); mitWkn.umsaetze.find((u) => u.verwendungszweck === "Dividende").verwendungszweck = `Ausschuettung WKN ${eine.wkn}`;
  assert.deepEqual(messpunkt(spaet, mitWkn, { auswahl, vorher, heute: "2026-12-07" }).aus, { [eine.isin]: 200 });
  const zuGross = hubDaten(); Object.assign(zuGross.umsaetze.find((u) => u.verwendungszweck === "Dividende"), { verwendungszweck: `Ertrag ${eine.isin}`, betrag: String(Math.round(p0.pos[eine.isin][1] * 2)) });
  p1 = messpunkt(spaet, zuGross, { auswahl, surfaceNr: ["…0055"], vorher, heute: "2026-12-07" });
  const gross = Math.round(p0.pos[eine.isin][1] * 2);
  assert.equal(p1.aus, undefined); assert.ok(gross > 0.05 * (vorher.dep + vorher.kon), "über 5 % des ganzen Werts");
  assert.equal(p1.ausOhne, undefined); nahe(p1.nf, 6 * 3000 + 12000 + 89.9 - gross, "ein so großer „Ertrag“ gilt als Geld von außen", 0.005);
  // Zinsen auf dem Konto (ohne Papier): Zins der Konten
  const mitZins = hubDaten(); Object.assign(mitZins.umsaetze.find((u) => u.verwendungszweck === "Dividende"), { verwendungszweck: "Zinsen Tagesgeld", gegenpartei: { name: null, iban: null } });
  assert.equal(messpunkt(spaet, mitZins, { auswahl, vorher, heute: "2026-12-07" }).zins, 200);
  // andere Kontenauswahl oder Buchungen nicht so weit zurück geladen: Neubeginn
  assert.equal(messpunkt(spaet, d, { auswahl, vorher: { ...vorher, s: "anders" }, heute: "2026-12-07" }).neu, 1);
  assert.equal(messpunkt(spaet, d, { auswahl, vorher, seit: "2026-07-01", heute: "2026-12-07" }).neu, 1);
  // die Regeln: Ertrag nur bei Eingang und nicht bei Verkäufen
  const { art } = regeln(d, { auswahl });
  const u = (richtung, text) => ({ id: "x", konto_id: ID.a, betrag: "10.00", richtung, gegenpartei: { name: "Muster Bank AG", iban: null }, verwendungszweck: text });
  assert.deepEqual([art(u("eingang", "Zinsgutschrift")), art(u("ausgang", "Zinsen Darlehen")), art(u("eingang", "Wertpapierverkauf inkl. Stückzinsen")), art(u("eingang", "Wertpapierertrag")), art(u("eingang", "Erstattung"))],
    ["ertrag", "zaehlt", "wertpapier", "ertrag", "zaehlt"]);
  assert.ok(IBAN.a);
});

test("In der Rechnung: gemessene Rendite aus den Messpunkten statt aus dem Verlauf vom Surface; Ertrag getrennt nach flüssig und Objekten", () => {
  const st = muster(), ohne = rechne(st);
  assert.equal(ohne.messung, null); assert.equal(ohne.hatVerlauf, true, "ohne Bank-Hub wie bisher aus dem Verlauf vom Surface");
  // erwarteter Ertrag: flüssig (nach Steuern) und Wertzuwachs der Objekte getrennt, zusammen wie bisher
  const e = ohne.erste12;
  nahe(e.renditeFluessig + e.renditeObjekte, e.rendite, "Summe", 1e-6); assert.ok(e.renditeObjekte > 0 && e.renditeFluessig > 0);
  const immo = ohne.objekte.filter((o) => o.fest === null).reduce((s, o) => s + o.wert0 * (Math.pow(o.q, 12) - 1), 0);
  assert.ok(e.renditeObjekte >= immo - 1, "mindestens der Wertzuwachs der Objekte ohne feste Auszahlung");
  // je Klasse der flüssige Teil und der Einstand der Depotpositionen
  const aktien = ohne.klassen.find((k) => k.name === AKTIEN), pos = st.depots.flatMap((d) => d.positionen).filter((p) => (p.klasse || AKTIEN) === AKTIEN && p.einstand !== null && p.einstand !== undefined);
  nahe(aktien.einstand, pos.reduce((s, p) => s + p.einstand, 0), "Einstand Aktien", 0.005); assert.ok(aktien.fluessig > 0 && aktien.fluessig <= aktien.wert + 0.005);
  nahe(ohne.fluessig, ohne.klassen.reduce((s, k) => s + k.fluessig, 0), "flüssig zusammen", 0.005);
  assert.equal(ohne.klassen.find((k) => k.name === "Immobilien").fluessig, 0, "Immobilien sind nicht flüssig");
  // Jahreszeilen: Spalte 11 ist das flüssige Vermögen; heute = Summe der Töpfe
  nahe(ohne.jahre[0][11], ohne.fluessig, "heute", 0.005); assert.ok(ohne.jahre.every((z) => Number.isFinite(z[11]) && z[11] <= z[1] + 0.005));
  // mit Messpunkten: Kennzahlen kommen aus der Messung
  const isin = st.depots[0].positionen[0].isin;
  const p0 = punkt("2026-01-01", { [isin]: [100, 10000, "aktien"] }, 20000, { neu: 1 }), p1 = punkt("2026-12-07", { [isin]: [100, 10800, "aktien"] }, 19000, { nf: 1500 });
  const mit = rechne({ ...st, messung: [p0, p1] });
  assert.deepEqual([mit.hatVerlauf, mit.verlaufSeit, mit.verlaufTage], [true, "2026-01-01", 340]);
  nahe(mit.twr, 31300 / 30000 - 1, "zeitgewichtet"); nahe(mit.ertragSeitStart, 1300, "Ertrag"); assert.equal(mit.nettoEntnahmenVerlauf, 1500);
  nahe(mit.messung.klassen.aktien.kurs, 0.08, "Aktien"); assert.ok(mit.twrProJahr !== null);
  // noch kein zweiter Punkt: nichts gemessen (und nicht der Verlauf vom Surface)
  const erst = rechne({ ...st, messung: [p0] });
  assert.deepEqual([erst.hatVerlauf, erst.twr, erst.ertragSeitStart, erst.messung.erster], [false, null, null, "2026-01-01"]);
  // die heutige Klasse des Papiers gilt (hier Anleihen laut Plan), nicht die gespeicherte
  const um = rechne({ ...st, plan: { ...st.plan, klassen: { ...st.plan.klassen, [isin]: ANLEIHEN } }, depots: st.depots.map((d) => ({ ...d, positionen: d.positionen.map((p) => (p.isin === isin ? { ...p, klasse: ANLEIHEN } : p)) })), messung: [p0, p1] });
  nahe(um.messung.klassen.anleihen.kurs, 0.08, "umgehängt"); assert.equal(um.messung.klassen.aktien, undefined);
});

test("Plan gegen Ist: Planstände halten auch das flüssige Vermögen fest", () => {
  const st = muster(), r = rechne(st), p = mitStand(st.plan, r), s = p.staende[p.staende.length - 1];
  assert.equal(s.fl.length, s.pfad.length); assert.equal(s.fl[0], Math.round(r.fluessig));
  nahe(vorhersageFluessig(s, r.heute), Math.round(r.fluessig), "heute", 0.5); nahe(vorhersage(s, r.heute), Math.round(r.nettoVermoegen), "mit Objekten", 0.5);
  const spaeter = "2027-12-31"; assert.ok(Number.isFinite(vorhersageFluessig(s, spaeter)) && vorhersageFluessig(s, spaeter) < vorhersage(s, spaeter) + r.schuldenHeute + 1);
  assert.equal(vorhersageFluessig({ d: s.d, pfad: s.pfad }, r.heute), null, "ältere Planstände ohne flüssiges Vermögen");
});

test("Rückkopplung: Fall „Renditen wie erreicht“ und die Entnahme, die in 9 von 10 Verläufen hält", async () => {
  assert.equal(erreichteRenditen(null), null); assert.equal(erreichteRenditen({ klassen: { aktien: { proJahr: null } } }), null);
  const erreicht = erreichteRenditen({ klassen: { aktien: { proJahr: 0.0312 }, immobilien: { proJahr: 0.09 }, konten: { proJahr: 0.004 } } });
  assert.deepEqual(erreicht, { aktien: 3.1, konten: 0.4 }, "nur flüssige, gemessene Klassen, in Prozent");
  const st = muster(), plan = rechne(st).plan;
  assert.equal(faelle(plan).length, 5); const f = faelle(plan, erreicht); assert.equal(f.length, 6);
  const fall = f[5]; assert.deepEqual([fall.id, fall.name, fall.plan.renditen.aktien, fall.plan.renditen.konten, fall.plan.renditen.anleihen], ["erreicht", "Renditen wie erreicht", 3.1, 0.4, plan.renditen.anleihen]);
  assert.equal(plan.renditen.aktien !== 3.1, true, "der Plan selbst bleibt");
  // sichere Entnahme: Quote mit dem Betrag mindestens 90 %, mit 200 € mehr darunter (gleiche Würfel)
  const r = rechne(st), s = await sichereEntnahme(st, { r, anzahl: 300 });
  assert.equal(s.erreichbar, true); assert.equal(s.betrag % 10, 0); assert.ok(s.betrag > 0);
  const q = (b) => verlaeufe(st, { r, anzahl: 300, mitBahn: false, konstant: b }).quote;
  assert.ok(q(s.betrag) >= 0.9, `Quote ${q(s.betrag)} bei ${s.betrag}`); assert.ok(q(s.betrag + 200) < 0.9, `Quote ${q(s.betrag + 200)} bei ${s.betrag + 200}`);
  // abgebrochen: kein Ergebnis; nicht erreichbar: 0
  assert.equal(await sichereEntnahme(st, { r, anzahl: 50, weiter: async () => false }), null);
  const arm = muster(); arm.depots = []; arm.konten = arm.konten.map((k) => ({ ...k, saldo: 0 })); arm.plan = { ...arm.plan, werte: [], einnahmen: [] };
  assert.deepEqual(await sichereEntnahme(arm, { anzahl: 50 }), { betrag: 0, ziel: 0.9, laeufe: 50, erreichbar: false });
});

test("Gesamtrendite eines Jahres: Gewinn aus Start, Ende und Geldflüssen; Rendite auf das im Schnitt gebundene Kapital", () => {
  // 120.000 Start, 120.000 eingezahlt, 60.000 entnommen, Endwert 312.000: Gewinn 132.000; die Rendite hängt an den Tagen
  const u = (tag, richtung, betrag, text = "Überweisung") => ({ id: `m-${tag}-${betrag}`, konto_id: ID.a, iban: IBAN.a, buchungstag: tag, betrag: String(betrag), richtung, gegenpartei: { name: "Muster Fremd", iban: "DE00999999999999999999" }, verwendungszweck: text });
  const daten = (umsaetze) => ({ ...hubDaten(), umsaetze });
  const start = { d: "2025-12-31", wert: 120000 }, ende = { d: "2026-12-31", wert: 312000 }, opt = { start, ende, auswahl: [ID.a] };
  let r = jahresrendite(daten([u("2026-01-01", "eingang", 120000), u("2026-12-31", "ausgang", 60000)]), opt);
  assert.deepEqual([r.von, r.bis, r.tage, r.start, r.ende, r.zu, r.ab, r.gewinn, r.buchungen], ["2025-12-31", "2026-12-31", 365, 120000, 312000, 120000, 60000, 132000, 2]);
  nahe(r.kapital, 120000 + 120000 * 364 / 365, "Einzahlung fast das ganze Jahr gebunden, die Entnahme am letzten Tag gar nicht", 0.01); nahe(r.rendite, 132000 / r.kapital, "rund 55 %", 1e-6); assert.ok(Math.abs(r.rendite - 0.55) < 0.002);
  r = jahresrendite(daten([u("2026-07-01", "eingang", 120000), u("2026-07-01", "ausgang", 60000)]), opt);
  nahe(r.gewinn, 132000, "derselbe Gewinn"); nahe(r.kapital, 120000 + 60000 * 183 / 365, "ab 1. Juli 60.000 mehr gebunden", 0.01); assert.ok(Math.abs(r.rendite - 0.88) < 0.005, `rund 88 %: ${r.rendite}`);
  // ohne Geldflüsse: einfache Rendite; Buchungen am Stichtag selbst und nach dem Ende zählen nicht
  r = jahresrendite(daten([u("2025-12-31", "ausgang", 5000), u("2027-01-02", "ausgang", 7000)]), opt);
  assert.deepEqual([r.buchungen, r.zu, r.ab], [0, 0, 0]); nahe(r.rendite, 1.6, "312.000 / 120.000 − 1"); assert.equal(r.ersteBuchung, "2025-12-31");
  // Zinsen und Ausschüttungen sind Gewinn, kein Zufluss; ein „Ertrag“ über 5 % des Startwerts gilt als Geld von außen
  r = jahresrendite(daten([u("2026-03-01", "eingang", 1800, "Zinsgutschrift"), u("2026-06-01", "eingang", 36000, "Zinsen und Rückfluss")]), opt);
  assert.deepEqual([r.zu, r.ab, r.buchungen, r.ertraege], [36000, 0, 1, 1800]); nahe(r.gewinn, 312000 - 120000 - 36000, "die 1.800 € bleiben Gewinn");
  // Umbuchungen zwischen gewählten Konten und Wertpapiergeschäfte sind keine Flüsse; andere Konten zählen nicht
  r = jahresrendite({ ...hubDaten(), umsaetze: [...hubDaten().umsaetze] }, { start: { d: "2025-12-31", wert: 210000 }, ende: { d: "2026-12-07", wert: 190000 }, auswahl: [ID.a, ID.b, ID.c], surfaceNr: ["…0055"] });
  nahe(r.ab, 12 * 3000 + 500 + 12000 + 89.9, "wie die Prüfung der Entnahmen (48.589,90)", 0.005); assert.equal(r.zu, 0); nahe(r.gewinn, 190000 - 210000 + r.ab, "Gewinn", 0.005);
  assert.ok(r.kapital < 210000 && r.kapital > 210000 - r.ab, "gebundenes Kapital zwischen Start und Start minus Abflüsse");
  // die einzelnen Buchungen dahinter (nur auf Wunsch): nach Tag, mit Konto und Gegenseite, ohne IBAN; im normalen Ergebnis nicht
  assert.equal("liste" in r, false);
  const e = jahresrendite(hubDaten(), { start: { d: "2025-12-31", wert: 210000 }, ende: { d: "2026-12-07", wert: 190000 }, auswahl: [ID.a, ID.b, ID.c], surfaceNr: ["…0055"], einzeln: true });
  assert.deepEqual([e.liste.zu.length, e.liste.ab.length, e.liste.ertraege.length, e.liste.intern.length], [0, 15, 1, 0]); assert.deepEqual(e.quellen, []); nahe(e.liste.ab.reduce((s, b) => s + b.betrag, 0), e.ab, "Summe der Abflüsse", 0.005);
  assert.ok(e.liste.ab.every((b, i) => i === 0 || b.tag >= e.liste.ab[i - 1].tag), "nach Tag geordnet"); assert.deepEqual(Object.keys(e.liste.ab[0]), ["id", "tag", "betrag", "richtung", "konto", "wer", "zweck", "hand", "regel", "quelle"]);
  const auto = e.liste.ab.find((b) => b.betrag === 12000); assert.deepEqual([auto.tag, auto.wer, auto.zweck], ["2026-08-20", "Autohaus Muster", "Rechnung 4711"]); assert.ok(/…\d{4}$/.test(auto.konto), `Konto mit letzten vier Ziffern: ${auto.konto}`);
  assert.deepEqual([e.liste.ertraege[0].betrag, e.liste.ertraege[0].zweck], [200, "Dividende"]); assert.ok(!/DE00\d{6}/.test(JSON.stringify(e.liste)), "keine IBAN in der Liste");
  nahe(e.rendite, r.rendite, "dieselbe Rendite mit und ohne Liste", 1e-12);
  // nicht rechenbar
  assert.equal(jahresrendite(daten([]), { start, ende: { d: "2025-12-31", wert: 1 }, auswahl: [ID.a] }), null); assert.equal(jahresrendite(daten([]), { start: { d: "2025-12-31", wert: 0 }, ende, auswahl: [ID.a] }), null);
  assert.equal(jahresrendite(daten([u("2026-01-01", "ausgang", 190000)]), opt).rendite, null, "mehr entnommen als da war: keine Rendite");
});

test("Jahre mit Startwert: laufendes Jahr bis zum Messpunkt, abgeschlossen mit dem Startwert des Folgejahrs; Probe der Kontostände", () => {
  const d = hubDaten(), auswahl = [ID.a, ID.b, ID.c], st = mitBankhub(muster(), hubKonten(d), auswahl);
  const punkt = { d: "2026-12-07", dep: 300000, kon: 110000 }, basis = { punkt, auswahl, surfaceNr: ["…0055"], geladenSeit: "2025-12-01", konten: st.konten, heute: "2026-12-07" };
  let j = jahreMitStart(d, { ...basis, start: { 2026: { d: "2025-12-30", wert: 420000 } } });
  assert.deepEqual(Object.keys(j), ["2026"]); assert.deepEqual([j[2026].von, j[2026].bis, j[2026].ende, j[2026].fest], ["2025-12-30", "2026-12-07", 410000, undefined]);
  nahe(j[2026].gewinn, 410000 - 420000 + 48589.9, "Gewinn bisher", 0.005);
  // Probe: Hub-Konten am Stichtag = heutiger Stand plus alles, was seither abging (Girokonto: 12 × 3.000 + 12.000 + 89,90 + 9.000 Order + 1.000 Übertrag ... je nach Konto)
  const probe = j[2026].probe; assert.deepEqual(probe.map((k) => k.nr).sort(), st.konten.filter((k) => k.hubId).map((k) => k.nr).sort());
  assert.deepEqual(probe, kontenAm(d, st.konten, "2025-12-30", "2026-12-07")); assert.ok(!/DE00\d{6}/.test(JSON.stringify(j)), "keine IBAN");
  const giro = st.konten.find((k) => k.hubId === ID.a), nachher = d.umsaetze.filter((u) => u.konto_id === ID.a && u.buchungstag > "2025-12-30" && u.buchungstag <= "2026-12-07").reduce((s, u) => s + Math.abs(Number(u.betrag)) * (u.richtung === "ausgang" ? -1 : 1), 0);
  nahe(probe.find((k) => k.nr === giro.nr).saldo, giro.saldo - nachher, "zurückgerechnet", 0.005);
  // Startwert des Folgejahrs: 2026 endet dort und ist fest; 2027 läuft erst, wenn der Messpunkt in 2027 liegt
  const zwei = { 2026: { d: "2025-12-30", wert: 420000 }, 2027: { d: "2026-12-31", wert: 405000 } };
  j = jahreMitStart(d, { ...basis, start: zwei });
  assert.deepEqual([j[2026].bis, j[2026].ende, j[2026].fest, j[2026].probe, j[2027]], ["2026-12-31", 405000, 1, undefined, undefined]);
  nahe(j[2026].ab, 48589.9 + 3000, "bis Jahresende, mit der Buchung vom 20. Dezember", 0.005);
  j = jahreMitStart(d, { ...basis, start: zwei, punkt: { d: "2027-01-10", dep: 290000, kon: 105000 } });
  assert.deepEqual([j[2027].von, j[2027].bis, j[2027].ende, j[2027].buchungen], ["2026-12-31", "2027-01-10", 395000, 0]);
  // Buchungen nicht bis zum Startwert zurück geladen: das letzte Ergebnis bleibt, aber nur zum selben Startwert
  const alt = jahreMitStart(d, { ...basis, start: zwei });
  j = jahreMitStart(d, { ...basis, start: zwei, jahreAlt: alt, geladenSeit: "2026-12-01", punkt: { d: "2027-01-10", dep: 290000, kon: 105000 } });
  assert.deepEqual(j[2026], alt[2026]); assert.ok(j[2027]);
  j = jahreMitStart(d, { ...basis, start: { ...zwei, 2026: { d: "2025-12-30", wert: 430000 } }, jahreAlt: alt, geladenSeit: "2026-12-01", punkt: { d: "2027-01-10", dep: 290000, kon: 105000 } });
  assert.equal(j[2026], undefined, "geänderter Startwert: das alte Ergebnis gilt nicht mehr");
  // in der Rechnung: sortiert, jüngstes Jahr zuerst, mit Jahreswert ab 180 Tagen
  const r = rechne({ ...muster(), messung: [], messungStart: zwei, messungJahre: jahreMitStart(d, { ...basis, start: zwei, punkt: { d: "2027-01-10", dep: 290000, kon: 105000 } }) });
  assert.deepEqual(r.jahresrenditen.map((x) => x.jahr), [2027, 2026]); assert.equal(r.jahresrenditen[0].proJahr, null); nahe(r.jahresrenditen[1].proJahr, Math.pow(1 + r.jahresrenditen[1].rendite, 365.25 / 366) - 1, "pro Jahr");
  assert.deepEqual(r.startwerte, zwei); assert.deepEqual(rechne(muster()).jahresrenditen, []);
});

test("Zuordnung berichtigen: einzelne Buchung als Ertrag, Geldfluss oder intern; Eingänge einer Gegenseite als Ertrag", () => {
  // drei Eingänge ohne erkennbares Stichwort (in Wahrheit Ausschüttungen) und ein echter Zufluss
  const d = hubDaten(), vorlage = d.umsaetze.find((u) => u.verwendungszweck === "Dividende");
  const ein = (id, tag, betrag, name, zweck) => ({ ...vorlage, id, buchungstag: tag, valuta: tag, betrag: String(betrag), gegenpartei: { name, iban: null }, verwendungszweck: zweck });
  d.umsaetze.push(ein("m-g1", "2026-02-10", 310, "Muster Fondsgesellschaft", "Gutschrift 0815"), ein("m-g2", "2026-05-11", 325, "Muster  FONDSGESELLSCHAFT", "Gutschrift 0816"),
    ein("m-g3", "2026-08-10", 340, "Muster Fondsgesellschaft", "Gutschrift 0817"), ein("m-z1", "2026-04-01", 25000, "Max Muster", "Einzahlung"));
  const basis = { start: { d: "2025-12-31", wert: 420000 }, ende: { d: "2026-12-07", wert: 410000 }, auswahl: [ID.a, ID.b, ID.c], surfaceNr: ["…0055"] };
  const ohne = jahresrendite(d, { ...basis, einzeln: true });
  assert.deepEqual([ohne.zu, ohne.ertraege, ohne.liste.zu.length], [310 + 325 + 340 + 25000, 200, 4], "ohne Berichtigung zählen alle vier als Zufluss");
  // einzeln als Ertrag: kein Zufluss mehr, der Gewinn steigt um den Betrag
  let r = jahresrendite(d, { ...basis, einzeln: true, zuordnung: { "m-g1": "ertrag" } });
  assert.deepEqual([r.zu, r.ertraege, r.liste.zu.length, r.liste.ertraege.length], [325 + 340 + 25000, 510, 3, 2]); nahe(r.gewinn - ohne.gewinn, 310, "Gewinn", 0.005);
  assert.equal(r.liste.ertraege.find((b) => b.id === "m-g1").hand, "ertrag"); assert.ok(r.rendite > ohne.rendite);
  // alle Eingänge der Gegenseite als Ertrag (Schreibweise egal); der echte Zufluss bleibt
  const q = quelleVon(d.umsaetze.find((u) => u.id === "m-g1")); assert.equal(q, quelleVon({ gegenpartei: { name: " muster   fondsgesellschaft " } })); assert.notEqual(q, quelleVon({ gegenpartei: { name: "Max Muster" } }));
  r = jahresrendite(d, { ...basis, einzeln: true, ertragVon: [q] });
  assert.deepEqual([r.zu, r.ertraege, r.liste.zu.map((b) => b.id)], [25000, 200 + 975, ["m-z1"]]); assert.deepEqual(r.quellen, [{ quelle: q, wer: "Muster Fondsgesellschaft", anzahl: 3 }]);
  assert.ok(r.liste.ertraege.filter((b) => b.regel).length === 3 && r.liste.ertraege.every((b) => !b.hand));
  // eine davon doch als Zufluss (von Hand geht der Regel vor), eine Regel ohne Buchung im Zeitraum bleibt sichtbar
  r = jahresrendite(d, { ...basis, einzeln: true, ertragVon: [q, "anders"], zuordnung: { "m-g2": "fluss" } });
  assert.deepEqual([r.zu, r.ertraege], [25000 + 325, 200 + 310 + 340]); assert.deepEqual(r.quellen.map((x) => [x.wer, x.anzahl]), [["Muster Fondsgesellschaft", 3], [null, 0]]);
  // ein großer Eingang, vom Nutzer als Ertrag bestimmt: gilt trotz der Größe; ohne Bestimmung wäre er Geld von außen
  r = jahresrendite(d, { ...basis, zuordnung: { "m-z1": "ertrag" } }); assert.deepEqual([r.zu, r.ertraege], [975, 25200]);
  // „zählt nicht“: weder Fluss noch Ertrag, einzeln aufgeführt; für Abflüsse genauso; „Dividende“ als Zufluss
  r = jahresrendite(d, { ...basis, einzeln: true, zuordnung: { "m-z1": "intern", "m-g1": "intern", [vorlage.id]: "fluss" } });
  assert.deepEqual([r.zu, r.ertraege, r.liste.intern.map((b) => b.id)], [325 + 340 + 200, 0, ["m-g1", "m-z1"]]);
  const auto = d.umsaetze.find((u) => u.verwendungszweck === "Rechnung 4711");
  r = jahresrendite(d, { ...basis, einzeln: true, zuordnung: { [auto.id]: "intern" } }); nahe(ohne.ab - r.ab, 12000, "Abfluss zählt nicht mehr", 0.005); assert.deepEqual(r.liste.intern.map((b) => [b.id, b.richtung]), [[auto.id, "ausgang"]]);
  assert.equal(jahresrendite(d, { ...basis, zuordnung: { [auto.id]: "ertrag" } }).ab, ohne.ab, "ein Abfluss kann kein Ertrag sein");
  // dieselbe Berichtigung gilt für die Entnahmen (Tagessummen, Prüfung) und für den Messpunkt
  const opt = { auswahl: basis.auswahl, surfaceNr: basis.surfaceNr, heute: "2026-12-07" };
  let t = hubTage(d, opt); nahe(t.tage.reduce((s, x) => s + x.rein, 0), 25975, "ohne Berichtigung als Zufluss", 0.005);
  t = hubTage(d, { ...opt, ertragVon: [q], zuordnung: { [auto.id]: "intern" } });
  nahe(t.tage.reduce((s, x) => s + x.rein, 0), 25000, "Ausschüttungen sind kein Zufluss", 0.005); nahe(t.tage.reduce((s, x) => s + x.raus, 0), 48589.9 - 12000, "der interne Abfluss ist keine Entnahme", 0.005);
  assert.deepEqual([t.zaehlung.ertraege, t.zaehlung.umbuchungen], [4, 2]);
  nahe(entnahmeWege(d, { ...opt, jahr: 2026, zuordnung: { [auto.id]: "intern" } }).summe.abfluss, 48589.9 - 12000, "Prüfung", 0.005);
  const st = wirksam(mitBankhub(muster(), hubKonten(d), basis.auswahl), muster().plan), p0 = { ...messpunkt(st, d, { ...opt }), d: "2025-12-31", neu: undefined };
  const p1 = messpunkt(st, d, { ...opt, vorher: p0, seit: "2025-12-01" }), p2 = messpunkt(st, d, { ...opt, vorher: p0, seit: "2025-12-01", ertragVon: [q], zuordnung: { "m-z1": "ertrag" } });
  nahe(p1.nf - p2.nf, -(975 + 25000), "im Messpunkt: keine Zuflüsse mehr", 0.005); nahe((p2.ausOhne ?? 0) - (p1.ausOhne ?? 0), 975 + 25000, "sondern Ertrag ohne Klasse (auch der große, weil vom Nutzer bestimmt)", 0.005);
  // die Regeln selbst
  const { art, fest } = regeln(d, { auswahl: basis.auswahl, ertragVon: [q], zuordnung: { "m-g3": "intern", "m-z1": "ertrag" } }), u = (id) => d.umsaetze.find((x) => x.id === id);
  assert.deepEqual([art(u("m-g1")), fest(u("m-g1")), art(u("m-g3")), fest(u("m-g3")), art(u("m-z1")), fest(u("m-z1")), fest(vorlage)], ["ertrag", true, "intern", false, "ertrag", true, false]);
});

test("Depotübertrag von Hand: zählt wie ein Geldfluss seines Tages, in der Gesamtrendite und in der Messung", () => {
  // 240.000 Start, am 1. Juli kommen Wertpapiere für 90.000 ohne Geldbuchung ins Depot, Endwert 345.000: Gewinn 15.000 statt 105.000
  const daten = { ...hubDaten(), umsaetze: [] }, start = { d: "2025-12-31", wert: 240000 }, ende = { d: "2026-12-31", wert: 345000 }, opt = { start, ende, auswahl: [ID.a] };
  const ohne = jahresrendite(daten, opt);
  assert.deepEqual([ohne.gewinn, ohne.zu, "ueber" in ohne], [105000, 0, false]); nahe(ohne.rendite, 105000 / 240000, "ohne Eintrag sieht der Übertrag wie Gewinn aus");
  const zugang = { id: "u1", d: "2026-07-01", wert: 90000 };
  let r = jahresrendite(daten, { ...opt, uebertraege: [zugang] });
  assert.deepEqual([r.gewinn, r.zu, r.ab, r.buchungen, r.ueber], [15000, 90000, 0, 0, { zu: 90000, ab: 0, anzahl: 1 }]);
  nahe(r.kapital, 240000 + 90000 * 183 / 365, "ab 1. Juli 90.000 mehr gebunden", 0.01); nahe(r.rendite, 15000 / r.kapital, "Rendite", 1e-9); assert.ok(Math.abs(r.rendite - 0.0526) < 0.0005, `rund 5,3 %: ${r.rendite}`);
  // Abgang: wie ein Abfluss; zusammen mit einer Buchung; außerhalb des Zeitraums und ohne Wert zählt nichts
  const u = { id: "m-x", konto_id: ID.a, iban: IBAN.a, buchungstag: "2026-03-01", betrag: "20000", richtung: "eingang", gegenpartei: { name: "Muster Fremd", iban: "DE00999999999999999999" }, verwendungszweck: "Überweisung" };
  const viele = [zugang, { id: "u2", d: "2026-10-01", wert: 30000, ab: 1 }, { id: "u3", d: "2025-12-31", wert: 5000 }, { id: "u4", d: "2027-01-01", wert: 5000 }, { id: "u5", d: "2026-05-05", wert: 0 }];
  r = jahresrendite({ ...daten, umsaetze: [u] }, { ...opt, uebertraege: viele, einzeln: true });
  assert.deepEqual([r.zu, r.ab, r.buchungen, r.ueber], [110000, 30000, 1, { zu: 90000, ab: 30000, anzahl: 2 }]); nahe(r.gewinn, 345000 - 240000 + 30000 - 110000, "Gewinn");
  nahe(r.kapital, 240000 + 20000 * (365 - 60) / 365 + 90000 * 183 / 365 - 30000 * 91 / 365, "jeder Fluss ab seinem Tag", 0.01);
  assert.deepEqual(r.liste.zu.map((b) => [b.tag, b.betrag, b.ueber ?? null, b.wer]), [["2026-03-01", 20000, null, "Muster Fremd"], ["2026-07-01", 90000, "u1", "Depotübertrag"]]);
  assert.deepEqual(r.liste.ab.map((b) => [b.tag, b.betrag, b.ueber, b.richtung]), [["2026-10-01", 30000, "u2", "ausgang"]]);
  // Jahre mit Startwert reichen die Überträge durch; netto nach außen für die Messung
  const j = jahreMitStart(daten, { start: { 2026: start }, punkt: { d: "2026-12-31", dep: 300000, kon: 45000 }, auswahl: [ID.a], uebertraege: [zugang] });
  assert.deepEqual([j[2026].gewinn, j[2026].ueber.zu], [15000, 90000]);
  assert.deepEqual([uebertragNetto(viele, "2025-12-31", "2026-12-31"), uebertragNetto(viele, "2026-07-01", "2026-12-31"), uebertragNetto(viele, "2025-01-01", "2025-12-31"), uebertragNetto(null, "2025-01-01", "2026-01-01")], [-60000, 30000, -5000, 0]);
  // Messung: Ohne Eintrag ist der Zugang ein Kurssprung, mit Eintrag nicht (auch für Punkte, die es schon gab)
  const p0 = punkt("2026-06-01", { [A]: [100, 50000, "aktien"] }, 20000, { neu: 1 }), p1 = punkt("2026-07-11", { [A]: [100, 51000, "aktien"], [C]: [900, 90000, "anleihen"] }, 20000);
  nahe(auswertung([p0, p1]).twr, 161000 / 70000 - 1, "ohne Eintrag: 130 %");
  const m = auswertung([p0, p1], undefined, [zugang]);
  nahe(m.twr, 71000 / 70000 - 1, "mit Eintrag: nur die 1.000 € Kursgewinn"); assert.deepEqual([m.ertrag, m.fluss], [1000, -90000]); nahe(m.klassen.aktien.kurs, 0.02, "die Klasse bleibt, wie sie war");
  nahe(auswertung([p0, p1], undefined, [{ ...zugang, d: "2026-07-12" }]).twr, 161000 / 70000 - 1, "ein Übertrag nach dem Punkt zählt erst im nächsten Zeitraum");
  // in der Rechnung
  const r2 = rechne({ ...muster(), messung: [p0, p1], messungUeber: [zugang], messungUmfang: ["k…0003"] });
  nahe(r2.twr, 71000 / 70000 - 1, "rechne reicht die Überträge durch"); assert.deepEqual([r2.uebertraege, r2.umfangOhne], [[zugang], ["k…0003"]]); assert.deepEqual([rechne(muster()).uebertraege, rechne(muster()).umfangOhne], [[], []]);
  // das Jahr, in das ein Tag fällt
  const st = { 2025: { d: "2024-12-31", wert: 1 }, 2026: { d: "2025-12-30", wert: 1 } };
  assert.deepEqual([jahrZuTag(st, "2025-06-01"), jahrZuTag(st, "2025-12-30"), jahrZuTag(st, "2025-12-31"), jahrZuTag(st, "2027-03-01"), jahrZuTag(st, "2024-12-31"), jahrZuTag({}, "2026-01-01"), jahrZuTag(undefined, "2026-01-01")], ["2025", "2025", "2026", "2026", null, null, null]);
});

test("Umfang der Gesamtrendite: ausgenommene Depots und Konten zählen weder im Wert noch bei den Geldflüssen", () => {
  const d = hubDaten(), auswahl = [ID.a, ID.b, ID.c], st = wirksam(mitBankhub(muster(), hubKonten(d), auswahl), muster().plan), heute = "2026-12-08";
  assert.deepEqual([kontoKennung({ nr: "…0001", name: "Giro" }), kontoKennung({ nr: "", name: "Bar" }), kontoKennung({ name: "Bar" }), depotKennung({ nr: "…0004", name: "Depot" }), depotKennung({ name: "Depot" })], ["k…0001", "kBar", "kBar", "d…0004", "dDepot"]);
  assert.deepEqual(st.konten.map((k) => [k.nr, !!k.hubId, !!k.imHub]), [["…0001", true, true], ["…0002", true, true], ["…0003", false, true]], "imHub auch, wenn der Kontostand vom Surface der neuere ist");
  assert.equal("imHub" in mitBankhub(muster(), hubKonten(d).filter((k) => k.id !== ID.c), [ID.a]).konten.find((k) => k.nr === "…0003"), false, "ohne Gegenstück im Hub kein imHub");
  // ohne Auswahl: alles zählt, der Wert ist der des Messpunkts
  const p = messpunkt(st, d, { auswahl, heute });
  let u = imUmfang(st, d, { auswahl, surfaceNr: ["…0055"], heute });
  assert.deepEqual([u.punkt, u.auswahl, u.surfaceNr, u.konten.length], [{ d: p.d, dep: p.dep, kon: p.kon }, auswahl, ["…0055"], 3]);
  // Tagesgeld …0002 und das Depot …0005 ausgenommen
  const depot5 = st.depots.find((x) => x.nr === "…0005").positionen.reduce((s, x) => s + x.wert, 0), tg = st.konten.find((k) => k.nr === "…0002");
  u = imUmfang(st, d, { auswahl, surfaceNr: ["…0055"], ohne: ["k…0002", "d…0005", "kgibt es nicht"], heute });
  assert.deepEqual([u.auswahl, u.surfaceNr, u.konten.map((k) => k.nr)], [[ID.a, ID.c], ["…0055"], ["…0001", "…0003"]]);
  nahe(p.dep - u.punkt.dep, depot5, "Depot zählt nicht mehr", 0.005); nahe(p.kon - u.punkt.kon, tg.saldo, "Tagesgeld zählt nicht mehr (keine Buchung nach dem Tag der Bankdaten)", 0.005);
  assert.deepEqual(imUmfang(st, d, { auswahl, surfaceNr: ["…0055"], ohne: ["k…0055"], heute }).surfaceNr, [], "ein ausgenommenes Konto nur vom Surface: Geld dorthin verlässt den Umfang");
  // Geldflüsse: Die Umbuchung von 5.000 € aufs Tagesgeld ist jetzt ein Abfluss, die 12.000 € vom Tagesgeld zählen nicht mehr
  const start = { 2026: { d: "2025-12-30", wert: 310000 } }, basis = { start, geladenSeit: "2025-12-01", heute: "2026-12-07" };
  const voll = imUmfang(st, d, { auswahl, surfaceNr: ["…0055"], heute: "2026-12-07" }), teil = imUmfang(st, d, { auswahl, surfaceNr: ["…0055"], ohne: ["k…0002"], heute: "2026-12-07" });
  const jv = jahreMitStart(d, { ...basis, ...voll })[2026], jt = jahreMitStart(d, { ...basis, ...teil })[2026];
  nahe(jv.ab, 48589.9, "alle Konten: wie die Prüfung der Entnahmen", 0.005); nahe(jt.ab, 48589.9 + 5000 - 12000, "ohne Tagesgeld", 0.005);
  nahe(jv.ende - jt.ende, tg.saldo, "Endwert ohne das Tagesgeld", 0.005); assert.deepEqual(jt.probe.map((k) => k.nr), ["…0001"], "Probe nur für Konten im Umfang");
  nahe(jt.gewinn, jt.ende - 310000 + jt.ab, "Gewinn im Umfang", 0.005);
});
