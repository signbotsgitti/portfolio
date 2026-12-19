// Überblick: Zahlen für die erste Seite, Marken der Maßkette, Schreibweisen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ueberblick, entnahmenJahr, ergebnis, pruefe, eur, prozent, monatJahr, monat, datum, quoteText, fehlbetrag, tageZwischen, EREIGNIS_WORT, bankdatenVon } from "../public/lib/stand.js";
import { muster } from "./_muster.mjs";
const nahe = (a, b, was) => assert.ok(Math.abs(a - b) < 1e-6, `${was}: ${a} statt ${b}`);

const flach = (t) => t.replace(/ /g, " ");

test("Schreibweisen", () => {
  assert.equal(flach(eur(1234567.4)), "1.234.567 €"); assert.equal(flach(prozent(0.085)), "8,5 %"); assert.equal(monatJahr("2031-07"), "07/2031"); assert.equal(monatJahr("2031-07-15"), "07/2031"); assert.equal(monatJahr(null), "");
  assert.equal(monat("2026-03"), "03.2026"); assert.equal(datum("2026-12-07"), "07.12.2026"); assert.equal(tageZwischen("2026-12-01", "2026-12-07"), 6);
  assert.equal(quoteText(0.8855), 89); assert.equal(quoteText(1), 100); assert.equal(quoteText(0.999), 99, "nie aufgerundet auf 100"); assert.equal(quoteText(0.0004), 1, "nie abgerundet auf 0"); assert.equal(quoteText(0), 0);
  assert.equal(fehlbetrag({ max: 1000, preis: 1.25 }), 800); assert.equal(fehlbetrag({ max: 1000, preis: 1.25 }, false), 1000); assert.equal(fehlbetrag({ max: 1000 }), 1000);
  assert.deepEqual(Object.keys(EREIGNIS_WORT), ["tilgung", "anschluss", "zwischen", "abloesung", "zufluss", "abfluss"]);
});

test("Entnahmen im Jahr: Ist, Plan bis heute und Kurve", () => {
  const st = muster(), j = entnahmenJahr(st), r = ergebnis(st);
  const imJahr = (st.tage ?? []).filter((t) => t.d >= j.start && t.d <= j.heute);
  assert.equal(j.jahr, 2026); assert.equal(j.heute, "2026-12-07"); assert.equal(j.tageJahr, 365);
  nahe(j.ist, imJahr.reduce((s, t) => s + t.raus, 0), "brutto: alle Abflüsse des Jahres");
  nahe(j.kurve[j.kurve.length - 1], j.ist, "Kurve endet beim Ist"); assert.equal(j.kurve.length, j.heuteTag + 1);
  nahe(j.soll, r.planPortfolioMonat * 12 / 365 * (j.heuteTag - j.startTag + 1), "Plan anteilig bis heute");
  if (j.startTag === 0) nahe(j.jahresplan, r.planPortfolioMonat * 12, "ganzes Jahr: zwölf Monatspläne");
  nahe(j.monate.reduce((s, m) => s + (m.wert ?? 0), 0), j.ist, "Monate ergeben das Jahr"); assert.equal(j.monate[11].wert !== null, true); assert.equal(j.monate.length, 12);
  assert.equal(j.status, j.ist <= j.soll ? "im_plan" : j.ist <= j.soll * 1.15 ? "leicht_ueber" : "ueber");
  const netto = entnahmenJahr(muster({ istRechnung: "netto" }));
  nahe(netto.ist, imJahr.reduce((s, t) => s + t.raus - t.rein, 0), "netto: Zuflüsse abgezogen");
  const k = entnahmenJahr(muster({ korrektur: { ab: "2025-07-01", bis: "2026-06-30", betrag: 36500 } }));
  nahe(k.ist, j.ist, "ein alter Handeintrag im Plan zählt nicht mehr");
  assert.equal(entnahmenJahr({ ...st, tage: [] }), null);
});

// Randfälle der Jahreskurve; Buchungen und Daten sind erfunden. mit(): Musterplan mit Änderung, eigenen Buchungen und eigenem Heute.
const mit = (aend = {}, tage = null, heute = null) => { const s = muster(aend); if (tage) s.tage = tage; if (heute) { s.heute = heute; s.bankdaten = heute; } return s; };
const tagNr = (iso) => tageZwischen(`${iso.slice(0, 4)}-01-01`, iso);

