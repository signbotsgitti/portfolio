// Portfolio – aus dem entschlüsselten Datenstand wird das, was die Oberfläche zeigt. Rein (ohne DOM), getestet.
// Gerechnet wird in lib/rechnung.js aus den Rohdaten; hier wird für die Anzeige aufbereitet.
import { rechne } from "./rechnung.js";

const NBSP = " ";
const nfInt = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });

export function eur(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "–";
  return nfInt.format(Math.round(n)) + NBSP + "€";
}
/** Anteil als Prozent: unter 10 % mit einer Nachkommastelle. */
export function prozent(x) {
  if (x === null || x === undefined || !Number.isFinite(x)) return "–";
  const p = x * 100;
  return new Intl.NumberFormat("de-DE", { minimumFractionDigits: Math.abs(p) < 10 ? 1 : 0, maximumFractionDigits: Math.abs(p) < 10 ? 1 : 0 }).format(p) + NBSP + "%";
}
/** "2026-12-07" oder "2026-12-07T21:37:05" -> "07.12.2026" */
export function datum(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ""));
  return m ? `${m[3]}.${m[2]}.${m[1]}` : "";
}
/** "2026-12-07T21:37:05" -> "07.12.2026, 21:37" (Ortszeit des Surface, wie geschrieben) */
export function zeitpunkt(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(iso ?? ""));
  return m ? `${m[3]}.${m[2]}.${m[1]}, ${m[4]}:${m[5]}` : datum(iso);
}
/** Ganze Tage zwischen zwei Kalendertagen (ISO-Texte), nie negativ. */
export function tageZwischen(vonIso, bisIso) {
  const a = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(vonIso ?? "")), b = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(bisIso ?? ""));
  if (!a || !b) return 0;
  const d = (Date.UTC(+b[1], +b[2] - 1, +b[3]) - Date.UTC(+a[1], +a[2] - 1, +a[3])) / 86400000;
  return Math.max(0, Math.round(d));
}
export function alterText(tage) {
  if (tage <= 0) return "heute";
  if (tage === 1) return "gestern";
  return `vor ${tage} Tagen`;
}

