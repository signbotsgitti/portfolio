// Depots selbst bewerten (public/lib/kurse.js): Fortrechnen mit Kursen, Probe gegen den Kurs der Bank, Wechselkurse,
// was heute zu holen ist und wie Antworten der Kursfunktion ins Fach eingehen.
import test from "node:test";
import assert from "node:assert/strict";
import { mitKursen, faellig, frei, zaehle, mitSymbolen, mitFx, mitAntwort, passend, leer, isins, symbol, juengsterBoersentag, TOLERANZ, BEHALTEN } from "../public/lib/kurse.js";
import { rechne } from "../public/lib/rechnung.js";
import { wirksam } from "../public/lib/plan.js";
import { muster } from "./_muster.mjs";

const nahe = (a, b, was, tol = 0.005) => assert.ok(Math.abs(a - b) <= tol, `${was}: ${a} statt ${b}`);
const A = "XX0000000001", B = "XX0000000002", C = "XX0000000003", D = "XX0000000004";
/** Ein Depot mit Bestand vom 07.12.: 100 Stück zu 50 €, 10 Stück zu 200 €, Anleihe 20.000 nominal zu 98 %, 40 Stück zu 25 €. */
const stand = () => ({ heute: "2026-12-07", depots: [{ name: "Depot", nr: "…0004", positionen: [
  { isin: A, name: "Fonds A", anzahl: 100, kurs: 50, wert: 5000, datum: "2026-12-07", klasse: "Aktien & Aktienfonds", einstand: 4000 },
  { isin: B, name: "Aktie B", anzahl: 10, kurs: 200, wert: 2000, datum: "2026-12-07", klasse: "Aktien & Aktienfonds" },
  { isin: C, name: "Anleihe C", anzahl: 20000, kurs: 98, wert: 19600, datum: "2026-12-07", klasse: "Anleihen" },
  { isin: D, name: "Aktie D", anzahl: 40, kurs: 25, wert: 1000, datum: "2026-12-07", klasse: "Aktien & Aktienfonds" }] }], konten: [] });
const fach = (mehr = {}) => ({ ...leer("alphavantage"), sym: { [A]: { l: [{ s: "MUA.DEX", w: "EUR", platz: "Xetra" }], i: 0 }, [B]: { l: [{ s: "MUB", w: "USD", platz: "USA" }], i: 0 }, [C]: { l: [], i: 0 }, [D]: { l: [{ s: "MUD.DEX", w: "EUR", platz: "Xetra" }, { s: "MUD.FRK", w: "EUR", platz: "Frankfurt" }], i: 0 } }, ...mehr });

test("Fortrechnen: Wert der Bank mal Kursänderung seit dem Tag des Bestands; alles andere bleibt beim Wert der Bank", () => {
  // A: Quelle am 07.12. 50,40 (Bank 50,00: passt), am 14.12. 52,92 → +5 %
  // B in Dollar: am 07.12. 216 $ bei 1,08 $/€ = 200 €; am 14.12. 220,5 $ bei 1,05 = 210 € → +5 %
  const k = fach({ k: { [A]: { r: [["2026-12-04", 49], ["2026-12-07", 50.4], ["2026-12-14", 52.92]], w: "EUR", s: "MUA.DEX", am: "2026-12-15" },
    [B]: { r: [["2026-12-07", 216], ["2026-12-14", 220.5]], w: "USD", s: "MUB", am: "2026-12-15" } }, fx: { USD: [["2026-12-04", 1.07], ["2026-12-07", 1.08], ["2026-12-14", 1.05]] }, fxAm: "2026-12-15" });
  const { stand: s, tag, lage } = mitKursen(stand(), k), [a, b, c, d] = s.depots[0].positionen;
  assert.deepEqual([tag, s.heute, s.kursTag, s.bestandTag], ["2026-12-14", "2026-12-14", "2026-12-14", "2026-12-07"]);
  assert.deepEqual([a.wert, a.kurs, a.datum, a.bankWert, a.bankDatum, a.anzahl, a.einstand], [5250, 52.5, "2026-12-14", 5000, "2026-12-07", 100, 4000], "A: +5 %, Stückzahl und Einstand bleiben");
  nahe(b.wert, 2100, "B: Kurs und Wechselkurs zusammen +5 %"); nahe(b.kurs, 210, "B Kurs in Euro", 0.0001);
  assert.deepEqual([c, d], [stand().depots[0].positionen[2], stand().depots[0].positionen[3]], "Anleihe und Aktie ohne Kurs unverändert");
  assert.deepEqual(lage, { [A]: { art: "kurs", s: "MUA.DEX", tag: "2026-12-14" }, [B]: { art: "kurs", s: "MUB", tag: "2026-12-14" }, [C]: { art: "ohneSymbol" }, [D]: { art: "offen" } });
  assert.deepEqual(mitKursen(stand(), null), { stand: stand(), tag: null, lage: {} }, "ohne Fach: der Datenstand, wie er ist");
  assert.equal(mitKursen(stand(), leer("alphavantage")).stand.heute, "2026-12-07", "leeres Fach: der Tag bleibt");
});

