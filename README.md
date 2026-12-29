# Nox

Ein Audio-Game für blinde Spieler. Gesteuert wird ausschliesslich über die Tastatur im Zehnfingersystem; der Bildschirm ist zum Spielen nicht nötig.

Stand: Systemcheck, Stage 1 mit Mission 1 (Grundreihe), Blitzrunde und Mission 2 (E, längere Wörter, schnelle Jäger).

Spielprinzip: Gegner fliegen hörbar an und pulsen mit dem Ton ihrer nächsten Taste, je näher, desto lauter und schneller. Jeder Treffer wirft sie zurück, der letzte Buchstabe zerstört sie. Neue Tasten kommen als neue Geschütze im Gefecht dazu. Abschüsse laden einen Impuls (Leertaste), jede Mission endet mit einem Schlusskampf gegen den Gegenspieler Erebos.

Die Oberfläche (Menü, Einstellungen, Hilfe, Elternanzeige) ist mit Nuxt UI gebaut, ohne Webfonts und mit fest eingebauten Icons, damit alles offline läuft. Die Spielfläche selbst bleibt ein schlichtes Element mit `role="application"`.

## Befehle

```sh
npm install
npm run dev        # Entwicklung
npm test           # Vitest: Spiellogik, Lernmodell, Daten, Durchläufe nach Gehör
npm run generate   # statische Seite nach .output/public
npm run preview    # gebaute Seite lokal ausliefern
```

Für ein Unterverzeichnis: `NUXT_APP_BASE_URL=/pfad/ npm run generate`.

Im Dev-Modus (`npm run dev`) sind im Menü alle Missionen offen, unabhängig vom Spielstand.

## Aufbau

```
app/core/         Spielkern als frameworkfreie ES-Module, ohne Browser testbar
  run.js          ein Run als Schrittfolge, liefert Effekte (Ansagen, Töne, Geräusche)
  session.js      verbindet Run, Klang, Stimme, Spielstand; Pause, Status, Abspann
  planner.js      baut den Ablauf aus Lehrplan, Mechanik und Spielstand
  learner.js      Lernmodell pro Taste und Übergang
  explorer.js     Tonlabor: Tasten frei anhören, Ratespiel nach Tonhöhe
  input.js        Tastatureingabe nach physischer Position
  audio.js        Web Audio          voice.js    Sprachausgabe
  storage.js      localStorage       story.js    Textauflösung
app/data/         Inhalte als Daten
  curriculum.json Lehrplan: Tastengruppen, Wörter, Silbenstösse
  mechanics.json  Stages, Levels, Gegner, Schild, Combo, Impuls, Wertung, Blitzrunde
  sound.json      Tonbelegungen (wählbar in den Einstellungen), Klangwelten, Geräusche
  story.json      sämtliche Texte, Szenen, Figuren mit Stimmlage, Namen, Ränge
  layout.json     deutsche ISO-Tastatur mit Fingerzuordnung
app/pages/        Menü, Spiel, Tonlabor, Einstellungen, Hilfe für Eltern (Vue als Hülle)
tests/            Vitest
```

Der Spielstand liegt unter dem einzigen localStorage-Schlüssel `nox.save` als JSON mit Versionsnummer. Migrationen stehen in `app/core/storage.js`.

Für automatisierte Durchläufe schreibt das Spiel ein Hörprotokoll, sobald `window.noxLog` vor dem Laden ein Array ist.

## Checkliste zum Selbsttesten mit JAWS

Nicht automatisiert prüfbar, bitte am Zielgerät (Windows, JAWS, Chrome oder Edge) durchgehen:

1. **Start**: Seite laden. JAWS sagt den Knopf «Spiel starten» samt Hinweisen an. Enter startet Klang und Spiel.
2. **Virtueller Cursor**: In der Spielfläche meldet JAWS höchstens «Spiel läuft». Buchstabentasten lösen keine JAWS-Schnellnavigation aus (H, B, K springen nicht zu Überschriften, Schaltern, Links).
3. **Tastenecho**: Beim ersten Start fragt das Spiel, ob eine fremde Stimme mitspricht. Mit eingeschaltetem Echo «ja» antworten und prüfen, ob der Hinweis im Hauptmenü erscheint.
4. **Anleitung zum Abschalten**: Schritte unter «Hilfe für Eltern» nachvollziehen. Stimmen die Tastenkürzel (JAWS-Taste+2, JAWS-Taste+6) und der Name der Einstellung in der installierten JAWS-Version? Danach Spielstand zurücksetzen oder Hörtest erneut prüfen: Echo weg?
5. **Escape, Tabulator, Rücktaste**: Kommen alle drei im Spiel an? Escape öffnet die Pause (Fokus auf «Weiterspielen», JAWS liest den Stand), Tabulator sagt Ort, Rang, Combo, Schild und Rekord an, Rücktaste wiederholt die letzte Ansage. Wechselt die Rücktaste nicht die Seite?
6. **Strg**: Schneidet die Spielansage ab, ohne dass JAWS etwas anderes tut.
7. **Elternanzeige**: Mit dem virtuellen Cursor durch Menü und Pause gehen. JAWS und Braillezeile dürfen die Tastatur-Anzeige und die Live-Werte nicht finden.
8. **Braillezeile im Run**: Zeigt nur «Spiel läuft», keine Wörter, keine Punkte.
9. **Braille-Tasten**: Buchstaben über die Tasten der Braillezeile eingeben. Erwartet: Ansage «Das kam nicht von der Tastatur», kein Treffer, kein Fehler. Falls JAWS die Eingabe als normale Tastendrücke weiterreicht, zählen sie als Treffer; bitte melden.
10. **Ziffernblock**: Einfg/Num einschalten, J, K, L drücken. Erwartet: Ansage zum Ziffernblock, kein Schildverlust. Nach dem Ausschalten geht es normal weiter.
11. **Feststelltaste**: Einschalten und weiterspielen. Treffer zählen weiterhin.
12. **Windows- und Copilot-Taste**: Drücken, dann zurück in den Browser. Das Spiel steht in der Pause, JAWS sagt, wo man ist.
13. **Startverzögerung der Stimme**: In der Elternanzeige während des Runs steht «Stimme startet nach … ms». Über 250 ms wirkt in der Blitzrunde träge; dann eine andere Stimme probieren oder melden.
14. **Stimmen**: Unter Einstellungen erscheinen nur lokal installierte deutsche Stimmen. Auswahl, Tempo (bis 3-fach) und Probehören funktionieren, auch ohne Netz.
15. **Seitentest**: Kopfhörer verkehrt herum aufsetzen und Spielstand neu beginnen. Das Spiel muss die Seiten selbst umdrehen.
16. **Offline und Installation**: Nach dem ersten Laden Netz trennen und neu laden (Edge, Chrome, Firefox). In Edge und Chrome im Hauptmenü «Als App installieren» per Tastatur auslösen.
17. **Klang**: Mit Kopfhörern und über Lautsprecher: Sind die Töne sauber, angenehm und der Fehlerklang wirklich tonlos? Kammerton 440, 442, 443 vergleichen.