/** Anteil mit Vorzeichen, für Gewinne und Verluste: +12,3 % */
export function prozentVz(x) {
  if (x === null || x === undefined || !Number.isFinite(x)) return "–";
  return (x > 0 ? "+" : x < 0 ? "−" : "") + new Intl.NumberFormat("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Math.abs(x * 100)) + NBSP + "%";
}
/** Betrag ohne Währungszeichen (für Tabellen). */
export function zahl(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return "–";
  return nfInt.format(Math.round(n)).replace("-", "−");
}
/** "2026-11" -> "11.2026" */
export function monat(ym) {
  const m = /^(\d{4})-(\d{2})/.exec(String(ym ?? ""));
  return m ? `${m[2]}.${m[1]}` : "";
}

/** "2031-07" -> "07/2031" */
export function monatJahr(iso) {
  const m = /^(\d{4})-(\d{2})/.exec(String(iso ?? ""));
  return m ? `${m[2]}/${m[1]}` : "";
}

/** Größter Fehlbetrag einer Lücke: in heutiger Kaufkraft (real) oder in Euro von dann. */
export const fehlbetrag = (l, real = true) => (real ? l.max / (l.preis || 1) : l.max);

/** Prüft, ob der Datenstand das erwartete Format hat. */
/** Erfolgsquote als ganze Prozentzahl; knapp unter 100 % und knapp über 0 % werden nicht zu „100“ oder „0“ gerundet. */
export function quoteText(q) {
  const p = Math.round(q * 100);
  return q < 1 && p === 100 ? 99 : q > 0 && p === 0 ? 1 : p;
}

export function pruefe(stand) {
  if (!stand || typeof stand !== "object") return "Der Datenstand ist leer.";
  if (stand.v !== 1) return "Der Datenstand stammt von einer neueren Programmversion. Bitte die App neu laden.";
  if (!stand.plan || !Array.isArray(stand.depots) || !Array.isArray(stand.konten) || !stand.heute)
    return "Der Datenstand ist unvollständig. Bitte das Programm auf dem Surface erneut starten.";
  return null;
}

/** Die Rechnung zu einem Datenstand (je Datenstand nur einmal gerechnet). */
const gerechnet = new WeakMap();
export function ergebnis(stand) {
  let r = gerechnet.get(stand);
  if (!r) { r = rechne(stand); gerechnet.set(stand, r); }
  return r;
}

/** Wörter für Ereignisse im Plan: Einzahl und Mehrzahl. */
export const EREIGNIS_WORT = {
  tilgung: ["Tilgung", "Tilgungen"], anschluss: ["Anschlussfinanzierung", "Anschlussfinanzierungen"], zwischen: ["Zwischenfinanzierung", "Zwischenfinanzierungen"],
  abloesung: ["Ablösung", "Ablösungen"], zufluss: ["Zufluss", "Zuflüsse"], abfluss: ["Abfluss", "Abflüsse"],
};

/**
 * Abteilung „Überblick“.
 * Ampel wie im Surface-Programm: Ist ≤ Plan = im Plan, bis 15 % darüber = leicht über Plan, sonst über Plan.
 */
export function ueberblick(stand, heuteIso) {
  const e = ergebnis(stand);
  const gesamt = e.gesamt;
  const teile = [
    { id: "depots", name: "Depots", wert: e.depots },
    { id: "konten", name: "Konten", wert: e.konten },
    { id: "weitere", name: "Weitere Werte", wert: e.weitere },
  ].filter((t) => Math.abs(t.wert) >= 0.5).map((t) => ({ ...t, anteil: gesamt > 0 ? t.wert / gesamt : 0 }));

  const ist = e.istPortfolioMonat, plan = e.planPortfolioMonat;
  let status = "offen", abweichung = null;
  if (ist !== null && ist !== undefined) {
    const ratio = plan > 0 ? ist / plan : (ist > 0 ? 9 : 0);
    status = ratio <= 1.0 ? "im_plan" : ratio <= 1.15 ? "leicht_ueber" : "ueber";
    abweichung = plan > 0 ? ratio - 1 : null;
  }
  const entnahmen = {
    status, ist: ist ?? null, plan, abweichung, seit: e.istSeit ?? null, rechnung: e.istRechnung,
    bedarf: e.bedarfMonat, einnahmen: e.einnahmenMonat,
    korrekturBis: e.korrektur?.bis ?? null,
  };

  // Reichweite: Maßkette von heute bis zum Ende der Rechnung, in Jahren
  const von = e.jahrHeute, bis = e.endeJahr;
  const marken = [];
  for (const v of e.verkaeufe ?? []) marken.push({ jahr: v.jahr, monat: v.monat, art: "verkauf", text: `${v.art === "auszahlung" ? "Auszahlung" : "Verkauf"} ${v.name}` });
  // Tilgungen und einmalige Zahlungen: bis zu zwei einzeln, sonst nur als Strich in der Kette und in einem Satz zusammengefasst
  const er = e.ereignisse ?? [];
  let sammel = null;
  for (const x of er) marken.push({ jahr: x.jahr, monat: x.monat, art: "ereignis", text: er.length <= 2 ? `${EREIGNIS_WORT[x.art][0]} ${x.name}: ${eur(x.betrag)}` : null });
  if (er.length > 2) {
    const teile = Object.keys(EREIGNIS_WORT).map((a) => [er.filter((x) => x.art === a).length, a]).filter(([n]) => n > 0).map(([n, a]) => `${n} ${EREIGNIS_WORT[a][n === 1 ? 0 : 1]}`);
    const a0 = Math.min(...er.map((x) => x.jahr)), a1 = Math.max(...er.map((x) => x.jahr));
    sammel = `${teile.length > 1 ? `${teile.slice(0, -1).join(", ")} und ${teile[teile.length - 1]}` : teile[0]} ${a0 === a1 ? `im Jahr ${a0}` : `zwischen ${a0} und ${a1}`}, einzeln im Plan.`;
  }
  const jahrVonIso = (iso) => Number(String(iso).slice(0, 4));
  if (e.kontenLeerAb && !(e.lueckeAb && e.lueckeAb <= e.kontenLeerAb)) marken.push({ jahr: jahrVonIso(e.kontenLeerAb), monat: e.kontenLeerAb, art: "konten", text: "Konten aufgebraucht, danach aus Depots und weiteren Werten" });
  for (const l of e.luecken ?? []) marken.push({ jahr: jahrVonIso(l.von), monat: l.von, art: "luecke", text: l.von === l.bis ? `Lücke ${monatJahr(l.von)}: es fehlen ${eur(fehlbetrag(l))}` : `Lücke ${monatJahr(l.von)} bis ${monatJahr(l.bis)}: es fehlen bis zu ${eur(fehlbetrag(l))}` });
  if (e.aufgebrauchtAb) marken.push({ jahr: jahrVonIso(e.aufgebrauchtAb), monat: e.aufgebrauchtAb, art: "leer", text: "Vermögen aufgebraucht" });
  marken.sort((a, b) => (a.monat < b.monat ? -1 : a.monat > b.monat ? 1 : a.art.localeCompare(b.art)));
  const reichweite = {
    von, bis, alterVon: e.alter, geburtsjahr: e.geburtsjahr, reicht: !e.aufgebrauchtAb, lueckenlos: (e.luecken ?? []).length === 0, luecken: e.luecken ?? [],
    aufgebrauchtAb: e.aufgebrauchtAb ?? null, lueckeAb: e.lueckeAb ?? null, fehlEnde: e.fehlEnde ?? 0,
    marken, sammel, inflation: e.inflation ?? 0, dazu: e.festModus === "dazu", nachhaltig: e.nachhaltigMonat ?? null,
  };

  const bankTag = String(stand.bankdaten ?? stand.erstellt ?? "").slice(0, 10);
  const tageAlt = tageZwischen(bankTag, heuteIso);
  return { gesamt, schulden: e.schuldenHeute ?? 0, netto: e.nettoVermoegen ?? gesamt, teile, entnahmen, reichweite, standText: zeitpunkt(stand.bankdaten ?? stand.erstellt), tageAlt, alter: e.alter };
}
