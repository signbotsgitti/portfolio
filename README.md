# Tragweite

Die App heißt seit Fassung 2.0 „Tragweite“ (für eine spätere englische Fassung vorgemerkt: „Timevice“). Repository,
Datenbankfunktionen (`pf_*`) und interne Namen heißen weiter „portfolio“.

Installierbare PWA: Vermögensübersicht auf iPhone und Rechner. Die Zahlen kommen von einem Programm auf dem
eigenen Rechner, das die Bankdaten aus Hibiscus liest, **dort verschlüsselt** und hochlädt. Die Datenbank und
dieses Repository sehen nur Unlesbares; lesbar wird der Datenstand erst auf einem Gerät mit dem App-Kennwort.

- **Frontend:** statische PWA ohne Build-Schritt (`public/`), mobil zuerst, Deutsch, nur dunkel (Gestaltung „Privatbank“: Flaschengrün und Messing, Schrift Newsreader und Instrument Sans),
  Schrift liegt im Repository (keine Anfragen an Dritte)
- **Hosting:** GitHub Pages aus dem Repository (Workflow: Tests, dann Deployment)
- **Daten:** Supabase Postgres, mitgenutzt vom Projekt der Hausputz-App. Zugriff nur über `pf_*`-Funktionen
  (security definer); die Tabellen haben Row Level Security ohne Policies
