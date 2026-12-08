// Portfolio – die Rechnung. Rein (ohne DOM), getestet.
// Übertragen aus dem Surface-Programm (PortfolioSync, Version 15). test/rechnung.test.mjs vergleicht jede Zahl mit
// dem, was das Surface-Programm für dieselben Daten ausgerechnet hat (Feld „ergebnis“ im Datenstand).

export const KONTEN_KLASSE = "Konten (Liquidität)";
export const KLASSEN = ["Aktien & Aktienfonds", "Anleihen", "Geldmarkt & Tagesgeld", "Gold & Rohstoffe", "Immobilien", "Sonstiges"];
export const SCHLUESSEL = {
  "Aktien & Aktienfonds": "aktien", "Anleihen": "anleihen", "Geldmarkt & Tagesgeld": "geldmarkt", "Gold & Rohstoffe": "gold",
  "Immobilien": "immobilien", "Sonstiges": "sonstiges", [KONTEN_KLASSE]: "konten",
};

const sum = (arr, f = (x) => x) => arr.reduce((s, x) => s + f(x), 0);
const summe = (arr) => { let s = 0; for (let i = 0; i < arr.length; i++) s += arr[i]; return s; }; // wie sum(arr), nur schneller (für die Monatsschleife)
const tagNr = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
const tageZwischen = (von, bis) => Math.round(tagNr(bis) - tagNr(von));

/** Rendite-Annahme einer Klasse als Bruchteil (0.055); ohne eigenen Wert gilt die allgemeine Annahme. */
export function renditeKlasse(plan, klasse) {
  const k = SCHLUESSEL[klasse];
  const v = k ? plan.renditen?.[k] : undefined;
  return (v === undefined || v === null ? plan.renditeAllgemein : v) / 100;
}
export function planBetrag(phasen, alter) {
  let b = 0;
  for (const p of phasen) if (alter >= p.ab) b = p.betrag;
  return b;
}
const aktiv = (e, alter) => alter >= e.ab && (e.bis === null || e.bis === undefined || alter <= e.bis);
export function einnahmenBetrag(einnahmen, alter) {
  return sum(einnahmen.filter((e) => aktiv(e, alter)), (e) => e.betrag);
}
/** Vertragsende eines Kredits als { jahr, monat }: Feld „ende“ ("JJJJ-MM"); ältere Einträge mit „endeAlter“ enden im Januar jenes Jahres. */
export function kreditEnde(k, geburtsjahr) {
  const m = /^(\d{4})-(\d{1,2})$/.exec(String(k.ende ?? ""));
  return m ? { jahr: Number(m[1]), monat: Math.min(12, Math.max(1, Number(m[2]))) } : { jahr: geburtsjahr + (k.endeAlter ?? 0), monat: 1 };
}
const laeuft = (x, alter) => x.bis === null || x.bis === undefined || alter <= x.bis;
/** Feste Ausgaben kommen nur dann zum Bedarf dazu, wenn der Plan das so sagt; sonst sind sie im Bedarf enthalten und nur Auskunft. */
export const ausgabenDazu = (plan) => plan.ausgabenImBedarf === false;

/**
 * Anschlussfinanzierung: Am Vertragsende wird die Restschuld nicht getilgt, sondern läuft als Folgekredit weiter,
 * mit Zins und anfänglicher Tilgung in % pro Jahr. Die Rate bleibt gleich: Restschuld × (Zins + Tilgung) / 12.
 * Ergebnis { rate, zinsM, monate (bis der Folgekredit getilgt ist; ohne Tilgung: Infinity) } oder null.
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
/** Ablösetermin eines Folgekredits als { jahr, monat }; null, wenn keiner gesetzt ist. */
export function abloesungVon(k) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(k.anschluss?.abloesung ?? ""));
  return m ? { jahr: Number(m[1]), monat: Number(m[2]) } : null;
}
/** Offener Betrag eines Folgekredits nach n Raten (für die Anzeige: was bei einer Ablösung noch offen ist). */
export function folgeRest(k, n) {
  const a = anschlussVon(k);
  if (a === null) return 0;
  let rest = k.restAmEnde;
  for (let i = 0; i < n && rest > 0; i++) { const zins = rest * a.zinsM; rest -= Math.min(a.rate, rest + zins) - zins; if (rest < 0.005) rest = 0; }
  return rest;
}
/** Klassen, aus denen die Schlusszahlung eines Kredits gezielt genommen werden kann. */
export const quellKlassen = () => [KONTEN_KLASSE, ...ZIEL_KLASSEN];

