// Zustand je Thema für die Punkte auf den Kacheln der Einstellungen. Nur erfundene Musterdaten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { themenZustand } from "../public/lib/zustand.js";
import { formAusPlan, planAusForm } from "../public/lib/plan.js";
import { muster } from "./_muster.mjs";

const HEUTE = "2026-12-07", JETZT = "2026-12";
const basis = (plan, mehr = {}) => themenZustand({ plan, jetzt: JETZT, heute: HEUTE, ...mehr });
const ALLE = ["haushalt", "einkuenfte", "ausgaben", "versicherungen", "immobilien", "renten", "konten", "werte", "annahmen", "ziele"];

test("Musterplan: jedes Thema mit Einträgen ist grün; Fehler machen das zugehörige Thema orange", () => {
  const plan = muster().plan;
  const z = basis(plan);
  assert.deepEqual(Object.keys(z), ALLE);
  for (const t of ALLE) assert.ok(z[t] === "ok" || z[t] === null, `${t}: ${z[t]}`);
  assert.equal(z.haushalt, "ok"); assert.equal(z.annahmen, "ok"); assert.equal(z.ziele, "ok"); assert.equal(z.konten, "ok");
  for (const t of ALLE) {
    const mitFehler = basis(plan, { fehlerThemen: [t] });
    assert.equal(mitFehler[t], "pruefen", `${t}: Fehler -> prüfen`);
    for (const u of ALLE) if (u !== t) assert.equal(mitFehler[u], z[u], `${t}: ${u} bleibt`);
  }
});

test("Leere Themen: kein Punkt, Pflichtthemen orange", () => {
  const leer = { personen: [{ name: "", geburt: null }], einnahmen: [], ausgaben: [], werte: [], schulden: [], einmal: [], phasen: [] };
  const z = basis(leer);
  assert.deepEqual(z, { haushalt: "pruefen", einkuenfte: null, ausgaben: null, versicherungen: null, immobilien: null, renten: null, konten: "ok", werte: null, annahmen: "ok", ziele: "pruefen" });
  assert.equal(basis(null).haushalt, "pruefen");
  assert.equal(basis(leer, { standDa: false }).konten, null, "ohne Datenstand kein Punkt bei Banken");
});

test("Hinweise je Thema", () => {
  const p = muster().plan;
  const mit = (aend) => basis({ ...p, ...aend });
  // Einkünfte und Ausgaben: „bis“ vorbei, einmalige Zahlung vorbei; dieser Monat zählt noch nicht als vorbei
  assert.equal(mit({ einnahmen: [...p.einnahmen, { name: "Alt", ab: null, bis: "2026-11", betrag: 100, art: "einkunft", objekt: null }] }).einkuenfte, "pruefen");
  assert.equal(mit({ einnahmen: [...p.einnahmen, { name: "Endet", ab: null, bis: "2026-12", betrag: 100, art: "einkunft", objekt: null }] }).einkuenfte, basis(p).einkuenfte);
  assert.equal(mit({ einmal: [{ name: "Erbe", am: "2026-03", betrag: 5000 }] }).einkuenfte, "pruefen");
  assert.equal(mit({ einmal: [{ name: "Dach", am: "2026-03", betrag: -5000 }] }).ausgaben, "pruefen");
  assert.equal(mit({ einmal: [{ name: "Dach", am: "2027-03", betrag: -5000 }] }).ausgaben, "ok");
  assert.equal(mit({ ausgaben: [...p.ausgaben, { name: "Alt", betrag: 10, bis: "2025-01", art: "ausgabe", objekt: null }] }).ausgaben, "pruefen");
  // Versicherungen: Auszahlung vorbei, Rückkaufswert älter als 12 Monate; Renten aus Verträgen zählen hier
  const ausz = { id: "wx", art: "auszahlung", name: "Police", klasse: "Sonstiges", wert: 1000, stand: JETZT, verkauf: "2030-01", vertrag: { stand: "2026-01" } };
  assert.equal(mit({ werte: [...p.werte, ausz] }).versicherungen, "ok");
  assert.equal(mit({ werte: [...p.werte, { ...ausz, verkauf: "2026-06" }] }).versicherungen, "pruefen");
  assert.equal(mit({ werte: [...p.werte, { ...ausz, vertrag: { stand: "2025-11" } }] }).versicherungen, "pruefen", "13 Monate alt");
  assert.equal(mit({ werte: [...p.werte, { ...ausz, vertrag: { stand: "2025-12" } }] }).versicherungen, "ok", "genau 12 Monate");
  const vRente = { name: "Rente aus Vertrag", ab: "2035-01", bis: null, betrag: 300, steigerung: 0, art: "rente", vertrag: { id: "v1", stand: "2024-01" } };
  const z = mit({ einnahmen: [...p.einnahmen.filter((e) => e.art !== "rente"), vRente] });
  assert.deepEqual([z.versicherungen, z.renten], ["pruefen", null], "Vertragsrente: alter Stand bei Versicherungen; keine eigene Rente");
  // Immobilien: Verkauf vorbei, alter Wert, Kredit vorbei oder alte Restschuld
  const immo = p.werte.find((w) => w.art === "immobilie"), kredit = p.schulden.find((k) => k.objekt === immo.id);
  assert.ok(immo && kredit, "Muster hat eine Immobilie mit Kredit");
  const werteMit = (w) => p.werte.map((x) => (x.id === immo.id ? { ...x, ...w } : x)), schuldenMit = (k) => p.schulden.map((x) => (x.id === kredit.id ? { ...x, ...k } : x));
  assert.equal(mit({ werte: werteMit({ verkauf: "2026-02" }) }).immobilien, "pruefen");
  assert.equal(mit({ werte: werteMit({ stand: "2025-06" }) }).immobilien, "pruefen");
  assert.equal(mit({ schulden: schuldenMit({ ende: "2026-10" }) }).immobilien, "pruefen");
  assert.equal(mit({ schulden: schuldenMit({ stand: "2024-12" }) }).immobilien, "pruefen");
  assert.equal(mit({ schulden: schuldenMit({ stand: "2024-12" }) }).werte, basis(p).werte, "Kredit einer Immobilie zählt nicht bei Sonstigen Werten");
  // Sonstige Werte und freie Kredite
  assert.equal(mit({ werte: [...p.werte, { id: "wy", art: "wert", name: "Bild", klasse: "Sonstiges", wert: 500, stand: "2024-01", verkauf: null }] }).werte, "pruefen");
  assert.equal(mit({ schulden: [...p.schulden, { id: "kx", name: "Auto", heute: 5000, stand: JETZT, ende: "2026-05", restAmEnde: 0, rate: 200, objekt: null }] }).werte, "pruefen");
  // Banken: alte Bankdaten, Fehler des Bank-Hubs, Freigabe endet bald
  assert.equal(basis(p, { tageAlt: 2 }).konten, "ok"); assert.equal(basis(p, { tageAlt: 3 }).konten, "pruefen");
  assert.equal(basis(p, { hub: { fehler: "Der Bank-Hub ist gerade nicht erreichbar.", konten: [] } }).konten, "pruefen");
  assert.equal(basis(p, { hub: { fehler: null, konten: [{ gueltigBis: "2026-12-20T00:00:00Z" }] } }).konten, "pruefen", "13 Tage");
  assert.equal(basis(p, { hub: { fehler: null, konten: [{ gueltigBis: "2026-12-21T00:00:00Z" }] } }).konten, "ok", "14 Tage");
  assert.equal(basis(p, { hub: { fehler: null, konten: [{ gueltigBis: "2026-11-01T00:00:00Z" }] } }).konten, "pruefen", "abgelaufen");
  // Ziele: keine Stufe
  assert.equal(mit({ phasen: [] }).ziele, "pruefen");
});

