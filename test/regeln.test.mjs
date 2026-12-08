// Das Regelwerk der Fassung 2 an Fällen, die sich von Hand nachrechnen lassen (keine Rendite, runde Beträge).
import { test } from "node:test";
import assert from "node:assert/strict";
import { rechne, alsV2, monatNr, monatIso, KONTEN_KLASSE } from "../public/lib/rechnung.js";

const nah = (ist, soll, tol, was) => assert.ok(Math.abs(ist - soll) <= tol, `${was}: ${ist} statt ${soll}`);
const AKTIEN = "Aktien & Aktienfonds", ANLEIHEN = "Anleihen", IMMO = "Immobilien";
/** Konto 120.000 €, keine Rendite, 500 € Bedarf im Monat ab sofort, Bankdaten vom 07.12.2026, Rechnung bis 12/2040. */
const st = (plan = {}, { konto = 120000, depot = [] } = {}) => ({
  v: 1, heute: "2026-12-07", konten: [{ name: "Konto", bank: "Bank", nr: "…0001", saldo: konto }], verlauf: [], tage: [],
  depots: depot.length ? [{ name: "Depot", nr: "…0002", positionen: depot }] : [],
  plan: { v: 2, personen: [{ name: "A", geburt: "1970-06" }], ende: "2040-12", reihenfolge: "konten_zuerst", renditeAllgemein: 0, renditen: {}, inflation: 0, ueberbrueckung: 0, steuer: 0,
    phasen: [{ ab: null, betrag: 500 }], einnahmen: [], ausgaben: [], ausgabenImBedarf: true, einmal: [], schulden: [], werte: [], istRechnung: "brutto", korrektur: null, ...plan },
});
const jahr = (r, j) => r.jahre.find((z, i) => i > 0 && z[0] === j);
const topf = (r, j, name) => jahr(r, j)[10][r.klassenNamen.indexOf(name)];

test("Zeit: Monat und Jahr statt Alter, auch mitten im Jahr", () => {
  assert.equal(monatNr("2031-07"), 2031 * 12 + 6); assert.equal(monatIso(monatNr("2031-07")), "2031-07"); assert.equal(monatNr("unsinn"), null);
  const r = rechne(st({ ende: "2030-06", phasen: [{ ab: null, betrag: 500 }, { ab: "2028-07", betrag: 1000 }],
    einnahmen: [{ name: "Job", ab: "2027-04", bis: "2027-09", betrag: 200 }], einmal: [{ name: "Dach", am: "2029-03", betrag: -10000 }, { name: "Erbe", am: "2030-06", betrag: 3000 }] }));
  assert.deepEqual(r.jahre.map((z) => z[0]), [2026, 2027, 2028, 2029, 2030], "eine Zeile für heute, dann je Kalenderjahr bis zum Ende");
  nah(jahr(r, 2027)[3], 6000, 1e-9, "Bedarf 2027"); nah(jahr(r, 2027)[5], 1200, 1e-9, "Einnahme April bis September");
  nah(jahr(r, 2028)[3], 6 * 500 + 6 * 1000, 1e-9, "neue Phase ab Juli 2028"); nah(jahr(r, 2029)[6], 12000 + 10000, 1e-9, "aus Portfolio 2029 mit einmaliger Ausgabe");
  nah(jahr(r, 2030)[3], 6000, 1e-9, "letztes Jahr nur bis Juni"); nah(jahr(r, 2030)[1], 120000 - (6000 - 1200) - 9000 - 22000 - 6000 + 3000, 1e-9, "Vermögen am Ende");
  assert.deepEqual(r.ereignisse.map((e) => [e.monat, e.art, e.betrag]), [["2029-03", "abfluss", 10000], ["2030-06", "zufluss", 3000]]);
  assert.equal(r.geburtsjahr, 1970); assert.equal(r.alter, 56); assert.equal(r.endeJahr, 2030); assert.equal(r.lueckeAb, null);
  assert.deepEqual(r.stufen.map((s) => [s.monat, s.bedarf, s.einnahmen]), [["2027-01", 500, 0], ["2028-01", 500, 0], ["2029-01", 1000, 0]].filter((x, i) => i !== 1), "Stufen: heute und jeder Januar mit Änderung");
});

