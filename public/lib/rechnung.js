// Portfolio – die Rechnung. Rein (ohne DOM), getestet.
//
// Regelwerk (Fassung 2, Monat und Jahr statt Alter):
//   Zeit       Alles zählt in Monaten ab dem Stand der Bankdaten („heute“). Angaben im Plan sind "JJJJ-MM".
//   Töpfe      Flüssiges Vermögen je Assetklasse: Depots, Konten und Werte, die als laufend entnehmbar gelten.
//   Objekte    Alles andere unter „werte“: Immobilien, Auszahlungen (z. B. Lebensversicherung), sonstige Werte.
//              Sie wachsen mit der Rendite ihrer Klasse (oder auf eine feste Auszahlung zu) und werden im Monat
//              „verkauf“ zu Geld: Wert minus Kosten, davon zuerst die verknüpften Kredite, der Rest in die Ziele.
//   Kredite    Restschuld sinkt gleichmäßig bis zum Vertragsende; die Rate zählt immer zusätzlich zum Bedarf.
//              Am Ende: tilgen (auf Wunsch zuerst aus einer Klasse) oder als Folgekredit weiterlaufen
//              (Anschluss- oder Zwischenfinanzierung, bis er getilgt, abgelöst oder aus einer Auszahlung bezahlt ist).
//              Gehört ein Kredit zu einem Objekt, wird er beim Verkauf aus dem Erlös getilgt.
//   Einnahmen  Mit Beginn und Ende; hängt eine Einnahme an einem Objekt (Miete), endet sie mit dessen Verkauf.
//   Bedarf     Phasen in heutiger Kaufkraft, dazu feste Ausgaben (wenn sie nicht im Bedarf enthalten sind)
//              und die Kreditraten. Mit Inflation steigen Bedarf, feste Ausgaben und Einnahmen ohne eigene Steigerung.
//              Eine feste Ausgabe mit Dynamik (Beitrag eines Vertrags) steigt stattdessen jährlich um ihren Prozentsatz.
//   Geldfluss  Kein Geld verschwindet: Was das flüssige Vermögen nicht deckt, wird als Fehlbetrag mitgeführt
//              (Überbrückung, verzinst) und vom nächsten Zufluss zuerst getilgt. Eine „Lücke“ sind die Monate mit
//              Fehlbetrag. „Aufgebraucht“ ist das Vermögen erst, wenn es nach Schulden und Fehlbetrag bei null ist.
//   Erledigt   Verkäufe und einmalige Zahlungen, deren Monat vorbei ist, zählen nicht mehr (sie stecken im Bestand).

export const KONTEN_KLASSE = "Konten (Liquidität)";
export const KLASSEN = ["Aktien & Aktienfonds", "Anleihen", "Geldmarkt & Tagesgeld", "Gold & Rohstoffe", "Immobilien", "Sonstiges"];
export const SCHLUESSEL = {
  "Aktien & Aktienfonds": "aktien", "Anleihen": "anleihen", "Geldmarkt & Tagesgeld": "geldmarkt", "Gold & Rohstoffe": "gold",
  "Immobilien": "immobilien", "Sonstiges": "sonstiges", [KONTEN_KLASSE]: "konten",
};
/** Klassen, in die ein Zufluss gelenkt werden kann (alles Flüssige außer den Konten, die ohnehin der Rest sind). */
export const ZIEL_KLASSEN = KLASSEN.filter((k) => k !== "Immobilien");
/** Klassen, aus denen eine Schlusszahlung gezielt genommen werden kann. */
export const quellKlassen = () => [KONTEN_KLASSE, ...ZIEL_KLASSEN];
export const UEBERBRUECKUNG = 5; // Zins in % pro Jahr auf einen Fehlbetrag, wenn der Plan nichts anderes sagt

const sum = (arr, f = (x) => x) => arr.reduce((s, x) => s + f(x), 0);
const summe = (arr) => { let s = 0; for (let i = 0; i < arr.length; i++) s += arr[i]; return s; };
const tagNr = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
const tageZwischen = (von, bis) => Math.round(tagNr(bis) - tagNr(von));
const fehltWert = (v) => v === null || v === undefined || v === "";

// ---------------------------------------------------------------- Zeit
/** "2031-07" (auch "2031-07-15") -> fortlaufende Monatsnummer; null bei Unlesbarem. */
export function monatNr(iso) {
  const m = /^(\d{4})-(\d{1,2})/.exec(String(iso ?? ""));
  return m ? Number(m[1]) * 12 + Math.min(12, Math.max(1, Number(m[2]))) - 1 : null;
}
export const monatIso = (nr) => `${Math.floor(nr / 12)}-${String((nr % 12) + 1).padStart(2, "0")}`;
export const jahrVon = (iso) => Number(String(iso).slice(0, 4));

/** Rendite-Annahme einer Klasse als Bruchteil (0.055); ohne eigenen Wert gilt die allgemeine Annahme. */
export function renditeKlasse(plan, klasse) {
  const k = SCHLUESSEL[klasse];
  const v = k ? plan.renditen?.[k] : undefined;
  return (v === undefined || v === null ? plan.renditeAllgemein : v) / 100;
}
/** Feste Ausgaben kommen nur dann zum Bedarf dazu, wenn der Plan das so sagt; sonst sind sie im Bedarf enthalten und nur Auskunft. */
export const ausgabenDazu = (plan) => plan.ausgabenImBedarf === false;
/** Gültige Ziele eines Zuflusses: [{ klasse, anteil in % }]; zusammen zählen höchstens 100 %. */
export function verkaufsZiele(w) {
  return (w.ziele ?? []).filter((z) => ZIEL_KLASSEN.includes(z.klasse) && z.anteil > 0).map((z) => ({ klasse: z.klasse, anteil: z.anteil }));
}

