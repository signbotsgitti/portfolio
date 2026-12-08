// Portfolio – Einstellungen: Formular als HTML und Auslesen der Felder. Prüfen und Umrechnen: lib/plan.js.
// Aufbau des Bildschirms: oben der Bereich mit den Feldern des gewählten Themas (die Seite rollt), unten fest die zehn
// Themen als Kacheln in zwei Spalten und darunter, als Anker der Seite, Verwerfen und Speichern.
// Regeln für das Raster: höchstens zwei Felder nebeneinander, alle Felder gleich hoch, die Beschriftung steht in einer
// eigenen Zeile über dem Feld, Hinweise in einer eigenen Zeile darunter. Monat und Jahr sind zwei Auswahlfelder
// (die Monatsauswahl der Browser hält sich auf dem iPhone nicht an das Raster). Keine Karten in Karten.
// Die Felder bleiben beim Tippen unangetastet; gelesen wird immer das ganze Formular (leseForm).
import { KLASSEN, ZIEL_KLASSEN, quellKlassen, anschlussVon, folgeRest, monatNr } from "./lib/rechnung.js";
import { RENDITE_FELDER, EMPFEHLUNG, MAX_ZIELE, schluesselDepot, schluesselKonto, zeigeProzent, leseZahl, leseMonat, zeigeMonat, alterIn } from "./lib/plan.js";
import { eur } from "./lib/stand.js";
import { SCHWANKUNG } from "./lib/zufall.js";
import { esc, icon, KURZ } from "./ansichten.js";

const T = "|"; // Trenner im Feldpfad (Schlüssel dürfen Punkte und Doppelpunkte enthalten)
const liste = (x) => Object.values(x ?? {});
const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
let jahrHeute = new Date().getFullYear(); // Jahr der Bankdaten; setzt htmlEinstellungen

// ---------------------------------------------------------------- Bausteine
// Namen beginnen mit Großbuchstaben (Tastatur „Satzanfang groß“), Zahlen bekommen die Zifferntastatur mit Komma
const eingabe = (pfad, wert, { mode = "text", ph = "", name = "", gross = mode === "text" } = {}) =>
  `<input class="eingabe ein" type="text" inputmode="${mode}" data-f="${esc(pfad)}" value="${esc(wert ?? "")}" placeholder="${esc(ph)}" aria-label="${esc(name)}" autocomplete="off" autocorrect="off" autocapitalize="${gross ? "sentences" : "off"}" spellcheck="false">`;
