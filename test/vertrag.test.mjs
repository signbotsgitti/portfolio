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

test("Vertrag mit Dynamik: frühere Beiträge zurückgerechnet, künftige steigen", () => {
  // Beginn 03/2010, heute 12/2026, 4 % Dynamik: bis heute 16 Erhöhungen (03/2011 … 03/2026); heutiger Beitrag 200 €
  const basis = { heute: "2026-12-07", beginn: "2010-03", rueckkauf: 30000, beitrag: 200, ablauf: "2030-03", kapital: 45000, dynamik: 4 };
  const e = vertragsRenditen(basis), f = 1.04;
  assert.equal(e.dynamik, 4); nah(e.bisher.startBeitrag, 200 / f ** 16, 1e-9);
  // eingezahlt: 12 Monate je Stufe für 16 Stufen (03/2010 … 02/2026), dann 9 Monate zum heutigen Beitrag (03/2026 … 11/2026)
  let summe = 0; for (let k = 0; k < 16; k++) summe += 12 * 200 / f ** (16 - k); summe += 9 * 200;
  nah(e.bisher.eingezahlt, summe, 1e-6);
  // künftig: 12/2026 … 02/2027 je 200 €, dann je 12 Monate mit 208, 216,32 und 224,97 € (bis 02/2030)
  nah(e.kuenftig.beitraege, 3 * 200 + 12 * 200 * f + 12 * 200 * f ** 2 + 12 * 200 * f ** 3, 1e-6);
  // mit Dynamik wurde früher weniger gezahlt: die bisherige Rendite liegt höher als bei gleichbleibendem Beitrag
  const ohne = vertragsRenditen({ ...basis, dynamik: 0 });
  assert.ok(e.bisher.rendite > ohne.bisher.rendite && e.bisher.eingezahlt < ohne.bisher.eingezahlt && e.kuenftig.beitraege > ohne.kuenftig.beitraege);
  assert.equal(ohne.dynamik, 0); assert.equal(ohne.bisher.startBeitrag, 200);
  // ausgesetzte Jahre: 2015 und 2020 ohne Erhöhung, also 14 statt 16
  const aus = vertragsRenditen({ ...basis, ausgesetzt: [2015, 2020] });
  nah(aus.bisher.startBeitrag, 200 / f ** 14, 1e-9); assert.ok(aus.bisher.eingezahlt > e.bisher.eingezahlt);
  // Rückkaufswert mit älterem Stand: die Beiträge zwischen Stand und heute sind die damaligen
  const alt = vertragsRenditen({ ...basis, stand: "2024-03" });
  nah(alt.kuenftig.beitraege - e.kuenftig.beitraege, 12 * 200 / f ** 2 + 12 * 200 / f + 9 * 200, 1e-6);
  // ohne Vertragsbeginn lässt sich die Dynamik nicht rechnen
  assert.equal(vertragsRenditen({ ...basis, beginn: "" }).dynamik, 0);
});
