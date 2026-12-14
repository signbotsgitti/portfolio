// Portfolio – Einstellungen: Formular als HTML und Auslesen der Felder. Prüfen und Umrechnen: lib/plan.js.
// Aufbau des Bildschirms: oben der Bereich mit den Feldern des gewählten Themas (die Seite rollt), unten fest die zehn
// Themen als Kacheln und darunter, als Anker der Seite, Verwerfen und Speichern.
// Raster: Alles sitzt auf vier gleich breiten Spalten. Ein Feld nimmt eine, zwei, drei oder vier davon (b1 bis b4), so
// passen die Breiten von Zeile zu Zeile zusammen. Die Beschriftung steht in einer eigenen Zeile über dem Feld, Hinweise
// in einer eigenen Zeile darunter. Monat und Jahr sind zwei Auswahlfelder (die Monatsauswahl der Browser hält sich auf
// dem iPhone nicht an das Raster). Jede Karte beginnt mit einer Kopfzeile: links, was sie ist, rechts das Entfernen.
// Die Felder bleiben beim Tippen unangetastet; gelesen wird immer das ganze Formular (leseForm).
import { KLASSEN, ZIEL_KLASSEN, quellKlassen, anschlussVon, folgeRest, monatNr } from "./lib/rechnung.js";
import { RENDITE_FELDER, EMPFEHLUNG, MAX_ZIELE, schluesselDepot, schluesselKonto, zeigeProzent, leseZahl, leseMonat, zeigeMonat, alterIn } from "./lib/plan.js";
import { eur, zahl, monat as monatKurz, datum as tagText, zeitpunkt } from "./lib/stand.js";
import { vertragsRenditen } from "./lib/vertrag.js";
import { SCHWANKUNG } from "./lib/zufall.js";
import { esc, icon, KURZ } from "./ansichten.js";

const T = "|"; // Trenner im Feldpfad (Schlüssel dürfen Punkte und Doppelpunkte enthalten)
const liste = (x) => Object.values(x ?? {});
const leer = (v) => v === null || v === undefined || String(v).trim() === "";
const MONATE = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
let jahrHeute = new Date().getFullYear(); // Jahr der Bankdaten; setzt htmlEinstellungen
let tagHeute = new Date().toISOString().slice(0, 10); // Tag der Bankdaten; setzt htmlEinstellungen
let offenPfad = null; // Karte, deren Detaileingabe offen ist (Pfad wie "einnahmen|0"); setzt htmlEinstellungen
/** Kennzeichen einer Karte in einem Thema mit Übersicht: sichtbar ist nur die geöffnete. */
const kk = (pfad) => ` data-karte="${esc(pfad)}"${offenPfad === pfad ? "" : " hidden"}`;

// ---------------------------------------------------------------- Bausteine
// Namen beginnen mit Großbuchstaben (Tastatur „Satzanfang groß“), Zahlen bekommen die Zifferntastatur mit Komma
const eingabe = (pfad, wert, { mode = "text", ph = "", name = "", gross = mode === "text" } = {}) =>
  `<input class="eingabe ein" type="text" inputmode="${mode}" data-f="${esc(pfad)}" value="${esc(wert ?? "")}" placeholder="${esc(ph)}" aria-label="${esc(name)}" autocomplete="off" autocorrect="off" autocapitalize="${gross ? "sentences" : "off"}" spellcheck="false">`;
const zahlfeld = (pfad, wert, name, ph = "") => eingabe(pfad, wert, { mode: "decimal", ph, name });
const verdeckt = (pfad, wert) => `<input type="hidden" data-f="${esc(pfad)}" value="${esc(wert ?? "")}">`;
// platzhalter: Die leere Wahl ist nur ein Platzhalter (Monat, Jahr, Ziel wählen) und steht blass da
const auswahl = (attribut, wert, optionen, name, platzhalter = false) =>
  `<select class="eingabe ein${platzhalter && (wert ?? "") === "" ? " leer" : ""}" ${attribut}${platzhalter ? " data-platzhalter" : ""} aria-label="${esc(name)}">${optionen.map(([v, t]) => `<option value="${esc(v)}"${v === wert ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
const wahl = (pfad, wert, optionen, name, platzhalter = false) => auswahl(`data-f="${esc(pfad)}"`, wert, optionen, name, platzhalter);

/** Zeile des Rasters: vier Spalten; die Zellen nennen ihre Breite selbst (b1 bis b4). */
const zeile = (...zellen) => `<div class="zeile">${zellen.join("")}</div>`;
/** Zelle mit Beschriftung über dem Feld; breite 1 bis 4 Spalten. */
const zelle = (breite, bez, feld) => `<label class="f b${breite}"><span class="bez"><span>${bez}</span></span>${feld}</label>`;
/** Zelle ohne Beschriftung (Folgezeilen einer Liste). */
const nackt = (breite, feld) => `<div class="f b${breite}">${feld}</div>`;
/**
 * Monat und Jahr: zwei Auswahlfelder, zusammen zwei Spalten breit. Gelesen wird daraus "JJJJ-MM" (siehe leseForm).
 * alter: rechts in der Zeile der Beschriftung steht das Alter (der Person im Feld personFeld, sonst der ersten).
 */
function datum(bez, pfad, wert, name, { alter = false, personFeld = null, von = jahrHeute - 1, bis = jahrHeute + 80 } = {}) {
  const [j = "", m = ""] = String(wert ?? "").split("-");
  const jahre = [];
  for (let y = von; y <= bis; y++) jahre.push(String(y));
  if (/^\d{4}$/.test(j) && !jahre.includes(j)) { jahre.push(j); jahre.sort(); }
  return `<div class="f b2"><span class="bez"><span>${bez}</span>${alter ? `<span class="alter" data-alter-zu="${esc(pfad)}"${personFeld ? ` data-person-feld="${esc(personFeld)}"` : ""}></span>` : ""}</span><div class="paar">${
    auswahl(`data-fm="${esc(pfad)}"`, m, [["", "Monat"], ...MONATE.map((t, i) => [String(i + 1).padStart(2, "0"), t])], `${name}, Monat`, true)}${
    auswahl(`data-fj="${esc(pfad)}"`, j, [["", "Jahr"], ...jahre.map((y) => [y, y])], `${name}, Jahr`, true)}</div></div>`;
}
const hin = (text) => `<p class="hin">${text}</p>`;
/** Kopfzeile einer Karte: links, was sie ist; rechts das Entfernen (pfadListe null: nicht entfernbar). */
// Kopf einer Karte mit dem Kreuz zum Entfernen. Das Kreuz entfernt nicht sofort: Es blendet die Nachfrage ein, erst „Entfernen“ dort löscht.
const kkopf = (titel, pfadListe, i, was) => `<div class="k-kopf"><span>${esc(titel)}</span>${pfadListe === null ? "" : `<button class="x" type="button" data-akt="weg-fragen" aria-label="${esc(was)} entfernen">${icon("i-close")}</button>`}</div>${pfadListe === null ? "" : `
  <div class="k-frage" data-frage hidden><p data-frage-text>${esc(was)} entfernen?</p><div class="zeile"><button class="knopf zweit schmal b2" type="button" data-akt="weg-nein">Abbrechen</button><button class="knopf schmal b2" type="button" data-akt="zeile-weg" data-pfad="${esc(pfadListe)}" data-i="${i}">Entfernen</button></div></div>`}`;
const dazu = (pfad, text, art) => `<button class="knopf zweit schmal" type="button" data-akt="zeile-dazu" data-pfad="${esc(pfad)}" data-art="${art}">${icon("i-plus")}${text}</button>`;

const kurzWahl = (klassen) => klassen.map((k) => [k, KURZ(k)]); // „Aktien & Aktienfonds“ steht in halber Breite als „Aktien“
const KLASSEN_WAHL = kurzWahl(KLASSEN);
const WERT_KLASSEN = kurzWahl(KLASSEN.filter((k) => k !== "Immobilien"));
const ZIEL_WAHL = [["", "Ziel wählen"], ...kurzWahl(ZIEL_KLASSEN)];
const AM_ENDE_WAHL = [["", "tilgen, Geld wie bei Entnahmen"], ...quellKlassen().map((k) => [`aus:${k}`, `tilgen, zuerst aus ${KURZ(k)}`]), ["anschluss", "Anschlussfinanzierung"]];
const ABLOESE_WAHL = [["", "Geld wie bei Entnahmen"], ...quellKlassen().map((k) => [k, `zuerst aus ${KURZ(k)}`])];
const ganz = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });

/** Themen der Einstellungen, in der Reihenfolge der Kacheln (zeilenweise, vier Spalten; die letzten beiden doppelt breit). */
export const THEMEN = [
  { id: "haushalt", name: "Haushalt" }, { id: "einkuenfte", name: "Einkünfte" }, { id: "ausgaben", name: "Ausgaben" }, { id: "versicherungen", name: "Versiche­rungen" },
  { id: "immobilien", name: "Immobilien" }, { id: "renten", name: "Renten" }, { id: "konten", name: "Banken" }, { id: "werte", name: "Sonstige Werte" },
  { id: "annahmen", name: "Annahmen", breit: true }, { id: "ziele", name: "Ziele", breit: true },
];
/** Zeigt ein Thema und blendet die anderen aus; das Formular bleibt, wie es ist. */
export function zeigeThema(root, thema) {
  for (const el of root.querySelectorAll("[data-thema-inhalt]")) el.hidden = el.dataset.themaInhalt !== thema;
  for (const el of root.querySelectorAll('[data-akt="thema"]')) { if (el.dataset.thema === thema) el.setAttribute("aria-current", "true"); else el.removeAttribute("aria-current"); }
}
/** Thema, in dem die Karte mit dieser Kennung steht (für den Sprung vom Plan in die Einstellungen); null, wenn es sie nicht gibt. */
export function themaVon(root, id) {
  const feld = [...root.querySelectorAll(`[data-f$="${T}id"]`)].find((x) => x.value === id);
  return feld?.closest("[data-thema-inhalt]")?.dataset.themaInhalt ?? null;
}

/**
 * Unterer Teil des Bildschirms, fest: eine Zeile zur Wirkung der Eingaben, die Themen als Kacheln und ganz unten
 * Verwerfen und Speichern. Den Text und die Knöpfe schaltet die Steuerung (app.js).
 */
export function htmlUnten(thema, mitForm) {
  if (!mitForm) return "";
  return `<div class="unten" data-unten>
    <p class="wirkung" data-wirkung role="status"></p>
    <nav class="kacheln" aria-label="Themen der Einstellungen">${THEMEN.map((t) => `<button type="button"${t.breit ? ' class="breit"' : ""} data-akt="thema" data-thema="${t.id}"${t.id === thema ? ' aria-current="true"' : ""}>${t.name}</button>`).join("")}</nav>
    <div class="knoepfe"><button class="knopf zweit" type="button" data-akt="verwerfen" disabled>Verwerfen</button><button class="knopf" type="button" data-akt="speichern" disabled>Speichern</button></div></div>`;
}

/** Abschnitt „Datenstand und Gerät“ (auch ohne Datenstand sichtbar). */
function htmlGeraet(info) {
  const zeilen = info.zeilen.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("");
  return `<section class="feld geraet"><header><h2>Datenstand und Gerät</h2></header>
    <div class="karte"><dl class="angaben">${zeilen}</dl>
    <div class="zeile"><button class="knopf zweit schmal b2" type="button" data-akt="aktualisieren">Aktualisieren</button><button class="knopf gefahr schmal b2" type="button" data-akt="abmelden">Gerät abmelden</button></div></div></section>`;
}