/**
 * Folgekredit (Anschluss- oder Zwischenfinanzierung): Am Vertragsende läuft die Restschuld weiter, mit Zins und
 * anfänglicher Tilgung in % pro Jahr. Die Rate bleibt gleich: Restschuld × (Zins + Tilgung) / 12.
 * Ergebnis { rate, zinsM, monate (bis er getilgt ist; ohne Tilgung: Infinity) } oder null.
 */
export function anschlussVon(k) {
  const a = k.anschluss;
  if (!a || !(k.restAmEnde > 0) || !(a.zins >= 0) || !(a.tilgung >= 0) || !(a.zins + a.tilgung > 0)) return null;
  const rate = k.restAmEnde * (a.zins + a.tilgung) / 1200, zinsM = a.zins / 1200;
  let rest = k.restAmEnde, monate = 0;
  if (a.tilgung > 0) while (rest >= 0.005 && monate < 2400) { const zins = rest * zinsM; rest -= Math.min(rate, rest + zins) - zins; monate += 1; }
  else monate = Infinity;
  return { rate, zinsM, monate };
}
/** Offener Betrag eines Folgekredits nach n Raten (für die Anzeige: was bei einer Ablösung noch offen ist). */
export function folgeRest(k, n) {
  const a = anschlussVon(k);
  if (a === null) return 0;
  let rest = k.restAmEnde;
  for (let i = 0; i < n && rest > 0; i++) { const zins = rest * a.zinsM; rest -= Math.min(a.rate, rest + zins) - zins; if (rest < 0.005) rest = 0; }
  return rest;
}

// ---------------------------------------------------------------- Umstellung alter Pläne
/**
 * Plan in Fassung 2. Ältere Pläne (Alter statt Monat und Jahr, vom Surface-Programm oder aus der App bis 0.8)
 * werden umgerechnet: ein Alter wird zum Januar des Jahres, in dem man es erreicht (ein Ende zum Dezember);
 * so hat die alte Fassung gerechnet. Was im heutigen Alter oder früher fällig war, fällt in den nächsten Monat.
 */
export function alsV2(p, heute) {
  if (!p) return p;
  if (p.v === 2) return p;
  const h = monatNr(heute), gj = p.geburtsjahr ?? jahrVon(heute) - 50, alter = Math.floor(h / 12) - gj;
  const ab = (a) => (fehltWert(a) ? null : `${gj + a}-01`), bis = (a) => (fehltWert(a) ? null : `${gj + a}-12`);
  const faellig = (a) => (fehltWert(a) ? null : a <= alter ? monatIso(h + 1) : `${gj + a}-01`);
  const stand = monatIso(h);
  return {
    v: 2, beginn: p.beginn ?? stand,
    personen: [{ name: "", geburt: `${gj}-01` }], ende: `${gj + (p.bisAlter ?? 95)}-12`,
    reihenfolge: p.reihenfolge === "anteilig" ? "anteilig" : "konten_zuerst",
    renditeAllgemein: p.renditeAllgemein ?? 4, renditen: { ...(p.renditen ?? {}) }, schwankungen: { ...(p.schwankungen ?? {}) },
    inflation: p.inflation ?? 0, ueberbrueckung: UEBERBRUECKUNG, steuer: 0, lueckenOk: false,
    phasen: (p.phasen ?? []).map((x) => ({ ab: ab(x.ab), betrag: x.betrag })),
    einnahmen: (p.einnahmen ?? []).map((x) => ({ name: x.name, ab: ab(x.ab), bis: bis(x.bis), betrag: x.betrag, steigerung: x.steigerung ?? null, objekt: null, person: null })),
    ausgaben: (p.ausgaben ?? []).map((x) => ({ name: x.name, betrag: x.betrag, bis: bis(x.bis), objekt: null })),
    ausgabenImBedarf: p.ausgabenImBedarf !== false,
    einmal: (p.einmal ?? []).map((x) => ({ name: x.name, am: faellig(x.alter), betrag: x.betrag, ...(x.ziele?.length ? { ziele: x.ziele } : {}) })),
    schulden: (p.schulden ?? []).map((x, i) => {
      const m = /^(\d{4})-(\d{1,2})$/.exec(String(x.ende ?? ""));
      const k = { id: `k${i + 1}`, name: x.name, heute: x.heute, stand, ende: m ? `${m[1]}-${String(Math.min(12, Math.max(1, Number(m[2])))).padStart(2, "0")}` : `${gj + (x.endeAlter ?? 0)}-01`, restAmEnde: x.restAmEnde ?? 0, rate: x.rate ?? 0, objekt: null };
      if (x.tilgungAus) k.tilgungAus = x.tilgungAus;
      if (x.anschluss) k.anschluss = { ...x.anschluss };
      return k;
    }),
    werte: (p.werte ?? []).map((x, i) => {
      const immo = x.klasse === "Immobilien", hatVerkauf = !fehltWert(x.verkaufAlter);
      const w = { id: `w${i + 1}`, art: immo ? "immobilie" : "wert", name: x.name, klasse: x.klasse, wert: x.wert, stand, verkauf: faellig(x.verkaufAlter), kosten: x.kosten ?? 0, liquide: !immo && !hatVerkauf };
      if (x.ziele?.length) w.ziele = x.ziele;
      return w;
    }),
    istRechnung: p.istRechnung === "netto" ? "netto" : "brutto",
    korrektur: p.korrektur ? { ab: p.korrektur.ab, bis: p.korrektur.bis, betrag: p.korrektur.betrag } : null,
    klassen: { ...(p.klassen ?? {}) }, namen: { ...(p.namen ?? {}) }, staende: [],
  };
}

// ---------------------------------------------------------------- Vorbereitung
/**
 * Bringt Bestand und Plan in die Form, mit der die Monatsschleife rechnet: Töpfe, Objekte, Kredite, Einnahmen und
 * Ausgaben, alle Zeitpunkte als Monate ab heute. Dazu die Listen für die Anzeige (Klassen, Erledigtes, Hinweise).
 */
