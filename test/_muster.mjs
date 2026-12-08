// Erfundener Musterfall für die Tests: zwei Immobilien mit Mieten und Krediten, eine Police, die einen Kredit tilgt,
// ein weiterer Wert. Alle Namen und Beträge sind ausgedacht.
import { readFileSync } from "node:fs";
const basis = JSON.parse(readFileSync(new URL("./fixtures/stand-basis.json", import.meta.url), "utf8"));
export const AKTIEN = "Aktien & Aktienfonds", ANLEIHEN = "Anleihen", IMMO = "Immobilien", KONTEN = "Konten (Liquidität)";
export function musterPlan(aenderung = {}) {
  return { v: 2, ordnung: 3, beginn: "2026-12", personen: [{ name: "Max", geburt: "1969-03" }, { name: "Erika", geburt: "1972-09" }], ende: "2066-12", reihenfolge: "konten_zuerst",
    renditeAllgemein: 5, renditen: { aktien: 7, anleihen: 4, geldmarkt: 2.5, gold: 4, immobilien: 2.5, sonstiges: 0, konten: 0 }, schwankungen: {}, inflation: 2.5, ueberbrueckung: 5, steuer: 0, lueckenOk: false,
    phasen: [{ ab: null, betrag: 4200 }, { ab: "2038-04", betrag: 3600 }],
    einnahmen: [{ name: "Miete Haus", ab: null, bis: null, betrag: 1250, steigerung: null, objekt: "w1", person: null }, { name: "Miete Wohnung", ab: null, bis: null, betrag: 780, steigerung: null, objekt: "w2", person: null },
      { name: "Rente Max", ab: "2038-04", bis: null, betrag: 1900, steigerung: 1, objekt: null, person: 0, art: "rente" }, { name: "Rente Erika", ab: "2040-10", bis: null, betrag: 1175, steigerung: 1, objekt: null, person: 1, art: "rente" }],
    ausgaben: [{ name: "Krankenversicherung", betrag: 640, bis: null, objekt: null, art: "versicherung" }], ausgabenImBedarf: false,
    einmal: [{ name: "Dach", am: "2029-05", betrag: -26000 }, { name: "Erbe", am: "2034-03", betrag: 40000, ziele: [{ klasse: AKTIEN, anteil: 100 }] }],
    schulden: [{ id: "k1", name: "Darlehen Haus", heute: 140000, stand: "2026-12", ende: "2032-03", restAmEnde: 96000, rate: 910, objekt: "w1", anschluss: { zins: 4.2, tilgung: 2 } },
      { id: "k2", name: "Darlehen Wohnung", heute: 64000, stand: "2026-12", ende: "2037-06", restAmEnde: 64000, rate: 150, objekt: "w2" }],
    werte: [{ id: "w1", art: "immobilie", name: "Haus Musterweg", klasse: IMMO, wert: 520000, stand: "2026-12", verkauf: "2052-06", kosten: 8, liquide: false, ziele: [{ klasse: AKTIEN, anteil: 50 }] },
      { id: "w2", art: "immobilie", name: "Wohnung Beispielstraße", klasse: IMMO, wert: 310000, stand: "2026-12", verkauf: null, kosten: 8, liquide: false },
      { id: "w3", art: "auszahlung", name: "Police Muster", klasse: "Sonstiges", wert: 41000, stand: "2026-12", verkauf: "2038-09", kosten: 0, liquide: false, auszahlung: 66000, tilgt: "k2", zwischen: { zins: 4.5, tilgung: 0 } },
      { id: "w4", art: "wert", name: "Oldtimer", klasse: "Sonstiges", wert: 28000, stand: "2026-12", verkauf: null, kosten: 5, liquide: false }],
    istRechnung: "brutto", korrektur: null, klassen: {}, namen: {}, staende: [], ...aenderung };
}
/** Datenstand mit dem Musterplan (Bankdaten vom 07.12.2026). */
export const muster = (aenderung = {}) => ({ ...basis, plan: musterPlan(aenderung) });
/** Plan der App bis Fassung 0.8 (Alter statt Monat und Jahr), wie er im Fach „plan“ lag. */
export const planV08 = () => ({ geburtsjahr: 1969, bisAlter: 95, reihenfolge: "konten_zuerst", renditeAllgemein: 5, renditen: { aktien: 7, immobilien: 2.5, konten: 0 }, schwankungen: { aktien: 18 }, inflation: 2,
  phasen: [{ ab: 50, betrag: 5000 }, { ab: 67, betrag: 4000 }], einnahmen: [{ name: "Miete", ab: 50, bis: null, betrag: 1250, steigerung: null }, { name: "Rente", ab: 67, bis: null, betrag: 1900, steigerung: 1 }, { name: "Lohn", ab: 50, bis: 60, betrag: 2000, steigerung: 0 }],
  ausgaben: [{ name: "Versicherung", betrag: 300, bis: 70 }], ausgabenImBedarf: true,
  einmal: [{ name: "Dach", alter: 60, betrag: -26000 }, { name: "Erbe", alter: 63, betrag: 40000, ziele: [{ klasse: AKTIEN, anteil: 60 }] }, { name: "Schon vorbei", alter: 54, betrag: 5000 }],
  schulden: [{ name: "Darlehen A", heute: 140000, ende: "2032-03", restAmEnde: 96000, rate: 910, anschluss: { zins: 4.2, tilgung: 2, abloesung: "2040-01", abloesungAus: AKTIEN } }, { name: "Darlehen B", heute: 64000, ende: "2035-6", restAmEnde: 64000, rate: 150, tilgungAus: AKTIEN }],
  werte: [{ name: "Haus", klasse: IMMO, wert: 520000, verkaufAlter: 81, kosten: 8, ziele: [{ klasse: AKTIEN, anteil: 50 }] }, { name: "Police", klasse: "Sonstiges", wert: 41000, verkaufAlter: 65, kosten: 0 }, { name: "Festgeld", klasse: "Geldmarkt & Tagesgeld", wert: 21000, verkaufAlter: null, kosten: 0 }],
  istRechnung: "netto", korrektur: { ab: "2026-01-01", bis: "2026-06-30", betrag: 11500 }, klassen: { XX0000000003: ANLEIHEN }, namen: { "depot:…0004": "Hauptdepot" } });
