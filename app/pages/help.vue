<script setup>
import { onMounted, ref } from 'vue'
import texts from '~/data/story.json'

useHead({ title: `Hilfe für Eltern – ${texts.title}` })

const heading = ref(null)
useBackKey(() => navigateTo('/'))
onMounted(() => heading.value.focus())
</script>

<template>
  <UContainer as="main" class="prose max-w-5xl py-8">
    <h1 ref="heading" tabindex="-1">Hilfe für Eltern</h1>
    <p><UButton to="/" color="neutral" variant="outline" aria-keyshortcuts="Escape">Zurück zum Hauptmenü (Escape)</UButton></p>

    <h2>Tastenecho von JAWS ausschalten</h2>
    <p>
      JAWS spricht normalerweise jede getippte Taste mit. Im Spiel stört das, weil dort nur die Spielstimme
      reden soll. Eine Webseite kann das Echo nicht selbst abschalten, deshalb ist dieser Schritt einmalig nötig.
      Die JAWS-Taste ist Einfügen, im Laptop-Layout die Feststelltaste.
    </p>
    <h3>Schnell, bis zum nächsten Start von JAWS</h3>
    <ol>
      <li>Das Spiel im Browser öffnen.</li>
      <li>JAWS-Taste und 2 so oft drücken, bis JAWS meldet, dass das Schreibecho aus ist.</li>
    </ol>
    <h3>Dauerhaft für diesen Browser</h3>
    <ol>
      <li>Das Spiel im Browser öffnen, am besten in Google Chrome oder Microsoft Edge.</li>
      <li>JAWS-Taste und 6 drücken. Die Einstellungsverwaltung öffnet sich für diesen Browser.</li>
      <li>Im Suchfeld «Schreibecho» eingeben (englisch: Typing Echo).</li>
      <li>Den Eintrag auf «Aus» stellen und mit OK bestätigen.</li>
    </ol>
    <p>
      Die Einstellung gilt dann für alle Seiten in diesem Browser. Wer das nicht möchte, benutzt für das Spiel
      einen eigenen Browser oder installiert es als App. Das Spiel bleibt auch mit eingeschaltetem Echo
      bedienbar, es redet dann nur jemand dazwischen.
    </p>

    <h2>Tasten im Spiel</h2>
    <ul>
      <li>Escape: ein Schritt zurück. Im Spiel in die Pause, aus der Pause und von jeder anderen Seite ins Hauptmenü</li>
      <li>Tabulator: Ansage von Ort, Rang, Combo, Schild und Rekord</li>
      <li>Rücktaste: letzte Ansage wiederholen</li>
      <li>Strg: laufende Ansage abschneiden</li>
      <li>Enter nach einem Run: sofort der nächste</li>
      <li>F und J gleichzeitig: nachladen</li>
      <li>Leertaste: den Impuls abfeuern, sobald er geladen ist</li>
    </ul>

    <h2>Welcher Finger auf welche Taste</h2>
    <p>
      Das Tutorial «Die Mannschaft» stellt die acht Finger als Kanoniere vor und geht mit jedem seine Tasten durch.
      Nach jeder Taste außerhalb der Grundreihe geht es zurück auf die Kerben: F und J zusammen drücken.
    </p>
    <p>
      Vor jeder bekannten Mission gibt es einen kurzen Appell: Nox nennt den Finger, die Taste wird einmal gedrückt.
      Sitzen alle Tasten der Mission sicher, bleibt davon nur der Griff auf die Kerben.
    </p>
    <p>
      Das Spiel kann nicht erkennen, welcher Finger eine Taste drückt. Die Anzeige für Eltern nennt darum während des
      Spiels den Finger für die nächste Taste, zum Mitschauen und Korrigieren.
    </p>

    <h2>Schrott, Titel und Werkstatt</h2>
    <p>
      Nach jeder Mission sammelt die Station den Schrott der abgeschossenen Sonden ein. Mit dem gesammelten Schrott
      steigt der Titel, vom Wachposten bis zum käseüberbackenen Kommandanten. In der Werkstatt im Hauptmenü lässt sich
      Schrott gegen neue Klänge tauschen. Nichts davon macht das Spiel leichter. Gekauftes lässt sich dort jederzeit
      ausschalten, auch die Furzgeräusche.
    </p>
    <p>
      Eine gesperrte Mission sagt im Hauptmenü, was sie öffnet. Die Blitzrunde öffnet sich erst, wenn alle ihre Tasten
      sicher sitzen. Eine Mission zählt nur, wenn sie zu Ende gespielt wurde. Die Musik im Hauptmenü lässt sich in den
      Einstellungen leiser stellen oder ausschalten.
    </p>

    <h2>Wenn etwas nicht klappt</h2>
    <ul>
      <li>
        Das Spiel meldet, der Ziffernblock sei an: die Taste Einfg/Num drücken. Dann liefern J, K, L, U, I, O und M
        wieder Buchstaben.
      </li>
      <li>
        JAWS liest im Spiel Seiteninhalte vor oder fängt Tasten ab: mit JAWS-Taste und Z den virtuellen Cursor
        ausschalten.
      </li>
      <li>
        Es ist keine Stimme zu hören: In den Windows-Einstellungen unter Zeit und Sprache eine deutsche
        Sprachausgabe installieren, dann in den Einstellungen des Spiels auswählen.
      </li>
      <li>Links und rechts sind vertauscht: in den Einstellungen umdrehen.</li>
      <li>
        Nach dem Drücken der Windows-Taste oder der Copilot-Taste pausiert das Spiel. Zurück im Browser steht der
        Fokus auf «Weiterspielen».
      </li>
    </ul>

    <h2>Was der Bildschirm zeigt</h2>
    <p>
      Unter dem Menü und während des Spiels steht eine Anzeige für sehende Mitspieler: aktuelles Wort,
      Trefferquote und Reaktionszeit pro Taste, Rekorde und Spielzeit. Für Screenreader und Braillezeile ist sie
      ausgeblendet.
    </p>
  </UContainer>
</template>