export function vorbereite(stand, plan) {
  const heute = String(stand.heute).slice(0, 10), h = monatNr(heute);
  const rel = (iso) => { const n = monatNr(iso); return n === null ? null : n - h; };
  const positionen = (stand.depots ?? []).flatMap((d) => d.positionen ?? []);
  const kontenSumme = sum(stand.konten ?? [], (k) => k.saldo ?? 0);
  const werte = plan.werte ?? [], erledigt = [], hinweise = [];

  // Wert eines Objekts heute: vom Stichtag mit der Rendite seiner Klasse fortgeschrieben (oder auf die feste Auszahlung zu)
  const objektDaten = werte.map((w) => {
    const r = renditeKlasse(plan, w.klasse), s = Math.min(0, rel(w.stand) ?? 0), m = fehltWert(w.verkauf) ? null : rel(w.verkauf);
    const fest = w.art === "auszahlung" && w.auszahlung > 0 ? w.auszahlung : null;
    let q = Math.pow(1 + r, 1 / 12);
    if (fest !== null && m !== null && m > s) q = w.wert > 0 ? Math.pow(fest / w.wert, 1 / (m - s)) : 1;
    return { w, m, fest, q, wert0: (w.wert ?? 0) * Math.pow(q, -s) };
  });

  // Assetklassen heute (für die Anzeige) und Töpfe (für die Hochrechnung)
  const kl = new Map(), topf = new Map();
  const add = (map, name, wert) => map.set(name, (map.get(name) ?? 0) + wert);
  for (const p of positionen) { add(kl, p.klasse || KLASSEN[0], p.wert); add(topf, p.klasse || KLASSEN[0], p.wert); }
  add(kl, KONTEN_KLASSE, kontenSumme); add(topf, KONTEN_KLASSE, kontenSumme);
  let weitere = 0;
  objektDaten.forEach((o) => {
    if (o.m !== null && o.m < 1) return; // schon verkauft oder ausgezahlt: steckt im Bestand der Bank
    weitere += o.wert0; add(kl, o.w.klasse, o.wert0); add(topf, o.w.klasse, o.w.liquide ? o.wert0 : 0);
  });
  const depots = sum(positionen, (p) => p.wert), gesamt = depots + kontenSumme + weitere;
  const klassen = [...kl].map(([name, wert]) => ({ name, wert, anteil: gesamt > 0 ? wert / gesamt : 0, rendite: renditeKlasse(plan, name), ertrag: wert * renditeKlasse(plan, name) }));
  const dazuTopf = (n) => { if (n && !topf.has(n)) topf.set(n, 0); };
  for (const o of objektDaten) for (const z of verkaufsZiele(o.w)) dazuTopf(z.klasse);
  for (const k of plan.schulden ?? []) if (quellKlassen().includes(k.tilgungAus)) dazuTopf(k.tilgungAus);
  for (const e of plan.einmal ?? []) if (e.betrag >= 0) for (const z of verkaufsZiele(e)) dazuTopf(z.klasse);
  for (const k of plan.schulden ?? []) if (k.anschluss && quellKlassen().includes(k.anschluss.abloesungAus)) dazuTopf(k.anschluss.abloesungAus);
  const namen = [...topf.keys()], start = namen.map((n) => Math.max(0, topf.get(n)));
  const kontoIdx = namen.indexOf(KONTEN_KLASSE);
  const anteile = (x) => { let frei = 1; return verkaufsZiele(x).map((z) => { const a = Math.min(frei, z.anteil / 100); frei -= a; return [namen.indexOf(z.klasse), a]; }).filter(([, a]) => a > 0); };

  // Objekte: was nicht laufend entnehmbar ist und noch nicht verkauft wurde
  const obj = [], objNr = new Map();
  objektDaten.forEach((o) => {
    const w = o.w;
    if (o.m !== null && o.m < 1) { erledigt.push({ art: w.art === "auszahlung" ? "auszahlung" : "verkauf", name: w.name, monat: w.verkauf }); return; }
    if (w.liquide) return;
    if (w.id !== undefined && w.id !== null) objNr.set(w.id, obj.length);
    obj.push({ id: w.id ?? null, name: w.name, art: w.art ?? "wert", klasse: w.klasse, topf: namen.indexOf(w.klasse), wert0: o.wert0, q: o.q, m: o.m === null ? Infinity : o.m, monat: o.m === null ? null : w.verkauf,
      kosten: (w.kosten ?? 0) / 100, kostenProzent: w.kosten ?? 0, ziele: anteile(w), zieleRoh: verkaufsZiele(w), fest: o.fest, tilgt: w.tilgt ?? null, zwischen: w.zwischen ?? null });
  });
  const verkauftId = new Set(objektDaten.filter((o) => o.m !== null && o.m < 1 && o.w.id !== undefined && o.w.id !== null).map((o) => o.w.id));
  // Monat, bis zu dem ein Objekt noch da ist (wie in der Hochrechnung: im Monat des Verkaufs zählt es noch); für den Plan der Monate bis heute
  const wegMonat = (id) => {
    if (id === undefined || id === null) return Infinity;
    if (verkauftId.has(id)) return objektDaten.find((o) => o.w.id === id).m;
    return objNr.has(id) ? obj[objNr.get(id)].m : Infinity;
  };
  const objVon = (id) => (id !== undefined && id !== null && objNr.has(id) ? objNr.get(id) : -1);

  // Kredite
  const zinsFehl = (plan.ueberbrueckung ?? UEBERBRUECKUNG) / 100;
  const kred = (plan.schulden ?? []).map((k) => {
    const e = rel(k.ende) ?? 1, s = Math.min(0, rel(k.stand) ?? 0), rest = k.restAmEnde ?? 0;
    const h0 = e <= 0 ? rest : s < 0 && e > s ? k.heute + (rest - k.heute) * (-s) / (e - s) : k.heute;
    if (e < 1) hinweise.push({ art: "kreditende", name: k.name, monat: k.ende });
    const mEnde = Math.max(1, e);
    const vonWert = obj.findIndex((o) => o.tilgt !== null && o.tilgt === k.id && o.m !== Infinity);
    let folge = anschlussVon(k);
    const wartet = vonWert >= 0 && obj[vonWert].m > mEnde; // die Auszahlung kommt nach dem Vertragsende: Zwischenfinanzierung
    // Bedingungen der Zwischenfinanzierung: von der Karte der Auszahlung, sonst die Anschlussfinanzierung des Kredits, sonst der Überbrückungszins
    let bed = k.anschluss ?? null;
    if (wartet && rest > 0) {
      const eigen = obj[vonWert].zwischen ? anschlussVon({ restAmEnde: rest, anschluss: obj[vonWert].zwischen }) : null;
      if (eigen !== null) { folge = eigen; bed = obj[vonWert].zwischen; }
      else if (folge === null) { folge = { rate: rest * zinsFehl / 12, zinsM: zinsFehl / 12, monate: Infinity, ersatz: true }; bed = { zins: zinsFehl * 100, tilgung: 0 }; }
    }
    const ablM = rel(k.anschluss?.abloesung);
    return { id: k.id ?? null, name: k.name, h0, mEnde, eRoh: e, mAblRoh: ablM ?? Infinity, ende: k.ende, rest, rate: k.rate ?? 0, obj: objVon(k.objekt), vonWert,
      quelle: quellKlassen().includes(k.tilgungAus) ? namen.indexOf(k.tilgungAus) : -1, quelleName: k.tilgungAus ?? null,
      folge, zins: bed?.zins ?? 0, tilgung: bed?.tilgung ?? 0,
      mAbl: wartet || ablM === null ? Infinity : Math.max(mEnde + 1, ablM),
      ablIdx: k.anschluss && quellKlassen().includes(k.anschluss.abloesungAus) ? namen.indexOf(k.anschluss.abloesungAus) : -1, ablName: k.anschluss?.abloesungAus ?? null };
  });

  // Laufendes
  const infl = plan.inflation ?? 0, mInfl = Math.pow(1 + infl / 100, 1 / 12);
  const ein = (plan.einnahmen ?? []).map((e) => {
    const weg = verkauftId.has(e.objekt); // hing an einem Objekt, das schon verkauft ist
    return { name: e.name, betrag: e.betrag, mAb: fehltWert(e.ab) ? -Infinity : rel(e.ab), mBis: weg ? 0 : fehltWert(e.bis) ? Infinity : rel(e.bis), obj: objVon(e.objekt),
      mBisRoh: fehltWert(e.bis) ? Infinity : rel(e.bis), mWeg: wegMonat(e.objekt),
      folgt: fehltWert(e.steigerung), wf: fehltWert(e.steigerung) ? mInfl : Math.pow(1 + e.steigerung / 100, 1 / 12) };
  });
  // Dynamik (Beitrag eines Vertrags): steigt jedes Jahr im genannten Kalendermonat um den Prozentsatz, nominal und ohne die Teuerung
  const fix = (plan.ausgaben ?? []).map((x) => { const d = x.dynamik, mitDyn = d && d.prozent > 0 && Number.isInteger(d.monat) && d.monat >= 1 && d.monat <= 12;
    return { name: x.name, betrag: x.betrag, mBis: verkauftId.has(x.objekt) ? 0 : fehltWert(x.bis) ? Infinity : rel(x.bis), obj: objVon(x.objekt), mBisRoh: fehltWert(x.bis) ? Infinity : rel(x.bis), mWeg: wegMonat(x.objekt), dynMon: mitDyn ? d.monat : 0, dynF: mitDyn ? 1 + d.prozent / 100 : 1 }; });
  const phasen = (plan.phasen ?? []).map((p) => ({ m: fehltWert(p.ab) ? -Infinity : rel(p.ab), betrag: p.betrag })).sort((a, b) => a.m - b.m);
  const einmal = [];
  for (const e of plan.einmal ?? []) {
    const m = rel(e.am);
    if (m === null || m < 1) { erledigt.push({ art: e.betrag >= 0 ? "zufluss" : "abfluss", name: e.name, monat: e.am ?? null }); continue; }
    einmal.push({ name: e.name, m, monat: e.am, betrag: e.betrag, ziele: e.betrag >= 0 ? anteile(e) : [], zieleRoh: e.betrag >= 0 ? verkaufsZiele(e) : [] });
  }
  einmal.sort((a, b) => a.m - b.m);

  const endeNr = monatNr(plan.ende) ?? h + 12, M = Math.max(1, endeNr - h);
  const steuer = Math.min(100, Math.max(0, plan.steuer ?? 0)) / 100;
  const B = {
    heute, h, M, jahr0: Math.floor(h / 12), mon0: (h % 12) + 1, namen, start, mf: namen.map((n) => Math.pow(1 + renditeKlasse(plan, n), 1 / 12)),
    nachSteuer: 1 - steuer, kontoIdx, ziel: kontoIdx >= 0 ? kontoIdx : 0, kontenZuerst: plan.reihenfolge !== "anteilig",
    obj, omf: obj.map((o) => o.q), kred, ein, fix, dazu: ausgabenDazu(plan), phasen, einmal, mInfl, fehlM: Math.pow(1 + zinsFehl, 1 / 12),
  };
  return { B, klassen, gesamt, depots, konten: kontenSumme, weitere, erledigt, hinweise, positionen };
}

