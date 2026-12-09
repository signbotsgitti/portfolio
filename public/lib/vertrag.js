// Portfolio – Renditen eines Versicherungsvertrags aus seinen Eckdaten (rein, ohne Zugriff auf die Seite).
// Gerechnet wird mit einer monatlichen Zahlungsreihe und ihrem inneren Zinsfuß, ausgewiesen als Rendite im Jahr:
//   bisher   Beiträge seit Vertragsbeginn gegen den Rückkaufswert (wie gut der Vertrag gelaufen ist)
//   künftig  Rückkaufswert und restliche Beiträge gegen die Auszahlung oder die Rente (worauf es für die Entscheidung ankommt)
// Annahmen: Der Beitrag war und bleibt gleich hoch und wird am Monatsanfang gezahlt. Steuern stecken nur im Abzug
// „Kosten und Steuern“ der Auszahlung; Renten zählen vor Steuern.

const nr = (iso) => { const m = /^(\d{4})-(\d{2})/.exec(String(iso ?? "")); return m ? Number(m[1]) * 12 + Number(m[2]) - 1 : null; };
const zahl = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null);

/**
 * Innerer Zinsfuß einer Zahlungsreihe, als Rendite im Jahr (0.03 = 3 %).
 * zahlungen: [[monat, betrag]] mit Monat ab 0; Einzahlungen negativ, Auszahlungen positiv.
 * null, wenn es keine Einzahlung oder keine Auszahlung gibt oder die Rendite außerhalb von −90 % bis +800 % im Jahr liegt.
 */
export function zinsfuss(zahlungen) {
  const z = zahlungen.filter(([, x]) => x !== 0);
  if (!z.some(([, x]) => x < 0) || !z.some(([, x]) => x > 0)) return null;
  const barwert = (r) => z.reduce((s, [t, x]) => s + x / (1 + r) ** t, 0);
  let lo = -0.175, hi = 0.2; // im Monat
  if (!(barwert(lo) > 0) || !(barwert(hi) < 0)) return null;
  for (let i = 0; i < 80; i++) { const mitte = (lo + hi) / 2; if (barwert(mitte) > 0) lo = mitte; else hi = mitte; }
  return (1 + (lo + hi) / 2) ** 12 - 1;
}

/**
 * Renditen eines Vertrags.
 * v: { heute, beginn, stand, rueckkauf, beitrag, beitragBis, ablauf, kapital, kapitalGarantie, rente, renteGarantie, renteBis, kosten }
 *   Monate als "JJJJ-MM" (heute auch als Tag), Beträge in €, kosten in Prozent der Auszahlung.
 *   stand: Monat, zu dem der Rückkaufswert gilt (leer: heute). beitragBis: letzter Monat mit Beitrag (leer: bis zum Ablauf).
 *   renteBis: letzter Monat der Rente (das Ende der Rechnung).
 * Ergebnis: { ab, bisher, kuenftig }
 *   bisher:   { von, bis, monate, eingezahlt, rendite } oder null (es fehlen Beginn, Beitrag oder Rückkaufswert)
 *   kuenftig: { ab, ablauf, monate, beitraege, einsatz, faelle: [{ art, betrag, rendite, bis? }] } oder null
 *             art: "kapitalGarantie" | "kapital" | "renteGarantie" | "rente"; betrag: Auszahlung nach Kosten oder Rente im Monat
 */
export function vertragsRenditen(v) {
  const heute = nr(String(v.heute ?? "").slice(0, 7)), beginn = nr(v.beginn), stand = nr(v.stand) ?? heute, ablauf = nr(v.ablauf);
  const rueckkauf = zahl(v.rueckkauf), beitrag = zahl(v.beitrag) ?? 0, letzter = nr(v.beitragBis) ?? Infinity, kosten = (zahl(v.kosten) ?? 0) / 100;
  const iso = (n) => `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;

  let bisher = null;
  if (beginn !== null && stand !== null && stand > beginn && beitrag > 0 && rueckkauf !== null && rueckkauf >= 0) {
    const reihe = [];
    for (let m = beginn; m < stand && m <= letzter; m++) reihe.push([m - beginn, -beitrag]);
    reihe.push([stand - beginn, rueckkauf]);
    bisher = { von: iso(beginn), bis: iso(stand), monate: stand - beginn, eingezahlt: beitrag * (reihe.length - 1), rendite: zinsfuss(reihe) };
  }

  let kuenftig = null;
  if (stand !== null && ablauf !== null && ablauf > stand && rueckkauf !== null && rueckkauf >= 0) {
    const ein = rueckkauf > 0 ? [[0, -rueckkauf]] : [];
    let beitraege = 0;
    for (let m = stand; m < ablauf && m <= letzter; m++) { ein.push([m - stand, -beitrag]); beitraege += beitrag; }
    const t = ablauf - stand, bis = nr(v.renteBis), faelle = [];
    const kapital = (art, x) => { if (zahl(x) > 0) faelle.push({ art, betrag: x * (1 - kosten), rendite: zinsfuss([...ein, [t, x * (1 - kosten)]]) }); };
    const rente = (art, x) => {
      if (!(zahl(x) > 0) || bis === null || bis < ablauf) return;
      const reihe = [...ein];
      for (let m = ablauf; m <= bis; m++) reihe.push([m - stand, x]);
      faelle.push({ art, betrag: x, bis: iso(bis), rendite: zinsfuss(reihe) });
    };
    kapital("kapitalGarantie", v.kapitalGarantie); kapital("kapital", v.kapital);
    rente("renteGarantie", v.renteGarantie); rente("rente", v.rente);
    kuenftig = { ab: iso(stand), ablauf: iso(ablauf), monate: t, beitraege, einsatz: rueckkauf + beitraege, faelle };
  }
  return { ab: stand === null ? null : iso(stand), bisher, kuenftig };
}
