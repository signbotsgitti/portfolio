// Tragweite – die vier Abteilungen als HTML und ihre Zeichnungen (SVG). Gerechnet wird in lib/rechnung.js.
// Aufbau jeder Karte: zuerst die Kernaussage (groß), darunter ein Satz, dann die Zeichnung und die Zahlen dazu.
// Breiten von Balken stehen als SVG-Attribute im HTML (die Content-Security-Policy verbietet Inline-Styles);
// Kurven werden in echter Pixelbreite gezeichnet (zeichne).
import { eur, prozent, prozentVz, zahl, monat, monatJahr, datum, ergebnis, ueberblick, entnahmenJahr, quoteText, fehlbetrag, tageZwischen, EREIGNIS_WORT } from "./lib/stand.js";
import { SCHLUESSEL } from "./lib/rechnung.js";
import { kontoKennung, depotKennung } from "./lib/messung.js";
import { vorhersage, vorhersageFluessig } from "./lib/plan.js";
import { wegeFuerLuecke } from "./lib/optimierung.js";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const icon = (id) => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
const vz = (n) => (n > 0.005 ? "plus" : n < -0.005 ? "minus" : "");
const stueck = (n) => new Intl.NumberFormat("de-DE", { maximumFractionDigits: 3 }).format(n);
const satzProzent = (x) => new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 2 }).format(x * 100) + " %";
/** Alter der ersten Person in einem Kalenderjahr, als „Max 59“ bzw. „Alter 59“ (leer ohne Geburtsjahr). */
const erstName = (r) => esc(r.plan.personen?.[0]?.name?.trim() || "Alter");
const alterZusatz = (r, jahr) => (r.geburtsjahr === null ? "" : `${erstName(r)} ${jahr - r.geburtsjahr}`);
/** Alter der ersten Person heute (auf den Monat genau). */
const alterHeute = (r) => (r.alter === null ? "" : `${erstName(r)} ${r.alter}`);
/** Zeitpunkt einer Angabe "JJJJ-MM" als Jahreszahl mit Bruchteil (Monatsende). */
const xIso = (iso) => Number(String(iso).slice(0, 4)) + Number(String(iso).slice(5, 7)) / 12;
const MONATSNAME = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
const und = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} und ${l[l.length - 1]}` : l[0] ?? "");

export const ABTEILUNGEN = [
  { id: "ueberblick", name: "Überblick", icon: "i-tab-ueberblick" },
  { id: "vermoegen", name: "Vermögen", icon: "i-tab-vermoegen" },
  { id: "entnahmen", name: "Entnahmen", icon: "i-tab-entnahmen" },
  { id: "plan", name: "Plan", icon: "i-tab-plan" },
];

const URTEIL = {
  im_plan: { klasse: "gut", icon: "i-check", text: "Im Plan" },
  leicht_ueber: { klasse: "achtung", icon: "i-up", text: "Leicht über Plan" },
  ueber: { klasse: "schlecht", icon: "i-up", text: "Über Plan" },
  offen: { klasse: "offen", icon: "i-dot", text: "Noch keine Werte" },
  beginnt: { klasse: "offen", icon: "i-dot", text: "Jahr beginnt" },
};
const marke = (klasse, ic, text) => `<span class="urteil ${klasse}">${icon(ic)}${text}</span>`;

export const KURZ = (klasse) => klasse.replace(/ ?[&(].*$/, "").trim(); // „Aktien & Aktienfonds“ -> „Aktien“, „Konten (Liquidität)“ -> „Konten“
/** CSS-Klasse der Farbe einer Assetklasse. */
const kl = (klasse) => `kl-${SCHLUESSEL[klasse] ?? "sonstiges"}`;
const klassenVon = (r) => [...r.klassen].filter((k) => Math.abs(k.wert) >= 0.5).sort((a, b) => b.wert - a.wert);

/**
 * Balken als SVG: teile [{ klasse, anteil }] nebeneinander, Breiten in Prozent; dahinter die Spur.
 * klasse ist eine CSS-Klasse (z. B. "k kl-aktien", "gold", "neutral").
 */
function bahn(teile, zusatz = "") {
  let x = 0, html = "";
  for (const t of teile) {
    const w = Math.max(0, Math.min(1 - x, t.anteil));
    if (w > 0.0005) html += `<rect class="${t.klasse}" x="${(x * 100).toFixed(2)}%" y="0" width="${(w * 100).toFixed(2)}%" height="100%" rx="2"/>`;
    x += w;
  }
  return `<svg class="bahn ${zusatz}" aria-hidden="true" focusable="false"><rect class="spur" x="0" y="0" width="100%" height="100%" rx="2"/>${html}</svg>`;
}
const balken1 = (klasse, anteil, zusatz = "") => bahn([{ klasse, anteil }], zusatz);

/** Urteil, Kernaussage und Satz zur Reichweite. real: Fehlbetrag in heutiger Kaufkraft (sonst in Euro von dann). */
function reichweiteVon(r, real = true) {
  const bis = monatJahr(r.ende), kk = r.inflation > 0 ? (real ? " in heutiger Kaufkraft" : " in künftigen Euro") : "";
  if (r.aufgebrauchtAb) return { urteil: marke("schlecht", "i-warn", "Reicht nicht"), kern: `Aufgebraucht ${monatJahr(r.aufgebrauchtAb)}`,
    satz: `Mit dem Plan ist das Vermögen ${monatJahr(r.aufgebrauchtAb)} aufgebraucht, nach Darlehen und Fehlbetrag. Gerechnet wird bis ${bis}.` };
  const l = r.luecken[0];
  if (l) {
    const mehr = r.luecken.length > 1 ? ` Danach ${r.luecken.length === 2 ? "folgt eine weitere Lücke" : `folgen ${r.luecken.length - 1} weitere Lücken`}.` : "";
    return { urteil: marke("achtung", "i-warn", `Lücke ab ${monatJahr(l.von)}`), kern: `Reicht bis ${bis}`,
      satz: `Das Vermögen bleibt, aber ${l.von === l.bis ? `im ${monatJahr(l.von)}` : `von ${monatJahr(l.von)} bis ${monatJahr(l.bis)}`} fehlen flüssige Mittel: bis zu ${eur(fehlbetrag(l, r.inflation > 0 && real))}${kk}.${mehr}` };
  }
  return { urteil: marke("gut", "i-check", "Ohne Lücke"), kern: `Reicht bis ${bis}`, satz: `Mit dem Plan reicht das Vermögen ohne Lücke bis ${bis}.` };
}

// ---------------------------------------------------------------- Erfolgsquote (kommt nachträglich vom Rechner im Hintergrund)
const WARTET = "wird gerechnet …", OHNE = "Die Erfolgsquote ließ sich auf diesem Gerät nicht rechnen.";
const qt = (q) => `${quoteText(q)} %`;
const AUSGANG = (e) => [["gut", e.ohneLuecke, "ohne Lücke"], ["achtung", e.mitLuecke, "mit zeitweiser Lücke"], ["schlecht", e.aufgebraucht, "aufgebraucht"]];
function htmlTrio(z) {
  if (z?.fehler) return `<p class="klein">${OHNE}</p>`;
  if (!z?.erfolg) return `<p class="klein satz wartet">Erfolgsquote ${WARTET}</p>`;
  return `<div class="trio ohne-linie">${AUSGANG(z.erfolg).map(([k, q, t]) => `<div><p class="wie">${qt(q)}</p><p class="was"><span class="farbe ${k}"></span>${t}</p></div>`).join("")}</div>`;
}
/** Überblick: die Erfolgsquote in einer Zeile, darunter die drei Ausgänge. */
const htmlQuoteKurz = (z) => (z?.erfolg ? `<p class="quote-zeile"><span>Erfolgsquote</span><b>${qt(z.erfolg.quote)}</b></p>` : "") + htmlTrio(z);
function htmlErfolgPlan(stand, z) {
  if (z?.fehler) return `<p class="satz">${OHNE}</p>`;
  if (!z?.erfolg) return `<p class="satz wartet">Die Verläufe werden gerechnet …</p>`;
  const e = z.erfolg, r = ergebnis(stand);
  return `<p class="kern gross">${qt(e.quote)}</p>
    <p class="satz">In ${quoteText(e.quote)} von 100 Verläufen mit schwankenden Renditen reicht das Vermögen bis ${monatJahr(r.ende)}.</p>
    <div class="quote-balken">${bahn(AUSGANG(e).map(([k, q]) => ({ klasse: k, anteil: q })), "dick")}</div>
    ${htmlTrio(z)}
    ${e.lueckeJedesZehnte ? `<p class="ergebnis">In jedem zehnten Verlauf beginnt eine Lücke schon ${monatJahr(e.lueckeJedesZehnte)}.</p>` : ""}`;
}
function htmlErfolgTabelle(stand, z) {
  if (z?.fehler) return `<p class="satz">${OHNE}</p>`;
  if (!z?.tabelle) return `<p class="satz wartet">Die Fälle werden gerechnet …</p>`;
  // je Fall die Erfolgsquote und darunter die Aufteilung der Verläufe (kurze Wörter, damit es bis 320 px in die Zeile passt)
  const KURZWORT = { gut: "ohne Lücke", achtung: "mit Lücke", schlecht: "aufgebraucht" };
  return `<p class="klein oben">Je Fall die Erfolgsquote, darunter die Aufteilung der Verläufe. Mit Lücke heißt: Das Vermögen reicht, aber zeitweise fehlen flüssige Mittel.</p>
    <ul class="faelle">${z.tabelle.map((t) => {
    const luecke = t.aufgebrauchtAb ? `aufgebraucht ${monatJahr(t.aufgebrauchtAb)}` : t.lueckeAb ? `Lücke ab ${monatJahr(t.lueckeAb)}` : "keine Lücke";
    const geteilt = t.mitLuecke !== undefined && t.mitLuecke !== null, teile = AUSGANG(t);
    return `<li class="${t.id === "plan" ? "plan" : ""}"><span class="name"><span>${esc(t.name)}</span><span class="unter">${luecke}, ohne Lücke möglich ${eur(t.nachhaltig)}</span></span>
      ${geteilt ? bahn(teile.map(([k, q]) => ({ klasse: k, anteil: q }))) : balken1(t.id === "plan" ? "gold" : "neutral", t.quote)}<span class="quote">${qt(t.quote)}</span>
      ${geteilt ? `<p class="legende aufteilung">${teile.map(([k, q]) => `<span class="eintrag"><span class="farbe ${k}"></span>${qt(q)} ${KURZWORT[k]}</span>`).join("")}</p>` : ""}</li>`;
  }).join("")}</ul>${htmlErreichtHinweis(ergebnis(stand), z.tabelle.some((t) => t.id === "erreicht"))}`;
}
/** Unter der Tabelle: was die Zeile „Renditen wie erreicht“ bedeutet, oder ab wann es sie gibt. */
function htmlErreichtHinweis(r, da) {
  const m = r.messung;
  if (!m) return "";
  if (da) return `<p class="klein" data-erreicht>„Renditen wie erreicht“: Die gemessenen Klassen laufen mit ihrer erreichten Rendite weiter (hochgerechnet aus ${m.tage} Tagen), alle anderen mit dem Ziel.</p>`;
  return `<p class="klein" data-erreicht>Die Zeile „Renditen wie erreicht“ kommt dazu, sobald 180 Tage gemessen sind (bisher ${m.tage}).</p>`;
}
function htmlLegende(r, z, mitKlassen = false) {
  return [`<span class="eintrag"><span class="farbe gold"></span>${mitKlassen ? "Vermögen nach Darlehen" : "Plan"}</span>`,
    z?.erfolg ? `<span class="eintrag"><span class="farbe band"></span>8 von 10 Verläufen</span>` : "",
    r.luecken.length ? `<span class="eintrag"><span class="farbe luecke"></span>Lücke</span>` : ""].join("");
}
const ERFOLG_TEILE = {
  trio: (stand, z) => htmlQuoteKurz(z), plan: htmlErfolgPlan, tabelle: htmlErfolgTabelle, sicher: (stand, z) => htmlSicher(ergebnis(stand), z),
  "legende-rw": (stand, z) => htmlLegende(ergebnis(stand), z), legende: (stand, z) => htmlLegende(ergebnis(stand), z, true), vorschlaege: (stand, z) => htmlVorschlaege(stand, z),
};
/** Trägt die Ergebnisse des Rechners in die schon gezeigte Seite ein (ohne sie neu aufzubauen). */
export function fuelleErfolg(root, stand, z) {
  for (const el of root.querySelectorAll("[data-erfolg]")) { const f = ERFOLG_TEILE[el.dataset.erfolg]; if (f) el.innerHTML = f(stand, z); }
}

// ---------------------------------------------------------------- Entnahmen im Jahr (Überblick und Entnahmen)
/**
 * Satz unter der Jahreskarte: Schnitt seit Beginn der Zählung gegen den Monatsplan, der jetzt gilt. Es ist derselbe
 * Monatsplan wie im Jahresplan der Karte (ein Stand); dazu, woraus er sich ergibt.
 */
function grundText(e) {
  const aufteilung = `Ausgaben ${eur(e.bedarf)}, davon ${eur(e.einnahmen)} aus Einnahmen`;
  return e.ist !== null && e.seit
    ? `Im Schnitt seit ${datum(e.seit)} ${eur(e.ist)} im Monat entnommen${e.rechnung === "netto" ? " (Zuflüsse von außen abgezogen)" : ""}, geplant ${eur(e.plan)}: ${aufteilung}.`
    : `Geplant ${eur(e.plan)} im Monat: ${aufteilung}.`;
}
function htmlJahr(stand, heute, { titel, mitMonaten }) {
  const j = entnahmenJahr(stand), e = ueberblick(stand, heute).entnahmen;
  if (!j) return `<section class="feld"><header><h2>${titel(new Date().getFullYear())}</h2>${marke("offen", "i-dot", URTEIL.offen.text)}</header>
    <p class="satz">Es gibt noch keine gezählten Entnahmen. Sie erscheinen, sobald Buchungen aus dem Bank-Hub oder vom Surface da sind.</p>${mitMonaten ? `<p class="klein">${grundText(e)}</p>` : ""}</section>`;
  const ur = URTEIL[j.status === "offen" ? "beginnt" : j.status], d = j.differenz;
  const kern = Math.abs(d) < 0.5 ? "Genau im Plan" : d < 0 ? `${eur(-d)} unter Plan` : `${eur(d)} über Plan`;
  const seit = j.start > `${j.jahr}-01-01` ? ` Gezählt seit ${datum(j.start)}.` : "";
  let monate = "";
  if (mitMonaten) {
    const zurueck = j.monate.filter((m) => m.rein >= 0.5).map((m) => `${eur(m.rein)} im ${MONATSNAME[Number(m.monat.slice(5, 7)) - 1]}`);
    const z = stand.zaehlung ?? {};
    monate = `<h3>Je Monat</h3><svg class="zeichnung" data-zeichnung="monate" role="img" aria-label="Entnahmen je Monat ${j.jahr} gegen den Plan von ${eur(j.planMonat)} im Monat"></svg>
      <p class="klein">${zurueck.length ? `Zurück kamen ${und(zurueck)}${j.brutto ? "; sie sind nicht abgezogen (Zählweise brutto)" : ""}. ` : ""}${z.quelle === "bankhub"
        ? `Gezählt ${z.buchungen ?? 0} Buchungen aus dem Bank-Hub, ohne Überweisungen zwischen eigenen Konten (${(z.umbuchungen ?? 0) + (z.anSurface ?? 0)}), Wertpapiergeschäfte (${z.wertpapiere ?? 0}), Zinsen und Ausschüttungen (${z.ertraege ?? 0}) und Buchungen, die du als keine Entnahme markiert hast (${z.markiert ?? 0}).`
        : `Gezählt ${z.buchungen ?? 0} Buchungen, ohne Überweisungen zwischen eigenen Konten (${z.umbuchungen ?? 0}), Wertpapiergeschäfte und doppelte Buchungen (${z.dubletten ?? 0}).`}</p>${htmlMonatsTabelle(ergebnis(stand))}`;
  }
  return `<section class="feld"><header><h2>${titel(j.jahr)}</h2>${marke(ur.klasse, ur.icon, ur.text)}</header>
    <p class="kern">${kern}</p>
    <p class="satz">Bis heute ${eur(j.ist)} entnommen, geplant waren ${eur(j.soll)}.${seit}</p>
    <svg class="zeichnung" data-zeichnung="jahr" role="img" aria-label="Entnahmen ${j.jahr} aufsummiert: ${eur(j.ist)} bis heute gegen ${eur(j.soll)} laut Plan; Plan im Jahr ${eur(j.jahresplan)}"></svg>
    ${monate}
    <div class="trio"><div><p class="was">Plan bis heute</p><p class="wie">${eur(j.soll)}</p></div><div><p class="was">Entnommen</p><p class="wie">${eur(j.ist)}</p></div>
      <div><p class="was">${j.frei >= 0 ? "Noch frei" : "Darüber"}</p><p class="wie${j.frei < 0 ? " minus" : ""}">${eur(Math.abs(j.frei))}</p></div></div>
    ${mitMonaten ? `<p class="klein">${grundText(e)}</p>` : ""}</section>`;
}

/** Alle gezählten Monate seit Beginn der Zählung als aufklappbare Tabelle (unter den Säulen der Jahreskarte). */
function htmlMonatsTabelle(r) {
  const zeilen = r.monate.map((m) => `<tr><td>${monat(m.monat)}</td><td class="r">${zahl(m.raus)}</td><td class="r">${m.rein > 0 ? zahl(m.rein) : "–"}</td></tr>`).join("");
  if (!zeilen) return "";
  return `<details class="klappe leise"><summary>${icon("i-weiter").replace("<svg", '<svg class="pfeil"')}<span>Alle Monate als Tabelle</span></summary>
    <table class="tab"><thead><tr><th>Monat</th><th class="r">Entnahmen in €</th><th class="r">Zuflüsse</th></tr></thead><tbody>${zeilen}</tbody>
    <tfoot><tr class="summe"><td>Zusammen</td><td class="r">${zahl(r.abfluss)}</td><td class="r"></td></tr></tfoot></table></details>`;
}

// ---------------------------------------------------------------- Überblick
const kurzName = (name) => { const n = String(name ?? "").replace(/^(Darlehen|Kredit)\s+/i, "").trim(); return n || name; };
export function htmlUeberblick(stand, heute, zufall = null) {
  const u = ueberblick(stand, heute), r = ergebnis(stand), plan = r.plan;
  const klassen = klassenVon(r);
  const aktiva = klassen.map((k) => `<li class="${kl(k.name)}"><span class="farbe"></span><span class="name">${esc(KURZ(k.name))}</span><span class="wert">${zahl(k.wert)}</span></li>`).join("");
  const schulden = (plan.schulden ?? []).map((k, i) => ({ name: k.name, wert: r.kredite[i]?.h0 ?? k.heute })).filter((k) => k.wert >= 0.5);
  const passiva = schulden.length ? schulden.map((k) => `<li><span class="farbe schuld"></span><span class="name">${esc(kurzName(k.name))}</span><span class="wert">${zahl(k.wert)}</span></li>`).join("") : `<li class="leer">keine</li>`;
  const g = Math.max(u.gesamt, 1);
  const rw = reichweiteVon(r, true);
  return `<h1 class="unsichtbar">Überblick</h1>
    <section class="netto" aria-label="${u.schulden > 0 ? "Nettovermögen" : "Gesamtvermögen"}">
      <p class="wort">${u.schulden > 0 ? "Nettovermögen" : "Gesamtvermögen"}</p>
      <p class="zahl">${zahl(u.netto)}<span class="waehrung">€</span></p>
      <p class="klein">${u.schulden > 0 ? "Vermögen abzüglich Darlehen" : "Vermögen ohne Darlehen"}</p>
      ${r.weitere >= 0.5 ? `<p class="klein" data-teilung>${u.schulden > 0 ? "Vor Darlehen: gemessen" : "Davon gemessen"} ${eur(r.depots + r.konten)} (Depots und Konten), eingetragen ${eur(r.weitere)} (Immobilien und weitere Werte).</p>` : ""}
    </section>
    <section class="bilanz" aria-label="Bilanz: Vermögen und Darlehen">
      <div class="konto"><h2>Vermögen</h2><ul>${aktiva}</ul>${bahn(klassen.map((k) => ({ klasse: `k ${kl(k.name)}`, anteil: Math.max(0, k.wert) / g })))}<p class="summe">${eur(u.gesamt)}</p></div>
      <div class="konto"><h2>Darlehen</h2><ul>${passiva}</ul>${balken1("neutral", u.schulden / g)}<p class="summe">${eur(u.schulden)}</p></div>
    </section>
    ${htmlJahr(stand, heute, { titel: (j) => `Entnahmen ${j}`, mitMonaten: false })}
    <section class="feld"><header><h2>Reichweite</h2>${rw.urteil}</header>
      <p class="kern">${rw.kern}</p>
      <p class="satz">${rw.satz}</p>
      <svg class="zeichnung" data-zeichnung="reichweite" role="img" aria-label="Vermögen nach Darlehen bis ${monatJahr(r.ende)}${r.inflation > 0 ? " in heutiger Kaufkraft" : ""}, mit Bandbreite der Verläufe; Ereignisse als Striche an der Zeitachse"></svg>
      <p class="legende" data-erfolg="legende-rw">${htmlLegende(r, zufall)}</p>
      <div data-erfolg="trio" aria-live="polite">${htmlQuoteKurz(zufall)}</div>
      ${r.luecken.length ? `<button class="umschalter breit" type="button" data-akt="tab" data-tab="plan" data-ziel="luecke">Lücke schließen: Wege ansehen</button>` : ""}
    </section>`;
}

// ---------------------------------------------------------------- Vermögen
/** Was am Vertragsende eines Kredits geschieht, als Marke. */
function amEndeText(k, plan) {
  const wert = (plan.werte ?? []).find((w) => w.tilgt && w.tilgt === k.id);
  if (!(k.restAmEnde > 0)) return "";
  if (wert) return `dann aus ${esc(wert.name)} ${monatJahr(wert.verkauf)}`;
  if (k.anschluss) return `dann Anschluss ${stueck(k.anschluss.zins)} % / ${stueck(k.anschluss.tilgung)} %${k.anschluss.abloesung ? `, Ablösung ${monatJahr(k.anschluss.abloesung)}${k.anschluss.abloesungAus ? ` aus ${esc(KURZ(k.anschluss.abloesungAus))}` : ""}` : ""}`;
  return `dann ${eur(k.restAmEnde)} zu tilgen${k.tilgungAus ? ` aus ${esc(KURZ(k.tilgungAus))}` : ""}`;
}
const chips = (l) => (l.filter(Boolean).length ? `<span class="chips">${l.filter(Boolean).map((t) => `<span class="chip">${t}</span>`).join("")}</span>` : "");
/**
 * Gesamtrendite je Jahr: aus dem Startwert zum Jahresbeginn (einmal im Jahr eingetragen), dem heutigen Wert von Depots
 * und Konten und den Geldflüssen dazwischen. Nur mit Bank-Hub. Abgeschlossene Jahre stehen als Zeile darunter.
 * Dazu zwei Eingaben: welche Depots und Konten zählen (Startwert, Endwert und Geldflüsse gelten für dieselben), und
 * Depotüberträge von Hand (Wertpapiere, die ohne Geldbuchung kamen oder gingen).
 */
function htmlGesamtrendite(r, stand) {
  if (!r.messung) return "";
  const jahr = Number(String(r.istBis ?? r.heute).slice(0, 4)), start = r.startwerte ?? {}, liste = r.jahresrenditen ?? [];
  const betrag = (x) => x.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const formular = (j) => `<form data-form="startwert" data-jahr="${j}" novalidate>
      <div class="zeile"><label class="f b2"><span class="bez"><span>Stichtag</span></span><input class="eingabe ein" type="text" inputmode="numeric" name="tag" value="${start[j] ? datum(start[j].d) : `31.12.${j - 1}`}" autocomplete="off" aria-label="Stichtag des Startwerts ${j}"></label>
        <label class="f b2"><span class="bez"><span>Wert in €</span></span><input class="eingabe ein" type="text" inputmode="decimal" name="wert" value="${start[j] ? betrag(start[j].wert) : ""}" autocomplete="off" aria-label="Startwert ${j} in Euro"></label></div>
      <p class="klein" data-meldung aria-live="polite"></p>
      <div class="reihe"><button class="knopf zweit schmal" type="submit">Übernehmen</button></div></form>`;
  const x = liste.find((y) => y.jahr === jahr);
  const pfeil = icon("i-weiter").replace("<svg", '<svg class="pfeil"');

  // Was zur Rendite zählt: je Depot und Konto wählbar
  const ohne = new Set(r.umfangOhne ?? []), hubDa = (stand?.konten ?? []).some((k) => k.imHub), gesehen = new Set();
  const posten = [...(stand?.depots ?? []).map((d) => ({ key: depotKennung(d), name: d.name, zusatz: ["Depot", d.nr && !String(d.name).includes(d.nr) ? d.nr : ""].filter(Boolean).join(", "), ohneHub: false })),
    ...(stand?.konten ?? []).map((k) => ({ key: kontoKennung(k), name: k.name, zusatz: [k.bank, k.nr].filter(Boolean).join(", "), ohneHub: hubDa && !k.imHub }))]
    .filter((p) => !gesehen.has(p.key) && gesehen.add(p.key));
  const dabei = posten.filter((p) => !ohne.has(p.key)), blind = dabei.filter((p) => p.ohneHub);
  const umfang = posten.length ? `<details class="klappe leise" data-umfang><summary>${pfeil}<span class="name">Was zur Rendite zählt: ${dabei.length === posten.length ? "alle Depots und Konten" : `${dabei.length} von ${posten.length}`}</span></summary>
      <form data-form="umfang" novalidate>${posten.map((p) => `<label class="zeile mitte"><span class="b2 textzelle"><span>${esc(p.name)}</span><span class="hin">${esc([p.zusatz, p.ohneHub ? "ohne Buchungen im Bank-Hub" : ""].filter(Boolean).join(" · "))}</span></span>
          <span class="f b2"><select class="eingabe ein" data-key="${esc(p.key)}" aria-label="${esc(`${p.name}: zählt zur Gesamtrendite`)}"><option value="ja"${ohne.has(p.key) ? "" : " selected"}>zählt mit</option><option value="nein"${ohne.has(p.key) ? " selected" : ""}>zählt nicht</option></select></span></label>`).join("")}
        <p class="klein" data-meldung aria-live="polite"></p>
        <div class="reihe"><button class="knopf zweit schmal" type="submit">Übernehmen</button></div></form>
      <p class="klein">Startwert, heutiger Wert und Geldflüsse gelten für genau diese Depots und Konten. Geld an ein eigenes Konto, das nicht mitzählt, ist ein Abfluss, Geld von dort ein Zufluss. Ein Depot und sein Verrechnungskonto gehören zusammen. Nach einer Änderung muss der Startwert zur neuen Auswahl passen.</p></details>` : "";

  // Depotüberträge von Hand
  const ue = [...(r.uebertraege ?? [])].sort((a, b) => b.d.localeCompare(a.d));
  const uebertraege = `<details class="klappe leise" data-uebertraege><summary>${pfeil}<span class="name">Depotübertrag eintragen${ue.length ? ` (${ue.length} eingetragen)` : ""}</span></summary>
      <p class="klein">Für Wertpapiere, die ohne Geldbuchung ins Depot kamen oder es verließen, etwa von einer anderen Bank. Ohne den Eintrag zählt ihr Wert als Gewinn. Wert: Kurswert am Tag der Einbuchung, bei Anleihen mit Stückzinsen.</p>
      <form data-form="uebertrag" novalidate>
        <div class="zeile"><label class="f b2"><span class="bez"><span>Tag</span></span><input class="eingabe ein" type="text" inputmode="numeric" name="am" placeholder="TT.MM.JJJJ" autocomplete="off" aria-label="Tag der Einbuchung"></label>
          <label class="f b2"><span class="bez"><span>Wert in €</span></span><input class="eingabe ein" type="text" inputmode="decimal" name="betrag" autocomplete="off" aria-label="Wert des Depotübertrags in Euro"></label></div>
        <div class="zeile"><label class="f b4"><span class="bez"><span>Richtung</span></span><select class="eingabe ein" name="richtung" aria-label="Richtung des Depotübertrags"><option value="zu" selected>Zugang ins Depot</option><option value="ab">Abgang aus dem Depot</option></select></label></div>
        <p class="klein" data-meldung aria-live="polite"></p>
        <div class="reihe"><button class="knopf zweit schmal" type="submit">Eintragen</button></div></form>
      ${ue.length ? `<table class="tab eng" data-uebertrag-liste><tbody>${ue.map((u) => `<tr><td>${datum(u.d)} ${u.ab ? "Abgang" : "Zugang"}
          <span class="knopfzeile"><button class="textknopf" type="button" data-akt="uebertrag-weg" data-id="${esc(u.id)}" aria-label="${esc(`Depotübertrag vom ${datum(u.d)} entfernen`)}">Entfernen</button></span></td><td class="r">${zahl(u.wert)}</td></tr>`).join("")}</tbody></table>` : ""}</details>`;
  let jetzt;
  if (!start[jahr]) jetzt = `<h3>Gesamtrendite ${jahr}</h3>
      <p class="satz">Dafür braucht die App einmal im Jahr den Wert von Depots und Konten zum Jahresbeginn. Zuflüsse und Entnahmen kennt sie aus den Buchungen im Bank-Hub.</p>${formular(jahr)}${umfang}${uebertraege}`;
  else if (!x) jetzt = `<h3>Gesamtrendite ${jahr}</h3>
      <p class="satz">Der Startwert vom ${datum(start[jahr].d)} ist eingetragen: ${eur(start[jahr].wert)}. Die Rendite steht hier, sobald die Buchungen aus dem Bank-Hub geladen sind.</p>
      <details class="klappe leise"><summary>${pfeil}<span class="name">Startwert ${jahr} ändern</span></summary>${formular(jahr)}</details>${umfang}${uebertraege}`;
  else {
    const spaet = x.ersteBuchung && tageZwischen(x.von, x.ersteBuchung) > 35;
    const probe = (x.probe ?? []).map((k) => `<li><span class="name">${esc(k.name)}<span class="unter">${esc([k.bank, k.nr].filter(Boolean).join(", "))}</span></span><span class="wert">${betrag(k.saldo)} €</span></li>`).join("");
    jetzt = `<h3>Gesamtrendite ${jahr} bisher</h3>
      <div class="trio" data-jahr-rendite="${jahr}"><div><p class="was">Rendite</p><p class="wie ${x.rendite === null ? "" : vz(x.rendite)}">${x.rendite === null ? "–" : prozentVz(x.rendite)}</p></div>
        <div><p class="was">Gewinn</p><p class="wie ${vz(x.gewinn)}">${zahl(x.gewinn)}</p></div>
        <div><p class="was">Tage</p><p class="wie">${x.tage}</p></div></div>
      <dl class="angaben" data-jahr-angaben><div><dt>Startwert am ${datum(x.von)}</dt><dd>${eur(x.start)}</dd></div>
        <div><dt>Zuflüsse von außen</dt><dd>${eur(x.zu)}</dd></div>
        ${x.ueber?.zu ? `<div data-ueber="zu"><dt>darin Depotüberträge</dt><dd>${eur(x.ueber.zu)}</dd></div>` : ""}
        <div><dt>Entnahmen und andere Abflüsse</dt><dd>${eur(x.ab)}</dd></div>
        ${x.ueber?.ab ? `<div data-ueber="ab"><dt>darin Depotüberträge</dt><dd>${eur(x.ueber.ab)}</dd></div>` : ""}
        <div><dt>Wert am ${datum(x.bis)}</dt><dd>${eur(x.ende)}</dd></div>
        <div><dt>Im Schnitt gebundenes Kapital</dt><dd>${eur(x.kapital)}</dd></div>
        <div><dt>Im Gewinn: erkannte Zinsen und Ausschüttungen</dt><dd>${eur(x.ertraege ?? 0)}</dd></div></dl>
      <p class="klein">Gewinn: Wert heute minus Startwert, plus Abflüsse, minus Zuflüsse. Rendite: Gewinn geteilt durch das im Schnitt gebundene Kapital; jeder Geldfluss zählt ab seinem Buchungstag (${x.buchungen} ${x.buchungen === 1 ? "Buchung" : "Buchungen"} aus dem Bank-Hub${x.ueber ? `, ${x.ueber.anzahl} ${x.ueber.anzahl === 1 ? "Depotübertrag" : "Depotüberträge"} von Hand` : ""}). Zinsen und Ausschüttungen sind Gewinn, kein Zufluss.</p>
      ${blind.length ? `<p class="klein achtung" data-ohne-hub>Ohne Buchungen im Bank-Hub: ${esc(und(blind.map((p) => p.name)))}. Geld, das von außen direkt dorthin kommt oder von dort nach außen geht, fehlt in der Rechnung.</p>` : ""}
      ${spaet ? `<p class="klein achtung" data-jahr-warnung>Die Buchungen im Bank-Hub beginnen erst am ${datum(x.ersteBuchung)}. Geldflüsse davor fehlen; die Rendite ist so nicht belastbar.</p>` : ""}
      <div class="reihe"><button class="knopf zweit schmal" type="button" data-akt="jahr-buchungen" data-jahr="${jahr}">Buchungen zeigen</button></div>
      <div data-jahr-buchungen="${jahr}" aria-live="polite"></div>
      ${probe ? `<details class="klappe leise" data-probe><summary>${icon("i-weiter").replace("<svg", '<svg class="pfeil"')}<span class="name">Probe: Kontostände am ${datum(x.von)}</span></summary><ul class="liste">${probe}</ul>
        <p class="klein">Aus dem heutigen Stand und allen Buchungen seither zurückgerechnet. Stimmen sie mit deinem Kontoauszug überein, sind die Buchungen im Bank-Hub vollständig.</p></details>` : ""}
      ${umfang}${uebertraege}
      <details class="klappe leise"><summary>${pfeil}<span class="name">Startwert ${jahr} ändern</span></summary>${formular(jahr)}<p class="klein">Ein leerer Wert entfernt den Startwert.</p></details>`;
  }
  const frueher = liste.filter((y) => y.jahr !== jahr);
  const tabelle = frueher.length ? `<h3>Frühere Jahre</h3>
      <table class="tab eng" data-jahre><thead><tr><th>Jahr</th><th class="r">Startwert</th><th class="r">Gewinn</th><th class="r">Rendite</th></tr></thead><tbody>${frueher.map((y) => `<tr><td>${y.jahr}${y.fest ? "" : `<span class="unter">vorläufig, bis ${datum(y.bis)}</span>`}</td><td class="r">${zahl(y.start)}</td><td class="r ${vz(y.gewinn)}">${zahl(y.gewinn)}</td><td class="r ${y.rendite === null ? "" : vz(y.rendite)}">${y.rendite === null ? "–" : prozentVz(y.rendite)}</td></tr>`).join("")}</tbody></table>
      ${frueher.some((y) => !y.fest) ? `<p class="klein">Ein Jahr ist abgeschlossen, sobald der Startwert des Folgejahrs eingetragen ist.</p>` : ""}` : "";
  return jetzt + tabelle;
}

/**
 * Die einzelnen Buchungen hinter der Gesamtrendite eines Jahres (aus jahresrendite mit einzeln: true): Zuflüsse von außen,
 * Abflüsse und die als Ertrag erkannten Eingänge. Zum Abgleich mit dem Kontoauszug; steht nur auf dem Bildschirm.
 * Jede Buchung lässt sich umhängen (Ertrag, Geldfluss, zählt nicht); bei mehreren Eingängen derselben Gegenseite geht
 * das auch für alle auf einmal, als Regel, die für künftige Buchungen weiter gilt.
 */
export function htmlJahrBuchungen(x) {
  if (!x?.liste) return `<p class="klein">Die Buchungen sind gerade nicht geladen. Sobald der Bank-Hub erreichbar ist, bitte noch einmal versuchen.</p>`;
  const MAX = 80, tag = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
  const knopf = (art, text, b) => `<button class="textknopf" type="button" data-akt="buchung-art" data-id="${esc(b.id)}" data-art="${art}" aria-label="${esc(`${text}: ${tag(b.tag)} ${b.wer}, ${zahl(b.betrag)} €`)}">${text}</button>`;
  const KNOEPFE = { zu: [["ertrag", "Ist Ertrag"], ["intern", "Zählt nicht"]], ab: [["intern", "Zählt nicht"]], ertraege: [["fluss", "Ist Zufluss"]], intern: [] };
  const zusatz = (b) => (b.hand ? "von dir zugeordnet" : b.regel ? "nach Regel" : "");
  const anzahl = (l) => { const k = l.filter((b) => b.ueber).length, n = l.length - k;
    return [n || !k ? `${n} ${n === 1 ? "Buchung" : "Buchungen"}` : "", k ? `${k} ${k === 1 ? "Depotübertrag" : "Depotüberträge"}` : ""].filter(Boolean).join(", "); };
  const gruppe = (name, titel, l, summe, leer, davor = "") => {
    if (!l.length) return `<h3>${titel}</h3>${davor}<p class="klein" data-buchungen="${name}">${leer}</p>`;
    const zeilen = l.slice(0, MAX).map((b) => (b.ueber ? `<tr data-ueber><td>${tag(b.tag)} Depotübertrag<span class="unter">von dir eingetragen</span>
        <span class="knopfzeile"><button class="textknopf" type="button" data-akt="uebertrag-weg" data-id="${esc(b.ueber)}" aria-label="${esc(`Depotübertrag vom ${tag(b.tag)} entfernen`)}">Entfernen</button></span></td><td class="r">${zahl(b.betrag)}</td></tr>`
      : `<tr><td>${tag(b.tag)} ${esc(b.wer)}<span class="unter">${esc([b.konto, b.zweck, zusatz(b)].filter(Boolean).join(" · "))}</span>
        <span class="knopfzeile">${KNOEPFE[name].map(([art, text]) => knopf(art, text, b)).join("")}${b.hand ? knopf("auto", "Zurücksetzen", b) : ""}</span></td><td class="r">${zahl(b.betrag)}</td></tr>`)).join("");
    return `<h3>${titel}</h3>${davor}<table class="tab eng" data-buchungen="${name}"><tbody>${zeilen}</tbody>${summe === null ? "" : `<tfoot><tr class="summe"><td>${anzahl(l)}</td><td class="r">${zahl(summe)}</td></tr></tfoot>`}</table>
      ${l.length > MAX ? `<p class="klein">Gezeigt sind die ersten ${MAX}; die Summe gilt für alle.</p>` : ""}`;
  };
  // mehrere Zuflüsse von derselben Gegenseite: alle auf einmal als Ertrag (das gilt dann als Regel weiter)
  const jeQuelle = new Map();
  for (const b of x.liste.zu) if (!b.hand && !b.ueber) { const q = jeQuelle.get(b.quelle) ?? { wer: b.wer, n: 0, summe: 0 }; q.n++; q.summe += b.betrag; jeQuelle.set(b.quelle, q); }
  const von = (wer) => (wer === "ohne Angabe" ? "ohne Angabe der Gegenseite" : `von „${esc(wer)}“`);
  const alle = [...jeQuelle].filter(([, q]) => q.n >= 2).sort((p, q) => q[1].n - p[1].n).slice(0, 6)
    .map(([quelle, q]) => `<button class="textknopf" type="button" data-akt="quelle-ertrag" data-quelle="${esc(quelle)}" data-an="1">Alle ${q.n} Eingänge ${von(q.wer)} sind Ertrag (${eur(q.summe)})</button>`).join("");
  const regeln = (x.quellen ?? []).map((q) => `<p class="klein" data-regel>Regel: Eingänge ${q.wer ? von(q.wer) : "einer Gegenseite ohne Buchung in diesem Zeitraum"} sind Ertrag${q.anzahl ? ` (${q.anzahl} ${q.anzahl === 1 ? "Buchung" : "Buchungen"})` : ""}.
      <button class="textknopf" type="button" data-akt="quelle-ertrag" data-quelle="${esc(q.quelle)}" data-an="0">Regel aufheben</button></p>`).join("");
  return gruppe("zu", "Zuflüsse von außen in €", x.liste.zu, x.zu, "Keine.", alle ? `<p class="knopfzeile" data-alle>${alle}</p>` : "")
    + gruppe("ab", "Entnahmen und andere Abflüsse in €", x.liste.ab, x.ab, "Keine.")
    + gruppe("ertraege", "Zinsen und Ausschüttungen in € (Gewinn)", x.liste.ertraege, x.ertraege, "Keine erkannt.", regeln)
    + (x.liste.intern.length ? gruppe("intern", "Zählt nicht, von dir zugeordnet, in €", x.liste.intern, null, "") : "")
    + `<p class="klein">${datum(x.von)} bis ${datum(x.bis)}, nach Buchungstag. „Ist Ertrag“: Zins, Dividende oder Ausschüttung, zählt als Gewinn. „Zählt nicht“: Das Geld bleibt im gemessenen Vermögen, etwa bei einem Wertpapiergeschäft oder einem Übertrag zwischen eigenen Konten. Die Zuordnung gilt sofort, auch für die Entnahmen, und wird ohne Namen und Texte gespeichert. Nicht aufgeführt sind Überweisungen zwischen den mitzählenden Konten und erkannte Wertpapiergeschäfte.</p>`;
}

/** Nach einem Kauf oder Verkauf stimmen die Stückzahlen erst nach dem nächsten Abgleich vom Surface (wertpapierSeit in lib/bankhub.js). */
function htmlDepotHinweis(stand) {
  const h = stand.depotHinweis;
  if (!h?.anzahl) return "";
  return `<p class="klein achtung" data-depot-hinweis>Seit dem Bestand vom ${datum(h.seit)} ${h.anzahl === 1 ? "gab es eine Wertpapierbuchung" : `gab es ${h.anzahl} Wertpapierbuchungen`}${h.letzter ? ` (zuletzt am ${datum(h.letzter)})` : ""}. Stückzahlen und Depotwerte stimmen erst nach dem nächsten Abgleich auf dem Surface wieder.</p>`;
}
/**
 * Kurse der App: Zwischen zwei Abgleichen vom Surface rechnet sie die Depotwerte mit Tagesschlusskursen fort (lib/kurse.js).
 * Die Klappe zeigt je Wertpapier, ob ein Kurs kam und von welchem Tag; ohne Kurs bleibt der Wert der Bank.
 */
function htmlKurse(stand) {
  const info = stand.kursInfo, lage = stand.kursLage ?? {};
  if (!info) return "";
  const pfeil = icon("i-weiter").replace("<svg", '<svg class="pfeil"');
  if (!info.bereit) return `<details class="klappe leise" data-kurse="aus"><summary>${pfeil}<span class="name">Kurse: Quelle noch nicht eingerichtet</span></summary>
      <p class="klein">Die Depotwerte kommen unverändert vom Surface. Damit die App sie zwischen zwei Abgleichen selbst fortrechnet, fehlt der Schlüssel der Kursquelle (${esc(info.name)}) in Supabase.</p></details>`;
  const titel = new Map();
  for (const d of stand.depots ?? []) for (const p of d.positionen ?? []) if (p.isin && !titel.has(p.isin)) titel.set(p.isin, p.name);
  const kurz = (t) => datum(t).slice(0, 6), preis = (x) => x.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const WAS = {
    kurs: (l) => [l.s, kurz(l.tag)], bank: (l) => [`${l.s} · Bestand der Bank ist aktueller`, "Bank"], offen: (l) => [l.fehler ? `Antwort der Quelle nicht lesbar: ${l.fehler}` : "noch nicht abgerufen", "–"],
    ohneSymbol: () => ["kein Symbol bei der Quelle", "Bank"], ohneBezug: (l) => [`${l.s} · Bestand älter als die Kurse`, "Bank"], ohneFx: (l) => [`${l.s} · Wechselkurs fehlt`, "Bank"],
    weichtAb: (l) => [`${l.s} · Kurs der Quelle passt nicht zur Bank (${preis(l.quelle)} statt ${preis(l.bank)} am ${kurz(l.tag)})`, "Bank"],
  };
  const zeilen = [...titel].map(([isin, name]) => { const l = lage[isin] ?? { art: "offen" }, [unter, rechts] = (WAS[l.art] ?? WAS.offen)(l);
    return `<tr data-art="${esc(l.art)}"><td>${esc(name)}<span class="unter">${esc(unter)}</span></td><td class="r">${esc(rechts)}</td></tr>`; }).join("");
  const mit = [...titel.keys()].filter((i) => lage[i]?.art === "kurs").length;
  const kopf = stand.kursTag ? `Kurse vom ${datum(stand.kursTag)}: ${mit} von ${titel.size} Wertpapieren` : info.laeuft ? "Kurse werden geholt" : "Kurse: noch keine";
  return `<details class="klappe leise" data-kurse="an"><summary>${pfeil}<span class="name">${kopf}${info.laeuft && stand.kursTag ? " · weitere kommen" : ""}</span></summary>
      <p class="klein">Zwischen zwei Abgleichen vom Surface rechnet die App die Depotwerte mit Tagesschlusskursen fort (Quelle: ${esc(info.name)}). Stückzahlen kommen vom Surface; ohne Kurs bleibt der Wert der Bank.${info.aus ? " Die Abrufe der Quelle sind für heute aufgebraucht." : ""}</p>
      ${info.fehler ? `<p class="klein achtung" data-kurs-fehler>${esc(info.fehler)}</p>` : ""}
      <table class="tab eng"><thead><tr><th>Wertpapier</th><th class="r">Kurs</th></tr></thead><tbody>${zeilen}</tbody></table></details>`;
}

export function htmlVermoegen(stand) {
  const r = ergebnis(stand), plan = r.plan;
  const klassen = klassenVon(r);
  const zus = klassen.map((k) => `<li><span class="name ${kl(k.name)}"><span class="farbe"></span>${esc(k.name)}</span><span class="wert">${eur(k.wert)}</span><span class="anteil">${prozent(k.anteil)}</span>
      ${balken1(`k ${kl(k.name)}`, k.anteil)}</li>`).join("");

  const gv = r.wertMitEinstand - r.einstand;
  // Bestand der Bank und, wenn die App fortgerechnet hat, der Tag der Kurse (lib/kurse.js)
  const bestandZeile = (ps) => {
    const mit = ps.filter((p) => p.bankDatum);
    if (!mit.length) return ps[0]?.datum ? `<p class="klein">Bestand vom ${datum(ps[0].datum)}</p>` : "";
    const kursTag = mit.map((p) => p.datum).sort().pop(), rest = ps.length - mit.length;
    return `<p class="klein" data-bestand>Bestand vom ${datum(mit[0].bankDatum)}, bewertet mit Kursen vom ${datum(kursTag)}${rest ? ` (${rest === 1 ? "eine Position" : `${rest} Positionen`} zum Kurs der Bank)` : ""}</p>`;
  };
  const depots = (stand.depots ?? []).map((d) => {
    const ps = d.positionen ?? [];
    const wert = ps.reduce((s, p) => s + p.wert, 0);
    const mitE = ps.filter((p) => p.einstand !== null && p.einstand !== undefined);
    const ein = mitE.reduce((s, p) => s + p.einstand, 0), wE = mitE.reduce((s, p) => s + p.wert, 0);
    const zeilen = ps.map((p) => {
      const hatE = p.einstand !== null && p.einstand !== undefined && p.einstand !== 0, g = hatE ? p.wert - p.einstand : 0;
      return `<tr><td>${esc(p.name)}<span class="unter">${esc(p.wkn ?? "")}, ${stueck(p.anzahl)} Stück</span></td>
        <td class="r">${zahl(p.wert)}</td>
        <td class="r ${hatE ? vz(g) : ""}">${hatE ? `${prozentVz(g / p.einstand)}<span class="unter">${g > 0 ? "+" : ""}${zahl(g)}</span>` : "–"}</td></tr>`;
    }).join("");
    return `<details class="klappe"><summary>${icon("i-weiter").replace("<svg", '<svg class="pfeil"')}<span class="name">${esc(d.name)}</span>
        <span class="wert">${eur(wert)}${ein > 0 ? `<span class="unter ${vz(wE - ein)}">${prozentVz((wE - ein) / ein)}</span>` : ""}</span></summary>
      <table class="tab"><thead><tr><th>Wertpapier</th><th class="r">Wert in €</th><th class="r">seit Kauf</th></tr></thead><tbody>${zeilen}</tbody></table>
      ${bestandZeile(ps)}</details>`;
  }).join("");

  const jeTitel = new Map();
  for (const d of stand.depots ?? []) for (const p of d.positionen ?? []) {
    const t = jeTitel.get(p.isin) ?? { name: p.name, wert: 0 };
    t.wert += p.wert; jeTitel.set(p.isin, t);
  }
  const titelListe = [...jeTitel.values()].sort((a, b) => b.wert - a.wert).slice(0, 8), maxTitel = Math.max(...titelListe.map((t) => t.wert), 1);
  const top = titelListe.map((t) => `<li><span class="name">${esc(t.name)}</span><span class="wert">${eur(t.wert)}</span><span class="anteil">${prozent(r.gesamt > 0 ? t.wert / r.gesamt : 0)}</span>${balken1("neutral", t.wert / maxTitel)}</li>`).join("");

  const konten = (stand.konten ?? []).map((k) => `<li><span class="name">${esc(k.name)}<span class="unter">${esc([k.bank, k.nr].filter(Boolean).join(", "))}</span></span>
      <span class="wert">${k.saldo === null || k.saldo === undefined ? "–" : eur(k.saldo)}</span></li>`).join("");
  const erledigtNamen = new Set(r.erledigt.filter((x) => x.art === "verkauf" || x.art === "auszahlung").map((x) => x.name));
  const werte = (plan.werte ?? []).filter((w) => !erledigtNamen.has(w.name)).map((w) => {
    const mieten = (plan.einnahmen ?? []).filter((e) => e.objekt === w.id).reduce((s, e) => s + e.betrag, 0);
    const marken = [w.art === "immobilie" ? "" : esc(KURZ(w.klasse ?? "Sonstiges")),
      w.verkauf ? `${w.art === "auszahlung" ? "Auszahlung" : "Verkauf"} ${monatJahr(w.verkauf)}` : w.liquide ? "laufend entnehmbar" : "kein Verkauf geplant",
      mieten > 0 ? `Miete ${eur(mieten)} im Monat` : ""];
    return `<li><span class="name ${kl(w.klasse ?? "Sonstiges")}"><span class="farbe"></span><span>${esc(w.name)}</span></span><span class="wert">${eur(w.wert)}</span>${chips(marken)}</li>`;
  }).join("");

  let entwicklung;
  const m = r.messung;
  if (!r.hatVerlauf) entwicklung = `<p class="satz">${m?.erster ? `Erster Messpunkt vom ${datum(m.erster)}. ` : "Erster Messpunkt. "}Die Wertentwicklung entsteht ${stand.kursTag ? "mit den Kursen des nächsten Tages" : "ab dem nächsten Lauf des Programms auf dem Surface"}.</p>`;
  else entwicklung = `<p class="satz">Depots und Konten, ${datum(r.verlaufSeit)} bis ${m ? datum(m.bis) : "heute"} (${r.verlaufTage} Tage)${m ? ", gemessen aus Depotwerten, Kontoständen und den Geldflüssen im Bank-Hub" : ""}.</p>
      <div class="trio"><div><p class="was">zeitgewichtet</p><p class="wie ${vz(r.twr)}">${prozentVz(r.twr)}</p></div>
      ${r.twrProJahr !== null ? `<div><p class="was">pro Jahr</p><p class="wie ${vz(r.twrProJahr)}">${prozentVz(r.twrProJahr)}</p></div>` : ""}
      <div><p class="was">Ertrag</p><p class="wie">${eur(r.ertragSeitStart)}</p></div></div>
      ${m?.uebersprungen ? `<p class="klein">${m.uebersprungen} ${m.uebersprungen === 1 ? "Tag ist" : "Tage sind"} nicht gemessen, weil sich die gezählten Konten geändert haben.</p>` : ""}`;

  const objektName = (id) => (plan.werte ?? []).find((w) => w.id === id)?.name ?? null;
  const schulden = (plan.schulden ?? []).map((k, i) => `<li><span class="name">${esc(k.name)}</span><span class="wert">−${eur(r.kredite[i]?.h0 ?? k.heute)}</span>${chips([
      k.objekt && objektName(k.objekt) ? esc(objektName(k.objekt)) : "", `bis ${monatJahr(k.ende)}`, amEndeText(k, plan), k.rate > 0 ? `Rate ${eur(k.rate)}` : ""])}</li>`).join("");

  return `<header class="seitenkopf"><h1 class="titel">Vermögen</h1><p class="untertitel">${eur(r.gesamt)} gesamt${r.schuldenHeute > 0 ? `, nach Darlehen ${eur(r.nettoVermoegen)}` : ""}</p></header>
    <section class="feld"><header><h2>Zusammensetzung</h2></header><ul class="balkenliste">${zus}</ul></section>
    <section class="feld"><header><h2>Depots</h2><span class="rechts">${eur(r.depots)}</span></header>
      ${r.einstand > 0 ? `<p class="kern ${vz(gv)}">${prozentVz(gv / r.einstand)}</p><p class="satz">seit Kauf, das sind ${eur(gv)} auf ${eur(r.einstand)} Einstand.</p>` : ""}
      ${htmlDepotHinweis(stand)}
      <div class="depots">${depots}</div>
      ${htmlKurse(stand)}
      ${top ? `<h3>Größte Positionen</h3><ul class="balkenliste klein">${top}</ul>` : ""}</section>
    <section class="feld"><header><h2>Konten</h2><span class="rechts">${eur(r.konten)}</span></header><ul class="liste">${konten}</ul></section>
    ${werte ? `<section class="feld"><header><h2>Immobilien und weitere Werte</h2><span class="rechts">${eur(r.weitere)}</span></header><ul class="liste mit-farbe">${werte}</ul></section>` : ""}
    ${schulden ? `<section class="feld"><header><h2>Darlehen</h2><span class="rechts">−${eur(r.schuldenHeute)}</span></header><ul class="liste">${schulden}</ul></section>` : ""}
    <section class="feld" data-wertentwicklung><header><h2>Wertentwicklung</h2></header>${htmlGesamtrendite(r, stand)}${r.messung ? `<h3>Seit Beginn der Messung</h3>` : ""}${entwicklung}</section>`;
}

// ---------------------------------------------------------------- Entnahmen
export function htmlEntnahmen(stand, heute) {
  const r = ergebnis(stand), plan = r.plan;

  let deckung;
  if (r.hatVerlauf && r.nettoEntnahmenVerlauf > 0) {
    const d = r.ertragSeitStart / r.nettoEntnahmenVerlauf, max = Math.max(r.ertragSeitStart, r.nettoEntnahmenVerlauf, 1);
    deckung = `<p class="kern">${d >= 1 ? `Ja, zu ${prozent(d)}` : `Nein, nur zu ${prozent(Math.max(0, d))}`}</p>
      ${d < 1 ? `<p class="satz">Der Rest geht an die Substanz.</p>` : ""}
      <ul class="balkenliste zweispaltig"><li><span class="name">Ertrag von Depots und Konten seit ${datum(r.verlaufSeit)}, gemessen</span><span class="wert ${vz(r.ertragSeitStart)}">${eur(r.ertragSeitStart)}</span>${balken1("gut", Math.max(0, r.ertragSeitStart) / max)}</li>
        <li><span class="name">${r.messung ? "Abflüsse aus Depots und Konten im selben Zeitraum, netto" : "Entnahmen im selben Zeitraum, netto"}</span><span class="wert">${eur(r.nettoEntnahmenVerlauf)}</span>${balken1("gold", r.nettoEntnahmenVerlauf / max)}</li></ul>`;
  } else if (r.hatVerlauf) deckung = `<p class="kern">Ja</p><p class="satz">Seit ${datum(r.verlaufSeit)} gab es netto keine Entnahmen. Der gemessene Ertrag von Depots und Konten in dieser Zeit: ${eur(r.ertragSeitStart)}.</p>`;
  else deckung = `<p class="satz">Gemessen wird ab dem zweiten Lauf des Programms auf dem Surface. Bis dahin gibt es nur einen Messpunkt.</p>`;
  // Ausblick: Gegen die Entnahmen steht nur der Ertrag des flüssigen Vermögens (nach Steuern). Der Wertzuwachs der
  // Objekte ist eine Annahme und kein Geld, bis verkauft oder ausgezahlt wird; er steht getrennt darunter.
  const j = r.erste12, saldo = j.renditeFluessig - j.ausPortfolio, max12 = Math.max(j.ausPortfolio, j.renditeFluessig, 1);
  const ausblick = `<h3>Nächste 12 Monate, nach Plan</h3>
    <ul class="balkenliste zweispaltig"><li><span class="name">aus dem Portfolio</span><span class="wert">${eur(j.ausPortfolio)}</span>${balken1("gold", Math.max(0, j.ausPortfolio) / max12)}</li>
      <li><span class="name">erwarteter Ertrag, flüssiges Vermögen${r.plan.steuer > 0 ? " nach Steuern" : ""}</span><span class="wert">${eur(j.renditeFluessig)}</span>${balken1("gut", Math.max(0, j.renditeFluessig) / max12)}</li></ul>
    <p class="ergebnis" data-ausblick>${saldo >= 0 ? `Der erwartete Ertrag deckt die Entnahmen, es bleiben ${eur(saldo)}.` : `Der erwartete Ertrag deckt die Entnahmen nicht, es fehlen ${eur(-saldo)}; sie gehen an die Substanz.`} Geplante Ausgaben ${eur(j.bedarf)}, davon ${eur(j.einnahmen)} aus Einnahmen.</p>
    ${Math.abs(j.renditeObjekte) >= 0.5 ? `<p class="klein" data-objekte>Nicht mitgezählt: ${eur(j.renditeObjekte)} angenommener Wertzuwachs von Immobilien und weiteren Werten. Das ist kein Geld, bis verkauft oder ausgezahlt wird.</p>` : ""}`;

  const mitFest = r.stufen.some((s) => s.fest > 0.5), mitRaten = r.stufen.some((s) => s.raten > 0.5);
  const maxStufe = Math.max(...r.stufen.map((s) => Math.max(s.bedarf + s.fest + s.raten, s.einnahmen)), 1);
  const stufen = r.stufen.map((s) => `<li><span class="wann">${s.jetzt ? "jetzt" : `ab ${s.jahr}`}<span class="unter">${s.jetzt ? alterHeute(r) : alterZusatz(r, s.jahr)}</span></span>
      <span class="balken2">${bahn([{ klasse: "gold", anteil: s.bedarf / maxStufe }, { klasse: "neutral", anteil: s.fest / maxStufe }, { klasse: "neutral-2", anteil: s.raten / maxStufe }])}${balken1("hell", s.einnahmen / maxStufe)}</span>
      <span class="betrag${s.portfolio < 0 ? " plus" : ""}">${s.portfolio >= 0 ? zahl(s.portfolio) : `+${zahl(-s.portfolio)}`}<span class="unter">${s.portfolio >= 0 ? "aus Portfolio" : "bleibt übrig"}</span></span>
      <span class="stufe-werte">${[["gold", s.bedarf, true], ["neutral", s.fest, mitFest], ["neutral-2", s.raten, mitRaten], ["hell", s.einnahmen, true]].filter(([, , da]) => da)
        .map(([k, v]) => `<span><span class="farbe ${k}"></span>${zahl(v)}</span>`).join("")}</span></li>`).join("");
  const legende = `<p class="legende"><span class="eintrag"><span class="farbe gold"></span>Leben</span>${mitFest ? `<span class="eintrag"><span class="farbe neutral"></span>fest</span>` : ""}${mitRaten ? `<span class="eintrag"><span class="farbe neutral-2"></span>Raten</span>` : ""}<span class="eintrag"><span class="farbe hell"></span>Einnahmen</span></p>`;
  const steigt = (e) => (e.steigerung === null || e.steigerung === undefined ? (r.inflation > 0 ? "steigt mit der Inflation" : "") : e.steigerung === 0 ? (r.inflation > 0 ? "ohne Steigerung" : "") : `${e.steigerung > 0 ? "plus" : "minus"} ${stueck(Math.abs(e.steigerung))} % im Jahr`);
  const zeitraum = (e) => [e.ab ? `ab ${monatJahr(e.ab)}` : "", e.bis ? `bis ${monatJahr(e.bis)}` : "", e.objekt && (plan.werte ?? []).find((w) => w.id === e.objekt)?.verkauf ? `bis zum Verkauf ${monatJahr((plan.werte ?? []).find((w) => w.id === e.objekt).verkauf)}` : ""].filter(Boolean).join(" ");
  const einnahmen = (plan.einnahmen ?? []).map((e) => `<li><span class="name">${esc(e.name)}<span class="unter">${[zeitraum(e), steigt(e)].filter(Boolean).join(", ") || "läuft"}</span></span><span class="wert">${eur(e.betrag)}</span></li>`).join("");
  const feste = (plan.ausgaben ?? []).map((a) => `<li><span class="name">${esc(a.name)}<span class="unter">${a.bis ? `bis ${monatJahr(a.bis)}` : "ohne Ende"}</span></span><span class="wert">${eur(a.betrag)}</span></li>`).join("");

  return `<header class="seitenkopf"><h1 class="titel">Entnahmen</h1><p class="untertitel">aus dem Portfolio</p></header>
    ${htmlJahr(stand, heute, { titel: (jahr) => `Jahr ${jahr}`, mitMonaten: true })}
    <section class="feld"><header><h2>Deckt die Rendite die Entnahmen?</h2></header>${deckung}${ausblick}</section>
    <section class="feld"><header><h2>Bedarf und Einnahmen im Monat</h2></header>
      <p class="satz">${r.inflation > 0 ? "In heutiger Kaufkraft. " : ""}Was die Einnahmen nicht decken, kommt aus dem Portfolio.</p>
      <ul class="stufen">${stufen}</ul>${legende}
      <p class="klein">${r.festModus === "enthalten" && r.festAnzahl ? "Die festen Ausgaben sind im Betrag zum Leben enthalten." : "Leben: der Betrag aus den Zielen, über die fixen Ausgaben hinaus."}</p></section>
    ${einnahmen || feste ? `<section class="feld"><header><h2>${einnahmen ? "Einnahmen" : "Feste Ausgaben"}</h2></header>
      ${einnahmen ? `<ul class="liste">${einnahmen}</ul>` : ""}${einnahmen && feste ? `<h3>Feste Ausgaben</h3>` : ""}${feste ? `<ul class="liste">${feste}</ul>` : ""}</section>` : ""}`;
}

// ---------------------------------------------------------------- Plan
/** Welche Jahre die Kurzfassung der Tabelle zeigt: runde Jahre, erstes und letztes, und jedes Jahr, in dem etwas geschieht. */
function wichtigeJahre(r) {
  const w = new Set(), jahr = (iso) => Number(String(iso).slice(0, 4));
  r.jahre.forEach((z, i) => { if (i > 0 && (z[0] % 5 === 0 || i === 1 || i === r.jahre.length - 1)) w.add(z[0]); });
  for (const s of r.stufen) w.add(s.jahr);
  for (const v of r.verkaeufe) w.add(v.jahr);
  for (const x of r.ereignisse) w.add(x.jahr);
  for (const l of r.luecken) { w.add(jahr(l.von)); w.add(jahr(l.bis)); w.add(jahr(l.maxAm)); }
  if (r.aufgebrauchtAb) w.add(jahr(r.aufgebrauchtAb));
  if (r.kontenLeerAb) w.add(jahr(r.kontenLeerAb));
  return w;
}

const zieleText = (ziele) => (ziele ?? []).map((t) => `${stueck(t.anteil)} % ${KURZ(t.klasse)}`).join(", ");
/** Wohin ein Zufluss geht: „ auf die Konten“, „ in Aktien“ oder „; davon 50 % Aktien, 30 % Anleihen, der Rest auf die Konten“. */
const wohin = (ziele) => {
  const z = ziele ?? [], summe = z.reduce((s, t) => s + t.anteil, 0);
  if (!z.length) return " auf die Konten";
  return z.length === 1 && summe >= 99.995 ? ` in ${esc(KURZ(z[0].klasse))}` : `; davon ${esc(zieleText(z))}${summe < 99.995 ? ", der Rest auf die Konten" : ""}`;
};
const wort = (art) => EREIGNIS_WORT[art][0];
/** Ereignis als [Titel, Erläuterung]. */
function ereignisText(x) {
  if (x.art === "anschluss" || x.art === "zwischen") return [`${wort(x.art)} ${esc(x.name)}`, `${eur(x.betrag)} laufen weiter, ${stueck(x.zins)} % Zins, ${stueck(x.tilgung)} % Tilgung, Rate ${eur(x.rate)} im Monat`];
  if (x.art === "tilgung" && x.ausObjekt) return [`Tilgung ${esc(x.name)}`, `${eur(x.betrag)} aus ${esc(x.ausObjekt)}`];
  return [`${wort(x.art)} ${esc(x.name)}`, `${eur(x.betrag)}${x.art === "zufluss" ? wohin(x.ziele) : x.aus ? `, zuerst aus ${esc(KURZ(x.aus))}` : ""}`];
}
function verkaufText(v) {
  const was = v.art === "auszahlung" ? "Auszahlung" : "Verkauf";
  return [`${was} ${esc(v.name)}`, `${eur(v.wert)}${v.kostenProzent > 0 ? `, nach ${stueck(v.kostenProzent)} % Kosten und Steuern ${eur(v.erloes)}` : ""}${v.getilgt > 0.5 ? `, davon ${eur(v.getilgt)} für Kredite, frei ${eur(v.frei)}` : ""}${v.frei > 0.5 ? wohin(v.ziele) : ""}`];
}

// Assetklassen in der Zeichnung: je Klasse eine Linie. Jede Klasse hat ihre feste Farbe (styles.css, --k-…),
// egal welche Klassen gerade vorkommen. Die Ablesung darunter nennt sie in umgekehrter Folge (Konten zuerst).
const STAPEL = [["immobilien", "Immobilien"], ["sonstiges", "Sonstiges"], ["aktien", "Aktien"], ["gold", "Gold"], ["anleihen", "Anleihen"], ["geldmarkt", "Geldmarkt"], ["konten", "Konten"]];
const STAPEL_MEMO = new WeakMap();
/** Je Zeile von r.jahre der Wert jeder Klasse (nominal), in der Reihenfolge von STAPEL; unbekannte Klassen zählen zu „Sonstiges“. */
function stapel(r) {
  let s = STAPEL_MEMO.get(r);
  if (!s) {
    const platz = r.klassenNamen.map((n) => Math.max(0, STAPEL.findIndex(([key]) => key === (SCHLUESSEL[n] ?? "sonstiges"))));
    s = r.jahre.map((z) => { const w = STAPEL.map(() => 0); z[10].forEach((v, i) => { w[platz[i]] += Math.max(0, v); }); return w; });
    STAPEL_MEMO.set(r, s);
  }
  return s;
}
/** Zeitpunkt jeder Zeile von r.jahre als Jahreszahl mit Bruchteil: heute, dann jedes Jahresende, zuletzt das Ende der Rechnung. */
function zeiten(r) {
  const n = r.jahre.length;
  return r.jahre.map((z, i) => (i === 0 ? xIso(r.heute) : i === n - 1 ? xIso(r.ende) : z[0] + 1));
}
const zeileIm = (r, zeile) => Math.min(r.jahre.length - 1, Math.max(0, Math.round(Number(zeile) || 0)));
/** Was an der gewählten Stelle der Zeichnung steht: Überschrift und je Klasse der Wert. Zugleich die Legende. */
function ablesung(r, zeile, real) {
  const i = zeileIm(r, zeile), z = r.jahre[i], f = r.inflation > 0 && real ? 1 / z[8] : 1, w = stapel(r)[i], letzte = i === r.jahre.length - 1;
  const zeilen = [...STAPEL.keys()].reverse().filter((k) => stapel(r).some((x) => x[k] >= 0.5)).map((k) =>
    `<li><span class="name"><span class="strich kl-${STAPEL[k][0]}"></span>${STAPEL[k][1]}</span><span class="wert${w[k] < 0.5 ? " leer" : ""}">${w[k] < 0.5 ? "–" : zahl(w[k] * f)}</span></li>`).join("");
  const fehl = z[4] > 0.5 ? `<dt class="minus">Fehlbetrag</dt><dd class="minus">−${eur(z[4] * f)}</dd>` : "";
  // die helle Linie der Zeichnung ist die Summe, mit Darlehen das Vermögen nach Darlehen
  const summe = r.schuldenHeute > 0 || r.jahre.some((x) => x[7] > 0.5)
    ? `${fehl}<dt>Summe</dt><dd>${eur(z[1] * f)}</dd><dt>Darlehen</dt><dd>${z[7] > 0.5 ? `−${eur(z[7] * f)}` : "–"}</dd><dt class="stark">nach Darlehen</dt><dd class="stark">${eur((z[1] - z[7]) * f)}</dd>`
    : `${fehl}<dt class="stark">Summe</dt><dd class="stark">${eur(z[1] * f)}</dd>`;
  const alter = alterZusatz(r, z[0]);
  return { i, titel: i === 0 ? `Heute${r.alter === null ? "" : `, ${alterHeute(r)}`}` : `${letzte ? monatJahr(r.ende) : `Ende ${z[0]}`}${alter ? `, ${alter}` : ""}`,
    html: `<ul class="klassen-raster">${zeilen}</ul><dl class="summen">${summe}</dl>` };
}
function htmlAblesung(r, zeile, real) {
  const a = ablesung(r, zeile, real);
  return `<div class="ablesung" data-ablesung>
      <label class="regler"><span data-ablesung-titel>${a.titel}</span>
        <input type="range" min="0" max="${r.jahre.length - 1}" step="1" value="${a.i}" data-alter-regler aria-label="Zeitpunkt wählen, von heute bis ${monatJahr(r.ende)}"></label>
      <div class="ablesung-werte" data-ablesung-liste aria-live="off">${a.html}</div></div>`;
}
/** Punkte auf den Linien an der gewählten Stelle (SVG-Text); m = Maße der Zeichnung aus deren Datensatz. */
function punkte(r, i, real, m) {
  const z = r.jahre[i], f = r.inflation > 0 && real ? 1 / z[8] : 1, w = stapel(r)[i];
  const x = (m.x0 + (zeiten(r)[i] - m.von) / (m.bis - m.von) * (m.x1 - m.x0)).toFixed(1), Y = (v) => (m.y0 + (1 - Math.max(0, v) / m.oben) * (m.y1 - m.y0)).toFixed(1);
  return { x, html: STAPEL.map(([key], k) => (w[k] >= 0.5 ? `<circle class="punkt kl-${key}" cx="${x}" cy="${Y(w[k] * f)}" r="4"/>` : "")).join("")
    + `<circle class="punkt kl-summe" cx="${x}" cy="${Y(Math.max(0, z[1] - z[7]) * f)}" r="4"/>` };
}
const masse = (svg) => Object.fromEntries(["x0", "x1", "y0", "y1", "von", "bis", "oben", "w"].map((k) => [k, Number(svg.dataset[k])]));
/** Setzt die Ablesung auf eine andere Stelle, ohne die Seite neu aufzubauen (beim Schieben des Reglers). */
export function zeigeAblesung(root, stand, zeile, real = true) {
  const box = root.querySelector("[data-ablesung]"), svg = root.querySelector('[data-zeichnung="verlauf"]');
  if (!box) return;
  const r = ergebnis(stand), a = ablesung(r, zeile, real);
  box.querySelector("[data-ablesung-titel]").textContent = a.titel;
  box.querySelector("[data-ablesung-liste]").innerHTML = a.html;
  const regler = box.querySelector("[data-alter-regler]");
  if (regler && Number(regler.value) !== a.i) regler.value = String(a.i);
  const faden = svg?.querySelector(".faden"), gruppe = svg?.querySelector(".punkte");
  if (faden && gruppe && svg.dataset.x0) {
    const p = punkte(r, a.i, real, masse(svg));
    faden.setAttribute("x1", p.x); faden.setAttribute("x2", p.x);
    gruppe.innerHTML = p.html;
  }
}
/** Welche Zeile von r.jahre liegt der Stelle clientX in der Zeichnung am nächsten? */
export function zeileBeiPunkt(svg, clientX, stand) {
  const r = ergebnis(stand), box = svg.getBoundingClientRect();
  const x0 = Number(svg.dataset.x0), x1 = Number(svg.dataset.x1), von = Number(svg.dataset.von), bis = Number(svg.dataset.bis);
  if (!(box.width > 0) || !(x1 > x0)) return 0;
  const t = von + ((clientX - box.left) / box.width * Number(svg.dataset.w) - x0) / (x1 - x0) * (bis - von);
  let beste = 0, abstand = Infinity;
  zeiten(r).forEach((x, i) => { const d = Math.abs(x - t); if (d < abstand) { abstand = d; beste = i; } });
  return beste;
}

/** Karte zur ersten Lücke: was fehlt, und die Wege, sie zu schließen (jeder Weg führt mit dem geänderten Plan in die Einstellungen). */
function htmlLuecke(stand, r, real = true) {
  if (!r.luecken.length) return "";
  const kk = r.inflation > 0 && real, betrag = eur(fehlbetrag(r.luecken[0], kk)) + (r.inflation > 0 ? (kk ? " in heutiger Kaufkraft" : " in künftigen Euro") : "");
  const w = wegeFuerLuecke(stand), L = w.luecke;
  const da = r.objekte.filter((o) => o.monat === null || o.monat > L.von).map((o) => `${esc(o.name)}${o.monat ? ` (${o.art === "auszahlung" ? "Auszahlung" : "Verkauf"} ${monatJahr(o.monat)})` : ""}`);
  const wirkung = (x) => (x.aufgebrauchtAb !== null ? `<span class="wirkung-achtung">${icon("i-warn")}danach wäre das Vermögen später aufgebraucht</span>`
    : x.lueckeAb === null ? `<span class="wirkung-gut">${icon("i-check")}danach ohne Lücke</span>` : `<span class="wirkung-achtung">${icon("i-dot")}schließt diese Lücke, eine spätere bleibt</span>`);
  const wege = w.wege.map((x, i) => `<li><span class="name">${esc(x.titel)}${wirkung(x)}</span><button class="umschalter" type="button" data-akt="weg" data-weg="${i}">Übernehmen</button></li>`).join("");
  return `<section class="feld" id="luecke"><header><h2>Lücke schließen</h2>${marke("achtung", "i-warn", monatJahr(L.von))}</header>
      <p class="satz">${L.von === L.bis ? `Im ${monatJahr(L.von)} fehlen` : `Von ${monatJahr(L.von)} bis ${monatJahr(L.bis)} fehlen`} flüssige Mittel, ${L.von === L.bis ? betrag : `am meisten im ${monatJahr(L.maxAm)}: ${betrag}`}.${da.length ? ` Noch da: ${da.join(", ")}.` : " Weitere Werte zum Verkaufen gibt es nicht."}${wege ? " Jeder dieser Wege schließt sie:" : ""}</p>
      ${wege ? `<ul class="wege">${wege}</ul>` : ""}</section>`;
}
/** Die Wege zur gezeigten Lücke (für die Steuerung: „Übernehmen“). */
export const wegeZurLuecke = (stand) => wegeFuerLuecke(stand)?.wege ?? [];

/** Inhalt des Abschnitts „Vorschläge“ (kommt nachträglich vom Rechner im Hintergrund). */
function htmlVorschlaege(stand, z) {
  if (z?.fehler) return `<p class="satz">Die Vorschläge ließen sich auf diesem Gerät nicht rechnen.</p>`;
  if (!z?.vorschlaege) return `<p class="satz wartet">Die Varianten werden gerechnet …</p>`;
  const liste = z.vorschlaege.liste, r = ergebnis(stand);
  if (!liste.length) return `<p class="satz">Es gibt keine Variante, die die Lücke schließt.</p>`;
  const art = (x) => (x.art === "bedarf" ? `Ohne Lücke, mit ${eur(x.bedarf)} zum Leben im Monat.` : "Ohne Lücke, der Betrag zum Leben bleibt.");
  const nurBedarf = liste.every((x) => x.art === "bedarf");
  return `<p class="satz">${nurBedarf ? "Der Betrag zum Leben lässt sich mit den vorhandenen Werten nicht halten. So kommt ihr ihm am nächsten:" : "Ganze Pläne, die den Betrag zum Leben halten, geordnet nach der Erfolgsquote."}</p>
    <ol class="vorschlaege">${liste.map((x, i) => `<li><p class="quote">${qt(x.quote)}<span class="unter">Erfolg</span></p><div class="inhalt">
      <ul class="schritte${x.schritte.length > 1 ? " mehrere" : ""}">${x.schritte.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
      <p class="werte">${art(x)} In ${qt(x.ohneLuecke)} der Verläufe entsteht keine Lücke. Vermögen ${monatJahr(r.ende)}: ${eur(x.ende)}${r.inflation > 0 ? " in heutiger Kaufkraft" : ""}.</p>
      <button class="umschalter${i === 0 ? " voll" : ""}" type="button" data-akt="vorschlag" data-nr="${i}">Übernehmen</button></div></li>`).join("")}</ol>
    <p class="klein">Rechenvorschläge zu Zeitpunkten im eigenen Plan, keine Anlageberatung. „Übernehmen“ trägt die Änderung in die Einstellungen ein; gültig wird sie mit „Speichern“.</p>`;
}

/** Plan gegen Ist: was der Startplan und der zuletzt gespeicherte Plan für heute vorhergesagt haben. */
function htmlPlanIst(r) {
  const st = r.plan.staende ?? [];
  if (!st.length) return "";
  const tag = String(r.heute).slice(0, 10);
  const zeile = (s, name, f, ist) => { const v = f(s, r.heute); if (v === null) return ""; const d = ist - v; return `<div><dt>${name} vom ${datum(s.d)}</dt><dd>${eur(v)}${Math.abs(d) >= 0.5 ? `<span class="unter ${vz(d)}">${d >= 0 ? "+" : "−"}${eur(Math.abs(d))}</span>` : ""}</dd></div>`; };
  const start = st[0], letzter = st.length > 1 ? st[st.length - 1] : null;
  const fuss = `Projektbeginn ${monatJahr(r.plan.beginn)}, ${st.length} ${st.length === 1 ? "Planstand" : "Planstände"}.`;
  if (start.d >= tag) return `<section class="feld"><header><h2>Plan gegen Ist</h2></header>
      <p class="satz">Der Startplan ist vom ${datum(start.d)}. Ob das Vermögen über oder unter seiner Vorhersage liegt, zeigt sich hier mit den nächsten Bankdaten.</p><p class="klein">${fuss}</p></section>`;
  // Zuerst das flüssige Vermögen (Depots, Konten, laufend Entnehmbares): Hier steht Gemessenes gegen die Vorhersage.
  // Der Vergleich mit Objekten enthält auf beiden Seiten deren angenommene Werte.
  const beide = (f, ist) => zeile(start, "laut Startplan", f, ist) + (letzter && letzter.d < tag ? zeile(letzter, "laut Plan", f, ist) : "");
  const fl = beide(vorhersageFluessig, r.fluessig);
  const fluessig = fl ? `<h3>Flüssiges Vermögen</h3><dl class="angaben" data-planist="fluessig"><div><dt>heute</dt><dd>${eur(r.fluessig)}</dd></div>${fl}</dl>`
    : `<p class="klein oben" data-planist="spaeter">${st.some((x) => Array.isArray(x.fl)) ? "Der Vergleich des flüssigen Vermögens allein zeigt sich mit den nächsten Bankdaten." : "Den Vergleich des flüssigen Vermögens allein gibt es für Planstände ab Fassung 2.5; er beginnt mit dem nächsten Speichern der Einstellungen."}</p>`;
  return `<section class="feld"><header><h2>Plan gegen Ist</h2></header>
      ${fluessig}
      <h3>Mit Immobilien und weiteren Werten</h3>
      <dl class="angaben"><div><dt>Vermögen nach Darlehen heute</dt><dd>${eur(r.nettoVermoegen)}</dd></div>${beide(vorhersage, r.nettoVermoegen)}</dl>
      <p class="klein">${fuss} Darunter steht jeweils, wie weit das Vermögen über oder unter der damaligen Vorhersage liegt. Immobilien und weitere Werte zählen mit ihrem eingetragenen Wert, der nach Annahme wächst.</p></section>`;
}

/** Die Entnahme, die in 9 von 10 Verläufen hält (kommt nachträglich vom Rechner). */
function htmlSicher(r, z) {
  if (z?.fehler) return "";
  if (!z?.sicher) return `<p class="klein wartet">Die Entnahme, die in 9 von 10 Verläufen hält, wird gerechnet …</p>`;
  const x = z.sicher, kk = r.inflation > 0 ? " in heutiger Kaufkraft" : "";
  if (!x.erreichbar) return `<p class="ergebnis">Selbst ohne Betrag zum Leben wird das Vermögen in mehr als jedem zehnten Verlauf aufgebraucht.</p>`;
  return `<p class="ergebnis">In 9 von 10 Verläufen nicht aufgebraucht: bis ${eur(x.betrag)} zum Leben im Monat${kk}.</p>
    <p class="klein">Beide Beträge sind gleichbleibend gedacht, statt der Stufen im Plan (jetzt ${eur(r.stufen[0]?.bedarf ?? 0)}). Der erste rechnet mit den Zielrenditen und verlangt, dass nie flüssige Mittel fehlen. Der zweite lässt die Renditen schwanken und verlangt nur, dass das Vermögen nicht aufgebraucht wird.</p>`;
}

/**
 * Rendite je Assetklasse: Ziel (Annahme) gegen erreicht (gemessen), für alles Flüssige. Darunter die Objekte, deren
 * Wert eingetragen ist und nach Annahme wächst; gemessen wird bei ihnen nichts.
 */
function htmlRendite(r) {
  const m = r.messung, plan = r.plan;
  const fl = [...r.klassen].filter((k) => k.fluessig >= 0.5).sort((a, b) => b.fluessig - a.fluessig);
  const zelle = (wert, unter) => (wert === null || wert === undefined ? `<td class="r">–</td>` : `<td class="r ${vz(wert)}">${prozentVz(wert)}${unter ? `<span class="unter">${unter}</span>` : ""}</td>`);
  const tageText = (n) => `${n} ${n === 1 ? "Tag" : "Tage"}`; // kurz, damit die Tabelle bis 320 px passt
  const erreicht = (x) => (!x || !(x.tage > 0) ? zelle(null) : x.proJahr !== null ? zelle(x.proJahr, "pro Jahr") : zelle(x.gesamt, tageText(x.tage)));
  const kauf = (wert, einstand) => zelle(einstand > 0 ? (wert - einstand) / einstand : null);
  const jr = (r.jahresrenditen ?? [])[0] ?? null; // das jüngste Jahr mit Startwert
  const summeFl = fl.reduce((s, k) => s + k.fluessig, 0), zielFl = summeFl > 0 ? fl.reduce((s, k) => s + k.fluessig * k.rendite, 0) / summeFl : 0;
  const zeilen = fl.map((k) => `<tr><td><span class="name-farbe ${kl(k.name)}"><span class="farbe"></span>${esc(KURZ(k.name))}</span></td><td class="r">${satzProzent(k.rendite)}</td>${erreicht(m?.klassen?.[SCHLUESSEL[k.name]])}${kauf(k.wertMitEinstand, k.einstand)}</tr>`).join("")
    + `<tr class="summe"><td>Zusammen</td><td class="r">${satzProzent(zielFl)}</td>${!r.hatVerlauf ? zelle(null) : r.twrProJahr !== null ? zelle(r.twrProJahr, "pro Jahr") : zelle(r.twr, tageText(r.verlaufTage))}${kauf(r.wertMitEinstand, r.einstand)}</tr>`
    + (jr && jr.rendite !== null ? `<tr class="summe" data-rendite-jahr><td>${jr.jahr} gesamt</td><td class="r">${satzProzent(zielFl)}</td>${jr.proJahr !== null ? zelle(jr.proJahr, "pro Jahr") : zelle(jr.rendite, tageText(jr.tage))}<td class="r"></td></tr>` : "");
  const ertraege = m ? Object.values(m.klassen).reduce((s, x) => s + (x.ausschuettung ?? 0), 0) : 0;
  const hinweis = !m ? "Erreicht wird gemessen, sobald Konten aus dem Bank-Hub mitzählen."
    : !(m.tage > 0) ? `Die Messung beginnt mit dem Datenstand vom ${datum(m.erster ?? r.heute)}. Mit den nächsten Bankdaten steht hier, was jede Klasse gebracht hat, und ab 180 Tagen ein Wert pro Jahr.`
    : `Erreicht: gemessen vom ${datum(m.seit)} bis ${datum(m.bis)} am Wert je Stück der Depotpositionen, gewichtet nach ihrem Wert. Käufe und Verkäufe zählen nicht als Rendite. ${ertraege >= 0.5 ? `Eingerechnet sind ${eur(ertraege)} Zinsen und Ausschüttungen aus den Buchungen im Bank-Hub.` : "Zinsen und Ausschüttungen, die sich einem Papier zuordnen lassen, gab es in den Buchungen im Bank-Hub nicht."}${m.ausOhne >= 0.5 ? ` Weitere ${eur(m.ausOhne)} ließen sich keinem Papier zuordnen; sie zählen zur Rendite zusammen, aber zu keiner Klasse.` : ""}${m.tage < 180 ? " Unter 180 Tagen steht die Entwicklung im genannten Zeitraum, noch kein Jahreswert." : ""}`;
  const objekte = r.objekte.map((o) => {
    const miete = (plan.einnahmen ?? []).filter((e) => o.id !== null && e.objekt === o.id).reduce((s, e) => s + e.betrag, 0) * 12;
    const annahme = Math.pow(o.q, 12) - 1;
    return `<tr><td><span class="name-farbe ${kl(o.klasse ?? "Sonstiges")}"><span class="farbe"></span>${esc(o.name)}</span>${o.fest !== null ? `<span class="unter">wächst auf die Auszahlung zu</span>` : ""}</td><td class="r">${satzProzent(annahme)}</td><td class="r">${miete > 0 && o.wert0 > 0 ? satzProzent(miete / o.wert0) : "–"}</td></tr>`;
  }).join("");
  return `<section class="feld" data-rendite><header><h2>Rendite je Assetklasse</h2></header>
      <p class="satz">Ziel ist deine Annahme, erreicht ist gemessen.</p>
      <h3>Flüssiges Vermögen</h3>
      <table class="tab eng" data-rendite="fluessig"><thead><tr><th>Klasse</th><th class="r">Ziel p.  a.</th><th class="r">Erreicht</th><th class="r">Seit Kauf</th></tr></thead><tbody>${zeilen}</tbody></table>
      <p class="klein" data-rendite="hinweis">${hinweis} Seit Kauf: Wert der Depotpositionen gegen ihren Einstand, ohne Zeitbezug.${jr && jr.rendite !== null ? ` „${jr.jahr} gesamt“: aus dem Startwert vom ${datum(jr.von)}, dem Wert am ${datum(jr.bis)} und den Geldflüssen dazwischen (siehe Vermögen).` : ""}</p>
      ${objekte ? `<h3>Immobilien und weitere Werte</h3>
      <table class="tab eng" data-rendite="objekte"><thead><tr><th>Objekt</th><th class="r">Annahme</th><th class="r">Miete ÷ Wert</th></tr></thead><tbody>${objekte}</tbody></table>
      <p class="klein">Annahme: Wertzuwachs im Jahr. Der Wert ist eingetragen und wächst nach der Annahme; gemessen wird er nicht. Miete ÷ Wert: Jahresmiete laut Plan gegen den heutigen Wert, vor Kosten und Zinsen.</p>` : ""}</section>`;
}

/** Zwei Segmente; das gewählte hat keine Aktion (ein Tipp darauf ändert nichts). */
const segmente = (name, a, b) => `<div class="segmente" role="group" aria-label="${name}">${[a, b].map(([text, an, akt]) =>
  `<button type="button" aria-pressed="${an}"${an ? "" : ` data-akt="${akt}"`}>${text}</button>`).join("")}</div>`;

const KURZ_ART = { immobilie: "Immobilie", auszahlung: "Auszahlung", wert: "Wert" };
export function htmlPlan(stand, alleJahre, real = true, zufall = null, sicht = "klassen", zeile = 0) {
  const r = ergebnis(stand);
  const mitInflation = r.inflation > 0, kaufkraft = mitInflation && real, mitSchulden = r.schuldenHeute > 0 || r.jahre.some((z) => z[7] > 0.5);
  const best = (z) => (kaufkraft ? 1 / z[8] : 1), fluss = (z) => (kaufkraft ? 1 / z[9] : 1); // Bestand zum Jahresende, Flüsse zum Jahresmittel
  const rw = reichweiteVon(r, real);
  const mitEin = (r.plan.einnahmen ?? []).length > 0;
  const nachKlassen = sicht !== "band";

  const zeitpunkte = [...r.verkaeufe.map((v) => [v.monat, verkaufText(v), ""]), ...r.ereignisse.map((x) => [x.monat, ereignisText(x), ""]),
    ...r.luecken.map((l) => [l.von, ["Lücke beginnt", `bis zu ${eur(fehlbetrag(l, kaufkraft))} fehlen${l.von !== l.bis ? `, bis ${monatJahr(l.bis)}` : ""}`], "luecke"]),
    ...(r.aufgebrauchtAb ? [[r.aufgebrauchtAb, ["Vermögen aufgebraucht", ""], "leer"]] : [])]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const ereignisse = zeitpunkte.map(([m, [titel, text], art]) => `<li class="${art}"><span class="wann">${monatJahr(m)}</span><span class="was"><span>${titel}</span>${text ? `<span class="unter">${text}</span>` : ""}</span></li>`).join("");
  const objekte = r.objekte.map((o) => `<li><span class="name ${kl(o.klasse ?? "Sonstiges")}"><span class="farbe"></span><span>${esc(o.name)}</span><span class="unter">${o.art === "auszahlung" ? (o.monat === null ? "Auszahlung, Termin offen" : `Auszahlung ${monatJahr(o.monat)}`) : `${KURZ_ART[o.art] ?? "Wert"}, ${o.monat === null ? "kein Verkauf geplant" : `Verkauf ${monatJahr(o.monat)}`}`}</span></span>
      <span class="rechts-spalte"><span class="wert">${eur(o.wert0)}</span>${o.id !== null ? `<button class="textknopf-messing" type="button" data-akt="objekt-aendern" data-id="${esc(o.id)}">Ändern</button>` : ""}</span></li>`).join("");
  const erledigt = [...r.erledigt.map((x) => `${x.art === "verkauf" ? "Verkauf" : x.art === "auszahlung" ? "Auszahlung" : x.art === "zufluss" ? "Zufluss" : "Abfluss"} ${esc(x.name)}${x.monat ? ` (${monatJahr(x.monat)})` : ""}`),
    ...r.hinweise.map((x) => `Kredit ${esc(x.name)}: Vertragsende ${monatJahr(x.monat)} ist vorbei, er gilt als im nächsten Monat fällig`)];

  const wichtig = wichtigeJahre(r);
  const jeJahr = new Map();
  const merke = (jahr, html) => jeJahr.set(jahr, (jeJahr.get(jahr) ?? "") + html);
  for (const v of r.verkaeufe) merke(v.jahr, `<span class="notiz-teil plus">${v.art === "auszahlung" ? "Auszahlung" : "Verkauf"} ${esc(v.name)}</span>`);
  for (const x of r.ereignisse) merke(x.jahr, `<span class="notiz-teil ${x.art === "zufluss" ? "plus" : x.art === "anschluss" || x.art === "zwischen" ? "" : "minus"}">${wort(x.art)} ${esc(x.name)}</span>`);
  const spalten = 5 + (mitEin ? 1 : 0);
  const zeilen = r.jahre.map((z, i) => {
    if (i === 0) return `<tr><td>heute</td><td class="r">${zahl(z[1] - z[7])}</td><td class="r nur-breit"></td>${mitEin ? `<td class="r"></td>` : ""}<td class="r"></td><td class="r"></td></tr>`;
    if (!alleJahre && !wichtig.has(z[0])) return "";
    const fehl = z[4] > 0.5 ? `<span class="notiz-teil minus">Fehlbetrag ${zahl(z[4] * best(z))}</span>` : "", f = fluss(z), aus = z[6] * f;
    // Ereignisse und Fehlbetrag stehen in einer eigenen Zeile über die ganze Breite, damit die Zahlen Platz behalten
    const notiz = (jeJahr.get(z[0]) ?? "") + fehl;
    return `<tr${notiz ? ' class="mit-notiz"' : ""}><td><b>${z[0]}</b><span class="unter">${alterZusatz(r, z[0])}</span></td><td class="r">${zahl((z[1] - z[7]) * best(z))}</td><td class="r nur-breit">${zahl(z[3] * f)}</td>
      ${mitEin ? `<td class="r">${zahl(z[5] * f)}</td>` : ""}<td class="r ${aus > 0.5 ? "" : aus < -0.5 ? "plus" : ""}">${zahl(aus)}</td><td class="r ${z[2] < -0.5 ? "minus" : ""}">${zahl(z[2] * f)}</td></tr>${notiz ? `<tr class="notiz"><td colspan="${spalten}">${notiz}</td></tr>` : ""}`;
  }).join("");

  return `<header class="seitenkopf"><h1 class="titel">Plan</h1><p class="untertitel">Hochrechnung bis ${monatJahr(r.ende)}</p></header>
    <section class="feld"><header><h2>Reichweite</h2>${rw.urteil}</header>
      <p class="kern">${rw.kern}</p>
      <p class="satz">${rw.satz}</p>
      <p class="ergebnis">Ohne Lücke möglich: ${eur(r.nachhaltigMonat)} zum Leben im Monat${mitInflation ? " in heutiger Kaufkraft" : ""}.</p>
      <div data-erfolg="sicher" aria-live="polite">${htmlSicher(r, zufall)}</div>
      <div class="segmente-reihe">${mitInflation ? segmente("Werte in", ["Kaufkraft heute", kaufkraft, "kaufkraft"], ["künftige Euro", !kaufkraft, "kaufkraft"]) : ""}
        ${segmente("Darstellung", ["Klassen", nachKlassen, "plan-sicht"], ["Bandbreite", !nachKlassen, "plan-sicht"])}</div>
      <svg class="verlauf" data-zeichnung="verlauf" data-sicht="${nachKlassen ? "klassen" : "band"}" role="img" aria-label="${nachKlassen ? "Vermögen über die Jahre, je Assetklasse eine Linie; die Werte stehen in der Ablesung darunter" : "Vermögen über die Jahre mit Bandbreite"}"></svg>
      ${nachKlassen ? `${htmlAblesung(r, zeile, real)}<p class="klein">Ziehen mit dem Finger oder der Regler wählt das Jahr.</p>` : `<p class="legende" data-erfolg="legende">${htmlLegende(r, zufall, true)}</p>`}</section>
    ${ereignisse ? `<section class="feld"><header><h2>Ereignisse</h2></header><ol class="zeitleiste">${ereignisse}</ol>${mitInflation ? `<p class="klein">Beträge in Euro zum jeweiligen Zeitpunkt.</p>` : ""}</section>` : ""}
    ${htmlLuecke(stand, r, real)}
    ${r.luecken.length ? `<section class="feld"><header><h2>Vorschläge</h2></header><div data-erfolg="vorschlaege" aria-live="polite">${htmlVorschlaege(stand, zufall)}</div></section>` : ""}
    ${objekte ? `<section class="feld"><header><h2>Objekte</h2></header><ul class="liste mit-farbe mit-knopf">${objekte}</ul></section>` : ""}
    <section class="feld"><header><h2>Erfolgsquote</h2></header>
      <div data-erfolg="plan" aria-live="polite">${htmlErfolgPlan(stand, zufall)}</div></section>
    <section class="feld"><header><h2>Was wäre, wenn</h2></header>
      <div data-erfolg="tabelle" aria-live="polite">${htmlErfolgTabelle(stand, zufall)}</div></section>
    ${htmlPlanIst(r)}
    ${htmlRendite(r)}
    <section class="feld"><header><h2>Jahr für Jahr</h2>
        <button class="umschalter" type="button" data-akt="jahre" aria-pressed="${alleJahre ? "true" : "false"}">${alleJahre ? "Nur wichtige Jahre" : "Alle Jahre"}</button></header>
      <div class="tab-rahmen"><table class="tab eng jahre"><thead><tr><th>Jahr</th><th class="r">${mitSchulden ? "Vermögen<br>netto" : "Vermögen"}</th><th class="r nur-breit">Ausgaben</th>${mitEin ? `<th class="r">Ein&shy;nahmen</th>` : ""}<th class="r">aus Portf.</th><th class="r">Ertrag</th></tr></thead><tbody>${zeilen}</tbody></table></div>
      <p class="klein">In € je Kalenderjahr${kaufkraft ? ", in heutiger Kaufkraft" : mitInflation ? ", in künftigen Euro" : ""}; Vermögen am Jahresende${mitSchulden ? " nach Darlehen" : ""}.${r.objekte.length ? " Ertrag: flüssiges Vermögen und angenommener Wertzuwachs der Objekte zusammen." : ""}</p></section>
    ${erledigt.length ? `<section class="feld"><header><h2>Erledigt</h2></header><p class="klein oben">Liegt in der Vergangenheit und zählt nicht mehr in der Hochrechnung:</p><ul class="liste einfach">${erledigt.map((x) => `<li>${x}</li>`).join("")}</ul></section>` : ""}`;
}

// ---------------------------------------------------------------- Zeichnungen
function schritt(roh) { // runder Achsenschritt: 1, 2 oder 5 mal Zehnerpotenz
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(roh, 1e-9)))), m = roh / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}
function achsenText(v) {
  if (v === 0) return "0";
  if (v >= 1e6) return new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 }).format(v / 1e6) + " Mio.";
  return new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 }).format(v / 1e3) + " T";
}
const f1 = (n) => Number(n).toFixed(1);

/** Jahreskurve: Entnahmen aufsummiert gegen den Plan, heute markiert, rechts die Zahlen. */
function zeichneJahr(svg, stand, W) {
  const j = entnahmenJahr(stand);
  if (!j) { svg.innerHTML = ""; return; }
  const H = 172, l = 2, re = 76, o = 18, u = 20, x1 = W - re;
  const X = (t) => l + t / (j.tageJahr - 1) * (x1 - l);
  const oben = Math.max(j.jahresplan, j.ist, 1) * 1.1, st = schritt(oben / 3.2);
  const Y = (v) => o + (1 - Math.max(0, v) / oben) * (H - o - u);
  let h = "";
  let achse = "";
  for (let v = st; v <= oben * 0.97; v += st) { h += `<line class="gitter" x1="${l}" y1="${f1(Y(v))}" x2="${x1}" y2="${f1(Y(v))}"/>`; achse += `<text x="${l}" y="${f1(Y(v) - 4)}">${zahl(v)}</text>`; }
  h += `<line class="grund" x1="${l}" y1="${f1(Y(0))}" x2="${x1}" y2="${f1(Y(0))}"/>`;
  const ersterTag = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334].map((d, i) => d + (i >= 2 && j.tageJahr === 366 ? 1 : 0));
  "JFMAMJJASOND".split("").forEach((b, i) => { const a = ersterTag[i], e = i < 11 ? ersterTag[i + 1] : j.tageJahr; h += `<text class="monat" x="${f1(X((a + e) / 2))}" y="${H - 4}">${b}</text>`; });
  // Plan: ein Stand (Monatsplan gleichmäßig über das Jahr), bis heute durchgezogen, danach gestrichelt
  const planBis = (t) => j.planMonat * 12 / j.tageJahr * Math.max(0, t - j.startTag + 1);
  h += `<line class="plan" x1="${f1(X(j.startTag))}" y1="${f1(Y(0))}" x2="${f1(X(j.heuteTag))}" y2="${f1(Y(planBis(j.heuteTag)))}"/>`;
  h += `<line class="plan spaeter" x1="${f1(X(j.heuteTag))}" y1="${f1(Y(planBis(j.heuteTag)))}" x2="${f1(X(j.tageJahr - 1))}" y2="${f1(Y(j.jahresplan))}"/>`;
  let d = `M${f1(X(j.startTag))} ${f1(Y(0))}`;
  for (let t = j.startTag; t <= j.heuteTag; t++) d += ` L${f1(X(t))} ${f1(Y(j.kurve[t]))}`;
  h += `<path class="ist" d="${d}"/>`;
  const xh = X(j.heuteTag), yP = Y(j.soll), yI = Y(j.ist);
  h += `<line class="heute" x1="${f1(xh)}" y1="${o - 6}" x2="${f1(xh)}" y2="${f1(Y(0))}"/><text class="mitte" x="${f1(Math.min(xh, x1 - 14))}" y="${o - 9}">heute</text>`;
  const art = j.differenz <= 0.5 ? "gut" : j.status === "leicht_ueber" ? "achtung" : "schlecht";
  if (Math.abs(yP - yI) > 3) h += `<line class="abstand ${art}" x1="${f1(xh)}" y1="${f1(yP)}" x2="${f1(xh)}" y2="${f1(yI)}"/>`;
  h += `<circle class="punkt-plan" cx="${f1(xh)}" cy="${f1(yP)}" r="3.5"/><circle class="punkt-ist" cx="${f1(xh)}" cy="${f1(yI)}" r="4.5"/>`;
  // Zahlen rechts: Plan im Jahr oben, Ist unten, der Abstand dazwischen; nie übereinander
  const xt = x1 + 8, yPlan = Y(j.jahresplan);
  let yIst = Math.max(yI, yPlan + 54), yAb = (yP + yI) / 2;
  if (yIst > H - u + 6) yIst = H - u + 6;
  h += `<text class="stark" x="${xt}" y="${f1(yPlan + 4)}">${zahl(j.jahresplan)}</text><text x="${xt}" y="${f1(yPlan + 17)}">Plan im Jahr</text>`;
  if (Math.abs(j.differenz) >= 0.5) { yAb = Math.min(Math.max(yAb, yPlan + 36), yIst - 18); h += `<text class="${art}" x="${xt}" y="${f1(yAb + 4)}">${j.differenz < 0 ? "−" : "+"}${zahl(Math.abs(j.differenz))}</text>`; }
  h += `<text class="stark" x="${xt}" y="${f1(yIst + 4)}">${zahl(j.ist)}</text><text x="${xt}" y="${f1(yIst + 17)}">entnommen</text>` + achse;
  svg.setAttribute("viewBox", `0 0 ${W} ${H + 8}`);
  svg.innerHTML = h;
}

/** Säulen je Monat gegen den Plan im Monat; Monate mit Zufluss bekommen einen Pfeil. */
function zeichneMonate(svg, stand, W) {
  const j = entnahmenJahr(stand);
  if (!j) { svg.innerHTML = ""; return; }
  const H = 120, l = 2, re = 2, o = 26, u = 18, n = 12, slot = (W - l - re) / n, bw = Math.min(22, slot * 0.56);
  const max = Math.max(j.planMonat * 1.15, ...j.monate.map((m) => m.wert ?? 0), 1);
  const Y = (v) => o + (1 - Math.max(0, v) / max) * (H - o - u);
  let h = `<line class="grund" x1="${l}" y1="${f1(Y(0))}" x2="${W - re}" y2="${f1(Y(0))}"/>`;
  j.monate.forEach((m, i) => {
    const cx = l + slot * (i + 0.5);
    if (m.wert !== null && m.wert > 0.5) h += `<rect class="saeule" x="${f1(cx - bw / 2)}" y="${f1(Y(m.wert))}" width="${f1(bw)}" height="${f1(Math.max(1.5, Y(0) - Y(m.wert)))}" rx="2"/>`;
    if (m.rein >= 0.5) h += `<path class="pfeil-zurueck" d="M${f1(cx)} ${f1(Y(0) - 22)} V${f1(Y(0) - 6)} M${f1(cx - 4)} ${f1(Y(0) - 10)} L${f1(cx)} ${f1(Y(0) - 5)} L${f1(cx + 4)} ${f1(Y(0) - 10)}"/>`;
    h += `<text class="monat" x="${f1(cx)}" y="${H - 3}">${"JFMAMJJASOND"[i]}</text>`;
  });
  if (j.planMonat > 0.5) h += `<line class="planlinie" x1="${l}" y1="${f1(Y(j.planMonat))}" x2="${W - re}" y2="${f1(Y(j.planMonat))}"/><line class="planlinie" x1="${l}" y1="8" x2="${l + 18}" y2="8"/><text x="${l + 24}" y="12">Plan ${eur(j.planMonat)} im Monat</text>`;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.innerHTML = h;
}

/** Reichweite im Überblick: Vermögen nach Darlehen laut Plan, dazu die Bandbreite der Verläufe und die Lücken. */
function zeichneReichweite(svg, stand, zufall, W) {
  const r = ergebnis(stand), J = r.jahre, T = zeiten(r), real = r.inflation > 0;
  const H = 196, l = 2, re = 6, o = 18, u = 22;
  const von = T[0], bis = Math.max(T[T.length - 1], von + 1 / 12);
  const wert = (z) => Math.max(0, (z[1] - z[7]) * (real ? 1 / z[8] : 1));
  const b0 = zufall?.erfolg?.band ? zufall.erfolg.band[real ? "real" : "nominal"] : null, band = b0 && b0.p90.length === J.length ? b0 : null;
  const max = Math.max(...J.map(wert), 1), st = schritt(max / 3);
  let oben = Math.ceil(max * 1.05 / st) * st;
  if (band) oben = Math.max(oben, Math.min(Math.ceil(Math.max(...band.p90) / st) * st, oben + Math.ceil(oben / 3 / st) * st));
  const X = (t) => l + (t - von) / (bis - von) * (W - l - re), Y = (v) => o + (1 - Math.min(oben, Math.max(0, v)) / oben) * (H - o - u);
  let h = "";
  let achse = "";
  for (let v = st; v <= oben + 1e-6; v += st) { h += `<line class="gitter" x1="${l}" y1="${f1(Y(v))}" x2="${W - re}" y2="${f1(Y(v))}"/>`; achse += `<text x="${l}" y="${f1(Y(v) - 4)}">${achsenText(v)}</text>`; }
  h += `<line class="grund" x1="${l}" y1="${f1(Y(0))}" x2="${W - re}" y2="${f1(Y(0))}"/>`;
  if (band) h += `<path class="band" d="${J.map((z, i) => `${i ? "L" : "M"}${f1(X(T[i]))} ${f1(Y(band.p90[i]))}`).join(" ")} ${[...J].reverse().map((z, i) => `L${f1(X(T[J.length - 1 - i]))} ${f1(Y(band.p10[J.length - 1 - i]))}`).join(" ")} Z"/>`;
  for (const lu of r.luecken) {
    const a = X(Math.max(von, xIso(lu.von) - 1 / 12)), b = X(Math.min(bis, xIso(lu.bis)));
    h += `<rect class="luecke" x="${f1(a)}" y="${o}" width="${f1(Math.max(3, b - a))}" height="${H - u - o}"/>`;
  }
  if (r.luecken[0]) { const lu = r.luecken[0], a = X(Math.max(von, xIso(lu.von) - 1 / 12)), b = X(Math.min(bis, xIso(lu.bis))); h += `<text class="luecke-text" x="${f1(Math.min(W - 20, Math.max(18, (a + b) / 2)))}" y="${o - 5}">Lücke</text>`; }
  h += `<path class="planweg" d="${J.map((z, i) => `${i ? "L" : "M"}${f1(X(T[i]))} ${f1(Y(wert(z)))}`).join(" ")}"/>`;
  h += `<circle class="punkt-ist" cx="${f1(X(T[T.length - 1]))}" cy="${f1(Y(wert(J[J.length - 1])))}" r="4"/>`;
  if (r.aufgebrauchtAb) h += `<line class="leer-linie" x1="${f1(X(xIso(r.aufgebrauchtAb)))}" y1="${o}" x2="${f1(X(xIso(r.aufgebrauchtAb)))}" y2="${H - u}"/>`;
  const spanne = bis - von, jeder = [1, 2, 5, 10, 20, 25, 50].find((n) => n * (W - l - re) / spanne >= 52) ?? 50;
  const jahre = [r.jahrHeute];
  for (let jj = Math.ceil((von + 0.01) / jeder) * jeder; jj < bis - jeder * 0.45; jj += jeder) if (jj - jahre[0] >= jeder * 0.6) jahre.push(jj);
  jahre.push(r.endeJahr);
  jahre.forEach((jj, i) => h += `<text class="${i === 0 ? "" : i === jahre.length - 1 ? "ende" : "mitte"}" x="${f1(i === 0 ? l : i === jahre.length - 1 ? W - re : X(jj))}" y="${H - 5}">${jj}</text>`);
  // Ereignisse (Verkäufe, Auszahlungen, Tilgungen, Zahlungen) als kleine Striche an der Zeitachse; Einzelheiten stehen im Plan
  for (const m of new Set([...r.verkaeufe, ...r.ereignisse].map((v) => v.monat))) { const x = X(Math.min(bis, Math.max(von, xIso(m)))); h += `<line class="marke-zeit" x1="${f1(x)}" y1="${f1(Y(0) - 7)}" x2="${f1(x)}" y2="${f1(Y(0))}"/>`; }
  h += achse;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.innerHTML = h;
}

/** Zeichnungen in echter Pixelbreite füllen (damit Schrift und Striche nicht verzerren). */
export function zeichne(root, stand, heute, real = true, zufall = null, zeile = 0) {
  const breite = (el, min) => Math.max(min, Math.round(el.getBoundingClientRect().width));
  const jahr = root.querySelector('[data-zeichnung="jahr"]');
  if (jahr) zeichneJahr(jahr, stand, breite(jahr, 240));
  const monate = root.querySelector('[data-zeichnung="monate"]');
  if (monate) zeichneMonate(monate, stand, breite(monate, 240));
  const rw = root.querySelector('[data-zeichnung="reichweite"]');
  if (rw) zeichneReichweite(rw, stand, zufall, breite(rw, 240));

  const verlauf = root.querySelector('[data-zeichnung="verlauf"]');
  if (verlauf) {
    const r = ergebnis(stand), J = r.jahre, T = zeiten(r);
    const W = breite(verlauf, 240), H = Math.round(Math.min(274, Math.max(204, W * 0.62)));
    const mitAlter = r.geburtsjahr !== null;
    const l = 48, re = 8, o = 10, u = mitAlter ? 36 : 22;
    const von = T[0], bis = Math.max(T[T.length - 1], von + 1 / 12);
    const um = (z) => (r.inflation > 0 && real ? 1 / z[8] : 1);
    const wert = (z) => Math.max(0, (z[1] - z[7]) * um(z)); // nach Darlehen, wahlweise in heutiger Kaufkraft
    const nachKlassen = verlauf.dataset.sicht === "klassen", S = nachKlassen ? stapel(r) : null;
    const max = nachKlassen ? Math.max(...J.map((z, i) => Math.max(wert(z), ...S[i].map((v) => v * um(z)))), 1) : Math.max(...J.map(wert), 1);
    const st = schritt(max / 4);
    let oben = Math.ceil(max / st) * st;
    // Band: 10. bis 90. Perzentil der Zufallsverläufe. Die Achse wächst dafür höchstens um ein Drittel; was darüber liegt, wird oben abgeschnitten.
    const b0 = !nachKlassen && zufall?.erfolg?.band ? zufall.erfolg.band[r.inflation > 0 && real ? "real" : "nominal"] : null, band = b0 && b0.p90.length === J.length ? b0 : null;
    if (band) oben = Math.max(oben, Math.min(Math.ceil(Math.max(...band.p90) / st) * st, oben + Math.ceil(oben / 3 / st) * st));
    const X = (t) => l + (t - von) / (bis - von) * (W - l - re), Y = (v) => o + (1 - Math.max(0, v) / oben) * (H - o - u);
    let html = "";
    for (let v = 0; v <= oben + 1e-6; v += st) html += `<line class="gitter" x1="${l}" y1="${f1(Y(v))}" x2="${W - re}" y2="${f1(Y(v))}"/><text class="achse-y" x="${l - 6}" y="${f1(Y(v) + 4)}">${achsenText(v)}</text>`;
    // Zeitachse: runde Jahre (Jahresanfang), darunter das Alter der ersten Person, so dicht, wie die Jahreszahlen nebeneinander Platz haben
    const spanne = bis - von, jeder = [1, 2, 5, 10, 20, 25, 50].find((n) => n * (W - l - re) / spanne >= 36) ?? 50, yJahr = mitAlter ? H - 19 : H - 5;
    for (let j = Math.ceil(von / jeder) * jeder; j <= bis + 1e-9; j += jeder) {
      if (X(j) - l < 14 && j > von) continue;
      html += `<line class="teil" x1="${f1(X(j))}" y1="${H - u}" x2="${f1(X(j))}" y2="${H - u + 4}"/><text class="achse-x" x="${f1(X(j))}" y="${yJahr}">${j}</text>`;
      if (mitAlter) html += `<text class="achse-x klein" x="${f1(X(j))}" y="${H - 4}">${j - r.geburtsjahr}</text>`;
    }
    if (mitAlter) html += `<text class="achse-y klein" x="${l - 6}" y="${H - 4}">${erstName(r)}</text>`;
    if (band) {
      const P = (v) => f1(Y(Math.min(oben, Math.max(0, v))));
      html += `<path class="band" d="${J.map((z, i) => `${i ? "L" : "M"}${f1(X(T[i]))} ${P(band.p90[i])}`).join(" ")} ${[...J].reverse().map((z, i) => `L${f1(X(T[J.length - 1 - i]))} ${P(band.p10[J.length - 1 - i])}`).join(" ")} Z"/>`;
    }
    // Lücken als getönte Streifen, Ereignisse als gestrichelte Linien
    for (const lu of r.luecken) { const a = X(Math.max(von, xIso(lu.von) - 1 / 12)), b = X(Math.min(bis, xIso(lu.bis))); html += `<rect class="luecke" x="${f1(a)}" y="${o}" width="${f1(Math.max(2, b - a))}" height="${H - u - o}"/>`; }
    for (const m of new Set([...r.verkaeufe, ...r.ereignisse].map((v) => v.monat))) html += `<line class="verkauf" x1="${f1(X(xIso(m)))}" y1="${o}" x2="${f1(X(xIso(m)))}" y2="${H - u}"/>`;
    const pfad = () => J.map((z, i) => `${i ? "L" : "M"}${f1(X(T[i]))} ${f1(Y(wert(z)))}`).join(" ");
    if (nachKlassen) {
      // je Klasse eine Linie; wo eine Klasse leer ist, setzt die Linie aus (statt auf der Grundlinie zu kleben)
      STAPEL.forEach(([key], k) => {
        let d = "", offen = false;
        J.forEach((z, i) => {
          const da = S[i][k] >= 0.5 || (i > 0 && S[i - 1][k] >= 0.5) || (i + 1 < J.length && S[i + 1][k] >= 0.5);
          if (!da) { offen = false; return; }
          d += `${offen ? "L" : "M"}${f1(X(T[i]))} ${f1(Y(S[i][k] * um(z)))} `; offen = true;
        });
        if (d) html += `<path class="linie kl-${key}" d="${d.trim()}"/>`;
      });
    }
    html += `<path class="mit" d="${pfad()}"/>`; // helle Linie: Summe, mit Darlehen das Vermögen nach Darlehen
    if (r.aufgebrauchtAb) html += `<line class="leer" x1="${f1(X(xIso(r.aufgebrauchtAb)))}" y1="${o}" x2="${f1(X(xIso(r.aufgebrauchtAb)))}" y2="${H - u}"/>`;
    if (nachKlassen) {
      Object.assign(verlauf.dataset, { x0: String(l), x1: String(W - re), y0: String(o), y1: String(H - u), von: String(von), bis: String(bis), oben: String(oben), w: String(W) });
      const p = punkte(r, zeileIm(r, zeile), real, masse(verlauf));
      html += `<line class="faden" x1="${p.x}" y1="${o}" x2="${p.x}" y2="${H - u}"/><g class="punkte">${p.html}</g>`;
    }
    verlauf.setAttribute("viewBox", `0 0 ${W} ${H}`);
    verlauf.innerHTML = html;
  }
}
