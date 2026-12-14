// Einstellungen: Formular hin und zurück, Prüfungen, Umstellung alter Pläne, Planstände.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fuegeVersicherungenEin, leereVersicherung } from "../public/lib/plan.js";
import { formAusPlan, planAusForm, gleich, ausSpeicher, fuerSpeicher, ausStand, ordne, rechnetUm, ORDNUNG, wirksam, mitStand, vorhersage, leseMonat, leseZahl, leseTag, zeigeTag, alterIn, zeigeMonat, MAX_STAENDE } from "../public/lib/plan.js";
import { rechne, alsV2 } from "../public/lib/rechnung.js";
import { muster, musterPlan, planV08, AKTIEN, ANLEIHEN, IMMO } from "./_muster.mjs";

const HEUTE = "2026-12-07";
const hin = (plan, aendere = (f) => f, alt = plan) => planAusForm(aendere(formAusPlan(plan)), HEUTE, alt);

test("Eingaben lesen: Zahlen, Monate, Alter", () => {
  assert.equal(leseZahl("10.000"), 10000); assert.equal(leseZahl("1.234,5"), 1234.5); assert.equal(leseZahl("5.5"), 5.5); assert.equal(leseZahl("abc"), null);
  assert.equal(leseMonat("07/2028"), "2028-07"); assert.equal(leseMonat("7.2028"), "2028-07"); assert.equal(leseMonat("2028-7"), "2028-07"); assert.equal(leseMonat("2028"), "2028-01");
  assert.equal(leseMonat("13/2028"), null); assert.equal(leseMonat("03/1969"), null, "vor 1990 nur mit eigener Untergrenze"); assert.equal(leseMonat("03/1969", 1900), "1969-03");
  assert.equal(zeigeMonat("2031-07"), "07/2031"); assert.equal(zeigeMonat(null), "");
  assert.equal(leseMonat("2028-"), null, "nur das Jahr gewählt"); assert.equal(leseMonat("-03"), null, "nur der Monat gewählt");
  assert.equal(leseTag("07.12.2026"), "2026-12-07"); assert.equal(leseTag("7.1.2026"), "2026-01-07"); assert.equal(leseTag("2026-12-07"), "2026-12-07"); assert.equal(leseTag("31.02.2026"), null); assert.equal(leseTag("12/2026"), null);
  assert.equal(leseTag("07122026"), "2026-12-07", "nur Ziffern"); assert.equal(leseTag("7,1,2026"), "2026-01-07"); assert.equal(leseTag("7/1/2026"), "2026-01-07"); assert.equal(leseTag("7 1 2026"), "2026-01-07"); assert.equal(leseTag("7122026"), null);
  assert.equal(zeigeTag("2026-01-07"), "07.01.2026"); assert.equal(zeigeTag(null), "");
  assert.equal(alterIn("1969-03", "2026-12"), 57); assert.equal(alterIn("1969-03", "2027-02"), 57); assert.equal(alterIn("1969-03", "2027-03"), 58); assert.equal(alterIn(null, "2027-03"), null);
});

test("Formular: Kredite und Mieten stehen bei ihrer Immobilie, hin und zurück ändert nichts", () => {
  const plan = musterPlan(), f = formAusPlan(plan);
  assert.deepEqual(f.immobilien.map((w) => [w.name, w.mieten.map((m) => m.name), w.kredite.map((k) => k.name)]), [["Haus Musterweg", ["Miete Haus"], ["Darlehen Haus"]], ["Wohnung Beispielstraße", ["Miete Wohnung"], ["Darlehen Wohnung"]]]);
  assert.deepEqual(f.einnahmen, []); assert.deepEqual(f.renten.map((e) => [e.name, e.person]), [["Rente Max", "0"], ["Rente Erika", "1"]]); assert.deepEqual(f.kredite, []);
  assert.deepEqual(f.versicherungen.map((w) => [w.name, w.beitrag, w.tilgt, w.zins, w.auszahlung, w.verkauf]), [["Police Muster", "", "k2", "4,5", "66.000", "2038-09"], ["Krankenversicherung", "640", "", "", "", ""]]);
  assert.deepEqual(f.ausgaben, [], "der Beitrag steht bei den Versicherungen");
  assert.deepEqual(f.werte.map((w) => [w.name, w.liquide]), [["Oldtimer", "nein"]]);
  assert.equal(f.immobilien[0].kredite[0].amEnde, "anschluss"); assert.deepEqual(f.einmal.map((e) => [e.art, e.betrag]), [["abfluss", "26.000"], ["zufluss", "40.000"]]);
  const { plan: zurueck, fehler } = hin(plan);
  assert.ok(!("lueckenOk" in f) && !("ueberbrueckung" in f) && !("ausgabenImBedarf" in f), "Überbrückung und „enthalten oder dazu“ sind keine Einstellungen mehr");
  assert.deepEqual(fehler, []); assert.ok(gleich(zurueck, plan), "inhaltlich gleich");
  assert.deepEqual([zurueck.ordnung, zurueck.lueckenOk, zurueck.ausgabenImBedarf, zurueck.ueberbrueckung], [ORDNUNG, false, false, 5], "der Zins für einen Fehlbetrag bleibt, wie er gespeichert war");
  assert.deepEqual(zurueck.werte.map((w) => [w.id, w.art, w.stand]).sort(), plan.werte.map((w) => [w.id, w.art, w.stand]).sort(), "Kennungen und Stichtage bleiben");
  assert.deepEqual(zurueck.schulden.map((k) => [k.id, k.objekt]).sort(), [["k1", "w1"], ["k2", "w2"]]);
  assert.deepEqual(zurueck.einnahmen.filter((e) => e.objekt).map((e) => [e.name, e.objekt]).sort(), [["Miete Haus", "w1"], ["Miete Wohnung", "w2"]]);
  // dieselbe Rechnung vor und nach dem Weg durch das Formular
  const a = rechne(muster()), b = rechne({ ...muster(), plan: zurueck });
  assert.deepEqual(b.jahre.map((z) => Math.round(z[1])), a.jahre.map((z) => Math.round(z[1])));
});

test("Formular: geänderte Werte gelten ab heute, unveränderte behalten ihren Stichtag", () => {
  const alt = musterPlan(); alt.werte[0].stand = "2025-06"; alt.schulden[0].stand = "2025-06";
  const gleichGeblieben = hin(alt).plan;
  assert.equal(gleichGeblieben.werte.find((w) => w.id === "w1").stand, "2025-06"); assert.equal(gleichGeblieben.schulden.find((k) => k.id === "k1").stand, "2025-06");
  const neu = hin(alt, (f) => { f.immobilien[0].wert = "540.000"; f.immobilien[0].kredite[0].heute = "138.000"; return f; }).plan;
  assert.equal(neu.werte.find((w) => w.id === "w1").stand, "2026-12"); assert.equal(neu.schulden.find((k) => k.id === "k1").stand, "2026-12");
  assert.ok(!gleich(neu, alt));
});