test("Immobilie: beim Verkauf endet die Miete, der Kredit wird aus dem Erlös getilgt, der Rest geht in die Ziele", () => {
  const haus = { id: "w1", art: "immobilie", name: "Haus", klasse: IMMO, wert: 300000, verkauf: "2030-07", kosten: 10, ziele: [{ klasse: AKTIEN, anteil: 50 }] };
  const kredit = { id: "k1", name: "Darlehen", heute: 100000, ende: "2035-12", restAmEnde: 82000, rate: 600, objekt: "w1" };
  const r = rechne(st({ werte: [haus], schulden: [kredit], einnahmen: [{ name: "Miete", ab: null, bis: null, betrag: 1000, objekt: "w1" }] }));
  const saldo = 100000 - 18000 * 43 / 108; // Juli 2030 ist der 43. von 108 Monaten bis zum Vertragsende
  assert.equal(r.verkaeufe.length, 1);
  const v = r.verkaeufe[0];
  assert.equal(v.monat, "2030-07"); nah(v.wert, 300000, 1e-6, "Wert"); nah(v.erloes, 270000, 1e-6, "nach Kosten"); nah(v.getilgt, saldo, 1e-6, "Kredit aus dem Erlös"); nah(v.frei, 270000 - saldo, 1e-6, "frei");
  assert.deepEqual(r.ereignisse.map((e) => [e.monat, e.art, e.name, e.ausObjekt]), [["2030-07", "tilgung", "Darlehen", "Haus"]]);
  nah(jahr(r, 2029)[5], 12000, 1e-9, "Miete 2029"); nah(jahr(r, 2030)[5], 7000, 1e-9, "Miete 2030 bis einschließlich Juli"); assert.equal(jahr(r, 2031)[5], 0);
  nah(jahr(r, 2029)[3], 12 * 1100, 1e-9, "Bedarf mit Rate"); nah(jahr(r, 2030)[3], 12 * 500 + 7 * 600, 1e-9, "Rate bis zum Verkauf"); nah(jahr(r, 2031)[3], 6000, 1e-9, "danach ohne Rate");
  nah(jahr(r, 2029)[7], 100000 - 18000 * 36 / 108, 1e-6, "Restschuld Ende 2029"); assert.equal(jahr(r, 2030)[7], 0);
  nah(topf(r, 2030, AKTIEN), (270000 - saldo) / 2, 1e-6, "die Hälfte des freien Erlöses in Aktien"); assert.equal(topf(r, 2030, IMMO), 0);
  // Geld geht nicht verloren: Vermögen nach Schulden ändert sich nur um Bedarf, Raten, Miete und Verkaufskosten
  const zins = 600 * 43 - 18000 * 43 / 108; // was die Raten über die Tilgung hinaus kosten (in diesem Modell: Zins)
  nah(jahr(r, 2030)[1] - jahr(r, 2030)[7], 120000 + 300000 - 100000 - 30000 - 48 * 500 + 43 * 1000 - zins, 1e-6, "Vermögen nach Schulden Ende 2030");
  // ohne Verknüpfung läuft alles wie bisher weiter: Miete und Rate bis zum Ende, Tilgung am Vertragsende
  const lose = rechne(st({ werte: [haus], schulden: [{ ...kredit, objekt: null }], einnahmen: [{ name: "Miete", ab: null, bis: null, betrag: 1000 }] }));
  nah(jahr(lose, 2031)[5], 12000, 1e-9, "Miete läuft weiter"); nah(jahr(lose, 2031)[3], 12 * 1100, 1e-9, "Rate läuft weiter"); assert.deepEqual(lose.ereignisse.map((e) => [e.monat, e.art]), [["2035-12", "tilgung"]]);
  // reicht der Erlös nicht, kommt der Rest wie eine Entnahme
  const knapp = rechne(st({ werte: [{ ...haus, ziele: [] }], schulden: [{ ...kredit, heute: 290000, restAmEnde: 290000, rate: 0 }] }));
  nah(knapp.verkaeufe[0].getilgt, 270000, 1e-6, "ganzer Erlös in den Kredit"); nah(knapp.verkaeufe[0].frei, 0, 1e-6, "nichts frei");
  nah(jahr(knapp, 2030)[6], 6000 + 20000 - 270000 + 270000, 1e-6, "20.000 € kommen vom Konto"); assert.equal(jahr(knapp, 2030)[7], 0);
});

