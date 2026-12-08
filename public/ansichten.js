// Portfolio – die vier Abteilungen als HTML und ihre Zeichnungen (SVG). Gerechnet wird in lib/rechnung.js.
import { eur, prozent, prozentVz, zahl, monat, monatJahr, datum, ergebnis, ueberblick, quoteText, fehlbetrag, EREIGNIS_WORT } from "./lib/stand.js";
import { SCHLUESSEL, monatNr } from "./lib/rechnung.js";
import { vorhersage } from "./lib/plan.js";
import { wegeFuerLuecke } from "./lib/optimierung.js";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const icon = (id) => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
const vz = (n) => (n > 0.005 ? "plus" : n < -0.005 ? "minus" : "");
const stueck = (n) => new Intl.NumberFormat("de-DE", { maximumFractionDigits: 3 }).format(n);
const satzProzent = (x) => new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 2 }).format(x * 100) + " %";
/** Alter der ersten Person in einem Kalenderjahr, als Zusatz „, Alter 59“ (leer ohne Geburtsjahr). */
const alterZusatz = (r, jahr) => (r.geburtsjahr === null ? "" : `Alter ${jahr - r.geburtsjahr}`);
/** Zeitpunkt einer Angabe "JJJJ-MM" als Jahreszahl mit Bruchteil (Monatsende). */
const xIso = (iso) => Number(String(iso).slice(0, 4)) + Number(String(iso).slice(5, 7)) / 12;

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
};

/** Rechteck in der Farbe eines Vermögensteils; „weitere“ wird schraffiert wie ein Baustoff im Plan. */
function rechteck(id, x, y, w, h) {
  const f = (n) => Number(n).toFixed(2);
  return id === "weitere"
    ? `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="url(#schraffur)"/>`
    : `<rect class="${id}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"/>`;
}
const bahn = (kl, anteil) => `<svg class="bahn-svg" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect class="bahn" x="0" y="0.5" width="100" height="9"/><rect class="${kl}" x="0" y="0" width="${(Math.min(1, Math.max(0, anteil)) * 100).toFixed(2)}" height="10"/></svg>`;

/** Ist gegen Plan: Urteil, Satz und zwei Balken (in Überblick und Entnahmen gleich). */
function blockIstPlan(e) {
  const ur = URTEIL[e.status];
  let satz, vergleich = "";
  if (e.ist === null) satz = "Es gibt noch keine gezählten Entnahmen.";
  else {
    satz = `Ihr entnehmt dem Portfolio ${eur(e.ist)} im Monat, geplant sind ${eur(e.plan)}.`;
    if (e.abweichung !== null && e.abweichung > 0) satz += ` Das sind ${prozent(e.abweichung)} mehr.`;
    const max = Math.max(e.ist, e.plan, 1);
    vergleich = `<div class="vergleich"><span class="name">Ist</span>${bahn("ist", e.ist / max)}<span class="betrag">${eur(e.ist)}</span>
      <span class="name">Plan</span>${bahn("plan", e.plan / max)}<span class="betrag">${eur(e.plan)}</span></div>`;
  }
  let grund = e.seit ? `Gerechnet seit ${datum(e.seit)}${e.rechnung === "netto" ? ", Zuflüsse von außen abgezogen" : ""}. ` : "";
  grund += `Ausgaben ${eur(e.bedarf)} im Monat, davon ${eur(e.einnahmen)} aus Einnahmen.`;
  if (e.korrekturBis) grund += ` Bis ${datum(e.korrekturBis)} gilt der von Hand vorgegebene Wert.`;
  return { urteil: `<span class="urteil ${ur.klasse}">${icon(ur.icon)}${ur.text}</span>`, html: `<p class="satz">${satz}</p>${vergleich}<p class="klein">${grund}</p>` };
}

/** Urteil zur Reichweite: aufgebraucht, Lücke oder reicht. real: Fehlbetrag in heutiger Kaufkraft (sonst in Euro von dann). */
function reichweiteVon(r, real = true) {
  const bis = monatJahr(r.ende), kk = r.inflation > 0 ? (real ? " in heutiger Kaufkraft" : " in künftigen Euro") : "";
  if (r.aufgebrauchtAb) return { urteil: `<span class="urteil schlecht">${icon("i-up")}Aufgebraucht ${monatJahr(r.aufgebrauchtAb)}</span>`, satz: `Mit dem Plan ist das Vermögen ${monatJahr(r.aufgebrauchtAb)} aufgebraucht, nach Schulden und Fehlbetrag.` };
  const l = r.luecken[0];
  if (l) {
    const mehr = r.luecken.length > 1 ? ` Danach ${r.luecken.length === 2 ? "folgt eine weitere Lücke" : `folgen ${r.luecken.length - 1} weitere Lücken`}.` : "";
    return { urteil: `<span class="urteil achtung">${icon("i-up")}${r.plan.lueckenOk ? "Überbrückt" : "Lücke"} ab ${monatJahr(l.von)}</span>`,
      satz: `Das Vermögen reicht bis ${bis}, aber ${l.von === l.bis ? `im ${monatJahr(l.von)}` : `von ${monatJahr(l.von)} bis ${monatJahr(l.bis)}`} fehlen flüssige Mittel: bis zu ${eur(fehlbetrag(l, r.inflation > 0 && real))}${kk}.${mehr}${r.plan.lueckenOk ? " Die Lücken werden überbrückt." : ""}` };
  }
  return { urteil: `<span class="urteil gut">${icon("i-check")}Reicht bis ${bis}</span>`, satz: `Mit dem Plan reicht das Vermögen ohne Lücke bis ${bis}.` };
}

