// Messung: Messpunkte bilden (aus Datenstand und Buchungen des Bank-Hubs), aufbewahren und auswerten. Alle Daten erfunden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { auswertung, fuegeEin, duenne, vorgaenger, tageZwischen, VOLL_TAGE, JAHRESWERT_AB } from "../public/lib/messung.js";
import { messpunkt, mitBankhub, hubKonten, regeln } from "../public/lib/bankhub.js";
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
  assert.equal(p1.neu, undefined); nahe(p1.nf, 6 * 3000 + 12000 + 89.9 - 200, "Abflüsse; die Dividende ohne ISIN zählt wie Geld von außen (−200)", 0.005);
  assert.equal(p1.ausOhne, 200); assert.equal(p1.aus, undefined);
  // dieselbe Dividende mit ISIN im Text: der Position zugeordnet, kein Fluss
  const mitIsin = hubDaten(); mitIsin.umsaetze.find((u) => u.verwendungszweck === "Dividende").verwendungszweck = `Dividende ${eine.isin} Muster`;
  p1 = messpunkt(spaet, mitIsin, { auswahl, surfaceNr: ["…0055"], vorher, seit: "2025-12-01", heute: "2026-12-07" });
  assert.deepEqual(p1.aus, { [eine.isin]: 200 }); nahe(p1.nf, 6 * 3000 + 12000 + 89.9, "ohne die Dividende", 0.005); assert.equal(p1.ausOhne, undefined);
  // über die WKN erkannt; ein Betrag über 15 % des Positionswerts gilt nicht als Ausschüttung
  const mitWkn = hubDaten(); mitWkn.umsaetze.find((u) => u.verwendungszweck === "Dividende").verwendungszweck = `Ausschuettung WKN ${eine.wkn}`;
  assert.deepEqual(messpunkt(spaet, mitWkn, { auswahl, vorher, heute: "2026-12-07" }).aus, { [eine.isin]: 200 });
  const zuGross = hubDaten(); Object.assign(zuGross.umsaetze.find((u) => u.verwendungszweck === "Dividende"), { verwendungszweck: `Ertrag ${eine.isin}`, betrag: String(Math.round(p0.pos[eine.isin][1] * 0.5)) });
  p1 = messpunkt(spaet, zuGross, { auswahl, vorher, heute: "2026-12-07" });
  assert.equal(p1.aus, undefined); assert.equal(p1.ausOhne, Math.round(p0.pos[eine.isin][1] * 0.5));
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