test("Formular: freie Kredite und Einnahmen lassen sich einer Immobilie zuordnen", () => {
  const plan = musterPlan(); plan.schulden[1].objekt = null; plan.einnahmen[1].objekt = null;
  const f = formAusPlan(plan);
  assert.deepEqual(f.kredite.map((k) => [k.name, k.objekt]), [["Darlehen Wohnung", ""]]); assert.ok(f.einnahmen.some((e) => e.name === "Miete Wohnung"));
  f.kredite[0].objekt = "w2"; f.einnahmen.find((e) => e.name === "Miete Wohnung").objekt = "w2";
  const { plan: neu, fehler } = planAusForm(f, HEUTE, plan);
  assert.deepEqual(fehler, []); assert.equal(neu.schulden.find((k) => k.name === "Darlehen Wohnung").objekt, "w2"); assert.equal(neu.einnahmen.find((e) => e.name === "Miete Wohnung").objekt, "w2");
  assert.ok(gleich(neu, musterPlan()), "danach wie der Plan mit Verknüpfung");
  const f2 = formAusPlan(neu); assert.deepEqual(f2.kredite, []); assert.deepEqual(f2.immobilien[1].kredite.map((k) => k.name), ["Darlehen Wohnung"]);
  f.kredite[0].objekt = "gibtsnicht"; assert.equal(planAusForm(f, HEUTE, plan).plan.schulden.find((k) => k.name === "Darlehen Wohnung").objekt, null, "unbekannte Kennung: keine Zuordnung");
});

test("Formular: neue Zeilen bekommen Kennungen, leere Zeilen fallen weg", () => {
  const { plan, fehler } = hin(musterPlan(), (f) => {
    f.immobilien.push({ id: "", name: "Garage", wert: "25.000", verkauf: "", kosten: "", ziele: [], mieten: [{ name: "", betrag: "80", ab: "", bis: "", steigerung: "" }, { name: "", betrag: "", ab: "", bis: "", steigerung: "" }], kredite: [{ id: "", name: "", heute: "", ende: "", restAmEnde: "", rate: "" }] });
    f.kredite.push({ id: "", name: "Privatkredit", heute: "5.000", ende: "06/2028", restAmEnde: "", rate: "200", amEnde: "" });
    f.phasen.push({ ab: "", betrag: "" }); return f;
  });
  assert.deepEqual(fehler, []);
  const garage = plan.werte.find((w) => w.name === "Garage"), privat = plan.schulden.find((k) => k.name === "Privatkredit");
  assert.ok(garage.id && !["w1", "w2", "w3", "w4"].includes(garage.id)); assert.ok(privat.id && !["k1", "k2"].includes(privat.id)); assert.equal(privat.ende, "2028-06"); assert.equal(privat.objekt, null);
  assert.deepEqual(plan.einnahmen.filter((e) => e.objekt === garage.id).map((e) => [e.name, e.betrag]), [["Miete", 80]]); assert.equal(plan.schulden.length, 3); assert.equal(plan.phasen.length, 2);
});

test("Prüfungen: fertige Sätze, mit Fehlern wird nicht gespeichert", () => {
  const f1 = (aendere) => hin(musterPlan(), aendere).fehler;
  assert.deepEqual(f1((f) => { f.personen = [{ name: "", geburt: "" }]; return f; }), ["Haushalt, Person 1, geboren: Monat und Jahr wählen."]);
  assert.deepEqual(f1((f) => { f.personen[0].geburt = "1969-"; return f; }), ["Haushalt, Person 1, geboren: Monat und Jahr wählen."], "nur das Jahr gewählt");
  assert.ok(f1((f) => { f.personen[0].geburt = "2030-01"; return f; }).includes("Haushalt: Ein Geburtsmonat liegt in der Zukunft."));
  assert.ok(f1((f) => { f.ende = "2026-12"; return f; }).includes("Haushalt, Ende der Rechnung: Der Monat muss in der Zukunft liegen."));
  assert.ok(f1((f) => { f.versicherungen[0].zins = ""; return f; })[0].includes("Für die Zwischenfinanzierung fehlt der Zins"));
  assert.ok(f1((f) => { f.versicherungen[0].verkauf = "2037-06"; return f; })[0].includes("Zins und Tilgung gelten nur, wenn die Auszahlung nach dem Vertragsende"), "im selben Monat braucht es keine Zwischenfinanzierung");
  assert.deepEqual(f1((f) => { f.versicherungen[0].verkauf = "2037-06"; f.versicherungen[0].zins = ""; f.versicherungen[0].tilgung = ""; return f; }), []);
  assert.ok(f1((f) => { f.versicherungen.push({ ...f.versicherungen[0], id: "", name: "Zweite Police" }); return f; }).includes("Versicherungen: Ein Kredit kann nur von einer Auszahlung getilgt werden."));
  assert.ok(f1((f) => { f.versicherungen[0].tilgt = "k1"; return f; })[0].includes("hat schon eine Anschlussfinanzierung"));
  assert.equal(f1((f) => { f.versicherungen[0].verkauf = "-09"; return f; })[0], "Versicherung „Police Muster“, Auszahlung im Monat: Monat und Jahr wählen.", "nur der Monat gewählt");
  assert.deepEqual(f1((f) => { f.versicherungen[1].beitrag = ""; return f; }), ["Versicherung „Krankenversicherung“: Beitrag eintragen."]);
  assert.deepEqual(f1((f) => { f.versicherungen[0].beitragBis = "2030-01"; return f; }), ["Versicherung „Police Muster“: „Beitrag bis“ ohne Beitrag."]);
  assert.ok(f1((f) => { f.immobilien[0].ziele = [{ klasse: AKTIEN, anteil: "70" }, { klasse: ANLEIHEN, anteil: "40" }]; return f; })[0].includes("mehr als 100 %"));
  assert.ok(f1((f) => { f.immobilien[1].ziele = [{ klasse: AKTIEN, anteil: "50" }]; return f; })[0].includes("braucht einen Monat für den Verkauf"));
  assert.ok(f1((f) => { f.immobilien[0].kredite[0].restAmEnde = "150.000"; return f; })[0].includes("Restschuld am Ende ist höher"));
  assert.ok(f1((f) => { f.immobilien[0].kredite[0].zins = ""; return f; })[0].includes("fehlt der Zins"));
  assert.ok(f1((f) => { f.phasen.push({ ab: "2038-04", betrag: "100" }); return f; }).includes("Ziele: Jeder Monat darf nur einmal vorkommen (eine Stufe ohne Monat gilt ab sofort)."));
  assert.ok(f1((f) => { f.einmal[0].am = ""; return f; })[0].includes("Monat und Jahr"));
  assert.ok(f1((f) => { f.steuer = "80"; return f; })[0].startsWith("Steuern auf Erträge"));
});

