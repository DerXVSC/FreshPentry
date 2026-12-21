# FreshPantry 2 – Einrichtung (einmalig, ca. 10 Minuten, alles kostenlos)

Die neue Version liegt in `neu/` und läuft nach dem Mergen unter
**https://derxvsc.github.io/FreshPentry/neu/** – die alte Version unter
https://derxvsc.github.io/FreshPentry/ bleibt unverändert, bis wir umstellen.

## 1. Sicherheitsregeln für die Datenbank
1. Öffnen: https://console.firebase.google.com/project/freshpentry/firestore/rules
2. Alles im Editor ersetzen durch den Inhalt von [`firebase/firestore.rules`](firebase/firestore.rules)
   (Teilo und die alte FreshPantry-Version sind darin schon enthalten).
3. **Veröffentlichen** tippen.

## 2. Anonyme Anmeldung einschalten
Jedes Handy bekommt automatisch ein unsichtbares Konto – kein Passwort, keine E-Mail.
1. Öffnen: https://console.firebase.google.com/project/freshpentry/authentication/providers
2. Falls nötig **Jetzt starten** tippen, dann **Anonym** → aktivieren → **Speichern**.

## 3. KI-Erkennung (optional, kostenlos)
1. Öffnen: https://console.firebase.google.com/project/freshpentry/ailogic
2. **Jetzt starten** → **Gemini Developer API** wählen (der kostenlose Tarif, kein Blaze nötig).
3. Schutz-Schlüssel (App Check) anlegen – seit November 2026 Pflicht für die KI:
   1. https://console.cloud.google.com/security/recaptcha?project=freshpentry öffnen → **Schlüssel erstellen**
      (Plattform: Website, Domain: `derxvsc.github.io`, kein Kästchen-Test). Bis 10.000 Prüfungen im Monat kostenlos, ohne Zahlungsdaten.
   2. https://console.firebase.google.com/project/freshpentry/appcheck öffnen → Web-App → **reCAPTCHA Enterprise** → den Schlüssel einfügen → Speichern.
   3. Den **Websiteschlüssel** (beginnt meist mit `6L…`, ist öffentlich) an Claude schicken – er kommt in `neu/config.js`.

Ohne Schritt 3 funktioniert alles außer „Mit KI erkennen“.

## Was ist neu?
- Barcode scannen → Name, Bild, Kategorie und geschätzte Haltbarkeit (Open Food Facts, kostenlos)
- MHD vom Aufdruck fotografieren → Datum wird erkannt (auf dem Handy, ohne Internet)
- Mit KI erkennen → Obst, Gemüse & Produkte ohne Barcode (Gemini Flash-Lite, Gratis-Kontingent)
- Flüssiges Wischen, Hell/Dunkel wie Teilo, Offline-Modus
- Haushalte mit Mitgliedern: beliebig viele Leute, Einladung per Link, Link jederzeit erneuerbar
- Haltbarkeit nach dem Öffnen, Anzahl, Bearbeiten, „Schon mal gekauft“-Gedächtnis pro Haushalt
- Alte Daten mit einem Tipp übernehmen (beim ersten Start oder unter „Mehr“)

## Datenbank-Aufbau
```
households/{id}            Name, Mitglieder (uids), Namen, Einladungs-Schlüssel
households/{id}/items/{id} Produkt: Name, Kategorie, Ort, MHD, geöffnet am, Haltbarkeit offen, Füllstand, Anzahl, Vorschaubild (~15 KB)
households/{id}/products/{barcode}  eigenes Produkt-Gedächtnis
```
Nur Mitglieder eines Haushalts können ihn lesen oder ändern.
