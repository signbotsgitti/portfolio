// Portfolio – Einstellungen: Formular als HTML und Auslesen der Felder. Prüfen und Umrechnen: lib/plan.js.
// Reihenfolge der Eingabe: Start (wer, bis wann) – Bestand (was da ist, je Objekt alles beisammen) – Laufendes
// (Bedarf, Einnahmen) – Ereignisse (einmalige Zahlungen) – Annahmen. Die Felder bleiben beim Tippen unangetastet;
// gelesen wird immer das ganze Formular (leseForm).
import { KLASSEN, ZIEL_KLASSEN, quellKlassen, anschlussVon, folgeRest, monatNr } from "./lib/rechnung.js";
import { RENDITE_FELDER, EMPFEHLUNG, MAX_ZIELE, schluesselDepot, schluesselKonto, zeigeProzent, leseZahl, leseMonat, zeigeMonat, alterIn } from "./lib/plan.js";
import { eur } from "./lib/stand.js";
import { SCHWANKUNG } from "./lib/zufall.js";
import { esc, icon, KURZ } from "./ansichten.js";

const T = "|"; // Trenner im Feldpfad (Schlüssel dürfen Punkte und Doppelpunkte enthalten)
const liste = (x) => Object.values(x ?? {});
const feld = (pfad, wert, { mode = "text", ph = "", name = "", art = "text" } = {}) =>
  `<input class="eingabe ein" type="${art}" inputmode="${mode}" data-f="${esc(pfad)}" value="${esc(wert ?? "")}" placeholder="${esc(ph)}" aria-label="${esc(name)}" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false">`;