test("Umstellung: ein Plan der Fassung 0.8 wird zu Monat und Jahr", () => {
  const p = ausSpeicher(planV08(), HEUTE);
  assert.equal(p.v, 2); assert.deepEqual(p.personen, [{ name: "", geburt: "1969-01" }]); assert.equal(p.ende, "2064-12"); assert.equal(p.beginn, "2026-12");
  assert.deepEqual(p.phasen, [{ ab: "2019-01", betrag: 4700 }, { ab: "2036-01", betrag: 3700 }], "die feste Ausgabe von 300 € steckt nicht mehr im Betrag, sie kommt dazu");
  assert.deepEqual(p.einnahmen.map((e) => [e.name, e.ab, e.bis, e.objekt, e.art]), [["Miete", "2019-01", null, null, "einkunft"], ["Rente", "2036-01", null, null, "rente"], ["Lohn", "2019-01", "2029-12", null, "einkunft"]]);
  assert.deepEqual(p.ausgaben, [{ name: "Versicherung", betrag: 300, bis: "2039-12", objekt: null, art: "versicherung" }]);
  assert.deepEqual(p.einmal.map((e) => [e.name, e.am]), [["Dach", "2029-01"], ["Erbe", "2032-01"], ["Schon vorbei", "2027-01"]], "was im heutigen Alter oder früher fällig war, fällt in den nächsten Monat");
  assert.deepEqual(p.schulden.map((k) => [k.id, k.ende, k.objekt, k.tilgungAus ?? null, k.anschluss?.abloesung ?? null]), [["k1", "2032-03", null, null, "2040-01"], ["k2", "2035-06", null, AKTIEN, null]]);
  assert.deepEqual(p.werte.map((w) => [w.id, w.art, w.verkauf, w.liquide]), [["w1", "immobilie", "2050-01", false], ["w2", "auszahlung", "2034-01", false], ["w3", "wert", null, true]], "die Police mit Verkaufsmonat steht jetzt bei den Versicherungen");
  assert.equal(p.ordnung, ORDNUNG);
  assert.deepEqual(p.klassen, { XX0000000003: ANLEIHEN }); assert.deepEqual(p.namen, { "depot:…0004": "Hauptdepot" }); assert.equal("korrektur" in p, false, "den Handeintrag gibt es nicht mehr");
  assert.equal(p.schwankungen.aktien, 18); assert.equal(p.inflation, 2); assert.equal(p.istRechnung, "netto"); assert.equal(p.ausgabenImBedarf, false);
  // der umgestellte Plan geht fehlerfrei durch das Formular und rechnet
  const { plan, fehler } = planAusForm(formAusPlan(p), HEUTE, p);
  assert.deepEqual(fehler, []); assert.ok(gleich(plan, p));
  const r = rechne(wirksam(muster(), plan)); assert.equal(r.ende, "2064-12"); assert.equal(r.jahre.length, 39);
});

test("Einordnung in die Themen: nach dem Namen, ohne die Rechnung zu ändern, und nur einmal", () => {
  const alt = musterPlan(); delete alt.ordnung;
  for (const e of alt.einnahmen) delete e.art; for (const a of alt.ausgaben) delete a.art;
  alt.einnahmen.push({ name: "Gehalt", ab: null, bis: "2030-12", betrag: 2500, steigerung: null, objekt: null, person: 0 });
  alt.ausgaben.push({ name: "Verein", betrag: 40, bis: null, objekt: null }, { name: "LV2 Erika", betrag: 90, bis: "2035-12", objekt: null });
  alt.einmal.push({ name: "LV Muster Erika", am: "2036-07", betrag: 52000, ziele: [{ klasse: ANLEIHEN, anteil: 40 }] }, { name: "Versicherung erstattet", am: "2026-12", betrag: 900 });
  alt.werte.push({ id: "w5", art: "wert", name: "Rentenversicherung Max", klasse: "Sonstiges", wert: 15000, stand: "2026-12", verkauf: "2034-01", kosten: 0, liquide: false },
    { id: "w6", art: "wert", name: "LV ohne Termin", klasse: "Sonstiges", wert: 9000, stand: "2026-12", verkauf: null, kosten: 0, liquide: false });
  const neu = ordne(alt, HEUTE);
  assert.equal(neu.ordnung, ORDNUNG); assert.equal(rechnetUm(alt), false, "die festen Ausgaben kamen schon dazu: keine Beträge ändern sich");
  assert.deepEqual(neu.einnahmen.map((e) => [e.name, e.art ?? null]), [["Miete Haus", null], ["Miete Wohnung", null], ["Rente Max", "rente"], ["Rente Erika", "rente"], ["Gehalt", "einkunft"]], "Mieten an einer Immobilie bleiben, was sie sind");
  assert.deepEqual(neu.ausgaben.map((a) => [a.name, a.art]), [["Krankenversicherung", "versicherung"], ["Verein", "ausgabe"], ["LV2 Erika", "versicherung"]]);
  assert.deepEqual(neu.einmal.map((e) => e.name), ["Dach", "Erbe", "Versicherung erstattet"], "nur künftige Einnahmen werden zur Auszahlung");
  const lv = neu.werte.find((w) => w.name === "LV Muster Erika");
  assert.deepEqual({ ...lv, id: null }, { id: null, art: "auszahlung", name: "LV Muster Erika", klasse: "Sonstiges", wert: 0, stand: "2026-12", verkauf: "2036-07", kosten: 0, liquide: false, auszahlung: 52000, ziele: [{ klasse: ANLEIHEN, anteil: 40 }] });
  assert.ok(lv.id && !alt.werte.some((w) => w.id === lv.id), "eigene Kennung");
  assert.deepEqual(neu.werte.map((w) => [w.name, w.art]).filter(([n]) => /Rentenvers|ohne Termin|Oldtimer/.test(n)), [["Oldtimer", "wert"], ["Rentenversicherung Max", "auszahlung"], ["LV ohne Termin", "wert"]]);
  // dieselbe Hochrechnung vorher und nachher, Monat für Monat das gleiche Vermögen am Jahresende
  const a = rechne({ ...muster(), plan: alt }), b = rechne({ ...muster(), plan: neu });
  assert.deepEqual(b.jahre.map((z) => z.map((x) => Math.round(x * 100) / 100)), a.jahre.map((z) => z.map((x) => Math.round(x * 100) / 100)));
  assert.equal(b.lueckeAb, a.lueckeAb); assert.equal(b.aufgebrauchtAb, a.aufgebrauchtAb);
  // geordnet bleibt geordnet: ein zweites Mal ändert nichts, auch nicht, was jemand in den Einstellungen umgehängt hat
  assert.deepEqual(ordne(neu, HEUTE), neu);
  const umgehaengt = { ...neu, einnahmen: neu.einnahmen.map((e) => (e.name === "Rente Max" ? { ...e, art: "einkunft" } : e)) };
  assert.equal(ordne(umgehaengt, HEUTE).einnahmen.find((e) => e.name === "Rente Max").art, "einkunft");
  // und geht fehlerfrei durch das Formular
  const f = formAusPlan(neu), { plan, fehler } = planAusForm(f, HEUTE, neu);
  assert.deepEqual(fehler, []); assert.ok(gleich(plan, neu));
  assert.deepEqual(f.einnahmen.map((e) => e.name), ["Gehalt"]); assert.deepEqual(f.ausgaben.map((e) => e.name), ["Verein"]);
  assert.deepEqual(f.versicherungen.map((v) => [v.name, v.beitrag, v.auszahlung, v.verkauf]), [["Police Muster", "", "66.000", "2038-09"], ["Rentenversicherung Max", "", "", "2034-01"], ["LV Muster Erika", "", "52.000", "2036-07"], ["Krankenversicherung", "640", "", ""], ["LV2 Erika", "90", "", ""]]);
});