test("Auszahlung tilgt einen Kredit: Zwischenfinanzierung, wenn sie nach dem Vertragsende kommt", () => {
  const lv = { id: "w1", art: "auszahlung", name: "Police", klasse: "Sonstiges", wert: 50000, auszahlung: 80000, verkauf: "2031-06", kosten: 0, tilgt: "k1", zwischen: { zins: 6, tilgung: 0 } };
  const kredit = { id: "k1", name: "Darlehen", heute: 60000, ende: "2029-06", restAmEnde: 60000, rate: 0 };
  const r = rechne(st({ werte: [lv], schulden: [kredit] }));
  assert.deepEqual(r.ereignisse.map((e) => [e.monat, e.art, Math.round(e.betrag)]), [["2029-06", "zwischen", 60000], ["2031-06", "tilgung", 60000]]);
  nah(r.ereignisse[0].rate, 300, 1e-9, "Rate: nur Zins"); assert.equal(r.ereignisse[1].ausObjekt, "Police");
  nah(jahr(r, 2029)[3], 6000 + 6 * 300, 1e-9, "Zins Juli bis Dezember 2029"); nah(jahr(r, 2030)[3], 6000 + 3600, 1e-9, "2030"); nah(jahr(r, 2031)[3], 6000 + 6 * 300, 1e-9, "bis einschließlich Juni 2031"); nah(jahr(r, 2032)[3], 6000, 1e-9, "danach frei");
  assert.equal(jahr(r, 2030)[7], 60000); assert.equal(jahr(r, 2031)[7], 0);
  nah(r.verkaeufe[0].wert, 80000, 1e-6, "feste Auszahlung"); nah(r.verkaeufe[0].getilgt, 60000, 1e-6, "getilgt"); nah(r.verkaeufe[0].frei, 20000, 1e-6, "Rest auf die Konten");
  nah(jahr(r, 2027)[10][r.klassenNamen.indexOf("Sonstiges")], 50000 * Math.pow(1.6, 12 / 54), 1e-6, "der Wert wächst gleichmäßig auf die Auszahlung zu");
  nah(jahr(r, 2031)[1], 120000 + 80000 - 60000 - 60 * 500 - 24 * 300, 1e-6, "Vermögen Ende 2031");
  // ohne eigene Angabe gilt der Zins für die Überbrückung; mit Anschlussfinanzierung am Kredit gelten deren Bedingungen
  const ohne = rechne(st({ ueberbrueckung: 4, werte: [{ ...lv, zwischen: undefined }], schulden: [kredit] }));
  nah(ohne.ereignisse[0].rate, 200, 1e-9, "4 % auf 60.000 €");
  const eigen = rechne(st({ werte: [{ ...lv, zwischen: undefined }], schulden: [{ ...kredit, anschluss: { zins: 2, tilgung: 10 } }] }));
  nah(eigen.ereignisse[0].rate, 600, 1e-9, "Anschlussfinanzierung des Kredits"); assert.ok(eigen.verkaeufe[0].getilgt < 60000 && eigen.verkaeufe[0].getilgt > 45000);
  // kommt die Auszahlung vor dem Vertragsende, fließt sie in die Ziele; der Kredit wird am Ende wie eine Entnahme getilgt
  const frueh = rechne(st({ werte: [{ ...lv, verkauf: "2028-01", zwischen: undefined }], schulden: [kredit] }));
  nah(frueh.verkaeufe[0].getilgt, 0, 1e-9, "nichts getilgt"); assert.deepEqual(frueh.ereignisse.map((e) => [e.monat, e.art, e.ausObjekt]), [["2029-06", "tilgung", undefined]]);
  // genau im Monat des Vertragsendes: direkt aus der Auszahlung, ohne Zwischenfinanzierung
  const genau = rechne(st({ werte: [{ ...lv, verkauf: "2029-06", zwischen: undefined }], schulden: [kredit] }));
  assert.deepEqual(genau.ereignisse.map((e) => [e.monat, e.art, e.ausObjekt]), [["2029-06", "tilgung", "Police"]]); nah(jahr(genau, 2029)[3], 6000, 1e-9, "keine Zinsen");
});

