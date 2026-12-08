// Portfolio – Rechner im Hintergrund (Web Worker): Erfolgsquote, Was-wäre-wenn und Vorschläge, damit die Oberfläche nicht stockt.
// Bekommt den Datenstand, der schon entschlüsselt in der App liegt, und schickt nur Ergebnisse zurück. Kein Netz.
import { rechneSchrittweise } from "./lib/zufall.js";
import { vorschlaegeSchrittweise } from "./lib/optimierung.js";

let aktuell = 0;
self.onmessage = (ev) => {
  const { nr, stand } = ev.data;
  aktuell = nr; // ein neuerer Auftrag bricht den älteren beim nächsten Schritt ab
  const melde = (art, daten) => self.postMessage({ nr, art, daten }), gilt = () => aktuell === nr;
  rechneSchrittweise(stand, melde, gilt).then(() => vorschlaegeSchrittweise(stand, melde, gilt))
    .catch((err) => self.postMessage({ nr, art: "fehler", daten: String(err?.message ?? err) }));
};
