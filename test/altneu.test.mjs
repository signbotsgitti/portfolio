// Die neue Rechnung muss in allen Fällen, an deren Regeln sich nichts geändert hat, dasselbe liefern wie Fassung 0.8
// (test/alt/rechnung-v08.js): keine Lücke, Kreditraten zählen in beiden gleich, nichts Vergangenes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rechne as alt } from "./alt/rechnung-v08.js";
import { rechne as neu } from "../public/lib/rechnung.js";

const AK = "Aktien & Aktienfonds", AN = "Anleihen", GO = "Gold & Rohstoffe", SO = "Sonstiges";
const fx = (n) => JSON.parse(readFileSync(new URL(`./fixtures/stand-${n}.json`, import.meta.url), "utf8"));
const ZUS = [
  {}, { inflation: 2.5 }, { reihenfolge: "anteilig", inflation: 1.5 },
  { inflation: 2, einmal: [{ name: "Auszahlung", alter: 65, betrag: 230000, ziele: [{ klasse: AK, anteil: 60 }, { klasse: SO, anteil: 25 }] }, { name: "Dach", alter: 60, betrag: -40000 }] },
  { ausgabenImBedarf: false, ausgaben: [{ name: "A", betrag: 300, bis: 64 }, { name: "B", betrag: 150, bis: null }], schulden: [{ name: "K1", heute: 120000, ende: "2033-07", restAmEnde: 95000, rate: 600, tilgungAus: AN }, { name: "K2", heute: 50000, ende: "2028-11", restAmEnde: 30000, rate: 250, anschluss: { zins: 1, tilgung: 40 } }] },
  { inflation: 2, ausgabenImBedarf: false, schulden: [{ name: "K1", heute: 172000, ende: "2032-08", restAmEnde: 143000, rate: 650, anschluss: { zins: 3.6, tilgung: 2, abloesung: "2037-02", abloesungAus: SO } }, { name: "K3", heute: 9000, ende: "2029-05", restAmEnde: 9000, anschluss: { zins: 5, tilgung: 0 } }] },
  { inflation: 2.5, werte: [{ name: "Haus", klasse: "Immobilien", wert: 300000, verkaufAlter: 63, kosten: 6, ziele: [{ klasse: AK, anteil: 50 }, { klasse: AN, anteil: 30 }] }, { name: "Beteiligung", klasse: SO, wert: 40000, verkaufAlter: 60, kosten: 0, ziele: [{ klasse: GO, anteil: 100 }] }, { name: "Wohnung", klasse: "Immobilien", wert: 150000, verkaufAlter: null }, { name: "Münzen", klasse: GO, wert: 20000 }] },
  { einnahmen: [{ name: "Miete", ab: 50, bis: 70, betrag: 900, steigerung: 1 }, { name: "Rente", ab: 67, bis: null, betrag: 2100, steigerung: null }], inflation: 2 },
];

test("Neue Rechnung gleich der alten, wo sich die Regeln nicht geändert haben", () => {
  let faelle = 0, max = 0;
  for (const reich of [0, 4e6]) for (const n of ["basis", "knapp", "schlicht", "ueberschuss"]) for (const [zi, zus] of ZUS.entries()) {
    const s = fx(n); s.plan = { ...s.plan, ...zus }; s.konten[0].saldo += reich;
    if (s.plan.ausgabenImBedarf !== false) for (const k of s.plan.schulden ?? []) k.rate = 0; // die neue Fassung zählt Raten immer dazu
    const a = alt(s), b = neu(s), wo = `${n} ${zi} ${reich}`;
    if (a.reichtBis !== null || b.lueckeAb !== null) { assert.ok(a.reichtBis !== null && b.lueckeAb !== null, `${wo}: beide Fassungen sehen die Lücke`); continue; }
    faelle += 1;
    assert.equal(a.jahre.length, b.jahre.length, wo);
    a.jahre.forEach((za, i) => {
      const zb = b.jahre[i];
      assert.equal(zb[0], a.geburtsjahr + za[0], `${wo}: Jahr`); assert.equal(za[10].length, zb[10].length, `${wo}: Töpfe`);
      for (const c of [1, 2, 3, 5, 6, 7, 8, 9]) max = Math.max(max, Math.abs(za[c] - zb[c]));
      za[10].forEach((x, k) => { max = Math.max(max, Math.abs(x - zb[10][k])); });
    });
    assert.equal(a.verkaeufe.length, b.verkaeufe.length, wo); assert.equal(a.ereignisse.length, b.ereignisse.length, wo);
    assert.ok(Math.abs(a.nachhaltigMonat - b.nachhaltigMonat) < 0.01, `${wo}: dauerhaft möglich`);
    assert.ok(Math.abs(a.gesamt - b.gesamt) < 1e-6 && Math.abs(a.bedarfMonat - b.bedarfMonat) < 1e-6 && Math.abs(a.einnahmenMonat - b.einnahmenMonat) < 1e-6, `${wo}: Kopfzahlen`);
  }
  assert.ok(faelle >= 35, `nur ${faelle} Fälle ohne Lücke`); assert.ok(max < 1e-6, `größte Abweichung ${max} €`);
});