const monat = (pfad, wert, name) => feld(pfad, wert, { art: "month", ph: "JJJJ-MM", name });
const verdeckt = (pfad, wert) => `<input type="hidden" data-f="${esc(pfad)}" value="${esc(wert ?? "")}">`;
const wahl = (pfad, wert, optionen, name) =>
  `<select class="eingabe ein" data-f="${esc(pfad)}" aria-label="${esc(name)}">${optionen.map(([v, t]) => `<option value="${esc(v)}"${v === wert ? " selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
const weg = (pfad, i, was) => `<button class="rund weg" type="button" data-akt="zeile-weg" data-pfad="${esc(pfad)}" data-i="${i}" aria-label="${esc(was)} entfernen">${icon("i-close")}</button>`;
const dazu = (pfad, text, art) => `<button class="knopf zweit schmal" type="button" data-akt="zeile-dazu" data-pfad="${esc(pfad)}" data-art="${art}">${icon("i-plus")}${text}</button>`;
const alterZu = (pfad) => `<span class="unter" data-alter-zu="${esc(pfad)}"></span>`;
const KLASSEN_WAHL = KLASSEN.map((k) => [k, k]);
const WERT_KLASSEN = KLASSEN.filter((k) => k !== "Immobilien").map((k) => [k, k]);
const ZIEL_WAHL = [["", "Ziel wählen"], ...ZIEL_KLASSEN.map((k) => [k, KURZ(k)])];
const AM_ENDE_WAHL = [["", "tilgen, Geld wie bei Entnahmen"], ...quellKlassen().map((k) => [`aus:${k}`, `tilgen, zuerst aus ${KURZ(k)}`]), ["anschluss", "Anschlussfinanzierung"]];
const ABLOESE_WAHL = [["", "Geld wie bei Entnahmen"], ...quellKlassen().map((k) => [k, `zuerst aus ${KURZ(k)}`])];
const empfehlung = (n) => `Empfehlung ${zeigeProzent(n)} %`;

/** Abschnitt „Datenstand und Gerät“ (auch ohne Datenstand sichtbar). */
function htmlGeraet(info) {
  const zeilen = info.zeilen.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("");
  return `<section class="feld"><header><h2>Datenstand und Gerät</h2></header>
    <dl class="angaben">${zeilen}</dl>
    <div class="reihe"><button class="knopf zweit" type="button" data-akt="aktualisieren">Jetzt aktualisieren</button><button class="knopf gefahr" type="button" data-akt="abmelden">Dieses Gerät abmelden</button></div></section>`;
}

/** Themen der Einstellungen in der Reihenfolge der Eingabe; die Leiste am unteren Rand wechselt zwischen ihnen. */
export const THEMEN = [
  { id: "start", name: "Start" }, { id: "bestand", name: "Bestand" }, { id: "laufendes", name: "Laufendes" },
  { id: "ereignisse", name: "Ereignisse" }, { id: "annahmen", name: "Annahmen" }, { id: "geraet", name: "Gerät" },
];
export function htmlThemen(thema) {
  return `<nav class="leiste themen" aria-label="Themen der Einstellungen">${THEMEN.map((t) =>
    `<button type="button" data-akt="thema" data-thema="${t.id}" ${t.id === thema ? 'aria-current="true"' : ""}><span>${t.name}</span></button>`).join("")}</nav>`;
}
/** Zeigt ein Thema und blendet die anderen aus; das Formular bleibt, wie es ist. */
export function zeigeThema(root, thema) {
  for (const el of root.querySelectorAll("[data-thema-inhalt]")) el.hidden = el.dataset.themaInhalt !== thema;
  for (const el of root.querySelectorAll('[data-akt="thema"]')) { if (el.dataset.thema === thema) el.setAttribute("aria-current", "true"); else el.removeAttribute("aria-current"); }
}

/** Wohin ein Zufluss geht: bis zu drei Zeilen aus Assetklasse und Anteil; was fehlt, geht auf die Konten. */
function htmlZiele(pfad, x, titel) {
  const ziele = liste(x.ziele);
  if (!ziele.length) ziele.push({ klasse: "", anteil: "" });
  return `<p class="zwischen">${titel}</p>
      ${ziele.map((t, k) => `<div class="zeile z-ziel">${wahl(`${pfad}${T}ziele${T}${k}${T}klasse`, t.klasse ?? "", ZIEL_WAHL, "Assetklasse, in die das Geld fließt")}${feld(`${pfad}${T}ziele${T}${k}${T}anteil`, t.anteil, { mode: "decimal", ph: "Anteil", name: "Anteil in Prozent" })}<span>%</span></div>`).join("")}
      <p class="klein oben">Was nicht verteilt ist, geht auf die Konten.${ziele.length < MAX_ZIELE ? ` <button class="textknopf" type="button" data-akt="zeile-dazu" data-pfad="${esc(`${pfad}${T}ziele`)}" data-art="ziel">Weiteres Ziel</button>` : ""}</p>`;
}

/** Karte eines Kredits (frei oder bei einer Immobilie). pfad = Liste, in der er steht. */
function htmlKredit(pfad, k, i, immoWahl = null) {
  const p = `${pfad}${T}${i}`;
  return `<div class="karte" data-kredit="${esc(p)}">${verdeckt(`${p}${T}id`, k.id)}
      <div class="zeile z-kopf">${feld(`${p}${T}name`, k.name, { ph: "Name, z. B. Darlehen Bank", name: "Name des Kredits" })}${weg(pfad, i, "Kredit")}</div>
      ${immoWahl ? `<label class="block">Gehört zu${wahl(`${p}${T}objekt`, k.objekt ?? "", immoWahl, "Immobilie, zu der der Kredit gehört")}</label>` : ""}
      <div class="zeile z-zwei"><label>Restschuld heute in €${feld(`${p}${T}heute`, k.heute, { mode: "decimal", name: "Restschuld heute in €" })}</label>
        <label>Vertragsende${monat(`${p}${T}ende`, k.ende, "Vertragsende, Monat und Jahr")}</label></div>
      <div class="zeile z-zwei"><label>Restschuld am Ende in €${feld(`${p}${T}restAmEnde`, k.restAmEnde, { mode: "decimal", ph: "0", name: "Restschuld am Ende in €" })}</label>
        <label>Rate im Monat in €${feld(`${p}${T}rate`, k.rate, { mode: "decimal", ph: "0", name: "Rate im Monat in €" })}</label></div>
      <label class="block">Am Vertragsende${wahl(`${p}${T}amEnde`, k.amEnde ?? "", AM_ENDE_WAHL, "Was am Vertragsende mit der Restschuld geschieht")}</label>
      <div data-anschluss${k.amEnde === "anschluss" ? "" : " hidden"}>
        <div class="zeile z-zwei"><label>Zins in % im Jahr${feld(`${p}${T}zins`, k.zins, { mode: "decimal", name: "Zins der Anschlussfinanzierung in Prozent im Jahr" })}</label>
          <label>Tilgung in % im Jahr${feld(`${p}${T}tilgung`, k.tilgung, { mode: "decimal", ph: "0", name: "Anfängliche Tilgung der Anschlussfinanzierung in Prozent im Jahr" })}</label></div>
        <label class="block">Ablösen im Monat (freiwillig)${monat(`${p}${T}abloesung`, k.abloesung, "Ablösung des Folgekredits, Monat und Jahr")}</label>
        <label class="block">Ablösung bezahlen${wahl(`${p}${T}abloesungAus`, k.abloesungAus ?? "", ABLOESE_WAHL, "Woraus die Ablösung zuerst bezahlt wird")}</label>
        <p class="klein" data-anschluss-hinweis></p></div></div>`;
}

const personWahl = (f) => [["", "ohne Zuordnung"], ...liste(f.personen).map((p, i) => [String(i), p.name?.trim() || `Person ${i + 1}`])];
function htmlEinnahme(pfad, e, i, f, { miete = false, immoWahl = null } = {}) {
  const p = `${pfad}${T}${i}`;
  return `<div class="${miete ? "posten" : "karte"}">
      <div class="zeile z-kopf">${feld(`${p}${T}name`, e.name, { ph: miete ? "Name, z. B. Miete Wohnung 1" : "Name, z. B. Rente", name: "Name der Einnahme" })}${weg(pfad, i, miete ? "Miete" : "Einnahme")}</div>
      <div class="zeile z-zwei"><label>€ im Monat${feld(`${p}${T}betrag`, e.betrag, { mode: "decimal", name: "Betrag in € im Monat" })}</label>
        <label>Steigerung % im Jahr${feld(`${p}${T}steigerung`, e.steigerung, { mode: "decimal", ph: "wie Inflation", name: "Steigerung in Prozent im Jahr" })}</label></div>
      <div class="zeile z-zwei"><label>von (leer: läuft schon)${monat(`${p}${T}ab`, e.ab, "Beginn, Monat und Jahr")}</label>
        <label>bis (leer: ohne Ende)${monat(`${p}${T}bis`, e.bis, "Ende, Monat und Jahr")}</label></div>
      ${miete ? "" : `<label class="block">Gehört zu${wahl(`${p}${T}person`, e.person ?? "", personWahl(f), "Person, zu der die Einnahme gehört")}</label>`}
      ${immoWahl ? `<label class="block">Miete aus${wahl(`${p}${T}objekt`, e.objekt ?? "", immoWahl, "Immobilie, aus der die Miete kommt")}</label>` : ""}</div>`;
}

export function htmlEinstellungen(stand, f, info, thema = "start") {
  if (!stand || !f) return `<h1 class="titel">Einstellungen</h1><p class="untertitel">Noch kein Datenstand</p>${htmlGeraet(info)}`;
  const teil = (id, inhalt) => `<div data-thema-inhalt="${id}"${id === thema ? "" : " hidden"}>${inhalt}</div>`;

  // Immobilien des Formulars, für die Zuordnung freier Kredite und Einnahmen
  const immos = liste(f.immobilien).filter((w) => w.id).map((w) => [w.id, w.name?.trim() || "Immobilie"]);
  const immoWahl = immos.length ? [["", "keiner Immobilie"], ...immos] : null;

  // ---- Start
  const umgestellt = info.umgestellt ? `<section class="feld"><header><h2>Neue Fassung der App</h2></header>
      <p class="satz">Der Plan stammt aus der vorigen Fassung und ist umgerechnet. Bitte einmal durchgehen und speichern:</p>
      <ul class="schritte"><li>Bedarf ohne Kreditraten eintragen (Laufendes). Die Raten kommen von selbst dazu, solange ein Kredit läuft.</li>
        <li>Geburtsmonat eintragen; bisher war nur das Jahr bekannt.</li>
        <li>Kredite und Mieten ihrer Immobilie zuordnen (Bestand und Laufendes, Auswahl „Gehört zu“ und „Miete aus“).</li>
        <li>Eine Lebensversicherung als Auszahlung anlegen und den Kredit wählen, den sie tilgt; den bisherigen Eintrag unter „Weitere Werte“ entfernen.</li>
        <li>Zeitpunkte prüfen: Aus einem Alter wurde der Januar des Jahres. Was schon fällig war, steht im nächsten Monat.</li></ul></section>` : "";
  const projekt = `<section class="feld"><header><h2>Projekt</h2></header>${verdeckt("startNeu", f.startNeu ?? "")}
      <dl class="angaben">${info.projekt.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
      ${f.startNeu === "ja" ? `<p class="klein oben">Mit „Speichern“ wird der heutige Plan zum Startplan.</p>` : info.startplan ? `<button class="knopf zweit schmal" type="button" data-akt="start-neu">Heutigen Plan zum Startplan machen</button>` : ""}</section>`;
  const personen = liste(f.personen).map((p, i) => `<div class="zeile z-person">${feld(`personen${T}${i}${T}name`, p.name, { ph: `Name, z. B. ${i === 0 ? "ich" : "Partnerin"}`, name: "Name der Person" })}${monat(`personen${T}${i}${T}geburt`, p.geburt, "Geburtsmonat und Geburtsjahr")}${i > 0 ? weg("personen", i, "Person") : "<span></span>"}</div>`).join("");
  const start = `<section class="feld"><header><h2>Personen</h2></header>
      <p class="klein oben">Name und Geburtsmonat. Gerechnet wird in Monat und Jahr; das Alter steht nur als Hilfe daneben.</p>${personen}
      ${dazu("personen", "Person hinzufügen", "person")}</section>
    <section class="feld"><header><h2>Ende der Rechnung</h2></header>
      <label class="block">Gerechnet wird bis ${alterZu("ende")}${monat("ende", f.ende, "Ende der Rechnung, Monat und Jahr")}</label></section>${projekt}`;
  const startMitHinweis = umgestellt + start;

  // ---- Bestand
  const titel = new Map();
  for (const d of stand.depots ?? []) for (const p of d.positionen ?? []) if (!titel.has(p.isin)) titel.set(p.isin, p.name);
  const papiere = [...titel].map(([isin, name]) => `<label class="zeile z-papier"><span>${esc(name)}<span class="unter">${esc(isin)}</span></span>${wahl(`klassen${T}${isin}`, f.klassen[isin] ?? KLASSEN[0], KLASSEN_WAHL, `Assetklasse für ${name}`)}</label>`).join("");
  const namen = [...(stand.depots ?? []).map((d) => [schluesselDepot(d), d.name, "Depot"]), ...(stand.konten ?? []).map((k) => [schluesselKonto(k), k.name, [k.bank, k.nr].filter(Boolean).join(", ")])]
    .map(([key, name, zusatz]) => `<label class="zeile z-name"><span>${esc(name)}<span class="unter">${esc(zusatz)}</span></span>${feld(`namen${T}${key}`, f.namen[key], { ph: "eigener Name", name: `Eigener Name für ${name}` })}</label>`).join("");

  const immobilien = liste(f.immobilien).map((w, i) => {
    const p = `immobilien${T}${i}`;
    return `<div class="karte objekt">${verdeckt(`${p}${T}id`, w.id)}
      <div class="zeile z-kopf">${feld(`${p}${T}name`, w.name, { ph: "Name, z. B. Wohnung Musterstraße", name: "Name der Immobilie" })}${weg("immobilien", i, "Immobilie")}</div>
      <label class="block">Wert heute in €${feld(`${p}${T}wert`, w.wert, { mode: "decimal", name: "Wert heute in €" })}</label>
      <h3>Vermietung</h3>
      ${liste(w.mieten).map((m, k) => htmlEinnahme(`${p}${T}mieten`, m, k, f, { miete: true })).join("")}
      ${dazu(`${p}${T}mieten`, "Miete hinzufügen", "einnahme")}
      <h3>Finanzierung</h3>
      ${liste(w.kredite).map((k, n) => htmlKredit(`${p}${T}kredite`, k, n)).join("")}
      ${dazu(`${p}${T}kredite`, "Kredit hinzufügen", "kredit")}
      <h3>Verkauf</h3>
      <div class="zeile z-zwei"><label>Verkauf im Monat ${alterZu(`${p}${T}verkauf`)}${monat(`${p}${T}verkauf`, w.verkauf, "Verkauf, Monat und Jahr")}</label>
        <label>Kosten und Steuern in %${feld(`${p}${T}kosten`, w.kosten, { mode: "decimal", ph: "0", name: "Kosten und Steuern beim Verkauf in Prozent" })}</label></div>
      ${htmlZiele(p, w, "Erlös nach Tilgung der Kredite geht in")}</div>`;
  }).join("");

  // alle Kredite des Formulars, für die Auswahl „tilgt Kredit“
  const alleKredite = [...liste(f.immobilien).flatMap((w) => liste(w.kredite).map((k) => [k.id, `${k.name?.trim() || "Kredit"} (${w.name?.trim() || "Immobilie"})`])), ...liste(f.kredite).map((k) => [k.id, k.name?.trim() || "Kredit"])].filter(([id]) => id);
  const auszahlungen = liste(f.auszahlungen).map((w, i) => {
    const p = `auszahlungen${T}${i}`;
    return `<div class="karte objekt" data-auszahlung="${esc(p)}">${verdeckt(`${p}${T}id`, w.id)}
      <div class="zeile z-kopf">${feld(`${p}${T}name`, w.name, { ph: "Name, z. B. Lebensversicherung", name: "Name der Auszahlung" })}${weg("auszahlungen", i, "Auszahlung")}</div>
      <div class="zeile z-zwei"><label>Wert heute in €${feld(`${p}${T}wert`, w.wert, { mode: "decimal", ph: "0", name: "Wert heute in €" })}</label>
        <label>Erwartete Auszahlung in €${feld(`${p}${T}auszahlung`, w.auszahlung, { mode: "decimal", ph: "wie Wert + Rendite", name: "Erwartete Auszahlung in €" })}</label></div>
      <div class="zeile z-zwei"><label>Auszahlung im Monat ${alterZu(`${p}${T}verkauf`)}${monat(`${p}${T}verkauf`, w.verkauf, "Auszahlung, Monat und Jahr")}</label>
        <label>Kosten und Steuern in %${feld(`${p}${T}kosten`, w.kosten, { mode: "decimal", ph: "0", name: "Kosten und Steuern bei der Auszahlung in Prozent" })}</label></div>
      <label class="block">Assetklasse bis zur Auszahlung${wahl(`${p}${T}klasse`, w.klasse ?? "Sonstiges", WERT_KLASSEN, "Assetklasse")}</label>
      <label class="block">Tilgt den Kredit${wahl(`${p}${T}tilgt`, w.tilgt ?? "", [["", "keinen"], ...alleKredite], "Kredit, der aus der Auszahlung getilgt wird")}</label>
      <div data-zwischen hidden>
        <div class="zeile z-zwei"><label>Zwischenfinanzierung: Zins %${feld(`${p}${T}zins`, w.zins, { mode: "decimal", name: "Zins der Zwischenfinanzierung in Prozent im Jahr" })}</label>
          <label>Tilgung % im Jahr${feld(`${p}${T}tilgung`, w.tilgung, { mode: "decimal", ph: "0", name: "Tilgung der Zwischenfinanzierung in Prozent im Jahr" })}</label></div></div>
      <p class="klein" data-zwischen-hinweis></p>
      ${htmlZiele(p, w, "Was nach der Tilgung bleibt, geht in")}</div>`;
  }).join("");

  const werte = liste(f.werte).map((w, i) => {
    const p = `werte${T}${i}`;
    return `<div class="karte objekt">${verdeckt(`${p}${T}id`, w.id)}
      <div class="zeile z-kopf">${feld(`${p}${T}name`, w.name, { ph: "Name, z. B. Beteiligung", name: "Name des Werts" })}${weg("werte", i, "Wert")}</div>
      <div class="zeile z-wert">${feld(`${p}${T}wert`, w.wert, { mode: "decimal", ph: "Wert in €", name: "Wert in €" })}${wahl(`${p}${T}klasse`, w.klasse ?? "Sonstiges", WERT_KLASSEN, "Assetklasse")}</div>
      <label class="block">Laufend entnehmbar${wahl(`${p}${T}liquide`, w.liquide ?? "nein", [["nein", "nein, erst beim Verkauf"], ["ja", "ja, wie ein Depot"]], "Ob aus dem Wert laufend entnommen werden kann")}</label>
      <div class="zeile z-zwei"><label>Verkauf im Monat ${alterZu(`${p}${T}verkauf`)}${monat(`${p}${T}verkauf`, w.verkauf, "Verkauf, Monat und Jahr")}</label>
        <label>Kosten und Steuern in %${feld(`${p}${T}kosten`, w.kosten, { mode: "decimal", ph: "0", name: "Kosten und Steuern beim Verkauf in Prozent" })}</label></div>
      ${htmlZiele(p, w, "Erlös beim Verkauf geht in")}</div>`;
  }).join("");

  const bestand = `<section class="feld"><header><h2>Immobilien</h2></header>
      <p class="klein oben">Je Immobilie alles beisammen: Wert, Mieten, Kredite und der geplante Verkauf. Beim Verkauf endet die Miete, die Kredite werden aus dem Erlös getilgt.</p>${immobilien}
      ${dazu("immobilien", "Immobilie hinzufügen", "immobilie")}</section>
    <section class="feld"><header><h2>Auszahlungen</h2></header>
      <p class="klein oben">Zum Beispiel eine Lebensversicherung: was sie heute wert ist, wann sie ausgezahlt wird und welchen Kredit sie tilgt.</p>${auszahlungen}
      ${dazu("auszahlungen", "Auszahlung hinzufügen", "auszahlung")}</section>
    <section class="feld"><header><h2>Weitere Werte</h2></header>${werte}
      ${dazu("werte", "Wert hinzufügen", "wert")}</section>
    <section class="feld"><header><h2>Weitere Kredite</h2></header>
      <p class="klein oben">Kredite, die zu keiner Immobilie gehören.${immoWahl ? " Mit der Auswahl „Gehört zu“ wandert ein Kredit beim Speichern in die Karte der Immobilie." : ""}</p>${liste(f.kredite).map((k, i) => htmlKredit("kredite", k, i, immoWahl)).join("")}
      ${dazu("kredite", "Kredit hinzufügen", "kredit")}</section>
    ${papiere ? `<section class="feld"><header><h2>Assetklasse je Wertpapier</h2></header>${papiere}</section>` : ""}
    <section class="feld"><header><h2>Eigene Namen für Depots und Konten</h2></header>${namen}</section>`;

  // ---- Laufendes
  const phasen = liste(f.phasen).map((x, i) => `<div class="zeile z-phase">${monat(`phasen${T}${i}${T}ab`, x.ab, "ab Monat und Jahr")}${feld(`phasen${T}${i}${T}betrag`, x.betrag, { mode: "decimal", name: "Bedarf in € im Monat" })}${weg("phasen", i, "Zeile")}</div>`).join("");
  const ausgaben = liste(f.ausgaben).map((a, i) => `<div class="posten">
      <div class="zeile z-kopf">${feld(`ausgaben${T}${i}${T}name`, a.name, { ph: "Name, z. B. Versicherungen", name: "Name der festen Ausgabe" })}${weg("ausgaben", i, "Feste Ausgabe")}</div>
      <div class="zeile z-zwei"><label>€ im Monat${feld(`ausgaben${T}${i}${T}betrag`, a.betrag, { mode: "decimal", name: "Betrag in € im Monat" })}</label>
        <label>bis (leer: ohne Ende)${monat(`ausgaben${T}${i}${T}bis`, a.bis, "Ende, Monat und Jahr")}</label></div></div>`).join("");
  const laufendes = `<section class="feld"><header><h2>Bedarf</h2></header>
      <p class="klein oben">Was ihr im Monat zum Leben braucht, in heutiger Kaufkraft, ohne Kreditraten. Eine Zeile ohne Monat gilt ab sofort.</p>
      <div class="zeile z-phase kopf"><span>ab Monat</span><span>€ im Monat</span><span></span></div>${phasen}
      ${dazu("phasen", "Zeile hinzufügen", "phase")}</section>
    <section class="feld"><header><h2>Feste Ausgaben</h2></header>
      <label class="block">Die festen Ausgaben${wahl("ausgabenImBedarf", f.ausgabenImBedarf, [["ja", "sind im Bedarf enthalten (nur Übersicht)"], ["nein", "kommen zum Bedarf dazu"]], "Feste Ausgaben und Bedarf")}</label>${ausgaben}
      ${dazu("ausgaben", "Feste Ausgabe hinzufügen", "ausgabe")}</section>
    <section class="feld"><header><h2>Einnahmen</h2></header>
      <p class="klein oben">Netto im Monat, zum Beispiel Rente oder Gehalt. Mieten stehen bei der Immobilie.</p>${liste(f.einnahmen).map((e, i) => htmlEinnahme("einnahmen", e, i, f, { immoWahl })).join("")}
      ${dazu("einnahmen", "Einnahme hinzufügen", "einnahme")}</section>
    <section class="feld"><header><h2>Ist-Entnahmen</h2></header>
      <label class="block">Ist-Entnahme rechnen${wahl("istRechnung", f.istRechnung, [["brutto", "brutto: alle Abflüsse"], ["netto", "netto: abzüglich Zuflüsse"]], "Ist-Entnahme rechnen")}</label>
      <p class="zwischen">Einmalige Korrektur der Vergangenheit</p>
      <div class="zeile z-zwei"><label>von${feld(`korrektur${T}ab`, f.korrektur.ab, { art: "date", name: "Korrektur von" })}</label><label>bis${feld(`korrektur${T}bis`, f.korrektur.bis, { art: "date", name: "Korrektur bis" })}</label></div>
      <label class="block">Entnahmen in €${feld(`korrektur${T}betrag`, f.korrektur.betrag, { mode: "decimal", name: "Entnahmen im Zeitraum in €" })}</label></section>`;

  // ---- Ereignisse
  const einmal = (art) => liste(f.einmal).map((e, i) => (e.art === art ? `<div class="karte">
      <div class="zeile z-kopf">${feld(`einmal${T}${i}${T}name`, e.name, { ph: art === "zufluss" ? "Name, z. B. Erbe" : "Name, z. B. Dach", name: "Name der Zahlung" })}<input type="hidden" data-f="einmal${T}${i}${T}art" value="${art}">${weg("einmal", i, "Zahlung")}</div>
      <div class="zeile z-zwei"><label>im Monat ${alterZu(`einmal${T}${i}${T}am`)}${monat(`einmal${T}${i}${T}am`, e.am, "Monat und Jahr der Zahlung")}</label>
        <label>Betrag in €${feld(`einmal${T}${i}${T}betrag`, e.betrag, { mode: "decimal", name: "Betrag in €" })}</label></div>
      ${art === "zufluss" ? htmlZiele(`einmal${T}${i}`, e, "Die Zahlung fließt in") : ""}</div>` : "")).join("");
  const ereignisse = `<section class="feld"><header><h2>Einmalige Einnahmen</h2></header>
      <p class="klein oben">Zum Beispiel ein Erbe oder ein Firmenverkauf. Verkäufe und Auszahlungen von Objekten stehen im Bestand.</p>${einmal("zufluss")}
      ${dazu("einmal", "Einnahme hinzufügen", "zufluss")}</section>
    <section class="feld"><header><h2>Einmalige Ausgaben</h2></header>${einmal("abfluss")}
      ${dazu("einmal", "Ausgabe hinzufügen", "abfluss")}</section>`;

  // ---- Annahmen
  const renditen = `<label class="zeile z-rendite"><span>Allgemein<span class="unter">gilt, wo unten nichts steht; ${empfehlung(EMPFEHLUNG.renditeAllgemein)}</span></span>${feld("renditeAllgemein", f.renditeAllgemein, { mode: "decimal", name: "Rendite allgemein in Prozent" })}<span>%</span></label>`
    + RENDITE_FELDER.map(([k, name]) => `<label class="zeile z-rendite"><span>${esc(name)}<span class="unter">${empfehlung(EMPFEHLUNG.renditen[k])}</span></span>${feld(`renditen${T}${k}`, f.renditen[k], { mode: "decimal", ph: f.renditeAllgemein, name: `Rendite ${name} in Prozent` })}<span>%</span></label>`).join("");
  const annahmen = `<section class="feld"><header><h2>Rendite je Assetklasse</h2></header>
      <p class="klein oben">Annahme pro Jahr, nach Kosten.</p>${renditen}
      <button class="knopf zweit schmal" type="button" data-akt="empfehlungen">Empfehlungen eintragen</button></section>
    <section class="feld"><header><h2>Inflation, Steuern, Überbrückung</h2></header>
      <label class="block">Inflation in % im Jahr, ${empfehlung(EMPFEHLUNG.inflation)}${feld("inflation", f.inflation, { mode: "decimal", ph: "ohne", name: "Inflation in Prozent im Jahr" })}</label>
      <label class="block">Steuern auf Erträge der Depots und Konten in %${feld("steuer", f.steuer, { mode: "decimal", ph: "ohne", name: "Steuern auf Erträge in Prozent" })}</label>
      <label class="block">Zins für die Überbrückung einer Lücke in % im Jahr${feld("ueberbrueckung", f.ueberbrueckung, { mode: "decimal", name: "Zins für die Überbrückung in Prozent im Jahr" })}</label>
      <label class="block">Lücken im Plan${wahl("lueckenOk", f.lueckenOk ?? "nein", [["nein", "melden"], ["ja", "werden überbrückt (bewusst gewählt)"]], "Umgang mit Lücken im Plan")}</label></section>
    <section class="feld"><header><h2>Entnahmen</h2></header>
      <label class="block">Woraus wird entnommen?${wahl("reihenfolge", f.reihenfolge, [["konten_zuerst", "zuerst Konten, dann anteilig"], ["anteilig", "anteilig aus allen Klassen"]], "Reihenfolge der Entnahmen")}</label></section>
    <section class="feld"><header><h2>Schwankung je Assetklasse</h2></header>
      <p class="klein oben">Für die Erfolgsquote, in Prozentpunkten. Leer heißt Vorgabe.</p>
      ${RENDITE_FELDER.map(([k, name]) => `<label class="zeile z-rendite"><span>${esc(name)}</span>${feld(`schwankungen${T}${k}`, f.schwankungen?.[k], { mode: "decimal", ph: zeigeProzent(SCHWANKUNG[k]), name: `Schwankung ${name} in Prozentpunkten` })}<span>%</span></label>`).join("")}</section>`;

  return `<h1 class="titel">Einstellungen</h1><p class="untertitel">gelten für alle Geräte mit dem Kennwort</p>
    <form class="einst" data-form="einstellungen" novalidate>
    ${teil("start", startMitHinweis)}${teil("bestand", bestand)}${teil("laufendes", laufendes)}${teil("ereignisse", ereignisse)}${teil("annahmen", annahmen)}
    </form>
    ${teil("geraet", htmlGeraet(info))}`;
}

/**
 * Abhängige Anzeigen im Formular, nach dem Zeichnen und bei jeder Eingabe:
 *  – Kredit: Zins, Tilgung und Ablösung gibt es nur bei „Anschlussfinanzierung“; darunter die Rate, die sich ergibt.
 *  – Auszahlung: Zins und Tilgung der Zwischenfinanzierung nur, wenn sie nach dem Vertragsende des Kredits kommt.
 *  – Alter der ersten Person neben einem Datum.
 * gewechselt: das Feld, das eben geändert wurde (beim Wechsel einer Auswahl werden abhängige Felder geleert).
 */
export function zeigeAbhaengiges(root, gewechselt = null) {
  const wert = (pfad) => root.querySelector(`[data-f="${CSS.escape(pfad)}"]`)?.value ?? "";
  const el = (pfad) => root.querySelector(`[data-f="${CSS.escape(pfad)}"]`);
  const kredite = new Map(); // Kennung -> { name, ende, rest, eigenerAnschluss }
  for (const box of root.querySelectorAll("[data-kredit]")) {
    const p = box.dataset.kredit, an = wert(`${p}${T}amEnde`) === "anschluss", teil = box.querySelector("[data-anschluss]");
    kredite.set(wert(`${p}${T}id`), { name: wert(`${p}${T}name`).trim() || "Kredit", ende: leseMonat(wert(`${p}${T}ende`)), rest: leseZahl(wert(`${p}${T}restAmEnde`)), an });
    if (!an && gewechselt === el(`${p}${T}amEnde`)) for (const n of ["zins", "tilgung", "abloesung", "abloesungAus"]) el(`${p}${T}${n}`).value = "";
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
      ? "Restschuld am Ende, Zins und Tilgung eintragen: Daraus ergibt sich die neue Rate."
      : `Neuer Kredit über ${eur(rest)}${ende ? ` nach dem Vertragsende ${zeigeMonat(ende)}` : ""}: Rate ${eur(a.rate)} im Monat, ${dauer}.`;
  }
  for (const box of root.querySelectorAll("[data-auszahlung]")) {
    const p = box.dataset.auszahlung, k = kredite.get(wert(`${p}${T}tilgt`)), am = leseMonat(wert(`${p}${T}verkauf`)), teil = box.querySelector("[data-zwischen]"), hinweis = box.querySelector("[data-zwischen-hinweis]");
    const spaeter = Boolean(k && k.ende && am && am > k.ende), fragen = spaeter && !k.an;
    if (!fragen && (gewechselt === el(`${p}${T}tilgt`) || gewechselt === el(`${p}${T}verkauf`))) for (const n of ["zins", "tilgung"]) el(`${p}${T}${n}`).value = "";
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
  const geburt = leseMonat(wert(`personen${T}0${T}geburt`), 1900);
  for (const span of root.querySelectorAll("[data-alter-zu]")) {
    const a = alterIn(geburt, leseMonat(wert(span.dataset.alterZu)));
    span.textContent = a === null || a < 0 ? "" : `(Alter ${a})`;
  }
}

/** Leiste über den Abteilungen: Wirkung der Eingaben und Speichern. Inhalt setzt die Steuerung (app.js). */
export function htmlAktion() {
  return `<div class="aktion" data-aktion><p class="wirkung" data-wirkung role="status"></p>
    <div class="knoepfe"><button class="knopf zweit" type="button" data-akt="verwerfen" disabled>Verwerfen</button><button class="knopf" type="button" data-akt="speichern" disabled>Speichern</button></div></div>`;
}

/** Liest alle Felder in die Formularstruktur (Texte, wie sie dastehen). Listen werden zu Feldern (Arrays). */
export function leseForm(root) {
  const f = { personen: [], phasen: [], einnahmen: [], ausgaben: [], einmal: [], kredite: [], immobilien: [], auszahlungen: [], werte: [], renditen: {}, schwankungen: {}, korrektur: {}, klassen: {}, namen: {} };
  for (const el of root.querySelectorAll("[data-f]")) {
    const teile = el.dataset.f.split(T);
    let o = f;
    for (let i = 0; i < teile.length - 1; i++) {
      const k = /^\d+$/.test(teile[i]) ? Number(teile[i]) : teile[i];
      if (o[k] === undefined) o[k] = /^\d+$/.test(teile[i + 1]) ? [] : {};
      o = o[k];
    }
    o[teile[teile.length - 1]] = el.value;
  }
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
const leererKredit = () => ({ id: kennung("k"), objekt: "", name: "", heute: "", ende: "", restAmEnde: "", rate: "", amEnde: "", zins: "", tilgung: "", abloesung: "", abloesungAus: "" });
export const LEERE_ZEILE = {
  person: () => ({ name: "", geburt: "" }),
  phase: () => ({ ab: "", betrag: "" }),
  einnahme: () => ({ objekt: "", name: "", ab: "", bis: "", betrag: "", steigerung: "", person: "" }),
  ausgabe: () => ({ name: "", betrag: "", bis: "" }),
  zufluss: () => ({ name: "", am: "", art: "zufluss", betrag: "", ziele: [] }),
  abfluss: () => ({ name: "", am: "", art: "abfluss", betrag: "", ziele: [] }),
  kredit: leererKredit,
  immobilie: () => ({ id: kennung("w"), name: "", wert: "", verkauf: "", kosten: "", ziele: [], mieten: [], kredite: [] }),
  auszahlung: () => ({ id: kennung("w"), name: "", klasse: "Sonstiges", wert: "", verkauf: "", auszahlung: "", tilgt: "", zins: "", tilgung: "", kosten: "", ziele: [] }),
  wert: () => ({ id: kennung("w"), name: "", klasse: "Sonstiges", wert: "", liquide: "nein", verkauf: "", kosten: "", ziele: [] }),
  ziel: () => ({ klasse: "", anteil: "" }),
};