- **Stand:** Fassung 2.9 (auf dem Layout von 2.0) – vier Abteilungen (Überblick, Vermögen, Entnahmen, Plan); die App rechnet selbst, und der
  Plan wird in der App gepflegt. Gerechnet wird durchgehend in **Monat und Jahr** (das Alter steht nur als Hilfe daneben).
  - **Eingabe in zehn Themen:** Haushalt (Personen mit Geburtsmonat, Ende der Rechnung, Projektbeginn, Gerät),
    Einkünfte, Ausgaben, Versicherungen („nur Beitrag“ oder „mit Auszahlung“, je mit Person), Immobilien, Renten, Banken (Konten und Depots)
    (eigene Namen, Assetklasse je Wertpapier), Sonstige Werte, Annahmen (Rendite und Schwankung je Assetklasse mit
    Empfehlung, Inflation, Steuern auf Erträge, Reihenfolge und Zählweise der Entnahmen) und Ziele.
  - **Übersicht je Thema:** Einkünfte, Ausgaben, Versicherungen, Renten und Sonstige Werte zeigen zuerst eine Übersicht:
    je Zuordnung (Haushalt, dann die Personen) eine Zeile mit Summe, darunter die Summe über alle. Ein Tipp auf eine Zeile
    klappt ihre Einträge auf, ein Tipp auf einen Eintrag öffnet seine Eingabe. Immobilien: je Immobilie Wert, Mieteinnahme
    und Darlehen, darunter die Summen; ein Tipp öffnet die Eingabe.
  - **Versicherungen:** drei Arten. „Nur Beitrag“ (Haftpflicht), „wird ausgezahlt“ (der Plan rechnet mit der erwarteten Auszahlung)
    und „wird verrentet“ (zwischen beiden lässt sich umschalten, die Eingaben zur anderen Wahl bleiben erhalten; ab dem Rentenbeginn eine Einnahme ohne Steigerung, bis dahin der Beitrag; kein Wert im Vermögen;
    die Rente steht unter „Renten“ mit dem Vermerk „aus Versicherung“ und wird nur am Vertrag geändert). Verträge
    lassen sich als Textblock einfügen („Textblock einfügen“, Aufbau siehe `fuegeVersicherungenEin` in `public/lib/plan.js`).
  - **Dynamik:** Ein Vertrag kann eine Dynamik in Prozent im Jahr haben (dazu Jahre, in denen sie ausgesetzt war). Der
    eingetragene Beitrag ist dann der heutige; er steigt im Plan jedes Jahr im Monat des Vertragsbeginns, und die Rendite
    rechnet die früheren Beiträge daraus zurück.
  - **Ziele:** Feste Ausgaben, Versicherungsbeiträge und Kreditraten sind die fixen Ausgaben; eingetragen wird nur, was
    darüber hinaus zum Leben gebraucht wird (in Stufen). Eine Übersicht zeigt je Zeitpunkt Einnahmen, fixe Ausgaben,
    den Betrag zum Leben und die Entnahme aus dem Vermögen, die sich daraus ergibt.
  - **Raster der Einstellungen:** Die Themen stehen als Kacheln fest am unteren Rand, darunter „Speichern“; oben rollt
    der Bereich mit den Feldern. Alles sitzt auf vier gleich breiten Spalten, ein Feld nimmt eine bis vier davon; so
    passen die Breiten von Zeile zu Zeile zusammen. Monat und Jahr sind zwei Auswahlfelder (die Monatsauswahl der
    Browser hält sich auf dem iPhone nicht an das Raster).
  - **Je Objekt eine Karte:** Eine Immobilie trägt Wert, Mieten, Kredite (mit Anschlussfinanzierung und Ablösung) und
    den geplanten Verkauf. Beim Verkauf endet die Miete, die Kredite werden aus dem Erlös getilgt, der Rest fließt in
    bis zu drei Assetklassen. Eine Versicherung nennt ihren Beitrag und, wenn sie etwas auszahlt, Wert, Monat und
    erwartete Summe und den Kredit, den sie tilgt; der Beitrag endet mit der Auszahlung. Kommt die Auszahlung nach dem
    Vertragsende des Kredits, fragt die App nach der Zwischenfinanzierung.
  - **Kein Geld verschwindet:** Deckt das flüssige Vermögen den Bedarf nicht, obwohl noch Werte da sind, meldet die
    App eine **Lücke** (Fehlbetrag, verzinst mitgeführt) und nennt drei Wege, sie zu schließen: einen geplanten Verkauf
    vorziehen, ein anderes Objekt verkaufen, den Betrag zum Leben senken. „Aufgebraucht“ ist das Vermögen erst, wenn
    es nach Schulden und Fehlbetrag bei null ist. Kreditraten zählen immer zusätzlich zum Bedarf und enden mit dem Kredit.
  - **Vorschläge:** Die App kombiniert die Wege zu ganzen Plänen und ordnet sie nach der Erfolgsquote (Rechenvorschläge
    zu Zeitpunkten im eigenen Plan, keine Anlageberatung). „Übernehmen“ trägt eine Variante in die Einstellungen ein.
  - **Erfolgsquote:** 2.000 Verläufe mit zufällig schwankenden Jahresrenditen je Assetklasse und schwankender Inflation,
    mit festen Würfeln (gleiche Eingaben, gleiches Ergebnis). Drei Ausgänge: ohne Lücke, mit zeitweiser Lücke,
    aufgebraucht. Dazu das Band vom 10. bis 90. Perzentil und eine Was-wäre-wenn-Tabelle, die je Fall dieselben drei
    Ausgänge zeigt. Alles rechnet ein Web Worker.
  - **Entnahmen im Jahr:** Die Entnahmen des Kalenderjahres laufen als Kurve gegen den Plan. Es gibt einen Stand:
    Das Jahr rechnet mit dem Monatsplan, der jetzt eingestellt ist (der Wert „jetzt“ der Übersicht unter Ziele), je Tag
    seit Beginn der Zählung. Überschrift, Satz und die drei Zahlen vergleichen „Entnommen“ mit demselben „Plan bis
    heute“. Wer den Plan ändert, sieht in den Einstellungen sofort die Folge: Die Zeile über den Kacheln nennt neben
    der Reichweite, wie weit das Jahr über oder unter Plan liegt. Gezählt wird aus dem Bank-Hub (siehe unten), ohne
    Bank-Hub aus den Tagessummen vom Surface; einen Eintrag von Hand gibt es nicht mehr.
  - **Gemessen und angenommen getrennt:** Gemessen sind Depots und Konten; Immobilien und weitere Werte sind
    eingetragen und wachsen nach Annahme. Der Überblick nennt beide Teile. Gegen die Entnahmen steht nur der Ertrag
    des flüssigen Vermögens (nach Steuern); der angenommene Wertzuwachs der Objekte steht getrennt darunter und zählt
    nicht mit. „Plan gegen Ist“ vergleicht zuerst das flüssige Vermögen mit der Vorhersage (Planstände halten es seit
    2.5 fest), dann das Vermögen mit Objekten.
  - **Messung (erreichte Rendite):** Je Datenstand vom Surface hält die App einen Messpunkt fest (`messpunkt` in
    `public/lib/bankhub.js`, Auswertung in `public/lib/messung.js`): Depotwerte, je Papier Stück und Wert, die
    Kontostände zum selben Tag (Stände aus dem Bank-Hub um spätere Buchungen zurückgerechnet) und was seit dem vorigen
    Punkt nach außen ging. Daraus rechnet sie zeitgewichtet die Rendite von Depots und Konten zusammen und je
    Assetklasse: Wert je Stück am Ende gegen den Anfang, gewichtet mit dem Wert am Anfang. Käufe und Verkäufe zählen
    so nicht als Rendite. Eingehende Zinsen und Ausschüttungen gelten als Ertrag, nicht als Zufluss; einer Klasse
    werden sie zugerechnet, wenn ISIN oder WKN im Buchungstext steht (höchstens 15 % des Positionswerts); sonst zählen
    sie zur Rendite zusammen, aber zu keiner Klasse. Ab 180 gemessenen Tagen gibt es einen Wert pro Jahr. Ändern sich die
    gezählten Konten, beginnt die Messung an dieser Stelle neu. Unter Plan steht je Klasse „Ziel“ (Annahme) gegen
    „Erreicht“ (gemessen) und „Seit Kauf“ (Wert gegen Einstand); für Objekte Annahme und Miete ÷ Wert. Die Messpunkte
    liegen im Fach `messung` (verschlüsselt; alle der letzten 45 Tage, davor der letzte je Monat). Ohne Bank-Hub
    bleibt es bei der Rendite aus dem Verlauf, den das Surface mitliefert.
  - **Gesamtrendite je Jahr:** Einmal im Jahr trägt man unter Vermögen → Wertentwicklung den Wert von Depots und
    Konten zum Jahresbeginn ein (Stichtag und Betrag; er steht nur in der verschlüsselten Messung). Die App rechnet
    daraus die Rendite des Jahres (`jahresrendite` in `public/lib/bankhub.js`): Gewinn = Wert heute − Startwert +
    Abflüsse − Zuflüsse, geteilt durch das im Schnitt gebundene Kapital (jeder Geldfluss zählt ab seinem Buchungstag).
    Zinsen und Ausschüttungen sind Gewinn, kein Zufluss. Ein Jahr ist abgeschlossen, sobald der Startwert des
    Folgejahrs eingetragen ist; es endet dann an diesem Wert. Als Probe zeigt die App die Kontostände der Hub-Konten
    zum Stichtag, zurückgerechnet aus dem heutigen Stand und allen Buchungen seither, und sie warnt, wenn die
    Buchungen im Hub erst deutlich nach dem Stichtag beginnen. „Buchungen zeigen“ listet die einzelnen Zuflüsse,
    Abflüsse und erkannten Erträge zum Abgleich mit dem Kontoauszug; die Liste entsteht aus den geladenen Buchungen
    und steht nur auf dem Bildschirm. Dort lässt sich die Zuordnung berichtigen: eine Buchung als Ertrag („Ist
    Ertrag“), als Geldfluss („Ist Zufluss“) oder als intern („Zählt nicht“), und alle Eingänge einer Gegenseite auf
    einmal als Ertrag (eine Regel, die auch für künftige Buchungen gilt). Die Berichtigung geht jeder automatischen
    Regel vor und gilt überall, wo Buchungen zählen (Gesamtrendite, Messpunkte, Entnahmen). Gespeichert werden in der
    Messung nur Kennungen: die der Buchung (`zuordnung`) und ein Kürzel der Gegenseite (`ertragVon`), keine Namen und
    keine Texte.
  - **Depots selbst bewerten:** Zwischen zwei Abgleichen vom Surface rechnet die App die Depotwerte mit
    Tagesschlusskursen fort (`public/lib/kurse.js`): Wert der Bank × Kurs heute ÷ Kurs am Tag des Bestands, beide von
    derselben Quelle und in Euro. Der Wert der Bank bleibt der Anker; als Probe muss der Kurs der Quelle am Tag des
    Bestands auf 5 % zum Kurs der Bank passen, sonst bleibt die Position beim Wert der Bank (ebenso alles ohne Symbol,
    etwa Anleihen). Die Kurse holt die Edge Function `pf-kurse` (`supabase/functions/`, Logik in `_shared/kurse.js`):
    ISIN → Symbol über OpenFIGI, Schlusskurse bei einer Quelle mit Schlüssel, Wechselkurse der EZB für Symbole in
    fremder Währung (auch noch im selben Lauf, wenn ein Wertpapier an einen Börsenplatz in anderer Währung wechselt). Der Schlüssel liegt nur als Secret in Supabase; Symbole und Kurse liegen verschlüsselt im Fach
    `kurse`. Geholt wird beim Öffnen im Hintergrund, je Wertpapier höchstens einmal am Tag, nur wenn es einen neueren
    Schlusskurs geben kann (werktags den des Tages, am Wochenende den vom Freitag; Börsenfeiertage kennt die App nicht)
    und nie mehr, als die Quelle erlaubt. Der Tag des Datenstands rückt auf den Tag der Kurse vor. Die Kopfzeile hat zwei Zeilen: „Bankdaten vom …“
    (jüngster Kontostand aus dem Bank-Hub, sonst der Abgleich vom Surface) und „Kurse vom …“ (ohne eigene Kurse
    „Depots vom …“, der Abgleich vom Surface). In der iPhone-App vom Home-Bildschirm rückt sie unter den Streifen mit
    Unschärfe, den iOS unter die Statusleiste legt (`@supports (-webkit-touch-callout: none)` mit
    `display-mode: standalone`). Je Depot steht der
    Tag des Bestands dabei, unter „Depots“ die Lage je Wertpapier. Käufe und Verkäufe kennt die App erst nach dem
    nächsten Abgleich: Meldet ein gewähltes Konto eine Wertpapierbuchung nach dem Tag des Bestands, weist sie darauf
    hin. Depotüberträge und Kapitalmaßnahmen ohne Geldbuchung erkennt sie nicht.
  - **Was zur Gesamtrendite zählt:** Startwert, heutiger Wert und Geldflüsse müssen für dieselben Depots und Konten
    gelten. Unter der Gesamtrendite lässt sich deshalb je Depot und Konto wählen, ob es zählt (`umfang.ohne` in der
    Messung: Kennungen aus den letzten vier Ziffern oder dem Namen; `imUmfang` in `public/lib/bankhub.js`). Geld an
    ein eigenes Konto, das nicht mitzählt, ist dann ein Abfluss, Geld von dort ein Zufluss. Ein Depot und sein
    Verrechnungskonto gehören zusammen; nach einer Änderung muss der Startwert zur neuen Auswahl passen. Die Auswahl
    gilt nur für die Gesamtrendite je Jahr; Vermögen, Entnahmen und die Messung seit Beginn zählen weiter alles. Bei
    Konten, die nur vom Surface kommen, fehlen die Buchungen; die App weist darauf hin.
  - **Depotübertrag:** Wertpapiere, die ohne Geldbuchung ins Depot kommen oder es verlassen (etwa von einer anderen
    Bank), sieht die App nur als höheren oder niedrigeren Depotwert. Deshalb trägt man sie dort von Hand ein: Tag,
    Wert, Zugang oder Abgang (`uebertraege` in der Messung). Ein Übertrag zählt wie ein Geldfluss seines Tages, in der
    Gesamtrendite seines Jahres (ausgewiesen als „darin Depotüberträge“) und in der Messung seit Beginn (dort bei
    der Auswertung, also auch für Messpunkte, die es schon gab). Gemeint sind Überträge von oder zu Depots, die in
    Tragweite nicht mitzählen. Neu gerechnet wird das laufende und das vorige Jahr; ältere Jahre bleiben, wie sie
    gerechnet wurden.
  - **Rückkopplung:** „Was wäre, wenn“ bekommt ab 180 gemessenen Tagen den Fall „Renditen wie erreicht“. Unter
    Reichweite steht neben dem Betrag, der ohne Lücke möglich ist, die Entnahme, die in 9 von 10 Verläufen hält
    (größter gleichbleibender Betrag zum Leben, bei dem das Vermögen in 90 % von 1.000 Verläufen nicht aufgebraucht wird).
  - **Plan über die Zeit:** Werte und Restschulden tragen ihren Stichtag und werden bis heute fortgeschrieben. Was im
    Plan vorbei ist, zählt nicht mehr (und wird gemeldet). Beim Speichern hält die App fest, was der Plan vorhersagt;
    „Plan gegen Ist“ vergleicht später das Vermögen mit dem Startplan.
  - **Zustand je Thema:** Ein Punkt auf jeder Kachel der Einstellungen zeigt grün „in Ordnung“ oder orange „bitte
    prüfen“ (für Screenreader im Namen der Kachel), beim Tippen aktualisiert. Orange machen Fehler, die das Speichern
    verhindern (jedem Fehler ist sein Thema zugeordnet), und Hinweise: Vergangenes, das nicht mehr zählt (Einnahme oder
    Ausgabe mit „bis“, einmalige Zahlung, Auszahlung, Verkauf, Kreditende), Stände älter als 12 Monate, ein alter Depotbestand
    vom Surface (nicht, solange eigene Kurse aktuell sind; gleiche Regel wie der Hinweis oben), ein Fehler des Bank-Hubs oder eine Freigabe, die in weniger als 14 Tagen endet. Leere Themen haben
    keinen Punkt; Haushalt, Annahmen und Ziele sind Pflicht (`public/lib/zustand.js`).
  - **Bank-Hub:** Kontostände kommen täglich aus dem [Bank-Hub](https://github.com/signbotsgitti/bankhub) (gleiche
    Datenbank, gleiches Kennwort; geladen über sein Modul `anbindung-v1.js`). Zugeordnet wird über die letzten vier
    Ziffern; unter „Banken“ hat jedes Hub-Konto einen Schalter „zählt mit“ (vorbelegt: die Konten, die das Surface schon
    liefert). Ein Kontostand aus dem Hub gilt, wenn er neuer ist. Depots und Konten ohne Freigabe im Hub kommen weiter
    vom Surface. Die Entnahmen des Jahres zählt die App aus den Buchungen des Hubs (`hubTage` in
    `public/lib/bankhub.js`): was die gewählten Konten verlässt, bis zum heutigen Tag. Nicht gezählt werden
    Überweisungen zwischen gewählten Konten oder an Konten, die nur vom Surface kommen (erkannt an den letzten vier
    Ziffern), Wertpapiergeschäfte (Stichwörter wie im Surface-Programm), eingehende Zinsen und Ausschüttungen
    (Ertrag, kein Zufluss von außen) und Buchungen, die als „keine Entnahme“ markiert sind; der Plan speichert dazu nur die Kennung des Bank-Hubs (`bankhub.aus`). „Entnahmen prüfen“ zeigt mit
    denselben Regeln, von welchem Konto die Entnahmen auf welches gehen, und dort wird markiert. Die gerechneten
    Tagessummen (ohne Einzelbuchungen) liegen wie der Datenstand verschlüsselt auf dem Gerät, damit die Karte auch ohne
    Netz stimmt. Ist kein Hub-Konto gewählt oder der Hub nie erreichbar gewesen, zählen die Tagessummen vom Surface.
  - Pläne der Fassungen bis 0.8 (Alter statt Monat und Jahr) werden beim Laden umgerechnet (`alsV2` in
    `public/lib/rechnung.js`). Im Fach `plan` liegt neben dem Plan ein Abbild in der alten Form für das Programm auf
    dem Rechner.