/** Wohin ein Zufluss geht: bis zu drei Zeilen aus Assetklasse und Anteil; was fehlt, geht auf die Konten. */
function htmlZiele(pfad, x, titel) {
  const ziele = liste(x.ziele);
  if (!ziele.length) ziele.push({ klasse: "", anteil: "" });
  const klasse = (t, k) => wahl(`${pfad}${T}ziele${T}${k}${T}klasse`, t.klasse ?? "", ZIEL_WAHL, "Assetklasse, in die das Geld fließt", true);
  const anteil = (t, k) => zahlfeld(`${pfad}${T}ziele${T}${k}${T}anteil`, t.anteil, "Anteil in Prozent");
  return `${ziele.map((t, k) => (k === 0 ? zeile(zelle(3, titel, klasse(t, k)), zelle(1, "Anteil %", anteil(t, k))) : zeile(nackt(3, klasse(t, k)), nackt(1, anteil(t, k))))).join("")}
      ${hin(`Der Rest geht auf die Konten.${ziele.length < MAX_ZIELE ? ` <button class="textknopf" type="button" data-akt="zeile-dazu" data-pfad="${esc(`${pfad}${T}ziele`)}" data-art="ziel">Weiteres Ziel</button>` : ""}`)}`;
}

/** Felder eines Kredits (bei einer Immobilie oder frei). pfad = Liste, in der er steht. */
function htmlKredit(pfad, k, i, klasse, immoWahl = null, zuordnung = "", kennzeichen = "") {
  const p = `${pfad}${T}${i}`, name = eingabe(`${p}${T}name`, k.name, { ph: "z. B. Darlehen Bank", name: "Name des Kredits" });
  return `<div class="${klasse}" data-kredit="${esc(p)}"${kennzeichen}>${verdeckt(`${p}${T}id`, k.id)}
      ${kkopf("Kredit", pfad, i, "Kredit")}
      ${immoWahl ? zeile(zelle(2, "Name", name), zelle(2, "Gehört zu", wahl(`${p}${T}objekt`, k.objekt ?? "", immoWahl, "Immobilie, zu der der Kredit gehört"))) : zeile(zelle(4, "Name", name))}${zuordnung}
      ${zeile(zelle(2, "Restschuld heute €", zahlfeld(`${p}${T}heute`, k.heute, "Restschuld heute in €")), zelle(2, "Rate € im Monat", zahlfeld(`${p}${T}rate`, k.rate, "Rate im Monat in €", "0")))}
      ${zeile(datum("Vertragsende", `${p}${T}ende`, k.ende, "Vertragsende"), zelle(2, "Restschuld am Ende €", zahlfeld(`${p}${T}restAmEnde`, k.restAmEnde, "Restschuld am Vertragsende in €", "0")))}
      ${zeile(zelle(4, "Am Vertragsende", wahl(`${p}${T}amEnde`, k.amEnde ?? "", AM_ENDE_WAHL, "Was am Vertragsende mit der Restschuld geschieht")))}
      <p class="hin merk" data-tilgt-durch hidden></p>
      <div data-anschluss${k.amEnde === "anschluss" ? "" : " hidden"}>
        ${zeile(zelle(1, "Zins %", zahlfeld(`${p}${T}zins`, k.zins, "Zins der Anschlussfinanzierung in Prozent im Jahr")), zelle(1, "Tilgung %", zahlfeld(`${p}${T}tilgung`, k.tilgung, "Anfängliche Tilgung der Anschlussfinanzierung in Prozent im Jahr", "0")),
          datum("Ablösen, falls geplant", `${p}${T}abloesung`, k.abloesung, "Ablösung des Folgekredits"))}
        <p class="hin" data-anschluss-hinweis></p>
        ${zeile(zelle(4, "Ablösung bezahlen", wahl(`${p}${T}abloesungAus`, k.abloesungAus ?? "", ABLOESE_WAHL, "Woraus die Ablösung zuerst bezahlt wird")))}</div></div>`;
}

// Zuordnung: der Haushalt (Gemeinsames, auch alles ohne Angabe) oder eine Person
const personName = (f, nr) => (leer(nr) || !liste(f.personen)[Number(nr)] ? "Haushalt" : liste(f.personen)[Number(nr)].name?.trim() || `Person ${Number(nr) + 1}`);
const personWahl = (f) => [["", "Haushalt"], ...liste(f.personen).map((p, i) => [String(i), personName(f, i)])];
/** Laufende Einnahme: Miete (Absatz in der Karte der Immobilie), Einkunft oder Rente (eigene Karte). */
function htmlEinnahme(pfad, e, i, f, art, mieteWahl = null) {
  const p = `${pfad}${T}${i}`, personFeld = `${p}${T}person`;
  const name = (ph) => eingabe(`${p}${T}name`, e.name, { ph, name: "Name" });
  const betrag = zahlfeld(`${p}${T}betrag`, e.betrag, "Betrag in € im Monat, netto");
  if (art === "miete") return `<div class="posten">${kkopf("Miete", pfad, i, "Miete")}
      ${zeile(zelle(2, "Name", name("z. B. Wohnung 1")), zelle(1, "€ im Monat", betrag), zelle(1, "Anstieg %", zahlfeld(`${p}${T}steigerung`, e.steigerung, "Steigerung in Prozent im Jahr", "Infl.")))}
      <details class="mehr"${e.ab || e.bis ? " open" : ""}><summary>Beginn und Ende</summary>${zeile(datum("Beginn", `${p}${T}ab`, e.ab, "Beginn"), datum("Ende", `${p}${T}bis`, e.bis, "Ende"))}</details></div>`;
  const rente = art === "rente", mitPerson = liste(f.personen).length >= 2;
  return `<div class="karte"${kk(p)}>${kkopf(rente ? "Rente" : "Einkunft", pfad, i, rente ? "Rente" : "Einkunft")}
      ${zeile(zelle(2, "Name", name(rente ? "z. B. gesetzliche Rente" : "z. B. Gehalt")), zelle(2, "€ im Monat, netto", betrag))}
      ${zeile(datum(rente ? "Beginn" : "Beginn, falls künftig", `${p}${T}ab`, e.ab, "Beginn", { alter: true, personFeld }), datum("Ende, falls befristet", `${p}${T}bis`, e.bis, "Ende"))}
      ${zeile(zelle(2, "Steigerung % im Jahr", zahlfeld(`${p}${T}steigerung`, e.steigerung, "Steigerung in Prozent im Jahr", "wie Inflation")),
        mitPerson ? zelle(2, "Zuordnung", wahl(personFeld, e.person ?? "", personWahl(f), "Zuordnung der Einnahme")) : verdeckt(personFeld, e.person ?? ""))}
      ${mieteWahl ? zeile(zelle(4, "Miete einer Immobilie", wahl(`${p}${T}objekt`, e.objekt ?? "", mieteWahl, "Immobilie, zu der die Einnahme als Miete gehört"))) : ""}</div>`;
}

/**
 * Übersicht unter „Ziele“: je Zeitpunkt, was an Einnahmen fließt, was fix abgeht, was zum Leben eingetragen ist und was
 * daraus aus dem Vermögen entnommen wird. r: Ergebnis der Rechnung mit den Eingaben; null, solange eine Eingabe nicht stimmt.
 */
/** Ergebnis von „Entnahmen prüfen“ (lib/bankhub.js entnahmeWege). Namen fremder Empfänger stehen nur hier auf dem Gerät. */
export function htmlPruefung(e) {
  // „Bank …1234“ nicht umbrechen: festes Leerzeichen davor, Wortverbinder nach den Auslassungspunkten
  const fest = (t) => esc(String(t ?? "")).replace(/ …(\d{4})\b/g, "\u00a0…\u2060$1");
  if (!e.zaehlung.buchungen && !e.markiert.length) return `<p class="ergebnis">${e.jahr}: keine Entnahmen aus den gewählten Konten.</p>`;
  const h = e.hauptweg, weg = h ? `von ${h.vonText} an ${h.anText}` : "";
  const satz = !e.zaehlung.buchungen ? `${e.jahr}: keine Entnahmen aus den gewählten Konten, außer denen, die du als keine Entnahme markiert hast.` : !h ? `Alle ${eur(e.summe.abfluss)} Entnahmen ${e.jahr} gingen an fremde Empfänger, keine an ein eigenes Konto.`
    : e.summe.andere === 0 ? `Alle Entnahmen ${e.jahr}, zusammen ${eur(e.summe.abfluss)}, gingen ${weg}.`
    : `Von ${eur(e.summe.abfluss)} Entnahmen ${e.jahr} gingen ${eur(e.summe.weg)} ${weg}. ${eur(e.summe.andere)} in ${e.andere.length} ${e.andere.length === 1 ? "Buchung nahm" : "Buchungen nahmen"} einen anderen Weg.`;
  const monate = e.monate.map((m) => `<tr><td>${monatKurz(m.monat)}</td><td class="r">${zahl(m.bisher)}</td><td class="r">${zahl(m.abfluss)}</td><td class="r">${m.andere ? zahl(m.andere) : "–"}</td></tr>`).join("");
  const wege = e.wege.map((w) => `<tr><td>${fest(w.vonText)} an ${fest(w.anText)}<span class="unter">${w.anzahl} ${w.anzahl === 1 ? "Buchung" : "Buchungen"}</span></td><td class="r">${zahl(w.summe)}</td></tr>`).join("");
  // je Buchung: als „keine Entnahme“ markieren oder die Markierung zurücknehmen (gilt nach dem Speichern)
  const knopf = (akt, text, a) => `<button class="textknopf" type="button" data-akt="${akt}" data-id="${esc(a.id)}" aria-label="${esc(`${text}: ${tagText(a.tag)}, ${zahl(a.betrag)} €`)}">${text}</button>`;
  const MAX = 60, andere = e.andere.slice(0, MAX).map((a) => `<tr><td>${tagText(a.tag)}<span class="unter">${fest(a.vonText)} an ${fest(a.anText)}</span>${knopf("keine-entnahme", "Keine Entnahme", a)}</td><td class="r">${zahl(a.betrag)}</td></tr>`).join("");
  const markiert = e.markiert.map((a) => `<tr><td>${tagText(a.tag)}<span class="unter">${fest(a.vonText)} an ${fest(a.anText)}</span>${knopf("doch-entnahme", "Zählt doch", a)}</td><td class="r">${zahl(a.betrag)}</td></tr>`).join("");
  const nicht = [e.zaehlung.umbuchungen ? `${e.zaehlung.umbuchungen} ${e.zaehlung.umbuchungen === 1 ? "Überweisung" : "Überweisungen"} zwischen den gewählten Konten` : "",
    e.zaehlung.anSurface ? `${e.zaehlung.anSurface} ${e.zaehlung.anSurface === 1 ? "Überweisung" : "Überweisungen"} an Konten vom Surface` : "",
    e.zaehlung.wertpapiere ? `${e.zaehlung.wertpapiere} ${e.zaehlung.wertpapiere === 1 ? "Wertpapiergeschäft" : "Wertpapiergeschäfte"}` : ""].filter(Boolean)
    .join(", ").replace(/, ([^,]*)$/, " und $1");
  return `<p class="ergebnis">${fest(satz)}${h?.vorgeschlagen ? " Der Weg ist der häufigste; oben lässt er sich festlegen." : ""}</p>
    <h3>Je Monat in €</h3>
    <table class="tab eng"><thead><tr><th>Monat</th><th class="r">Surface</th><th class="r">Bank-Hub</th><th class="r">anders</th></tr></thead><tbody>${monate}</tbody>
      <tfoot><tr class="summe"><td>Zusammen</td><td class="r">${zahl(e.summe.bisher)}</td><td class="r">${zahl(e.summe.abfluss)}</td><td class="r">${e.summe.andere ? zahl(e.summe.andere) : "–"}</td></tr></tfoot></table>
    <p class="klein">„Surface“: was das Programm auf dem Surface bisher als Entnahme zählt. „Bank-Hub“: was die gewählten Konten verlassen hat. „Anders“: davon nicht auf dem Weg oben.</p>
    <h3>Wege in €</h3>
    <table class="tab eng"><tbody>${wege}</tbody></table>
    ${andere ? `<h3>Anderer Weg, einzeln in €, größte zuerst</h3><table class="tab eng"><tbody>${andere}</tbody></table>${e.andere.length > MAX ? `<p class="klein">Und ${e.andere.length - MAX} weitere.</p>` : ""}` : ""}
    ${markiert ? `<h3>Keine Entnahme, von dir markiert, in €</h3><table class="tab eng"><tbody>${markiert}</tbody></table>
      <p class="klein">Zusammen ${eur(e.summe.markiert)}, nicht gezählt. Die Markierung gilt nach dem Speichern für diese Prüfung und später für die Zählung aus dem Bank-Hub; was das Surface zählt, bleibt, wie es ist.</p>` : ""}
    ${nicht || e.zaehlung.ohneIban ? `<p class="klein">${[nicht ? `Nicht gezählt: ${nicht}.` : "", e.zaehlung.ohneIban ? `Bei ${e.zaehlung.ohneIban} ${e.zaehlung.ohneIban === 1 ? "Abfluss fehlt" : "Abflüssen fehlt"} die IBAN der Gegenseite (bei manchen Banken häufig); sie stehen als fremde Empfänger.` : ""].filter(Boolean).join(" ")}</p>` : ""}`;
}

