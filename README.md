# Nox

Ein Audio-Game für blinde Spieler. Gesteuert wird ausschliesslich über die Tastatur im Zehnfingersystem; der Bildschirm ist zum Spielen nicht nötig.

Stand: Systemcheck, Stage 1 mit Mission 1 (Grundreihe), Blitzrunde, Mission 2 (E, G, H, längere Wörter, schnelle Jäger), Mission 3 (obere Reihe, Zeigefinger), Mission 4 (obere Reihe, übrige Finger), Mission 5 (untere Reihe, Zeigefinger) und Mission 6 (untere Reihe, übrige Finger).

Spielprinzip: Gegner fliegen hörbar an und pulsen mit dem Ton ihrer nächsten Taste, je näher, desto lauter und schneller. Jeder Treffer wirft sie zurück, der letzte Buchstabe zerstört sie. Neue Tasten kommen als neue Geschütze im Gefecht dazu. Abschüsse laden einen Impuls (Leertaste); beim ersten Mal hält das Spiel den Anflug an, erklärt ihn und wartet, bis er abgefeuert ist. Danach erinnert ein Geräusch an den geladenen Impuls. Jede Mission endet mit einem Schlusskampf gegen den Gegenspieler Erebos.

Die Oberfläche (Menü, Einstellungen, Hilfe, Elternanzeige) ist mit Nuxt UI gebaut, ohne Webfonts und mit fest eingebauten Icons, damit alles offline läuft. Die Spielfläche selbst bleibt ein schlichtes Element mit `role="application"`.

## Sprachclips

Sätze, Wörter und Buchstaben können als aufgenommene Clips abgespielt werden. Fehlt ein Clip, lädt er nicht oder enthält ein Satz Zahlen aus dem Spielverlauf (Punkte, Rekorde, Status), spricht die Stimme des Browsers. In den Einstellungen lässt sich die aufgenommene Stimme abschalten.

Die Clips werden einmal mit ElevenLabs gebaut und eingecheckt (`public/voice/`, Verzeichnis in `app/data/voice.json`). Die Dateien heissen nach Figur und Textanfang, etwa `nox-f-….mp3` oder `nox-kontakt-links-zwei-tasten-….mp3`; der kurze Hash am Ende hält gleich beginnende Texte auseinander. Build und GitHub Action rendern nichts.

```sh
echo "ELEVENLABS_API_KEY=..." > .env   # wird nicht eingecheckt
npm run voice -- --voices              # Stimmen des Kontos mit ihrer ID auflisten
# IDs für nox und erebos in scripts/voice.config.json eintragen
npm run voice -- --dry-run             # zeigt, was gebaut würde und wie viele Zeichen das kostet
npm run voice -- --preview             # Probehören: je Figur und Stimmung der längste Satz, dazu ein paar Wörter
npm run voice -- --preview "Alarm"     # Probehören: nur die Clips mit diesem Textteil, auch schon gebaute
npm run voice                          # baut nur fehlende und veraltete Clips, löscht überflüssige
npm run voice -- --redo "Erebos"       # baut alle Clips neu, deren Text «Erebos» enthält
npm run voice:check                    # prüft, ob alle Clips aktuell sind
npm run voice -- --adopt               # übernimmt vorhandene Dateien, falls app/data/voice.json verloren ging
npm run voice -- --dates               # trägt fehlende Baulauf-Zeiten aus der Git-Geschichte nach, baut nichts
```

Gibt es für einen Text keinen eigenen Clip, aber für jeden seiner Sätze, spielt das Spiel diese nacheinander. So brauchen die Richtungshinweise («Eine Reihe tiefer. 4 Tasten weiter rechts.») nur einen Clip je Teil statt einen je Kombination.