test("Fixe Ausgaben und Geld zum Leben: der Betrag der Stufen wird um die festen Ausgaben gekürzt, die bisher darin steckten", () => {
  // bisher „enthalten“: 4.200 € samt 640 € Krankenversicherung und 60 € Verein
  const alt = musterPlan({ ordnung: 2, ausgabenImBedarf: true, lueckenOk: true, ausgaben: [{ name: "Krankenversicherung", betrag: 640, bis: null, objekt: null, art: "versicherung" }, { name: "Verein", betrag: 60, bis: null, objekt: null, art: "ausgabe" }] });
  assert.equal(rechnetUm(alt), true);
  const neu = ordne(alt, HEUTE);
  assert.deepEqual(neu.phasen, [{ ab: null, betrag: 3500 }, { ab: "2038-04", betrag: 2900 }]);
  assert.deepEqual([neu.ordnung, neu.ausgabenImBedarf, neu.lueckenOk], [ORDNUNG, false, false]); assert.deepEqual(neu.einnahmen, alt.einnahmen, "ein Plan mit Themen wird nicht noch einmal nach Namen sortiert");
  assert.equal(rechnetUm(neu), false); assert.deepEqual(ordne(neu, HEUTE), neu);
  // dieselbe Hochrechnung: keine feste Ausgabe endet, also derselbe Bedarf in jedem Monat
  const runde = (r) => r.jahre.map((z) => z.map((x) => Math.round(x * 100) / 100));
  assert.deepEqual(runde(rechne({ ...muster(), plan: neu })), runde(rechne({ ...muster(), plan: alt })));
  // endet eine feste Ausgabe mitten in einer Stufe, sinkt der Bedarf jetzt von da an um ihren Betrag (vorher blieb er gleich)
  const mitEnde = { ...alt, ausgaben: [{ ...alt.ausgaben[0], bis: "2030-12" }, alt.ausgaben[1]] }, um = ordne(mitEnde, HEUTE);
  assert.deepEqual(um.phasen, [{ ab: null, betrag: 3500 }, { ab: "2038-04", betrag: 3540 }], "zur zweiten Stufe läuft nur noch der Verein");
  const a = rechne({ ...muster(), plan: mitEnde }), b = rechne({ ...muster(), plan: um }), bedarf = (r, jahr) => r.jahre.find((z) => z[0] === jahr)[3];
  assert.ok(Math.abs(bedarf(a, 2029) - bedarf(b, 2029)) < 1, "bis zum Ende der Ausgabe gleich"); assert.ok(bedarf(a, 2032) - bedarf(b, 2032) > 12 * 640, "danach um die Ausgabe niedriger");
  assert.ok(Math.abs(bedarf(a, 2040) - bedarf(b, 2040)) < 1, "ab der zweiten Stufe wieder gleich");
  // ein Betrag unter den festen Ausgaben wird nicht negativ; ohne feste Ausgaben ändert sich nichts
  assert.deepEqual(ordne({ ...alt, phasen: [{ ab: null, betrag: 500 }] }, HEUTE).phasen, [{ ab: null, betrag: 0 }]);
  const ohne = musterPlan({ ordnung: 2, ausgabenImBedarf: true, ausgaben: [] }); assert.equal(rechnetUm(ohne), false); assert.deepEqual(ordne(ohne, HEUTE).phasen, ohne.phasen);
  // was die Einstellungen speichern, wird nie wieder umgerechnet
  const { plan: gespeichert } = planAusForm(formAusPlan(neu), HEUTE, neu); assert.equal(rechnetUm(gespeichert), false); assert.ok(gleich(ordne(gespeichert, HEUTE), neu));
});

test("Versicherungen: Beitrag und Auszahlung in einer Karte; der Beitrag endet mit der Auszahlung", () => {
  const plan = musterPlan();
  const { plan: neu, fehler } = hin(plan, (f) => {
    f.versicherungen[0].beitrag = "120"; // Police Muster zahlt 2038-09 aus
    f.versicherungen.push({ id: "", name: "Sterbegeld", beitrag: "25", beitragBis: "2045-12", klasse: "Sonstiges", wert: "", verkauf: "", auszahlung: "", tilgt: "", zins: "", tilgung: "", kosten: "", ziele: [] });
    f.versicherungen.push({ id: "", name: "Kapitalpolice", beitrag: "", beitragBis: "", klasse: "Sonstiges", wert: "", verkauf: "2040-01", auszahlung: "30.000", tilgt: "", zins: "", tilgung: "", kosten: "", ziele: [{ klasse: AKTIEN, anteil: "50" }] });
    return f;
  });
  assert.deepEqual(fehler, []);
  assert.deepEqual(neu.ausgaben.map((a) => [a.name, a.betrag, a.bis, a.objekt, a.art]).sort(), [["Krankenversicherung", 640, null, null, "versicherung"], ["Police Muster", 120, null, "w3", "versicherung"], ["Sterbegeld", 25, "2045-12", null, "versicherung"]]);
  const kap = neu.werte.find((w) => w.name === "Kapitalpolice");
  assert.deepEqual([kap.art, kap.wert, kap.auszahlung, kap.verkauf, kap.ziele], ["auszahlung", 0, 30000, "2040-01", [{ klasse: AKTIEN, anteil: 50 }]]);
  // hin und zurück: dieselben Karten, der Beitrag bleibt an seiner Auszahlung
  const f2 = formAusPlan(neu);
  assert.deepEqual(f2.versicherungen.map((v) => [v.name, v.beitrag, v.beitragBis, v.auszahlung]), [["Police Muster", "120", "", "66.000"], ["Kapitalpolice", "", "", "30.000"], ["Krankenversicherung", "640", "", ""], ["Sterbegeld", "25", "2045-12", ""]]);
  const wieder = planAusForm(f2, HEUTE, neu); assert.deepEqual(wieder.fehler, []); assert.ok(gleich(wieder.plan, neu));
  // gerechnet: der Beitrag zählt bis zur Auszahlung zum Bedarf (feste Ausgaben kommen im Musterplan dazu), danach nicht mehr
  const ohne = rechne({ ...muster(), plan }), mit = rechne({ ...muster(), plan: neu });
  const bedarf = (r, jahr) => r.jahre.find((z) => z[0] === jahr)[3];
  assert.ok(bedarf(mit, 2030) > bedarf(ohne, 2030) + 12 * 140, "2030: Beiträge für Police und Sterbegeld");
  assert.ok(bedarf(mit, 2041) - bedarf(ohne, 2041) < 12 * 25 * 2, "2041: nur noch das Sterbegeld");
  // im Abbild für ältere Leser endet der Beitrag im Jahr der Auszahlung
  assert.equal(fuerSpeicher(neu).ausgaben.find((a) => a.name === "Police Muster").bis, 69);
  // Reihenfolge der festen Ausgaben zählt beim Vergleich nicht
  assert.ok(gleich({ ...neu, ausgaben: [...neu.ausgaben].reverse() }, neu));
});