test("Kein Geld verschwindet: Fehlbetrag wird mitgeführt, verzinst und vom nächsten Zufluss getilgt", () => {
  const haus = { id: "w1", art: "immobilie", name: "Haus", klasse: IMMO, wert: 100000, verkauf: "2028-01", kosten: 0 };
  const f = Math.pow(1.12, 1 / 12);
  const r = rechne(st({ ende: "2029-12", phasen: [{ ab: null, betrag: 1000 }], ueberbrueckung: 12, werte: [haus] }, { konto: 10000 }));
  assert.equal(r.lueckeAb, "2027-11"); assert.equal(r.aufgebrauchtAb, null);
  assert.deepEqual(r.luecken.map((l) => [l.von, l.bis, l.monate, l.maxAm]), [["2027-11", "2027-12", 2, "2027-12"]]);
  nah(r.luecken[0].max, 1000 + 1000 * f, 1e-9, "zwei Monate Bedarf, der erste einen Monat verzinst"); nah(jahr(r, 2027)[4], 1000 + 1000 * f, 1e-9, "Fehlbetrag Ende 2027");
  nah(jahr(r, 2027)[1], 100000 - (1000 + 1000 * f), 1e-9, "Vermögen: Haus minus Fehlbetrag"); nah(jahr(r, 2027)[3], 12000, 1e-9, "der Bedarf bleibt in voller Höhe stehen");
  nah(jahr(r, 2028)[1], 100000 - (1000 + 1000 * f) * f - 12000, 1e-9, "nach dem Verkauf ist der Fehlbetrag samt Zins bezahlt"); assert.equal(jahr(r, 2028)[4], 0);
  assert.equal(r.kontenLeerAb, "2027-10"); assert.equal(r.fehlEnde, 0);
  // dauerhaft möglich ist nur, was nie eine Lücke reißt: 13 Monate aus 10.000 €
  nah(r.nachhaltigMonat, 10000 / 12, 0.01, "lückenlos: das Konto muss bis zum Verkauf im 13. Monat reichen");
  // ohne Objekt ist das Vermögen mit dem ersten Fehlbetrag aufgebraucht
  const leer = rechne(st({ phasen: [{ ab: null, betrag: 1000 }] }, { konto: 10000 }));
  assert.equal(leer.lueckeAb, "2027-11"); assert.equal(leer.aufgebrauchtAb, "2027-11"); assert.ok(leer.fehlEnde > 150000);
  // eine fällige Restschuld verschwindet nicht: sie wird zum Fehlbetrag
  const schuld = rechne(st({ phasen: [{ ab: null, betrag: 0 }], schulden: [{ id: "k1", name: "K", heute: 50000, ende: "2027-06", restAmEnde: 50000, rate: 0 }], werte: [{ ...haus, verkauf: "2029-01" }] }, { konto: 10000 }));
  assert.equal(schuld.lueckeAb, "2027-06"); nah(jahr(schuld, 2027)[4], 40000, 1e-6, "40.000 € fehlen (ohne Zins)"); assert.equal(jahr(schuld, 2027)[7], 0); nah(jahr(schuld, 2029)[1], 60000, 1e-6, "nach dem Verkauf: 100.000 − 40.000");
  assert.equal(schuld.aufgebrauchtAb, null);
});

