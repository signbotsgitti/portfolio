// Tragweite – Messung: was Depots und Konten wirklich gebracht haben, zusammen und je Assetklasse.
// Rein (ohne DOM, ohne Netz, ohne Abhängigkeiten), in Node getestet.
//
// Die App hält dazu eine eigene Folge von Messpunkten (Fach „messung“, verschlüsselt wie der Datenstand). Ein Messpunkt
// entsteht je Datenstand vom Surface (siehe messpunkt in lib/bankhub.js) und enthält keine IBANs und keine Buchungstexte:
//   d     Tag der Bewertung "JJJJ-MM-TT" (Stand der Bankdaten)
//   dep   Depots zusammen, kon Konten zusammen (zum Tag d)
//   s     Kennung der gemessenen Konten und Depots; ändert sie sich, ist der Zeitraum davor nicht vergleichbar
//   pos   je ISIN [Stück, Wert in €, Klasse kurz]
//   nf    seit dem vorigen Punkt: was die gemessenen Konten nach außen verlassen hat, abzüglich dessen, was von außen kam
//   aus   seit dem vorigen Punkt: Ausschüttungen und Zinsen je ISIN; zins: Zinsen auf Konten;
//         ausOhne: als Ertrag erkannt, aber nicht sicher zugeordnet (zählt wie Geld von außen)
//   neu   1: Der Zeitraum vor diesem Punkt wird nicht gemessen (erster Punkt, andere Konten, Geldflüsse unbekannt)
//
// Depotüberträge trägt der Nutzer von Hand ein: [{ id, d, wert, ab }] (ab: 1 = Abgang, sonst Zugang). Wertpapiere kommen
// dabei ohne Geldbuchung ins Depot oder verlassen es; ohne den Eintrag sähe der höhere Depotwert wie Gewinn aus. Sie
// stehen neben den Messpunkten und zählen bei der Auswertung als Geldfluss ihres Tages (auch für ältere Punkte).
//
// Gerechnet wird zeitgewichtet. Zusammen: (Wert am Ende + Abflüsse) / Wert am Anfang, je Zeitraum verkettet. Je Klasse:
// Wert je Stück am Ende gegen Wert je Stück am Anfang, gewichtet mit dem Wert am Anfang. Käufe und Verkäufe ändern nur
// die Stückzahl und zählen deshalb nicht als Rendite.

const tagNr = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
export const tageZwischen = (von, bis) => Math.round(tagNr(bis) - tagNr(von));
const cent = (x) => Math.round(x * 100) / 100;

/**
 * Kennung eines Kontos oder Depots für die Auswahl, was zur Gesamtrendite zählt: die letzten vier Ziffern, ohne sie der
 * Name. Ein Konto hat dieselbe Kennung, ob sein Kontostand vom Surface oder aus dem Bank-Hub kommt.
 */
export const kontoKennung = (k) => `k${k?.nr || k?.name || ""}`;
export const depotKennung = (d) => `d${d?.nr || d?.name || ""}`;
/** Depotüberträge nach von bis einschließlich bis, netto nach außen: Abgang positiv, Zugang negativ. */
export function uebertragNetto(uebertraege, von, bis) {
  let s = 0;
  for (const x of uebertraege ?? []) if (x?.wert > 0 && x.d > von && x.d <= bis) s += x.ab ? x.wert : -x.wert;
  return s;
}

export const VOLL_TAGE = 45;      // so lange bleibt jeder Messpunkt; von älteren der erste überhaupt und der letzte je Monat
export const JAHRESWERT_AB = 180; // ab so vielen gemessenen Tagen wird auf ein Jahr hochgerechnet

/** Der Messpunkt, auf den sich ein neuer Punkt zum Tag d bezieht: der letzte davor. */
export function vorgaenger(punkte, d) {
  const p = punkte ?? [];
  for (let i = p.length - 1; i >= 0; i--) if (p[i].d < d) return p[i];
  return null;
}

/** Zwei aufeinanderfolgende Punkte zu einem: Bewertung des späteren, Flüsse und Erträge beider. */
function vereine(frueher, spaeter) {
  const aus = { ...(frueher.aus ?? {}) };
  for (const [isin, b] of Object.entries(spaeter.aus ?? {})) aus[isin] = cent((aus[isin] ?? 0) + b);
  const p = { ...spaeter, nf: cent((frueher.nf ?? 0) + (spaeter.nf ?? 0)) };
  if (Object.keys(aus).length) p.aus = aus;
  if ((frueher.zins ?? 0) + (spaeter.zins ?? 0)) p.zins = cent((frueher.zins ?? 0) + (spaeter.zins ?? 0));
  if ((frueher.ausOhne ?? 0) + (spaeter.ausOhne ?? 0)) p.ausOhne = cent((frueher.ausOhne ?? 0) + (spaeter.ausOhne ?? 0));
  if (frueher.neu || spaeter.neu) p.neu = 1;
  return p;
}

/** Hält die Folge klein: alle Punkte der letzten VOLL_TAGE Tage, davor der erste überhaupt und der letzte je Monat. */
export function duenne(punkte) {
  if (punkte.length <= 2) return punkte;
  const neuester = punkte[punkte.length - 1].d, aus = [];
  let offen = null; // ausgelassene Punkte: Ihre Flüsse übernimmt der nächste, der bleibt
  for (let i = 0; i < punkte.length; i++) {
    const p = punkte[i], naechster = punkte[i + 1];
    const bleibt = i === 0 || !naechster || tageZwischen(p.d, neuester) <= VOLL_TAGE || naechster.d.slice(0, 7) !== p.d.slice(0, 7);
    const q = offen ? vereine(offen, p) : p;
    if (bleibt) { aus.push(q); offen = null; } else offen = q;
  }
  return aus;
}