/** Klassen, in die ein Verkaufserlös gelenkt werden kann (was nicht verteilt ist, geht auf die Konten). */
export const ZIEL_KLASSEN = KLASSEN.filter((k) => k !== "Immobilien");
/** Gültige Ziele eines Werts oder eines einmaligen Zuflusses: [{ klasse, anteil in % }], zusammen höchstens 100 %. */
export const verkaufsZiele = (w) => (w.ziele ?? []).filter((z) => ZIEL_KLASSEN.includes(z.klasse) && z.anteil > 0);

/** Immobilien und alles mit Verkaufsalter sind nicht liquide: daraus wird nicht laufend entnommen. */
export const illiquide = (w) => (w.verkaufAlter !== null && w.verkaufAlter !== undefined) || w.klasse === "Immobilien";

/**
 * Monatliche Simulation. Liquide Klassen wachsen mit eigener Rendite; Überschuss aus Einnahmen geht auf die Konten.
 * Entnahme: kontenZuerst -> erst Konten, dann anteilig aus den übrigen liquiden Klassen; sonst anteilig aus allen.
 * Illiquide Werte wachsen mit ihrer Klassenrendite; im Verkaufsjahr geht der Erlös nach Kosten auf die Konten.
 * jahre[0] = heute [alter, wert, 0, 0, wert, 0, 0, schulden, 1]; danach je Kalenderjahr (Alter = Jahr − Geburtsjahr):
 * [alter, wert am Jahresende, rendite, bedarf, wert ohne rendite, einnahmen, aus portfolio, schulden am Jahresende, preisniveau]
 *
 * Zusätze aus dem Plan (alle optional; ohne sie ändert sich nichts):
 *   inflation       % pro Jahr: Bedarf (und Einnahmen ohne eigene Steigerung) gelten in heutiger Kaufkraft und steigen monatlich
 *   einnahmen[].steigerung  eigene Steigerung in % pro Jahr (z. B. Miete)
 *   einmal[]        {name, alter, betrag}: einmaliger Zufluss (+, auf die Konten) oder Abfluss (−) im genannten Alter
 *   schulden[]      {name, heute, ende "JJJJ-MM", restAmEnde, rate}: Restschuld sinkt gleichmäßig bis zum Vertragsende, dort wird der Rest getilgt
 *   ausgaben[]      {name, betrag, bis}: feste Ausgaben im Monat bis zum Alter „bis“ (leer: ohne Ende), in heutiger Kaufkraft.
 *   ausgabenImBedarf  false: feste Ausgaben und Kreditraten (rate, ohne Inflation, bis zum Vertragsende) kommen zum Bedarf dazu;
 *                     sonst (Vorgabe) sind sie im Bedarf enthalten und ändern die Rechnung nicht
 *   werte[].ziele   [{klasse, anteil}]: so viel Prozent des Verkaufserlöses gehen in diese Klasse, der Rest auf die Konten
 *   schulden[].tilgungAus  Klasse, aus der die Restschuld am Vertragsende zuerst genommen wird (reicht sie nicht: der Rest wie eine Entnahme)
 *   schulden[].anschluss   {zins, tilgung}: statt zu tilgen läuft die Restschuld als Folgekredit weiter (siehe anschlussVon)
 *   schulden[].anschluss.abloesung  "JJJJ-MM": in diesem Monat wird der Rest des Folgekredits auf einmal getilgt, auf Wunsch
 *                          zuerst aus der Klasse abloesungAus; ohne Angabe läuft der Folgekredit, bis er getilgt ist
 *   einmal[].ziele  [{klasse, anteil}]: so viel Prozent eines einmaligen Zuflusses gehen in diese Klasse, der Rest auf die Konten
 * Zeile[10] = Wert je Assetklasse am Jahresende (Reihenfolge wie klassenNamen), illiquide Werte in ihrer Klasse.
 * Was im heutigen Alter oder früher fällig ist, geschieht im ersten Monat.
 *
 * Für die Erfolgsquote (lib/zufall.js), beide optional und ohne Einfluss auf die normale Rechnung:
 *   zufall(jahrNr)  liefert zu Beginn jedes Kalenderjahres {mf, imf, mInfl}: Monatsfaktoren je liquider Klasse, je
 *                   illiquidem Wert und für die Inflation. Einnahmen ohne eigene Steigerung folgen dieser Inflation.
 *   bahn(nr, nettoNominal, preisniveau)  wird an jedem Jahresende gerufen; dann läuft die Rechnung auch nach dem Aufbrauchen weiter.
 */