// ---------------------------------------------------------------- Monatsschleife
/**
 * Hochrechnung Monat für Monat. Zeilen in „jahre“ (heute, dann je Kalenderjahr zum Dezember oder zum Ende):
 *   [0 jahr, 1 vermögen (flüssig + Objekte − Fehlbetrag), 2 ertrag, 3 bedarf, 4 fehlbetrag, 5 einnahmen,
 *    6 ausPortfolio, 7 schulden, 8 preisniveau, 9 mittleres preisniveau, 10 [wert je Topf mit Objekten]]
 * Optionen: konstant (fester Bedarf statt der Phasen), aufzeichnen (Zeilen und Ereignisse), zufall() (liefert je
 *   Kalenderjahr { mf, omf, mInfl }), bahn(zeile, vermögenNachSchulden, preis), nurLuecke (endet bei der ersten Lücke).
 */
/**
 * Plan der Entnahme aus dem Portfolio in einem Monat bis heute (m ≤ 0, gezählt ab heute), mit den Beträgen wie
 * eingetragen: Bedarf der Phase, feste Ausgaben bis zu ihrem Ende, Raten bis zum Vertragsende (danach die
 * Anschlussfinanzierung), abzüglich der laufenden Einnahmen. Dieselben Regeln wie in der Hochrechnung, nur ohne sie.
 */