Der Dienst bekommt nicht immer den Text aus dem Spiel, sondern eine Fassung, die er sauber deutsch liest. Das Skript bildet sie selbst: Buchstaben als Namen («f» als «Eff.»), Ziffern als Zahlwort, Übungswörter gross und mit Punkt («aal» als «Aal.»), und ein einzelner Buchstabe im Satz als Name mit Pause danach («Weiter mit J, los.» als «Weiter mit Jott. Los.»). Die Namen stehen unter `say` in `scripts/voice.config.json`. Dort lässt sich auch für einen ganzen Text festlegen, was der Dienst lesen soll, etwa `"fad": "Fahd."`. Der Text im Spiel bleibt gleich.

Wörter und Buchstaben bekommen zusätzlich einen Vorspann und einen Nachspann aus `context` mit. Der Dienst spricht beide nicht, liest den Clip damit aber deutsch.

Die Seite `/story` zeigt die ganze Erzählung in Spielreihenfolge und liest sie auf Knopfdruck vor, am Stück oder je Mission; Zeilen ohne Clip sind markiert und kommen mit der Stimme des Geräts. Zum Prüfen der Clips gibt es die Seite `/voices`: Sie listet jeden Clip mit Stimme, Stimmung, dem Text für den Sprachdienst, Vor- und Nachspann, Dateiname, Stand und dem Baulauf, in dem er zuletzt entstand, mit Suche, Filtern und einem Knopf zum Abspielen. Ein Baulauf ist ein Aufruf von `npm run voice`, alle Clips daraus tragen dieselbe Zeit. Was aus dem letzten stammt, trägt das Badge «neu», der Filter «Baulauf» zeigt die Clips eines beliebigen Laufs. Die Zeiten schreibt `npm run voice` in Ortszeit nach `app/data/voiceDates.json` (`created`: seit wann es den Clip gibt, `changed`: zuletzt gebaut). Verlinkt ist sie unauffällig am Ende der Seite «Klänge».

Die Stimmung steuern drei Dinge in `scripts/voice.config.json`. Erstens `settings` je Figur: höhere `stability` klingt gleichmässiger und nüchterner, niedrigere lebhafter; ein zusätzliches `style` übertreibt den Charakter der Stimme. Zweitens die Stimmung: Jede Figur hat eine Vorgabe (`mood`), und einzelne Zeilen nennen ihre eigene direkt in `app/data/story.json`, Szenenzeilen als `{ "mood": "uneasy", "text": … }`, feste Ansagen über die Liste `moods`. Jede Stimmung aus `moods` in der Konfiguration gibt Sätzen einen Vor- und Nachspann mit, den der Dienst nicht spricht, der aber den Ton färbt. Der Vorspann endet mit einem öffnenden, der Nachspann beginnt mit einem schliessenden Anführungszeichen, damit der Satz als wörtliche Rede dazwischen steht. Drittens das Modell: Mit `eleven_v3` als `model` schickt das Skript statt des Vorspanns die Marke `tag` der Stimmung im Text mit, zum Beispiel `[calm, deadpan]`. Ein Modellwechsel baut alle Clips neu.

Ein Clip gilt als veraltet, wenn sich sein Text, die Stimme, das Modell oder die Einstellungen der Stimme geändert haben. `npm run dev` und der Build melden im Terminal, wenn Clips fehlen. Die Action bricht ab, wenn nur ein Teil gebaut ist; ganz ohne Clips läuft sie durch.

Beim Abspielen blendet das Spiel jeden Clip kurz ein und aus, auch beim Abbrechen, damit nichts knackst. Die Clips laufen in Originaltempo; das Tempo lässt sich in den Einstellungen getrennt von der Stimme des Geräts verstellen.

## Klänge

Die Seite «Klänge» im Hauptmenü spielt jedes Geräusch des Spiels einzeln ab und erklärt, wann es kommt. Ein Wort erklingt im Spiel als schnelle Tonfolge seiner Tasten; erst nach einem Fehler hilft der einzelne Ton der nächsten Taste. Die Liste steht in `app/data/soundGuide.json`; ein Test stellt sicher, dass kein Geräusch des Spiels darin fehlt.

## Finger