test("Probe und Grenzfälle: falsches Symbol, neuer Bestand der Bank, zu alter Bestand, fehlender Wechselkurs", () => {
  const mit = (eintrag, mehr = {}) => mitKursen(stand(), fach({ k: { [A]: { w: "EUR", s: "MUA.DEX", am: "2026-12-15", ...eintrag } }, ...mehr }));
  // Kurs der Quelle am Tag des Bestands 6 % neben dem Kurs der Bank: nicht verwenden
  let x = mit({ r: [["2026-12-07", 53.1], ["2026-12-14", 55]] });
  assert.deepEqual([x.stand.depots[0].positionen[0].wert, x.tag, x.stand.heute, x.lage[A]], [5000, null, "2026-12-07", { art: "weichtAb", s: "MUA.DEX", quelle: 53.1, bank: 50, tag: "2026-12-07" }]);
  assert.equal(mit({ r: [["2026-12-07", 50 * (1 + TOLERANZ) - 0.01], ["2026-12-14", 55]] }).lage[A].art, "kurs", "knapp innerhalb der Toleranz");
  assert.equal(mit({ r: [["2026-12-07", 50 * (1 - TOLERANZ) - 0.01], ["2026-12-14", 55]] }).lage[A].art, "weichtAb", "knapp außerhalb");
  // Der Bestand der Bank ist so neu wie der jüngste Kurs: der Wert der Bank gilt
  x = mit({ r: [["2026-12-04", 49], ["2026-12-07", 50.4]] });
  assert.deepEqual([x.lage[A].art, x.stand.depots[0].positionen[0].wert, x.stand.heute], ["bank", 5000, "2026-12-07"]);
  // Bezug ist der letzte Handelstag bis zum Tag des Bestands (Bestand am Sonntag, Kurs vom Freitag)
  const so = stand(); so.depots[0].positionen[0].datum = "2026-12-06";
  x = mitKursen(so, fach({ k: { [A]: { r: [["2026-12-04", 50], ["2026-12-07", 51], ["2026-12-08", 52]], w: "EUR", s: "MUA.DEX", am: "2026-12-15" } } }));
  assert.deepEqual([x.stand.depots[0].positionen[0].wert, x.lage[A].tag], [5200, "2026-12-08"]);
  // Bestand älter als alle Kurse; fremde Währung ohne Wechselkurs; Position ohne Wert
  assert.equal(mit({ r: [["2026-12-08", 50], ["2026-12-14", 55]] }).lage[A].art, "ohneBezug");
  assert.equal(mitKursen(stand(), fach({ k: { [B]: { r: [["2026-12-07", 216], ["2026-12-14", 220]], w: "USD", s: "MUB", am: "2026-12-15" } } })).lage[B].art, "ohneFx");
  const leerP = stand(); leerP.depots[0].positionen[0].wert = 0;
  assert.equal(mitKursen(leerP, fach({ k: { [A]: { r: [["2026-12-07", 50], ["2026-12-14", 55]], w: "EUR", s: "MUA.DEX", am: "2026-12-15" } } })).lage[A].art, "offen");
  assert.deepEqual(mit({ r: [], fehler: "Felder: anders" }).lage[A], { art: "offen", s: "MUA.DEX", fehler: "Felder: anders" }, "unlesbare Antwort: Hinweis bleibt sichtbar");
});