test("Versicherungen und feste Ausgaben: die Art sagt die Karte, die Person dient nur der Ordnung", () => {
  const plan = musterPlan(), f0 = formAusPlan(plan);
  assert.deepEqual(f0.versicherungen.map((v) => [v.name, v.art, v.person]), [["Police Muster", "auszahlung", ""], ["Krankenversicherung", "beitrag", ""]]);
  // „nur Beitrag“ gilt, auch wenn von vorher noch etwas zur Auszahlung in den Feldern steht: Der Wert entfällt, der Beitrag bleibt
  const nur = hin(plan, (f) => { f.versicherungen[0].art = "beitrag"; f.versicherungen[0].beitrag = "50"; return f; });
  assert.deepEqual(nur.fehler, []); assert.ok(!nur.plan.werte.some((w) => w.name === "Police Muster"));
  assert.deepEqual(nur.plan.ausgaben.find((a) => a.name === "Police Muster"), { name: "Police Muster", betrag: 50, bis: null, objekt: null, art: "versicherung" });
  // „mit Auszahlung“ verlangt die Angaben dazu; eine einfache Versicherung verlangt nur den Beitrag
  assert.ok(hin(plan, (f) => { f.versicherungen[1].art = "auszahlung"; return f; }).fehler.includes("Versicherung „Krankenversicherung“: Der Monat der Auszahlung fehlt."));
  assert.deepEqual(hin(plan, (f) => { f.versicherungen.push({ id: "", art: "auszahlung", person: "", name: "", beitrag: "", beitragBis: "", klasse: "Sonstiges", wert: "", verkauf: "", auszahlung: "", tilgt: "", zins: "", tilgung: "", kosten: "", ziele: [] }); return f; }).fehler, [], "eine leere neue Karte zählt nicht");
  // Person: an fester Ausgabe, einfacher Versicherung und Versicherung mit Auszahlung (dort am Wert und am Beitrag)
  const { plan: neu, fehler } = hin(plan, (f) => {
    f.ausgaben.push({ name: "Verein", betrag: "40", bis: "", person: "1" });
    f.versicherungen[1].person = "0"; f.versicherungen[0].person = "1"; f.versicherungen[0].beitrag = "120";
    return f;
  });
  assert.deepEqual(fehler, []);
  assert.deepEqual(neu.ausgaben.map((a) => [a.name, a.person ?? null]).sort(), [["Krankenversicherung", 0], ["Police Muster", 1], ["Verein", 1]]);
  assert.equal(neu.werte.find((w) => w.name === "Police Muster").person, 1);
  const f2 = formAusPlan(neu);
  assert.deepEqual(f2.versicherungen.map((v) => [v.name, v.person]), [["Police Muster", "1"], ["Krankenversicherung", "0"]]); assert.deepEqual(f2.ausgaben.map((a) => [a.name, a.person]), [["Verein", "1"]]);
  const wieder = planAusForm(f2, HEUTE, neu); assert.deepEqual(wieder.fehler, []); assert.ok(gleich(wieder.plan, neu));
  // auch einmalige Zahlungen, sonstige Werte und Kredite ohne Immobilie lassen sich zuordnen; Kredite einer Immobilie nicht
  const mehr = hin(plan, (f) => { f.einmal[0].person = "1"; f.werte[0].person = "0"; f.kredite.push({ id: "", objekt: "", person: "1", name: "Privatdarlehen", heute: "8.000", ende: "2029-06", restAmEnde: "", rate: "280", amEnde: "", zins: "", tilgung: "", abloesung: "", abloesungAus: "" }); f.immobilien[0].kredite[0].person = "1"; return f; });
  assert.deepEqual(mehr.fehler, []);
  assert.equal(mehr.plan.einmal[0].person, 1); assert.equal(mehr.plan.werte.find((w) => w.name === "Oldtimer").person, 0);
  assert.deepEqual(mehr.plan.schulden.map((k) => [k.name, k.person ?? null]), [["Darlehen Haus", null], ["Darlehen Wohnung", null], ["Privatdarlehen", 1]]);
  const f3 = formAusPlan(mehr.plan); assert.deepEqual([f3.einmal[0].person, f3.werte[0].person, f3.kredite[0].person], ["1", "0", "1"]);
  assert.ok(gleich(planAusForm(f3, HEUTE, mehr.plan).plan, mehr.plan));
  // Eckdaten des Vertrags (für die Renditen): stehen am Wert, die Rechnung bleibt davon unberührt
  const mitVertrag = hin(plan, (f) => { Object.assign(f.versicherungen[0], { vBeginn: "1988-04", vStand: "2024-06", garantie: "48.000", rente: "260,50", renteGarantie: "210" }); return f; });
  assert.deepEqual(mitVertrag.fehler, []);
  const pol = mitVertrag.plan.werte.find((w) => w.art === "auszahlung");
  assert.deepEqual(pol.vertrag, { beginn: "1988-04", stand: "2024-06", garantie: 48000, renteGarantie: 210, rente: 260.5 });
  const f4 = formAusPlan(mitVertrag.plan).versicherungen[0];
  assert.deepEqual([f4.vBeginn, f4.vStand, f4.garantie, f4.rente, f4.renteGarantie], ["1988-04", "2024-06", "48.000", "260,5", "210"]);
  assert.ok(gleich(planAusForm(formAusPlan(mitVertrag.plan), HEUTE, mitVertrag.plan).plan, mitVertrag.plan)); assert.ok(!gleich(mitVertrag.plan, plan));
  assert.equal(JSON.stringify(rechne({ ...muster(), plan: mitVertrag.plan }).jahre), JSON.stringify(rechne({ ...muster(), plan: hin(plan, (f) => f).plan }).jahre));
  assert.ok(!("vertrag" in hin(plan, (f) => f).plan.werte.find((w) => w.art === "auszahlung")));
  for (const [feld, wert, text] of [["vBeginn", "2031-01", "Vertragsbeginn: Der Monat liegt in der Zukunft"], ["vStand", "2031-01", "Stand des Rückkaufswerts: Der Monat liegt in der Zukunft"], ["garantie", "abc", "garantierte Auszahlung"]])
    assert.ok(hin(plan, (f) => { f.versicherungen[0][feld] = wert; return f; }).fehler.some((t) => t.includes(text)), text);
  assert.ok(hin(plan, (f) => { Object.assign(f.versicherungen[0], { vBeginn: "2024-06", vStand: "2020-01" }); return f; }).fehler.some((t) => t.includes("vor dem Vertragsbeginn")));
  // ohne Zuordnung steht nichts im Plan; eine Person, die es nicht gibt, zählt als ohne Zuordnung; die Rechnung bleibt dieselbe
  assert.ok(!("person" in plan.ausgaben[0]) && gleich(planAusForm(f0, HEUTE, plan).plan, plan));
  assert.ok(!("person" in hin(plan, (f) => { f.versicherungen[1].person = "7"; return f; }).plan.ausgaben[0]));
  const ohnePerson = { ...neu, ausgaben: neu.ausgaben.map(({ person, ...a }) => a), werte: neu.werte.map(({ person, ...w }) => w) };
  assert.deepEqual(rechne({ ...muster(), plan: neu }).jahre, rechne({ ...muster(), plan: ohnePerson }).jahre);
});

test("Speicher: der Plan liegt in neuer Form im Fach, daneben ein Abbild in alter Form", () => {
  const plan = musterPlan(), ablage = JSON.parse(JSON.stringify(fuerSpeicher(plan)));
  assert.deepEqual(ausSpeicher(ablage, HEUTE), plan, "unverändert zurück");
  // ein gespeicherter Plan mit dem alten Handeintrag der Entnahmen kommt ohne ihn zurück und ist im Formular unverändert
  const mitHand = ausSpeicher(fuerSpeicher({ ...plan, korrektur: { ab: "2026-01-01", bis: "2026-06-30", betrag: 11500 } }), HEUTE);
  assert.equal("korrektur" in mitHand, false); assert.ok(gleich(planAusForm(formAusPlan(mitHand), HEUTE, mitHand).plan, mitHand));
  assert.equal("korrektur" in formAusPlan(plan), false, "kein Feld mehr im Formular");
  assert.equal(ablage.v, 1); assert.equal(ablage.geburtsjahr, 1969); assert.equal(ablage.bisAlter, 97);
  assert.deepEqual(ablage.phasen, [{ ab: 0, betrag: 4200 }, { ab: 69, betrag: 3600 }]);
  assert.deepEqual(ablage.werte.map((w) => [w.name, w.klasse, w.wert, w.verkaufAlter, w.kosten]), [["Haus Musterweg", IMMO, 520000, 83, 8], ["Wohnung Beispielstraße", IMMO, 310000, null, 8], ["Police Muster", "Sonstiges", 41000, 69, 0], ["Oldtimer", "Sonstiges", 28000, null, 5]]);
  assert.deepEqual(ablage.schulden.map((k) => [k.name, k.heute, k.ende, k.restAmEnde, k.rate]), [["Darlehen Haus", 140000, "2032-03", 96000, 910], ["Darlehen Wohnung", 64000, "2037-06", 64000, 150]]);
  assert.deepEqual(ablage.einmal.map((e) => [e.name, e.alter, e.betrag]), [["Dach", 60, -26000], ["Erbe", 65, 40000]]); assert.equal(ablage.ausgabenImBedarf, false);
  // liest ein Gerät mit der vorigen Fassung das Abbild und speichert es, bleibt das Wesentliche erhalten
  const { v2, ...alt } = ablage, wieder = ausSpeicher(alt, HEUTE);
  assert.deepEqual(wieder.schulden.map((k) => [k.name, k.heute, k.ende]), plan.schulden.map((k) => [k.name, k.heute, k.ende])); assert.equal(wieder.werte.length, 4); assert.equal(wieder.einmal.length, 2);
  assert.equal(ausSpeicher(null, HEUTE), null);
});