const zahlfeld = (pfad, wert, name, ph = "") => eingabe(pfad, wert, { mode: "decimal", ph, name });
const verdeckt = (pfad, wert) => `<input type="hidden" data-f="${esc(pfad)}" value="${esc(wert ?? "")}">`;
const auswahl = (attribut, wert, optionen, name, platzhalter = false) =>
  `<select class="eingabe ein${platzhalter && (wert ?? "") === "" ? " leer" : ""}" ${attribut}${platzhalter ? " data-platzhalter" : ""} aria-label="${esc(name)}">${optionen.map(([v, t]) => `<option value="${esc(v)}"${v === wert ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
const wahl = (pfad, wert, optionen, name, platzhalter = false) => auswahl(`data-f="${esc(pfad)}"`, wert, optionen, name, platzhalter);
/** Monat und Jahr: zwei Auswahlfelder nebeneinander. Gelesen wird daraus "JJJJ-MM" (siehe leseForm). */
function monatJahr(pfad, wert, name, { von = jahrHeute - 1, bis = jahrHeute + 80 } = {}) {
  const [j = "", m = ""] = String(wert ?? "").split("-");
  const jahre = [];
  for (let y = von; y <= bis; y++) jahre.push(String(y));
  if (/^\d{4}$/.test(j) && !jahre.includes(j)) { jahre.push(j); jahre.sort(); }
  return `<div class="zeile zwei">${auswahl(`data-fm="${esc(pfad)}"`, m, [["", "Monat"], ...MONATE.map((t, i) => [String(i + 1).padStart(2, "0"), t])], `${name}, Monat`, true)}${auswahl(`data-fj="${esc(pfad)}"`, j, [["", "Jahr"], ...jahre.map((y) => [y, y])], `${name}, Jahr`, true)}</div>`;
}
/** Ein Feld mit Beschriftung darüber. */
const f1 = (bez, feld) => `<label class="f"><span class="bez">${bez}</span>${feld}</label>`;
/** Monat und Jahr mit Beschriftung; alter: rechts in der Zeile der Beschriftung steht das Alter (der Person im Feld personFeld, sonst der ersten). */
const fmj = (bez, pfad, wert, name, { alter = false, personFeld = null, ...bereich } = {}) =>
  `<div class="f"><span class="bez"><span>${bez}</span>${alter ? `<span class="alter" data-alter-zu="${esc(pfad)}"${personFeld ? ` data-person-feld="${esc(personFeld)}"` : ""}></span>` : ""}</span>${monatJahr(pfad, wert, name, bereich)}</div>`;
const zwei = (a, b) => `<div class="zeile zwei">${a}${b}</div>`;
const hin = (text) => `<p class="hin">${text}</p>`;
const kopf = (pfadListe, i, namensfeld, was) => `<div class="zeile kopf">${namensfeld}<button class="rund weg" type="button" data-akt="zeile-weg" data-pfad="${esc(pfadListe)}" data-i="${i}" aria-label="${esc(was)} entfernen">${icon("i-close")}</button></div>`;
const dazu = (pfad, text, art) => `<button class="knopf zweit schmal" type="button" data-akt="zeile-dazu" data-pfad="${esc(pfad)}" data-art="${art}">${icon("i-plus")}${text}</button>`;
/** Zeile aus Name, einem Zahlenfeld und Prozentzeichen (Renditen, Schwankungen). */
const prozentZeile = (name, hinweis, feld) => `<label class="zeile prozent"><span class="bez2">${esc(name)}${hinweis ? `<span class="hin">${esc(hinweis)}</span>` : ""}</span><span class="mit-einheit">${feld}<span>%</span></span></label>`;

const KLASSEN_WAHL = KLASSEN.map((k) => [k, k]);
const WERT_KLASSEN = KLASSEN.filter((k) => k !== "Immobilien").map((k) => [k, k]);
const ZIEL_WAHL = [["", "Ziel wählen"], ...ZIEL_KLASSEN.map((k) => [k, KURZ(k)])];
const AM_ENDE_WAHL = [["", "tilgen, Geld wie bei Entnahmen"], ...quellKlassen().map((k) => [`aus:${k}`, `tilgen, zuerst aus ${KURZ(k)}`]), ["anschluss", "Anschlussfinanzierung"]];
const ABLOESE_WAHL = [["", "Geld wie bei Entnahmen"], ...quellKlassen().map((k) => [k, `zuerst aus ${KURZ(k)}`])];
const empfehlung = (n) => `Empfehlung ${zeigeProzent(n)} %`;

/** Themen der Einstellungen, in der Reihenfolge der Kacheln (zeilenweise, zwei Spalten). */
export const THEMEN = [
  { id: "haushalt", name: "Haushalt" }, { id: "einkuenfte", name: "Einkünfte" },
  { id: "ausgaben", name: "Ausgaben" }, { id: "versicherungen", name: "Versicherungen" },
  { id: "immobilien", name: "Immobilien" }, { id: "renten", name: "Renten" },
  { id: "konten", name: "Konten und Depots" }, { id: "werte", name: "Sonstige Werte" },
  { id: "annahmen", name: "Annahmen" }, { id: "ziele", name: "Ziele" },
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
    <nav class="kacheln" aria-label="Themen der Einstellungen">${THEMEN.map((t) => `<button type="button" data-akt="thema" data-thema="${t.id}"${t.id === thema ? ' aria-current="true"' : ""}>${t.name}</button>`).join("")}</nav>
    <div class="knoepfe"><button class="knopf zweit" type="button" data-akt="verwerfen" disabled>Verwerfen</button><button class="knopf" type="button" data-akt="speichern" disabled>Speichern</button></div></div>`;
}

/** Abschnitt „Datenstand und Gerät“ (auch ohne Datenstand sichtbar). */
function htmlGeraet(info) {
  const zeilen = info.zeilen.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("");
  return `<section class="feld geraet"><header><h2>Datenstand und Gerät</h2></header>
    <div class="karte"><dl class="angaben">${zeilen}</dl>
    <button class="knopf zweit schmal" type="button" data-akt="aktualisieren">Jetzt aktualisieren</button><button class="knopf gefahr schmal" type="button" data-akt="abmelden">Dieses Gerät abmelden</button></div></section>`;
}

/** Wohin ein Zufluss geht: bis zu drei Zeilen aus Assetklasse und Anteil; was fehlt, geht auf die Konten. */
function htmlZiele(pfad, x, titel) {
  const ziele = liste(x.ziele);
  if (!ziele.length) ziele.push({ klasse: "", anteil: "" });
  return `<div class="f"><span class="bez">${titel}</span>
      ${ziele.map((t, k) => `<div class="zeile ziel">${wahl(`${pfad}${T}ziele${T}${k}${T}klasse`, t.klasse ?? "", ZIEL_WAHL, "Assetklasse, in die das Geld fließt", true)}<span class="mit-einheit">${zahlfeld(`${pfad}${T}ziele${T}${k}${T}anteil`, t.anteil, "Anteil in Prozent", "Anteil")}<span>%</span></span></div>`).join("")}</div>
      ${hin(`Was nicht verteilt ist, geht auf die Konten.${ziele.length < MAX_ZIELE ? ` <button class="textknopf" type="button" data-akt="zeile-dazu" data-pfad="${esc(`${pfad}${T}ziele`)}" data-art="ziel">Weiteres Ziel</button>` : ""}`)}`;
}

/** Felder eines Kredits (bei einer Immobilie oder frei). pfad = Liste, in der er steht. */
function htmlKredit(pfad, k, i, klasse, immoWahl = null) {
  const p = `${pfad}${T}${i}`;
  return `<div class="${klasse}" data-kredit="${esc(p)}">${verdeckt(`${p}${T}id`, k.id)}
      ${kopf(pfad, i, eingabe(`${p}${T}name`, k.name, { ph: "Name, z. B. Darlehen Bank", name: "Name des Kredits" }), "Kredit")}
      ${immoWahl ? f1("Gehört zu", wahl(`${p}${T}objekt`, k.objekt ?? "", immoWahl, "Immobilie, zu der der Kredit gehört")) : ""}
      ${zwei(f1("Restschuld heute in €", zahlfeld(`${p}${T}heute`, k.heute, "Restschuld heute in €")), f1("Rate im Monat in €", zahlfeld(`${p}${T}rate`, k.rate, "Rate im Monat in €", "0")))}
      ${fmj("Vertragsende", `${p}${T}ende`, k.ende, "Vertragsende")}
      ${f1("Restschuld am Vertragsende in €", zahlfeld(`${p}${T}restAmEnde`, k.restAmEnde, "Restschuld am Vertragsende in €", "0"))}
      ${f1("Am Vertragsende", wahl(`${p}${T}amEnde`, k.amEnde ?? "", AM_ENDE_WAHL, "Was am Vertragsende mit der Restschuld geschieht"))}
      <div data-anschluss${k.amEnde === "anschluss" ? "" : " hidden"}>
        ${zwei(f1("Zins in % im Jahr", zahlfeld(`${p}${T}zins`, k.zins, "Zins der Anschlussfinanzierung in Prozent im Jahr")), f1("Tilgung in % im Jahr", zahlfeld(`${p}${T}tilgung`, k.tilgung, "Anfängliche Tilgung der Anschlussfinanzierung in Prozent im Jahr", "0")))}
        <p class="hin" data-anschluss-hinweis></p>
        ${fmj("Ablösen, falls geplant", `${p}${T}abloesung`, k.abloesung, "Ablösung des Folgekredits")}
        ${f1("Ablösung bezahlen", wahl(`${p}${T}abloesungAus`, k.abloesungAus ?? "", ABLOESE_WAHL, "Woraus die Ablösung zuerst bezahlt wird"))}</div></div>`;
}

const personWahl = (f) => [["", "ohne Zuordnung"], ...liste(f.personen).map((p, i) => [String(i), p.name?.trim() || `Person ${i + 1}`])];
/** Laufende Einnahme: Miete (in der Karte der Immobilie), Einkunft oder Rente (eigene Karte). */
function htmlEinnahme(pfad, e, i, f, art, immoWahl = null) {
  const p = `${pfad}${T}${i}`, miete = art === "miete", personFeld = `${p}${T}person`;
  const namensfeld = eingabe(`${p}${T}name`, e.name, { ph: miete ? "Name, z. B. Miete Wohnung 1" : art === "rente" ? "Name, z. B. gesetzliche Rente" : "Name, z. B. Gehalt", name: "Name" });
  const zeit = `${fmj(art === "rente" ? "Beginn" : "Beginn, falls künftig", `${p}${T}ab`, e.ab, "Beginn", { alter: !miete, personFeld: miete ? null : personFeld })}
      ${fmj("Ende, falls befristet", `${p}${T}bis`, e.bis, "Ende")}`;
  return `<div class="${miete ? "posten" : "karte"}">
      ${kopf(pfad, i, namensfeld, miete ? "Miete" : art === "rente" ? "Rente" : "Einkunft")}
      ${miete ? "" : liste(f.personen).length < 2 ? verdeckt(personFeld, e.person ?? "") : f1("Person", wahl(personFeld, e.person ?? "", personWahl(f), "Person, zu der die Einnahme gehört"))}
      ${immoWahl ? f1("Miete einer Immobilie", wahl(`${p}${T}objekt`, e.objekt ?? "", immoWahl, "Immobilie, zu der die Einnahme als Miete gehört")) : ""}
      ${zwei(f1("€ im Monat, netto", zahlfeld(`${p}${T}betrag`, e.betrag, "Betrag in € im Monat")), f1("Steigerung % im Jahr", zahlfeld(`${p}${T}steigerung`, e.steigerung, "Steigerung in Prozent im Jahr", "wie Inflation")))}
      ${miete ? `<details class="mehr"${e.ab || e.bis ? " open" : ""}><summary>Beginn und Ende</summary>${zeit}</details>` : zeit}</div>`;
}

export function htmlEinstellungen(stand, f, info, thema = "haushalt") {
  if (!stand || !f) return `<h1 class="thema">Einstellungen</h1><p class="klein oben">Noch kein Datenstand.</p>${htmlGeraet(info)}`;
  jahrHeute = Number(String(stand.heute).slice(0, 4)) || jahrHeute;
  const teil = (id, titel, einleitung, inhalt) => `<div data-thema-inhalt="${id}"${id === thema ? "" : " hidden"}><h1 class="thema">${titel}</h1>${einleitung ? `<p class="klein oben">${einleitung}</p>` : ""}${inhalt}</div>`;
  const abschnitt = (titel, inhalt) => `<section class="feld"><header><h2>${titel}</h2></header>${inhalt}</section>`;
  const kasten = (inhalt) => `<div class="karte">${inhalt}</div>`; // lose Felder stehen wie die Einträge in einem Kästchen

  // Immobilien des Formulars (für die Zuordnung freier Kredite) und alle Kredite (für „tilgt den Kredit“)
  const immos = liste(f.immobilien).filter((w) => w.id).map((w) => [w.id, w.name?.trim() || "Immobilie"]);
  const immoWahl = immos.length ? [["", "keiner Immobilie"], ...immos] : null, mieteWahl = immos.length ? [["", "nein"], ...immos] : null;
  const alleKredite = [...liste(f.immobilien).flatMap((w) => liste(w.kredite).map((k) => [k.id, `${k.name?.trim() || "Kredit"} (${w.name?.trim() || "Immobilie"})`])), ...liste(f.kredite).map((k) => [k.id, k.name?.trim() || "Kredit"])].filter(([id]) => id);

  // ---- Haushalt
  const umgestellt = info.umgestellt ? abschnitt("Neue Fassung der App", `<p class="satz">Der Plan stammt aus der vorigen Fassung und ist umgerechnet. Bitte einmal durchgehen und speichern:</p>
      <ul class="schritte"><li>Ziele: den Betrag zum Leben ohne Kreditraten eintragen. Die Raten kommen von selbst dazu, solange ein Kredit läuft.</li>
        <li>Haushalt: Geburtsmonat eintragen; bisher war nur das Jahr bekannt.</li>
        <li>Sonstige Werte: Kredite über „Gehört zu“ ihrer Immobilie zuordnen. Mieten bei der Immobilie eintragen.</li>
        <li>Zeitpunkte prüfen: Aus einem Alter wurde der Januar des Jahres.</li></ul>`) : "";
  const personen = liste(f.personen).map((p, i) => {
    const namensfeld = eingabe(`personen${T}${i}${T}name`, p.name, { ph: `Name, z. B. ${i === 0 ? "ich" : "Partnerin"}`, name: "Name der Person" });
    return `<div class="karte">${i > 0 ? kopf("personen", i, namensfeld, "Person") : `<div class="zeile eins">${namensfeld}</div>`}
      ${fmj("Geboren", `personen${T}${i}${T}geburt`, p.geburt, "Geboren", { von: 1925, bis: jahrHeute })}</div>`;
  }).join("");
  const haushalt = `${umgestellt}${abschnitt("Personen", `${personen}${dazu("personen", "Person hinzufügen", "person")}`)}
    ${abschnitt("Ende der Rechnung", kasten(fmj("Gerechnet wird bis", "ende", f.ende, "Ende der Rechnung", { alter: true })))}
    ${abschnitt("Projekt", kasten(`${verdeckt("startNeu", f.startNeu ?? "")}<dl class="angaben">${info.projekt.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
      ${f.startNeu === "ja" ? hin("Mit „Speichern“ wird der heutige Plan zum Startplan.") : info.startplan ? `<button class="knopf zweit schmal" type="button" data-akt="start-neu">Heutigen Plan zum Startplan machen</button>` : ""}`))}`;

  // ---- Einkünfte und Renten
  const einmal = (art) => liste(f.einmal).map((e, i) => (e.art === art ? `<div class="karte">
      ${kopf("einmal", i, eingabe(`einmal${T}${i}${T}name`, e.name, { ph: art === "zufluss" ? "Name, z. B. Erbe" : "Name, z. B. Dach", name: "Name der Zahlung" }) + verdeckt(`einmal${T}${i}${T}art`, art), "Zahlung")}
      ${f1("Betrag in €", zahlfeld(`einmal${T}${i}${T}betrag`, e.betrag, "Betrag in €"))}
      ${fmj("Im Monat", `einmal${T}${i}${T}am`, e.am, "Monat der Zahlung", { alter: true })}
      ${art === "zufluss" ? htmlZiele(`einmal${T}${i}`, e, "Die Zahlung fließt in") : ""}</div>` : "")).join("");
  const einkuenfte = `${abschnitt("Laufende Einkünfte", `${liste(f.einnahmen).map((e, i) => htmlEinnahme("einnahmen", e, i, f, "einkunft", mieteWahl)).join("")}${dazu("einnahmen", "Einkunft hinzufügen", "einnahme")}`)}
    ${abschnitt("Einmalige Einnahmen", `${einmal("zufluss")}${dazu("einmal", "Einnahme hinzufügen", "zufluss")}`)}`;
  const renten = abschnitt("Renten", `${liste(f.renten).map((e, i) => htmlEinnahme("renten", e, i, f, "rente")).join("")}${dazu("renten", "Rente hinzufügen", "einnahme")}`);

  // ---- Ausgaben
  const feste = liste(f.ausgaben).map((a, i) => `<div class="karte">
      ${kopf("ausgaben", i, eingabe(`ausgaben${T}${i}${T}name`, a.name, { ph: "Name, z. B. Vereine", name: "Name der festen Ausgabe" }), "Feste Ausgabe")}
      ${f1("€ im Monat", zahlfeld(`ausgaben${T}${i}${T}betrag`, a.betrag, "Betrag in € im Monat"))}
      ${fmj("Ende, falls befristet", `ausgaben${T}${i}${T}bis`, a.bis, "Ende")}</div>`).join("");
  const ausgaben = `${abschnitt("Feste Ausgaben", `${kasten(`${f1("Feste Ausgaben und Versicherungsbeiträge", wahl("ausgabenImBedarf", f.ausgabenImBedarf, [["ja", "sind im Betrag enthalten"], ["nein", "kommen zum Betrag dazu"]], "Feste Ausgaben und der Betrag zum Leben"))}${hin("Gemeint ist der Betrag zum Leben unter „Ziele“.")}`)}
      ${feste}${dazu("ausgaben", "Feste Ausgabe hinzufügen", "ausgabe")}`)}
    ${abschnitt("Einmalige Ausgaben", `${einmal("abfluss")}${dazu("einmal", "Ausgabe hinzufügen", "abfluss")}`)}`;

  // ---- Versicherungen
  const versicherungen = abschnitt("Versicherungen", `${liste(f.versicherungen).map((w, i) => {
    const p = `versicherungen${T}${i}`;
    return `<div class="karte" data-versicherung="${esc(p)}">${verdeckt(`${p}${T}id`, w.id)}
      ${kopf("versicherungen", i, eingabe(`${p}${T}name`, w.name, { ph: "Name, z. B. Lebensversicherung", name: "Name der Versicherung" }), "Versicherung")}
      ${f1("Beitrag in € im Monat", zahlfeld(`${p}${T}beitrag`, w.beitrag, "Beitrag in € im Monat", "ohne"))}
      ${fmj("Beitrag endet, falls befristet", `${p}${T}beitragBis`, w.beitragBis, "Ende des Beitrags")}
      <h3>Auszahlung</h3>
      ${hin("Nur ausfüllen, wenn die Versicherung etwas auszahlt.")}
      ${zwei(f1("Erwartete Auszahlung in €", zahlfeld(`${p}${T}auszahlung`, w.auszahlung, "Erwartete Auszahlung in €")), f1("Wert heute in €", zahlfeld(`${p}${T}wert`, w.wert, "Wert heute in €", "0")))}
      ${fmj("Auszahlung im Monat", `${p}${T}verkauf`, w.verkauf, "Auszahlung", { alter: true })}
      <div data-auszahlung-mehr hidden>
        ${f1("Kosten und Steuern in %", zahlfeld(`${p}${T}kosten`, w.kosten, "Kosten und Steuern bei der Auszahlung in Prozent", "0"))}
        ${f1("Assetklasse bis zur Auszahlung", wahl(`${p}${T}klasse`, w.klasse ?? "Sonstiges", WERT_KLASSEN, "Assetklasse bis zur Auszahlung"))}
        ${f1("Tilgt den Kredit", wahl(`${p}${T}tilgt`, w.tilgt ?? "", [["", "keinen"], ...alleKredite], "Kredit, der aus der Auszahlung getilgt wird"))}
        <div data-zwischen hidden><p class="bez">Zwischenfinanzierung bis zur Auszahlung</p>${zwei(f1("Zins in % im Jahr", zahlfeld(`${p}${T}zins`, w.zins, "Zins der Zwischenfinanzierung in Prozent im Jahr")), f1("Tilgung in % im Jahr", zahlfeld(`${p}${T}tilgung`, w.tilgung, "Tilgung der Zwischenfinanzierung in Prozent im Jahr", "0")))}</div>
        <p class="hin" data-zwischen-hinweis></p>
        ${htmlZiele(p, w, "Was nach der Tilgung bleibt, fließt in")}</div></div>`;
  }).join("")}${dazu("versicherungen", "Versicherung hinzufügen", "versicherung")}`);

  // ---- Immobilien
  const immobilien = abschnitt("Immobilien", `${liste(f.immobilien).map((w, i) => {
    const p = `immobilien${T}${i}`;
    return `<div class="karte">${verdeckt(`${p}${T}id`, w.id)}
      ${kopf("immobilien", i, eingabe(`${p}${T}name`, w.name, { ph: "Name, z. B. Wohnung Musterstraße", name: "Name der Immobilie" }), "Immobilie")}
      ${f1("Wert heute in €", zahlfeld(`${p}${T}wert`, w.wert, "Wert heute in €"))}
      <h3>Vermietung</h3>
      ${liste(w.mieten).map((m, k) => htmlEinnahme(`${p}${T}mieten`, m, k, f, "miete")).join("")}
      ${dazu(`${p}${T}mieten`, "Miete hinzufügen", "einnahme")}
      <h3>Finanzierung</h3>
      ${liste(w.kredite).map((k, n) => htmlKredit(`${p}${T}kredite`, k, n, "posten")).join("")}
      ${dazu(`${p}${T}kredite`, "Kredit hinzufügen", "kredit")}
      <h3>Verkauf</h3>
      ${fmj("Verkauf, falls geplant", `${p}${T}verkauf`, w.verkauf, "Verkauf", { alter: true })}
      ${f1("Kosten und Steuern in %", zahlfeld(`${p}${T}kosten`, w.kosten, "Kosten und Steuern beim Verkauf in Prozent", "0"))}
      ${htmlZiele(p, w, "Der Erlös nach Tilgung der Kredite fließt in")}</div>`;
  }).join("")}${dazu("immobilien", "Immobilie hinzufügen", "immobilie")}`);

  // ---- Konten und Depots
  const titel = new Map();
  for (const d of stand.depots ?? []) for (const pos of d.positionen ?? []) if (!titel.has(pos.isin)) titel.set(pos.isin, pos.name);
  const papiere = [...titel].map(([isin, name]) => `<label class="f"><span class="bez2">${esc(name)}<span class="hin">${esc(isin)}</span></span>${wahl(`klassen${T}${isin}`, f.klassen[isin] ?? KLASSEN[0], KLASSEN_WAHL, `Assetklasse für ${name}`)}</label>`).join("");
  const namen = [...(stand.depots ?? []).map((d) => [schluesselDepot(d), d.name, "Depot"]), ...(stand.konten ?? []).map((k) => [schluesselKonto(k), k.name, [k.bank, k.nr].filter(Boolean).join(", ")])]
    .map(([key, name, zusatz]) => `<label class="f"><span class="bez2">${esc(name)}<span class="hin">${esc(zusatz)}</span></span>${eingabe(`namen${T}${key}`, f.namen[key], { ph: "eigener Name", name: `Eigener Name für ${name}` })}</label>`).join("");
  const konten = `${abschnitt("Entnahmen", kasten(f1("Woraus wird entnommen?", wahl("reihenfolge", f.reihenfolge, [["konten_zuerst", "zuerst Konten, dann anteilig"], ["anteilig", "anteilig aus allen Klassen"]], "Reihenfolge der Entnahmen"))))}
    ${abschnitt("Eigene Namen", kasten(namen))}
    ${papiere ? abschnitt("Assetklasse je Wertpapier", kasten(papiere)) : ""}
    ${abschnitt("Gezählte Entnahmen", kasten(`${f1("Ist-Entnahme rechnen", wahl("istRechnung", f.istRechnung, [["brutto", "brutto: alle Abflüsse"], ["netto", "netto: abzüglich Zuflüsse"]], "Ist-Entnahme rechnen"))}
      <h3>Einmalige Korrektur der Vergangenheit</h3>
      ${zwei(f1("von, Tag", eingabe(`korrektur${T}ab`, f.korrektur.ab, { ph: "TT.MM.JJJJ", name: "Korrektur von", gross: false })), f1("bis, Tag", eingabe(`korrektur${T}bis`, f.korrektur.bis, { ph: "TT.MM.JJJJ", name: "Korrektur bis", gross: false })))}
      ${f1("Entnahmen in diesem Zeitraum in €", zahlfeld(`korrektur${T}betrag`, f.korrektur.betrag, "Entnahmen im Zeitraum in €"))}`))}`;

  // ---- Sonstige Werte
  const werte = `${abschnitt("Weitere Werte", `${liste(f.werte).map((w, i) => {
    const p = `werte${T}${i}`;
    return `<div class="karte" data-wert="${esc(p)}">${verdeckt(`${p}${T}id`, w.id)}
      ${kopf("werte", i, eingabe(`${p}${T}name`, w.name, { ph: "Name, z. B. Beteiligung", name: "Name des Werts" }), "Wert")}
      ${f1("Wert heute in €", zahlfeld(`${p}${T}wert`, w.wert, "Wert in €"))}
      ${f1("Assetklasse", wahl(`${p}${T}klasse`, w.klasse ?? "Sonstiges", WERT_KLASSEN, "Assetklasse"))}
      ${f1("Laufend entnehmbar", wahl(`${p}${T}liquide`, w.liquide ?? "nein", [["nein", "nein, erst beim Verkauf"], ["ja", "ja, wie ein Depot"]], "Ob aus dem Wert laufend entnommen werden kann"))}
      <div data-verkauf-teil${w.liquide === "ja" ? " hidden" : ""}>
        ${fmj("Verkauf, falls geplant", `${p}${T}verkauf`, w.verkauf, "Verkauf", { alter: true })}
        ${f1("Kosten und Steuern in %", zahlfeld(`${p}${T}kosten`, w.kosten, "Kosten und Steuern beim Verkauf in Prozent", "0"))}
        ${htmlZiele(p, w, "Der Erlös fließt in")}</div></div>`;
  }).join("")}${dazu("werte", "Wert hinzufügen", "wert")}`)}
    ${abschnitt("Kredite ohne Immobilie", `${immoWahl ? hin("Mit „Gehört zu“ wandert ein Kredit beim Speichern in die Karte der Immobilie.") : ""}${liste(f.kredite).map((k, i) => htmlKredit("kredite", k, i, "karte", immoWahl)).join("")}${dazu("kredite", "Kredit hinzufügen", "kredit")}`)}`;

  // ---- Annahmen
  const annahmen = `${abschnitt("Rendite je Assetklasse", kasten(`${hin("Annahme pro Jahr, nach Kosten.")}
      ${prozentZeile("Allgemein", `gilt, wo unten nichts steht; ${empfehlung(EMPFEHLUNG.renditeAllgemein)}`, zahlfeld("renditeAllgemein", f.renditeAllgemein, "Rendite allgemein in Prozent"))}
      ${RENDITE_FELDER.map(([k, name]) => prozentZeile(name, empfehlung(EMPFEHLUNG.renditen[k]), zahlfeld(`renditen${T}${k}`, f.renditen[k], `Rendite ${name} in Prozent`, f.renditeAllgemein))).join("")}
      <button class="knopf zweit schmal" type="button" data-akt="empfehlungen">Empfehlungen eintragen</button>`))}
    ${abschnitt("Inflation, Steuern, Überbrückung", kasten(`${prozentZeile("Inflation im Jahr", empfehlung(EMPFEHLUNG.inflation), zahlfeld("inflation", f.inflation, "Inflation in Prozent im Jahr", "ohne"))}
      ${prozentZeile("Steuern auf Erträge", "der Depots und Konten", zahlfeld("steuer", f.steuer, "Steuern auf Erträge in Prozent", "ohne"))}
      ${prozentZeile("Zins für die Überbrückung", "einer Lücke, im Jahr", zahlfeld("ueberbrueckung", f.ueberbrueckung, "Zins für die Überbrückung in Prozent im Jahr"))}`))}
    ${abschnitt("Schwankung je Assetklasse", kasten(`${hin("Für die Erfolgsquote, in Prozentpunkten. Leer heißt Vorgabe.")}
      ${RENDITE_FELDER.map(([k, name]) => prozentZeile(name, "", zahlfeld(`schwankungen${T}${k}`, f.schwankungen?.[k], `Schwankung ${name} in Prozentpunkten`, zeigeProzent(SCHWANKUNG[k])))).join("")}`))}`;

  // ---- Ziele
  const stufen = liste(f.phasen).map((x, i) => `<div class="karte">
      <div class="f"><span class="bez">Betrag in € im Monat</span>${kopf("phasen", i, zahlfeld(`phasen${T}${i}${T}betrag`, x.betrag, "Betrag in € im Monat"), "Stufe")}</div>
      ${fmj("Gilt ab (leer: ab sofort)", `phasen${T}${i}${T}ab`, x.ab, "Gilt ab", { alter: true })}</div>`).join("");
  const ziele = `${abschnitt("Betrag zum Leben", `${hin("Was ihr im Monat zum Leben wollt, in heutiger Kaufkraft, ohne Kreditraten. Mehrere Stufen, wenn sich der Betrag ändern soll.")}${stufen}${dazu("phasen", "Stufe hinzufügen", "phase")}`)}
    ${abschnitt("Lücken", kasten(f1("Fehlt zeitweise flüssiges Geld, obwohl noch Werte da sind", wahl("lueckenOk", f.lueckenOk ?? "nein", [["nein", "melden"], ["ja", "überbrücken (bewusst gewählt)"]], "Umgang mit Lücken im Plan"))))}`;

  return `<form class="einst" data-form="einstellungen" novalidate>
    ${teil("haushalt", "Haushalt", "", haushalt)}
    ${teil("einkuenfte", "Einkünfte", "Netto, ohne Renten. Mieten stehen bei ihrer Immobilie.", einkuenfte)}
    ${teil("ausgaben", "Ausgaben", "", ausgaben)}
    ${teil("versicherungen", "Versicherungen", "Beiträge, und was eine Versicherung später auszahlt.", versicherungen)}
    ${teil("immobilien", "Immobilien", "Je Immobilie alles beisammen: Wert, Mieten, Kredite und Verkauf. Beim Verkauf endet die Miete, die Kredite werden aus dem Erlös getilgt.", immobilien)}
    ${teil("renten", "Renten", "Netto im Monat, je Person.", renten)}
    ${teil("konten", "Konten und Depots", "", konten)}
    ${teil("werte", "Sonstige Werte", "", werte)}
    ${teil("annahmen", "Annahmen", "", annahmen)}
    ${teil("ziele", "Ziele", "", ziele)}
    </form>
    <div data-thema-inhalt="haushalt"${thema === "haushalt" ? "" : " hidden"}>${htmlGeraet(info)}</div>`;
}

/**
 * Abhängige Anzeigen im Formular, nach dem Zeichnen und bei jeder Eingabe:
 *  – Kredit: Zins, Tilgung und Ablösung gibt es nur bei „Anschlussfinanzierung“; darunter die Rate, die sich ergibt.
 *  – Versicherung: die Felder zur Auszahlung erscheinen, sobald eine Auszahlung eingetragen ist; Zins und Tilgung der
 *    Zwischenfinanzierung nur, wenn die Auszahlung nach dem Vertragsende des Kredits kommt.
 *  – Wert: Verkauf, Kosten und Ziele nur, wenn er nicht laufend entnehmbar ist.
 *  – Alter neben einem Monat; leere Auswahlfelder in blasser Schrift.
 * gewechselt: das Feld, das eben geändert wurde (beim Wechsel einer Auswahl werden abhängige Felder geleert).
 */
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
  for (const box of root.querySelectorAll("[data-versicherung]")) {
    const p = box.dataset.versicherung, mehr = box.querySelector("[data-auszahlung-mehr]"), teil = box.querySelector("[data-zwischen]"), hinweis = box.querySelector("[data-zwischen-hinweis]");
    const k = kredite.get(wert(`${p}${T}tilgt`)), am = leseMonat(wert(`${p}${T}verkauf`));
    mehr.hidden = !(wert(`${p}${T}verkauf`) || wert(`${p}${T}auszahlung`).trim() || wert(`${p}${T}wert`).trim() || wert(`${p}${T}tilgt`) || wert(`${p}${T}kosten`).trim()
      || [...mehr.querySelectorAll(`[data-f^="${CSS.escape(`${p}${T}ziele${T}`)}"]`)].some((x) => x.value.trim() !== ""));
    const spaeter = Boolean(k && k.ende && am && am > k.ende), fragen = spaeter && !k.an;
    if (!fragen && (gewechselt === el(`${p}${T}tilgt`) || gewechselt?.dataset.fm === `${p}${T}verkauf` || gewechselt?.dataset.fj === `${p}${T}verkauf`)) for (const n of ["zins", "tilgung"]) leere(`${p}${T}${n}`);
    teil.hidden = !fragen;
    if (!k) { hinweis.textContent = ""; continue; }
    if (!k.ende || !am) { hinweis.textContent = "Vertragsende des Kredits und Monat der Auszahlung eintragen."; continue; }
    if (!spaeter) { hinweis.textContent = am < k.ende ? `Die Auszahlung kommt vor dem Vertragsende von „${k.name}“ (${zeigeMonat(k.ende)}): Sie fließt in die Ziele, der Kredit wird am Vertragsende getilgt.` : `„${k.name}“ wird im selben Monat aus der Auszahlung getilgt.`; continue; }
    const zins = leseZahl(wert(`${p}${T}zins`)), tilgung = leseZahl(wert(`${p}${T}tilgung`) || "0");
    const a = !k.an && k.rest !== null && zins !== null && tilgung !== null ? anschlussVon({ restAmEnde: k.rest, anschluss: { zins, tilgung } }) : null;
    const dauer = monatNr(am) - monatNr(k.ende);
    hinweis.textContent = `„${k.name}“ endet ${zeigeMonat(k.ende)}, die Auszahlung kommt ${zeigeMonat(am)}: ${dauer} ${dauer === 1 ? "Monat" : "Monate"} Zwischenfinanzierung`
      + (k.an ? " zu den Bedingungen der Anschlussfinanzierung am Kredit." : a === null ? ". Bitte Zins und Tilgung eintragen." : `, Rate ${eur(a.rate)} im Monat.`);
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
  ausgabe: () => ({ name: "", betrag: "", bis: "" }),
  versicherung: () => ({ id: "", name: "", beitrag: "", beitragBis: "", klasse: "Sonstiges", wert: "", verkauf: "", auszahlung: "", tilgt: "", zins: "", tilgung: "", kosten: "", ziele: [] }),
  zufluss: () => ({ name: "", am: "", art: "zufluss", betrag: "", ziele: [] }),
  abfluss: () => ({ name: "", am: "", art: "abfluss", betrag: "", ziele: [] }),
  kredit: () => ({ id: kennung("k"), objekt: "", name: "", heute: "", ende: "", restAmEnde: "", rate: "", amEnde: "", zins: "", tilgung: "", abloesung: "", abloesungAus: "" }),
  immobilie: () => ({ id: kennung("w"), name: "", wert: "", verkauf: "", kosten: "", ziele: [], mieten: [], kredite: [] }),
  wert: () => ({ id: kennung("w"), name: "", klasse: "Sonstiges", wert: "", liquide: "nein", verkauf: "", kosten: "", ziele: [] }),
  ziel: () => ({ klasse: "", anteil: "" }),
};
