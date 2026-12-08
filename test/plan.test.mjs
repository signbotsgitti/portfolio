// Einstellungen: Formular hin und zurück, Prüfungen, Umstellung alter Pläne, Planstände.
import { test } from "node:test";
import assert from "node:assert/strict";
import { formAusPlan, planAusForm, gleich, ausSpeicher, fuerSpeicher, ausStand, wirksam, mitStand, vorhersage, leseMonat, leseZahl, alterIn, zeigeMonat, MAX_STAENDE } from "../public/lib/plan.js";
import { rechne, alsV2 } from "../public/lib/rechnung.js";
import { muster, musterPlan, planV08, AKTIEN, ANLEIHEN, IMMO } from "./_muster.mjs";

const HEUTE = "2026-12-07";
const hin = (plan, aendere = (f) => f, alt = plan) => planAusForm(aendere(formAusPlan(plan)), HEUTE, alt);

test("Eingaben lesen: Zahlen, Monate, Alter", () => {
  assert.equal(leseZahl("10.000"), 10000); assert.equal(leseZahl("1.234,5"), 1234.5); assert.equal(leseZahl("5.5"), 5.5); assert.equal(leseZahl("abc"), null);
  assert.equal(leseMonat("07/2028"), "2028-07"); assert.equal(leseMonat("7.2028"), "2028-07"); assert.equal(leseMonat("2028-7"), "2028-07"); assert.equal(leseMonat("2028"), "2028-01");
  assert.equal(leseMonat("13/2028"), null); assert.equal(leseMonat("03/1969"), null, "vor 1990 nur mit eigener Untergrenze"); assert.equal(leseMonat("03/1969", 1900), "1969-03");
  assert.equal(zeigeMonat("2031-07"), "07/2031"); assert.equal(zeigeMonat(null), "");
  assert.equal(alterIn("1969-03", "2026-12"), 57); assert.equal(alterIn("1969-03", "2027-02"), 57); assert.equal(alterIn("1969-03", "2027-03"), 58); assert.equal(alterIn(null, "2027-03"), null);
});

test("Formular: Kredite und Mieten stehen bei ihrer Immobilie, hin und zurück ändert nichts", () => {
  const plan = musterPlan(), f = formAusPlan(plan);
  assert.deepEqual(f.immobilien.map((w) => [w.name, w.mieten.map((m) => m.name), w.kredite.map((k) => k.name)]), [["Haus Musterweg", ["Miete Haus"], ["Darlehen Haus"]], ["Wohnung Beispielstraße", ["Miete Wohnung"], ["Darlehen Wohnung"]]]);
  assert.deepEqual(f.einnahmen.map((e) => [e.name, e.person]), [["Rente Max", "0"], ["Rente Erika", "1"]]); assert.deepEqual(f.kredite, []);
  assert.deepEqual(f.auszahlungen.map((w) => [w.name, w.tilgt, w.zins, w.auszahlung, w.verkauf]), [["Police Muster", "k2", "4,5", "66.000", "2038-09"]]);
  assert.deepEqual(f.werte.map((w) => [w.name, w.liquide]), [["Oldtimer", "nein"]]);
  assert.equal(f.immobilien[0].kredite[0].amEnde, "anschluss"); assert.equal(f.lueckenOk, "nein"); assert.deepEqual(f.einmal.map((e) => [e.art, e.betrag]), [["abfluss", "26.000"], ["zufluss", "40.000"]]);
  const { plan: zurueck, fehler } = hin(plan);
  assert.deepEqual(fehler, []); assert.ok(gleich(zurueck, plan), "inhaltlich gleich");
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
  assert.deepEqual(f1((f) => { f.personen = [{ name: "", geburt: "" }]; return f; }), ["Person 1, geboren: Monat und Jahr, zum Beispiel 03/2035."]);
  assert.ok(f1((f) => { f.personen[0].geburt = "2030-01"; return f; }).includes("Start: Ein Geburtsmonat liegt in der Zukunft."));
  assert.ok(f1((f) => { f.ende = "2026-12"; return f; }).includes("Ende der Rechnung: Der Monat muss in der Zukunft liegen."));
  assert.ok(f1((f) => { f.auszahlungen[0].zins = ""; return f; })[0].includes("Für die Zwischenfinanzierung fehlt der Zins"));
  assert.ok(f1((f) => { f.auszahlungen[0].verkauf = "2037-06"; return f; })[0].includes("Zins und Tilgung gelten nur, wenn die Auszahlung nach dem Vertragsende"), "im selben Monat braucht es keine Zwischenfinanzierung");
  assert.deepEqual(f1((f) => { f.auszahlungen[0].verkauf = "2037-06"; f.auszahlungen[0].zins = ""; f.auszahlungen[0].tilgung = ""; return f; }), []);
  assert.ok(f1((f) => { f.auszahlungen.push({ ...f.auszahlungen[0], id: "", name: "Zweite Police" }); return f; }).includes("Auszahlungen: Ein Kredit kann nur von einer Auszahlung getilgt werden."));
  assert.ok(f1((f) => { f.auszahlungen[0].tilgt = "k1"; return f; })[0].includes("hat schon eine Anschlussfinanzierung"));
  assert.ok(f1((f) => { f.immobilien[0].ziele = [{ klasse: AKTIEN, anteil: "70" }, { klasse: ANLEIHEN, anteil: "40" }]; return f; })[0].includes("mehr als 100 %"));
  assert.ok(f1((f) => { f.immobilien[1].ziele = [{ klasse: AKTIEN, anteil: "50" }]; return f; })[0].includes("braucht einen Monat für den Verkauf"));
  assert.ok(f1((f) => { f.immobilien[0].kredite[0].restAmEnde = "150.000"; return f; })[0].includes("Restschuld am Ende ist höher"));
  assert.ok(f1((f) => { f.immobilien[0].kredite[0].zins = ""; return f; })[0].includes("fehlt der Zins"));
  assert.ok(f1((f) => { f.phasen.push({ ab: "2038-04", betrag: "100" }); return f; }).includes("Bedarf: Jeder Monat darf nur einmal vorkommen (eine Zeile ohne Monat gilt ab sofort)."));
  assert.ok(f1((f) => { f.einmal[0].am = ""; return f; })[0].includes("Monat und Jahr"));
  assert.ok(f1((f) => { f.steuer = "80"; return f; })[0].startsWith("Steuern auf Erträge"));
});