test("Erster Plan aus dem Datenstand des Surface-Programms", () => {
  const st = JSON.parse(JSON.stringify(muster())); st.plan = { geburtsjahr: 1970, bisAlter: 95, renditeAllgemein: 4, phasen: [{ ab: 56, betrag: 4000 }], werte: [{ name: "Haus Nord", klasse: IMMO, wert: 400000, verkaufAlter: null, kosten: 0 }] };
  const p = ausStand(st);
  assert.equal(p.v, 2); assert.equal(p.personen[0].geburt, "1970-01"); assert.deepEqual(p.werte.map((w) => [w.art, w.name]), [["immobilie", "Haus Nord"]]);
  assert.ok(Object.values(p.klassen).every((k) => k !== AKTIEN), "nur abweichende Assetklassen werden gemerkt"); assert.ok(Object.keys(p.klassen).length > 0);
  assert.deepEqual(planAusForm(formAusPlan(p), HEUTE, p).fehler, []);
});

test("Planstände: Startplan bleibt, derselbe Tag ersetzt, Vorhersage zwischen den Jahren geradlinig", () => {
  const st = muster(), r = rechne(st);
  let plan = mitStand(st.plan, r);
  assert.equal(plan.staende.length, 1); assert.equal(plan.staende[0].d, "2026-12-07"); assert.equal(plan.staende[0].pfad.length, r.jahre.length);
  assert.deepEqual(plan.staende[0].pfad[0], [2026, Math.round(r.nettoVermoegen), 1]);
  plan = mitStand(plan, r); assert.equal(plan.staende.length, 1, "am selben Tag: ersetzt");
  plan = mitStand(plan, { ...r, heute: "2027-03-10" }); plan = mitStand(plan, { ...r, heute: "2027-03-10" }); assert.deepEqual(plan.staende.map((s) => s.d), ["2026-12-07", "2027-03-10"]);
  for (let i = 1; i <= MAX_STAENDE + 5; i++) plan = mitStand(plan, { ...r, heute: `20${28 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, "0")}-01` });
  assert.equal(plan.staende.length, MAX_STAENDE); assert.equal(plan.staende[0].d, "2026-12-07", "der Startplan bleibt immer");
  const s = { d: "2026-12-07", pfad: [[2026, 1000000, 1], [2027, 1100000, 1.025], [2028, 1300000, 1.05]] };
  assert.equal(vorhersage(s, "2026-12-07"), 1000000); assert.equal(vorhersage(s, "2026-12-01"), null); assert.equal(vorhersage(s, "2029-06-01"), null);
  const mitte = vorhersage(s, "2028-07-01"); assert.ok(Math.abs(mitte - 1200000) < 500, `Mitte 2028: ${mitte}`);
  assert.equal(vorhersage({ d: "2026-12-07", pfad: [[2026, 1, 1]] }, "2027-01-01"), null);
  // „Startplan neu setzen“ im Formular
  const mitStaenden = { ...st.plan, beginn: "2025-01", staende: [s, s] }, f = formAusPlan(mitStaenden);
  assert.equal(planAusForm(f, HEUTE, mitStaenden).plan.staende.length, 2); assert.equal(planAusForm(f, HEUTE, mitStaenden).plan.beginn, "2025-01");
  f.startNeu = "ja"; const neu = planAusForm(f, HEUTE, mitStaenden).plan; assert.deepEqual(neu.staende, []); assert.equal(neu.beginn, "2026-12");
});

test("gleich: Reihenfolge, Stichtage und Planstände zählen nicht, Inhalte schon", () => {
  const a = musterPlan(), b = musterPlan();
  b.werte.reverse(); b.schulden.reverse(); b.einnahmen.reverse(); b.staende = [{ d: "2026-01-01", pfad: [] }]; b.beginn = "2020-01"; b.werte[0].stand = "2020-01";
  assert.ok(gleich(a, b));
  b.werte.find((w) => w.id === "w1").verkauf = "2050-01"; assert.ok(!gleich(a, b));
  const c = musterPlan(); c.lueckenOk = true; assert.ok(!gleich(a, c));
  assert.deepEqual(alsV2(a, HEUTE), a, "ein Plan der Fassung 2 bleibt, wie er ist");
});