// ---------------------------------------------------------------- Erfolgsquote (kommt nachträglich vom Rechner im Hintergrund)
const WARTET = "wird gerechnet …", OHNE = "Die Erfolgsquote ließ sich auf diesem Gerät nicht rechnen.";
const qt = (q) => `${quoteText(q)} %`;
function htmlErfolgKurz(stand, z) {
  if (z?.fehler) return OHNE;
  if (!z?.erfolg) return `Erfolgsquote ${WARTET}`;
  const e = z.erfolg;
  return `Erfolgsquote ${qt(e.quote)}: In ${quoteText(e.quote)} von 100 Verläufen mit schwankenden Renditen reicht das Vermögen bis ${monatJahr(ergebnis(stand).ende)}; in ${quoteText(e.ohneLuecke)} von 100 entsteht keine Lücke.`;
}
function htmlErfolgPlan(stand, z) {
  if (z?.fehler) return `<p class="satz">${OHNE}</p>`;
  if (!z?.erfolg) return `<p class="satz wartet">Die Verläufe werden gerechnet …</p>`;
  const e = z.erfolg, r = ergebnis(stand);
  return `<p class="satz">In ${quoteText(e.quote)} von 100 Verläufen reicht das Vermögen bis ${monatJahr(r.ende)}.</p>
    <dl class="angaben"><div><dt>ohne Lücke</dt><dd>${qt(e.ohneLuecke)}</dd></div><div><dt>mit Lücke, die überbrückt wird</dt><dd>${qt(e.mitLuecke)}</dd></div><div><dt>Vermögen aufgebraucht</dt><dd>${qt(e.aufgebraucht)}</dd></div></dl>
    ${e.lueckeJedesZehnte ? `<p class="klein">In jedem zehnten Verlauf beginnt eine Lücke schon ${monatJahr(e.lueckeJedesZehnte)}.</p>` : ""}`;
}
function htmlErfolgTabelle(stand, z) {
  if (z?.fehler) return `<p class="satz">${OHNE}</p>`;
  if (!z?.tabelle) return `<p class="satz wartet">Die Fälle werden gerechnet …</p>`;
  const zeilen = z.tabelle.map((t) => `<tr class="${t.id === "plan" ? "jetzt" : ""}"><td>${esc(t.name)}</td><td class="r">${t.aufgebrauchtAb ? `<span class="minus">leer ${monatJahr(t.aufgebrauchtAb)}</span>` : t.lueckeAb ? monatJahr(t.lueckeAb) : "keine"}</td><td class="r">${eur(t.nachhaltig)}</td><td class="r">${qt(t.quote)}</td></tr>`).join("");
  return `<table class="tab"><thead><tr><th>Fall</th><th class="r">Lücke ab</th><th class="r">ohne Lücke möglich</th><th class="r">Erfolg</th></tr></thead><tbody>${zeilen}</tbody></table>`;
}
const htmlErfolgZahl = (z) => (z?.erfolg ? qt(z.erfolg.quote) : "");
const htmlLegende = (z) => `<span class="eintrag"><span class="strich-voll"></span>Vermögen nach Schulden</span>${z?.erfolg ? `<span class="eintrag"><span class="flaeche-band"></span>8 von 10 Verläufen</span>` : ""}`;
const ERFOLG_TEILE = { ueberblick: htmlErfolgKurz, plan: htmlErfolgPlan, tabelle: htmlErfolgTabelle, zahl: (stand, z) => htmlErfolgZahl(z), legende: (stand, z) => htmlLegende(z), vorschlaege: (stand, z) => htmlVorschlaege(stand, z) };
/** Trägt die Ergebnisse des Rechners in die schon gezeigte Seite ein (ohne sie neu aufzubauen). */
export function fuelleErfolg(root, stand, z) {
  for (const el of root.querySelectorAll("[data-erfolg]")) { const f = ERFOLG_TEILE[el.dataset.erfolg]; if (f) el.innerHTML = f(stand, z); }
}

// ---------------------------------------------------------------- Überblick
export function htmlUeberblick(stand, heute, zufall = null) {
  const u = ueberblick(stand, heute), r = u.reichweite, e = ergebnis(stand);
  const teile = u.teile.map((t) => `<li><svg class="marke balken" viewBox="0 0 14 10" aria-hidden="true">${rechteck(t.id, 0, 0, 14, 10)}</svg>
      <span>${esc(t.name)}</span><span class="wert">${eur(t.wert)}</span><span class="anteil">${prozent(t.anteil)}</span></li>`).join("");
  const ip = blockIstPlan(u.entnahmen), rw = reichweiteVon(e);
  const marken = r.marken.filter((m) => m.text).map((m) => `<li class="${m.art === "leer" ? "leer" : m.art === "luecke" ? "luecke" : ""}"><span class="alter">${m.jahr}</span><span>${esc(m.text)}</span></li>`).join("");
  return `<h1 class="unsichtbar">Überblick</h1>
    <section class="gesamt" aria-label="Gesamtvermögen">
      <p class="wort">Gesamtvermögen</p>
      <p class="zahl">${eur(u.gesamt)}</p>
      <svg class="balken" data-zeichnung="balken" role="img" aria-label="Aufteilung des Vermögens"></svg>
      <ul class="teile">${teile}</ul>
      ${u.schulden > 0 ? `<dl class="angaben netto"><div><dt>Schulden</dt><dd>−${eur(u.schulden)}</dd></div><div><dt>Nettovermögen</dt><dd>${eur(u.netto)}</dd></div></dl>` : ""}
    </section>
    <section class="feld"><header><h2>Entnahmen</h2>${ip.urteil}</header>${ip.html}</section>
    <section class="feld">
      <header><h2>Reichweite</h2>${rw.urteil}</header>
      <p class="satz">${rw.satz}</p>
      <svg class="kette" data-zeichnung="kette" role="img" aria-label="Maßkette von ${r.von} bis ${r.bis}"></svg>
      <ul class="marken jahre">${marken}</ul>
      ${r.sammel ? `<p class="klein">${esc(r.sammel)}</p>` : ""}
      <p class="klein" data-erfolg="ueberblick">${htmlErfolgKurz(stand, zufall)}</p>
    </section>`;
}