test("Was zu holen ist, das Kontingent und die Antworten der Kursfunktion", () => {
  const H = "2026-12-15";
  let k = leer("alphavantage");
  assert.deepEqual([isins(stand()), faellig(stand(), k, H)], [[A, B, C, D], { symbole: [A, B, C, D], kurse: [], fx: [] }]);
  k = mitSymbolen(k, { [A]: [{ s: "MUA.DEX", w: "EUR", platz: "Xetra", mehr: 1 }], [B]: [{ s: "MUB", w: "USD", platz: "USA" }], [C]: [], [D]: [{ s: "MUD.DEX", w: "EUR", platz: "Xetra" }, { s: "MUD.FRK", w: "EUR", platz: "Frankfurt" }] });
  assert.deepEqual([k.sym[A], symbol(k, C), symbol(k, D).s, symbol(k, "fehlt")], [{ l: [{ s: "MUA.DEX", w: "EUR", platz: "Xetra" }], i: 0 }, null, "MUD.DEX", null]);
  assert.deepEqual(faellig(stand(), k, H), { symbole: [], kurse: [A, B, D], fx: ["USD"] }, "die Anleihe ohne Symbol ist nicht fällig");
  k = mitFx(k, { USD: [["2026-12-14", 1.05]], JPY: [] }, H);
  assert.deepEqual([k.fx, k.fxAm, faellig(stand(), k, H).fx], [{ USD: [["2026-12-14", 1.05]] }, H, []]);
  // wechselt ein Wertpapier an einen Börsenplatz in anderer Währung, ist deren Kurs noch am selben Tag fällig
  const gbp = { ...k, sym: { ...k.sym, [D]: { l: [{ s: "MUD.DEX", w: "EUR", platz: "Xetra" }, { s: "MUD.L", w: "GBP", platz: "London" }], i: 1 } } };
  assert.deepEqual([faellig(stand(), gbp, H).fx, faellig(stand(), mitFx(gbp, { GBP: [["2026-12-14", 0.83]] }, H), H).fx], [["GBP"], []]);
  // Kontingent
  assert.deepEqual([frei(k, H, 25), frei(zaehle(zaehle(k, H), H), H, 25), frei(zaehle(k, "2026-12-14"), H, 25), frei({ ...k, aus: H }, H, 25), frei(zaehle(k, H), H, 1)], [25, 23, 25, 0, 0]);
  // Kurse kommen
  const lang = Array.from({ length: 30 }, (_, i) => [`2026-11-${String(i + 1).padStart(2, "0")}`, 50 + i]);
  let r = mitAntwort(k, A, { ok: true, reihe: lang }, H);
  assert.deepEqual([r.weiter, r.kurse.k[A].r.length, r.kurse.k[A].r[0][0], r.kurse.k[A].w, r.kurse.k[A].s, r.kurse.k[A].am], [true, BEHALTEN, "2026-11-16", "EUR", "MUA.DEX", H]);
  k = r.kurse;
  assert.deepEqual(faellig(stand(), k, H).kurse, [B, D]); assert.deepEqual(faellig(stand(), k, "2026-12-16").kurse, [B, D, A], "morgen wieder, die nie abgerufenen zuerst");
  // unbekanntes Symbol: nächster Börsenplatz, bleibt fällig; ohne weiteren Platz ist Schluss
  r = mitAntwort(k, D, { ok: false, grund: "unbekannt" }, H); k = r.kurse;
  assert.deepEqual([r.weiter, symbol(k, D).s, faellig(stand(), k, H).kurse], [true, "MUD.FRK", [B, D]]);
  r = mitAntwort(k, D, { ok: false, grund: "unbekannt" }, H); k = r.kurse;
  assert.deepEqual([symbol(k, D), faellig(stand(), k, H).kurse, mitKursen(stand(), k).lage[D]], [null, [B], { art: "ohneSymbol" }]);
  // Kontingent erschöpft: Schluss für heute; fehlender Schlüssel: Schluss ohne Vermerk; Unlesbares: für heute erledigt
  r = mitAntwort(k, B, { ok: false, grund: "kontingent" }, H);
  assert.deepEqual([r.weiter, r.kurse.aus, frei(r.kurse, H, 25), frei(r.kurse, "2026-12-16", 25)], [false, H, 0, 25]);
  assert.deepEqual([mitAntwort(k, B, { ok: false, grund: "schluessel" }, H).weiter, mitAntwort(k, B, { ok: false, grund: "schluessel" }, H).kurse], [false, k]);
  r = mitAntwort(k, B, { ok: false, grund: "unlesbar", hinweis: "Felder: anders" }, H);
  assert.deepEqual([r.weiter, r.kurse.k[B], faellig(stand(), r.kurse, H).kurse], [true, { r: [], w: "USD", s: "MUB", am: H, fehler: "Felder: anders" }, []]);
  r = mitAntwort(k, A, undefined, H);
  assert.deepEqual([r.kurse.k[A].r.length, r.kurse.k[A].fehler], [BEHALTEN, "keine Antwort"], "bei einer Störung bleiben die alten Kurse");
  // andere Quelle: Symbole und Kurse beginnen neu
  assert.deepEqual([passend(k, "alphavantage") === k, passend(k, "eodhd"), passend(null, "eodhd").q, passend({ v: 0 }, "eodhd").sym], [true, leer("eodhd"), "eodhd", {}]);
});