export function simuliere({ start, mf, kontoIdx, kontenZuerst, illiq, illiqIdx = null, zielIdx = null, quelleIdx = null, einmalZielIdx = null, abloeseIdx = null, phasen, einnahmen, plan, heute, konstant = null, aufzeichnen = true, zufall = null, bahn = null }) {
  const sim = { jahre: [], reichtBis: null, kontenLeerMit: null, verkaeufe: [], ereignisse: [], erste12: { rendite: 0, bedarf: 0, einnahmen: 0, ausPortfolio: 0 } };
  const schulden = plan.schulden ?? [], einmal = plan.einmal ?? [];
  const dazu = ausgabenDazu(plan), ausgaben = dazu ? (plan.ausgaben ?? []) : [];
  const mInfl = Math.pow(1 + (plan.inflation ?? 0) / 100, 1 / 12);
  const steig = einnahmen.map((e) => Math.pow(1 + (e.steigerung ?? plan.inflation ?? 0) / 100, 1 / 12)), einFaktor = einnahmen.map(() => 1);
  const folgt = einnahmen.map((e) => e.steigerung === null || e.steigerung === undefined); // steigt mit der Inflation
  let teuerung = 1; // Preisniveau gegenüber heute
  const gezahlt = einmal.map(() => false), getilgt = schulden.map(() => false);
  const b = start.slice();
  const iw = illiq.map((m) => m.wert), imf = illiq.map((m) => Math.pow(1 + renditeKlasse(plan, m.klasse), 1 / 12));
  const verkauft = illiq.map(() => false);
  let mfA = mf, imfA = imf, mInflA = mInfl, jahrNr = -1, zeileNr = 0; // gelten für das laufende Jahr
  let v0 = sum(start) + sum(iw);
  let [jahr, mon] = heute.split("-").map(Number);
  const alterHeute = jahr - plan.geburtsjahr;
  // Monat (ab heute gezählt), in dem ein Kredit endet; liegt das Vertragsende nicht in der Zukunft, ist es der erste Monat
  const mEnde = schulden.map((k) => { const e = kreditEnde(k, plan.geburtsjahr); return Math.max(1, (e.jahr - jahr) * 12 + e.monat - mon); });
  const jeKlasse = () => { const w = b.slice(); if (illiqIdx !== null) for (let j = 0; j < iw.length; j++) w[illiqIdx[j]] += iw[j]; return w; };
  const folge = schulden.map(anschlussVon), rest2 = schulden.map(() => 0); // Folgekredite: Bedingungen und offener Betrag
  // Monat, in dem ein Folgekredit auf einmal abgelöst wird (frühestens der Monat nach dem Vertragsende; ohne Termin nie)
  const mAbl = schulden.map((k, j) => { const e = abloesungVon(k); return e === null ? Infinity : Math.max(mEnde[j] + 1, (e.jahr - jahr) * 12 + e.monat - mon); });
  const restschuld = (m) => schulden.reduce((s, k, j) => s + (getilgt[j] ? rest2[j] : k.heute + (k.restAmEnde - k.heute) * Math.min(1, m / mEnde[j])), 0);
  if (aufzeichnen) sim.jahre.push([alterHeute, v0, 0, 0, v0, 0, 0, restschuld(0), 1, 1, jeKlasse()]);
  let cur = null, monat = 0, nZeile = 0;
  const ziel = kontoIdx >= 0 ? kontoIdx : 0;
  for (;;) {
    mon += 1; if (mon > 12) { mon = 1; jahr += 1; }
    const a = jahr - plan.geburtsjahr;
    if (a > plan.bisAlter) break;
    monat += 1;
    if (zufall !== null && (monat === 1 || mon === 1)) { jahrNr += 1; const z = zufall(jahrNr); mfA = z.mf; imfA = z.imf; mInflA = z.mInfl; }
    if (cur === null) { cur = [a, 0, 0, 0, 0, 0, 0, 0, 1, 0]; nZeile = 0; }
    teuerung *= mInflA; cur[9] += teuerung; nZeile += 1; // Spalte 9: mittleres Preisniveau der Monate dieser Zeile
    let fest = 0, raten = 0; // nur wenn die festen Ausgaben zum Bedarf dazukommen
    if (dazu) {
      for (let i = 0; i < ausgaben.length; i++) if (laeuft(ausgaben[i], a)) fest += ausgaben[i].betrag;
      for (let j = 0; j < schulden.length; j++) if (!getilgt[j] && monat < mEnde[j]) raten += schulden[j].rate ?? 0;
    }
    // Folgekredite: Zins und Tilgung des Monats; die Rate zählt wie die anderen Raten nur dann zusätzlich zum Bedarf
    for (let j = 0; j < rest2.length; j++) {
      if (!(rest2[j] > 0) || monat >= mAbl[j]) continue; // im Monat der Ablösung fällt keine Rate mehr an
      const zins = rest2[j] * folge[j].zinsM, zahlung = Math.min(folge[j].rate, rest2[j] + zins);
      rest2[j] -= zahlung - zins; if (rest2[j] < 0.005) rest2[j] = 0;
      if (dazu) raten += zahlung;
    }
    const bedarfPlan = ((konstant !== null ? konstant : planBetrag(phasen, a)) + fest) * teuerung + raten;
    let inc = 0;
    for (let i = 0; i < einnahmen.length; i++) { einFaktor[i] *= folgt[i] ? mInflA : steig[i]; if (aktiv(einnahmen[i], a)) inc += einnahmen[i].betrag * einFaktor[i]; }
    let ret = 0;
    for (let i = 0; i < b.length; i++) { const r = b[i] * (mfA[i] - 1); b[i] += r; ret += r; }
    for (let j = 0; j < iw.length; j++) { const r = iw[j] * (imfA[j] - 1); iw[j] += r; ret += r; }
    // Verkäufe: Erlös nach Kosten auf die Konten, die Kosten verlassen das Vermögen
    for (let j = 0; j < iw.length; j++) {
      const m = illiq[j];
      if (!verkauft[j] && m.verkaufAlter !== null && m.verkaufAlter !== undefined && a >= m.verkaufAlter && b.length > 0) {
        const kost = iw[j] * (m.kosten ?? 0) / 100, erl = iw[j] - kost;
        let aufKonten = erl; // was nicht in eine Klasse gelenkt wird
        if (zielIdx !== null) for (const [idx, anteil] of zielIdx[j]) { const t = erl * anteil; b[idx] += t; aufKonten -= t; }
        b[ziel] += aufKonten; iw[j] = 0; verkauft[j] = true;
        if (aufzeichnen) sim.verkaeufe.push({ alter: a, name: m.name, wert: erl + kost, erloes: erl, kostenProzent: m.kosten ?? 0, ziele: verkaufsZiele(m) });
      }
    }
    // Einmalige Zahlungen und fällige Restschulden: Zuflüsse auf die Konten, Abflüsse wie eine Entnahme
    let extra = 0, zufluss = 0;
    for (let j = 0; j < einmal.length; j++) {
      if (gezahlt[j] || a < einmal[j].alter) continue;
      gezahlt[j] = true;
      const zahlung = einmal[j].betrag;
      if (zahlung >= 0) {
        zufluss += zahlung;
        if (b.length > 0) { // in die gewählten Klassen, der Rest auf die Konten
          let aufKonten = zahlung;
          if (einmalZielIdx !== null) for (const [idx, anteil] of einmalZielIdx[j]) { const t = zahlung * anteil; b[idx] += t; aufKonten -= t; }
          b[ziel] += aufKonten;
        }
      } else extra -= zahlung;
      if (aufzeichnen) {
        const er = { alter: a, art: zahlung >= 0 ? "zufluss" : "abfluss", name: einmal[j].name, betrag: Math.abs(zahlung) }, zl = zahlung >= 0 ? verkaufsZiele(einmal[j]) : [];
        if (zl.length) er.ziele = zl;
        sim.ereignisse.push(er);
      }
    }
    const gezielt = []; // Schlusszahlungen, die zuerst aus einer bestimmten Klasse kommen
    for (let j = 0; j < schulden.length; j++) {
      if (getilgt[j] || monat < mEnde[j]) continue;
      getilgt[j] = true;
      const k = schulden[j];
      if (folge[j] !== null) { // Anschlussfinanzierung: nichts fließt ab, die Restschuld läuft weiter
        rest2[j] = k.restAmEnde;
        if (aufzeichnen) sim.ereignisse.push({ alter: a, art: "anschluss", name: k.name, betrag: k.restAmEnde, rate: folge[j].rate, zins: k.anschluss.zins, tilgung: k.anschluss.tilgung });
        continue;
      }
      const q = quelleIdx !== null ? quelleIdx[j] : -1;
      if (q >= 0) gezielt.push([q, k.restAmEnde]); else extra += k.restAmEnde;
      if (aufzeichnen && k.restAmEnde > 0) sim.ereignisse.push(q >= 0 ? { alter: a, art: "tilgung", name: k.name, betrag: k.restAmEnde, aus: k.tilgungAus } : { alter: a, art: "tilgung", name: k.name, betrag: k.restAmEnde });
    }
    // Ablösung eines Folgekredits: der offene Rest wird auf einmal fällig
    for (let j = 0; j < schulden.length; j++) {
      if (!(rest2[j] > 0) || monat < mAbl[j]) continue;
      const betrag = rest2[j], q = abloeseIdx !== null ? abloeseIdx[j] : -1;
      rest2[j] = 0;
      if (q >= 0) gezielt.push([q, betrag]); else extra += betrag;
      if (aufzeichnen) sim.ereignisse.push(q >= 0 ? { alter: a, art: "abloesung", name: schulden[j].name, betrag, aus: schulden[j].anschluss.abloesungAus } : { alter: a, art: "abloesung", name: schulden[j].name, betrag });
    }
    const vorher = summe(b);
    let ausKlasse = 0;
    for (const [idx, betrag] of gezielt) { const t = Math.min(betrag, Math.max(0, b[idx])); b[idx] -= t; ausKlasse += t; extra += betrag - t; }
    const netto = bedarfPlan - inc + extra; // > 0: Entnahme aus dem Portfolio, < 0: Überschuss
    if (netto < 0) {
      if (b.length > 0) b[ziel] -= netto;
    } else if (netto > 0) {
      let rest = netto;
      const zuerst = kontenZuerst && kontoIdx >= 0;
      if (zuerst) { const t = Math.min(rest, Math.max(0, b[kontoIdx])); b[kontoIdx] -= t; rest -= t; }
      let summe = 0;
      for (let i = 0; i < b.length; i++) if (!(kontenZuerst && i === kontoIdx)) summe += Math.max(0, b[i]);
      if (rest > 0) {
        if (summe >= rest) {
          for (let i = 0; i < b.length; i++) if (!(kontenZuerst && i === kontoIdx)) b[i] -= rest * Math.max(0, b[i]) / summe;
          rest = 0;
        } else {
          for (let i = 0; i < b.length; i++) if (!(kontenZuerst && i === kontoIdx)) b[i] = Math.min(b[i], 0);
          rest -= summe;
        }
      }
      if (rest > 0.005 && sim.reichtBis === null) sim.reichtBis = a;
    }
    if (kontoIdx >= 0 && kontenZuerst && b[kontoIdx] <= 0.005 && sim.kontenLeerMit === null && netto > 0) sim.kontenLeerMit = a;
    const liq = summe(b), v = liq + summe(iw);
    if (!aufzeichnen && bahn === null && sim.reichtBis !== null) return sim;
    v0 = Math.max(0, v0 + inc - bedarfPlan + zufluss - extra - ausKlasse);
    const bed = Math.min(bedarfPlan, vorher + inc), ausPf = vorher - liq;
    cur[2] += ret; cur[3] += bed; cur[5] += inc; cur[6] += ausPf;
    if (monat <= 12) { sim.erste12.rendite += ret; sim.erste12.bedarf += bed; sim.erste12.einnahmen += inc; sim.erste12.ausPortfolio += ausPf; }
    if (mon === 12) { cur[1] = v; cur[4] = v0; cur[7] = restschuld(monat); cur[8] = teuerung; cur[9] /= nZeile; if (aufzeichnen) { cur[10] = jeKlasse(); sim.jahre.push(cur); } if (bahn !== null) bahn(zeileNr++, v - cur[7], teuerung); cur = null; }
  }
  return sim;
}

