// Bank-Hub in Tragweite: Konten zuordnen, Kontostände übernehmen, Weg der Entnahmen. Nur erfundene Musterdaten.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hubKonten, zuordnen, vorschlag, auswahlVon, mitBankhub, entnahmeWege, hubTage, nrVon, ortszeit, WERTPAPIER } from "../public/lib/bankhub.js";
import { formAusPlan, planAusForm, gleich, wirksam } from "../public/lib/plan.js";
import { ergebnis, entnahmenJahr } from "../public/lib/stand.js";
import { muster } from "./_muster.mjs";
import { hubDaten, bankhubLaden, ID } from "./_bankhub-muster.mjs";

const HEUTE = "2026-12-07";
const stand = () => JSON.parse(readFileSync(new URL("./fixtures/stand-basis.json", import.meta.url), "utf8"));
const nahe = (a, b, was) => assert.ok(Math.abs(a - b) < 0.005, `${was}: ${a} statt ${b}`);
const ohneIban = (x, was) => assert.ok(!/DE00\d{6}/.test(JSON.stringify(x)), `${was}: keine IBAN im Ergebnis`);

test("Konten aus dem Hub: letzte vier Ziffern, Kontostand, Ortszeit, ohne IBAN", () => {
  const h = hubKonten(hubDaten());
  assert.deepEqual(h.map((k) => [k.id, k.bank, k.nr, k.name]), [
    [ID.a, "Beispielbank", "…0001", "Verrechnungskonto"], [ID.b, "Beispielbank", "…0002", "Tagesgeld"], [ID.c, "Musterbank", "…0003", "Girokonto"],
    [ID.d, "Sparkasse Muster", "…0042", "Gemeinschaftskonto"], [ID.e, "Geschäftsbank", "…0077", "Geschäftskonto"]]);
  assert.deepEqual([h[0].saldo, h[0].saldoDatum, h[0].gueltigBis, h[4].kontoart], [25600.4, "2026-12-08 05:23:00", "2027-06-07T00:00:00Z", "geschäftlich"]);
  assert.equal(ortszeit("2026-07-01T10:00:00Z"), "2026-07-01 12:00:00", "Sommerzeit");
  assert.equal(nrVon("DE00 1000 0000 0000 0000 12"), "…0012"); assert.equal(nrVon(null), "");
  const ohneSaldo = hubDaten(); ohneSaldo.konten[0].saldo = null; ohneSaldo.konten[1].saldo.betrag = "x";
  assert.deepEqual(hubKonten(ohneSaldo).slice(0, 2).map((k) => [k.saldo, k.saldoDatum]), [[null, null], [null, "2026-12-08 05:23:00"]]);
  assert.deepEqual(hubKonten(null), []);
  ohneIban(h, "hubKonten");
});

test("Zuordnung über die letzten vier Ziffern; Vorbelegung; doppelte Endziffern", () => {
  const h = hubKonten(hubDaten()), st = stand();
  const z = zuordnen(h, st.konten);
  assert.deepEqual(h.map((k) => z.get(k.id).konto?.name ?? null), ["Verrechnungskonto", "Tagesgeld", "Girokonto", null, null]);
  assert.deepEqual(vorschlag(h, st.konten), [ID.a, ID.b, ID.c]);
  // gespeicherte Wahl geht vor, auch eine leere
  assert.deepEqual(auswahlVon({ bankhub: { konten: [ID.d] } }, h, st.konten), [ID.d]);
  assert.deepEqual(auswahlVon({ bankhub: { konten: [] } }, h, st.konten), []);
  assert.deepEqual(auswahlVon({ bankhub: { konten: null, von: ID.a } }, h, st.konten), [ID.a, ID.b, ID.c]);
  assert.deepEqual(auswahlVon(null, h, st.konten), [ID.a, ID.b, ID.c]);
  // zwei Hub-Konten enden auf …0001: keins wird zugeordnet; ebenso, wenn der Stand die Ziffern doppelt hat
  const doppelt = [...h, { ...h[3], id: "x", nr: "…0001" }];
  const z2 = zuordnen(doppelt, st.konten);
  assert.deepEqual([z2.get(ID.a).konto, z2.get(ID.a).mehrdeutig, z2.get("x").mehrdeutig, z2.get(ID.b).konto?.name], [null, true, true, "Tagesgeld"]);
  const z3 = zuordnen(h, [...st.konten, { ...st.konten[1], name: "Zweites" }]);
  assert.deepEqual([z3.get(ID.b).konto, z3.get(ID.b).mehrdeutig], [null, true]);
  assert.deepEqual(vorschlag(doppelt, st.konten), [ID.b, ID.c]);
});