## Kursquellen

Die Quelle ist austauschbar: Secret `KURSE_QUELLE` (`alphavantage`, Vorgabe, oder `eodhd`), dazu der Schlüssel als
`ALPHAVANTAGE_KEY` oder `EODHD_KEY`; wahlweise `KURSE_TAGESLIMIT`, `KURSE_PAUSE` (Sekunden zwischen zwei Abrufen) und
`OPENFIGI_KEY`. Eine weitere Quelle braucht einen Eintrag in `QUELLEN` (`supabase/functions/_shared/kurse.js`).

Rundumblick vom 15.12.2026 (Preise und Grenzen laut Anbieter oder Berichten, vor einer Entscheidung neu prüfen):

| Quelle | Kosten | Einschätzung |
|---|---|---|
| Alpha Vantage | frei: 25 Abrufe am Tag; bezahlt ab rund 50 $/Monat | eingebaut, Start. Xetra-Symbole enden auf `.DEX` |
| EODHD | frei: 20 Abrufe am Tag; 19,99 $/Monat für Tagesschlusskurse weltweit | eingebaut, als bezahlte Quelle vorgesehen |
| Marketstack | frei: 100 Abrufe im Monat; 9,99 $/Monat für 10.000 | günstigste bezahlte Quelle, nicht eingebaut |
| Leeway (Berlin) | kostenloser Zugang, Xetra und Frankfurt im Angebot | Kandidat, nicht geprüft |
| Eulerpool | kostenloser Zugang, Suche per ISIN; Kontingent uneinheitlich angegeben | Kandidat, nicht geprüft |
| Twelve Data, Financial Modeling Prep | frei nur US-Märkte | für deutsche Börsenplätze erst in teuren Tarifen |
| Yahoo Finance | keine offizielle Schnittstelle | Bedingungen schränken automatisches Abrufen ein, Sperren gerade bei Cloud-Servern |
| Tradegate | frei abrufbar | Nutzungsbedingungen untersagen Abrufe durch Programme |
| Onvista, ING (inoffiziell) | frei | fallen aus oder ändern sich ohne Ankündigung |
| Google Tabellen (GOOGLEFINANCE) | frei | Umweg über eine veröffentlichte Tabelle, Abdeckung europäischer ETFs unsicher |