export function planVorher(B, m) {
  let phase = 0;
  for (const p of B.phasen) if (p.m <= m) phase = p.betrag;
  let fest = 0;
  if (B.dazu) for (const x of B.fix) if (m <= x.mBisRoh && m <= x.mWeg) fest += x.betrag;
  let raten = 0;
  for (const k of B.kred) { // wie in der Hochrechnung: ein Kredit an einem schon verkauften Objekt läuft weiter, bis er aus dem Plan genommen wird
    if (m < k.eRoh) raten += k.rate;
    else if (m > k.eRoh && k.rest > 0 && k.folge !== null && m < k.mAblRoh) raten += k.folge.rate;
  }
  let ein = 0;
  for (const e of B.ein) if (m >= e.mAb && m <= e.mBisRoh && m <= e.mWeg) ein += e.betrag;
  return Math.max(0, phase + fest + raten - ein);
}

export function simuliere(B, { konstant = null, aufzeichnen = true, zufall = null, bahn = null, nurLuecke = false } = {}) {
  const n = B.start.length, O = B.obj, K = B.kred, nO = O.length, nK = K.length, nE = B.ein.length, nP = B.phasen.length, nEm = B.einmal.length;
  const b = B.start.slice(), ow = O.map((o) => o.wert0), weg = O.map(() => false);
  const zust = K.map(() => 0), rest2 = K.map(() => 0); // 0 läuft, 1 Folgekredit, 2 erledigt
  const einF = B.ein.map(() => 1), fixF = B.fix.map(() => 1), gez = [];
  const sim = {
    jahre: [], verkaeufe: [], ereignisse: [], luecken: [], lueckeAb: null, aufgebrauchtAb: null, kontenLeerAb: null, fehlEnde: 0, fehlMax: 0,
    erste12: { rendite: 0, bedarf: 0, einnahmen: 0, ausPortfolio: 0 }, laufend: [], planJahr: [],
  };
  let mf = B.mf, omf = B.omf, mInfl = B.mInfl, teuerung = 1, fehl = 0, jahr = B.jahr0, mon = B.mon0, cur = null, nZeile = 0, zeileNr = 0, pPtr = 0, ePtr = 0, offen = null;
  const saldo = (k, m) => K[k].h0 + (K[k].rest - K[k].h0) * Math.min(1, m / K[k].mEnde);
  const schuld = (m) => { let s = 0; for (let k = 0; k < nK; k++) s += zust[k] === 0 ? saldo(k, m) : zust[k] === 1 ? rest2[k] : 0; return s; };
  const jeTopf = () => { const w = b.slice(); for (let j = 0; j < nO; j++) if (O[j].topf >= 0) w[O[j].topf] += ow[j]; return w; };
  if (aufzeichnen) sim.jahre.push([jahr, summe(b) + summe(ow), 0, 0, 0, 0, 0, schuld(0), 1, 1, jeTopf()]);

  for (let monat = 1; monat <= B.M; monat++) {
    mon += 1; if (mon > 12) { mon = 1; jahr += 1; }
    if (zufall !== null && (monat === 1 || mon === 1)) { const z = zufall(); mf = z.mf; omf = z.omf; mInfl = z.mInfl; }
    if (cur === null) { cur = [jahr, 0, 0, 0, 0, 0, 0, 0, 1, 0, null]; nZeile = 0; }
    teuerung *= mInfl; cur[9] += teuerung; nZeile += 1;
    const iso = aufzeichnen ? `${jahr}-${mon < 10 ? "0" : ""}${mon}` : null;

    // Raten: laufende Kredite und Folgekredite (Zins und Tilgung des Monats)
    let raten = 0;
    for (let k = 0; k < nK; k++) {
      if (zust[k] === 0) { if (monat < K[k].mEnde) raten += K[k].rate; }
      else if (zust[k] === 1 && monat < K[k].mAbl) {
        const zins = rest2[k] * K[k].folge.zinsM, zahlung = Math.min(K[k].folge.rate, rest2[k] + zins);
        rest2[k] -= zahlung - zins; raten += zahlung;
        if (rest2[k] < 0.005) { rest2[k] = 0; zust[k] = 2; }
      }
    }
    // Bedarf und feste Ausgaben in heutiger Kaufkraft, mit der Teuerung hochgerechnet
    let phase = konstant;
    if (phase === null) { while (pPtr + 1 < nP && B.phasen[pPtr + 1].m <= monat) pPtr += 1; phase = nP > 0 && B.phasen[pPtr].m <= monat ? B.phasen[pPtr].betrag : 0; }
    let fest = 0, festNom = 0, festNomBasis = 0; // mit der Teuerung; mit eigener Dynamik (nominal); dasselbe ohne die Erhöhungen
    if (B.dazu) for (let i = 0; i < B.fix.length; i++) {
      const x = B.fix[i];
      if (x.dynMon === mon) fixF[i] *= x.dynF;
      if (monat <= x.mBis && (x.obj < 0 || !weg[x.obj])) { if (x.dynMon) { festNom += x.betrag * fixF[i]; festNomBasis += x.betrag; } else fest += x.betrag; }
    }
    const bedarf = (phase + fest) * teuerung + festNom + raten;
    let inc = 0;
    for (let i = 0; i < nE; i++) { const e = B.ein[i]; einF[i] *= e.folgt ? mInfl : e.wf; if (monat >= e.mAb && monat <= e.mBis && (e.obj < 0 || !weg[e.obj])) inc += e.betrag * einF[i]; }
    if (aufzeichnen && jahr === B.jahr0) { // Plan der übrigen Monate des laufenden Jahres, Beträge wie eingetragen (wie die erste Stufe)
      let basis = 0;
      for (let i = 0; i < nE; i++) { const e = B.ein[i]; if (monat >= e.mAb && monat <= e.mBis && (e.obj < 0 || !weg[e.obj])) basis += e.betrag; }
      sim.planJahr[mon - 1] = Math.max(0, phase + fest + festNomBasis + raten - basis);
    }
    if (aufzeichnen && (monat === 1 || mon === 1)) {
      let basis = 0; // Summe der laufenden Einnahmen ohne Steigerung: ändert sich nur, wenn eine beginnt oder endet
      for (let i = 0; i < nE; i++) { const e = B.ein[i]; if (monat >= e.mAb && monat <= e.mBis && (e.obj < 0 || !weg[e.obj])) basis += e.betrag; }
      // der erste Eintrag ist „heute“: Raten und Einnahmen so, wie sie eingetragen sind
      sim.laufend.push({ monat: iso, jahr, bedarf: phase, fest: fest + (monat === 1 ? festNomBasis : festNom / teuerung), festBasis: fest + festNomBasis, raten: monat === 1 ? raten : raten / teuerung, ratenNominal: raten, einnahmen: monat === 1 ? basis : inc / teuerung, einBasis: basis });
    }

    // Erträge: flüssige Töpfe (Gewinne nach Steuern) und Objekte
    let ret = 0;
    for (let i = 0; i < n; i++) { let g = b[i] * (mf[i] - 1); if (g > 0) g *= B.nachSteuer; b[i] += g; ret += g; }
    for (let j = 0; j < nO; j++) if (!weg[j]) { const g = ow[j] * (omf[j] - 1); ow[j] += g; ret += g; }

    // Verkäufe und Auszahlungen: Wert minus Kosten, davon zuerst die verknüpften Kredite, der Rest in die Ziele
    let extra = 0;
    for (let j = 0; j < nO; j++) {
      if (weg[j] || monat < O[j].m) continue;
      const o = O[j], wert = o.fest !== null ? o.fest : ow[j], erloes = wert * (1 - o.kosten);
      let frei = erloes, getilgt = 0;
      for (let k = 0; k < nK; k++) {
        if (zust[k] === 2 || !(K[k].obj === j || (K[k].vonWert === j && monat >= K[k].mEnde))) continue;
        const rest = zust[k] === 1 ? rest2[k] : saldo(k, monat), zahlung = Math.min(frei, rest);
        frei -= zahlung; getilgt += zahlung; extra += rest - zahlung; // reicht der Erlös nicht, kommt der Rest wie eine Entnahme
        zust[k] = 2; rest2[k] = 0;
        if (aufzeichnen && rest > 0.005) sim.ereignisse.push({ monat: iso, jahr, art: "tilgung", name: K[k].name, betrag: rest, ausObjekt: o.name });
      }
      let aufKonten = frei;
      for (let t = 0; t < o.ziele.length; t++) { const teil = frei * o.ziele[t][1]; b[o.ziele[t][0]] += teil; aufKonten -= teil; }
      b[B.ziel] += aufKonten; ow[j] = 0; weg[j] = true;
      if (aufzeichnen) sim.verkaeufe.push({ monat: iso, jahr, name: o.name, art: o.art, wert, erloes, kostenProzent: o.kostenProzent, getilgt, frei, ziele: o.zieleRoh });
    }
    // Einmalige Zahlungen: Zuflüsse in die gewählten Töpfe (Rest auf die Konten), Abflüsse wie eine Entnahme
    while (ePtr < nEm && B.einmal[ePtr].m <= monat) {
      const e = B.einmal[ePtr++];
      if (e.betrag >= 0) {
        let aufKonten = e.betrag;
        for (let t = 0; t < e.ziele.length; t++) { const teil = e.betrag * e.ziele[t][1]; b[e.ziele[t][0]] += teil; aufKonten -= teil; }
        b[B.ziel] += aufKonten;
      } else extra -= e.betrag;
      if (aufzeichnen) { const er = { monat: iso, jahr, art: e.betrag >= 0 ? "zufluss" : "abfluss", name: e.name, betrag: Math.abs(e.betrag) }; if (e.zieleRoh.length) er.ziele = e.zieleRoh; sim.ereignisse.push(er); }
    }
    // Vertragsende: tilgen (wie eine Entnahme oder zuerst aus einem Topf) oder als Folgekredit weiterlaufen
    gez.length = 0;
    for (let k = 0; k < nK; k++) {
      if (zust[k] !== 0 || monat < K[k].mEnde) continue;
      const kr = K[k];
      if (!(kr.rest > 0)) { zust[k] = 2; continue; }
      if (kr.folge !== null && (kr.vonWert < 0 || !weg[kr.vonWert] || anschlussEigen(kr))) {
        zust[k] = 1; rest2[k] = kr.rest;
        if (aufzeichnen) sim.ereignisse.push({ monat: iso, jahr, art: kr.vonWert >= 0 && !weg[kr.vonWert] ? "zwischen" : "anschluss", name: kr.name, betrag: kr.rest, rate: kr.folge.rate, zins: kr.zins, tilgung: kr.tilgung });
        continue;
      }
      zust[k] = 2;
      if (kr.quelle >= 0) gez.push(kr.quelle, kr.rest); else extra += kr.rest;
      if (aufzeichnen) sim.ereignisse.push(kr.quelle >= 0 ? { monat: iso, jahr, art: "tilgung", name: kr.name, betrag: kr.rest, aus: kr.quelleName } : { monat: iso, jahr, art: "tilgung", name: kr.name, betrag: kr.rest });
    }
    // Ablösung eines Folgekredits zum genannten Monat
    for (let k = 0; k < nK; k++) {
      if (zust[k] !== 1 || monat < K[k].mAbl) continue;
      const betrag = rest2[k];
      rest2[k] = 0; zust[k] = 2;
      if (K[k].ablIdx >= 0) gez.push(K[k].ablIdx, betrag); else extra += betrag;
      if (aufzeichnen) sim.ereignisse.push(K[k].ablIdx >= 0 ? { monat: iso, jahr, art: "abloesung", name: K[k].name, betrag, aus: K[k].ablName } : { monat: iso, jahr, art: "abloesung", name: K[k].name, betrag });
    }

    // Geldfluss: gezielte Zahlungen, dann Bedarf minus Einnahmen samt Fehlbetrag aus dem Vormonat
    const vorher = summe(b);
    for (let t = 0; t < gez.length; t += 2) { const teil = Math.min(gez[t + 1], Math.max(0, b[gez[t]])); b[gez[t]] -= teil; extra += gez[t + 1] - teil; }
    const netto = bedarf - inc + extra + fehl * B.fehlM;
    let rest = 0;
    if (netto < 0) b[B.ziel] -= netto;
    else if (netto > 0) {
      rest = netto;
      const zuerst = B.kontenZuerst && B.kontoIdx >= 0;
      if (zuerst) { const t = Math.min(rest, Math.max(0, b[B.kontoIdx])); b[B.kontoIdx] -= t; rest -= t; }
      if (rest > 0) {
        let da = 0;
        for (let i = 0; i < n; i++) if (!(zuerst && i === B.kontoIdx)) da += Math.max(0, b[i]);
        if (da >= rest) { for (let i = 0; i < n; i++) if (!(zuerst && i === B.kontoIdx)) b[i] -= rest * Math.max(0, b[i]) / da; rest = 0; }
        else { for (let i = 0; i < n; i++) if (!(zuerst && i === B.kontoIdx)) b[i] = Math.min(b[i], 0); rest -= da; }
      }
      if (rest < 0.005) rest = 0;
    }
    fehl = rest;
    const liq = summe(b), fest2 = summe(ow), v = liq + fest2 - fehl;
    if (fehl > 0) {
      if (sim.lueckeAb === null) { sim.lueckeAb = monat; if (nurLuecke) return sim; }
      if (fehl > sim.fehlMax) sim.fehlMax = fehl;
      if (aufzeichnen) { if (offen === null) { offen = { von: iso, bis: iso, max: fehl, maxAm: iso, preis: teuerung, monate: 0 }; sim.luecken.push(offen); } offen.bis = iso; offen.monate += 1; if (fehl > offen.max) { offen.max = fehl; offen.maxAm = iso; offen.preis = teuerung; } }
      if (sim.aufgebrauchtAb === null && v - schuld(monat) <= 0.005) sim.aufgebrauchtAb = monat;
    } else offen = null;
    if (B.kontoIdx >= 0 && B.kontenZuerst && sim.kontenLeerAb === null && netto > 0 && b[B.kontoIdx] <= 0.005) sim.kontenLeerAb = monat;

    const ausPf = vorher - liq;
    cur[2] += ret; cur[3] += bedarf; cur[5] += inc; cur[6] += ausPf;
    if (monat <= 12) { sim.erste12.rendite += ret; sim.erste12.bedarf += bedarf; sim.erste12.einnahmen += inc; sim.erste12.ausPortfolio += ausPf; }
    if (mon === 12 || monat === B.M) {
      cur[1] = v; cur[4] = fehl; cur[7] = schuld(monat); cur[8] = teuerung; cur[9] /= nZeile;
      if (aufzeichnen) { cur[10] = jeTopf(); sim.jahre.push(cur); }
      if (bahn !== null) bahn(zeileNr++, v - cur[7], teuerung);
      cur = null;
    }
  }
  sim.fehlEnde = fehl;
  return sim;
}
// Ein Kredit, den eine Auszahlung tilgen sollte, die schon geflossen ist, läuft nur mit eigener Anschlussfinanzierung weiter
const anschlussEigen = (kr) => !kr.folge.ersatz;