export function htmlZielUebersicht(r) {
  if (!r) return hin("Die Übersicht erscheint wieder, sobald die Meldung unten behoben ist.");
  const n = (x) => ganz.format(Math.round(x));
  const zeilen = r.stufen.map((s) => `<tr class="${s.jetzt ? "jetzt" : ""}"><td>${s.jetzt ? "jetzt" : `ab ${s.jahr}`}</td><td class="r">${n(s.einnahmen)}</td><td class="r">${n(s.fest + s.raten)}</td><td class="r">${n(s.bedarf)}</td>
      <td class="r">${s.portfolio >= 0.5 ? n(s.portfolio) : s.portfolio > -0.5 ? "0" : `<span class="plus">+${n(-s.portfolio)}</span>`}</td></tr>`).join("");
  // Fix heute nach Herkunft: feste Ausgaben und Versicherungsbeiträge aus dem Plan, Kreditraten aus der Rechnung
  const monat = String(r.heute).slice(0, 7), verkauf = new Map((r.plan.werte ?? []).map((w) => [w.id, w.verkauf ?? null]));
  const laeuft = (a) => (leer(a.bis) || a.bis >= monat) && (leer(a.objekt) || leer(verkauf.get(a.objekt)) || verkauf.get(a.objekt) >= monat);
  const summe = (art) => (r.plan.ausgaben ?? []).filter((a) => laeuft(a) && (a.art === "versicherung") === (art === "versicherung")).reduce((s, a) => s + (a.betrag ?? 0), 0);
  const jetzt = r.stufen[0] ?? { fest: 0, raten: 0 }, fest = summe("ausgabe"), vers = summe("versicherung");
  const teile = Math.abs(fest + vers - jetzt.fest) < 1 ? [[fest, "feste Ausgaben"], [vers, "Versicherungen"], [jetzt.raten, "Kreditraten"]] : [[jetzt.fest, "feste Ausgaben und Versicherungen"], [jetzt.raten, "Kreditraten"]];
  const fix = teile.filter(([x]) => x > 0.5).map(([x, was]) => `${was} ${eur(x)}`).join(", ");
  return `<div class="tab-rahmen"><table class="tab eng ziel"><thead><tr><th>Zeitpunkt</th><th class="r">Einnahmen</th><th class="r">Fix</th><th class="r">Leben</th><th class="r">Entnahme</th></tr></thead><tbody>${zeilen}</tbody></table></div>
    ${hin(`€ im Monat${r.inflation > 0 ? ", in heutiger Kaufkraft" : ""}. Entnahme: was aus dem Vermögen kommt; ein Plus heißt, es bleibt etwas übrig.${fix ? ` Fix heute: ${fix}.` : " Fixe Ausgaben gibt es heute keine."}`)}`;
}

/** Thema mit Übersicht, in dem die Karte mit diesem Pfad steht; null, wenn es sie nicht gibt. */
export function themaDerKarte(f, pfad) {
  const [was, nr] = String(pfad ?? "").split(T), x = liste(f?.[was])[Number(nr)];
  if (!x || !/^\d+$/.test(nr ?? "")) return null;
  return { immobilien: "immobilien", einnahmen: "einkuenfte", renten: "renten", ausgaben: "ausgaben", versicherungen: "versicherungen", werte: "werte", kredite: "werte", einmal: x.art === "abfluss" ? "ausgaben" : "einkuenfte" }[was] ?? null;
}

/** Zuordnung eines Eintrags als Gruppe der Übersicht: "" Haushalt, sonst die Nummer der Person. */
const gruppeNr = (f, nr) => (leer(nr) || !liste(f.personen)[Number(nr)] ? "" : String(Number(nr)));
/** Schlüssel der Gruppe, in der die Karte mit diesem Pfad in der Übersicht steht (Thema|Gruppe); null, wenn es sie nicht gibt. */
export function gruppeDerKarte(f, pfad) {
  const thema = themaDerKarte(f, pfad); if (!thema) return null;
  const [was, nr] = String(pfad).split(T);
  return `${thema}${T}${was === "einmal" || was === "kredite" ? "e" : gruppeNr(f, liste(f[was])[Number(nr)].person)}`;
}
let aufGruppen = new Set();
/**
 * Übersicht eines Themas: eine Zeile je Zuordnung (Haushalt, dann die Personen) mit der Summe dessen, was heute läuft,
 * darunter die Summe über alle. Ein Tipp auf eine Zeile klappt ihre Einträge auf, ein Tipp auf einen Eintrag öffnet seine Eingabe.
 * eintraege: [{ pfad, name, notiz, betrag (Zahl oder null), laeuft, endet (schon beendet), person }], einmalig: [{ pfad, name, notiz, betrag }].
 */
function htmlUebersicht(f, id, eintraege, einmalig, { leerText, einmalTitel = "", einmalNotiz = "", je = " pro Monat", mitKuenftigem = false }) {
  const geld = (x) => (x === null ? "–" : eur(x));
  const reihe = (e, blass) => `<button type="button" class="uz${blass ? " blass" : ""}" data-akt="karte-auf" data-karte="${esc(e.pfad)}"><span class="uz-text"><span>${esc(e.name?.trim() || "ohne Namen")}</span>${e.notiz ? `<span class="hin">${esc(e.notiz)}</span>` : ""}</span><span class="uz-betrag">${geld(e.betrag)}</span><span class="uz-pfeil" aria-hidden="true">›</span></button>`;
  const summe = (l) => l.filter((e) => e.laeuft).reduce((s, e) => s + (e.betrag ?? 0), 0);
  const kommt = (l) => l.filter((e) => !e.endet).reduce((s, e) => s + (e.betrag ?? 0), 0);
  const betrag = (x, mitJe) => `<span class="ug-summe">${eur(x)}${mitJe && je ? `<span class="je">${je}</span>` : ""}</span>`;
  // große Zahl: was heute läuft; bei Renten (mitKuenftigem) alles, was läuft oder noch beginnt. Weicht das andere ab, steht es klein darunter.
  const gross = (l) => (mitKuenftigem ? kommt(l) : summe(l));
  const spaeter = (l) => (Math.abs(kommt(l) - summe(l)) > 0.5 ? `<span class="hin">${mitKuenftigem ? `davon heute: ${eur(summe(l))}` : `mit allem, was noch beginnt: ${eur(kommt(l))}`}</span>` : "");
  const gruppe = (nr, titel, notiz, x, mitJe, zeilen) => {
    const auf = aufGruppen.has(`${id}${T}${nr}`);
    return `<button type="button" class="ug" data-akt="gruppe" data-gruppe="${esc(`${id}${T}${nr}`)}" aria-expanded="${auf}"><span class="uz-text"><span>${esc(titel)}</span>${notiz}</span>${betrag(x, mitJe)}<span class="uz-pfeil" aria-hidden="true">›</span></button><div class="ug-inhalt"${auf ? "" : " hidden"}>${zeilen}</div>`;
  };
  const gruppen = ["", ...liste(f.personen).map((_, i) => String(i))].map((nr) => [nr, eintraege.filter((e) => gruppeNr(f, e.person) === nr)]).filter(([, l]) => l.length);
  return `${eintraege.length ? `<div class="karte uebersicht">${gruppen.map(([nr, l]) => gruppe(nr, personName(f, nr), spaeter(l), gross(l), true, l.map((e) => reihe(e, !e.laeuft)).join(""))).join("")}
      <p class="ug us"><span class="uz-text"><span>Summe</span>${spaeter(eintraege)}</span>${betrag(gross(eintraege), true)}<span></span></p></div>` : hin(leerText)}
    ${einmalig.length ? `<div class="karte uebersicht">${gruppe("e", einmalTitel, einmalNotiz ? `<span class="hin">${einmalNotiz}</span>` : "", einmalig.reduce((s, e) => s + (e.betrag ?? 0), 0), false, einmalig.map((e) => reihe(e, false)).join(""))}</div>` : ""}`;
}