Welcher Finger welche Taste bedient, steht in `app/data/layout.json`. Das Spiel sagt es an drei Stellen:

- Das Tutorial «Die Mannschaft» (`type: "tutorial"` in `mechanics.json`) stellt die acht Finger als Kanoniere vor und geht mit jedem seine Tasten durch, ohne Gegner, Schild und Wertung. Nach jeder Taste ausserhalb der Grundreihe verlangt es den Griff auf beide Kerben, am Ende ruft eine Musterung acht Tasten nur über Finger und Weg auf. Es wird empfohlen, solange es nicht gespielt ist, und sperrt nichts.
- Vor jeder schon bekannten Mission steht ein Appell: der Griff auf die Kerben, dann die unsichersten Tasten der Mission mit ihrem Finger, höchstens `rollCall.maxKeys`. Sitzen alle Tasten, bleibt nur der Griff, ebenso vor jeder Blitzrunde.
- Nach dem dritten Fehler auf derselben Taste, bei einer neuen Taste und im Tonlabor.

Das Spiel kann nicht erkennen, welcher Finger drückt. Die Anzeige für Eltern zeigt darum den Finger für die nächste Taste.

Alle diese Ansagen sind aus wenigen Sätzen zusammengesetzt: acht Finger («Linker Zeigefinger.»), die Wege («Eine Reihe nach oben.», «Eine Taste nach rechts.») und der Buchstabe. Jeder Baustein ist ein eigener Clip, ein Satz aus nur einem Buchstaben («R.») nutzt den Clip des Buchstabens. Eine neue Taste kostet so keine neue Aufnahme.

## Schrott, Titel und Werkstatt

Jeder Durchgang bringt Schrott. Er wird am Ende hörbar eingesammelt (Münzklimpern, das mit der Menge länger dauert, am Ende klingelt die Kasse; mit jeder Taste überspringbar), danach nennt Nox Menge und Guthaben. Während des Gefechts klingt nichts nach Punkten.

Schrott ist nicht die Punktzahl. Punkte wachsen mit der Länge: Ein Satz bringt ein Vielfaches eines Buchstabens, eine Blitzrunde ein Vielfaches einer Mission. Schrott misst darum die Leistung: Jedes Level hat in `app/data/mechanics.json` einen Schrottwert (`scrap`), und ein Durchgang bringt diesen Wert mal dem Anteil an einem fehlerfreien Durchgang, mit Combo höchstens das 1,2-Fache. Eine Mission bringt rund 5000 Kilo, jede weitere höchstens ein Viertel mehr als die davor, die Blitzrunde weniger als eine Mission. Punkte bleiben für Wertung und Rekord und werden weiter angesagt.

Mit allem je gesammelten Schrott steigt der Titel. Eine Stufe kostet als Wachposten einen guten Durchgang (5000 Kilo), dann 8000, 11 000, 16 000 und als Kommandant 20 000. Bei acht Missionen, jede etwa dreimal gespielt, kommt man ungefähr beim Piloten an; der käseüberbackene Kommandant (280 000 Kilo) ist das Ziel für die Übungsrunden danach. Die fünf Ränge aus `app/data/story.json` haben je fünf Stufen mit demselben Beiwort (`rankStages`): Funker, brauchbarer, gefürchteter, superheftiger, käseüberbackener Funker. Ein Kauf kostet keinen Titel.

In der Werkstatt (Hauptmenü) lässt sich Schrott gegen Klänge tauschen. Die Artikel stehen in `app/data/workshop.json`, ihre Klangdaten unter `skins` in `app/data/sound.json`. Die Klänge werden im Browser erzeugt. Ein Geräusch lässt sich durch kurze Aufnahmen aus `public/sfx/` ersetzen (siehe unten); Sprachclips braucht die Werkstatt keine. Ein Artikel darf Geräusche und die Menümusik ändern, nie die Tastentöne und nie die Schwierigkeit; ein Test prüft das. Gekauftes bleibt und lässt sich aus- und einschalten.

