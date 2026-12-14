// Überblick: Zahlen für die erste Seite, Marken der Maßkette, Schreibweisen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ueberblick, entnahmenJahr, ergebnis, pruefe, eur, prozent, monatJahr, monat, datum, quoteText, fehlbetrag, tageZwischen, EREIGNIS_WORT } from "../public/lib/stand.js";
import { muster } from "./_muster.mjs";
import { planVorher } from "../public/lib/rechnung.js";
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
  const danach = (st.tage ?? []).filter((t) => t.d > "2026-06-30" && t.d <= "2026-12-07").reduce((s, t) => s + t.raus, 0);
  nahe(k.ist, danach + 36500 * (tageZwischen("2026-01-01", "2026-06-30") + 1) / (tageZwischen("2025-07-01", "2026-06-30") + 1), "Korrektur nur mit dem Teil in diesem Jahr");
  assert.equal(entnahmenJahr({ ...st, tage: [] }), null);
});

// Randfälle der Jahreskurve; Buchungen und Daten sind erfunden. mit(): Musterplan mit Änderung, eigenen Buchungen und eigenem Heute.
const mit = (aend = {}, tage = null, heute = null) => { const s = muster(aend); if (tage) s.tage = tage; if (heute) { s.heute = heute; s.bankdaten = heute; } return s; };
const tagNr = (iso) => tageZwischen(`${iso.slice(0, 4)}-01-01`, iso);
/** Plan bis heute und im Jahr, unabhängig nachgerechnet: je Kalendertag ab Beginn der Zählung Monatsplan × 12 / Tage im Jahr. */
function planErwartet(planMonate, startIso, heuteIso) {
  const jahr = Number(heuteIso.slice(0, 4)), tage = (jahr % 4 === 0 && jahr % 100 !== 0) || jahr % 400 === 0 ? 366 : 365;
  let soll = 0, jahresplan = 0;
  for (let d = new Date(Date.UTC(jahr, 0, 1)); d.getUTCFullYear() === jahr; d.setUTCDate(d.getUTCDate() + 1)) {
    const iso = d.toISOString().slice(0, 10), anteil = planMonate[d.getUTCMonth()] * 12 / tage;
    if (iso < startIso) continue;
    jahresplan += anteil; if (iso <= heuteIso) soll += anteil;
  }
  return { soll, jahresplan };
}