// ---------------------------------------------------------------- Vermögen
const KURZ_ART = { immobilie: "Immobilie", auszahlung: "Auszahlung", wert: "Wert" };
/** Was am Vertragsende eines Kredits geschieht, als Halbsatz. */
function amEndeText(k, plan) {
  const wert = (plan.werte ?? []).find((w) => w.tilgt && w.tilgt === k.id);
  if (!(k.restAmEnde > 0)) return "";
  const anschluss = k.anschluss ? ` Anschlussfinanzierung zu ${stueck(k.anschluss.zins)} % Zins und ${stueck(k.anschluss.tilgung)} % Tilgung${k.anschluss.abloesung ? `, Ablösung ${monatJahr(k.anschluss.abloesung)}${k.anschluss.abloesungAus ? ` aus ${esc(KURZ(k.anschluss.abloesungAus))}` : ""}` : ""}` : "";
  if (wert) return `, dann ${eur(k.restAmEnde)} aus der Auszahlung ${esc(wert.name)} (${monatJahr(wert.verkauf)})`;
  return k.anschluss ? `, dann ${eur(k.restAmEnde)}${anschluss}` : `, dann ${eur(k.restAmEnde)} zu tilgen${k.tilgungAus ? ` aus ${esc(KURZ(k.tilgungAus))}` : ""}`;
}
export function htmlVermoegen(stand) {
  const r = ergebnis(stand), plan = r.plan;
  const klassen = [...r.klassen].filter((k) => Math.abs(k.wert) >= 0.5).sort((a, b) => b.wert - a.wert);
  const maxAnteil = Math.max(...klassen.map((k) => k.anteil), 0.0001);
  const zus = klassen.map((k) => `<li><span class="name">${esc(k.name)}</span><span class="wert">${eur(k.wert)}</span><span class="anteil">${prozent(k.anteil)}</span>
      <span class="voll">${bahn("ist", k.anteil / maxAnteil)}</span></li>`).join("");

  const gv = r.wertMitEinstand - r.einstand;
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
    return `<details class="klappe"><summary><span class="name">${esc(d.name)}</span><span class="wert">${eur(wert)}</span>
        <span class="anteil ${ein > 0 ? vz(wE - ein) : ""}">${ein > 0 ? prozentVz((wE - ein) / ein) : ""}</span></summary>
      <table class="tab"><thead><tr><th>Wertpapier</th><th class="r">Wert in €</th><th class="r">seit Kauf</th></tr></thead><tbody>${zeilen}</tbody></table>
      ${ps[0]?.datum ? `<p class="klein">Bestand vom ${datum(ps[0].datum)}</p>` : ""}</details>`;
  }).join("");

  const jeTitel = new Map();
  for (const d of stand.depots ?? []) for (const p of d.positionen ?? []) {
    const t = jeTitel.get(p.isin) ?? { name: p.name, wert: 0 };
    t.wert += p.wert; jeTitel.set(p.isin, t);
  }
  const top = [...jeTitel.values()].sort((a, b) => b.wert - a.wert).slice(0, 8)
    .map((t) => `<li><span class="name">${esc(t.name)}</span><span class="wert">${eur(t.wert)}</span><span class="anteil">${prozent(r.gesamt > 0 ? t.wert / r.gesamt : 0)}</span></li>`).join("");

  const konten = (stand.konten ?? []).map((k) => `<li><span class="name">${esc(k.name)}<span class="unter">${esc([k.bank, k.nr].filter(Boolean).join(", "))}</span></span>
      <span class="wert">${k.saldo === null || k.saldo === undefined ? "–" : eur(k.saldo)}</span></li>`).join("");
  const erledigtNamen = new Set(r.erledigt.filter((x) => x.art === "verkauf" || x.art === "auszahlung").map((x) => x.name));
  const werte = (plan.werte ?? []).filter((w) => !erledigtNamen.has(w.name)).map((w) => {
    const teile = [w.art === "immobilie" ? "Immobilie" : esc(w.klasse)];
    if (w.verkauf) teile.push(`${w.art === "auszahlung" ? "Auszahlung" : "Verkauf"} ${monatJahr(w.verkauf)}`); else if (w.liquide) teile.push("laufend entnehmbar"); else teile.push("kein Verkauf geplant");
    const mieten = (plan.einnahmen ?? []).filter((e) => e.objekt === w.id).reduce((s, e) => s + e.betrag, 0);
    if (mieten > 0) teile.push(`Miete ${eur(mieten)} im Monat`);
    return `<li><span class="name">${esc(w.name)}<span class="unter">${teile.join(", ")}</span></span><span class="wert">${eur(w.wert)}</span></li>`;
  }).join("");

  let entwicklung;
  if (!r.hatVerlauf) entwicklung = `<p class="satz">Erster Messpunkt. Die Wertentwicklung entsteht ab dem nächsten Lauf des Programms auf dem Surface.</p>`;
  else entwicklung = `<dl class="angaben">
      <div><dt>Messzeitraum</dt><dd>${datum(r.verlaufSeit)} bis heute, ${r.verlaufTage} Tage</dd></div>
      <div><dt>Wertentwicklung, zeitgewichtet</dt><dd class="${vz(r.twr)}">${prozentVz(r.twr)}</dd></div>
      ${r.twrProJahr !== null ? `<div><dt>pro Jahr</dt><dd class="${vz(r.twrProJahr)}">${prozentVz(r.twrProJahr)}</dd></div>` : ""}
      <div><dt>Ertrag</dt><dd class="${vz(r.ertragSeitStart)}">${eur(r.ertragSeitStart)}</dd></div></dl>
      <p class="klein">Gemessen werden Depots und Konten.</p>`;

  const objektName = (id) => (plan.werte ?? []).find((w) => w.id === id)?.name ?? null;
  const schulden = (plan.schulden ?? []).map((k, i) => `<li><span class="name">${esc(k.name)}<span class="unter">${k.objekt && objektName(k.objekt) ? `${esc(objektName(k.objekt))}, ` : ""}Vertragsende ${monatJahr(k.ende)}${amEndeText(k, plan)}${k.rate > 0 ? `; Rate ${eur(k.rate)} im Monat` : ""}</span></span>
      <span class="wert">−${eur(r.kredite[i]?.h0 ?? k.heute)}</span></li>`).join("");

  return `<h1 class="titel">Vermögen</h1><p class="untertitel">${eur(r.gesamt)} gesamt${r.schuldenHeute > 0 ? `, nach Schulden ${eur(r.nettoVermoegen)}` : ""}</p>
    <section class="feld"><header><h2>Zusammensetzung</h2></header><ul class="liste dreispaltig mit-bahn">${zus}</ul></section>
    <section class="feld"><header><h2>Depots</h2><span class="rechts">${eur(r.depots)}</span></header>
      ${r.einstand > 0 ? `<p class="satz">Seit Kauf <span class="${vz(gv)}">${prozentVz(gv / r.einstand)}</span>, das sind ${eur(gv)} auf ${eur(r.einstand)} Einstand.</p>` : ""}
      ${depots}</section>
    ${top ? `<section class="feld"><header><h2>Größte Positionen</h2></header><ul class="liste dreispaltig">${top}</ul></section>` : ""}
    <section class="feld"><header><h2>Konten</h2><span class="rechts">${eur(r.konten)}</span></header><ul class="liste">${konten}</ul></section>
    ${werte ? `<section class="feld"><header><h2>Immobilien und weitere Werte</h2><span class="rechts">${eur(r.weitere)}</span></header><ul class="liste">${werte}</ul></section>` : ""}
    ${schulden ? `<section class="feld"><header><h2>Schulden</h2><span class="rechts">−${eur(r.schuldenHeute)}</span></header><ul class="liste">${schulden}</ul></section>` : ""}
    <section class="feld"><header><h2>Wertentwicklung</h2></header>${entwicklung}</section>`;
}