Anleihen deckt keine der kostenlosen Quellen ab; sie bleiben beim Wert der Bank. Die exakten Werte der Bank liefert
nur der Abgleich auf dem Surface.

## Sicherheit

| Was | Wo | Schutz |
|---|---|---|
| App-Kennwort (20 Zeichen, 100 Bit Zufall) | erzeugt das Programm auf dem Rechner; einmal je Gerät eingeben | steht nirgends im Repository und nicht in der Datenbank |
| Datenstand | Supabase, Tabelle `pf_store` | AES-256-GCM, Schlüssel aus dem Kennwort (PBKDF2-HMAC-SHA256, 600.000 Runden) |
| Geräte-Token | aus dem Kennwort abgeleitet | in der Datenbank liegt nur sein SHA-256-Wert |

Der Datenstand enthält Salden, Depotpositionen, Wertverlauf, Entnahmen als Tagessummen und den Plan; die Messpunkte
(Fach `messung`) enthalten Depotwerte, je ISIN Stück und Wert, Kontosummen und Summen der Geldflüsse. Nicht enthalten:
IBANs, volle Kontonummern (nur die letzten vier Ziffern), einzelne Buchungen mit Empfänger oder Text.

Die Daten des Bank-Hubs (mit IBANs, Empfängern und Buchungstexten) entschlüsselt die App im Browser und hält sie nur
im Speicher, solange sie offen ist (Buchungen ab Dezember des Vorjahres). Abgelegt werden davon nur Summen, immer
verschlüsselt: die Tagessummen der Entnahmen (Tag, Abfluss, Zufluss) auf dem Gerät und in den Messpunkten die Summe
der Konten, der Geldflüsse und der Erträge je ISIN. Im Plan stehen nur die Kennungen der gewählten Hub-Konten
(Hashwerte der Bank), der festgelegte Weg und die Kennungen markierter Buchungen.

