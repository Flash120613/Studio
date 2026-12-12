# Klarwerk: 5 Tools gegen Papierkram

Fünf Web-Tools, die echte, jährlich wiederkehrende Probleme lösen. Jedes ist **kostenlos mit Limit** nutzbar, die Vollversion gibt es per **Abo (Pro)**.

| Tool | Zielgruppe | Kostenlos | Pro |
|---|---|---|---|
| [Nebenkostenabrechnung](nebenkosten/) | private Vermieter | 1 Abrechnung, 2 Mietparteien, PDF mit Wasserzeichen | unbegrenzt, § 35a-Aufstellung, Vorschlag neue Vorauszahlung |
| [Übergabeprotokoll](uebergabe/) | Vermieter & Mieter | 1 Protokoll, ohne Fotos | Fotos im PDF, Auszug-vs-Einzug-Vergleich, unbegrenzt |
| [Nebenkosten-Check](nkcheck/) | Mieter | komplette Prüfung + geschätzte Ersparnis | Vergleich mit Durchschnittswerten + fertiger Widerspruch |
| [Vereinskasse](vereinskasse/) | Kassenwarte | 50 Buchungen/Jahr | unbegrenzt, Sphären-Auswertung, Spendenbescheinigungen, CSV |
| [Minijob-Stundenzettel](stundenzettel/) | Arbeitgeber & Minijobber | 1 Mitarbeiter | unbegrenzt, Jahresübersicht, CSV, ohne Wasserzeichen |

**Warum gerade diese?** Alle fünf sind Pflichtaufgaben mit Fristen und Strafen bzw. mit echtem Geld dahinter (Nachzahlungen, Kaution, Bußgelder). Sie sind auf das deutsche Recht zugeschnitten. Große internationale Anbieter machen so etwas nicht, und die deutschen Alternativen sind meist teure, altbackene Software zum Installieren.

**Technik:** reines HTML/CSS/JavaScript, kein Server, keine Datenbank, keine laufenden Kosten. Alle Eingaben bleiben im Browser der Nutzer. Das ist ein starkes Verkaufsargument (Datenschutz) und rechtlich einfach.

---

## ✅ Checkliste zum Start (in dieser Reihenfolge)

### 1. Ausprobieren (5 Minuten)
Öffne die Tools, klicke überall auf **„Beispiel laden“** und probier alles aus. Im Moment läuft der **Testmodus**: Mit dem Schlüssel `DEMO-PRO-2026` kannst du Pro freischalten und alle Funktionen testen.

### 2. Online stellen mit GitHub Pages (10 Minuten, kostenlos)
1. Auf GitHub ins Repo **Studio** → **Settings** → ganz unten **Change visibility** → **Public**.
2. **Settings → Pages** → bei „Source“ **Deploy from a branch** wählen → Branch **`claude/wizardly-turing-lckm2b`** (oder `main`, wenn du den Code dorthin übernommen hast), Ordner **`/ (root)`** → **Save**.
3. Nach 1–2 Minuten sind die Seiten online unter
   **https://flash120613.github.io/Studio/**