test("In der Rechnung: Vermögen und Klassen folgen den fortgerechneten Werten", () => {
  const m = muster(), isin = m.depots[0].positionen[0].isin, p = m.depots[0].positionen[0], je = p.wert / p.anzahl;
  const k = { ...leer("alphavantage"), sym: { [isin]: { l: [{ s: "MUA.DEX", w: "EUR", platz: "Xetra" }], i: 0 } }, k: { [isin]: { r: [["2026-12-07", je], ["2026-12-14", je * 1.1]], w: "EUR", s: "MUA.DEX", am: "2026-12-15" } } };
  const vorher = rechne(wirksam(m, m.plan)), mk = mitKursen(m, k), nachher = rechne(wirksam(mk.stand, m.plan));
  nahe(nachher.gesamt - vorher.gesamt, p.wert * 0.1, "Vermögen steigt um 10 % dieser Position", 0.01);
  assert.equal(mk.stand.heute, "2026-12-14"); assert.equal(mk.stand.depots[0].positionen[0].bankWert, p.wert);
});

test("Am Wochenende ist mit den Freitagskursen nichts fällig", () => {
  const SA = "2026-12-19", SO = "2026-12-20", MO = "2026-12-21";
  assert.deepEqual([juengsterBoersentag("2026-12-18"), juengsterBoersentag(SA), juengsterBoersentag(SO), juengsterBoersentag(MO), juengsterBoersentag("2027-01-03")], ["2026-12-18", "2026-12-18", "2026-12-18", MO, "2027-01-01"]);
  const sym = { [A]: { l: [{ s: "MUA.DEX", w: "EUR", platz: "Xetra" }], i: 0 }, [B]: { l: [{ s: "MUB", w: "USD", platz: "USA" }], i: 0 }, [C]: { l: [], i: 0 }, [D]: { l: [{ s: "MUD.DEX", w: "EUR", platz: "Xetra" }], i: 0 } };
  const reihe = (bis) => [["2026-12-16", 50], ["2026-12-17", 51], ...(bis >= "2026-12-18" ? [["2026-12-18", 52]] : [])];
  const fach = (am, bisA, bisB, fxBis, fxAm) => ({ ...leer("alphavantage"), sym, fxAm,
    k: { [A]: { r: reihe(bisA), w: "EUR", s: "MUA.DEX", am }, [B]: { r: reihe(bisB), w: "USD", s: "MUB", am }, [D]: { r: reihe("2026-12-18"), w: "EUR", s: "MUD.DEX", am } },
    fx: { USD: fxBis >= "2026-12-18" ? [["2026-12-17", 1.05], ["2026-12-18", 1.06]] : [["2026-12-17", 1.05]] } });
  // Freitag abends alles geholt: Samstag und Sonntag nichts, Montag wieder alles
  const fr = fach("2026-12-18", "2026-12-18", "2026-12-18", "2026-12-18", "2026-12-18");
  assert.deepEqual([faellig(stand(), fr, SA), faellig(stand(), fr, SO)], [{ symbole: [], kurse: [], fx: [] }, { symbole: [], kurse: [], fx: [] }]);
  assert.deepEqual(faellig(stand(), fr, MO), { symbole: [], kurse: [A, B, D], fx: ["USD"] });
  // Freitag vor Börsenschluss geholt (Kurse bis Donnerstag): am Samstag einmal; liefert die Quelle den Freitag noch nicht, am Sonntag noch einmal
  const vorSchluss = fach("2026-12-18", "2026-12-17", "2026-12-18", "2026-12-17", "2026-12-18");
  assert.deepEqual(faellig(stand(), vorSchluss, SA), { symbole: [], kurse: [A], fx: ["USD"] });
  const nachgeholt = fach(SA, "2026-12-17", "2026-12-18", "2026-12-18", SA);
  assert.deepEqual([faellig(stand(), nachgeholt, SA).kurse, faellig(stand(), nachgeholt, SO)], [[], { symbole: [], kurse: [A], fx: [] }]);
  // eine Währung ohne Kurse ist immer fällig
  assert.deepEqual(faellig(stand(), { ...fr, fx: {} }, SO).fx, ["USD"]);
});
