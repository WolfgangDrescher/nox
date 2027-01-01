<script setup>
import { computed, onMounted, shallowRef } from 'vue'
import { allLevels, availableLevels } from '~/core/planner.js'

const props = defineProps({
  live: { type: Object, default: null },
})

const game = shallowRef(null)
onMounted(() => { game.value = useGame() })

const ROW_INDENT = { digits: 0, upper: 1.5, home: 1.8, lower: 1.3 }

function confidence(stats) {
  if (!stats?.samples) return 'unused'
  if (stats.accuracy < 0.7) return 'weak'
  return stats.accuracy < 0.88 ? 'fair' : 'good'
}

const board = computed(() => {
  const current = game.value
  if (!current) return null
  // Der Spielstand ist nicht reaktiv: Speicherzähler und Live-Zustand lösen das Neulesen aus
  void current.revision.value
  void props.live
  const { save, layout, story, content } = current

  const rows = layout.rows.map((row) => ({
    id: row.id,
    indent: `${ROW_INDENT[row.id] * 3.9}rem`,
    keys: row.keys.map(([, char]) => {
      const stats = save.learner.keys[char]
      return {
        char,
        label: char === 'ß' ? char : char.toUpperCase(),
        confidence: confidence(stats),
        accuracy: stats?.samples ? `${Math.round(stats.accuracy * 100)} %` : '',
        reaction: stats?.reactionMs ? `${Math.round(stats.reactionMs)} ms` : '',
        anchor: layout.anchors.includes(char),
      }
    }),
  }))

  const open = availableLevels(content, save).map((level) => level.id)
  const levels = allLevels(content.mechanics).map((level) => ({
    id: level.id,
    name: story.level(level.id).name,
    status: save.progress.done[level.id] ? 'abgeschlossen' : open.includes(level.id) ? 'offen' : 'gesperrt',
    record: save.records[level.id],
  }))

  const playtime = Object.entries(save.playtime)
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 7)
    .map(([date, seconds]) => ({ date, minutes: Math.max(1, Math.round(seconds / 60)) }))

  return { rows, levels, playtime, rank: story.rank(save.xp), xp: save.xp }
})

const run = computed(() => props.live?.run ?? null)
const targets = computed(() => {
  const current = run.value
  if (!current) return []
  const list = current.enemies.length ? current.enemies : [{ text: current.text, position: current.position, distance: null }]
  return list.map((target) => ({
    typed: target.text.slice(0, target.position),
    upcoming: target.text.slice(target.position),
    distance: target.distance,
  }))
})
// Finger für die nächste verlangte Taste, zum Mitschauen und Korrigieren
const finger = computed(() => {
  const char = targets.value[0]?.upcoming[0]
  return char && game.value ? game.value.story.fingerOf(char).replace('.', '') : null
})
</script>

