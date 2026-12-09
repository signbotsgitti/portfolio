// Renditen eines Versicherungsvertrags: innerer Zinsfuß und die Zahlungsreihen aus den Eckdaten
import { test } from "node:test";
import assert from "node:assert/strict";
import { zinsfuss, vertragsRenditen } from "../public/lib/vertrag.js";

const nah = (a, b, tol = 1e-9) => assert.ok(a !== null && Math.abs(a - b) < tol, `${a} statt ${b}`);

test("Zinsfuß: bekannte Fälle", () => {
  nah(zinsfuss([[0, -100], [24, 121]]), 0.10);              // 10 % im Jahr über zwei Jahre
  nah(zinsfuss([[0, -100], [12, 100]]), 0);                 // nur das Geld zurück
  nah(zinsfuss([[0, -100], [12, 90]]), -0.10);              // Verlust
  // Sparplan: 120 Monate je 100 € am Monatsanfang, Endwert bei 0,5 % im Monat
  const r = 0.005, endwert = 100 * (1 + r) * (((1 + r) ** 120 - 1) / r);
  nah(zinsfuss([...Array.from({ length: 120 }, (_, m) => [m, -100]), [120, endwert]]), (1 + r) ** 12 - 1);
  // Rente: 50.000 € Einsatz, 240 Monate Rente aus 0,3 % im Monat
  const q = 0.003, rente = 50000 * q / (1 - (1 + q) ** -240);
  nah(zinsfuss([[0, -50000], ...Array.from({ length: 240 }, (_, m) => [m + 1, rente])]), (1 + q) ** 12 - 1);
  assert.equal(zinsfuss([[0, -100]]), null); assert.equal(zinsfuss([[0, 100], [5, 20]]), null); assert.equal(zinsfuss([]), null);
  assert.equal(zinsfuss([[0, -100], [1, 1000]]), null);     // außerhalb des Bereichs
});

test("Vertrag: bisher und künftig", () => {
  const r = 0.004, beitrag = 150;
  // Vertrag seit 01/2010, Rückkaufswert zum 12/2026 genau der Endwert bei 0,4 % im Monat
  const monateBisher = (2026 - 2010) * 12 + 11, rueckkauf = beitrag * (1 + r) * (((1 + r) ** monateBisher - 1) / r);
  // künftig: bis 12/2036 weiterzahlen, Auszahlung genau der Endwert bei 0,4 % im Monat
  const n = 120, kapital = rueckkauf * (1 + r) ** n + beitrag * (1 + r) * (((1 + r) ** n - 1) / r);
  const e = vertragsRenditen({ heute: "2026-12-07", beginn: "2010-01", stand: "", rueckkauf, beitrag, beitragBis: "", ablauf: "2036-12", kapital, kapitalGarantie: rueckkauf + beitrag * n, kosten: 0 });
  assert.equal(e.ab, "2026-12");
  assert.deepEqual([e.bisher.von, e.bisher.bis, e.bisher.monate, e.bisher.eingezahlt], ["2010-01", "2026-12", monateBisher, beitrag * monateBisher]);
  nah(e.bisher.rendite, (1 + r) ** 12 - 1);
  assert.deepEqual([e.kuenftig.ab, e.kuenftig.ablauf, e.kuenftig.monate, e.kuenftig.beitraege], ["2026-12", "2036-12", n, beitrag * n]);
  nah(e.kuenftig.einsatz, rueckkauf + beitrag * n, 1e-6);
  assert.deepEqual(e.kuenftig.faelle.map((f) => f.art), ["kapitalGarantie", "kapital"]);
  nah(e.kuenftig.faelle[1].rendite, (1 + r) ** 12 - 1);
  nah(e.kuenftig.faelle[0].rendite, 0);                      // garantiert nur das Eingesetzte zurück
});

test("Vertrag: Stand des Rückkaufswerts, Beitragsende, Kosten, Rente", () => {
  // Rückkaufswert von 06/2024: die Beiträge seither zählen zum künftigen Einsatz; Beitrag endet 12/2030, Ablauf 06/2034
  const e = vertragsRenditen({ heute: "2026-12-07", beginn: "2005-06", stand: "2024-06", rueckkauf: 30000, beitrag: 100, beitragBis: "2030-12", ablauf: "2034-06", kapital: 50000, kosten: 10, rente: 200, renteGarantie: 150, renteBis: "2054-05" });
  assert.equal(e.ab, "2024-06");
  assert.equal(e.bisher.monate, 19 * 12); assert.equal(e.bisher.eingezahlt, 100 * 19 * 12);
  const beitragsMonate = (2030 - 2024) * 12 + 7;             // 06/2024 bis 12/2030, beide eingeschlossen
  assert.equal(e.kuenftig.beitraege, 100 * beitragsMonate); assert.equal(e.kuenftig.monate, 120);
  const k = e.kuenftig.faelle.find((f) => f.art === "kapital");
  assert.equal(k.betrag, 45000);                             // 10 % Kosten und Steuern
  nah(k.rendite, zinsfuss([[0, -30000], ...Array.from({ length: beitragsMonate }, (_, m) => [m, -100]), [120, 45000]]));
  const rg = e.kuenftig.faelle.find((f) => f.art === "renteGarantie"), re = e.kuenftig.faelle.find((f) => f.art === "rente");
  assert.equal(rg.bis, "2054-05"); assert.ok(re.rendite > rg.rendite);
  nah(re.rendite, zinsfuss([[0, -30000], ...Array.from({ length: beitragsMonate }, (_, m) => [m, -100]), ...Array.from({ length: 240 }, (_, m) => [120 + m, 200])]));
  // beitragsfreier Vertrag: bisher nicht bestimmbar (kein Beitrag), künftig nur aus dem Rückkaufswert
  const frei = vertragsRenditen({ heute: "2026-12-07", beginn: "2000-01", rueckkauf: 20000, ablauf: "2031-12", kapital: 20000 * 1.03 ** 5 });
  assert.equal(frei.bisher, null); assert.equal(frei.kuenftig.beitraege, 0); nah(frei.kuenftig.faelle[0].rendite, 0.03);
});

test("Vertrag: fehlende Angaben", () => {
  const ohne = vertragsRenditen({ heute: "2026-12-07", beitrag: 100, ablauf: "2036-12", kapital: 30000 });
  assert.equal(ohne.bisher, null); assert.equal(ohne.kuenftig, null);       // ohne Rückkaufswert keine Rendite
  const null0 = vertragsRenditen({ heute: "2026-12-07", rueckkauf: 0, beitrag: 100, ablauf: "2036-12", kapital: 15000 });
  assert.ok(null0.kuenftig.faelle[0].rendite > 0);                           // Rückkaufswert 0: nur die Beiträge sind der Einsatz
  assert.equal(vertragsRenditen({ heute: "2026-12-07", rueckkauf: 5000, ablauf: "2026-12", kapital: 6000 }).kuenftig, null);  // Ablauf schon erreicht
  assert.deepEqual(vertragsRenditen({ heute: "2026-12-07", rueckkauf: 5000, ablauf: "2030-12" }).kuenftig.faelle, []);        // keine Auszahlung eingetragen
  assert.deepEqual(vertragsRenditen({ heute: "2026-12-07", rueckkauf: 5000, ablauf: "2030-12", rente: 100 }).kuenftig.faelle, []); // Rente ohne Ende der Rechnung
});