/** Nimmt einen neuen Messpunkt auf. Derselbe Tag ersetzt den letzten Punkt; ein älterer Tag als der letzte ändert nichts. */
export function fuegeEin(punkte, p) {
  const alt = punkte ?? [], letzter = alt[alt.length - 1];
  if (letzter && letzter.d > p.d) return alt;
  return duenne([...(letzter && letzter.d === p.d ? alt.slice(0, -1) : alt), p]);
}

/**
 * Wertet die Messpunkte aus. klasseVon(isin, kurzGespeichert) nennt die Klasse eines Papiers (kurz, wie "aktien"); so gilt
 * für die ganze Messung die heutige Zuordnung, und für verkaufte Papiere die zuletzt gespeicherte.
 * uebertraege: Depotüberträge von Hand (siehe oben); sie zählen im Zeitraum ihres Tages als Geldfluss.
 * Ergebnis:
 *   punkte, erster (Tag des ersten Punkts), seit/bis (gemessener Zeitraum), tage (gemessene Tage), uebersprungen (Tage ohne Messung),
 *   twr (zeitgewichtet, Depots und Konten zusammen), twrProJahr (ab JAHRESWERT_AB Tagen), ertrag in €, fluss (netto nach außen),
 *   klassen: { kurz: { seit, bis, tage, kurs (nur Wert je Stück), gesamt (mit Ausschüttungen und Zinsen), proJahr, ausschuettung } },
 *   ausOhne (Erträge ohne sichere Zuordnung, nicht eingerechnet).
 */
export function auswertung(punkte, klasseVon = (isin, kurz) => kurz, uebertraege = []) {
  const P = punkte ?? [];
  const aus = { punkte: P.length, erster: P[0]?.d ?? null, seit: null, bis: P[P.length - 1]?.d ?? null, tage: 0, uebersprungen: 0,
    twr: null, twrProJahr: null, ertrag: null, fluss: 0, klassen: {}, ausOhne: 0 };
  if (P.length < 2) return aus;
  let faktor = 1, ertrag = 0;
  const K = new Map();
  const kl = (k) => { let x = K.get(k); if (!x) { x = { kurs: 1, gesamt: 1, tage: 0, seit: null, bis: null, ausschuettung: 0 }; K.set(k, x); } return x; };
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1], b = P[i], n = tageZwischen(a.d, b.d);
    const va = (a.dep ?? 0) + (a.kon ?? 0), vb = (b.dep ?? 0) + (b.kon ?? 0), nf = (b.nf ?? 0) + uebertragNetto(uebertraege, a.d, b.d);
    if (b.neu || n <= 0 || !(va > 0) || !(vb + nf > 0)) { aus.uebersprungen += Math.max(0, n); continue; }
    faktor *= (vb + nf) / va; ertrag += vb - va + nf; aus.fluss += nf; aus.tage += n; aus.seit ??= a.d; aus.ausOhne += b.ausOhne ?? 0;
    // je Klasse: Wert je Stück am Ende gegen den Anfang, gewichtet mit dem Wert am Anfang
    const gewicht = new Map(), gewinn = new Map(), dazu = new Map();
    for (const [isin, [stueckA, wertA, kurzA]] of Object.entries(a.pos ?? {})) {
      const pb = b.pos?.[isin];
      if (!pb || !(stueckA > 0) || !(wertA > 0) || !(pb[0] > 0) || !(pb[1] > 0)) continue;
      const k = klasseVon(isin, pb[2] ?? kurzA);
      let q = (pb[1] / pb[0]) / (wertA / stueckA);
      const stueck = pb[0] / stueckA;
      if ((stueck >= 1.5 || stueck <= 0.67) && Math.abs(q * stueck - 1) < 0.15) q *= stueck; // Split oder Zusammenlegung: kein Kurssprung
      gewicht.set(k, (gewicht.get(k) ?? 0) + wertA); gewinn.set(k, (gewinn.get(k) ?? 0) + wertA * (q - 1));
      const d = b.aus?.[isin];
      if (d) dazu.set(k, (dazu.get(k) ?? 0) + d);
    }
    for (const [k, w] of gewicht) {
      const x = kl(k), g = gewinn.get(k), d = dazu.get(k) ?? 0;
      x.kurs *= 1 + g / w; x.gesamt *= 1 + (g + d) / w; x.tage += n; x.seit ??= a.d; x.bis = b.d; x.ausschuettung += d;
    }
    if ((a.kon ?? 0) > 0) { const x = kl("konten"), z = b.zins ?? 0; x.gesamt *= 1 + z / a.kon; x.tage += n; x.seit ??= a.d; x.bis = b.d; x.ausschuettung += z; }
  }
  if (aus.tage > 0) { aus.twr = faktor - 1; aus.ertrag = cent(ertrag); aus.fluss = cent(aus.fluss); aus.ausOhne = cent(aus.ausOhne); }
  if (aus.tage >= JAHRESWERT_AB) aus.twrProJahr = Math.pow(faktor, 365.25 / aus.tage) - 1;
  for (const [k, x] of K) aus.klassen[k] = { seit: x.seit, bis: x.bis, tage: x.tage, kurs: k === "konten" ? null : x.kurs - 1, gesamt: x.gesamt - 1,
    proJahr: x.tage >= JAHRESWERT_AB ? Math.pow(x.gesamt, 365.25 / x.tage) - 1 : null, ausschuettung: cent(x.ausschuettung) };
  return aus;
}
