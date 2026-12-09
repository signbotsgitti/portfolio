// Überblick: Zahlen für die erste Seite, Marken der Maßkette, Schreibweisen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ueberblick, entnahmenJahr, ergebnis, pruefe, eur, prozent, monatJahr, monat, datum, quoteText, fehlbetrag, tageZwischen, EREIGNIS_WORT } from "../public/lib/stand.js";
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
  const danach = (st.tage ?? []).filter((t) => t.d > "2026-06-30" && t.d <= "2026-12-07").reduce((s, t) => s + t.raus, 0);
  nahe(k.ist, danach + 36500 * (tageZwischen("2026-01-01", "2026-06-30") + 1) / (tageZwischen("2025-07-01", "2026-06-30") + 1), "Korrektur nur mit dem Teil in diesem Jahr");
  assert.equal(entnahmenJahr({ ...st, tage: [] }), null);
});

test("Prüfung des Datenstands", () => {
  assert.equal(pruefe(muster()), null); assert.ok(pruefe({ v: 99 })); assert.ok(pruefe(null));
});

test("Überblick: Vermögen, Entnahmen und Reichweite mit Lücke", () => {
  const st = muster(), u = ueberblick(st, "2026-12-08"), r = ergebnis(st);
  assert.equal(ergebnis(st), r, "gemerkt je Datenstand");
  assert.deepEqual(u.teile.map((t) => t.id), ["depots", "konten", "weitere"]); assert.equal(Math.round(u.gesamt), Math.round(r.depots + r.konten + 899000)); assert.equal(u.schulden, 204000); assert.equal(u.netto, u.gesamt - 204000);
  assert.equal(u.tageAlt, 1); assert.equal(u.alter, 57);
  assert.equal(u.entnahmen.plan, r.planPortfolioMonat); assert.equal(Math.round(u.entnahmen.bedarf), 4200 + 640 + 910 + 150, "Bedarf, feste Ausgaben und Raten"); assert.equal(u.entnahmen.einnahmen, 2030);
  const w = u.reichweite;
  assert.deepEqual([w.von, w.bis, w.reicht, w.lueckenlos, w.aufgebrauchtAb], [2026, 2066, true, false, null]); assert.equal(w.lueckeAb, r.lueckeAb); assert.equal(w.luecken.length, r.luecken.length);
  const arten = w.marken.map((m) => m.art);
  assert.ok(arten.includes("verkauf") && arten.includes("luecke") && arten.includes("ereignis")); assert.ok(!arten.includes("leer"));
  const luecke = w.marken.find((m) => m.art === "luecke"), l = r.luecken[0];
  assert.equal(luecke.monat, l.von); assert.equal(luecke.jahr, Number(l.von.slice(0, 4))); assert.ok(flach(luecke.text).includes(flach(eur(l.max / l.preis))), "Fehlbetrag in heutiger Kaufkraft"); assert.ok(l.preis > 1);
  assert.deepEqual(w.marken.map((m) => m.monat), [...w.marken.map((m) => m.monat)].sort(), "nach der Zeit geordnet");
  assert.ok(w.marken.filter((m) => m.art === "ereignis").every((m) => m.text === null), "viele Ereignisse: nur Striche");
  assert.match(w.sammel, /^2 Tilgungen, 1 Anschlussfinanzierung, 1 Zwischenfinanzierung, 1 Zufluss und 1 Abfluss zwischen 2029 und 20\d\d, einzeln im Plan\.$/);
});

test("Überblick: aufgebraucht, und ohne Lücke", () => {
  const leer = ueberblick(muster({ phasen: [{ ab: null, betrag: 9000 }] }), "2026-12-08").reichweite;
  assert.equal(leer.reicht, false); assert.match(leer.aufgebrauchtAb, /^20\d\d-\d\d$/); assert.equal(leer.marken.filter((m) => m.art === "leer").length, 1);
  const gut = ueberblick(muster({ phasen: [{ ab: null, betrag: 2000 }] }), "2026-12-08").reichweite;
  assert.deepEqual([gut.reicht, gut.lueckenlos, gut.lueckeAb, gut.luecken.length], [true, true, null, 0]);
  const zwei = ueberblick(muster({ einmal: [{ name: "Dach", am: "2029-05", betrag: -26000 }], schulden: [], werte: muster().plan.werte.filter((w) => w.art !== "auszahlung") }), "2026-12-08").reichweite;
  assert.equal(zwei.sammel, null); assert.ok(flach(zwei.marken.find((m) => m.art === "ereignis").text).startsWith("Abfluss Dach: 26.000 €"));
});
