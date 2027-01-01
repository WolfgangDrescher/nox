<script setup>
import { computed, onMounted, ref, shallowRef } from 'vue'
import { allLevels, availableLevels } from '~/core/planner.js'
import { summarize } from '~/core/stats.js'
import texts from '~/data/story.json'

useHead({ title: `Statistik – ${texts.title}` })

const heading = ref(null)
useBackKey(() => navigateTo('/'))
const game = shallowRef(null)
onMounted(() => {
  game.value = useGame()
  heading.value.focus()
})

const percent = (share) => (share === null ? '–' : `${Math.round(share * 100)} %`)
const milliseconds = (value) => (value === null ? '–' : `${Math.round(value)} ms`)
const keyName = (char) => (char === 'ß' ? char : char.toUpperCase())
const day = (date) => new Date(`${date}T12:00:00`).toLocaleDateString('de-DE')
const weekday = (date) => new Date(`${date}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' })

function duration(seconds) {
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

const stats = computed(() => {
  const current = game.value
  if (!current) return null
  void current.revision.value
  const { save, layout, story, content } = current
  const summary = summarize(save, {
    levels: allLevels(content.mechanics).map((level) => ({ id: level.id, name: story.level(level.id).name })),
    chars: layout.rows.flatMap((row) => row.keys.map(([, char]) => char)),
    today: current.today(),
  })
  const open = availableLevels(content, save).map((level) => level.id)
  const status = (level) => (level.done ? 'abgeschlossen' : open.includes(level.id) ? 'offen' : 'gesperrt')
  return { ...summary, rank: story.rank(save.xp), scrap: save.scrap, levels: summary.levels.map((level) => ({ ...level, status: status(level) })) }
})

const figures = computed(() => {
  const s = stats.value
  return [
    ['Rang', s.rank],
    ['Schrott gesammelt', `${s.xp} Kilo`],
    ['Schrott im Lager', `${s.scrap} Kilo`],
    ['Spielzeit gesamt', duration(s.playSeconds)],
    ['Spieltage', s.daysPlayed],
    ['Tage in Folge', s.streak],
    ['Abgeschlossene Durchgänge', s.runs],
    ['Trefferquote', percent(s.accuracy)],
    ['Richtige Anschläge', s.hits],
    ['Falsche Anschläge', s.errors],
    ['Ziele ohne Fehler', percent(s.cleanShare)],
    ['Anschläge pro Minute', s.strokesPerMinute ?? '–'],
    ['Reaktionszeit im Mittel', milliseconds(s.meanReactionMs)],
    ['Gelernte Tasten', s.keysKnown],
    ['Höchste Combo', `×${s.bestMultiplier}`],
    ['Schild zusammengebrochen', s.collapses],
  ]
})
</script>

<template>
  <UContainer as="main" class="max-w-5xl space-y-8 py-8">
    <h1 ref="heading" tabindex="-1">Statistik</h1>
    <p><UButton to="/" color="neutral" variant="outline" aria-keyshortcuts="Escape">Zurück zum Hauptmenü (Escape)</UButton></p>

    <template v-if="stats">
      <section class="space-y-3">
        <h2>Überblick</h2>
        <dl class="figures">
          <div v-for="[label, value] in figures" :key="label" class="figure">
            <dt>{{ label }}</dt>
            <dd>{{ value }}</dd>
          </div>
        </dl>
        <p class="text-dimmed">
          Anschläge, Trefferquote, Combo und Durchgänge zählen erst seit Einführung dieser Seite und nur für
          Durchgänge, die bis zum Ende gespielt wurden.
        </p>
      </section>

      <section class="space-y-3">
        <h2>Spielzeit der letzten 14 Tage</h2>
        <table>
          <thead>
            <tr><th scope="col">Tag</th><th scope="col">Spielzeit</th><th scope="col" aria-hidden="true"></th></tr>
          </thead>
          <tbody>
            <tr v-for="day in stats.days" :key="day.date">
              <th scope="row">{{ weekday(day.date) }}</th>
              <td>{{ day.seconds ? duration(day.seconds) : '–' }}</td>
              <td class="bar-cell" aria-hidden="true">
                <span class="bar" :style="{ width: `${stats.longestDaySeconds ? (day.seconds / stats.longestDaySeconds) * 100 : 0}%` }" />
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <section class="space-y-3">
        <h2>Tasten</h2>
        <p v-if="!stats.keys.length">Noch keine Taste gespielt.</p>
        <table v-else>
          <caption>Schwächste Taste zuerst</caption>
          <thead>
            <tr><th scope="col">Taste</th><th scope="col">Trefferquote</th><th scope="col">Reaktionszeit</th><th scope="col">Anschläge</th></tr>
          </thead>
          <tbody>
            <tr v-for="key in stats.keys" :key="key.char">
              <th scope="row">{{ keyName(key.char) }}</th>
              <td>{{ percent(key.accuracy) }}</td>
              <td>{{ milliseconds(key.reactionMs) }}</td>
              <td>{{ key.samples }}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section class="space-y-3">
        <h2>Übergänge zwischen zwei Tasten</h2>
        <p v-if="!stats.slowestPairs.length">Noch zu wenig gespielt.</p>
        <div v-else class="grid gap-8 sm:grid-cols-2">
          <table v-for="[caption, pairs] in [['Langsamste', stats.slowestPairs], ['Schnellste', stats.fastestPairs]]" :key="caption">
            <caption>{{ caption }}</caption>
            <thead>
              <tr><th scope="col">Von, nach</th><th scope="col">Dauer</th><th scope="col">Gespielt</th></tr>
            </thead>
            <tbody>
              <tr v-for="pair in pairs" :key="pair.from + pair.to">
                <th scope="row">{{ keyName(pair.from) }}, {{ keyName(pair.to) }}</th>
                <td>{{ milliseconds(pair.intervalMs) }}</td>
                <td>{{ pair.samples }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="space-y-3">
        <h2>Missionen</h2>
        <table>
          <thead>
            <tr><th scope="col">Mission</th><th scope="col">Stand</th><th scope="col">Rekord</th><th scope="col">Wertung</th><th scope="col">Rekord vom</th><th scope="col">Durchgänge</th></tr>
          </thead>
          <tbody>
            <tr v-for="level in stats.levels" :key="level.id">
              <th scope="row">{{ level.name }}</th>
              <td>{{ level.status }}</td>
              <td>{{ level.record?.score ?? '–' }}</td>
              <td>{{ level.record?.grade ?? '–' }}</td>
              <td>{{ level.record ? day(level.record.date) : '–' }}</td>
              <td>{{ level.runs }}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section class="space-y-3">
        <h2>Letzte Durchgänge</h2>
        <p v-if="!stats.recentRuns.length">Noch kein Durchgang gezählt.</p>
        <table v-else>
          <thead>
            <tr><th scope="col">Datum</th><th scope="col">Mission</th><th scope="col">Punkte</th><th scope="col">Wertung</th><th scope="col">Trefferquote</th></tr>
          </thead>
          <tbody>
            <tr v-for="(run, index) in stats.recentRuns" :key="index">
              <td>{{ day(run.date) }}</td>
              <td>{{ run.name }}</td>
              <td>{{ run.score }}</td>
              <td>{{ run.grade }}</td>
              <td>{{ percent(run.accuracy) }}</td>
            </tr>
          </tbody>
        </table>
      </section>
    </template>
  </UContainer>
</template>

<style scoped>
.figures { display: grid; grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr)); gap: 0.75rem; }
.figure { border: 1px solid var(--line); border-radius: 0.5rem; padding: 0.6rem 0.8rem; }
.figure dt { color: var(--ui-text-dimmed); font-size: 0.85rem; }
.figure dd { font-size: 1.4rem; font-weight: 600; }
table { border-collapse: collapse; }
caption { text-align: left; color: var(--ui-text-dimmed); padding-bottom: 0.3rem; }
th, td { text-align: left; font-weight: normal; padding: 0.25rem 1.25rem 0.25rem 0; border-bottom: 1px solid var(--line); }
thead th { color: var(--ui-text-dimmed); }
.bar-cell { width: 16rem; }
.bar { display: block; height: 0.7rem; border-radius: 0.2rem; background: var(--ui-primary); }
</style>