test("Entnahmen im Jahr: Randfälle", () => {
  const plan = ergebnis(muster()).planPortfolioMonat; // 3870 im Monat, im ganzen Jahr gleich
  assert.equal(entnahmenJahr({ ...muster(), tage: [] }), null, "keine Buchungen");
  // Zählbeginn im Vorjahr: gezählt ab 1. Januar, Buchungen des Vorjahres zählen nicht
  let j = entnahmenJahr(mit({}, [{ d: "2025-03-10", raus: 1000, rein: 0 }, { d: "2025-12-31", raus: 500, rein: 0 }, { d: "2026-01-01", raus: 100, rein: 0 }, { d: "2026-06-15", raus: 200, rein: 50 }]));
  assert.deepEqual([j.start, j.startTag, j.heuteTag], ["2026-01-01", 0, 340]); nahe(j.ist, 300, "Ist nur dieses Jahr");
  nahe(j.soll, plan * 12 / 365 * 341, "Soll bis heute"); nahe(j.jahresplan, plan * 12, "ganzes Jahr");
  // Schaltjahr, heute 31.12.2028: 366 Tage, Soll = Jahresplan
  j = entnahmenJahr(mit({}, [{ d: "2028-01-01", raus: 100, rein: 0 }, { d: "2028-02-29", raus: 100, rein: 0 }, { d: "2028-12-31", raus: 100, rein: 0 }], "2028-12-31T18:00:00"));
  assert.deepEqual([j.tageJahr, j.heuteTag, j.kurve.length], [366, 365, 366]); nahe(j.ist, 300, "Ist"); nahe(j.soll, j.jahresplan, "Soll = Jahresplan");
  nahe(j.jahresplan, j.planMonat * 12, "zwölf Monatspläne"); assert.equal(j.monate[1].wert, 100, "29. Februar im Februar");
  // heute 31.12.2026: der Dezember zählt ganz
  j = entnahmenJahr(mit({}, [{ d: "2026-12-31", raus: 100, rein: 0 }], "2026-12-31T18:00:00"));
  assert.equal(j.heuteTag, 364); nahe(j.soll, j.jahresplan, "Soll = Jahresplan"); assert.equal(j.monate[11].wert, 100);
  // Zählung erst ab März (erste Buchung): der Plan zählt ab da
  j = entnahmenJahr(mit({}, [{ d: "2026-03-01", raus: 0, rein: 0 }, { d: "2026-11-01", raus: 50, rein: 0 }]));
  assert.equal(j.start, "2026-03-01"); nahe(j.ist, 50, "Ist");
  nahe(j.soll, plan * 12 / 365 * (j.heuteTag - j.startTag + 1), "Plan erst ab Beginn der Zählung"); nahe(j.jahresplan, plan * 12 / 365 * (365 - j.startTag), "Plan im Jahr ab Beginn");
  // Plan 0: mit Entnahme „über Plan“, ohne Entnahme „im Plan“; nirgends NaN
  j = entnahmenJahr(mit({ phasen: [{ ab: null, betrag: 0 }], ausgaben: [] }, [{ d: "2026-05-01", raus: 100, rein: 0 }]));
  assert.deepEqual([j.planMonat, j.soll, j.jahresplan, j.status], [0, 0, 0, "ueber"]); assert.ok([j.frei, j.differenz].every(Number.isFinite));
  j = entnahmenJahr(mit({ phasen: [{ ab: null, betrag: 0 }], ausgaben: [] }, [{ d: "2026-05-01", raus: 0, rein: 100 }]));
  assert.deepEqual([j.ist, j.soll, j.status], [0, 0, "im_plan"]);
  // Zählung seit gestern: noch kein Urteil
  j = entnahmenJahr(mit({}, [{ d: "2026-12-06", raus: 10, rein: 0 }, { d: "2026-12-07", raus: 10, rein: 0 }]));
  assert.deepEqual([j.start, j.startTag, j.status], ["2026-12-06", tagNr("2026-12-06"), "offen"]);
  // Buchung nach heute: zählt im Jahr nicht (die Rechnung im Monat nimmt sie mit; siehe Bericht)
  j = entnahmenJahr(mit({}, [{ d: "2026-06-01", raus: 100, rein: 0 }, { d: "2026-12-20", raus: 5000, rein: 0 }]));
  nahe(j.ist, 100, "nur bis heute"); assert.equal(j.kurve.length, j.heuteTag + 1);
  // netto, mehr zurück als entnommen: Ist negativ, im Plan
  j = entnahmenJahr(mit({ istRechnung: "netto" }, [{ d: "2026-02-01", raus: 100, rein: 0 }, { d: "2026-03-01", raus: 0, rein: 500 }]));
  assert.deepEqual([j.ist, j.kurve[j.kurve.length - 1], j.status, j.brutto], [-400, -400, "im_plan", false]);
});