Aufnahmen: Eine MP3-Datei in `public/sfx/` wirkt, sobald ihr Name in `app/data/sound.json` beim Artikel unter `samples` steht. Mehrere Dateien wechseln zufällig ab, `level` regelt die Lautstärke. Fehlt eine Datei oder ist die Liste leer, klingt das erzeugte Geräusch.

```json
"samples": { "impulse": { "files": ["fart.mp3"], "level": 0.7 } }
```

Nur eigene Aufnahmen oder solche mit offener Lizenz, am besten CC0. Herkunft und Lizenz jeder Datei:

| Datei | Quelle | Lizenz |
| --- | --- | --- |
| `fart.mp3` | Freesound, Klang 840755 (Stille am Rand gekürzt, Pegel angepasst) | noch eintragen |
| `duck.mp3` | Freesound, Klang 442820 (erster Laut, Pegel angepasst) | noch eintragen |
| `fanfare.mp3` | `win.mp3` aus dem Patch «nox-neue-klaenge» (Stille am Ende gekürzt) | noch eintragen |

Preisstaffel: Gerechnet wird mit rund 5000 Kilo Schrott je Durchgang einer Mission. Die vier ersten Artikel sind mit den vorhandenen Missionen erreichbar, der günstigste nach einem Durchgang, alle zusammen nach etwa zehn. Spätere Artikel kommen mit neuen Missionen dazu und werden nach derselben Regel teurer, damit es auch bei acht und mehr Missionen immer ein nahes und ein fernes Ziel gibt:

| Stufe | kommt mit | Preis je Artikel | entspricht |
| --- | --- | --- | --- |
| 1 | Missionen 1 und 2 (jetzt) | 4000, 10 000, 15 000, 20 000 | 1, 2, 3 und 4 Durchgänge |
| 2 | Missionen 3 und 4 | 15 000 bis 40 000 | 3 bis 8 Durchgänge |
| 3 | Missionen 5 und 6 | 30 000 bis 60 000 | 6 bis 12 Durchgänge |
| 4 | Missionen 7, 8 und später | 50 000 bis 100 000 | 10 bis 20 Durchgänge |

Jede Stufe bringt einen günstigen Artikel am unteren Rand und einen teuren am oberen. Bringen spätere Missionen deutlich mehr Schrott je Durchgang, steigen die Preise der Stufe im selben Verhältnis. Ein Kauf senkt nur das Guthaben, nie den Titel.

Im Hauptmenü läuft eine erzeugte Musik (`music` in `sound.json`), in der Grundfassung für alle, in der vollen Fassung als Artikel der Werkstatt. Ihre Lautstärke steht in den Einstellungen, 0 schaltet sie aus. Im Gefecht läuft keine Musik.

Eine neue Version des Spiels lädt der Browser im Hintergrund. Sie wird erst im Hauptmenü übernommen, dort lädt die Seite einmal von selbst neu und meldet «Neue Version geladen»; ein laufender Durchgang wird nie unterbrochen.

Nach dem Abspann führt Enter zum nächsten offenen Level, das noch nie zu Ende gespielt wurde, und wiederholt sonst das aktuelle; zum Tutorial führt es nie. Ein gesperrtes Level sagt im Menü, was es öffnet: die fehlende Mission oder die Tasten, die noch nicht sicher sitzen. Die erste Blitzrunde öffnet sich erst, wenn alle ihre Tasten sitzen, die späteren schon mit ihrer Mission. `npm run dev` zeigt alle Level offen; mit `?locks` an der Adresse gelten die Sperren auch dort.

## Statistik

