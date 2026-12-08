// Lücken schließen: die vier Wege und die Vorschläge.
import { test } from "node:test";
import assert from "node:assert/strict";
import { wegeFuerLuecke, kandidaten, vorschlaege, vorschlaegeSchrittweise, probe } from "../public/lib/optimierung.js";
import { rechne, monatNr } from "../public/lib/rechnung.js";
import { verlaeufe } from "../public/lib/zufall.js";
import { muster } from "./_muster.mjs";

const mit = (st, plan) => rechne({ ...st, plan });

test("Ohne Lücke gibt es nichts zu schließen", () => {
  const st = muster({ phasen: [{ ab: null, betrag: 2000 }] });
  assert.equal(rechne(st).luecken.length, 0); assert.equal(wegeFuerLuecke(st), null); assert.deepEqual(kandidaten(st), []); assert.deepEqual(vorschlaege(st, { laeufe: 20 }), { ohneLuecke: true, liste: [] });
});

test("Die vier Wege: jeder nennt den geänderten Plan und was er bewirkt", () => {
  const st = muster(), r = rechne(st), w = wegeFuerLuecke(st);
  assert.equal(wegeFuerLuecke(st), w, "gemerkt je Datenstand"); assert.deepEqual(w.luecke, r.luecken[0]);
  const von = w.luecke.von, h = monatNr("2026-12");
  assert.deepEqual(w.wege.map((x) => [x.art, x.name ?? null]), [["vorziehen", "Haus Musterweg"], ["verkaufen", "Wohnung Beispielstraße"], ["verkaufen", "Oldtimer"], ["ueberbruecken", null], ["senken", null]], "die Police lässt sich nicht vorziehen");
  for (const x of w.wege) {
    const n = mit(st, x.plan);
    assert.equal(x.lueckeAb === null ? null : h + x.lueckeAb, n.lueckeAb === null ? null : monatNr(n.lueckeAb), `${x.art}: Beginn der nächsten Lücke`);
    assert.equal(x.aufgebrauchtAb === null, n.aufgebrauchtAb === null);
    const z = n.jahre[n.jahre.length - 1]; assert.ok(Math.abs(x.ende - (z[1] - z[7])) < 1e-6, `${x.art}: Vermögen am Ende`);
  }
  const [haus, wohnung, oldtimer, bruecke, senken] = w.wege;
  assert.equal(haus.plan.werte.find((x) => x.id === "w1").verkauf, von); assert.equal(haus.lueckeAb, null); assert.match(haus.titel, /^Verkauf Haus Musterweg auf \d\d\/20\d\d vorziehen \(geplant 06\/2052\)$/);
  assert.equal(wohnung.plan.werte.find((x) => x.id === "w2").verkauf, von); assert.equal(wohnung.lueckeAb, null);
  assert.ok(oldtimer.lueckeAb > monatNr(von) - h, "der Oldtimer schiebt die Lücke nur hinaus");
  assert.equal(bruecke.plan.lueckenOk, true); assert.deepEqual({ ...bruecke.plan, lueckenOk: false }, r.plan); assert.equal(bruecke.lueckeAb, monatNr(von) - h);
  // Bedarf senken: der höchste Betrag in Zehnerschritten, mit dem keine Lücke bleibt
  assert.equal(senken.monat, von); assert.equal(senken.betrag % 10, 0); assert.ok(senken.betrag < senken.bisher); assert.equal(senken.lueckeAb, null);
  assert.deepEqual(senken.plan.phasen.slice(-1), [{ ab: von, betrag: senken.betrag }]);
  const etwasMehr = JSON.parse(JSON.stringify(senken.plan)); etwasMehr.phasen[etwasMehr.phasen.length - 1].betrag += 10;
  assert.ok(probe(st, etwasMehr).lueckeAb !== null, "zehn Euro mehr, und die Lücke ist wieder da");
  assert.equal(r.plan.werte.find((x) => x.id === "w1").verkauf, "2052-06", "der Plan selbst bleibt unverändert");
});