test("Entnahmen im Jahr: ein Stand – gerechnet mit dem eingestellten Monatsplan", () => {
  const p = muster().plan;
  // Neue Phase ab Juli: das Jahr rechnet mit dem Plan, der jetzt gilt (wie „jetzt“ in den Einstellungen), nicht Monat für Monat
  let st = muster({ phasen: [{ ab: null, betrag: 4200 }, { ab: "2026-07", betrag: 3600 }, { ab: "2038-04", betrag: 3600 }] }), j = entnahmenJahr(st), r = ergebnis(st);
  assert.deepEqual([j.start, j.startTag, j.heuteTag], ["2026-01-05", 4, 340]); assert.equal(j.planMonat, r.planPortfolioMonat); assert.equal(j.planMonat, 3270);
  nahe(j.soll, 3270 * 12 / 365 * 337, "Plan bis heute: Monatsplan × 12 / 365 je Tag seit Beginn der Zählung");
  nahe(j.jahresplan, 3270 * 12 / 365 * 361, "Plan im Jahr ab Beginn der Zählung"); nahe(j.frei, j.soll - j.ist, "Noch frei = Plan bis heute − Entnommen"); nahe(j.differenz, -j.frei, "Differenz");
  for (const x of ["planMonate", "planKurve", "planSchnitt", "planAbschnitte", "korrektur"]) assert.equal(x in j, false, `kein ${x} mehr`);
  // Ändert sich der Plan, ändert sich der Stand im Jahr sofort mit: höherer Monatsplan, mehr Luft
  const hoeher = entnahmenJahr(muster({ phasen: [{ ab: null, betrag: 4700 }, { ab: "2038-04", betrag: 3600 }] })), basis = entnahmenJahr(muster());
  nahe(hoeher.planMonat - basis.planMonat, 500, "500 € mehr im Monat"); nahe(hoeher.soll - basis.soll, 500 * 12 / 365 * 337, "mehr Plan bis heute"); nahe(hoeher.ist, basis.ist, "Entnommen bleibt");
  // Rente ab Januar: der Plan ist schon die erste Stufe (3370), auch für dieses Jahr
  st = muster({ einnahmen: [...p.einnahmen, { name: "Rente neu", ab: "2027-01", bis: null, betrag: 500, steigerung: 1, objekt: null, person: 0 }] }); j = entnahmenJahr(st);
  assert.equal(ergebnis(st).planPortfolioMonat, 3370); assert.equal(j.planMonat, 3370);
  // Buchungen nach dem Tag des Datenstands zählen, wenn sie aus dem Bank-Hub kommen (tageBis), und nur bis dahin
  const t = [{ d: "2026-01-01", raus: 0, rein: 0 }, { d: "2026-06-01", raus: 100, rein: 0 }, { d: "2026-12-10", raus: 200, rein: 0 }, { d: "2026-12-20", raus: 900, rein: 0 }];
  j = entnahmenJahr(mit({}, t)); nahe(j.ist, 100, "ohne Abruf: bis zum Datenstand (7.12.)");
  st = { ...mit({}, t), tageBis: "2026-12-14" }; j = entnahmenJahr(st); r = ergebnis(st);
  nahe(j.ist, 300, "bis zum Abruf (14.12.)"); assert.deepEqual([j.heute, j.heuteTag, r.istBis], ["2026-12-14", 347, "2026-12-14"]);
  nahe(j.soll, j.planMonat * 12 / 365 * 348, "Plan bis zum Abruf"); nahe(r.istMonate, 348 / 30.4375, "Schnitt im Monat bis zum Abruf");
  assert.equal(r.heute.slice(0, 10), "2026-12-07", "die Hochrechnung bleibt beim Datenstand");
  assert.equal(ergebnis({ ...mit({}, t), tageBis: "2026-12-01" }).istBis, "2026-12-07", "ein älterer Abruf verkürzt nichts");
});

test("Prüfung des Datenstands", () => {
  assert.equal(pruefe(muster()), null); assert.ok(pruefe({ v: 99 })); assert.ok(pruefe(null));
});

