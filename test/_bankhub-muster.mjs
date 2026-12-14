// Erfundene Daten in der Form von bankhubLaden (Bank-Hub, Schnittstelle bankhub-anbindung/1). Keine echten Konten:
// Die IBANs sind Muster (DE00…), die letzten vier Ziffern passen zu den Musterkonten in test/fixtures/stand-basis.json.
// Dient in Node als Testdaten und im lokalen Testserver als Ersatz für das Modul des Bank-Hubs (DEV_BANKHUB).
const konto = (id, bank, iban, produkt, kontoart, betrag, abgerufen) => ({
  konto_id: id, iban, name: null, produkt, waehrung: "EUR", art: "CACC", bank, kontoart,
  freigabe: { bank, kontoart, status: "AUTHORIZED", gueltig_bis: "2027-06-07T00:00:00Z", letzter_abruf: abgerufen, letzter_fehler: null },
  saldo: betrag === null ? null : { betrag: String(betrag), waehrung: "EUR", art: "CLBD", stichtag: null, abgerufen_am: abgerufen, roh: [] },
});
export const IBAN = { a: "DE00100000000000000001", b: "DE00100000000000000002", c: "DE00200000000000000003", d: "DE00300000000000000042", e: "DE00400000000000000077" };
export const ID = { a: "muster-a.aaa", b: "muster-b.bbb", c: "muster-c.ccc", d: "muster-d.ddd", e: "muster-e.eee" };
let nr = 0;
const umsatz = (konto, tag, betrag, gegen, zweck = "", buchungsart = null) => ({
  id: `muster-${++nr}`, konto_id: ID[konto], iban: IBAN[konto], buchungstag: tag, valuta: tag, betrag: (betrag < 0 ? "-" : "") + Math.abs(betrag).toFixed(2),
  waehrung: "EUR", richtung: betrag < 0 ? "ausgang" : "eingang", gegenpartei: gegen, verwendungszweck: zweck, buchungsart,
  eigenes_gegenkonto: !!(gegen?.iban && Object.values(IBAN).includes(gegen.iban)), roh: {},
});
const haushalt = { name: "Max und Erika Muster", iban: IBAN.d };
export function hubDaten() {
  nr = 0;
  const konten = [
    konto(ID.a, "Beispielbank", IBAN.a, "Verrechnungskonto", "privat", 25600.4, "2026-12-08T04:23:00Z"), // neuer als der Stand vom Surface
    konto(ID.b, "Beispielbank", IBAN.b, "Tagesgeld", "privat", 80100, "2026-12-08T04:23:00Z"),
    konto(ID.c, "Musterbank", IBAN.c, "Girokonto", "privat", 6000, "2026-12-07T10:00:00Z"),              // älter als der Stand vom Surface
    konto(ID.d, "Sparkasse Muster", IBAN.d, "Gemeinschaftskonto", "privat", 3100, "2026-12-08T04:23:00Z"),
    konto(ID.e, "Geschäftsbank", IBAN.e, "Geschäftskonto", "geschäftlich", 9000, "2026-12-08T04:23:00Z"),
  ];
  const umsaetze = [];
  for (let m = 1; m <= 12; m++) umsaetze.push(umsatz("a", `2026-${String(m).padStart(2, "0")}-03`, -3000, haushalt, "Haushalt"));
  umsaetze.push(
    umsatz("a", "2026-04-10", -5000, { name: "Max Muster", iban: IBAN.b }, "Umbuchung Tagesgeld"),
    umsatz("a", "2026-05-12", -10000, { name: null, iban: null }, "Wertpapierkauf Muster ETF"),
    umsatz("b", "2026-08-20", -12000, { name: "Autohaus Muster", iban: "DE00500000000000000099" }, "Rechnung 4711"),
    umsatz("c", "2026-11-02", -89.9, { name: "Kartenzahlung Muster", iban: null }, "Karte"),
    umsatz("a", "2026-06-15", -500, { name: "Muster GbR", iban: IBAN.e }, "Einlage"),
    umsatz("d", "2026-03-01", -1500, { name: "Möbelhaus Muster", iban: "DE00600000000000000088" }, "Sofa"),
    umsatz("a", "2026-07-01", 200, { name: "Muster AG", iban: "DE00700000000000000066" }, "Dividende"),
    umsatz("a", "2026-12-20", -3000, haushalt, "Haushalt"), // nach heute (Muster: 7. Dezember)
    umsatz("a", "2026-09-15", -20000, { name: "Muster Bank AG", iban: null }, "Orderabrechnung Kauf Muster ETF"), // Wertpapier, anderes Stichwort
    umsatz("a", "2026-10-01", -1000, { name: "Max Muster", iban: "DE00800000000000000055" }, "Übertrag"), // an ein Konto, das nur vom Surface kommt
  );
  umsaetze.sort((x, y) => x.buchungstag.localeCompare(y.buchungstag));
  return { schnittstelle: "bankhub-anbindung/1", stand: "2026-12-08T04:30:00.000Z", eingerichtet: true,
    freigaben: [{ bank: "Beispielbank", kontoart: "privat", status: "AUTHORIZED", gueltig_bis: "2027-06-07T00:00:00Z", letzter_abruf: "2026-12-08T04:23:00Z", letzter_fehler: null, konten: 2 }],
    konten, umsaetze, uebersprungen: 0 };
}
/** Ersatz für bankhubLaden im Testserver: gleiche Antwort, Umsätze ab seit. */
export async function bankhubLaden({ token, aes, seit = null, fortschritt = null } = {}) {
  if (!token || !aes) throw new Error("Bank-Hub: token und aes aus dem App-Kennwort fehlen");
  const d = hubDaten();
  d.umsaetze = d.umsaetze.filter((u) => !seit || u.buchungstag >= seit);
  if (fortschritt) fortschritt(d.umsaetze.length, d.umsaetze.length);
  return d;
}