Für die Kurse schickt die App ISIN und Symbol der gehaltenen Wertpapiere an die Funktion `pf-kurse`; von dort gehen sie
an OpenFIGI und die Kursquelle (Absender ist Supabase, ohne Bezug zur Person). Stückzahlen, Werte und Konten gehen nie
hinaus. Die Funktion legt nichts ab und prüft bei jedem Aufruf das Token des Kennworts; der Schlüssel der Kursquelle
liegt nur als Secret in Supabase.

Im Repository stehen nur Projekt-URL und öffentlicher Schlüssel von Supabase (`public/config.js`). Die Testdaten des
Bank-Hubs (`test/_bankhub-muster.mjs`) sind erfunden.

**Zu wissen:** Alle Seiten unter derselben Adresse (`<name>.github.io`) teilen sich im Browser einen Speicher. Die auf
dem iPhone installierte App hat ihren eigenen. Wer die App im Browser nutzt, sollte dort keinen fremden Seiten
derselben Adresse trauen müssen; eine eigene Subdomain trennt das vollständig.

## Einrichten

1. **Datenbank:** Supabase → SQL Editor → Inhalt von `supabase/2026-12-07-portfolio-schema.sql` ausführen. Mehrfach
   ausführbar, berührt nur Objekte mit dem Präfix `pf_`.