test("Versicherung mit Rente: Einnahme ab Rentenbeginn, Beitrag bis dahin, kein Wert im Vermögen", () => {
  const plan = musterPlan();
  const mit = hin(plan, (f) => { f.versicherungen.push({ ...leereVersicherung(), art: "rente", name: "Rentenvertrag Erika", person: "1", beitrag: "100", verkauf: "2031-12", rente: "240,50", renteGarantie: "225,40", wert: "27.000", vStand: "2025-03", vBeginn: "2006-07" }); return f; });
  assert.deepEqual(mit.fehler, []);
  const e = mit.plan.einnahmen.find((x) => x.name === "Rentenvertrag Erika"), a = mit.plan.ausgaben.find((x) => x.name === "Rentenvertrag Erika");
  assert.deepEqual(e, { name: "Rentenvertrag Erika", ab: "2031-12", bis: null, betrag: 240.5, steigerung: 0, objekt: null, person: 1, art: "rente", vertrag: { id: "v1", beginn: "2006-07", stand: "2025-03", rueckkauf: 27000, renteGarantie: 225.4 } });
  assert.deepEqual(a, { name: "Rentenvertrag Erika", betrag: 100, bis: "2031-11", objekt: null, art: "versicherung", person: 1, vertrag: "v1" });
  assert.equal(mit.plan.werte.length, plan.werte.length);   // kein Wert: der Vertrag zählt nicht zum Vermögen
  // Formular: steht bei den Versicherungen, nicht bei den Renten; „Beitrag endet“ bleibt leer (endet mit dem Rentenbeginn)
  const f2 = formAusPlan(mit.plan), v = f2.versicherungen.find((x) => x.name === "Rentenvertrag Erika");
  assert.equal(f2.renten.length, formAusPlan(plan).renten.length); assert.ok(!f2.ausgaben.some((x) => x.name === "Rentenvertrag Erika"));
  assert.deepEqual([v.id, v.art, v.person, v.beitrag, v.beitragBis, v.verkauf, v.rente, v.renteGarantie, v.wert, v.vStand, v.vBeginn], ["v1", "rente", "1", "100", "", "2031-12", "240,5", "225,4", "27.000", "2025-03", "2006-07"]);
  assert.equal(f2.versicherungen.filter((x) => x.name === "Rentenvertrag Erika").length, 1);
  assert.ok(gleich(planAusForm(f2, HEUTE, mit.plan).plan, mit.plan));
  // Rechnung: bis 11/2031 fließt der Beitrag ab, ab 12/2031 kommt die Rente, nominal gleichbleibend
  const r0 = rechne({ ...muster(), plan: hin(plan).plan }), r1 = rechne({ ...muster(), plan: mit.plan });
  const st = (r, m) => r.stufen.find((x) => x.monat === m);
  assert.equal(r1.stufen[0].einnahmen, r0.stufen[0].einnahmen); assert.equal(r1.stufen[0].fest, r0.stufen[0].fest + 100);
  assert.ok(st(r1, "2033-01").einnahmen > st(r0, "2033-01").einnahmen && st(r1, "2033-01").einnahmen <= st(r0, "2033-01").einnahmen + 240.5 + 1e-9);
  assert.equal(st(r1, "2033-01").fest, st(r0, "2033-01").fest);
  // eigenes Beitragsende bleibt stehen; zwei Verträge bekommen eigene Kennungen
  const zwei = hin(mit.plan, (f) => { f.versicherungen.find((x) => x.art === "rente").beitragBis = "2029-06"; f.versicherungen.push({ ...leereVersicherung(), art: "rente", name: "Zweiter Rentenvertrag", verkauf: "2037-03", rente: "410" }); return f; });
  assert.deepEqual(zwei.fehler, []);
  assert.deepEqual(zwei.plan.einnahmen.filter((x) => x.vertrag).map((x) => x.vertrag.id).sort(), ["v1", "v2"]);
  assert.equal(zwei.plan.ausgaben.find((x) => x.vertrag === "v1").bis, "2029-06"); assert.equal(formAusPlan(zwei.plan).versicherungen.find((x) => x.id === "v1").beitragBis, "2029-06");
  assert.ok(!zwei.plan.ausgaben.some((x) => x.vertrag === "v2"));   // ohne Beitrag keine Ausgabe
  // Pflichtangaben
  const fehlt = hin(plan, (f) => { f.versicherungen.push({ ...leereVersicherung(), art: "rente", name: "Ohne Angaben" }); return f; }).fehler;
  assert.ok(fehlt.some((t) => t.includes("Der Rentenbeginn fehlt")) && fehlt.some((t) => t.includes("Erwartete Rente eintragen")), fehlt.join(" | "));
});

test("Versicherung mit Wahlrecht: Umschalten zwischen Auszahlen und Verrenten verliert keine Eingaben", () => {
  const plan = musterPlan(), aus = hin(plan, (f) => { Object.assign(f.versicherungen[0], { garantie: "48.000", rente: "250", renteGarantie: "210", kosten: "12", vBeginn: "2001-05", ziele: [{ klasse: AKTIEN, anteil: "60" }] }); return f; });
  assert.deepEqual(aus.fehler, []);
  const vorher = formAusPlan(aus.plan).versicherungen[0], wertId = vorher.id;
  // verrenten: Einnahme statt Wert; die Angaben zur Auszahlung ruhen im Vertrag
  const ver = hin(aus.plan, (f) => { f.versicherungen[0].art = "rente"; return f; });
  assert.deepEqual(ver.fehler, []);
  assert.ok(!ver.plan.werte.some((w) => w.id === wertId));
  const e = ver.plan.einnahmen.find((x) => x.vertrag);
  assert.equal(e.betrag, 250); assert.equal(e.ab, vorher.verkauf);
  assert.deepEqual(e.vertrag.kapital, { auszahlung: vorher.auszahlung, garantie: "48.000", kosten: "12", ...(vorher.tilgt ? { tilgt: vorher.tilgt } : {}), ...(vorher.zins ? { zins: vorher.zins } : {}), ...(vorher.tilgung ? { tilgung: vorher.tilgung } : {}), ziele: [{ klasse: AKTIEN, anteil: "60" }] });
  const fr = formAusPlan(ver.plan).versicherungen.find((x) => x.art === "rente");
  for (const n of ["name", "beitrag", "verkauf", "auszahlung", "garantie", "kosten", "tilgt", "rente", "renteGarantie", "wert", "vBeginn"]) assert.equal(fr[n], vorher[n], n);
  assert.deepEqual(fr.ziele, vorher.ziele);
  assert.ok(gleich(planAusForm(formAusPlan(ver.plan), HEUTE, ver.plan).plan, ver.plan));
  // zurück auf Auszahlen: derselbe Plan wie vorher (bis auf die Kennung des Werts)
  const zurueck = hin(ver.plan, (f) => { f.versicherungen.find((x) => x.art === "rente").art = "auszahlung"; return f; });
  assert.deepEqual(zurueck.fehler, []);
  const ohneId = (p) => JSON.stringify({ w: p.werte.filter((w) => w.art === "auszahlung").map(({ id, stand, ...w }) => w), a: p.ausgaben.filter((a) => a.art === "versicherung").map(({ objekt, ...a }) => a).sort((x, y) => x.name.localeCompare(y.name)), e: p.einnahmen.length });
  assert.equal(ohneId(zurueck.plan), ohneId(aus.plan));
  // „nur Beitrag“ ist kein Umschalten: dort bleibt nur der Beitrag
  const nur = hin(ver.plan, (f) => { Object.assign(f.versicherungen.find((x) => x.art === "rente"), { art: "beitrag" }); return f; });
  assert.ok(!nur.plan.einnahmen.some((x) => x.vertrag) && nur.plan.ausgaben.some((a) => a.name === vorher.name && !a.vertrag && !a.objekt));
});

