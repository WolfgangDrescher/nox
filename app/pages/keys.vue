<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import texts from '~/data/story.json'
import { attachInput } from '~/core/input.js'
import { createExplorer } from '~/core/explorer.js'
import { isIntroduced } from '~/core/learner.js'
import { midiOfKey } from '~/core/tuning.js'

const MIN_QUIZ_KEYS = 2
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'H']
const ROW_INDENT = { digits: 0, upper: 1.5, home: 1.8, lower: 1.3 }

const area = ref(null)
const startButton = ref(null)
const running = ref(false)
const shown = ref(null)
const board = ref([])

let game = null
let explorer = null
let detachInput = null

useHead({ title: `${texts.exploreArea} – ${texts.title}` })

// Geraten werden die schon eingeführten Tasten, vor der ersten Mission die Tasten von Mission 1
function quizKeys() {
  const { curriculum, mechanics } = game.content
  const taught = Object.values(curriculum.levels).flatMap((level) => level.keyGroups.flat())
  const known = taught.filter((char) => isIntroduced(game.save.learner, char))
  return known.length >= MIN_QUIZ_KEYS ? known : curriculum.levels[mechanics.stages[0].levels.find((level) => level.curriculum).curriculum].keyGroups.flat()
}

function onDown(input) {
  // Escape gehört der Zurück-Taste der Seite
  if (input.kind === 'control' && input.action === 'pause') return
  focusArea()
  explorer.keyDown(input)
  shown.value = explorer.view()
}

useBackKey(() => navigateTo('/'))

// JAWS reicht Tasten nur durch, solange der Fokus auf der Spielfläche steht
const focusArea = () => { if (running.value) area.value?.focus() }

async function begin() {
  game.unlock()
  const { world } = game.content.mechanics.stages[0]
  explorer = createExplorer({ world, story: game.story, audio: game.audio, voice: game.voice, rng: Math.random, quizKeys })
  running.value = true
  // Am Dokument, damit die Tasten auch ankommen, wenn der Fokus die Spielfläche verlassen hat
  detachInput = attachInput(document, game.layout, { onDown, onUp: () => {} })
  await nextTick()
  area.value.focus()
  explorer.start()
  shown.value = explorer.view()
}

// Tastatur mit dem Tonnamen jeder Taste in der gewählten Tonbelegung
function drawBoard() {
  const { tuning } = game.sound
  const toneMap = tuning.maps[game.save.settings.toneMap] ?? tuning.maps[tuning.defaultMap]
  board.value = game.layout.rows.map((row) => ({
    id: row.id,
    indent: `${ROW_INDENT[row.id] * 3.9}rem`,
    keys: row.keys.map(([, char]) => {
      const midi = midiOfKey(game.layout.keyByChar(char), toneMap)
      return {
        char,
        label: char === 'ß' ? char : char.toUpperCase(),
        note: `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`,
        anchor: game.layout.anchors.includes(char),
      }
    }),
  }))
}

const quiz = computed(() => shown.value?.quiz ?? null)
const mode = computed(() => {
  if (!quiz.value) return shown.value?.speaksLetters === false ? 'Freies Spiel, nur Töne' : 'Freies Spiel, Töne mit Buchstaben'
  return `Ratespiel: ${quiz.value.right} von ${quiz.value.total} beim ersten Versuch`
})

onMounted(async () => {
  game = useGame()
  drawBoard()
  window.addEventListener('focus', focusArea)
  if (game.audio || canPlaySound()) return begin()
  await nextTick()
  startButton.value.$el.focus()
})

onBeforeUnmount(() => {
  window.removeEventListener('focus', focusArea)
  detachInput?.()
  explorer?.stop()
})
</script>

<template>
  <UContainer as="main" class="max-w-5xl space-y-6 py-8">
    <h1>{{ texts.exploreArea }}</h1>

    <div v-if="!running" class="flex flex-wrap gap-3">
      <UButton ref="startButton" size="xl" @click="begin">Tonlabor starten</UButton>
      <UButton to="/" size="xl" color="neutral" variant="outline" aria-keyshortcuts="Escape">Zurück zum Hauptmenü (Escape)</UButton>
    </div>

    <div v-show="running" ref="area" class="play-area" role="application" tabindex="0" :aria-label="texts.exploreArea" />

    <aside v-if="running" class="parents" aria-hidden="true">
      <h2>Anzeige für Eltern</h2>
      <p class="mode">{{ mode }}</p>
      <p v-if="quiz">
        Gesucht:
        <strong>{{ quiz.target ? quiz.target.toUpperCase() : '–' }}</strong>
        <span v-if="quiz.wrong">, Fehlgriffe: {{ quiz.wrong }}</span>
      </p>

      <div class="keyboard">
        <div v-for="row in board" :key="row.id" class="key-row" :style="{ paddingLeft: row.indent }">
          <div
            v-for="key in row.keys"
            :key="key.char"
            class="key"
            :class="{ anchor: key.anchor, pressed: key.char === shown?.lastChar, target: key.char === quiz?.target }"
          >
            <span class="key-char">{{ key.label }}</span>
            <span class="key-note">{{ key.note }}</span>
          </div>
        </div>
      </div>
      <p class="legend">
        Je Taste: Buchstabe und Ton.
        <span class="swatch pressed">zuletzt gedrückt</span>
        <span class="swatch target">im Ratespiel gesucht</span>
      </p>

      <table class="controls">
        <tbody>
          <tr><th>Buchstabentaste</th><td>Ton und Buchstabe anhören</td></tr>
          <tr><th>Leertaste</th><td>Ansage wechseln: Buchstabe mit Finger, nur Buchstabe, nur Ton</td></tr>
          <tr><th>Enter</th><td>Ratespiel starten oder beenden</td></tr>
          <tr><th>Rücktaste</th><td>letzten Ton nochmal</td></tr>
          <tr><th>Tab</th><td>Bedienung ansagen</td></tr>
          <tr><th>Escape</th><td>zurück ins Menü</td></tr>
        </tbody>
      </table>
    </aside>

    <p v-if="!running"><UButton to="/" color="neutral" variant="outline">Zum Hauptmenü</UButton></p>
  </UContainer>
</template>

<style scoped>
.parents { margin-top: 3rem; padding-top: 1.5rem; border-top: 2px solid var(--line); overflow-x: auto; }
.mode { font-size: 1.2rem; }
.keyboard { margin: 1rem 0 0.5rem; min-width: 52rem; }
.key-row { display: flex; gap: 0.3rem; margin-bottom: 0.3rem; }
.key {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 3.6rem;
  height: 3.6rem;
  border: 2px solid var(--line);
  border-radius: 0.35rem;
}
.key-char { font-weight: bold; }
.key-note { font-size: 0.75rem; color: var(--muted); }
.key.anchor { border-bottom: 5px solid var(--text); }
.key.pressed, .swatch.pressed { background: var(--good); border-color: var(--text); }
.key.target, .swatch.target { outline: 3px dashed var(--accent); outline-offset: -5px; }
.key.pressed .key-note { color: var(--text); }
.legend { font-size: 0.85rem; }
.swatch { display: inline-block; padding: 0 0.5rem; margin-left: 0.6rem; border-radius: 0.25rem; }
.controls { border-collapse: collapse; margin-top: 1rem; }
.controls th, .controls td { text-align: left; padding: 0.15rem 1.5rem 0.15rem 0; font-weight: normal; }
.controls th { color: var(--muted); }
</style>