test("Kontostände aus dem Hub: neuerer gilt, neue Konten kommen hinzu, abgewählte zählen nicht", () => {
  const h = hubKonten(hubDaten()), st = stand(), vorher = JSON.stringify(st);
  assert.equal(mitBankhub(st, null, []), st); assert.equal(mitBankhub(st, [], []), st); assert.equal(mitBankhub(null, h, []), null);
  // Vorbelegung: …0001 und …0002 aus dem Hub (neuer), …0003 bleibt vom Surface (Hub älter); neue Konten nicht dabei
  let m = mitBankhub(st, h, vorschlag(h, st.konten));
  assert.deepEqual(m.konten.map((k) => [k.nr, k.saldo, k.saldoDatum, k.quelle]), [
    ["…0001", 25600.4, "2026-12-08 05:23:00", "bankhub"], ["…0002", 80100, "2026-12-08 05:23:00", "bankhub"], ["…0003", 6400.5, "2026-12-07 18:00:00", "surface"]]);
  assert.equal(m.konten[0].name, "Verrechnungskonto", "Name vom Surface bleibt (eigene Namen hängen an den Ziffern)");
  assert.equal(JSON.stringify(st), vorher, "der Datenstand selbst bleibt unverändert");
  // Wahl: …0001 und das neue Gemeinschaftskonto; …0002 und …0003 abgewählt
  m = mitBankhub(st, h, [ID.a, ID.d]);
  assert.deepEqual(m.konten.map((k) => [k.nr, k.name, k.bank, k.saldo, k.quelle]), [["…0001", "Verrechnungskonto", "Beispielbank", 25600.4, "bankhub"], ["…0042", "Gemeinschaftskonto", "Sparkasse Muster", 3100, "bankhub"]]);
  // Konten, die der Hub nicht kennt, bleiben (hier: …0003 ohne Gegenstück)
  m = mitBankhub(st, h.filter((k) => k.id !== ID.c), []);
  assert.deepEqual(m.konten.map((k) => k.nr), ["…0003"]);
  // in der Rechnung: Vermögen mit den Kontoständen aus dem Hub; eigene Namen greifen auch bei neuen Konten
  const s = muster(), plan = { ...s.plan, namen: { "konto:…0042": "Haushaltskonto" }, bankhub: { konten: [ID.a, ID.b, ID.c, ID.d], von: null, an: null } };
  const w = wirksam(mitBankhub(s, h, auswahlVon(plan, h, s.konten)), plan);
  assert.equal(w.konten.find((k) => k.nr === "…0042").name, "Haushaltskonto");
  nahe(ergebnis(w).konten, 25600.4 + 80100 + 6400.5 + 3100, "Summe der Konten");
  nahe(ergebnis(w).gesamt - ergebnis(s).gesamt, 600.4 + 100 + 3100, "Unterschied zum Stand vom Surface");
  ohneIban(m, "mitBankhub");
});