2. **Programm auf dem Rechner starten:** Beim ersten Lauf erzeugt es das App-Kennwort, richtet die Ablage ein, lädt den
   ersten Datenstand hoch und zeigt Adresse und Kennwort an.
3. **iPhone:** Adresse in Safari öffnen → Teilen → „Zum Home-Bildschirm“. Die App vom Home-Bildschirm starten und dort
   das Kennwort eingeben (Safari und die installierte App merken es sich getrennt).
4. **Kurse (wahlweise):** Edge Function `pf-kurse` einspielen (`supabase functions deploy pf-kurse --no-verify-jwt`
   mit `supabase/functions/`), bei der Kursquelle einen Schlüssel anlegen und in Supabase unter Edge Functions →
   Secrets als `ALPHAVANTAGE_KEY` hinterlegen (siehe „Kursquellen“). Ohne Schlüssel bleibt es beim Datenstand vom
   Surface; die App zeigt das unter Vermögen → Depots an.

Wird das komplette Schema der Hausputz-App erneut ausgeführt, entzieht es allen Funktionen die Ausführungsrechte.
Danach Schritt 1 wiederholen; die App meldet das als „Die Datenbank kennt die App noch nicht“.

**Neues Kennwort:** im SQL Editor `delete from public.pf_access; delete from public.pf_store;` ausführen, auf dem
Rechner die Datei `app-zugang.properties` löschen und das Programm starten.