test("Kreditraten zählen immer zusätzlich zum Bedarf und enden mit dem Kredit", () => {
  const kredit = { id: "k1", name: "K", heute: 30000, ende: "2028-07", restAmEnde: 24000, rate: 400 };
  for (const imBedarf of [true, false]) {
    const r = rechne(st({ ausgabenImBedarf: imBedarf, ausgaben: [{ name: "Strom", betrag: 100, bis: "2027-12" }], schulden: [kredit] }));
    const fest = imBedarf ? 0 : 1200;
    nah(jahr(r, 2027)[3], 6000 + 12 * 400 + fest, 1e-9, "2027"); nah(jahr(r, 2028)[3], 6000 + 6 * 400, 1e-9, "2028: Raten bis Juni"); nah(jahr(r, 2029)[3], 6000, 1e-9, "2029");
    assert.equal(r.festModus, imBedarf ? "enthalten" : "dazu"); nah(r.bedarfMonat, 900 + fest / 12, 1e-9, "heute"); nah(r.planPortfolioMonat, 900 + fest / 12, 1e-9, "aus dem Portfolio");
    assert.deepEqual(r.stufen.map((s) => [s.monat, s.raten]), imBedarf ? [["2027-01", 400], ["2029-01", 0]] : [["2027-01", 400], ["2028-01", 400], ["2029-01", 0]]);
  }
  // Folgekredit: seine Rate zählt ebenfalls
  const a = rechne(st({ schulden: [{ ...kredit, anschluss: { zins: 3, tilgung: 2, abloesung: "2030-03" } }] }));
  nah(jahr(a, 2028)[3], 6000 + 6 * 400 + 5 * 100, 1e-9, "alte Rate bis Juni, Folgerate ab August"); nah(jahr(a, 2030)[3], 6000 + 2 * 100, 1e-9, "bis zur Ablösung im März");
  assert.deepEqual(a.ereignisse.map((e) => [e.monat, e.art]), [["2028-07", "anschluss"], ["2030-03", "abloesung"]]);
});

test("Erledigtes, Stichtage, Steuern", () => {
  // Vergangenes zählt nicht mehr: es steckt schon im Bestand der Bank
  const alt = rechne(st({ einmal: [{ name: "alte Auszahlung", am: "2026-05", betrag: 50000 }, { name: "diesen Monat", am: "2026-12", betrag: 7000 }],
    werte: [{ id: "w1", art: "immobilie", name: "verkauft", klasse: IMMO, wert: 200000, verkauf: "2026-11", kosten: 0 }], einnahmen: [{ name: "Miete", ab: null, bis: null, betrag: 900, objekt: "w1" }],
    schulden: [{ id: "k1", name: "abgelaufen", heute: 5000, ende: "2026-03", restAmEnde: 5000, rate: 100 }] }));
  assert.equal(alt.gesamt, 120000, "der verkaufte Wert zählt nicht mehr zum Vermögen"); assert.equal(alt.verkaeufe.length, 0); assert.equal(jahr(alt, 2027)[5], 0, "seine Miete auch nicht");
  assert.deepEqual(alt.erledigt.map((e) => [e.art, e.name]), [["verkauf", "verkauft"], ["zufluss", "alte Auszahlung"], ["zufluss", "diesen Monat"]]);
  assert.deepEqual(alt.hinweise.map((h) => [h.art, h.name]), [["kreditende", "abgelaufen"]]); assert.deepEqual(alt.ereignisse.map((e) => [e.monat, e.art]), [["2027-01", "tilgung"]], "ein abgelaufener Kredit wird im nächsten Monat fällig");
  // Stichtag: eine Angabe von früher wird bis heute fortgeschrieben
  const s = rechne(st({ renditen: { immobilien: 10 }, werte: [{ id: "w1", art: "immobilie", name: "Haus", klasse: IMMO, wert: 100000, stand: "2025-12", verkauf: null, kosten: 0 }],
    schulden: [{ id: "k1", name: "K", heute: 100000, stand: "2025-12", ende: "2027-12", restAmEnde: 76000, rate: 0 }] }));
  nah(s.weitere, 110000, 1e-6, "ein Jahr Wertzuwachs seit dem Stichtag"); nah(s.schuldenHeute, 88000, 1e-6, "ein Jahr Tilgung seit dem Stichtag"); nah(jahr(s, 2027)[7], 0, 1e-9, "getilgt am Vertragsende");
  // Steuern mindern die Gewinne der flüssigen Töpfe, nicht die Verluste
  const brutto = rechne(st({ phasen: [], renditen: { konten: 12 } })), netto = rechne(st({ phasen: [], renditen: { konten: 12 }, steuer: 25 })), minus = rechne(st({ phasen: [], renditen: { konten: -12 }, steuer: 25 }));
  nah(jahr(brutto, 2027)[1], 120000 * 1.12, 1e-6, "ohne Steuer"); nah(jahr(netto, 2027)[1], 120000 * Math.pow(1 + (Math.pow(1.12, 1 / 12) - 1) * 0.75, 12), 1e-6, "ein Viertel jedes Monatsgewinns geht ab");
  nah(jahr(minus, 2027)[1], 120000 * 0.88, 1e-6, "Verluste bleiben, wie sie sind");
});