<template>
  <aside v-if="board" class="parents" aria-hidden="true">
    <h2>Anzeige für Eltern</h2>

    <div v-if="run" class="live">
      <div class="live-word">
        <span class="label">Aktuell</span>
        <span v-for="(target, index) in targets" :key="index" class="target">
          <span class="word"><span class="typed">{{ target.typed }}</span>{{ target.upcoming }}</span>
          <span v-if="target.distance !== null" class="distance">Abstand {{ target.distance }} %</span>
        </span>
      </div>
      <div><span class="label">Finger</span> {{ finger ?? '–' }}</div>
      <div>
        <span class="label">Gedrückt</span>
        <span :class="run.pressedCorrect ? 'right' : 'wrong'">
          {{ run.pressed || '–' }} {{ run.pressed ? (run.pressedCorrect ? '(richtig)' : '(falsch)') : '' }}
        </span>
      </div>
      <div><span class="label">Combo</span> ×{{ run.multiplier }}</div>
      <div>
        <span class="label">Schild</span>
        <UProgress :model-value="run.shield" class="inline-block w-48 align-middle" />
        {{ run.shield }} %{{ run.needsRestart ? ' (zusammengebrochen)' : '' }}
      </div>
      <div><span class="label">Punkte</span> {{ run.score }}</div>
      <div><span class="label">Impuls</span> {{ run.charged ? 'geladen (Leertaste)' : 'lädt' }}</div>
      <div><span class="label">Schwächste Tasten</span> {{ live.weakest.join(', ').toUpperCase() || '–' }}</div>
      <div><span class="label">Verzögerung der Stimme</span> {{ live.voiceLatencyMs === null ? '–' : `${live.voiceLatencyMs} ms` }}</div>
    </div>

    <div class="keyboard">
      <div v-for="row in board.rows" :key="row.id" class="key-row" :style="{ paddingLeft: row.indent }">
        <div v-for="key in row.keys" :key="key.char" class="key" :class="[key.confidence, { anchor: key.anchor }]">
          <span class="key-char">{{ key.label }}</span>
          <span class="key-number">{{ key.accuracy }}</span>
          <span class="key-number">{{ key.reaction }}</span>
        </div>
      </div>
      <p class="legend">
        Je Taste: Trefferquote und Reaktionszeit.
        <span class="swatch good">sicher</span>
        <span class="swatch fair">wackelig</span>
        <span class="swatch weak">schwach</span>
        <span class="swatch unused">noch nicht gespielt</span>
      </p>
    </div>

    <div class="columns">
      <div>
        <h3>Fortschritt</h3>
        <p>Rang: {{ board.rank }} ({{ board.xp }} Kilo Schrott gesammelt)</p>
        <table>
          <thead>
            <tr><th>Mission</th><th>Stand</th><th>Rekord</th><th>Wertung</th></tr>
          </thead>
          <tbody>
            <tr v-for="level in board.levels" :key="level.id">
              <td>{{ level.name }}</td>
              <td>{{ level.status }}</td>
              <td>{{ level.record?.score ?? '–' }}</td>
              <td>{{ level.record?.grade ?? '–' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div>
        <h3>Spielzeit pro Tag</h3>
        <p v-if="!board.playtime.length">Noch nicht gespielt.</p>
        <table v-else>
          <tbody>
            <tr v-for="day in board.playtime" :key="day.date">
              <td>{{ day.date }}</td>
              <td>{{ day.minutes }} min</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.parents { margin-top: 3rem; padding-top: 1.5rem; border-top: 2px solid var(--line); overflow-x: auto; }
.parents h2, .parents h3 { margin-bottom: 0.75rem; }
.live { display: grid; gap: 0.3rem; margin-bottom: 1.25rem; font-size: 1.1rem; }
.label { display: inline-block; min-width: 11rem; color: var(--muted); }
.word { font-family: ui-monospace, monospace; font-size: 2rem; letter-spacing: 0.15em; }
.typed { color: var(--good); text-decoration: underline; }
.live-word { display: flex; align-items: flex-start; height: 4.5rem; overflow: hidden; }
.target { display: inline-flex; flex-direction: column; flex: none; width: 15rem; }
.distance { font-size: 0.85rem; opacity: 0.8; }
.right { color: #7be0a3; }
.wrong { color: #ff9a86; font-weight: bold; }

.key-row { display: flex; gap: 0.3rem; margin-bottom: 0.3rem; }
.key {
  flex: none;
  width: 3.6rem;
  height: 3.9rem;
  box-sizing: border-box;
  display: grid;
  justify-items: center;
  align-content: center;
  border: 2px solid var(--line);
  border-radius: 0.35rem;
  line-height: 1.15;
}
.key-char { font-weight: bold; }
.key-number { font-size: 0.68rem; }
.key.anchor { border-bottom: 5px solid var(--text); }
.good { background: var(--good); }
.fair { background: var(--fair); }
.weak { background: var(--weak); }
.unused { background: var(--panel); color: var(--muted); }
.legend { font-size: 0.85rem; }
.swatch { display: inline-block; padding: 0 0.5rem; margin-left: 0.4rem; border-radius: 0.25rem; color: var(--text); }
.swatch.unused { border: 1px solid var(--line); }

.columns { display: flex; flex-wrap: wrap; gap: 2.5rem; margin-top: 1.5rem; }
table { border-collapse: collapse; }
th, td { text-align: left; padding: 0.2rem 1rem 0.2rem 0; border-bottom: 1px solid var(--line); }
</style>