## Entwicklung

```bash
npm install
npm test        # Verschlüsselung, Rechnung, Plan, Erfolgsquote, Vorschläge, Datenbank-Funktionen (PGlite)
npm run dev     # Dev-Server: App + Datenbank-Funktionen lokal, Daten nur im Speicher
DEV_BANKHUB=test/_bankhub-muster.mjs npm run dev   # dazu ein Bank-Hub mit erfundenen Konten
```

- `public/lib/crypto.js` – Schlüsselableitung und AES-GCM; dieselbe Rechnung steckt im Programm auf dem Rechner (Java).
  `test/crypto.test.mjs` prüft mit festen Werten aus dem Java-Teil, dass sich beide Seiten verstehen.
- `public/lib/rechnung.js` – die Rechnung: Regelwerk im Kopf der Datei, Vorbereitung, Monatsschleife. Geprüft an Fällen,
  die sich von Hand nachrechnen lassen (`test/regeln.test.mjs`), gegen die Rechnung der Fassung 0.8, wo die Regeln
  gleich geblieben sind (`test/altneu.test.mjs`, `test/alt/`), und außerhalb des Repositorys gegen eine zweite,
  unabhängig geschriebene Rechnung.
- `public/lib/stand.js` – Aufbereitung für die Anzeige, Zahlenformate (rein, getestet).
- `public/lib/plan.js` – der Plan: Formular lesen und prüfen, Umstellung alter Pläne, Ablage im Fach `plan`,
  Planstände (rein, getestet). Bankdaten liegen im Fach `stand`.
- `public/lib/bankhub.js` – Bank-Hub: Konten zuordnen, Kontostände übernehmen, Weg der Entnahmen (rein, getestet in
  `test/bankhub.test.mjs`).
- `public/lib/vertrag.js` – Renditen eines Versicherungsvertrags (bisher und künftig) aus Rückkaufswert, Beiträgen, Auszahlung oder Rente (rein, getestet).
- `public/lib/zufall.js` – Erfolgsquote und Was-wäre-wenn: Zufallsgenerator, Verläufe, Perzentile (rein, getestet).
- `public/lib/optimierung.js` – Wege, eine Lücke zu schließen, und Vorschläge (rein, getestet).
- `public/rechner.js` – Web Worker für `lib/zufall.js` und `lib/optimierung.js`; ohne Worker rechnet die App selbst.
- `public/ansichten.js` – die vier Abteilungen als HTML und ihre Zeichnungen (SVG).
- `public/einstellungen.js` – Formular der Einstellungen.
- `public/app.js` – Steuerung: entsperren, laden, Abteilung wählen, letzter Stand offline.
- `supabase/` – Tabellen und Funktionen `pf_setup`, `pf_put`, `pf_get`.

Alle Daten in `test/` sind erfunden. Schrift: Barlow und Barlow Semi Condensed (SIL Open Font License, siehe `public/fonts/OFL-Barlow.txt`).
