// Portfolio – Renditen eines Versicherungsvertrags aus seinen Eckdaten (rein, ohne Zugriff auf die Seite).
// Gerechnet wird mit einer monatlichen Zahlungsreihe und ihrem inneren Zinsfuß, ausgewiesen als Rendite im Jahr:
//   bisher   Beiträge seit Vertragsbeginn gegen den Rückkaufswert (wie gut der Vertrag gelaufen ist)
//   künftig  Rückkaufswert und restliche Beiträge gegen die Auszahlung oder die Rente (worauf es für die Entscheidung ankommt)
// Annahmen: Der Beitrag wird am Monatsanfang gezahlt. Ohne Dynamik war und bleibt er gleich hoch. Mit Dynamik ist der
// eingetragene Beitrag der heutige; er stieg und steigt an jedem Jahrestag des Vertragsbeginns um den Prozentsatz (außer in
// den Jahren, in denen die Erhöhung ausgesetzt war), frühere Beiträge werden daraus zurückgerechnet. Steuern stecken nur im
// Abzug „Kosten und Steuern“ der Auszahlung; Renten zählen vor Steuern.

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
 * v: { heute, beginn, stand, rueckkauf, beitrag, beitragBis, ablauf, kapital, kapitalGarantie, rente, renteGarantie, renteBis, kosten,
 *      dynamik (Prozent im Jahr), ausgesetzt ([Jahre ohne Erhöhung]) }
 *   Monate als "JJJJ-MM" (heute auch als Tag), Beträge in €, kosten in Prozent der Auszahlung.
 *   stand: Monat, zu dem der Rückkaufswert gilt (leer: heute). beitragBis: letzter Monat mit Beitrag (leer: bis zum Ablauf).
 *   renteBis: letzter Monat der Rente (das Ende der Rechnung).
 * Ergebnis: { ab, bisher, kuenftig }
 *   bisher:   { von, bis, monate, eingezahlt, rendite, startBeitrag } oder null (es fehlen Beginn, Beitrag oder Rückkaufswert)
 *   dynamik:  Prozentsatz, mit dem gerechnet wurde (0: ohne; auch wenn für die Dynamik der Vertragsbeginn fehlt)
 *   kuenftig: { ab, ablauf, monate, beitraege, einsatz, faelle: [{ art, betrag, rendite, bis? }] } oder null
 *             art: "kapitalGarantie" | "kapital" | "renteGarantie" | "rente"; betrag: Auszahlung nach Kosten oder Rente im Monat
 */
export function vertragsRenditen(v) {
  const heute = nr(String(v.heute ?? "").slice(0, 7)), beginn = nr(v.beginn), stand = nr(v.stand) ?? heute, ablauf = nr(v.ablauf);
  const rueckkauf = zahl(v.rueckkauf), beitrag = zahl(v.beitrag) ?? 0, letzter = nr(v.beitragBis) ?? Infinity, kosten = (zahl(v.kosten) ?? 0) / 100;
  const iso = (n) => `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
  // Beitrag in einem Monat: der heutige, mal (1 + Dynamik) hoch (Erhöhungen bis zu diesem Monat minus Erhöhungen bis heute)
  const dynamik = beginn !== null && heute !== null && zahl(v.dynamik) > 0 ? v.dynamik : 0, ausgesetzt = new Set((v.ausgesetzt ?? []).map(Number));
  const erhoehungen = (m) => { let n = 0; for (let a = beginn + 12; a <= m; a += 12) if (!ausgesetzt.has(Math.floor(a / 12))) n += 1; return n; };
  const heuteErh = dynamik ? erhoehungen(heute) : 0;
  const beitragIn = (m) => (dynamik ? beitrag * (1 + dynamik / 100) ** (erhoehungen(m) - heuteErh) : beitrag);

  let bisher = null;
  if (beginn !== null && stand !== null && stand > beginn && beitrag > 0 && rueckkauf !== null && rueckkauf >= 0) {
    const reihe = [];
    let eingezahlt = 0;
    for (let m = beginn; m < stand && m <= letzter; m++) { const x = beitragIn(m); reihe.push([m - beginn, -x]); eingezahlt += x; }
    reihe.push([stand - beginn, rueckkauf]);
    bisher = { von: iso(beginn), bis: iso(stand), monate: stand - beginn, eingezahlt, rendite: zinsfuss(reihe), startBeitrag: beitragIn(beginn) };
  }

  let kuenftig = null;
  if (stand !== null && ablauf !== null && ablauf > stand && rueckkauf !== null && rueckkauf >= 0) {
    const ein = rueckkauf > 0 ? [[0, -rueckkauf]] : [];
    let beitraege = 0;
    for (let m = stand; m < ablauf && m <= letzter; m++) { const x = beitragIn(m); if (x > 0) ein.push([m - stand, -x]); beitraege += x; }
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
  return { ab: stand === null ? null : iso(stand), bisher, kuenftig, dynamik };
}