export function htmlEinstellungen(stand, f, info, thema = "haushalt", offen = null, auf = null) {
  if (!stand || !f) return `<h1 class="thema">Einstellungen</h1><p class="klein oben">Noch kein Datenstand.</p>${htmlGeraet(info)}`;
  jahrHeute = Number(String(stand.heute).slice(0, 4)) || jahrHeute; tagHeute = String(stand.heute).slice(0, 10);
  const offenThema = themaDerKarte(f, offen); offenPfad = offenThema ? offen : null; aufGruppen = auf ?? new Set();
  // Themen mit Übersicht: zuerst die Übersicht; ist eine Karte geöffnet, stehen stattdessen nur ihre Felder da
  const mitUebersicht = (id, uebersicht, karten, knoepfe) => (offenThema === id
    ? `<button class="knopf zweit schmal zurueck" type="button" data-akt="zur-uebersicht">Zur Übersicht</button>${karten}`
    : `${uebersicht}${knoepfe}<div hidden>${karten}</div>`);
  const jetzt = String(stand.heute).slice(0, 7), mon = (x) => (leseMonat(x) ? zeigeMonat(leseMonat(x)) : "");
  const laeuft = (ab, bis) => (leer(ab) || !leseMonat(ab) || leseMonat(ab) <= jetzt) && (leer(bis) || !leseMonat(bis) || leseMonat(bis) >= jetzt);
  const vorbei = (bis) => !leer(bis) && Boolean(leseMonat(bis)) && leseMonat(bis) < jetzt;
  const zeit = (ab, bis) => [!leer(ab) && leseMonat(ab) > jetzt ? `ab ${mon(ab)}` : "", vorbei(bis) ? `beendet ${mon(bis)}` : !leer(bis) && mon(bis) ? `bis ${mon(bis)}` : ""].filter(Boolean).join(", ");
  const laufend = (pfad, x, i) => ({ pfad: `${pfad}${T}${i}`, name: x.name, notiz: zeit(x.ab, x.bis), betrag: leseZahl(x.betrag), laeuft: laeuft(x.ab, x.bis), endet: vorbei(x.bis), person: x.person });
  const einmalige = (art) => liste(f.einmal).map((x, i) => [x, i]).filter(([x]) => x.art === art).map(([x, i]) => ({ pfad: `einmal${T}${i}`, name: x.name, notiz: [mon(x.am), liste(f.personen).length >= 2 ? personName(f, x.person) : ""].filter(Boolean).join(", "), betrag: leseZahl(x.betrag) }));
  // Die feste Erklärung eines Themas steht hinter dem (i) neben der Überschrift; Antippen der Überschrift klappt sie auf
  const teil = (id, titel, einleitung, inhalt) => `<div data-thema-inhalt="${id}"${id === thema ? "" : " hidden"}>${einleitung
    ? `<details class="erklaerung"><summary><h1 class="thema">${titel}</h1><span class="i-knopf" title="Erklärung">${icon("i-info")}<span class="unsichtbar">Erklärung</span></span></summary><p class="klein oben">${einleitung}</p></details>`
    : `<h1 class="thema">${titel}</h1>`}${inhalt}</div>`;
  const abschnitt = (titel, inhalt) => `<section class="feld"><header><h2>${titel}</h2></header>${inhalt}</section>`;
  const kasten = (inhalt) => `<div class="karte">${inhalt}</div>`; // lose Felder stehen wie die Einträge in einem Kästchen

  // Immobilien des Formulars (für die Zuordnung freier Kredite und Mieten) und alle Kredite (für „tilgt den Kredit“)
  const immos = liste(f.immobilien).filter((w) => w.id).map((w) => [w.id, w.name?.trim() || "Immobilie"]);
  const immoWahl = immos.length ? [["", "keiner Immobilie"], ...immos] : null, mieteWahl = immos.length ? [["", "nein"], ...immos] : null;
  const rohKredite = [...liste(f.immobilien).flatMap((w) => liste(w.kredite).map((k) => [k.id, k.name?.trim() || "Kredit", w.name?.trim() || "Immobilie"])), ...liste(f.kredite).map((k) => [k.id, k.name?.trim() || "Kredit", ""])].filter(([id]) => id);
  const alleKredite = rohKredite.map(([id, name, immo]) => [id, immo && rohKredite.filter((x) => x[1] === name).length > 1 ? `${name} (${immo})` : name]);

  const mitPerson = liste(f.personen).length >= 2; // die Wahl der Person gibt es ab zwei Personen; sonst bleibt die Zuordnung verdeckt erhalten

  // ---- Haushalt
  const umgestellt = info.umgestellt === "v08" ? abschnitt("Neue Fassung der App", kasten(`<p class="satz">Der Plan stammt aus einer früheren Fassung und ist umgerechnet. Bitte einmal durchgehen und speichern:</p>
      <ul class="schritte"><li>Ziele: Dort steht nur noch, was ihr über die fixen Ausgaben hinaus zum Leben wollt.</li>
        <li>Haushalt: Geburtsmonat eintragen; bisher war nur das Jahr bekannt.</li>
        <li>Sonstige Werte: Kredite über „Gehört zu“ ihrer Immobilie zuordnen. Mieten bei der Immobilie eintragen.</li>
        <li>Zeitpunkte prüfen: Aus einem Alter wurde der Januar des Jahres.</li></ul>`))
    : info.umgestellt === "bedarf" ? abschnitt("Neue Fassung der App", kasten(`<p class="satz">Unter „Ziele“ steht jetzt nur noch, was ihr über die fixen Ausgaben hinaus zum Leben wollt. Euer bisheriger Betrag ist um die festen Ausgaben und Versicherungsbeiträge gekürzt. Bitte dort prüfen und speichern.</p>`)) : "";
  const personen = liste(f.personen).map((p, i) => `<div class="karte">${kkopf(`Person ${i + 1}`, i > 0 ? "personen" : null, i, "Person")}
      ${zeile(zelle(2, "Name", eingabe(`personen${T}${i}${T}name`, p.name, { ph: i === 0 ? "z. B. ich" : "z. B. Partnerin", name: "Name der Person" })), datum("Geboren", `personen${T}${i}${T}geburt`, p.geburt, "Geboren", { von: 1925, bis: jahrHeute }))}</div>`).join("");
  const haushalt = `${umgestellt}${abschnitt("Personen", `${personen}${dazu("personen", "Person hinzufügen", "person")}`)}
    ${abschnitt("Rechnung und Projekt", kasten(`${verdeckt("startNeu", f.startNeu ?? "")}
      ${zeile(datum("Gerechnet wird bis", "ende", f.ende, "Ende der Rechnung"), `<div class="f b2"><span class="bez"><span>Dann</span></span><output class="nurtext" data-alter-zu="ende"></output></div>`)}
      <dl class="angaben">${info.projekt.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
      ${f.startNeu === "ja" ? hin("Mit „Speichern“ wird der heutige Plan zum Startplan.") : info.startplan ? `<button class="knopf zweit schmal" type="button" data-akt="start-neu">Heutigen Plan zum Startplan machen</button>` : ""}`))}`;

  // ---- Einkünfte und Renten
  const einmal = (art) => liste(f.einmal).map((e, i) => { const p = `einmal${T}${i}`, name = eingabe(`${p}${T}name`, e.name, { ph: art === "zufluss" ? "z. B. Erbe" : "z. B. Dach", name: "Name der Zahlung" }) + verdeckt(`${p}${T}art`, art);
    return e.art === art ? `<div class="karte"${kk(p)}>${kkopf(art === "zufluss" ? "Einmalige Einnahme" : "Einmalige Ausgabe", "einmal", i, "Zahlung")}
      ${mitPerson ? zeile(zelle(2, "Name", name), zelle(2, "Zuordnung", wahl(`${p}${T}person`, e.person ?? "", personWahl(f), "Zuordnung der Zahlung"))) : zeile(zelle(4, "Name", name)) + verdeckt(`${p}${T}person`, e.person ?? "")}
      ${zeile(zelle(2, "Betrag €", zahlfeld(`${p}${T}betrag`, e.betrag, "Betrag in €")), datum("Im Monat", `${p}${T}am`, e.am, "Monat der Zahlung", { alter: true, personFeld: `${p}${T}person` }))}
      ${art === "zufluss" ? htmlZiele(p, e, "Die Zahlung fließt in") : ""}</div>` : ""; }).join("");
  const einkuenfte = mitUebersicht("einkuenfte",
    htmlUebersicht(f, "einkuenfte", liste(f.einnahmen).map((x, i) => laufend("einnahmen", x, i)), einmalige("zufluss"), { leerText: "Noch keine laufenden Einkünfte eingetragen.", einmalTitel: "Einmalige Einnahmen" }),
    `${liste(f.einnahmen).map((e, i) => htmlEinnahme("einnahmen", e, i, f, "einkunft", mieteWahl)).join("")}${einmal("zufluss")}`,
    `<div class="zeile">${dazu("einnahmen", "Einkunft", "einnahme").replace("schmal", "schmal b2")}${dazu("einmal", "Einmalige Einnahme", "zufluss").replace("schmal", "schmal b2")}</div>`);
  const renten = mitUebersicht("renten",
    // dazu, nicht änderbar, die Renten aus Versicherungen, die verrentet werden: ein Tipp führt zum Vertrag unter „Versicherungen“
    htmlUebersicht(f, "renten", [...liste(f.renten).map((x, i) => laufend("renten", x, i)),
      ...liste(f.versicherungen).map((x, i) => [x, i]).filter(([x]) => x.art === "rente").map(([x, i]) => ({ pfad: `versicherungen${T}${i}`, name: x.name, betrag: leseZahl(x.rente), laeuft: laeuft(x.verkauf, ""), endet: false, person: x.person,
        notiz: ["aus Versicherung", !leer(x.verkauf) && leseMonat(x.verkauf) > jetzt ? `ab ${mon(x.verkauf)}` : ""].filter(Boolean).join(", ") }))], [], { leerText: "Noch keine Rente eingetragen.", mitKuenftigem: true }),
    liste(f.renten).map((e, i) => htmlEinnahme("renten", e, i, f, "rente")).join(""), dazu("renten", "Rente hinzufügen", "einnahme"));

  // ---- Ausgaben
  const feste = liste(f.ausgaben).map((a, i) => `<div class="karte"${kk(`ausgaben${T}${i}`)}>${kkopf("Feste Ausgabe", "ausgaben", i, "Feste Ausgabe")}
      ${mitPerson ? zeile(zelle(2, "Name", eingabe(`ausgaben${T}${i}${T}name`, a.name, { ph: "z. B. Vereine", name: "Name der festen Ausgabe" })), zelle(2, "Zuordnung", wahl(`ausgaben${T}${i}${T}person`, a.person ?? "", personWahl(f), "Zuordnung der Ausgabe")))
        : zeile(zelle(4, "Name", eingabe(`ausgaben${T}${i}${T}name`, a.name, { ph: "z. B. Vereine", name: "Name der festen Ausgabe" }))) + verdeckt(`ausgaben${T}${i}${T}person`, a.person ?? "")}
      ${zeile(zelle(2, "€ im Monat", zahlfeld(`ausgaben${T}${i}${T}betrag`, a.betrag, "Betrag in € im Monat")), datum("Ende, falls befristet", `ausgaben${T}${i}${T}bis`, a.bis, "Ende"))}</div>`).join("");
  const ausgaben = mitUebersicht("ausgaben",
    htmlUebersicht(f, "ausgaben", liste(f.ausgaben).map((x, i) => laufend("ausgaben", { ...x, ab: "" }, i)), einmalige("abfluss"), { leerText: "Noch keine festen Ausgaben eingetragen.", einmalTitel: "Einmalige Ausgaben" }),
    `${feste}${einmal("abfluss")}`,
    `<div class="zeile">${dazu("ausgaben", "Feste Ausgabe", "ausgabe").replace("schmal", "schmal b2")}${dazu("einmal", "Einmalige Ausgabe", "abfluss").replace("schmal", "schmal b2")}</div>`);

  // ---- Versicherungen: „nur Beitrag“ (Haftpflicht, Krankenversicherung), „wird ausgezahlt“ oder „wird verrentet“ (Lebens- und Rentenversicherung)
  const ART_WAHL = [["beitrag", "nur Beitrag"], ["auszahlung", "wird ausgezahlt"], ["rente", "wird verrentet"]];
  const versKarten = liste(f.versicherungen).map((w, i) => {
    const p = `versicherungen${T}${i}`, art = ["auszahlung", "rente"].includes(w.art) ? w.art : "beitrag", nurAus = art === "auszahlung" ? "" : " hidden";
    const artFeld = wahl(`${p}${T}art`, art, ART_WAHL, "Art der Versicherung");
    return `<div class="karte" data-versicherung="${esc(p)}"${kk(p)}>${verdeckt(`${p}${T}id`, w.id)}${kkopf("Versicherung", "versicherungen", i, "Versicherung")}
      ${zeile(zelle(4, "Name", eingabe(`${p}${T}name`, w.name, { ph: "z. B. Haftpflicht", name: "Name der Versicherung" })))}
      ${mitPerson ? zeile(zelle(2, "Art", artFeld), zelle(2, "Zuordnung", wahl(`${p}${T}person`, w.person ?? "", personWahl(f), "Zuordnung der Versicherung"))) : zeile(zelle(4, "Art", artFeld)) + verdeckt(`${p}${T}person`, w.person ?? "")}
      ${zeile(zelle(2, "Beitrag € im Monat", zahlfeld(`${p}${T}beitrag`, w.beitrag, "Beitrag in € im Monat")), datum("Beitrag endet", `${p}${T}beitragBis`, w.beitragBis, "Ende des Beitrags"))}
      <div data-auszahlung-teil${art === "beitrag" ? " hidden" : ""}>
        ${zeile(zelle(2, "Dynamik % im Jahr", zahlfeld(`${p}${T}dynamik`, w.dynamik, "Dynamik des Beitrags in Prozent im Jahr", "0")), zelle(2, "Ausgesetzt, Jahre", eingabe(`${p}${T}ausgesetzt`, w.ausgesetzt, { ph: "z. B. 2015, 2020", name: "Jahre, in denen die Erhöhung ausgesetzt war" })))}
        ${hin("Mit Dynamik ist der Beitrag oben der heutige. Er steigt jedes Jahr im Monat des Vertragsbeginns, auch im Plan.")}
        ${hin("Bietet der Vertrag beides, hier zwischen „wird ausgezahlt“ und „wird verrentet“ umschalten. Die Eingaben zur anderen Wahl bleiben erhalten.")}
        <h3 data-ablauf-titel>${art === "rente" ? "Rente" : "Auszahlung"}</h3>
        ${zeile(datum(art === "rente" ? "Rentenbeginn" : "Im Monat", `${p}${T}verkauf`, w.verkauf, "Auszahlung oder Rentenbeginn", { alter: true, personFeld: `${p}${T}person` }), datum("Vertragsbeginn", `${p}${T}vBeginn`, w.vBeginn, "Vertragsbeginn", { von: jahrHeute - 60, bis: jahrHeute }))}
        <div data-nur-auszahlung${nurAus}>
          ${zeile(zelle(2, "Erwartete Auszahlung €", zahlfeld(`${p}${T}auszahlung`, w.auszahlung, "Erwartete Auszahlung in €")), zelle(2, "Garantierte Auszahlung €", zahlfeld(`${p}${T}garantie`, w.garantie, "Garantierte Auszahlung in €")))}
          ${hin("Der Plan rechnet mit der erwarteten Auszahlung.")}</div>
        ${zeile(zelle(2, "Rente erwartet €", zahlfeld(`${p}${T}rente`, w.rente, "Erwartete Rente in € im Monat")), zelle(2, "Rente garantiert €", zahlfeld(`${p}${T}renteGarantie`, w.renteGarantie, "Garantierte Rente in € im Monat")))}
        <p class="hin" data-rente-hinweis></p>
        ${zeile(zelle(2, "Rückkaufswert €", zahlfeld(`${p}${T}wert`, w.wert, "Rückkaufswert in €", "0")), datum("Stand, leer: heute", `${p}${T}vStand`, w.vStand, "Stand des Rückkaufswerts", { von: jahrHeute - 15, bis: jahrHeute }))}
        <p class="hin" data-wert-hinweis></p>
        <div data-nur-auszahlung${nurAus}>
          ${zeile(zelle(2, "Kosten und Steuern %", zahlfeld(`${p}${T}kosten`, w.kosten, "Kosten und Steuern bei der Auszahlung in Prozent", "0")), zelle(2, "Assetklasse bis dahin", wahl(`${p}${T}klasse`, w.klasse ?? "Sonstiges", WERT_KLASSEN, "Assetklasse bis zur Auszahlung")))}
          <h3>Verwendung der Auszahlung</h3>
          ${zeile(zelle(4, "Tilgt den Kredit", wahl(`${p}${T}tilgt`, w.tilgt ?? "", [["", "keinen"], ...alleKredite], "Kredit, der aus der Auszahlung getilgt wird")))}
          ${alleKredite.length ? hin("Die Kredite stehen nach zeitlicher Nähe: zuerst der, dessen Vertragsende am nächsten an der Auszahlung liegt.") : ""}
          <div data-zwischen hidden><p class="bez"><span>Zwischenfinanzierung bis zur Auszahlung</span></p>${zeile(zelle(2, "Zins % im Jahr", zahlfeld(`${p}${T}zins`, w.zins, "Zins der Zwischenfinanzierung in Prozent im Jahr")), zelle(2, "Tilgung % im Jahr", zahlfeld(`${p}${T}tilgung`, w.tilgung, "Tilgung der Zwischenfinanzierung in Prozent im Jahr", "0")))}</div>
          <p class="hin" data-zwischen-hinweis></p>
          ${htmlZiele(p, w, "Was nach der Tilgung bleibt, fließt in")}</div>
        <h3>Rendite</h3><div class="rendite" data-rendite></div></div></div>`;
  }).join("");
  const versZeile = (w, i) => { const mit = w.art === "auszahlung", rente = w.art === "rente", vormonat = rente && leseMonat(w.verkauf) ? `${Math.floor((monatNr(leseMonat(w.verkauf)) - 1) / 12)}-${String(((monatNr(leseMonat(w.verkauf)) - 1) % 12) + 1).padStart(2, "0")}` : "";
    const bis = rente ? (leer(w.beitragBis) ? vormonat : w.beitragBis) : mit && !leer(w.verkauf) && (leer(w.beitragBis) || w.verkauf < w.beitragBis) ? w.verkauf : w.beitragBis;
    return { pfad: `versicherungen${T}${i}`, name: w.name, betrag: leseZahl(w.beitrag), laeuft: laeuft("", bis), endet: vorbei(bis), person: w.person,
      notiz: [leer(w.beitrag) ? "" : zeit("", w.beitragBis), mit ? `Auszahlung ${leseZahl(w.auszahlung) ? `${eur(leseZahl(w.auszahlung))} ` : ""}${mon(w.verkauf)}`.trim() : "",
        rente ? `Rente ${leseZahl(w.rente) ? `${eur(leseZahl(w.rente))} ` : ""}${mon(w.verkauf) ? `ab ${mon(w.verkauf)}` : ""}`.trim() : ""].filter(Boolean).join(", ") }; };
  const versicherungen = mitUebersicht("versicherungen",
    htmlUebersicht(f, "versicherungen", liste(f.versicherungen).map(versZeile), [], { leerText: "Noch keine Versicherung eingetragen." }), versKarten,
    `<div class="zeile">${dazu("versicherungen", "Versicherung", "versicherung").replace("schmal", "schmal b2")}<button class="knopf zweit schmal b2" type="button" data-akt="einfuegen-auf">Textblock einfügen</button></div>
     <div class="karte einfuegen" data-einfuegen hidden><div class="k-kopf"><span>Verträge einfügen</span></div>
       <label class="bez" for="einfuege-text"><span>Textblock</span></label><textarea id="einfuege-text" class="einfuege-text" rows="5" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Textblock mit Verträgen" placeholder="Den ganzen Block von { bis } hier einfügen"></textarea>
       ${hin("Trägt die Verträge aus dem Block ein. Gleicher Name ändert den vorhandenen Vertrag. Gültig erst mit „Speichern“.")}
       <div class="zeile"><button class="knopf zweit schmal b2" type="button" data-akt="einfuegen-zu">Abbrechen</button><button class="knopf schmal b2" type="button" data-akt="einfuegen">Übernehmen</button></div></div>`);

  // ---- Immobilien
  // Übersicht: je Immobilie drei Zeilen (Name und Wert, Mieteinnahme im Monat, Darlehen mit Restschuld), darunter die Summen
  const immoZahlen = liste(f.immobilien).map((w) => ({ name: w.name?.trim() || "ohne Namen", wert: leseZahl(w.wert) ?? 0,
    miete: liste(w.mieten).filter((m) => laeuft(m.ab, m.bis)).reduce((x, m) => x + (leseZahl(m.betrag) ?? 0), 0),
    schuld: liste(w.kredite).reduce((x, k) => x + (leseZahl(k.heute) ?? 0), 0), kredite: liste(w.kredite).length }));
  const immoZeilen = (titel, z, pfeil) => `<span class="ui-name">${esc(titel)}</span><span class="ug-summe">${eur(z.wert)}</span>${pfeil ? `<span class="uz-pfeil" aria-hidden="true">›</span>` : "<span></span>"}
    <span class="ui-neben">${z.mieten ?? "Mieteinnahme"}</span><span class="ui-zahl">${eur(z.miete)}<span class="je"> pro Monat</span></span><span></span>
    <span class="ui-neben">${z.kredite > 1 ? `${z.kredite} Darlehen` : "Darlehen"}</span><span class="ui-zahl">${eur(z.schuld)}</span><span></span>`;
  const immoGesamt = immoZahlen.reduce((g, z) => ({ wert: g.wert + z.wert, miete: g.miete + z.miete, schuld: g.schuld + z.schuld, kredite: 1, mieten: "Mieteinnahmen" }), { wert: 0, miete: 0, schuld: 0, kredite: 1, mieten: "Mieteinnahmen" });
  const immoUebersicht = immoZahlen.length
    ? `<div class="karte uebersicht">${immoZahlen.map((z, i) => `<button type="button" class="ui" data-akt="karte-auf" data-karte="immobilien${T}${i}">${immoZeilen(z.name, z, true)}</button>`).join("")}
        <div class="ui us">${immoZeilen("Summe", immoGesamt, false)}</div></div>`
    : hin("Noch keine Immobilie eingetragen.");
  const immobilien = mitUebersicht("immobilien", immoUebersicht, `${liste(f.immobilien).map((w, i) => {
    const p = `immobilien${T}${i}`;
    return `<div class="karte"${kk(p)}>${verdeckt(`${p}${T}id`, w.id)}${kkopf("Immobilie", "immobilien", i, "Immobilie")}
      ${zeile(zelle(2, "Name", eingabe(`${p}${T}name`, w.name, { ph: "z. B. Wohnung Musterstraße", name: "Name der Immobilie" })), zelle(2, "Wert heute €", zahlfeld(`${p}${T}wert`, w.wert, "Wert heute in €")))}
      <h3>Vermietung</h3>${liste(w.mieten).length ? hin("Anstieg in % im Jahr; leer heißt wie die Inflation.") : ""}
      ${liste(w.mieten).map((m, k) => htmlEinnahme(`${p}${T}mieten`, m, k, f, "miete")).join("")}
      ${dazu(`${p}${T}mieten`, "Miete hinzufügen", "einnahme")}
      <h3>Finanzierung</h3>
      ${liste(w.kredite).map((k, n) => htmlKredit(`${p}${T}kredite`, k, n, "posten")).join("")}
      ${dazu(`${p}${T}kredite`, "Kredit hinzufügen", "kredit")}
      <h3>Verkauf, falls geplant</h3>
      ${zeile(datum("Im Monat", `${p}${T}verkauf`, w.verkauf, "Verkauf", { alter: true }), zelle(2, "Kosten und Steuern %", zahlfeld(`${p}${T}kosten`, w.kosten, "Kosten und Steuern beim Verkauf in Prozent", "0")))}
      ${htmlZiele(p, w, "Der Erlös nach Tilgung fließt in")}</div>`;
  }).join("")}`, dazu("immobilien", "Immobilie hinzufügen", "immobilie"));

  // ---- Banken (Konten und Depots)
  const titel = new Map();
  for (const d of stand.depots ?? []) for (const pos of d.positionen ?? []) if (!titel.has(pos.isin)) titel.set(pos.isin, pos.name);
  const papiere = [...titel].map(([isin, name]) => `<label class="zeile mitte"><span class="b2 textzelle"><span>${esc(name)}</span><span class="hin">${esc(isin)}</span></span><span class="f b2">${wahl(`klassen${T}${isin}`, f.klassen[isin] ?? KLASSEN[0], KLASSEN_WAHL, `Assetklasse für ${name}`)}</span></label>`).join("");
  // Konten aus dem Bank-Hub: Schalter „zählt zum Vermögen“; ohne eigene Wahl gilt die Vorbelegung (Konten, die Tragweite schon kennt)
  const hub = info.hub ?? {}, bh = f.bankhub ?? {}, hubListe = hub.konten ?? [];
  const merke = (felder) => felder.map(([pfad, wert]) => verdeckt(pfad, wert)).join(""); // ohne geladenen Hub bleibt die gespeicherte Wahl erhalten
  const hubGemerkt = merke([[`bankhub${T}eigen`, bh.eigen ?? ""], ...Object.entries(bh.konten ?? {}).map(([id, v]) => [`bankhub${T}konten${T}${id}`, v])]);
  // Buchungen, die keine Entnahme sind (Kennungen des Bank-Hubs); die Prüfung fügt hier hinzu oder nimmt weg
  const ausnahmen = `<div data-ausnahmen>${merke(Object.entries(bh.aus ?? {}).filter(([, v]) => v === "ja").map(([id, v]) => [`bankhub${T}aus${T}${id}`, v]))}</div>`;
  let hubTeil, pruefTeil;
  if (!hubListe.length) {
    const text = hub.fehler ?? (hub.eingerichtet === false ? "Der Bank-Hub ist noch nicht eingerichtet." : "Die Konten aus dem Bank-Hub werden geladen …");
    hubTeil = abschnitt("Bank-Hub", `<p class="klein">${esc(text)}</p>${hubGemerkt}`);
    pruefTeil = merke([[`bankhub${T}von`, bh.von ?? ""], [`bankhub${T}an`, bh.an ?? ""]]) + ausnahmen;
  } else {
    const vor = new Set(hub.vorschlag ?? []), zu = hub.zuordnung ?? new Map();
    const wert = (id) => (bh.eigen === "ja" ? bh.konten?.[id] ?? "nein" : vor.has(id) ? "ja" : "nein");
    const zeilen = hubListe.map((h) => {
      const m = zu.get(h.id) ?? {}, name = f.namen?.[schluesselKonto(h)] || m.konto?.name || h.name;
      const herkunft = m.konto ? "bisher vom Surface" : m.mehrdeutig ? "Endziffern doppelt, zählt zusätzlich" : "neu";
      const zusatz = [h.bank, h.nr, h.saldo !== null ? eur(h.saldo) : "", herkunft].filter(Boolean).join(", ");
      return `<label class="zeile mitte"><span class="b2 textzelle"><span>${esc(name)}</span><span class="hin">${esc(zusatz)}</span></span><span class="f b2">${wahl(`bankhub${T}konten${T}${h.id}`, wert(h.id), [["ja", "zählt mit"], ["nein", "zählt nicht"]], `${name}: zählt zum Vermögen`)}</span></label>`;
    }).join("");
    const neuester = hubListe.map((h) => h.saldoDatum).filter(Boolean).sort().pop(), gueltig = hubListe.map((h) => h.gueltigBis).filter(Boolean).sort()[0];
    const stand_ = [neuester ? `Kontostände vom ${zeitpunkt(neuester.replace(" ", "T"))}` : "", gueltig ? `Freigaben gültig bis ${tagText(gueltig)}` : ""].filter(Boolean).join(". ");
    hubTeil = abschnitt("Bank-Hub", `${hub.fehler ? `<p class="hinweis">${esc(hub.fehler)} Es gelten die zuletzt geladenen Konten.</p>` : ""}${stand_ ? `<p class="klein">${esc(stand_)}.</p>` : ""}
      ${kasten(`${verdeckt(`bankhub${T}eigen`, bh.eigen ?? "")}${zeilen}`)}
      ${hin("Gewählte Konten zählen zum Vermögen. Ihr Kontostand kommt aus dem Bank-Hub, wenn er neuer ist als der vom Surface. Depots und Konten ohne Freigabe im Bank-Hub kommen weiter vom Surface.")}`);
    const kontoWahl = [["", "häufigster Weg"], ...hubListe.map((h) => [h.id, `${h.bank} ${h.nr}`])];
    pruefTeil = abschnitt("Entnahmen prüfen", `${hin("Woher die Entnahmen dieses Jahres kommen und wohin sie gehen. Die Umsätze werden nur auf diesem Gerät gelesen und nicht gespeichert.")}
      ${kasten(`${zeile(zelle(4, "Entnahmen kommen von", wahl(`bankhub${T}von`, bh.von ?? "", kontoWahl, "Konto, von dem die Entnahmen kommen")))}
        ${zeile(zelle(4, "und gehen an", wahl(`bankhub${T}an`, bh.an ?? "", kontoWahl, "Konto, auf das die Entnahmen gehen")))}
        <button class="knopf zweit schmal" type="button" data-akt="entnahmen-pruefen">Umsätze ${jahrHeute} prüfen</button>`)}
      ${ausnahmen}<div data-pruefung aria-live="polite"></div>`);
  }
  // Eigene Namen: alle Konten vom Surface und alle neuen aus dem Bank-Hub, gewählt oder nicht (damit kein Name verloren geht)
  const bekannteNr = new Set((stand.konten ?? []).map((k) => k.nr));
  const alleKonten = [...(stand.konten ?? []), ...hubListe.filter((h) => !bekannteNr.has(h.nr))];
  const namen = [...(stand.depots ?? []).map((d) => [schluesselDepot(d), d.name, "Depot"]), ...alleKonten.map((k) => [schluesselKonto(k), k.name, [k.bank, k.nr].filter(Boolean).join(", ")])]
    .map(([key, name, zusatz]) => `<label class="zeile mitte"><span class="b2 textzelle"><span>${esc(name)}</span><span class="hin">${esc(zusatz)}</span></span><span class="f b2">${eingabe(`namen${T}${key}`, f.namen[key], { ph: "eigener Name", name: `Eigener Name für ${name}` })}</span></label>`).join("");
  const konten = `${hubTeil}${pruefTeil}${abschnitt("Eigene Namen", kasten(namen))}${papiere ? abschnitt("Assetklasse je Wertpapier", kasten(papiere)) : ""}`;

  // ---- Sonstige Werte
  const wertKarten = liste(f.werte).map((w, i) => {
    const p = `werte${T}${i}`;
    return `<div class="karte" data-wert="${esc(p)}"${kk(p)}>${verdeckt(`${p}${T}id`, w.id)}${kkopf("Wert", "werte", i, "Wert")}
      ${zeile(zelle(2, "Name", eingabe(`${p}${T}name`, w.name, { ph: "z. B. Beteiligung", name: "Name des Werts" })), zelle(2, "Wert heute €", zahlfeld(`${p}${T}wert`, w.wert, "Wert in €")))}
      ${zeile(zelle(2, "Assetklasse", wahl(`${p}${T}klasse`, w.klasse ?? "Sonstiges", WERT_KLASSEN, "Assetklasse")), zelle(2, "Laufend entnehmbar", wahl(`${p}${T}liquide`, w.liquide ?? "nein", [["nein", "nein"], ["ja", "ja, wie ein Depot"]], "Ob aus dem Wert laufend entnommen werden kann")))}
      ${mitPerson ? zeile(zelle(2, "Zuordnung", wahl(`${p}${T}person`, w.person ?? "", personWahl(f), "Zuordnung des Werts"))) : verdeckt(`${p}${T}person`, w.person ?? "")}
      <div data-verkauf-teil${w.liquide === "ja" ? " hidden" : ""}>
        ${zeile(datum("Verkauf", `${p}${T}verkauf`, w.verkauf, "Verkauf", { alter: true, personFeld: `${p}${T}person` }), zelle(2, "Kosten und Steuern %", zahlfeld(`${p}${T}kosten`, w.kosten, "Kosten und Steuern beim Verkauf in Prozent", "0")))}
        ${htmlZiele(p, w, "Der Erlös fließt in")}</div></div>`;
  }).join("");
  const kreditKarten = liste(f.kredite).map((k, i) => htmlKredit("kredite", k, i, "karte", immoWahl,
    mitPerson ? zeile(zelle(2, "Zuordnung", wahl(`kredite${T}${i}${T}person`, k.person ?? "", personWahl(f), "Zuordnung des Kredits"))) : verdeckt(`kredite${T}${i}${T}person`, k.person ?? ""), kk(`kredite${T}${i}`))).join("");
  const werte = mitUebersicht("werte",
    htmlUebersicht(f, "werte", liste(f.werte).map((w, i) => ({ pfad: `werte${T}${i}`, name: w.name, betrag: leseZahl(w.wert), laeuft: true, endet: false, person: w.person,
        notiz: [KURZ(w.klasse ?? "Sonstiges"), w.liquide === "ja" ? "laufend entnehmbar" : mon(w.verkauf) ? `Verkauf ${mon(w.verkauf)}` : ""].filter(Boolean).join(", ") })),
      liste(f.kredite).map((k, i) => ({ pfad: `kredite${T}${i}`, name: k.name, betrag: leseZahl(k.heute),
        notiz: [leseZahl(k.rate) ? `Rate ${eur(leseZahl(k.rate))}` : "", mon(k.ende) ? `endet ${mon(k.ende)}` : "", mitPerson ? personName(f, k.person) : ""].filter(Boolean).join(", ") })),
      { leerText: "Noch keine weiteren Werte eingetragen.", einmalTitel: "Kredite ohne Immobilie", einmalNotiz: "Restschuld", je: "" }),
    `${wertKarten}${kreditKarten}`,
    `<div class="zeile">${dazu("werte", "Wert", "wert").replace("schmal", "schmal b2")}${dazu("kredite", "Kredit", "kredit").replace("schmal", "schmal b2")}</div>`);

  // ---- Annahmen
  const klassenZeile = (name, hinweis, rendite, schwankung) => `<div class="zeile mitte"><span class="b2 textzelle"><span>${esc(name)}</span>${hinweis ? `<span class="hin">${esc(hinweis)}</span>` : ""}</span><span class="f b1">${rendite}</span><span class="f b1">${schwankung}</span></div>`;
  const empf = (n) => `Empfehlung ${zeigeProzent(n)}\u00a0%`;
  const annahmen = `${abschnitt("Rendite und Schwankung", kasten(`${hin("Je Assetklasse in % pro Jahr, nach Kosten. „Allgemein“ gilt, wo keine Rendite steht. Schwankung in Prozentpunkten; leer heißt Vorgabe.")}
      <div class="zeile spalten" aria-hidden="true"><span class="b2"></span><span class="b1 bez">Rendite</span><span class="b1 bez">Schwankung</span></div>
      ${klassenZeile("Allgemein", empf(EMPFEHLUNG.renditeAllgemein), zahlfeld("renditeAllgemein", f.renditeAllgemein, "Rendite allgemein in Prozent"), "")}
      ${RENDITE_FELDER.map(([k, name]) => klassenZeile(KURZ(name), empf(EMPFEHLUNG.renditen[k]), zahlfeld(`renditen${T}${k}`, f.renditen[k], `Rendite ${name} in Prozent`, f.renditeAllgemein), zahlfeld(`schwankungen${T}${k}`, f.schwankungen?.[k], `Schwankung ${name} in Prozentpunkten`, zeigeProzent(SCHWANKUNG[k])))).join("")}
      <button class="knopf zweit schmal" type="button" data-akt="empfehlungen">Empfehlungen eintragen</button>`))}
    ${abschnitt("Inflation und Steuern", kasten(`${zeile(zelle(2, "Inflation % im Jahr", zahlfeld("inflation", f.inflation, "Inflation in Prozent im Jahr", "ohne")), zelle(2, "Steuern auf Erträge %", zahlfeld("steuer", f.steuer, "Steuern auf Erträge der Depots und Konten in Prozent", "ohne")))}
      ${hin(`${empf(EMPFEHLUNG.inflation).replace("Empfehlung", "Empfehlung Inflation")}. Steuern gelten für Erträge der Depots und Konten.`)}`))}
    ${abschnitt("Entnahmen", kasten(`${zeile(zelle(4, "Reihenfolge der Entnahme", wahl("reihenfolge", f.reihenfolge, [["konten_zuerst", "zuerst Konten, dann anteilig"], ["anteilig", "anteilig aus allen Klassen"]], "Reihenfolge der Entnahmen")))}
      ${zeile(zelle(4, "Zählweise der Ist-Entnahmen", wahl("istRechnung", f.istRechnung, [["brutto", "brutto: alle Abflüsse"], ["netto", "netto: abzüglich Zuflüsse"]], "Zählweise der Ist-Entnahmen")))}
      <h3>Einmalige Korrektur der Vergangenheit</h3>
      ${zeile(zelle(2, "von, Tag", eingabe(`korrektur${T}ab`, f.korrektur.ab, { ph: "TT.MM.JJJJ", name: "Korrektur von", gross: false })), zelle(2, "bis, Tag", eingabe(`korrektur${T}bis`, f.korrektur.bis, { ph: "TT.MM.JJJJ", name: "Korrektur bis", gross: false })))}
      ${zeile(zelle(2, "Entnahmen darin €", zahlfeld(`korrektur${T}betrag`, f.korrektur.betrag, "Entnahmen im Zeitraum in €")))}`))}`;

  // ---- Ziele
  const stufen = liste(f.phasen).map((x, i) => `<div class="karte">${kkopf(`Stufe ${i + 1}`, "phasen", i, "Stufe")}
      ${zeile(zelle(2, "Zum Leben € im Monat", zahlfeld(`phasen${T}${i}${T}betrag`, x.betrag, "Zum Leben in € im Monat")), datum("Gilt ab", `phasen${T}${i}${T}ab`, x.ab, "Gilt ab", { alter: true }))}</div>`).join("");
  const ziele = `${info.umgestellt === "bedarf" ? `<p class="hinweis">Neu: Hier steht nur noch, was ihr über die fixen Ausgaben hinaus zum Leben wollt. Euer bisheriger Betrag ist um die festen Ausgaben und Versicherungsbeiträge gekürzt. Bitte prüfen und speichern.</p>` : ""}
    ${abschnitt("Übersicht", `<div class="karte" data-ziel-uebersicht aria-live="polite"></div>`)}
    ${abschnitt("Zum Leben", `${hin("Was ihr im Monat über die fixen Ausgaben hinaus ausgeben wollt, in heutiger Kaufkraft. Mehrere Stufen, wenn sich der Betrag ändern soll; eine Stufe ohne Monat gilt ab sofort.")}${stufen}${dazu("phasen", "Stufe hinzufügen", "phase")}`)}`;

  return `<form class="einst" data-form="einstellungen" novalidate>
    ${teil("haushalt", "Haushalt", "", haushalt)}
    ${teil("einkuenfte", "Einkünfte", offenThema === "einkuenfte" ? "" : "Netto im Monat, ohne Renten. Mieten stehen bei ihrer Immobilie. Antippen zeigt die Einträge.", einkuenfte)}
    ${teil("ausgaben", "Ausgaben", offenThema === "ausgaben" ? "" : "Im Monat, ohne Kreditraten und Versicherungsbeiträge. Antippen zeigt die Einträge.", ausgaben)}
    ${teil("versicherungen", "Versicherungen", offenThema === "versicherungen" ? "" : "Beiträge im Monat, und was ein Vertrag später auszahlt oder als Rente bringt. Antippen zeigt die Einträge.", versicherungen)}
    ${teil("immobilien", "Immobilien", offenThema === "immobilien" ? "Beim Verkauf endet die Miete, die Kredite werden aus dem Erlös getilgt." : "Wert, Mieteinnahme und Darlehen je Immobilie. Antippen öffnet die Eingabe.", immobilien)}
    ${teil("renten", "Renten", offenThema === "renten" ? "" : "Netto im Monat, auch was erst später beginnt. Renten aus Versicherungen stehen mit dabei und werden dort geändert. Antippen zeigt die Einträge.", renten)}
    ${teil("konten", "Banken", "Konten und Depots. Kontostände kommen täglich aus dem Bank-Hub, Depots und Konten ohne Freigabe dort vom Surface.", konten)}
    ${teil("werte", "Sonstige Werte", offenThema === "werte" ? "" : "Werte außerhalb von Konten, Depots und Immobilien, und Kredite ohne Immobilie. Antippen zeigt die Einträge.", werte)}
    ${teil("annahmen", "Annahmen", "", annahmen)}
    ${teil("ziele", "Ziele", "", ziele)}
    </form>
    <div data-thema-inhalt="haushalt"${thema === "haushalt" ? "" : " hidden"}>${htmlGeraet(info)}</div>`;
}

/**
 * Abhängige Anzeigen im Formular, nach dem Zeichnen und bei jeder Eingabe:
 *  – Kredit: Zins, Tilgung und Ablösung gibt es nur bei „Anschlussfinanzierung“; darunter die Rate, die sich ergibt.
 *  – Versicherung: die Felder zur Auszahlung gibt es nur bei der Art „mit Auszahlung“; die Kredite zur Tilgung stehen
 *    nach zeitlicher Nähe zur Auszahlung; Zins und Tilgung der Zwischenfinanzierung nur, wenn die Auszahlung nach dem
 *    Vertragsende des Kredits kommt. Am Kredit steht, welche Versicherung ihn tilgt.
 *  – Wert: Verkauf, Kosten und Ziele nur, wenn er nicht laufend entnehmbar ist.
 *  – Alter neben einem Monat; leere Auswahlfelder in blasser Schrift.
 * gewechselt: das Feld, das eben geändert wurde (beim Wechsel einer Auswahl werden abhängige Felder geleert).
 */
/** Renditen eines Vertrags in seine Karte schreiben (nur in der Eingabe, nicht in der Übersicht). */
function zeigeRendite(ziel, v, vergleich, nurRente = false) {
  if (!ziel) return;
  const r = vertragsRenditen(v), pz = (x) => (x === null ? "nicht bestimmbar" : `${new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(x * 100)} %`);
  const zeile_ = (text, wert, klasse = "") => { const p = document.createElement("p"); p.className = `rz ${klasse}`.trim(); const a = document.createElement("span"), b = document.createElement("b"); a.textContent = text; b.textContent = wert; p.append(a, b); return p; };
  const satz = (text) => { const p = document.createElement("p"); p.className = "hin"; p.textContent = text; return p; };
  const teile = [];
  if (r.bisher) {
    teile.push(zeile_(`Bisher, ${zeigeMonat(r.bisher.von)} bis ${zeigeMonat(r.bisher.bis)}`, pz(r.bisher.rendite), "rk"));
    teile.push(satz(`${eur(r.bisher.eingezahlt)} eingezahlt${r.dynamik ? `, Beitrag bei Beginn rund ${eur(r.bisher.startBeitrag)}` : ""}, Rückkaufswert ${eur(v.rueckkauf)}.`));
  }
  if (r.kuenftig) {
    const NAME = { kapitalGarantie: "Auszahlung garantiert", kapital: "Auszahlung erwartet", renteGarantie: "Rente garantiert", rente: "Rente erwartet" };
    const p = document.createElement("p"); p.className = "rz rk"; p.textContent = `Künftig, ${zeigeMonat(r.kuenftig.ab)} bis ${zeigeMonat(r.kuenftig.ablauf)}`; teile.push(p);
    teile.push(satz(`Einsatz ${eur(r.kuenftig.einsatz)}: Rückkaufswert ${eur(v.rueckkauf)}${r.kuenftig.beitraege > 0 ? ` und ${eur(r.kuenftig.beitraege)} Beiträge` : ""}.`));
    for (const f of r.kuenftig.faelle) teile.push(zeile_(f.bis ? `${NAME[f.art]}, ${eur(f.betrag)} im Monat bis ${zeigeMonat(f.bis)}` : `${NAME[f.art]}, ${eur(f.betrag)}`, pz(f.rendite)));
    if (!r.kuenftig.faelle.length) teile.push(satz(nurRente ? "Erwartete oder garantierte Rente eintragen." : "Erwartete oder garantierte Auszahlung eintragen."));
  }
  if (!r.bisher && !r.kuenftig) {
    const fehlt = [v.rueckkauf === null ? "Rückkaufswert" : "", v.ablauf ? "" : nurRente ? "Rentenbeginn" : "Monat der Auszahlung", v.beginn ? "" : "Vertragsbeginn (für die bisherige Rendite)"].filter(Boolean);
    teile.push(satz(fehlt.length ? `Für die Rendite fehlt noch: ${fehlt.join(", ")}.` : nurRente ? "Die Rente läuft schon; eine künftige Rendite gibt es nicht mehr." : "Die Auszahlung liegt nicht nach dem Stand des Rückkaufswerts."));
  } else {
    if (vergleich !== null) teile.push(zeile_("Zum Vergleich: Rendite laut Annahmen", pz(vergleich / 100), "rv"));
    const k = v.kosten ?? 0, renten = r.kuenftig?.faelle.some((f) => f.bis);
    teile.push(satz(`Im Jahr, ${r.dynamik ? `mit ${zeigeProzent(r.dynamik)} % Dynamik` : v.dynamik > 0 ? "ohne Dynamik gerechnet (dafür fehlt der Vertragsbeginn)" : "bei gleichbleibendem Beitrag"}. ${k > 0 ? `Auszahlung nach ${zeigeProzent(k)} % Kosten und Steuern` : nurRente ? "Vor Steuern" : "Ohne Steuern"}${renten ? `${k > 0 ? ", Renten vor Steuern" : ""}; die Rente läuft bis zum Ende der Rechnung` : ""}.${r.bisher ? "" : " Für die bisherige Rendite fehlen Vertragsbeginn oder Beitrag."}`));
  }
  ziel.replaceChildren(...teile);
}

export function zeigeAbhaengiges(root, gewechselt = null) {
  const q = (art, pfad) => root.querySelector(`[data-${art}="${CSS.escape(pfad)}"]`);
  const el = (pfad) => q("f", pfad);
  /** Wert eines Felds; bei Monat und Jahr "JJJJ-MM", solange eines der beiden gewählt ist. */
  const wert = (pfad) => { const e = el(pfad); if (e) return e.value; const m = q("fm", pfad), j = q("fj", pfad); return m && j && (m.value || j.value) ? `${j.value}-${m.value}` : ""; };
  const leere = (pfad) => { const e = el(pfad); if (e) { e.value = ""; return; } for (const x of [q("fm", pfad), q("fj", pfad)]) if (x) x.value = ""; };
  // Monat und Jahr: wird eines der beiden geleert, ist auch das andere leer
  if (gewechselt && gewechselt.value === "" && (gewechselt.dataset.fm !== undefined || gewechselt.dataset.fj !== undefined)) leere(gewechselt.dataset.fm ?? gewechselt.dataset.fj);

  const kredite = new Map(); // Kennung -> { name, ende, rest, an }
  for (const box of root.querySelectorAll("[data-kredit]")) {
    const p = box.dataset.kredit, an = wert(`${p}${T}amEnde`) === "anschluss", teil = box.querySelector("[data-anschluss]");
    kredite.set(wert(`${p}${T}id`), { name: wert(`${p}${T}name`).trim() || "Kredit", ende: leseMonat(wert(`${p}${T}ende`)), rest: leseZahl(wert(`${p}${T}restAmEnde`)), an });
    if (!an && gewechselt === el(`${p}${T}amEnde`)) for (const n of ["zins", "tilgung", "abloesung", "abloesungAus"]) leere(`${p}${T}${n}`);
    teil.hidden = !an;
    if (!an) continue;
    const rest = leseZahl(wert(`${p}${T}restAmEnde`)), zins = leseZahl(wert(`${p}${T}zins`)), tilgung = leseZahl(wert(`${p}${T}tilgung`) || "0"), ende = leseMonat(wert(`${p}${T}ende`));
    const a = rest !== null && zins !== null && tilgung !== null ? anschlussVon({ restAmEnde: rest, anschluss: { zins, tilgung } }) : null;
    // mit Ablösetermin: was dann noch offen ist (Raten laufen vom Monat nach dem Vertragsende bis zum Monat vor der Ablösung)
    const abl = leseMonat(wert(`${p}${T}abloesung`)), monate = ende && abl ? monatNr(abl) - monatNr(ende) : 0;
    const offen = a !== null && monate > 0 ? folgeRest({ restAmEnde: rest, anschluss: { zins, tilgung } }, monate - 1) : null;
    const dauer = a === null ? "" : offen !== null ? (offen > 0 ? `Ablösung ${zeigeMonat(abl)} mit rund ${eur(offen)}` : `bis zur Ablösung ${zeigeMonat(abl)} schon getilgt`)
      : a.monate === Infinity ? "wird nicht getilgt" : a.monate < 24 ? `getilgt nach ${a.monate} Monaten` : `getilgt nach rund ${Math.round(a.monate / 12)} Jahren`;
    teil.querySelector("[data-anschluss-hinweis]").textContent = a === null
      ? "Restschuld am Vertragsende, Zins und Tilgung eintragen: Daraus ergibt sich die neue Rate."
      : `Neuer Kredit über ${eur(rest)}${ende ? ` nach dem Vertragsende ${zeigeMonat(ende)}` : ""}: Rate ${eur(a.rate)} im Monat, ${dauer}.`;
  }
  const tilger = new Map(); // Kennung des Kredits -> Versicherungen, die ihn tilgen
  for (const box of root.querySelectorAll("[data-versicherung]")) {
    const p = box.dataset.versicherung, artV = wert(`${p}${T}art`), rente = artV === "rente", mit = artV === "auszahlung", ganz = box.querySelector("[data-auszahlung-teil]"), teil = box.querySelector("[data-zwischen]"), hinweis = box.querySelector("[data-zwischen-hinweis]");
    if (!mit && !rente && gewechselt === el(`${p}${T}art`)) { // „nur Beitrag“ gewählt: Auszahlung, Rente und Eckdaten des Vertrags entfallen (zwischen Auszahlen und Verrenten bleibt alles stehen)
      for (const n of ["auszahlung", "garantie", "kosten", "tilgt", "zins", "tilgung", "verkauf", "wert", "vBeginn", "vStand", "rente", "renteGarantie", "dynamik", "ausgesetzt"]) leere(`${p}${T}${n}`);
      for (const x of ganz.querySelectorAll(`[data-f^="${CSS.escape(`${p}${T}ziele${T}`)}"]`)) x.value = "";
    }
    ganz.hidden = !mit && !rente;
    for (const x of ganz.querySelectorAll("[data-nur-auszahlung]")) x.hidden = !mit;
    if (!mit && !rente) continue;
    ganz.querySelector("[data-ablauf-titel]").textContent = rente ? "Rente" : "Auszahlung";
    q("fm", `${p}${T}verkauf`).closest(".f").querySelector(".bez > span").textContent = rente ? "Rentenbeginn" : "Im Monat";
    ganz.querySelector("[data-rente-hinweis]").textContent = rente ? "Im Monat. Der Plan rechnet ab dem Rentenbeginn mit der erwarteten Rente, ohne Steigerung." : "Im Monat, falls der Vertrag statt der Auszahlung eine Rente bietet. Hier nur für die Rendite.";
    ganz.querySelector("[data-wert-hinweis]").textContent = rente ? "Nur für die Rendite. Im Plan zählt ein Vertrag, der verrentet wird, nicht zum Vermögen." : "Der Rückkaufswert zählt im Plan als heutiger Wert des Vertrags.";
    if (rente) {
      zeigeRendite(box.querySelector("[data-rendite]"), { heute: tagHeute, beginn: leseMonat(wert(`${p}${T}vBeginn`), 1950), stand: leseMonat(wert(`${p}${T}vStand`)), rueckkauf: leseZahl(wert(`${p}${T}wert`)), beitrag: leseZahl(wert(`${p}${T}beitrag`)),
        beitragBis: leseMonat(wert(`${p}${T}beitragBis`)), ablauf: leseMonat(wert(`${p}${T}verkauf`)), rente: leseZahl(wert(`${p}${T}rente`)), renteGarantie: leseZahl(wert(`${p}${T}renteGarantie`)), renteBis: leseMonat(wert("ende")),
        // zum Vergleich auch die Auszahlung, falls sie für die andere Wahl eingetragen ist
        kapital: leseZahl(wert(`${p}${T}auszahlung`)), kapitalGarantie: leseZahl(wert(`${p}${T}garantie`)), kosten: leseZahl(wert(`${p}${T}kosten`)), dynamik: leseZahl(wert(`${p}${T}dynamik`)), ausgesetzt: wert(`${p}${T}ausgesetzt`).split(/[\s,;]+/).filter((t) => /^\d{4}$/.test(t)).map(Number) }, leseZahl(wert("renditeAllgemein")), true);
      continue;
    }
    const am = leseMonat(wert(`${p}${T}verkauf`)), wahlKredit = el(`${p}${T}tilgt`);
    zeigeRendite(box.querySelector("[data-rendite]"), {
      heute: tagHeute, beginn: leseMonat(wert(`${p}${T}vBeginn`), 1950), stand: leseMonat(wert(`${p}${T}vStand`)), rueckkauf: leseZahl(wert(`${p}${T}wert`)), beitrag: leseZahl(wert(`${p}${T}beitrag`)),
      beitragBis: leseMonat(wert(`${p}${T}beitragBis`)), ablauf: am, kapital: leseZahl(wert(`${p}${T}auszahlung`)), kapitalGarantie: leseZahl(wert(`${p}${T}garantie`)), rente: leseZahl(wert(`${p}${T}rente`)),
      renteGarantie: leseZahl(wert(`${p}${T}renteGarantie`)), renteBis: leseMonat(wert("ende")), kosten: leseZahl(wert(`${p}${T}kosten`)), dynamik: leseZahl(wert(`${p}${T}dynamik`)), ausgesetzt: wert(`${p}${T}ausgesetzt`).split(/[\s,;]+/).filter((t) => /^\d{4}$/.test(t)).map(Number) }, leseZahl(wert("renditeAllgemein")));
    // Kredite zur Auswahl: mit Vertragsende und Abstand zur Auszahlung, der zeitlich nächste zuerst
    const gewaehlt = wahlKredit.value, nah = (k) => (k.ende && am ? Math.abs(monatNr(k.ende) - monatNr(am)) : Infinity);
    const abstand = (k) => { if (!k.ende || !am) return ""; const d = monatNr(am) - monatNr(k.ende); return d === 0 ? ", im selben Monat" : `, ${Math.abs(d)} Mon. ${d > 0 ? "vor" : "nach"} der Auszahlung`; };
    const zurWahl = [...kredite].filter(([id]) => id).sort((a, b) => nah(a[1]) - nah(b[1]) || String(a[1].ende ?? "9").localeCompare(String(b[1].ende ?? "9")));
    wahlKredit.replaceChildren(new Option("keinen", ""), ...zurWahl.map(([id, k]) => new Option(`${k.name}${k.ende ? `: endet ${zeigeMonat(k.ende)}${abstand(k)}` : ""}`, id)));
    wahlKredit.value = zurWahl.some(([id]) => id === gewaehlt) ? gewaehlt : "";
    const k = kredite.get(wahlKredit.value);
    if (k) tilger.set(wahlKredit.value, [...(tilger.get(wahlKredit.value) ?? []), { name: wert(`${p}${T}name`).trim() || "Versicherung", am }]);
    const spaeter = Boolean(k && k.ende && am && am > k.ende), fragen = spaeter && !k.an;
    if (!fragen && (gewechselt === wahlKredit || gewechselt?.dataset.fm === `${p}${T}verkauf` || gewechselt?.dataset.fj === `${p}${T}verkauf`)) for (const n of ["zins", "tilgung"]) leere(`${p}${T}${n}`);
    teil.hidden = !fragen;
    hinweis.hidden = !k;
    if (!k) { hinweis.textContent = ""; continue; }
    if (!k.ende || !am) { hinweis.textContent = "Vertragsende des Kredits und Monat der Auszahlung eintragen."; continue; }
    if (!spaeter) { hinweis.textContent = am < k.ende ? `Die Auszahlung kommt vor dem Vertragsende von „${k.name}“ (${zeigeMonat(k.ende)}): Sie fließt in die Ziele, der Kredit wird am Vertragsende getilgt.` : `„${k.name}“ wird im selben Monat aus der Auszahlung getilgt.`; continue; }
    const zins = leseZahl(wert(`${p}${T}zins`)), tilgung = leseZahl(wert(`${p}${T}tilgung`) || "0");
    const a = !k.an && k.rest !== null && zins !== null && tilgung !== null ? anschlussVon({ restAmEnde: k.rest, anschluss: { zins, tilgung } }) : null;
    const dauer = monatNr(am) - monatNr(k.ende);
    hinweis.textContent = `„${k.name}“ endet ${zeigeMonat(k.ende)}, die Auszahlung kommt ${zeigeMonat(am)}: ${dauer} ${dauer === 1 ? "Monat" : "Monate"} Zwischenfinanzierung`
      + (k.an ? " zu den Bedingungen der Anschlussfinanzierung am Kredit." : a === null ? ". Bitte Zins und Tilgung eintragen." : `, Rate ${eur(a.rate)} im Monat.`);
  }
  // am Kredit steht, welche Versicherung ihn tilgt
  for (const box of root.querySelectorAll("[data-kredit]")) {
    const durch = tilger.get(wert(`${box.dataset.kredit}${T}id`)) ?? [], merk = box.querySelector("[data-tilgt-durch]");
    merk.hidden = durch.length === 0;
    merk.textContent = durch.length ? `Wird getilgt aus der Versicherung ${durch.map((v) => `„${v.name}“${v.am ? ` (Auszahlung ${zeigeMonat(v.am)})` : ""}`).join(" und ")}. Einstellen unter „Versicherungen“.` : "";
  }
  for (const box of root.querySelectorAll("[data-wert]")) {
    const p = box.dataset.wert, laufend = wert(`${p}${T}liquide`) === "ja", teil = box.querySelector("[data-verkauf-teil]");
    if (laufend && gewechselt === el(`${p}${T}liquide`)) { leere(`${p}${T}verkauf`); leere(`${p}${T}kosten`); for (const x of teil.querySelectorAll(`[data-f^="${CSS.escape(`${p}${T}ziele${T}`)}"]`)) x.value = ""; }
    teil.hidden = laufend;
  }
  for (const span of root.querySelectorAll("[data-alter-zu]")) {
    const nr = span.dataset.personFeld ? wert(span.dataset.personFeld) : "0";
    const geburt = leseMonat(wert(`personen${T}${nr === "" ? "0" : nr}${T}geburt`), 1900), a = alterIn(geburt, leseMonat(wert(span.dataset.alterZu)));
    span.textContent = a === null || a < 0 ? "" : `Alter ${a}`;
  }
  for (const s of root.querySelectorAll("select.ein[data-platzhalter]")) s.classList.toggle("leer", s.value === "");
}

/** Liest alle Felder in die Formularstruktur (Texte, wie sie dastehen). Listen werden zu Feldern (Arrays). */
export function leseForm(root) {
  const f = { personen: [], phasen: [], einnahmen: [], renten: [], ausgaben: [], versicherungen: [], einmal: [], kredite: [], immobilien: [], werte: [], renditen: {}, schwankungen: {}, korrektur: {}, klassen: {}, namen: {} };
  const setze = (pfad, wert) => {
    const teile = pfad.split(T);
    let o = f;
    for (let i = 0; i < teile.length - 1; i++) {
      const k = /^\d+$/.test(teile[i]) ? Number(teile[i]) : teile[i];
      if (o[k] === undefined) o[k] = /^\d+$/.test(teile[i + 1]) ? [] : {};
      o = o[k];
    }
    o[teile[teile.length - 1]] = wert;
  };
  for (const el of root.querySelectorAll("[data-f]")) setze(el.dataset.f, el.value);
  // Monat und Jahr: zwei Auswahlfelder je Angabe; unvollständig bleibt als "JJJJ-" oder "-MM" stehen und fällt bei der Prüfung auf
  const paare = new Map();
  for (const el of root.querySelectorAll("[data-fm], [data-fj]")) {
    const pfad = el.dataset.fm ?? el.dataset.fj, x = paare.get(pfad) ?? { m: "", j: "" };
    if (el.dataset.fm !== undefined) x.m = el.value; else x.j = el.value;
    paare.set(pfad, x);
  }
  for (const [pfad, x] of paare) setze(pfad, x.m || x.j ? `${x.j}-${x.m}` : "");
  const dicht = (x) => { if (Array.isArray(x)) return x.filter((y) => y !== undefined && y !== null).map(dicht); if (x && typeof x === "object") { for (const k of Object.keys(x)) x[k] = dicht(x[k]); } return x; };
  return dicht(f);
}

/** Liste im Formular zu einem Pfad wie "immobilien|0|kredite" (legt sie an, wenn sie fehlt). */
export function listeImForm(f, pfad) {
  const teile = pfad.split(T);
  let o = f;
  for (let i = 0; i < teile.length; i++) {
    const k = /^\d+$/.test(teile[i]) ? Number(teile[i]) : teile[i];
    if (o[k] === undefined || o[k] === null) o[k] = i === teile.length - 1 || /^\d+$/.test(teile[i + 1]) ? [] : {};
    o = o[k];
  }
  return o;
}

const kennung = (vorsatz) => vorsatz + Math.random().toString(36).slice(2, 8);
export const LEERE_ZEILE = {
  person: () => ({ name: "", geburt: "" }),
  phase: () => ({ ab: "", betrag: "" }),
  einnahme: () => ({ name: "", ab: "", bis: "", betrag: "", steigerung: "", person: "", objekt: "" }),
  ausgabe: () => ({ name: "", betrag: "", bis: "", person: "" }),
  versicherung: () => ({ id: "", art: "beitrag", person: "", name: "", beitrag: "", beitragBis: "", klasse: "Sonstiges", wert: "", verkauf: "", auszahlung: "", tilgt: "", zins: "", tilgung: "", kosten: "", ziele: [], vBeginn: "", vStand: "", garantie: "", rente: "", renteGarantie: "", dynamik: "", ausgesetzt: "" }), // wie leereVersicherung in lib/plan.js
  zufluss: () => ({ name: "", am: "", art: "zufluss", betrag: "", ziele: [], person: "" }),
  abfluss: () => ({ name: "", am: "", art: "abfluss", betrag: "", ziele: [], person: "" }),
  kredit: () => ({ id: kennung("k"), objekt: "", person: "", name: "", heute: "", ende: "", restAmEnde: "", rate: "", amEnde: "", zins: "", tilgung: "", abloesung: "", abloesungAus: "" }),
  immobilie: () => ({ id: kennung("w"), name: "", wert: "", verkauf: "", kosten: "", ziele: [], mieten: [], kredite: [] }),
  wert: () => ({ id: kennung("w"), person: "", name: "", klasse: "Sonstiges", wert: "", liquide: "nein", verkauf: "", kosten: "", ziele: [] }),
  ziel: () => ({ klasse: "", anteil: "" }),
};