test("Dynamik: der Beitrag steigt im Plan jährlich im Monat des Vertragsbeginns, die Eckdaten stehen am Vertrag", () => {
  const plan = musterPlan();
  const mit = hin(plan, (f) => { Object.assign(f.versicherungen[0], { beitrag: "200", vBeginn: "2005-09", dynamik: "3", ausgesetzt: "2015; 2012" });
    f.versicherungen.push({ ...leereVersicherung(), art: "rente", name: "Rentenvertrag", beitrag: "150", verkauf: "2034-05", rente: "300", vBeginn: "2008-05", dynamik: "2,5" }); return f; });
  assert.deepEqual(mit.fehler, []);
  const w = mit.plan.werte.find((x) => x.art === "auszahlung"), a = mit.plan.ausgaben.find((x) => x.objekt === w.id);
  assert.equal(w.vertrag.dynamik, 3); assert.deepEqual(w.vertrag.ausgesetzt, [2012, 2015]); assert.deepEqual(a.dynamik, { prozent: 3, monat: 9 });
  const e = mit.plan.einnahmen.find((x) => x.vertrag), b = mit.plan.ausgaben.find((x) => x.vertrag === e.vertrag.id);
  assert.equal(e.vertrag.dynamik, 2.5); assert.ok(!("ausgesetzt" in e.vertrag)); assert.deepEqual(b.dynamik, { prozent: 2.5, monat: 5 });
  const f2 = formAusPlan(mit.plan);
  assert.deepEqual([f2.versicherungen[0].dynamik, f2.versicherungen[0].ausgesetzt], ["3", "2012, 2015"]); assert.equal(f2.versicherungen.find((x) => x.art === "rente").dynamik, "2,5");
  assert.ok(gleich(planAusForm(f2, HEUTE, mit.plan).plan, mit.plan));
  // Rechnung: der Beitrag steigt nominal um 3 % im Jahr statt mit der Teuerung; in heutiger Kaufkraft also um 1,03 / 1,02
  const mitInfl = (p) => ({ ...p, inflation: 2 }), ohneDyn = hin(mit.plan, (f) => { for (const x of f.versicherungen) { x.dynamik = ""; x.ausgesetzt = ""; } return f; });
  assert.deepEqual(ohneDyn.fehler, []); assert.ok(!ohneDyn.plan.ausgaben.some((x) => x.dynamik));
  const r1 = rechne({ ...muster(), plan: mitInfl(mit.plan) }), r0 = rechne({ ...muster(), plan: mitInfl(ohneDyn.plan) });
  assert.equal(r1.stufen[0].fest, r0.stufen[0].fest);                 // heute: wie eingetragen
  assert.deepEqual(r1.stufen.map((x) => x.monat), r0.stufen.map((x) => x.monat));   // die Dynamik macht keine zusätzlichen Stufen
  const s1 = r1.stufen[1], s0 = r0.stufen[1], jahre = (Number(s1.monat.slice(0, 4)) - 2027) + 1;
  assert.ok(s1.fest > s0.fest && s1.fest - s0.fest < 350 * (1.03 ** (jahre + 1) / 1.02 ** jahre - 1) + 1, `${s1.monat}: ${s1.fest} gegen ${s0.fest}`);
  // Prüfungen
  const f = (aendere) => hin(plan, (f) => { aendere(f.versicherungen[0]); return f; }).fehler.join(" | ");
  assert.match(f((x) => Object.assign(x, { beitrag: "200", dynamik: "3", vBeginn: "" })), /Für die Dynamik fehlt der Vertragsbeginn/);
  assert.match(f((x) => Object.assign(x, { beitrag: "", beitragBis: "", dynamik: "3", vBeginn: "2005-09" })), /Die Dynamik braucht einen Beitrag/);
  assert.match(f((x) => Object.assign(x, { beitrag: "200", ausgesetzt: "2015", vBeginn: "2005-09" })), /Ausgesetzte Jahre gibt es nur mit einer Dynamik/);
  assert.match(f((x) => Object.assign(x, { beitrag: "200", dynamik: "3", ausgesetzt: "15, 2031", vBeginn: "2005-09" })), /ausgesetzte Jahre: vierstellige Jahre bis heute/);
  assert.match(f((x) => Object.assign(x, { beitrag: "200", dynamik: "30", vBeginn: "2005-09" })), /Dynamik: Zahl von 0 bis 20/);
  // Einfügen
  const ein = fuegeVersicherungenEin(formAusPlan(plan), JSON.stringify([{ name: "Vertrag D", art: "auszahlung", beitrag: 250, ablauf: "2036-01", auszahlung: 90000, beginn: "2001-01", dynamik: 3, ausgesetzt: [2010, 2011] }]));
  const d = ein.form.versicherungen.find((x) => x.name === "Vertrag D"); assert.deepEqual([d.dynamik, d.ausgesetzt], ["3", "2010, 2011"]);
  assert.deepEqual(planAusForm(ein.form, HEUTE, plan).fehler, []);
});

test("Verträge aus einem Textblock einfügen", () => {
  const f = formAusPlan(musterPlan()), vorher = f.versicherungen.length, vorhanden = f.versicherungen[0].name;
  const block = JSON.stringify({ portfolio: "versicherungen", eintraege: [
    { name: "Vertrag A", art: "auszahlung", person: "erika", beitrag: 120.25, ablauf: "2037-06", auszahlung: 61000, garantie: 54300, rente: 255.75, renteGarantie: 230, rueckkauf: 22450.6, stand: "03/2025", beginn: "2007-06" },
    { name: "Vertrag B", art: "rente", person: "Erika", beitrag: 300.5, ablauf: "2038-01", rente: 540, renteGarantie: 420, rueckkauf: 0, stand: "2025-03", beginn: "2015-02" },
    { name: "Vertrag C", beitrag: "6,75" },
    { name: vorhanden.toUpperCase(), garantie: 50000 }] });
  const e = fuegeVersicherungenEin(f, "```json\n" + block + "\n```");
  assert.equal(e.fehler, null); assert.deepEqual(e.neu, ["Vertrag A", "Vertrag B", "Vertrag C"]); assert.deepEqual(e.geaendert, [vorhanden.toUpperCase()]);
  assert.equal(e.form.versicherungen.length, vorher + 3); assert.equal(f.versicherungen.length, vorher);   // das alte Formular bleibt unberührt
  const A = e.form.versicherungen.find((x) => x.name === "Vertrag A"), B = e.form.versicherungen.find((x) => x.name === "Vertrag B"), C = e.form.versicherungen.find((x) => x.name === "Vertrag C");
  assert.deepEqual([A.art, A.person, A.beitrag, A.verkauf, A.auszahlung, A.garantie, A.rente, A.renteGarantie, A.wert, A.vStand, A.vBeginn], ["auszahlung", "1", "120,25", "2037-06", "61.000", "54.300", "255,75", "230", "22.450,6", "2025-03", "2007-06"]);
  assert.deepEqual([B.art, B.person, B.verkauf, B.rente, B.wert, B.auszahlung], ["rente", "1", "2038-01", "540", "0", ""]);
  assert.deepEqual([C.art, C.person, C.beitrag], ["beitrag", "", "6,75"]);
  const alt = e.form.versicherungen[0]; assert.equal(alt.name, vorhanden); assert.equal(alt.garantie, "50.000"); assert.equal(alt.auszahlung, f.versicherungen[0].auszahlung); assert.equal(alt.id, f.versicherungen[0].id);
  // das Ergebnis ist ein gültiger Plan
  const p = planAusForm(e.form, HEUTE, musterPlan()); assert.deepEqual(p.fehler, []);
  assert.equal(p.plan.einnahmen.find((x) => x.name === "Vertrag B").vertrag.rueckkauf, 0);
  // typografische Anführungszeichen (vom Telefon), reine Liste
  assert.equal(fuegeVersicherungenEin(f, '[{“name”: “Vertrag D”, “beitrag”: 12}]').neu[0], "Vertrag D");
  // Fehler: Formular unverändert, verständliche Meldung
  for (const [text, teil] of [["", "Kein Text"], ["{\"portfolio\":\"versicherungen\",\"eintraege\":[{\"name\":\"X\"", "kein vollständiger Textblock"], ["{\"a\":1}", "keine Versicherungen"], [JSON.stringify([{ beitrag: 5 }]), "Der Name fehlt"],
    [JSON.stringify([{ name: "X", ablauf: "bald" }]), "Monat nicht lesbar"], [JSON.stringify([{ name: "X", beitrag: "viel" }]), "Zahl nicht lesbar"], [JSON.stringify([{ name: "X" }, { name: "x" }]), "zweimal"], [JSON.stringify([{ name: "X", art: "sonst" }]), "unbekannte Art"]]) {
    const r = fuegeVersicherungenEin(f, text); assert.ok(r.fehler?.includes(teil), `${teil}: ${r.fehler}`); assert.equal(r.form, f);
  }
});
