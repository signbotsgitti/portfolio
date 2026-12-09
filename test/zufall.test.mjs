// Erfolgsquote: Verläufe mit schwankenden Renditen. Gleiche Saat, gleiches Ergebnis; ohne Schwankung wie die Hochrechnung.
import { test } from "node:test";
import assert from "node:assert/strict";
import { verlaeufe, wasWaereWenn, rechneSchrittweise, faelle, jahresfaktor, mulberry32, normalQuelle, schwankungKlasse, LAEUFE, SAAT } from "../public/lib/zufall.js";
import { rechne } from "../public/lib/rechnung.js";
import { muster, musterPlan, AKTIEN } from "./_muster.mjs";

const N = 300;
const nah = (a, b, tol, was) => assert.ok(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b}`);
const RUHIG = { aktien: 0, anleihen: 0, geldmarkt: 0, gold: 0, immobilien: 0, sonstiges: 0, konten: 0 };

test("Zufall: gleiche Saat gibt gleiche Zahlen, Normalverteilung stimmt im Mittel", () => {
  const a = mulberry32(7), b = mulberry32(7); for (let i = 0; i < 5; i++) assert.equal(a(), b());
  const n = normalQuelle(mulberry32(1)); let s = 0, q = 0; for (let i = 0; i < 20000; i++) { const x = n(); s += x; q += x * x; }
  nah(s / 20000, 0, 0.03, "Mittel"); nah(q / 20000, 1, 0.05, "Streuung");
  assert.equal(jahresfaktor(0.05, 0, 3), 1.05, "ohne Schwankung genau die Rendite");
  let m = 0; const z = normalQuelle(mulberry32(2)); for (let i = 0; i < 40000; i++) m += jahresfaktor(0.07, 0.15, z()); nah(m / 40000, 1.07, 0.004, "im Mittel 1 + Rendite");
  assert.equal(schwankungKlasse({ schwankungen: { aktien: 20 } }, AKTIEN), 0.2); assert.equal(schwankungKlasse({}, AKTIEN), 0.15);
});

test("Verläufe: drei Ausgänge, die zusammen alle Verläufe ergeben", () => {
  const st = muster(), a = verlaeufe(st, { anzahl: N }), b = verlaeufe(st, { anzahl: N }), c = verlaeufe(st, { anzahl: N, saat: SAAT + 1 });
  assert.deepEqual(a, b, "gleiche Saat, gleiches Ergebnis"); assert.notDeepEqual(a.band.nominal.p50, c.band.nominal.p50);
  assert.equal(a.laeufe, N); nah(a.quote + a.aufgebraucht, 1, 1e-12, "reicht oder aufgebraucht"); nah(a.ohneLuecke + a.mitLuecke, a.quote, 1e-12, "ohne und mit Lücke");
  assert.ok(a.ohneLuecke > 0 && a.mitLuecke > 0 && a.aufgebraucht > 0, "der Musterfall hat alle drei Ausgänge");
  assert.match(a.lueckeJedesZehnte, /^\d{4}-\d{2}$/);
  const r = rechne(st);
  for (const art of ["nominal", "real"]) for (const p of ["p10", "p50", "p90"]) assert.equal(a.band[art][p].length, r.jahre.length);
  assert.equal(a.band.nominal.p50[0], r.nettoVermoegen); assert.ok(a.band.nominal.p10.every((v, i) => v <= a.band.nominal.p90[i]));
  const roh = verlaeufe(st, { anzahl: N, roh: true, mitBahn: false });
  assert.equal(roh.band, null); assert.equal(roh.luecke.length, N); nah(roh.luecke.filter((x) => x === null).length / N, a.ohneLuecke, 1e-12, "je Verlauf");
});

test("Verläufe ohne Schwankung: jeder Verlauf ist die Hochrechnung", () => {
  for (const aenderung of [{}, { phasen: [{ ab: null, betrag: 2500 }] }, { phasen: [{ ab: null, betrag: 7000 }] }]) {
    const st = muster({ ...aenderung, schwankungen: RUHIG, inflation: 0 }), r = rechne(st), e = verlaeufe(st, { anzahl: 20 });
    assert.equal(e.quote, r.aufgebrauchtAb ? 0 : 1); assert.equal(e.ohneLuecke, r.lueckeAb ? 0 : 1); assert.equal(e.lueckeJedesZehnte, r.lueckeAb);
    r.jahre.forEach((z, i) => { nah(e.band.nominal.p10[i], z[1] - z[7], 1e-6, `Jahr ${z[0]} unten`); nah(e.band.nominal.p90[i], z[1] - z[7], 1e-6, `Jahr ${z[0]} oben`); });
  }
});

test("Eine fest vereinbarte Auszahlung schwankt nicht", () => {
  const police = (auszahlung) => ({ id: "w1", art: "auszahlung", name: "Police", klasse: "Sonstiges", wert: 50000, stand: "2026-12", verkauf: "2030-06", kosten: 0, liquide: false, ...(auszahlung ? { auszahlung } : {}) });
  const plan = (w) => musterPlan({ werte: [w], schulden: [], einnahmen: [], einmal: [], ausgaben: [], phasen: [{ ab: null, betrag: 0 }], inflation: 0, renditen: { sonstiges: 3, konten: 0, aktien: 0 }, renditeAllgemein: 0, schwankungen: { ...RUHIG, sonstiges: 20 }, ende: "2031-12" });
  const st = (w) => ({ v: 1, heute: "2026-12-07", konten: [{ name: "Konto", nr: "…1", saldo: 1000 }], depots: [], verlauf: [], tage: [], plan: plan(w) });
  const fest = verlaeufe(st(police(80000)), { anzahl: 200 }), frei = verlaeufe(st(police(null)), { anzahl: 200 });
  const ende = fest.band.nominal.p10.length - 1;
  nah(fest.band.nominal.p10[ende], 81000, 1e-6, "fest: unten"); nah(fest.band.nominal.p90[ende], 81000, 1e-6, "fest: oben");
  assert.ok(frei.band.nominal.p90[ende] - frei.band.nominal.p10[ende] > 10000, "ohne feste Auszahlung schwankt der Wert mit seiner Klasse");
});

test("Was wäre, wenn: der Plan und fünf Fälle, in Schritten dasselbe", async () => {
  const st = muster();
  assert.deepEqual(faelle(st.plan).map((f) => f.id), ["bedarf+", "bedarf-", "rendite-", "rendite+", "inflation+"]);
  const f = faelle(st.plan);
  assert.deepEqual(f[0].plan.phasen.map((p) => Math.round(p.betrag)), [4620, 3960]); assert.equal(f[2].plan.renditen.aktien, 6); assert.equal(f[2].plan.renditen.konten, 0, "Konten bleiben"); assert.equal(f[4].plan.inflation, 3.5);
  assert.equal(st.plan.phasen[0].betrag, 4200, "der Plan selbst bleibt unverändert");
  const gemeldet = [];
  await rechneSchrittweise(st, (art, daten) => gemeldet.push([art, daten]), () => true, () => Promise.resolve());
  assert.deepEqual(gemeldet.map((g) => g[0]), ["erfolg", "tabelle"]);
  const [erfolg, tabelle] = [gemeldet[0][1], gemeldet[1][1]];
  assert.equal(erfolg.laeufe, LAEUFE); assert.deepEqual(tabelle.map((t) => t.id), ["plan", "bedarf+", "bedarf-", "rendite-", "rendite+", "inflation+"]);
  const r = rechne(st);
  assert.deepEqual([tabelle[0].lueckeAb, tabelle[0].aufgebrauchtAb, Math.round(tabelle[0].nachhaltig), tabelle[0].quote, tabelle[0].ohneLuecke], [r.lueckeAb, r.aufgebrauchtAb, Math.round(r.nachhaltigMonat), erfolg.quote, erfolg.ohneLuecke]);
  // je Fall die Aufteilung der Verläufe: ohne Lücke + mit zeitweiser Lücke + aufgebraucht = 1, Erfolgsquote = ohne + mit
  assert.deepEqual([tabelle[0].mitLuecke, tabelle[0].aufgebraucht], [erfolg.mitLuecke, erfolg.aufgebraucht]);
  for (const t of tabelle) {
    assert.ok(Math.abs(t.ohneLuecke + t.mitLuecke + t.aufgebraucht - 1) < 1e-12, `${t.id}: Teile ergeben zusammen 1`);
    assert.ok(Math.abs(t.quote - t.ohneLuecke - t.mitLuecke) < 1e-12, `${t.id}: Erfolgsquote = ohne + mit Lücke`);
    assert.ok([t.ohneLuecke, t.mitLuecke, t.aufgebraucht].every((x) => x >= 0 && x <= 1), `${t.id}: Anteile zwischen 0 und 1`);
  }
  assert.ok(tabelle[1].aufgebraucht >= tabelle[0].aufgebraucht && tabelle[0].aufgebraucht >= tabelle[2].aufgebraucht, "mehr Bedarf, öfter aufgebraucht");
  assert.ok(tabelle[1].quote <= tabelle[0].quote && tabelle[0].quote <= tabelle[2].quote, "mehr Bedarf, weniger Erfolg");
  assert.ok(tabelle[3].quote <= tabelle[0].quote && tabelle[0].quote <= tabelle[4].quote, "weniger Rendite, weniger Erfolg");
  assert.deepEqual(wasWaereWenn(st), tabelle);
  // ein neuerer Auftrag bricht den älteren ab
  const still = []; await rechneSchrittweise(st, (art) => still.push(art), () => false, () => Promise.resolve()); assert.deepEqual(still, []);
});