Die Seite «Statistik» im Hauptmenü zeigt Spielzeit, Trefferquote, Tempo, jede Taste, die langsamsten Übergänge, die Missionen und die letzten Durchgänge. Anschläge und Durchgänge werden erst seit Einführung der Seite gezählt, und nur für zu Ende gespielte Durchgänge.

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
  workshop.js     Werkstatt: kaufen, ein- und ausschalten
  stats.js        Zählt Durchgänge und fasst den Spielstand für die Statistik zusammen
  clipRequest.js  Was das Bauskript je Clip an den Sprachdienst schickt
  clips.js        Liste der festen Texte und Schlüssel der Sprachclips
  explorer.js     Tonlabor: Tasten frei anhören, Ratespiel nach Tonhöhe
  input.js        Tastatureingabe nach physischer Position
  audio.js        Web Audio          voice.js    Sprachausgabe
  storage.js      localStorage       story.js    Textauflösung
app/data/         Inhalte als Daten
  curriculum.json Lehrplan: Tastengruppen, Wörter, Silbenstösse
  mechanics.json  Stages, Levels, Gegner, Schild, Combo, Impuls, Wertung, Blitzrunde
  sound.json      Tonbelegungen (wählbar in den Einstellungen), Klangwelten, Geräusche, Musik, Klänge der Werkstatt
  story.json      sämtliche Texte, Szenen, Figuren mit Stimmlage, Namen, Ränge
  layout.json     deutsche ISO-Tastatur mit Fingerzuordnung
  workshop.json   Artikel der Werkstatt mit Preis und Kostprobe
app/pages/        Menü, Spiel, Tonlabor, Einstellungen, Hilfe für Eltern (Vue als Hülle)
scripts/          Sprachclips bauen und prüfen
tests/            Vitest
```

Der Spielstand liegt unter dem einzigen localStorage-Schlüssel `nox.save` als JSON mit Versionsnummer. Beim Laden und beim Einlesen einer Datei wird jeder Stand so vollständig wie möglich gelesen (`app/core/storage.js`): Fehlende Felder kommen aus dem frischen Stand dazu, ein kaputter Teil fällt einzeln weg (ein beschädigter Rekord kostet nur diesen Rekord), ältere Versionen laufen durch die Migrationen, und ein Stand aus einer neueren Version behält seine unbekannten Felder. Ist der Stand gar nicht lesbar, beginnt das Spiel neu und bewahrt den alten Text im Feld `unreadable` auf.

Für automatisierte Durchläufe schreibt das Spiel ein Hörprotokoll, sobald `window.noxLog` vor dem Laden ein Array ist.

## Checkliste zum Selbsttesten mit JAWS

Nicht automatisiert prüfbar, bitte am Zielgerät (Windows, JAWS, Chrome oder Edge) durchgehen:

1. **Start**: Seite laden. JAWS sagt den Knopf «Spiel starten» samt Hinweisen an. Enter startet Klang und Spiel.
2. **Virtueller Cursor**: In der Spielfläche meldet JAWS höchstens «Spiel läuft». Buchstabentasten lösen keine JAWS-Schnellnavigation aus (H, B, K springen nicht zu Überschriften, Schaltern, Links).
3. **Tastenecho**: Beim ersten Start fragt das Spiel, ob eine fremde Stimme mitspricht. Mit eingeschaltetem Echo «ja» antworten und prüfen, ob der Hinweis im Hauptmenü erscheint.
4. **Anleitung zum Abschalten**: Schritte unter «Hilfe für Eltern» nachvollziehen. Stimmen die Tastenkürzel (JAWS-Taste+2, JAWS-Taste+6) und der Name der Einstellung in der installierten JAWS-Version? Danach Spielstand zurücksetzen oder Hörtest erneut prüfen: Echo weg?
5. **Escape, Tabulator, Rücktaste**: Kommen alle drei im Spiel an? Escape öffnet die Pause (Fokus auf «Weiterspielen», JAWS liest den Stand), ein zweites Escape führt ins Hauptmenü. Auf jeder anderen Seite führt Escape direkt ins Hauptmenü, egal wo der Fokus steht. Tabulator sagt Ort, Rang, Combo, Schild und Rekord an, Rücktaste wiederholt die letzte Ansage. Wechselt die Rücktaste nicht die Seite?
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