// ---------------------------------------------------------------- Entnahmen
export function htmlEntnahmen(stand, heute) {
  const r = ergebnis(stand), u = ueberblick(stand, heute), plan = r.plan;
  const ip = blockIstPlan(u.entnahmen);

  let deckung;
  if (r.hatVerlauf && r.nettoEntnahmenVerlauf > 0) {
    const d = r.ertragSeitStart / r.nettoEntnahmenVerlauf;
    deckung = `<p class="satz">${d >= 1 ? `Ja. Die Erträge decken die Entnahmen (${prozent(d)}).` : `Nein. Die Erträge decken die Entnahmen nur zu ${prozent(Math.max(0, d))}, der Rest geht an die Substanz.`}</p>
      <dl class="angaben"><div><dt>Ertrag seit ${datum(r.verlaufSeit)}</dt><dd class="${vz(r.ertragSeitStart)}">${eur(r.ertragSeitStart)}</dd></div>
      <div><dt>Entnahmen im selben Zeitraum, netto</dt><dd>${eur(r.nettoEntnahmenVerlauf)}</dd></div></dl>`;
  } else if (r.hatVerlauf) deckung = `<p class="satz">Seit ${datum(r.verlaufSeit)} gab es netto keine Entnahmen. Der Ertrag in dieser Zeit: ${eur(r.ertragSeitStart)}.</p>`;
  else deckung = `<p class="satz">Das zeigt sich ab dem zweiten Lauf des Programms auf dem Surface. Bis dahin gibt es nur einen Messpunkt.</p>`;
  const j = r.erste12, saldo = j.rendite - j.ausPortfolio;
  const ausblick = `<p class="klein">Geplant für die nächsten 12 Monate: Ausgaben ${eur(j.bedarf)}, davon ${eur(j.einnahmen)} aus Einnahmen und ${eur(j.ausPortfolio)} aus dem Portfolio.
    Erwarteter Ertrag ${eur(j.rendite)}: Das Vermögen ${saldo >= 0 ? "wächst" : "sinkt"} um ${eur(Math.abs(saldo))}.</p>`;

  const mitFest = r.stufen.some((s) => s.fest > 0.5), mitRaten = r.stufen.some((s) => s.raten > 0.5);
  const stufen = r.stufen.map((s) => `<tr class="${s.jetzt ? "jetzt" : ""}"><td>${s.jetzt ? "jetzt" : `ab ${s.jahr}`}<span class="unter">${s.jetzt ? (r.alter === null ? "" : `Alter ${r.alter}`) : alterZusatz(r, s.jahr)}</span></td>
      <td class="r">${zahl(s.bedarf)}</td>${mitFest ? `<td class="r">${s.fest > 0.5 ? zahl(s.fest) : "–"}</td>` : ""}${mitRaten ? `<td class="r">${s.raten > 0.5 ? zahl(s.raten) : "–"}</td>` : ""}
      <td class="r">${s.einnahmen > 0.5 ? zahl(s.einnahmen) : "–"}</td>
      <td class="r">${s.portfolio >= 0 ? zahl(s.portfolio) : `<span class="plus">+${zahl(-s.portfolio)}</span>`}</td></tr>`).join("");
  const steigt = (e) => (e.steigerung === null || e.steigerung === undefined ? (r.inflation > 0 ? ", steigt mit der Inflation" : "") : e.steigerung === 0 ? (r.inflation > 0 ? ", ohne Steigerung" : "") : `, ${e.steigerung > 0 ? "steigt" : "sinkt"} um ${stueck(Math.abs(e.steigerung))} % im Jahr`);
  const objektName = (id) => (plan.werte ?? []).find((w) => w.id === id)?.name ?? null;
  const zeitraum = (e) => [e.ab ? `ab ${monatJahr(e.ab)}` : "", e.bis ? `bis ${monatJahr(e.bis)}` : "", e.objekt && objektName(e.objekt) ? `bis zum Verkauf von ${esc(objektName(e.objekt))}` : ""].filter(Boolean).join(" ");
  const einnahmen = (plan.einnahmen ?? []).map((e) => `<li><span class="name">${esc(e.name)}<span class="unter">${[zeitraum(e), steigt(e).replace(/^, /, "")].filter(Boolean).join(", ") || "läuft"}</span></span><span class="wert">${eur(e.betrag)}</span></li>`).join("");
  const feste = (plan.ausgaben ?? []).map((a) => `<li><span class="name">${esc(a.name)}<span class="unter">${a.bis ? `bis ${monatJahr(a.bis)}` : "ohne Ende"}</span></span><span class="wert">${eur(a.betrag)}</span></li>`).join("");

  const mon = r.monate.map((m) => `<tr><td>${monat(m.monat)}</td><td class="r">${zahl(m.raus)}</td><td class="r">${m.rein > 0 ? zahl(m.rein) : "–"}</td></tr>`).join("")
    + (r.korrektur ? `<tr class="jetzt"><td>${datum(r.korrektur.ab)} bis ${datum(r.korrektur.bis)}<span class="unter">von Hand vorgegeben</span></td><td class="r">${zahl(r.korrektur.betrag)}</td><td class="r">–</td></tr>` : "");
  const z = stand.zaehlung ?? {};
  const gezaehlt = `Gezählt ${z.buchungen ?? 0} Buchungen, ohne Überweisungen zwischen eigenen Konten (${z.umbuchungen ?? 0}), Wertpapiergeschäfte und doppelte Buchungen (${z.dubletten ?? 0}).`;

  return `<h1 class="titel">Entnahmen</h1><p class="untertitel">aus dem Portfolio, pro Monat</p>
    <section class="feld"><header><h2>Ist gegen Plan</h2>${ip.urteil}</header>${ip.html}</section>
    <section class="feld"><header><h2>Deckt die Rendite die Entnahmen?</h2></header>${deckung}${ausblick}</section>
    <section class="feld"><header><h2>Ausgaben und Einnahmen im Monat</h2></header>
      <div class="tab-rahmen"><table class="tab eng"><thead><tr><th>Zeitpunkt</th><th class="r">Bedarf</th>${mitFest ? `<th class="r">fest</th>` : ""}${mitRaten ? `<th class="r">Raten</th>` : ""}<th class="r">Einnahmen</th><th class="r">Portfolio</th></tr></thead><tbody>${stufen}</tbody></table></div>
      <p class="klein">In € pro Monat${r.inflation > 0 ? ", in heutiger Kaufkraft" : ""}.${r.festModus === "enthalten" && r.festAnzahl ? " Die festen Ausgaben sind im Bedarf enthalten." : ""}</p>
      ${einnahmen ? `<h3>Einnahmen</h3><ul class="liste">${einnahmen}</ul>` : ""}
      ${feste ? `<h3>Feste Ausgaben</h3><ul class="liste">${feste}</ul>` : ""}</section>
    <section class="feld"><header><h2>Entnahmen je Monat</h2><span class="rechts">${eur(r.abfluss)}</span></header>
      ${mon ? `<table class="tab"><thead><tr><th>Monat</th><th class="r">Entnahmen in €</th><th class="r">Zuflüsse</th></tr></thead><tbody>${mon}</tbody></table>` : `<p class="satz">Noch keine gezählten Entnahmen.</p>`}
      <p class="klein">${gezaehlt}</p></section>`;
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

export const KURZ = (klasse) => klasse.replace(/ ?[&(].*$/, "").trim(); // „Aktien & Aktienfonds“ -> „Aktien“, „Konten (Liquidität)“ -> „Konten“
const zieleText = (ziele) => (ziele ?? []).map((t) => `${stueck(t.anteil)} % ${KURZ(t.klasse)}`).join(", ");
/** Wohin ein Zufluss geht: „ auf die Konten“, „ in Aktien“ oder „; davon 50 % Aktien, 30 % Anleihen, der Rest auf die Konten“. */
const wohin = (ziele) => {
  const z = ziele ?? [], summe = z.reduce((s, t) => s + t.anteil, 0);
  if (!z.length) return " auf die Konten";
  return z.length === 1 && summe >= 99.995 ? ` in ${esc(KURZ(z[0].klasse))}` : `; davon ${esc(zieleText(z))}${summe < 99.995 ? ", der Rest auf die Konten" : ""}`;
};
const wort = (art) => EREIGNIS_WORT[art][0];
function ereignisText(x) {
  if (x.art === "anschluss" || x.art === "zwischen") return `${wort(x.art)} ${esc(x.name)}: ${eur(x.betrag)} laufen weiter, ${stueck(x.zins)} % Zins, ${stueck(x.tilgung)} % Tilgung, Rate ${eur(x.rate)} im Monat`;
  if (x.art === "tilgung" && x.ausObjekt) return `Tilgung ${esc(x.name)}: ${eur(x.betrag)} aus ${esc(x.ausObjekt)}`;
  return `${wort(x.art)} ${esc(x.name)}: ${eur(x.betrag)}${x.art === "zufluss" ? wohin(x.ziele) : x.aus ? `, zuerst aus ${esc(KURZ(x.aus))}` : ""}`;
}
function verkaufText(v) {
  const was = v.art === "auszahlung" ? "Auszahlung" : "Verkauf";
  return `${was} ${esc(v.name)}: ${eur(v.wert)}${v.kostenProzent > 0 ? `, nach ${stueck(v.kostenProzent)} % Kosten und Steuern ${eur(v.erloes)}` : ""}${v.getilgt > 0.5 ? `, davon ${eur(v.getilgt)} für Kredite, frei ${eur(v.frei)}` : ""}${v.frei > 0.5 ? wohin(v.ziele) : ""}`;
}

// Assetklassen in der Zeichnung: je Klasse eine Linie. Jede Klasse hat ihre feste Farbe (styles.css, --k-…),
// egal welche Klassen gerade vorkommen. Die Liste darunter nennt sie in umgekehrter Folge (Konten zuerst).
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
    `<li><span class="name"><span class="strich kl-${STAPEL[k][0]}"></span>${STAPEL[k][1]}</span><span class="wert${w[k] < 0.5 ? " leer" : ""}">${w[k] < 0.5 ? "–" : eur(w[k] * f)}</span></li>`).join("");
  const fehl = z[4] > 0.5 ? `<li class="minus"><span class="name"><span class="strich"></span>Fehlbetrag</span><span class="wert">−${eur(z[4] * f)}</span></li>` : "";
  // die dunkle Linie der Zeichnung ist die Summe, mit Schulden das Vermögen nach Schulden
  const summe = r.schuldenHeute > 0 || r.jahre.some((x) => x[7] > 0.5)
    ? `${fehl}<li class="summe"><span class="name"><span class="strich"></span>Summe</span><span class="wert">${eur(z[1] * f)}</span></li><li><span class="name"><span class="strich"></span>Schulden</span><span class="wert">${z[7] > 0.5 ? `−${eur(z[7] * f)}` : "–"}</span></li><li class="summe"><span class="name"><span class="strich kl-summe"></span>nach Schulden</span><span class="wert">${eur((z[1] - z[7]) * f)}</span></li>`
    : `${fehl}<li class="summe"><span class="name"><span class="strich kl-summe"></span>Summe</span><span class="wert">${eur(z[1] * f)}</span></li>`;
  const alter = alterZusatz(r, z[0]);
  return { i, titel: i === 0 ? `Heute${r.alter === null ? "" : `, Alter ${r.alter}`}` : `${letzte ? monatJahr(r.ende) : `Ende ${z[0]}`}${alter ? `, ${alter}` : ""}`, html: zeilen + summe };
}
function htmlAblesung(r, zeile, real) {
  const a = ablesung(r, zeile, real);
  return `<div class="ablesung" data-ablesung>
      <label class="regler"><span data-ablesung-titel>${a.titel}</span>
        <input type="range" min="0" max="${r.jahre.length - 1}" step="1" value="${a.i}" data-alter-regler aria-label="Zeitpunkt wählen, von heute bis ${monatJahr(r.ende)}"></label>
      <ul class="liste klassen" data-ablesung-liste aria-live="off">${a.html}</ul></div>`;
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
  const w = wegeFuerLuecke(stand), L = w.luecke, ok = r.plan.lueckenOk;
  const da = r.objekte.filter((o) => o.monat === null || o.monat > L.von).map((o) => `${esc(o.name)}${o.monat ? ` (${o.art === "auszahlung" ? "Auszahlung" : "Verkauf"} ${monatJahr(o.monat)})` : ""}`);
  const wirkung = (x) => (x.art === "ueberbruecken" ? "" : `<span class="unter">${x.aufgebrauchtAb !== null ? "danach wäre das Vermögen später aufgebraucht" : x.lueckeAb === null ? "danach ohne Lücke" : "schließt diese Lücke, eine spätere bleibt"}</span>`);
  const wege = w.wege.filter((x) => !(ok && x.art === "ueberbruecken")).map((x, i) => `<li><span class="name">${esc(x.titel)}${wirkung(x)}</span><button class="umschalter" type="button" data-akt="weg" data-weg="${i}">Übernehmen</button></li>`).join("");
  return `<section class="feld luecke"><header><h2>Lücke</h2><span class="rechts">${monatJahr(L.von)}</span></header>
      <p class="satz">${L.von === L.bis ? `Im ${monatJahr(L.von)} fehlen` : `Von ${monatJahr(L.von)} bis ${monatJahr(L.bis)} fehlen`} flüssige Mittel, ${L.von === L.bis ? betrag : `am meisten im ${monatJahr(L.maxAm)}: ${betrag}`}.${da.length ? ` Noch da: ${da.join(", ")}.` : " Weitere Werte zum Verkaufen gibt es nicht."}${ok ? " Im Plan steht: wird überbrückt." : ""}</p>
      <ul class="liste wege">${wege}</ul></section>`;
}
/** Die Wege zur gezeigten Lücke (für die Steuerung: „Übernehmen“). */
export const wegeZurLuecke = (stand) => wegeFuerLuecke(stand)?.wege.filter((x) => !(ergebnis(stand).plan.lueckenOk && x.art === "ueberbruecken")) ?? [];

