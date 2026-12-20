// Zustand je Thema der Einstellungen für die Punkte auf den Kacheln: "ok" (grün), "pruefen" (orange) oder null (kein
// Punkt). Rechnet nur, ohne Oberfläche (getestet in test/zustand.test.mjs). Regeln, abgestimmt im Dezember 2026:
//   - Orange, wenn ein Fehler, der das Speichern verhindert, zu diesem Thema gehört.
//   - Grün, wenn es weder Fehler noch Hinweis gibt und mindestens ein Eintrag da ist.
//   - Leer: kein Punkt; Haushalt, Annahmen und Ziele sind Pflicht und werden leer orange.
//   - Hinweise je Thema: Einkünfte und Ausgaben mit vergangenem „bis“ oder einmalige Zahlungen in der Vergangenheit;
//     Versicherungen mit vergangener Auszahlung oder einem Rückkaufswert, dessen Stand älter als 12 Monate ist;
//     Immobilien und Sonstige Werte mit vergangenem Verkauf, vergangenem Kreditende oder einem Wert bzw. einer Restschuld
//     mit Stand älter als 12 Monate; Banken mit altem Depotbestand vom Surface (ohne aktuelle eigene Kurse), einem Fehler des Bank-Hubs oder einer
//     Freigabe, die in weniger als 14 Tagen endet. Renten und Annahmen: nur Fehler. Ziele: mindestens eine Stufe.
import { monatNr } from "./rechnung.js";
import { tageZwischen } from "./stand.js";

export const STAND_ALT_MONATE = 12;
export const FREIGABE_WARNEN_TAGE = 14;

/**
 * @param {object} o
 * @param {object|null} o.plan        Plan aus dem Formular (planAusForm), auch wenn er Fehler hat
 * @param {string[]} o.fehlerThemen   Thema je Fehler (planAusForm: themen)
 * @param {string} o.jetzt            Monat der Bankdaten "JJJJ-MM" (wie die Einstellungen „vorbei“ rechnen)
 * @param {string} o.heute            heutiger Tag "JJJJ-MM-TT" (für die Freigaben des Bank-Hubs)
 * @param {boolean} [o.standDa]       gibt es einen Datenstand vom Surface?
 * @param {number} [o.tageAlt]        Alter des Depotbestands vom Surface in Tagen (0, solange eigene Kurse aktuell sind)
 * @param {number} [o.veraltetAb]     ab so vielen Tagen gelten sie als alt (wie der Hinweis im Überblick)
 * @param {object|null} [o.hub]       Bank-Hub: { fehler, konten: [{ gueltigBis }] }
 * @returns {Record<string, "ok"|"pruefen"|null>}
 */
export function themenZustand({ plan, fehlerThemen = [], jetzt, heute, standDa = true, tageAlt = 0, veraltetAb = 3, hub = null }) {
  const p = plan ?? {}, fehlerIn = new Set(fehlerThemen);
  const vorbei = (m) => typeof m === "string" && m !== "" && m < jetzt;
  const alt = (stand) => typeof stand === "string" && /^\d{4}-\d{2}/.test(stand) && monatNr(jetzt) - monatNr(stand) > STAND_ALT_MONATE;
  const zustand = (thema, eintraege, hinweis, pflicht = false) =>
    (fehlerIn.has(thema) || hinweis || (pflicht && !eintraege) ? "pruefen" : eintraege ? "ok" : null);

  const einnahmen = p.einnahmen ?? [], ausgaben = p.ausgaben ?? [], werte = p.werte ?? [], schulden = p.schulden ?? [], einmal = p.einmal ?? [];
  const einkuenfte = einnahmen.filter((e) => e.art !== "rente" && !e.objekt), zufluesse = einmal.filter((e) => !(e.betrag < 0));
  const feste = ausgaben.filter((a) => a.art !== "versicherung"), abfluesse = einmal.filter((e) => e.betrag < 0);
  const beitraege = ausgaben.filter((a) => a.art === "versicherung"), auszahlungen = werte.filter((w) => w.art === "auszahlung");
  const vertragsRenten = einnahmen.filter((e) => e.art === "rente" && e.vertrag?.id), renten = einnahmen.filter((e) => e.art === "rente" && !e.vertrag?.id);
  const immos = werte.filter((w) => w.art === "immobilie"), immoIds = new Set(immos.map((w) => w.id));
  const sonstige = werte.filter((w) => (w.art ?? "wert") === "wert"), freieKredite = schulden.filter((k) => !immoIds.has(k.objekt));
  const kreditHinweis = (k) => vorbei(k.ende) || alt(k.stand);
  const freigabeBald = (hub?.konten ?? []).some((k) => k.gueltigBis && tageZwischen(heute, k.gueltigBis) < FREIGABE_WARNEN_TAGE);

  return {
    haushalt: zustand("haushalt", (p.personen ?? []).some((x) => x.geburt), false, true),
    einkuenfte: zustand("einkuenfte", einkuenfte.length + zufluesse.length > 0, einkuenfte.some((e) => vorbei(e.bis)) || zufluesse.some((e) => vorbei(e.am))),
    ausgaben: zustand("ausgaben", feste.length + abfluesse.length > 0, feste.some((a) => vorbei(a.bis)) || abfluesse.some((e) => vorbei(e.am))),
    versicherungen: zustand("versicherungen", beitraege.length + auszahlungen.length + vertragsRenten.length > 0,
      auszahlungen.some((w) => vorbei(w.verkauf) || alt(w.vertrag?.stand)) || vertragsRenten.some((e) => alt(e.vertrag?.stand))),
    immobilien: zustand("immobilien", immos.length > 0,
      immos.some((w) => vorbei(w.verkauf) || alt(w.stand)) || schulden.filter((k) => immoIds.has(k.objekt)).some(kreditHinweis)),
    renten: zustand("renten", renten.length > 0, false),
    konten: standDa ? zustand("konten", true, Boolean(hub?.fehler) || freigabeBald || tageAlt >= veraltetAb) : null,
    werte: zustand("werte", sonstige.length + freieKredite.length > 0, sonstige.some((w) => vorbei(w.verkauf) || alt(w.stand)) || freieKredite.some(kreditHinweis)),
    annahmen: zustand("annahmen", true, false),
    ziele: zustand("ziele", (p.phasen ?? []).length > 0, false, true),
  };
}