test("Entnahmen im Jahr: Randfälle", () => {
  const plan = ergebnis(muster()).planPortfolioMonat; // 3870 im Monat, im ganzen Jahr gleich
  assert.equal(entnahmenJahr({ ...muster(), tage: [] }), null, "keine Buchungen");
  // Zählbeginn im Vorjahr: gezählt ab 1. Januar, Buchungen des Vorjahres zählen nicht
  let j = entnahmenJahr(mit({}, [{ d: "2025-03-10", raus: 1000, rein: 0 }, { d: "2025-12-31", raus: 500, rein: 0 }, { d: "2026-01-01", raus: 100, rein: 0 }, { d: "2026-06-15", raus: 200, rein: 50 }]));
  assert.deepEqual([j.start, j.startTag, j.heuteTag], ["2026-01-01", 0, 340]); nahe(j.ist, 300, "Ist nur dieses Jahr");
  nahe(j.soll, plan * 12 / 365 * 341, "Soll bis heute"); nahe(j.jahresplan, plan * 12, "ganzes Jahr");
  // Schaltjahr, heute 31.12.2028: 366 Tage, Soll = Jahresplan
  j = entnahmenJahr(mit({}, [{ d: "2028-01-01", raus: 100, rein: 0 }, { d: "2028-02-29", raus: 100, rein: 0 }, { d: "2028-12-31", raus: 100, rein: 0 }], "2028-12-31T18:00:00"));
  assert.deepEqual([j.tageJahr, j.heuteTag, j.kurve.length, j.planKurve.length], [366, 365, 366, 366]); nahe(j.ist, 300, "Ist"); nahe(j.soll, j.jahresplan, "Soll = Jahresplan");
  nahe(j.jahresplan, ergebnis(mit({}, null, "2028-12-31T18:00:00")).planJahr.monate.reduce((s, x) => s + x, 0), "zwölf Monatspläne"); assert.equal(j.monate[1].wert, 100, "29. Februar im Februar");
  // heute 31.12.2026: der Dezember zählt ganz
  j = entnahmenJahr(mit({}, [{ d: "2026-12-31", raus: 100, rein: 0 }], "2026-12-31T18:00:00"));
  assert.equal(j.heuteTag, 364); nahe(j.soll, j.jahresplan, "Soll = Jahresplan"); assert.equal(j.monate[11].wert, 100);
  // Korrektur über den Jahreswechsel: Buchungen bis zu ihrem Ende zählen nicht, die Korrektur anteilig nach Tagen
  const kTage = tageZwischen("2025-07-01", "2026-06-30") + 1, korr = { ab: "2025-07-01", bis: "2026-06-30", betrag: 36500 };
  j = entnahmenJahr(mit({ korrektur: korr }, [{ d: "2025-09-01", raus: 5000, rein: 0 }, { d: "2026-03-01", raus: 650, rein: 0 }, { d: "2026-07-01", raus: 100, rein: 0 }, { d: "2026-08-01", raus: 100, rein: 20 }]));
  assert.equal(j.start, "2026-01-01"); nahe(j.ist, 36500 * 181 / kTage + 200, "Korrektur für Januar bis Juni, dazu die Buchungen danach");
  nahe(j.monate[0].wert, 36500 / kTage * 31, "Januar: 31 Tage der Korrektur"); nahe(j.monate[2].wert, 36500 / kTage * 31, "März: die Buchung in der Korrektur zählt nicht");
  // Korrektur bis in die Zukunft: Beginn der Zählung ist ihr Anfang, gezählt wird ihr Anteil bis heute
  const k2 = { ab: "2026-03-01", bis: "2026-12-31", betrag: 30600 }, k2Tage = tageZwischen("2026-03-01", "2026-12-31") + 1;
  j = entnahmenJahr(mit({ korrektur: k2 }, [{ d: "2026-02-01", raus: 999, rein: 0 }, { d: "2026-11-01", raus: 50, rein: 0 }]));
  assert.equal(j.start, "2026-03-01"); nahe(j.ist, 30600 / k2Tage * (tageZwischen("2026-03-01", "2026-12-07") + 1), "Anteil bis heute");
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

test("Entnahmen im Jahr: der Plan ändert sich im laufenden Jahr", () => {
  const p = muster().plan, phase07 = { phasen: [{ ab: null, betrag: 4200 }, { ab: "2026-07", betrag: 3600 }, { ab: "2038-04", betrag: 3600 }] };
  // Neue Phase ab Juli: bis Juni 3870 im Monat, ab Juli 3270; gezählt seit dem 5. Januar (Tag 4), heute der 7. Dezember (Tag 340)
  let st = muster(phase07), j = entnahmenJahr(st);
  assert.deepEqual(j.planMonate, [3870, 3870, 3870, 3870, 3870, 3870, 3270, 3270, 3270, 3270, 3270, 3270]);
  assert.deepEqual([j.start, j.startTag, j.heuteTag, j.planMonat], ["2026-01-05", 4, 340, 3270]);
  nahe(j.soll, 12 / 365 * (3870 * 177 + 3270 * 160), "177 Tage bis Ende Juni, 160 Tage seit Juli");
  nahe(j.jahresplan, 12 / 365 * (3870 * 177 + 3270 * 184), "dazu der Rest des Dezembers");
  nahe(j.planKurve[j.heuteTag], j.soll, "Plankurve bis heute"); nahe(j.planKurve[j.tageJahr - 1], j.jahresplan, "Plankurve im Jahr"); assert.equal(j.planKurve[3], 0, "vor Beginn der Zählung kein Plan");
  // Plan im Schnitt passt zum Soll; Abschnitte gleichen Plans für den Satz unter der Karte
  nahe(j.planSchnitt, (3870 * 177 + 3270 * 160) / 337, "Schnitt seit Beginn der Zählung (gewichtet nach Tagen)");
  assert.deepEqual(j.planAbschnitte, [{ von: 1, bis: 6, betrag: 3870 }, { von: 7, bis: 12, betrag: 3270 }]);
  assert.equal(j.status, j.ist <= j.soll ? "im_plan" : j.ist <= j.soll * 1.15 ? "leicht_ueber" : "ueber");
  // Rente ab Januar: der Plan 2026 bleibt 3870, obwohl die erste Stufe (Januar 2027) schon 3370 zeigt
  st = muster({ einnahmen: [...p.einnahmen, { name: "Rente neu", ab: "2027-01", bis: null, betrag: 500, steigerung: 1, objekt: null, person: 0 }] }); j = entnahmenJahr(st);
  assert.equal(ergebnis(st).planPortfolioMonat, 3370); assert.ok(j.planMonate.every((x) => x === 3870)); assert.equal(j.planMonat, 3870);
  nahe(j.soll, 3870 * 12 / 365 * 337, "Soll mit dem Plan dieses Jahres");
  // Kredit endet im Mai (ohne Rest): Januar bis April mit der Rate
  j = entnahmenJahr(muster({ schulden: [...p.schulden, { id: "k3", name: "Darlehen Auto", heute: 0, stand: "2026-01", ende: "2026-05", restAmEnde: 0, rate: 300 }] }));
  assert.deepEqual(j.planMonate, [4170, 4170, 4170, 4170, ...new Array(8).fill(3870)]);
  // Wohnung im Juni verkauft: ihre Miete zählt bis Juni, das Darlehen läuft wie in der Hochrechnung weiter
  st = muster({ werte: p.werte.map((w) => (w.id === "w2" ? { ...w, verkauf: "2026-06" } : w)) }); j = entnahmenJahr(st);
  assert.deepEqual(j.planMonate, [...new Array(6).fill(3870), ...new Array(6).fill(4650)]); assert.equal(ergebnis(st).planPortfolioMonat, 4650, "passt zur ersten Stufe");
  // Heute im März: die Monate danach kommen aus der Hochrechnung (Phase ab September, feste Ausgabe bis August, Kredit bis Juni)
  const t = [{ d: "2026-01-05", raus: 3000, rein: 0 }, { d: "2026-03-10", raus: 4000, rein: 0 }], heute = "2026-03-15T10:00:00";
  for (const [aend, erwartet] of [
    [{ phasen: [{ ab: null, betrag: 4200 }, { ab: "2026-09", betrag: 3600 }, { ab: "2038-04", betrag: 3600 }] }, [...new Array(8).fill(3870), 3270, 3270, 3270, 3270]],
    [{ ausgaben: [{ ...p.ausgaben[0], bis: "2026-08" }] }, [...new Array(8).fill(3870), 3230, 3230, 3230, 3230]],
    [{ schulden: [...p.schulden, { id: "k3", name: "Darlehen Auto", heute: 900, stand: "2026-03", ende: "2026-06", restAmEnde: 0, rate: 300 }] }, [...new Array(5).fill(4170), ...new Array(7).fill(3870)]],
  ]) {
    st = mit(aend, t, heute); j = entnahmenJahr(st); const r = ergebnis(st);
    assert.deepEqual(j.planMonate, erwartet); assert.equal(j.planMonat, erwartet[2], "Plan im März");
    const e = planErwartet(erwartet, j.start, j.heute); nahe(j.soll, e.soll, "Soll"); nahe(j.jahresplan, e.jahresplan, "Jahresplan"); nahe(j.ist, 7000, "Ist");
    assert.equal(r.planJahr.monate[3], r.planPortfolioMonat, "April ist die erste Stufe der Hochrechnung"); assert.equal(planVorher(r.basis, 1), r.planPortfolioMonat, "Regeln für vorher und Hochrechnung stimmen überein");
  }
  // gleicher Plan das ganze Jahr: genau wie bisher (Monatsplan gleichmäßig über das Jahr)
  j = entnahmenJahr(muster()); const r0 = ergebnis(muster());
  assert.ok(j.planMonate.every((x) => x === r0.planPortfolioMonat)); nahe(j.soll, r0.planPortfolioMonat * 12 / 365 * (j.heuteTag - j.startTag + 1), "unverändert");
  nahe(j.planSchnitt, r0.planPortfolioMonat, "Schnitt = Monatsplan"); assert.deepEqual(j.planAbschnitte, [{ von: 1, bis: 12, betrag: r0.planPortfolioMonat }]);
  // Zählung erst ab März: Abschnitte beginnen im März
  j = entnahmenJahr(mit({ korrektur: { ab: "2026-03-01", bis: "2026-12-31", betrag: 30600 } }, [{ d: "2026-11-01", raus: 50, rein: 0 }]));
  assert.deepEqual(j.planAbschnitte, [{ von: 3, bis: 12, betrag: r0.planPortfolioMonat }]);
});

test("Prüfung des Datenstands", () => {
  assert.equal(pruefe(muster()), null); assert.ok(pruefe({ v: 99 })); assert.ok(pruefe(null));
});

test("Überblick: Vermögen, Darlehen und Entnahmen im Monat", () => {
  const st = muster(), u = ueberblick(st, "2026-12-08"), r = ergebnis(st);
  assert.equal(ergebnis(st), r, "gemerkt je Datenstand");
  assert.deepEqual(Object.keys(u), ["gesamt", "schulden", "netto", "entnahmen", "tageAlt"], "nur, was die Oberfläche liest");
  assert.equal(Math.round(u.gesamt), Math.round(r.depots + r.konten + 899000)); assert.equal(u.schulden, 204000); assert.equal(u.netto, u.gesamt - 204000); assert.equal(u.tageAlt, 1);
  assert.deepEqual(Object.keys(u.entnahmen), ["ist", "plan", "seit", "rechnung", "bedarf", "einnahmen", "korrekturBis", "planAb"], "ohne das alte Monatsurteil");
  assert.equal(u.entnahmen.planAb, r.stufen[0].monat); assert.equal(u.entnahmen.planAb, "2027-01", "erste Stufe: nächster Monat");
  assert.equal(u.entnahmen.plan, r.planPortfolioMonat); assert.equal(Math.round(u.entnahmen.bedarf), 4200 + 640 + 910 + 150, "Bedarf, feste Ausgaben und Raten"); assert.equal(u.entnahmen.einnahmen, 2030);
  assert.equal(u.entnahmen.ist, r.istPortfolioMonat); assert.equal(u.entnahmen.seit, r.istSeit); assert.equal(u.entnahmen.korrekturBis, null);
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