test("Umstellung: ein Plan der Fassung 0.8 wird zu Monat und Jahr", () => {
  const p = ausSpeicher(planV08(), HEUTE);
  assert.equal(p.v, 2); assert.deepEqual(p.personen, [{ name: "", geburt: "1969-01" }]); assert.equal(p.ende, "2064-12"); assert.equal(p.beginn, "2026-12");
  assert.deepEqual(p.phasen, [{ ab: "2019-01", betrag: 5000 }, { ab: "2036-01", betrag: 4000 }]);
  assert.deepEqual(p.einnahmen.map((e) => [e.name, e.ab, e.bis, e.objekt]), [["Miete", "2019-01", null, null], ["Rente", "2036-01", null, null], ["Lohn", "2019-01", "2029-12", null]]);
  assert.deepEqual(p.ausgaben, [{ name: "Versicherung", betrag: 300, bis: "2039-12", objekt: null }]);
  assert.deepEqual(p.einmal.map((e) => [e.name, e.am]), [["Dach", "2029-01"], ["Erbe", "2032-01"], ["Schon vorbei", "2027-01"]], "was im heutigen Alter oder früher fällig war, fällt in den nächsten Monat");
  assert.deepEqual(p.schulden.map((k) => [k.id, k.ende, k.objekt, k.tilgungAus ?? null, k.anschluss?.abloesung ?? null]), [["k1", "2032-03", null, null, "2040-01"], ["k2", "2035-06", null, AKTIEN, null]]);
  assert.deepEqual(p.werte.map((w) => [w.id, w.art, w.verkauf, w.liquide]), [["w1", "immobilie", "2050-01", false], ["w2", "wert", "2034-01", false], ["w3", "wert", null, true]]);
  assert.deepEqual(p.klassen, { XX0000000003: ANLEIHEN }); assert.deepEqual(p.namen, { "depot:…0004": "Hauptdepot" }); assert.deepEqual(p.korrektur, { ab: "2026-01-01", bis: "2026-06-30", betrag: 11500 });
  assert.equal(p.schwankungen.aktien, 18); assert.equal(p.inflation, 2); assert.equal(p.istRechnung, "netto"); assert.equal(p.ausgabenImBedarf, true);
  // der umgestellte Plan geht fehlerfrei durch das Formular und rechnet
  const { plan, fehler } = planAusForm(formAusPlan(p), HEUTE, p);
  assert.deepEqual(fehler, []); assert.ok(gleich(plan, p));
  const r = rechne(wirksam(muster(), plan)); assert.equal(r.ende, "2064-12"); assert.equal(r.jahre.length, 39);
});

test("Speicher: der Plan liegt in neuer Form im Fach, daneben ein Abbild in alter Form", () => {
  const plan = musterPlan(), ablage = JSON.parse(JSON.stringify(fuerSpeicher(plan)));
  assert.deepEqual(ausSpeicher(ablage, HEUTE), plan, "unverändert zurück");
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