test("Bedarf senken vor einer späteren Stufe: spätere Zeilen werden höchstens so hoch", () => {
  const st = muster({ phasen: [{ ab: null, betrag: 5200 }, { ab: "2038-04", betrag: 3600 }], werte: muster().plan.werte.filter((w) => w.id !== "w4") });
  const w = wegeFuerLuecke(st), senken = w.wege.find((x) => x.art === "senken");
  assert.ok(w.luecke.von < "2038-04", `Lücke beginnt vor der zweiten Stufe: ${w.luecke.von}`);
  assert.deepEqual(senken.plan.phasen.map((p) => p.ab), [null, w.luecke.von, "2038-04"]); assert.ok(senken.plan.phasen[2].betrag <= senken.betrag); assert.equal(senken.bisher, 5200);
});

test("Vorschläge: Pläne ohne Lücke, geordnet nach der Erfolgsquote", async () => {
  const st = muster(), k = kandidaten(st);
  assert.equal(k[0].art, "bruecke"); assert.equal(k[0].lueckenlos, false); assert.ok(k.length >= 3);
  for (const x of k.slice(1)) {
    assert.equal(x.art, "verkauf", "der Bedarf bleibt, solange ein Verkauf die Lücke schließt"); const n = mit(st, x.plan);
    assert.equal(n.luecken.length, 0, x.schritte.join(" + ")); assert.equal(n.aufgebrauchtAb, null); assert.deepEqual(n.plan.phasen, st.plan.phasen);
    const z = n.jahre[n.jahre.length - 1]; assert.ok(Math.abs(x.ende - (z[1] - z[7]) / z[8]) < 1e-6, "Vermögen am Ende in heutiger Kaufkraft");
  }
  assert.equal(new Set(k.map((x) => JSON.stringify(x.plan.werte.map((w) => w.verkauf)))).size, k.length, "keine Variante doppelt");
  const v = vorschlaege(st, { laeufe: 150 });
  assert.equal(v.ohneLuecke, false); assert.ok(v.liste.length >= 2 && v.liste.length <= 3);
  for (let i = 1; i < v.liste.length; i++) assert.ok(v.liste[i - 1].quote >= v.liste[i].quote, "höchste Erfolgsquote zuerst");
  const b = v.liste.find((x) => x.art === "bruecke"), e = verlaeufe(st, { anzahl: 150, mitBahn: false });
  if (b) assert.deepEqual([b.quote, b.ohneLuecke], [e.quote, e.ohneLuecke], "Überbrücken ist der Plan selbst");
  const gemeldet = []; await vorschlaegeSchrittweise(st, (art, daten) => gemeldet.push([art, daten]), () => true, () => Promise.resolve(), { laeufe: 150 });
  assert.deepEqual(gemeldet, [["vorschlaege", v]]);
  const still = []; await vorschlaegeSchrittweise(st, (art) => still.push(art), () => false, () => Promise.resolve(), { laeufe: 20 }); assert.deepEqual(still, []);
});

test("Vorschläge, wenn der Bedarf nicht zu halten ist: verkaufen, was geht, und den Bedarf senken", () => {
  const st = muster({ phasen: [{ ab: null, betrag: 6500 }] }), r = rechne(st);
  assert.ok(r.aufgebrauchtAb);
  const k = kandidaten(st);
  assert.ok(k.length >= 1); assert.ok(k.every((x) => x.art === "bedarf"), "kein Überbrücken, wenn das Vermögen damit aufgebraucht wäre");
  for (const x of k) { const n = mit(st, x.plan); assert.equal(n.luecken.length, 0); assert.equal(n.aufgebrauchtAb, null); assert.ok(x.bedarf < 6500 && x.bedarf > 0); assert.match(x.schritte[x.schritte.length - 1], /^Bedarf ab /); }
  for (let i = 1; i < k.length; i++) assert.ok(k[i - 1].bedarf >= k[i].bedarf, "der höchste Bedarf zuerst");
  const v = vorschlaege(st, { laeufe: 60 }); assert.deepEqual(v.liste.map((x) => x.bedarf), k.slice(0, 3).map((x) => x.bedarf));
});