/** Inhalt des Abschnitts „Vorschläge“ (kommt nachträglich vom Rechner im Hintergrund). */
function htmlVorschlaege(stand, z) {
  if (z?.fehler) return `<p class="satz">Die Vorschläge ließen sich auf diesem Gerät nicht rechnen.</p>`;
  if (!z?.vorschlaege) return `<p class="satz wartet">Die Varianten werden gerechnet …</p>`;
  const liste = z.vorschlaege.liste, r = ergebnis(stand);
  if (!liste.length) return `<p class="satz">Es gibt keine Variante, die die Lücke schließt.</p>`;
  const art = (x) => (x.art === "bruecke" ? "Der Plan bleibt, die Lücke wird überbrückt." : x.art === "bedarf" ? `Ohne Lücke, mit ${eur(x.bedarf)} Bedarf im Monat.` : "Ohne Lücke, der Bedarf bleibt.");
  const nurBedarf = liste.every((x) => x.art === "bedarf");
  return `<p class="satz">${nurBedarf ? "Der Bedarf lässt sich mit den vorhandenen Werten nicht halten. So kommt ihr ihm am nächsten:" : "So lässt sich der Bedarf decken, geordnet nach der Erfolgsquote:"}</p>
    <ol class="vorschlaege">${liste.map((x, i) => `<li><h3>Erfolgsquote ${qt(x.quote)}</h3>
      <p class="werte">${art(x)} In ${qt(x.ohneLuecke)} der Verläufe entsteht keine Lücke. Vermögen ${monatJahr(r.ende)}: ${eur(x.ende)}${r.inflation > 0 ? " in heutiger Kaufkraft" : ""}.</p>
      <ul class="schritte">${x.schritte.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
      <button class="umschalter" type="button" data-akt="vorschlag" data-nr="${i}">Übernehmen</button></li>`).join("")}</ol>
    <p class="klein">Rechenvorschläge zu Zeitpunkten im eigenen Plan, keine Anlageberatung. „Übernehmen“ trägt die Änderung in die Einstellungen ein; gültig wird sie mit „Speichern“.</p>`;
}

/** Plan gegen Ist: was der Startplan und der zuletzt gespeicherte Plan für heute vorhergesagt haben. */
function htmlPlanIst(r) {
  const st = r.plan.staende ?? [];
  if (!st.length) return "";
  const ist = r.nettoVermoegen, tag = String(r.heute).slice(0, 10);
  const zeile = (s, name) => { const v = vorhersage(s, r.heute); if (v === null) return ""; const d = ist - v; return `<div><dt>${name} vom ${datum(s.d)}</dt><dd>${eur(v)}${Math.abs(d) >= 0.5 ? `<span class="unter ${vz(d)}">${d >= 0 ? "+" : "−"}${eur(Math.abs(d))}</span>` : ""}</dd></div>`; };
  const start = st[0], letzter = st.length > 1 ? st[st.length - 1] : null;
  const fuss = `Projektbeginn ${monatJahr(r.plan.beginn)}, ${st.length} ${st.length === 1 ? "Planstand" : "Planstände"}.`;
  if (start.d >= tag) return `<section class="feld"><header><h2>Plan gegen Ist</h2></header>
      <p class="satz">Der Startplan ist vom ${datum(start.d)}. Ob das Vermögen über oder unter seiner Vorhersage liegt, zeigt sich hier mit den nächsten Bankdaten.</p><p class="klein">${fuss}</p></section>`;
  return `<section class="feld"><header><h2>Plan gegen Ist</h2></header>
      <dl class="angaben"><div><dt>Vermögen nach Schulden heute</dt><dd>${eur(ist)}</dd></div>${zeile(start, "laut Startplan")}${letzter && letzter.d < tag ? zeile(letzter, "laut Plan") : ""}</dl>
      <p class="klein">${fuss} Darunter steht jeweils, wie weit das Vermögen über oder unter der damaligen Vorhersage liegt.</p></section>`;
}

export function htmlPlan(stand, alleJahre, real = true, zufall = null, sicht = "klassen", zeile = 0) {
  const r = ergebnis(stand);
  const mitInflation = r.inflation > 0, kaufkraft = mitInflation && real, mitSchulden = r.schuldenHeute > 0 || r.jahre.some((z) => z[7] > 0.5);
  const best = (z) => (kaufkraft ? 1 / z[8] : 1), fluss = (z) => (kaufkraft ? 1 / z[9] : 1); // Bestand zum Jahresende, Flüsse zum Jahresmittel
  const rw = reichweiteVon(r, real);
  const mitEin = (r.plan.einnahmen ?? []).length > 0;

  const ereignisse = [...r.verkaeufe.map((v) => [v.monat, verkaufText(v)]), ...r.ereignisse.map((x) => [x.monat, ereignisText(x)])]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([m, text]) => `<li><span class="alter">${monatJahr(m)}</span><span>${text}</span></li>`).join("");
  const nachKlassen = sicht !== "band";
  const objekte = r.objekte.map((o) => `<li><span class="name">${esc(o.name)}<span class="unter">${KURZ_ART[o.art] ?? "Wert"}, heute ${eur(o.wert0)}, ${o.monat === null ? "kein Verkauf geplant" : `${o.art === "auszahlung" ? "Auszahlung" : "Verkauf"} ${monatJahr(o.monat)}`}</span></span>
      ${o.id !== null ? `<button class="umschalter" type="button" data-akt="objekt-aendern" data-id="${esc(o.id)}">Ändern</button>` : ""}</li>`).join("");
  const erledigt = [...r.erledigt.map((x) => `${x.art === "verkauf" ? "Verkauf" : x.art === "auszahlung" ? "Auszahlung" : x.art === "zufluss" ? "Zufluss" : "Abfluss"} ${esc(x.name)}${x.monat ? ` (${monatJahr(x.monat)})` : ""}`),
    ...r.hinweise.map((x) => `Kredit ${esc(x.name)}: Vertragsende ${monatJahr(x.monat)} ist vorbei, er gilt als im nächsten Monat fällig`)];

  const klassen = [...r.klassen].filter((k) => Math.abs(k.wert) >= 0.5).sort((a, b) => b.wert - a.wert);
  const kl = klassen.map((k) => `<tr><td>${esc(k.name)}</td><td class="r">${prozent(k.anteil)}</td><td class="r">${satzProzent(k.rendite)}</td><td class="r">${zahl(k.ertrag)}</td></tr>`).join("")
    + `<tr class="jetzt"><td>Gesamt, gewichtet</td><td class="r">100 %</td><td class="r">${satzProzent(r.renditeGewichtet)}</td><td class="r">${zahl(klassen.reduce((s, k) => s + k.ertrag, 0))}</td></tr>`;

  const wichtig = wichtigeJahre(r);
  const jeJahr = new Map();
  const merke = (jahr, html) => jeJahr.set(jahr, (jeJahr.get(jahr) ?? "") + html);
  for (const v of r.verkaeufe) merke(v.jahr, `<span class="unter plus">${v.art === "auszahlung" ? "Auszahlung" : "Verkauf"} ${esc(v.name)}</span>`);
  for (const x of r.ereignisse) merke(x.jahr, `<span class="unter ${x.art === "zufluss" ? "plus" : x.art === "anschluss" || x.art === "zwischen" ? "" : "minus"}">${wort(x.art)} ${esc(x.name)}</span>`);
  const zeilen = r.jahre.map((z, i) => {
    if (i === 0) return `<tr><td>heute</td><td class="r">${zahl(z[1] - z[7])}</td><td class="r nur-breit"></td>${mitEin ? `<td class="r"></td>` : ""}<td class="r"></td><td class="r"></td></tr>`;
    if (!alleJahre && !wichtig.has(z[0])) return "";
    const fehl = z[4] > 0.5 ? `<span class="unter minus">Fehlbetrag ${zahl(z[4] * best(z))}</span>` : "", f = fluss(z), aus = z[6] * f;
    return `<tr><td>${z[0]}<span class="unter">${alterZusatz(r, z[0])}</span>${jeJahr.get(z[0]) ?? ""}${fehl}</td><td class="r">${zahl((z[1] - z[7]) * best(z))}</td><td class="r nur-breit">${zahl(z[3] * f)}</td>
      ${mitEin ? `<td class="r">${zahl(z[5] * f)}</td>` : ""}<td class="r ${aus > 0.5 ? "minus" : aus < -0.5 ? "plus" : ""}">${zahl(aus)}</td><td class="r ${vz(z[2])}">${zahl(z[2] * f)}</td></tr>`;
  }).join("");

  return `<h1 class="titel">Plan</h1><p class="untertitel">Hochrechnung bis ${monatJahr(r.ende)}</p>
    <section class="feld"><header><h2>Reichweite</h2>${rw.urteil}</header>
      <p class="satz">${rw.satz} Ohne Lücke möglich wären etwa ${eur(r.nachhaltigMonat)} Bedarf im Monat${mitInflation ? " in heutiger Kaufkraft" : ""}.</p>
      ${mitInflation ? `<p class="schalter"><span>${kaufkraft ? "Werte in heutiger Kaufkraft" : "Werte in künftigen Euro"}</span><button class="umschalter" type="button" data-akt="kaufkraft" aria-pressed="${kaufkraft}">${kaufkraft ? "In künftigen Euro zeigen" : "In heutiger Kaufkraft zeigen"}</button></p>` : ""}
      <p class="schalter"><span>${nachKlassen ? "Vermögen nach Assetklassen" : "Vermögen mit Bandbreite"}</span><button class="umschalter" type="button" data-akt="plan-sicht" aria-pressed="${nachKlassen}">${nachKlassen ? "Bandbreite zeigen" : "Assetklassen zeigen"}</button></p>
      <svg class="verlauf" data-zeichnung="verlauf" data-sicht="${nachKlassen ? "klassen" : "band"}" role="img" aria-label="${nachKlassen ? "Vermögen über die Jahre, je Assetklasse eine Linie; die Werte stehen in der Liste darunter" : "Vermögen über die Jahre mit Bandbreite"}"></svg>
      ${nachKlassen ? htmlAblesung(r, zeile, real) : `<p class="legende" data-erfolg="legende">${htmlLegende(zufall)}</p>`}
      ${ereignisse ? `<ul class="marken monate">${ereignisse}</ul>${mitInflation ? `<p class="klein">Beträge der Ereignisse in Euro zum jeweiligen Zeitpunkt.</p>` : ""}` : ""}</section>
    ${htmlLuecke(stand, r, real)}
    ${r.luecken.length ? `<section class="feld"><header><h2>Vorschläge</h2></header><div data-erfolg="vorschlaege" aria-live="polite">${htmlVorschlaege(stand, zufall)}</div></section>` : ""}
    ${objekte ? `<section class="feld"><header><h2>Objekte</h2></header><ul class="liste mit-knopf">${objekte}</ul></section>` : ""}
    <section class="feld"><header><h2>Erfolgsquote</h2><span class="rechts" data-erfolg="zahl">${htmlErfolgZahl(zufall)}</span></header>
      <div data-erfolg="plan" aria-live="polite">${htmlErfolgPlan(stand, zufall)}</div></section>
    <section class="feld"><header><h2>Was wäre, wenn</h2></header>
      <div data-erfolg="tabelle" aria-live="polite">${htmlErfolgTabelle(stand, zufall)}</div></section>
    ${htmlPlanIst(r)}
    <section class="feld"><header><h2>Rendite je Assetklasse</h2></header>
      <table class="tab"><thead><tr><th>Klasse</th><th class="r">Anteil</th><th class="r">p.&nbsp;a.</th><th class="r">Ertrag/Jahr</th></tr></thead><tbody>${kl}</tbody></table></section>
    <section class="feld"><header><h2>Jahr für Jahr</h2>
        <button class="umschalter" type="button" data-akt="jahre" aria-pressed="${alleJahre ? "true" : "false"}">${alleJahre ? "Nur wichtige Jahre" : "Alle Jahre"}</button></header>
      <div class="tab-rahmen"><table class="tab eng"><thead><tr><th>Jahr</th><th class="r">${mitSchulden ? "Vermögen<br>netto" : "Vermögen"}</th><th class="r nur-breit">Ausgaben</th>${mitEin ? `<th class="r">Einnahmen</th>` : ""}<th class="r">aus Portfolio</th><th class="r">Ertrag</th></tr></thead><tbody>${zeilen}</tbody></table></div>
      <p class="klein">In € je Kalenderjahr${kaufkraft ? ", in heutiger Kaufkraft" : mitInflation ? ", in künftigen Euro" : ""}; Vermögen am Jahresende${mitSchulden ? " nach Schulden" : ""}.</p></section>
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

/** Zeichnungen in echter Pixelbreite füllen (damit Schraffur, Maßstriche und Schrift nicht verzerren). */
export function zeichne(root, stand, heute, real = true, zufall = null, zeile = 0) {
  const breite = (el, min) => Math.max(min, Math.round(el.getBoundingClientRect().width));

  const balken = root.querySelector('[data-zeichnung="balken"]');
  if (balken) {
    const u = ueberblick(stand, heute), W = breite(balken, 120), luecke = 3, H = 14;
    const frei = W - luecke * (u.teile.length - 1);
    let x = 0, html = "";
    for (const t of u.teile) { const w = Math.max(2, frei * t.anteil); html += rechteck(t.id, x, 0, w, H); x += w + luecke; }
    balken.setAttribute("viewBox", `0 0 ${W} ${H}`);
    balken.innerHTML = html;
  }

  const kette = root.querySelector('[data-zeichnung="kette"]');
  if (kette) {
    const r = ueberblick(stand, heute).reichweite;
    const W = breite(kette, 200), H = 58, rand = 18, y = 22;
    const X = (a) => rand + (Math.min(Math.max(a, r.von), r.bis) - r.von) / Math.max(1, r.bis - r.von) * (W - 2 * rand);
    const strich = (x, kl = "") => `<line class="strich ${kl}" x1="${(x - 5).toFixed(1)}" y1="${y + 5}" x2="${(x + 5).toFixed(1)}" y2="${y - 5}"/>`;
    const leer = r.aufgebrauchtAb ? Number(r.aufgebrauchtAb.slice(0, 4)) : null;
    const xEnde = leer === null ? X(r.bis) : X(leer);
    let html = `<line class="mass" x1="${X(r.von)}" y1="${y}" x2="${xEnde.toFixed(1)}" y2="${y}"/>`;
    if (leer !== null) html += `<line class="mass offen" x1="${xEnde.toFixed(1)}" y1="${y}" x2="${X(r.bis)}" y2="${y}"/>`;
    for (const l of r.luecken) html += `<line class="mass luecke" x1="${X(xIso(l.von) - 1 / 12).toFixed(1)}" y1="${y}" x2="${Math.max(X(xIso(l.von) - 1 / 12) + 3, X(xIso(l.bis))).toFixed(1)}" y2="${y}"/>`;
    for (const x of [X(r.von), X(r.bis)]) html += `<line class="hilfslinie" x1="${x}" y1="${y - 14}" x2="${x}" y2="${y + 12}"/>` + strich(x);
    const belegt = [X(r.von), X(r.bis)]; // Zahlen: zuerst die Enden, dann Marken, wenn genug Abstand bleibt
    html += `<text class="rand" x="${X(r.von)}" y="${H - 6}">${r.von}</text><text class="rand" x="${X(r.bis)}" y="${H - 6}">${r.bis}</text>`;
    for (const m of r.marken) {
      const x = X(m.jahr), kl = m.art === "leer" ? "leer" : m.art === "luecke" ? "luecke" : "";
      if (m.jahr > r.von && m.jahr < r.bis) html += strich(x, kl);
      if (belegt.every((b) => Math.abs(b - x) >= 36)) { html += `<text class="${kl}" x="${x.toFixed(1)}" y="${H - 6}">${m.jahr}</text>`; belegt.push(x); }
    }
    kette.setAttribute("viewBox", `0 0 ${W} ${H}`);
    kette.innerHTML = html;
  }

  const verlauf = root.querySelector('[data-zeichnung="verlauf"]');
  if (verlauf) {
    const r = ergebnis(stand), J = r.jahre, T = zeiten(r);
    const W = breite(verlauf, 240), H = Math.round(Math.min(274, Math.max(204, W * 0.58)));
    const mitAlter = r.geburtsjahr !== null;
    const l = 52, re = 14, o = 10, u = mitAlter ? 38 : 24;
    const von = T[0], bis = Math.max(T[T.length - 1], von + 1 / 12);
    const um = (z) => (r.inflation > 0 && real ? 1 / z[8] : 1);
    const wert = (z) => Math.max(0, (z[1] - z[7]) * um(z)); // nach Schulden, wahlweise in heutiger Kaufkraft
    const nachKlassen = verlauf.dataset.sicht === "klassen", S = nachKlassen ? stapel(r) : null;
    const max = nachKlassen ? Math.max(...J.map((z, i) => Math.max(wert(z), ...S[i].map((v) => v * um(z)))), 1) : Math.max(...J.map(wert), 1);
    const st = schritt(max / 4);
    let oben = Math.ceil(max / st) * st;
    // Band: 10. bis 90. Perzentil der Zufallsverläufe. Die Achse wächst dafür höchstens um ein Drittel; was darüber liegt, wird oben abgeschnitten.
    const b0 = !nachKlassen && zufall?.erfolg?.band ? zufall.erfolg.band[r.inflation > 0 && real ? "real" : "nominal"] : null, band = b0 && b0.p90.length === J.length ? b0 : null;
    if (band) oben = Math.max(oben, Math.min(Math.ceil(Math.max(...band.p90) / st) * st, oben + Math.ceil(oben / 3 / st) * st));
    const X = (t) => l + (t - von) / (bis - von) * (W - l - re), Y = (v) => o + (1 - Math.max(0, v) / oben) * (H - o - u);
    let html = "";
    for (let v = 0; v <= oben + 1e-6; v += st) html += `<line class="gitter" x1="${l}" y1="${Y(v).toFixed(1)}" x2="${W - re}" y2="${Y(v).toFixed(1)}"/><text class="achse-y" x="${l - 6}" y="${(Y(v) + 4).toFixed(1)}">${achsenText(v)}</text>`;
    // Zeitachse: runde Jahre (Jahresanfang), darunter das Alter der ersten Person
    // so dicht, wie die Jahreszahlen nebeneinander Platz haben
    const spanne = bis - von, jeder = [1, 2, 5, 10, 20, 25, 50].find((n) => n * (W - l - re) / spanne >= 34) ?? 50, yJahr = mitAlter ? H - 20 : H - 6;
    for (let j = Math.ceil(von / jeder) * jeder; j <= bis + 1e-9; j += jeder) {
      if (X(j) - l < 14 && j > von) continue;
      html += `<line class="teil" x1="${X(j).toFixed(1)}" y1="${H - u}" x2="${X(j).toFixed(1)}" y2="${H - u + 4}"/><text class="achse-x" x="${X(j).toFixed(1)}" y="${yJahr}">${j}</text>`;
      if (mitAlter) html += `<text class="achse-x klein" x="${X(j).toFixed(1)}" y="${H - 5}">${j - r.geburtsjahr}</text>`;
    }
    if (mitAlter) html += `<text class="achse-y klein" x="${l - 6}" y="${H - 5}">Alter</text>`;
    if (band) {
      const P = (v) => Y(Math.min(oben, Math.max(0, v))).toFixed(1);
      html += `<path class="band" d="${J.map((z, i) => `${i ? "L" : "M"}${X(T[i]).toFixed(1)} ${P(band.p90[i])}`).join(" ")} ${[...J].reverse().map((z, i) => `L${X(T[J.length - 1 - i]).toFixed(1)} ${P(band.p10[J.length - 1 - i])}`).join(" ")} Z"/>`;
    }
    // Lücken als getönte Streifen, Ereignisse als gestrichelte Linien
    for (const lu of r.luecken) { const a = X(Math.max(von, xIso(lu.von) - 1 / 12)), b = X(Math.min(bis, xIso(lu.bis))); html += `<rect class="luecke" x="${a.toFixed(1)}" y="${o}" width="${Math.max(2, b - a).toFixed(1)}" height="${H - u - o}"/>`; }
    for (const m of new Set([...r.verkaeufe, ...r.ereignisse].map((v) => v.monat))) html += `<line class="verkauf" x1="${X(xIso(m)).toFixed(1)}" y1="${o}" x2="${X(xIso(m)).toFixed(1)}" y2="${H - u}"/>`;
    const pfad = () => J.map((z, i) => `${i ? "L" : "M"}${X(T[i]).toFixed(1)} ${Y(wert(z)).toFixed(1)}`).join(" ");
    if (nachKlassen) {
      // je Klasse eine Linie; wo eine Klasse leer ist, setzt die Linie aus (statt auf der Grundlinie zu kleben)
      STAPEL.forEach(([key], k) => {
        let d = "", offen = false;
        J.forEach((z, i) => {
          const da = S[i][k] >= 0.5 || (i > 0 && S[i - 1][k] >= 0.5) || (i + 1 < J.length && S[i + 1][k] >= 0.5);
          if (!da) { offen = false; return; }
          d += `${offen ? "L" : "M"}${X(T[i]).toFixed(1)} ${Y(S[i][k] * um(z)).toFixed(1)} `; offen = true;
        });
        if (d) html += `<path class="linie kl-${key}" d="${d.trim()}"/>`;
      });
    }
    html += `<path class="mit" d="${pfad()}"/>`; // dunkle Linie: Summe, mit Schulden das Vermögen nach Schulden
    if (r.aufgebrauchtAb) html += `<line class="leer" x1="${X(xIso(r.aufgebrauchtAb)).toFixed(1)}" y1="${o}" x2="${X(xIso(r.aufgebrauchtAb)).toFixed(1)}" y2="${H - u}"/>`;
    if (nachKlassen) {
      Object.assign(verlauf.dataset, { x0: String(l), x1: String(W - re), y0: String(o), y1: String(H - u), von: String(von), bis: String(bis), oben: String(oben), w: String(W) });
      const p = punkte(r, zeileIm(r, zeile), real, masse(verlauf));
      html += `<line class="faden" x1="${p.x}" y1="${o}" x2="${p.x}" y2="${H - u}"/><g class="punkte">${p.html}</g>`;
    }
    verlauf.setAttribute("viewBox", `0 0 ${W} ${H}`);
    verlauf.innerHTML = html;
  }
}