### 3. Namen prüfen
„Klarwerk“ ist nur ein Platzhalter. **Prüf vor dem Start, ob der Name frei ist** (Google, [DPMA-Markenregister](https://register.dpma.de), Domain). Ändern kannst du ihn an einer Stelle: `shared/config.js` → `brand`.

### 4. Bezahlung einrichten mit Lemon Squeezy (ca. 1 Stunde, dann warten auf Freigabe)
Lemon Squeezy wickelt alles ab: Bezahlung, Rechnungen, **Umsatzsteuer in allen Ländern**, Kündigungen. Du bekommst nur die Auszahlungen. Kosten: ca. 5 % + 0,50 $ pro Zahlung, keine Grundgebühr.

1. Konto anlegen auf lemonsqueezy.com, einen Store erstellen. Der Store muss geprüft und freigeschaltet werden, das kann ein paar Tage dauern.
2. Für jedes Tool ein **Produkt** anlegen, Typ **Subscription**, mit Monats- und Jahrespreis. Optional ein 6. Produkt als Komplett-Abo.
3. Bei jedem Produkt **„Generate license keys“ aktivieren**. Das ist wichtig, damit Kunden einen Schlüssel bekommen.
4. Für jedes Produkt den **Checkout-Link** („Share“ → Link) und die **Product-ID** kopieren.
5. In `shared/config.js` eintragen:
   - `checkoutUrl` und `productId` bei jedem Produkt (und beim `bundle`)
   - `licenseMode: "lemonsqueezy"` statt `"demo"`
   - `demoKeys` leeren: `demoKeys: []`
6. Einmal selbst im Testmodus von Lemon Squeezy „kaufen“ und den Schlüssel auf der Seite aktivieren.

### 5. Rechtliches
- **Impressum, Datenschutz, AGB:** In `impressum.html`, `datenschutz.html` und `agb.html` alle **gelb markierten** Stellen ausfüllen und die gelben Hinweiskästen löschen. Ohne Impressum keine Abos verkaufen, sonst drohen Abmahnungen.
- **Gewerbe & Steuern (ehrlich gesagt):** Wer regelmäßig Abos verkauft, ist **gewerblich** tätig und braucht eine **Gewerbeanmeldung**. Die kostet einmalig ca. 20–60 € beim Gewerbeamt und ist schnell erledigt. Danach kommt der Fragebogen vom Finanzamt (online über ELSTER), wo du die **Kleinunternehmerregelung** wählst. Gute Nachricht: Bei kleinen Beträgen zahlst du in der Praxis meist **keine Steuern**:
  - **Einkommensteuer** fällt erst an, wenn dein gesamtes Einkommen über dem Grundfreibetrag liegt (ca. 12.300 € im Jahr).
  - **Gewerbesteuer** erst ab 24.500 € Gewinn im Jahr.
  - **Umsatzsteuer** gegenüber den Kunden übernimmt Lemon Squeezy.

  Die Einnahmen müssen trotzdem in die Steuererklärung (Anlage G + EÜR). Bist du **unter 18**, brauchst du die Zustimmung deiner Eltern. Lemon Squeezy verlangt außerdem ein Mindestalter von 18 Jahren. Bei Unsicherheit: eine einmalige Beratung beim Steuerberater oder ein Anruf beim Finanzamt.

### 6. Kunden finden (das Wichtigste!)
Eine Website allein bringt noch kein Geld. Die Leute müssen sie finden. Ideen, die nichts kosten:
- **Facebook-Gruppen** für private Vermieter, Kassenwarte, Vereinsvorstände, Minijob-Arbeitgeber: dort hilfreich antworten und das passende Tool verlinken.
- **Reddit** (z. B. r/Finanzen, r/LegaladviceGerman) bei Fragen zu Nebenkosten.
- **Vereine direkt anschreiben:** Kassenwarte suchen ständig etwas Besseres als Excel.
- **Saison nutzen:** Nebenkostenabrechnungen werden meist zwischen **Januar und Juni** erstellt und geprüft. Jetzt im Dezember ist also der perfekte Zeitpunkt.
- **Google:** Die Seiten haben bereits passende Titel und Beschreibungen („Nebenkostenabrechnung erstellen“, „Übergabeprotokoll online“ …). Trage die Seite in der Google Search Console ein. Bis sie gefunden wird, dauert es Wochen bis Monate.

---

## Projektstruktur
```
index.html            Startseite mit allen Tools
impressum.html        ← ausfüllen!
datenschutz.html      ← ausfüllen!
agb.html              ← ausfüllen!
shared/config.js      ← Name, Preise, Bezahl-Links, Lizenzmodus
shared/app.js         gemeinsame Funktionen (Speichern, Pro-Lizenz, Paywall, PDF)
shared/style.css      gemeinsames Design
nebenkosten/          Tool 1
uebergabe/            Tool 2
nkcheck/              Tool 5 (Mieter-Check)
vereinskasse/         Tool 3
stundenzettel/        Tool 4
```

Lokal testen: im Ordner `python3 -m http.server` starten und http://localhost:8000 öffnen.

## Bekannte Grenzen
- Die Pro-Sperre läuft im Browser. Technisch versierte Nutzer könnten sie umgehen. Für den Start ist das normal und völlig in Ordnung, die allermeisten zahlen einfach.
- Die Daten liegen nur im Browser des Nutzers. Wer den Browser-Verlauf löscht, verliert sie. Darauf weisen die Tools hin und bieten Backup-Dateien an.
- Gesetzliche Werte (Mindestlohn, Minijob-Grenze, § 64 AO-Grenze usw.) sind auf dem Stand Dezember 2026 und müssen bei Gesetzesänderungen angepasst werden, z. B. in `stundenzettel/app.js` → `RATES`.
- Keine Rechtsberatung. Das steht auch auf den Seiten.