test("Alte Pläne (Alter statt Datum) werden so umgestellt, wie die alte Fassung gerechnet hat", () => {
  const v1 = { geburtsjahr: 1970, bisAlter: 90, reihenfolge: "anteilig", renditeAllgemein: 4, renditen: { aktien: 6 }, inflation: 2, phasen: [{ ab: 50, betrag: 3000 }, { ab: 67, betrag: 2500 }],
    einnahmen: [{ name: "Rente", ab: 67, bis: null, betrag: 1800, steigerung: 1 }, { name: "Job", ab: 50, bis: 60, betrag: 900 }], ausgaben: [{ name: "Auto", betrag: 200, bis: 70 }], ausgabenImBedarf: false,
    einmal: [{ name: "LV", alter: 66, betrag: 80000, ziele: [{ klasse: AKTIEN, anteil: 50 }] }, { name: "fällig", alter: 56, betrag: -5000 }],
    schulden: [{ name: "K", heute: 50000, ende: "2031-5", restAmEnde: 20000, rate: 300, tilgungAus: ANLEIHEN }, { name: "alt", heute: 1000, endeAlter: 60, restAmEnde: 0 }],
    werte: [{ name: "Haus", klasse: IMMO, wert: 300000, verkaufAlter: 70, kosten: 5 }, { name: "Wohnung", klasse: IMMO, wert: 100000 }, { name: "Münzen", klasse: "Gold & Rohstoffe", wert: 9000 }, { name: "Police", klasse: "Sonstiges", wert: 20000, verkaufAlter: 56 }] };
  const p = alsV2(v1, "2026-12-07");
  assert.equal(p.v, 2); assert.deepEqual(p.personen, [{ name: "", geburt: "1970-01" }]); assert.equal(p.ende, "2060-12"); assert.equal(p.beginn, "2026-12");
  assert.deepEqual(p.phasen, [{ ab: "2020-01", betrag: 3000 }, { ab: "2037-01", betrag: 2500 }]);
  assert.deepEqual(p.einnahmen.map((e) => [e.ab, e.bis]), [["2037-01", null], ["2020-01", "2030-12"]]); assert.deepEqual(p.ausgaben, [{ name: "Auto", betrag: 200, bis: "2040-12", objekt: null }]);
  assert.deepEqual(p.einmal.map((e) => e.am), ["2036-01", "2027-01"], "was im heutigen Alter fällig war, fällt in den nächsten Monat");
  assert.deepEqual(p.schulden.map((k) => [k.id, k.ende, k.stand, k.tilgungAus]), [["k1", "2031-05", "2026-12", ANLEIHEN], ["k2", "2030-01", "2026-12", undefined]]);
  assert.deepEqual(p.werte.map((w) => [w.id, w.art, w.verkauf, w.liquide]), [["w1", "immobilie", "2040-01", false], ["w2", "immobilie", null, false], ["w3", "wert", null, true], ["w4", "wert", "2027-01", false]]);
  assert.equal(alsV2(p, "2026-12-07"), p, "ein Plan der Fassung 2 bleibt, wie er ist");
  const r = rechne({ ...st(), plan: v1 }); // rechne() stellt selbst um
  assert.equal(r.plan.v, 2); assert.equal(r.endeJahr, 2060); assert.equal(r.verkaeufe.map((v) => v.monat).join(), "2027-01,2040-01");
  assert.deepEqual(r.klassenNamen, [KONTEN_KLASSE, IMMO, "Gold & Rohstoffe", "Sonstiges", ANLEIHEN, AKTIEN]);
});