test("Weg der Entnahmen: Hauptweg, andere Wege, nicht gezählte Buchungen, Vergleich mit dem Surface", () => {
  const d = hubDaten(), st = stand(), auswahl = [ID.a, ID.b, ID.c];
  let e = entnahmeWege(d, { auswahl, jahr: 2026, heute: HEUTE, tage: st.tage, surfaceNr: ["…0055"] });
  assert.equal(e.monate.length, 12);
  assert.deepEqual(e.zaehlung, { buchungen: 15, umbuchungen: 1, anSurface: 1, wertpapiere: 2, ohneIban: 1, markiert: 0 }, "Orderabrechnung zählt als Wertpapiergeschäft");
  assert.deepEqual(e.summe.abfluss, 48589.9); assert.deepEqual([e.summe.weg, e.summe.andere], [36000, 12589.9]);
  assert.deepEqual([e.hauptweg.vonText, e.hauptweg.anText, e.hauptweg.vorgeschlagen], ["Beispielbank …0001", "Sparkasse Muster …0042", true]);
  assert.deepEqual(e.wege.map((w) => [w.vonText, w.anText, w.summe, w.anzahl]), [
    ["Beispielbank …0001", "Sparkasse Muster …0042", 36000, 12], ["Beispielbank …0002", "fremde Empfänger", 12000, 1],
    ["Beispielbank …0001", "Geschäftsbank …0077", 500, 1], ["Musterbank …0003", "fremde Empfänger", 89.9, 1]]);
  assert.deepEqual(e.andere.map((a) => [a.tag, a.betrag, a.vonText, a.anText]), [
    ["2026-08-20", 12000, "Beispielbank …0002", "Autohaus Muster"], ["2026-06-15", 500, "Beispielbank …0001", "Geschäftsbank …0077"], ["2026-11-02", 89.9, "Musterbank …0003", "Kartenzahlung Muster"]], "größte zuerst");
  // ohne Konten vom Surface zählt die Überweisung an …0055 als anderer Weg
  const ohne = entnahmeWege(d, { auswahl, jahr: 2026, heute: HEUTE });
  assert.deepEqual([ohne.zaehlung.anSurface, ohne.summe.abfluss, ohne.andere[1].anText], [0, 49589.9, "Max Muster"]);
  // gehört …0055 dagegen zu einem Hub-Konto, entscheidet die Auswahl (nicht die Ziffern)
  const mitHub = hubDaten(); mitHub.konten.push({ ...mitHub.konten[3], konto_id: "muster-f.fff", iban: "DE00800000000000000055" });
  assert.equal(entnahmeWege(mitHub, { auswahl, jahr: 2026, heute: HEUTE, surfaceNr: ["…0055"] }).zaehlung.anSurface, 0);
  assert.deepEqual([e.monate[7].abfluss, e.monate[7].weg, e.monate[7].andere, e.monate[11].weg], [15000, 3000, 12000, 3000], "August; Dezember nur bis heute");
  const bisher = st.tage.filter((t) => t.d.startsWith("2026")).reduce((s, t) => s + t.raus, 0);
  nahe(e.summe.bisher, bisher, "bisher gezählt (Surface)"); nahe(e.monate[0].bisher, st.tage.filter((t) => t.d.startsWith("2026-01")).reduce((s, t) => s + t.raus, 0), "Januar");
  // festgelegter Weg
  e = entnahmeWege(d, { auswahl, von: ID.a, an: ID.e, jahr: 2026, heute: HEUTE, surfaceNr: ["…0055"] });
  assert.deepEqual([e.summe.weg, e.summe.andere, e.hauptweg.vorgeschlagen, e.andere.length], [500, 48089.9, false, 14]);
  // ohne das Tagesgeld in der Auswahl: die Umbuchung dorthin verlässt das Vermögen und zählt als anderer Weg
  e = entnahmeWege(d, { auswahl: [ID.a, ID.c], jahr: 2026, heute: HEUTE, surfaceNr: ["…0055"] });
  assert.deepEqual([e.zaehlung.umbuchungen, e.summe.abfluss, e.summe.weg], [0, 36000 + 5000 + 500 + 89.9, 36000]);
  assert.ok(e.andere.some((a) => a.anText === "Beispielbank …0002" && a.betrag === 5000));
  // nichts gewählt, anderes Jahr, März als heute
  assert.equal(entnahmeWege(d, { auswahl: [], jahr: 2026, heute: HEUTE }).zaehlung.buchungen, 0);
  assert.equal(entnahmeWege(d, { auswahl, jahr: 2025, heute: "2025-12-31" }).zaehlung.buchungen, 0);
  e = entnahmeWege(d, { auswahl, jahr: 2026, heute: "2026-03-15" });
  assert.deepEqual([e.monate.length, e.summe.abfluss], [3, 9000]);
  // nur an fremde Empfänger: kein Hauptweg
  e = entnahmeWege(d, { auswahl: [ID.b], jahr: 2026, heute: HEUTE });
  assert.deepEqual([e.hauptweg, e.summe.abfluss, e.summe.andere], [null, 12000, 12000]);
  ohneIban(entnahmeWege(d, { auswahl, jahr: 2026, heute: HEUTE, tage: st.tage }), "entnahmeWege");
  // als „keine Entnahme“ markiert: zählt nicht, steht getrennt; Kennungen stehen an den Einzelbuchungen
  const auto = d.umsaetze.find((u) => u.verwendungszweck === "Rechnung 4711").id, haus = d.umsaetze.find((u) => u.buchungstag === "2026-03-03").id;
  e = entnahmeWege(d, { auswahl, jahr: 2026, heute: HEUTE, surfaceNr: ["…0055"], ausgenommen: [auto, haus, "gibt-es-nicht"] });
  assert.deepEqual([e.zaehlung.markiert, e.summe.markiert, e.summe.abfluss, e.summe.weg, e.summe.andere], [2, 15000, 48589.9 - 15000, 33000, 589.9]);
  assert.deepEqual(e.markiert.map((m) => [m.id, m.betrag, m.anText]), [[auto, 12000, "Autohaus Muster"], [haus, 3000, "Sparkasse Muster …0042"]]);
  assert.ok(e.andere.every((a) => a.id && a.id !== auto), "Einzelbuchungen tragen ihre Kennung");
  assert.deepEqual([e.monate[2].weg, e.monate[7].andere], [0, 0], "März und August ohne die markierten Buchungen");
});