test("Fehler beim Lesen des Formulars gehören zu ihrem Thema", () => {
  const plan = muster().plan, f0 = formAusPlan(plan);
  const lies = (aendere) => { const f = structuredClone(f0); aendere(f); const r = planAusForm(f, HEUTE, plan); assert.equal(r.themen.length, r.fehler.length); return r; };
  assert.deepEqual(lies(() => {}).themen, [], "Muster ohne Fehler");
  const faelle = [
    ["haushalt", (f) => { f.personen[0].geburt = ""; }],
    ["haushalt", (f) => { f.ende = "2020-01"; }],
    ["einkuenfte", (f) => { f.einnahmen.push({ name: "", betrag: "100", ab: "", bis: "", steigerung: "", person: "" }); }],
    ["einkuenfte", (f) => { f.einmal.push({ name: "Erbe", am: "", art: "zufluss", betrag: "100", ziele: [], person: "" }); }],
    ["ausgaben", (f) => { f.ausgaben.push({ name: "Neu", betrag: "abc", bis: "", person: "" }); }],
    ["ausgaben", (f) => { f.einmal.push({ name: "", am: "2030-01", art: "abfluss", betrag: "100", ziele: [], person: "" }); }],
    ["versicherungen", (f) => { f.versicherungen.push({ ...f.versicherungen[0], id: "", art: "beitrag", name: "Haftpflicht", beitrag: "" }); }],
    ["versicherungen", (f) => { f.versicherungen.push({ ...f.versicherungen[0], id: "", art: "auszahlung", name: "LV neu", verkauf: "", beitrag: "10", wert: "1000" }); }],
    ["immobilien", (f) => { f.immobilien[0].wert = "viel"; }],
    ["immobilien", (f) => { f.immobilien[0].kredite[0].ende = ""; }],
    ["immobilien", (f) => { Object.assign(f.immobilien[0].mieten[0], { ab: "2030-01", bis: "2029-01" }); }],
    ["renten", (f) => { f.renten.push({ name: "", betrag: "500", ab: "", bis: "", steigerung: "", person: "" }); }],
    ["werte", (f) => { f.werte.push({ id: "", name: "Bild", wert: "x", klasse: "Sonstiges", liquide: "nein", verkauf: "", kosten: "", ziele: [], person: "" }); }],
    ["werte", (f) => { f.kredite.push({ id: "", name: "Auto", heute: "5000", ende: "", restAmEnde: "", rate: "100", amEnde: "", person: "" }); }],
    ["annahmen", (f) => { f.renditen.aktien = "99"; }],
    ["annahmen", (f) => { f.korrektur = { ab: "x", bis: "", betrag: "" }; }],
    ["ziele", (f) => { f.phasen[0].betrag = "abc"; }],
  ];
  for (const [thema, aendere] of faelle) {
    const r = lies(aendere);
    assert.ok(r.fehler.length > 0, `${thema}: Fehler erwartet`);
    assert.deepEqual([...new Set(r.themen)], [thema], `${thema}: ${r.fehler.join(" | ")}`);
    const z = themenZustand({ plan: r.plan, fehlerThemen: r.themen, jetzt: JETZT, heute: HEUTE });
    assert.equal(z[thema], "pruefen", `${thema}: Kachel orange`);
  }
});