/** Rechnet alles, was die Abteilungen zeigen, aus dem Datenstand (Bankdaten und Plan). */
export function rechne(stand) {
  const plan = stand.plan, heute = String(stand.heute).slice(0, 10);
  const jahrHeute = Number(heute.slice(0, 4));
  const alter = jahrHeute - plan.geburtsjahr;
  const phasen = [...(plan.phasen ?? [])].sort((a, b) => a.ab - b.ab);
  const einnahmen = plan.einnahmen ?? [];
  const werte = plan.werte ?? [];
  const positionen = (stand.depots ?? []).flatMap((d) => d.positionen ?? []);

  const depots = sum(positionen, (p) => p.wert);
  const konten = sum(stand.konten ?? [], (k) => k.saldo ?? 0);
  const weitere = sum(werte, (w) => w.wert);
  const gesamt = depots + konten + weitere;

  // Assetklassen
  const kl = new Map();
  const add = (name, wert) => kl.set(name, (kl.get(name) ?? 0) + wert);
  for (const p of positionen) add(p.klasse || KLASSEN[0], p.wert);
  add(KONTEN_KLASSE, konten);
  for (const w of werte) add(w.klasse, w.wert);
  const klassen = [...kl].map(([name, wert]) => ({ name, wert, anteil: gesamt > 0 ? wert / gesamt : 0, rendite: renditeKlasse(plan, name), ertrag: wert * renditeKlasse(plan, name) }));
  const renditeGewichtet = sum(klassen, (k) => k.anteil * k.rendite);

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

  // Hochrechnung je Assetklasse
  const illiq = werte.filter(illiquide);
  const illiqJeKlasse = new Map();
  for (const w of illiq) illiqJeKlasse.set(w.klasse, (illiqJeKlasse.get(w.klasse) ?? 0) + w.wert);
  // Für die Hochrechnung kommen Klassen dazu, die heute leer sind, in die aber ein Verkaufserlös fließen soll
  const simKlassen = [...klassen];
  const dazuKlasse = (n) => { if (!simKlassen.some((k) => k.name === n)) simKlassen.push({ name: n, wert: 0, rendite: renditeKlasse(plan, n) }); };
  for (const w of illiq) for (const z of verkaufsZiele(w)) dazuKlasse(z.klasse);
  for (const k of plan.schulden ?? []) if (quellKlassen().includes(k.tilgungAus)) dazuKlasse(k.tilgungAus);
  for (const e of plan.einmal ?? []) if (e.betrag >= 0) for (const z of verkaufsZiele(e)) dazuKlasse(z.klasse);
  for (const k of plan.schulden ?? []) if (k.anschluss && quellKlassen().includes(k.anschluss.abloesungAus)) dazuKlasse(k.anschluss.abloesungAus);
  const namen = simKlassen.map((k) => k.name);
  const start = simKlassen.map((k) => Math.max(0, k.wert - (illiqJeKlasse.get(k.name) ?? 0)));
  const mf = simKlassen.map((k) => Math.pow(1 + k.rendite, 1 / 12));
  const kontoIdx = namen.indexOf(KONTEN_KLASSE);
  const kontenZuerst = plan.reihenfolge !== "anteilig";
  // je illiquidem Wert: [Platz der Zielklasse, Anteil als Bruchteil]; zusammen nie mehr als der ganze Erlös
  // Anteile eines Zuflusses je Zielklasse, zusammen höchstens 100 %
  const anteile = (x) => { let frei = 1; return verkaufsZiele(x).map((z) => { const a = Math.min(frei, z.anteil / 100); frei -= a; return [namen.indexOf(z.klasse), a]; }).filter(([, a]) => a > 0); };
  const zielIdx = illiq.map(anteile), einmalZielIdx = (plan.einmal ?? []).map((e) => (e.betrag >= 0 ? anteile(e) : []));
  const quelleIdx = (plan.schulden ?? []).map((k) => (quellKlassen().includes(k.tilgungAus) ? namen.indexOf(k.tilgungAus) : -1));
  const abloeseIdx = (plan.schulden ?? []).map((k) => (k.anschluss && quellKlassen().includes(k.anschluss.abloesungAus) ? namen.indexOf(k.anschluss.abloesungAus) : -1));
  const basis = { start, mf, kontoIdx, kontenZuerst, illiq, illiqIdx: illiq.map((w) => namen.indexOf(w.klasse)), zielIdx, quelleIdx, einmalZielIdx, abloeseIdx, phasen, einnahmen, plan, heute };
  const sim = simuliere(basis);
  // dauerhaft möglicher Monatsbetrag bis zum Ende der Rechnung (mit Einnahmen), per Intervallhalbierung
  let lo = 0, hi = Math.max(1000, gesamt / 12 + 100000);
  for (let it = 0; it < 60; it++) {
    const mid = (lo + hi) / 2;
    if (simuliere({ ...basis, konstant: mid, aufzeichnen: false }).reichtBis === null) lo = mid; else hi = mid;
  }

  // Stichtage: jeder Phasenbeginn, jeder Beginn und jedes Ende einer Einnahme
  const stich = new Set([alter]);
  for (const p of phasen) if (p.ab >= alter) stich.add(p.ab);
  for (const e of einnahmen) {
    if (e.ab >= alter) stich.add(e.ab);
    if (e.bis !== null && e.bis !== undefined && e.bis + 1 >= alter) stich.add(e.bis + 1);
  }
  // Beträge in heutiger Kaufkraft: eine Einnahme mit eigener Steigerung läuft der Inflation davon oder hinterher
  const monHeute = Number(heute.slice(5, 7)), infl = plan.inflation ?? 0;
  const monateBis = (a) => Math.max(0, (plan.geburtsjahr + a - jahrHeute) * 12 - monHeute + 1); // bis zum Januar des Jahres mit diesem Alter

  // Feste Ausgaben und Kreditraten nach Alter, in heutiger Kaufkraft (Raten sind feste Eurobeträge und verlieren mit der Inflation an Gewicht)
  const ausgaben = plan.ausgaben ?? [], kredite = plan.schulden ?? [], dazu = ausgabenDazu(plan);
  const kEnde = kredite.map((k) => kreditEnde(k, plan.geburtsjahr));
  // Eine Rate zählt für ein Alter, wenn der Kredit über den Januar jenes Jahres hinaus läuft; für heute, wenn er noch läuft.
  const rateLaeuft = (j, a) => (a === alter ? (kEnde[j].jahr - jahrHeute) * 12 + kEnde[j].monat - monHeute > 1 : kEnde[j].jahr * 12 + kEnde[j].monat > (plan.geburtsjahr + a) * 12 + 1);
  const festBei = (a) => sum(ausgaben, (x) => (laeuft(x, a) ? x.betrag : 0));
  // Folgekredit: seine Rate zählt ab dem Jahr nach dem Vertragsende, bis er getilgt ist
  const kFolge = kredite.map(anschlussVon), kStart = kEnde.map((e) => Math.max(1, (e.jahr - jahrHeute) * 12 + e.monat - monHeute));
  const kAbl = kredite.map((k, j) => { const e = abloesungVon(k); return e === null ? Infinity : Math.max(kStart[j] + 1, (e.jahr - jahrHeute) * 12 + e.monat - monHeute); });
  const folgeLaeuft = (j, a) => kFolge[j] !== null && a > alter && monateBis(a) > kStart[j] && monateBis(a) <= kStart[j] + kFolge[j].monate && monateBis(a) < kAbl[j];
  const ratenNominal = (a) => kredite.reduce((s, k, j) => s + (rateLaeuft(j, a) ? (k.rate ?? 0) : 0) + (folgeLaeuft(j, a) ? kFolge[j].rate : 0), 0);
  const ratenBei = (a) => ratenNominal(a) / Math.pow(1 + infl / 100, monateBis(a) / 12);
  const stufenAlter = new Set([alter]);
  for (const x of ausgaben) if (x.bis !== null && x.bis !== undefined && x.bis + 1 > alter && x.bis + 1 <= plan.bisAlter) stufenAlter.add(x.bis + 1);
  for (let a = alter + 1; a <= plan.bisAlter; a++) if (Math.abs(ratenNominal(a) - ratenNominal(a - 1)) > 0.005) stufenAlter.add(a);
  const hatFeste = ausgaben.length > 0 || kredite.some((k, j) => k.rate > 0 || kFolge[j] !== null);
  const feste = {
    modus: dazu ? "dazu" : "enthalten", anzahl: ausgaben.length,
    stufen: hatFeste ? [...stufenAlter].sort((a, b) => a - b).map((a) => ({ alter: a, jahr: plan.geburtsjahr + a, ausgaben: festBei(a), raten: ratenBei(a), summe: festBei(a) + ratenBei(a), bedarf: planBetrag(phasen, a), jetzt: a === alter })) : [],
  };
  if (dazu) for (const a of stufenAlter) stich.add(a);
  const bedarfBei = (a) => planBetrag(phasen, a) + (dazu ? festBei(a) + ratenBei(a) : 0);

  const stichtage = [...stich].sort((a, b) => a - b).map((a) => {
    const m = monateBis(a);
    const ein = sum(einnahmen, (e) => (aktiv(e, a) ? e.betrag * Math.pow((1 + (e.steigerung ?? infl) / 100) / (1 + infl / 100), m / 12) : 0));
    const bedarf = bedarfBei(a);
    return { alter: a, jahr: plan.geburtsjahr + a, bedarf, einnahmen: ein, portfolio: bedarf - ein, jetzt: a === alter };
  });

  const bedarfMonat = bedarfBei(alter), einnahmenMonat = einnahmenBetrag(einnahmen, alter);
  const schuldenHeute = sum(plan.schulden ?? [], (k) => k.heute);
  return {
    schuldenHeute, nettoVermoegen: gesamt - schuldenHeute, inflation: plan.inflation ?? 0, ereignisse: sim.ereignisse, feste,
    heute, alter, geburtsjahr: plan.geburtsjahr, bisAlter: plan.bisAlter,
    gesamt, depots, konten, weitere, klassen, renditeGewichtet,
    bedarfMonat, einnahmenMonat, planPortfolioMonat: Math.max(0, bedarfMonat - einnahmenMonat),
    istPortfolioMonat, istRechnung: brutto ? "brutto" : "netto", istSeit, istMonate, abfluss, zufluss, netto, korrektur: korr, monate,
    einstand, wertMitEinstand,
    reichtBis: sim.reichtBis, kontenLeerMit: sim.kontenLeerMit, nachhaltigMonat: lo, erste12: sim.erste12,
    jahre: sim.jahre, verkaeufe: sim.verkaeufe, kontenZuerst, illiquide: illiq, stichtage, basis, klassenNamen: namen,
    verlaufSeit, verlaufTage, hatVerlauf,
    twr: hatVerlauf ? twrFaktor - 1 : null,
    twrProJahr: hatVerlauf && verlaufTage >= 180 ? Math.pow(twrFaktor, 365.25 / verlaufTage) - 1 : null,
    ertragSeitStart, nettoEntnahmenVerlauf: hatVerlauf ? nettoVerlauf : null,
  };
}