test("Entnahmen aus dem Hub als Tagessummen: dieselbe Zählung wie die Prüfung", () => {
  const d = hubDaten(), auswahl = [ID.a, ID.b, ID.c], opt = { auswahl, heute: HEUTE, surfaceNr: ["…0055"] };
  let h = hubTage(d, opt);
  const e = entnahmeWege(d, { ...opt, jahr: 2026 });
  assert.deepEqual(h.zaehlung, { quelle: "bankhub", buchungen: 15, umbuchungen: 1, anSurface: 1, wertpapiere: 2, ertraege: 1, markiert: 0, dubletten: 0 }, "15 Abflüsse wie in der Prüfung; die Dividende ist Ertrag, kein Zufluss");
  nahe(h.tage.reduce((s, t) => s + t.raus, 0), e.summe.abfluss, "Abfluss wie in der Prüfung");
  nahe(h.tage.reduce((s, t) => s + t.rein, 0), 0, "die Dividende zählt nicht als Zufluss von außen");
  // ein Zufluss von außen ohne Ertrags-Stichwort zählt als „rein“; ein Verkauf mit Stückzinsen bleibt ein Wertpapiergeschäft
  const mitZufluss = hubDaten(); const vorlage = mitZufluss.umsaetze.find((u) => u.verwendungszweck === "Dividende");
  mitZufluss.umsaetze.push({ ...vorlage, id: "muster-geschenk", verwendungszweck: "Geschenk", betrag: "750.00" }, { ...vorlage, id: "muster-verkauf", gegenpartei: { name: "Muster Bank AG", iban: null }, verwendungszweck: "Wertpapierverkauf inkl. Stückzinsen", betrag: "9000.00" });
  h = hubTage(mitZufluss, opt);
  nahe(h.tage.reduce((s, t) => s + t.rein, 0), 750, "Geschenk zählt als Zufluss"); assert.deepEqual([h.zaehlung.ertraege, h.zaehlung.wertpapiere], [1, 3]);
  h = hubTage(d, opt);
  assert.equal(h.tage[0].d, "2026-01-03", "ab der ersten Buchung der gewählten Konten"); assert.ok(h.tage.every((t, i) => i === 0 || t.d > h.tage[i - 1].d), "je Tag eine Zeile, sortiert");
  assert.ok(h.tage.every((t) => t.d <= HEUTE), "nichts nach heute"); ohneIban(h, "hubTage");
  for (const t of h.tage) assert.deepEqual(Object.keys(t), ["d", "raus", "rein"], "nur Tag und Summen, keine Einzelbuchungen");
  // markierte Buchungen zählen nicht
  const auto = d.umsaetze.find((u) => u.verwendungszweck === "Rechnung 4711").id;
  h = hubTage(d, { ...opt, ausgenommen: [auto] });
  assert.equal(h.zaehlung.markiert, 1); nahe(h.tage.reduce((s, t) => s + t.raus, 0), e.summe.abfluss - 12000, "ohne die markierte Buchung");
  // erste Buchung ohne Abfluss (nur Wertpapier): der Tag steht mit 0 darin
  h = hubTage(d, { auswahl: [ID.a], heute: "2026-01-02" });
  assert.deepEqual(h.tage, []);
  const nurWp = hubDaten(); nurWp.umsaetze = nurWp.umsaetze.filter((u) => u.buchungstag >= "2026-05-12");
  h = hubTage(nurWp, { auswahl: [ID.a], heute: HEUTE });
  assert.deepEqual(h.tage[0], { d: "2026-05-12", raus: 0, rein: 0 }, "Wertpapierkauf zählt nicht, beginnt aber die Zählung");
  assert.deepEqual(hubTage(d, { auswahl: [], heute: HEUTE }).tage, [], "nichts gewählt");
  // Buchungen reichen ins Vorjahr: gezählt ab 1. Januar, das Vorjahr zählt nicht
  const mitVorjahr = hubDaten(); mitVorjahr.umsaetze.unshift({ ...mitVorjahr.umsaetze[0], id: "muster-vorjahr", buchungstag: "2025-12-15", valuta: "2025-12-15" });
  h = hubTage(mitVorjahr, opt);
  assert.deepEqual(h.tage[0], { d: "2026-01-01", raus: 0, rein: 0 }); nahe(h.tage.reduce((s, t) => s + t.raus, 0), e.summe.abfluss, "Vorjahr nicht gezählt");
  assert.equal(h.zaehlung.buchungen, 15);
  // in der Rechnung: Entnommen im Jahr = Abfluss der Prüfung (brutto)
  const st = { ...stand(), tage: hubTage(d, opt).tage };
  nahe(entnahmenJahr(st).ist, e.summe.abfluss, "Jahreskarte = Prüfung");
});