/** Rechnet alles, was die Abteilungen zeigen, aus dem Datenstand (Bankdaten und Plan). */
export function rechne(stand) {
  const heute = String(stand.heute).slice(0, 10);
  const plan = alsV2(stand.plan, heute);
  const { B, klassen, gesamt, depots, konten, weitere, erledigt, hinweise, positionen } = vorbereite(stand, plan);
  const renditeGewichtet = sum(klassen, (k) => k.anteil * k.rendite);
  const geburt = plan.personen?.[0]?.geburt ?? null, geburtsjahr = geburt ? jahrVon(geburt) : null;
  const jahrHeute = jahrVon(heute);

  // Ist-Entnahme aus den Tagessummen; optional bis zu einem Stichtag von Hand vorgegeben
  const korr = plan.korrektur ?? null;
  const tage = stand.tage ?? [];
  const nach = korr ? tage.filter((t) => t.d > korr.bis) : tage;
  const istSeit = korr ? korr.ab : (tage.length ? tage.reduce((m, t) => (t.d < m ? t.d : m), tage[0].d) : null);
  const korrBetrag = korr ? korr.betrag : 0;
  const abfluss = sum(nach, (t) => t.raus) + korrBetrag;
  const zufluss = sum(nach, (t) => t.rein);
  const netto = sum(nach, (t) => t.raus - t.rein) + korrBetrag;
  const istMonate = istSeit === null ? 0 : Math.max(1, tageZwischen(istSeit, heute) + 1) / 30.4375;
  const brutto = plan.istRechnung !== "netto";
  const istPortfolioMonat = istMonate >= 0.5 ? (brutto ? abfluss : netto) / istMonate : null;
  const jeMonat = new Map();
  for (const t of nach) {
    const m = jeMonat.get(t.d.slice(0, 7)) ?? { monat: t.d.slice(0, 7), raus: 0, rein: 0 };
    m.raus += t.raus; m.rein += t.rein; jeMonat.set(m.monat, m);
  }
  const monate = [...jeMonat.values()].sort((a, b) => (a.monat < b.monat ? 1 : -1));

  // Rendite aus dem Verlauf (zeitgewichtet, Entnahmen herausgerechnet)
  const verlauf = stand.verlauf ?? [];
  let twrFaktor = 1, nettoVerlauf = 0;
  for (let i = 1; i < verlauf.length; i++) {
    const a = verlauf[i - 1], b = verlauf[i];
    if (a.gesamt > 0) twrFaktor *= (b.gesamt + b.netto) / a.gesamt;
    nettoVerlauf += b.netto;
  }
  const verlaufSeit = verlauf.length ? verlauf[0].d : heute;
  const verlaufTage = verlauf.length ? tageZwischen(verlaufSeit, heute) : 0;
  const hatVerlauf = verlauf.length >= 2 && verlaufTage >= 1;
  const ertragSeitStart = hatVerlauf ? depots + konten - verlauf[0].gesamt + nettoVerlauf : null;

  // Einstand
  const mitEinstand = positionen.filter((p) => p.einstand !== null && p.einstand !== undefined);
  const einstand = sum(mitEinstand, (p) => p.einstand), wertMitEinstand = sum(mitEinstand, (p) => p.wert);

  // Hochrechnung
  const sim = simuliere(B);
  // Größter gleichbleibender Bedarf (heutige Kaufkraft), bei dem nie eine Lücke entsteht, per Intervallhalbierung
  let lo = 0, hi = Math.max(1000, gesamt / 12 + 100000);
  for (let it = 0; it < 60; it++) {
    const mid = (lo + hi) / 2;
    if (simuliere(B, { konstant: mid, aufzeichnen: false, nurLuecke: true }).lueckeAb === null) lo = mid; else hi = mid;
  }

  // Laufendes nach Zeitpunkt (heutige Kaufkraft): heute und jeder Januar, in dem sich etwas ändert
  const stufen = [];
  let davor = null;
  for (const x of sim.laufend) {
    const neu = davor === null || Math.abs(davor.bedarf - x.bedarf) > 0.5 || Math.abs(davor.festBasis - x.festBasis) > 0.5 || Math.abs(davor.ratenNominal - x.ratenNominal) > 0.5 || Math.abs(davor.einBasis - x.einBasis) > 0.5;
    if (neu) stufen.push({ monat: x.monat, jahr: x.jahr, bedarf: x.bedarf, fest: x.fest, raten: x.raten, summe: x.bedarf + x.fest + x.raten, einnahmen: x.einnahmen, portfolio: x.bedarf + x.fest + x.raten - x.einnahmen, jetzt: davor === null });
    davor = x;
  }
  const jetzt = stufen[0] ?? { bedarf: 0, fest: 0, raten: 0, summe: 0, einnahmen: 0 };
  // Plan je Monat des laufenden Kalenderjahres: bis heute nach den Eingaben, danach aus der Hochrechnung
  const planJahr = { jahr: B.jahr0, monate: Array.from({ length: 12 }, (_, i) => { const m = i + 1 - B.mon0; return m <= 0 ? planVorher(B, m) : sim.planJahr[i] ?? planVorher(B, m); }) };
  const iso = (m) => (m === null ? null : monatIso(B.h + m));
  const schuldenHeute = sum(B.kred, (k) => k.h0);
  return {
    plan, heute, jahrHeute, geburtsjahr, alter: geburt === null || monatNr(geburt) === null ? null : Math.floor((monatNr(heute) - monatNr(geburt)) / 12), ende: plan.ende, endeJahr: jahrVon(plan.ende ?? heute),
    schuldenHeute, nettoVermoegen: gesamt - schuldenHeute, inflation: plan.inflation ?? 0, ereignisse: sim.ereignisse,
    gesamt, depots, konten, weitere, klassen, renditeGewichtet,
    bedarfMonat: jetzt.summe, einnahmenMonat: jetzt.einnahmen, planPortfolioMonat: Math.max(0, jetzt.summe - jetzt.einnahmen), stufen, planJahr,
    festModus: B.dazu ? "dazu" : "enthalten", festAnzahl: B.fix.length,
    istPortfolioMonat, istRechnung: brutto ? "brutto" : "netto", istSeit, istMonate, abfluss, zufluss, netto, korrektur: korr, monate,
    einstand, wertMitEinstand,
    luecken: sim.luecken, lueckeAb: iso(sim.lueckeAb), aufgebrauchtAb: iso(sim.aufgebrauchtAb), fehlEnde: sim.fehlEnde, fehlMax: sim.fehlMax,
    kontenLeerAb: iso(sim.kontenLeerAb), nachhaltigMonat: lo, erste12: sim.erste12,
    jahre: sim.jahre, verkaeufe: sim.verkaeufe, kontenZuerst: B.kontenZuerst, objekte: B.obj, kredite: B.kred, erledigt, hinweise, basis: B, klassenNamen: B.namen,
    verlaufSeit, verlaufTage, hatVerlauf,
    twr: hatVerlauf ? twrFaktor - 1 : null,
    twrProJahr: hatVerlauf && verlaufTage >= 180 ? Math.pow(twrFaktor, 365.25 / verlaufTage) - 1 : null,
    ertragSeitStart, nettoEntnahmenVerlauf: hatVerlauf ? nettoVerlauf : null,
  };
}