test("Überblick: Vermögen, Darlehen und Entnahmen im Monat", () => {
  const st = muster(), u = ueberblick(st, "2026-12-08"), r = ergebnis(st);
  assert.equal(ergebnis(st), r, "gemerkt je Datenstand");
  assert.deepEqual(Object.keys(u), ["gesamt", "schulden", "netto", "entnahmen", "tageAlt"], "nur, was die Oberfläche liest");
  assert.equal(Math.round(u.gesamt), Math.round(r.depots + r.konten + 899000)); assert.equal(u.schulden, 204000); assert.equal(u.netto, u.gesamt - 204000); assert.equal(u.tageAlt, 1);
  assert.deepEqual(Object.keys(u.entnahmen), ["ist", "plan", "seit", "rechnung", "bedarf", "einnahmen"], "ohne das alte Monatsurteil und ohne Handeintrag");
  assert.equal(u.entnahmen.plan, r.planPortfolioMonat); assert.equal(Math.round(u.entnahmen.bedarf), 4200 + 640 + 910 + 150, "Bedarf, feste Ausgaben und Raten"); assert.equal(u.entnahmen.einnahmen, 2030);
  assert.equal(u.entnahmen.ist, r.istPortfolioMonat); assert.equal(u.entnahmen.seit, r.istSeit);
});

// Was die Maßkette im Überblick zeigte, steht jetzt nur noch in der Rechnung; die Werte dort bleiben geprüft.
test("Reichweite mit Lücke, aufgebraucht und ohne Lücke; Ereignisse im Plan", () => {
  const r = ergebnis(muster());
  assert.deepEqual([r.jahrHeute, r.endeJahr, r.aufgebrauchtAb], [2026, 2066, null]); assert.ok(r.luecken.length > 0 && r.lueckeAb === r.luecken[0].von);
  const l = r.luecken[0]; assert.ok(l.preis > 1); assert.ok(fehlbetrag(l) < l.max, "Fehlbetrag in heutiger Kaufkraft kleiner");
  const zaehl = (art) => r.ereignisse.filter((x) => x.art === art).length;
  assert.deepEqual(["tilgung", "anschluss", "zwischen", "zufluss", "abfluss"].map(zaehl), [2, 1, 1, 1, 1]);
  assert.equal(Math.min(...r.ereignisse.map((x) => x.jahr)), 2029); assert.ok(r.ereignisse.some((x) => x.art === "verkauf") || r.verkaeufe.length > 0, "ein Verkauf im Plan");
  const leer = ergebnis(muster({ phasen: [{ ab: null, betrag: 9000 }] }));
  assert.match(leer.aufgebrauchtAb, /^20\d\d-\d\d$/);
  const gut = ergebnis(muster({ phasen: [{ ab: null, betrag: 2000 }] }));
  assert.deepEqual([gut.aufgebrauchtAb, gut.lueckeAb, gut.luecken.length], [null, null, 0]);
  const zwei = ergebnis(muster({ einmal: [{ name: "Dach", am: "2029-05", betrag: -26000 }], schulden: [], werte: muster().plan.werte.filter((w) => w.art !== "auszahlung") }));
  assert.deepEqual(zwei.ereignisse.map((x) => [x.art, x.name, x.monat, x.betrag]), [["abfluss", "Dach", "2029-05", 26000]]);
});

test("Bankdaten der Kopfzeile: jüngster Kontostand aus dem Bank-Hub, sonst der Datenstand vom Surface", () => {
  const surface = { bankdaten: "2026-12-07T21:37:05", konten: [{ nr: "…0001", saldoDatum: "2026-12-07 18:00:00", quelle: "surface" }] };
  assert.equal(bankdatenVon(surface), "2026-12-07 21:37:05", "nur Surface");
  const mitHub = { ...surface, konten: [...surface.konten, { nr: "…0002", saldoDatum: "2026-12-09 05:23:41", quelle: "bankhub" }, { nr: "…0003", saldoDatum: "2026-12-08 05:23:00", quelle: "bankhub" }] };
  assert.equal(bankdatenVon(mitHub), "2026-12-09 05:23:41", "jüngster Abruf im Hub");
  assert.equal(bankdatenVon({ ...mitHub, bankdaten: "2026-12-09T18:30:00" }), "2026-12-09 18:30:00", "Surface jünger als der Hub");
  assert.equal(bankdatenVon({ erstellt: "2026-12-10T08:00:00", konten: [{ quelle: "bankhub", saldoDatum: null }] }), "2026-12-10 08:00:00", "Hub-Konto ohne Kontostand zählt nicht");
  assert.equal(bankdatenVon(null), "");
});