test("Plan: Wahl der Hub-Konten und Weg der Entnahmen hin und zurück", async () => {
  const plan = muster().plan, hin = (p, aendere = (f) => f) => planAusForm(aendere(formAusPlan(p)), HEUTE, p);
  // ohne eigene Wahl: nichts im Plan, auch wenn das Formular die Vorbelegung zeigt
  let r = hin(plan, (f) => ({ ...f, bankhub: { eigen: "", konten: { [ID.a]: "ja", [ID.d]: "nein" }, von: "", an: "" } }));
  assert.deepEqual(r.fehler, []); assert.equal("bankhub" in r.plan, false); assert.ok(gleich(r.plan, plan));
  // eigene Wahl: sortierte Liste der gewählten Konten; Weg festgelegt
  r = hin(plan, (f) => ({ ...f, bankhub: { eigen: "ja", konten: { [ID.d]: "ja", [ID.a]: "ja", [ID.b]: "nein" }, von: ID.a, an: ID.d } }));
  assert.deepEqual(r.plan.bankhub, { konten: [ID.a, ID.d].sort(), von: ID.a, an: ID.d }); assert.ok(!gleich(r.plan, plan));
  const zurueck = hin(r.plan);
  assert.deepEqual(zurueck.plan.bankhub, r.plan.bankhub); assert.ok(gleich(zurueck.plan, r.plan), "Formular hin und zurück ändert nichts");
  // alles abgewählt bleibt eine Wahl (leere Liste)
  r = hin(plan, (f) => ({ ...f, bankhub: { eigen: "ja", konten: { [ID.a]: "nein" }, von: "", an: "" } }));
  assert.deepEqual(r.plan.bankhub, { konten: [], von: null, an: null });
  // Buchungen, die keine Entnahme sind: sortiert gespeichert, „nein“ fällt weg, allein reicht für den Eintrag
  r = hin(plan, (f) => ({ ...f, bankhub: { eigen: "", konten: {}, von: "", an: "", aus: { "u-2": "ja", "u-1": "ja", "u-3": "nein" } } }));
  assert.deepEqual(r.plan.bankhub, { konten: null, von: null, an: null, aus: ["u-1", "u-2"] });
  assert.deepEqual(formAusPlan(r.plan).bankhub.aus, { "u-1": "ja", "u-2": "ja" }); assert.ok(gleich(hin(r.plan).plan, r.plan));
  // ohne geladenen Hub stehen nur die gespeicherten Kennungen im Formular: bleiben erhalten
  const mitWahl = { ...plan, bankhub: { konten: [ID.c], von: null, an: null } };
  assert.deepEqual(formAusPlan(mitWahl).bankhub, { eigen: "ja", konten: { [ID.c]: "ja" }, von: "", an: "", aus: {} });
  assert.deepEqual(hin(mitWahl, (f) => ({ ...f, bankhub: undefined })).plan.bankhub, { konten: [ID.c], von: null, an: null });
  // Ersatzmodul für den Testserver liefert dieselben Daten, Umsätze ab seit
  const d = await bankhubLaden({ token: "t", aes: {}, seit: "2026-12-01" });
  assert.deepEqual([d.konten.length, d.umsaetze.map((u) => u.buchungstag)], [5, ["2026-12-03", "2026-12-20"]]);
  // Stichwörter für Wertpapiergeschäfte wie im Programm auf dem Surface, auch im Namen der Gegenseite
  for (const t of ["Wertpapierkauf", "WP-Abrechnung 123", "ORDERABRECHNUNG", "Depotübertrag", "Effektenkauf"]) assert.ok(WERTPAPIER.test(t), t);
  for (const t of ["Haushalt", "Miete", "Überweisung"]) assert.ok(!WERTPAPIER.test(t), t);
});
