<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { clipRequests } from '~/core/clipRequest.js'
import curriculum from '~/data/curriculum.json'
import layout from '~/data/layout.json'
import mechanics from '~/data/mechanics.json'
import texts from '~/data/story.json'
import built from '~/data/voice.json'
import builtDates from '~/data/voiceDates.json'
import config from '~~/scripts/voice.config.json'

useHead({ title: `Sprachclips – ${texts.title}` })

const ALL = 'all'
const STATES = { current: 'aktuell', stale: 'veraltet', missing: 'fehlt' }
const MOOD_COLORS = { urgent: 'error', uneasy: 'info', taunt: 'warning' }
const columns = [
  { id: 'play', header: 'Abspielen' },
  { accessorKey: 'speaker', header: 'Stimme' },
  { accessorKey: 'mood', header: 'Stimmung' },
  { accessorKey: 'text', header: 'Text' },
  { accessorKey: 'state', header: 'Stand' },
  { accessorKey: 'changed', header: 'Gebaut' },
]

const heading = ref(null)
const search = ref('')
const speaker = ref(ALL)
const mood = ref(ALL)
const state = ref(ALL)
const build = ref(ALL)
const playingKey = ref(null)
let audio = null

useBackKey(() => navigateTo('/sounds'))
onMounted(() => heading.value.focus())
onBeforeUnmount(stop)

const stateOf = (clip) => (!(clip.key in built.clips) ? 'missing' : built.clips[clip.key] === clip.source ? 'current' : 'stale')
const dates = builtDates.clips
// Ein Baulauf ist ein Aufruf von npm run voice; neu ist, was im letzten entstand
const runs = [...new Set(Object.values(dates).map((entry) => entry.changed))].sort().reverse()
const lastBuild = runs[0]
const clips = clipRequests({ texts, curriculum, mechanics, layout }, config).map((clip) => ({
  ...clip,
  state: stateOf(clip),
  changed: dates[clip.key]?.changed,
  isNew: dates[clip.key]?.changed === lastBuild,
}))
const time = (stamp) => {
  if (!stamp) return '–'
  const [date, clock] = stamp.split('T')
  return [date.split('-').reverse().join('.'), clock].filter(Boolean).join(', ')
}

const options = (label, values, name = (value) => value) => [
  { value: ALL, label },
  ...[...new Set(values)].map((value) => ({ value, label: name(value) })),
]
const speakers = options('Alle Stimmen', clips.map((clip) => clip.speaker))
const moods = options('Alle Stimmungen', clips.map((clip) => clip.mood ?? 'none'), (value) => (value === 'none' ? 'ohne' : value))
const states = options('Jeder Stand', Object.keys(STATES), (value) => STATES[value])
const countOf = (run) => clips.filter((clip) => clip.changed === run).length
const builds = options('Jeder Baulauf', runs, (run) => `${time(run)} (${countOf(run)} Clips)`)

const shown = computed(() => {
  const wanted = search.value.trim().toLowerCase()
  return clips.filter((clip) =>
    (speaker.value === ALL || clip.speaker === speaker.value)
    && (mood.value === ALL || (clip.mood ?? 'none') === mood.value)
    && (state.value === ALL || clip.state === state.value)
    && (build.value === ALL || clip.changed === build.value)
    && (!wanted || `${clip.text} ${clip.say} ${clip.key}`.toLowerCase().includes(wanted)))
})

function stop() {
  audio?.pause()
  audio = null
  playingKey.value = null
}

// Ein Klick auf den laufenden Clip hält ihn an, jeder andere Klick ersetzt ihn
function toggle(clip) {
  const wasPlaying = playingKey.value === clip.key
  stop()
  if (wasPlaying) return
  audio = new Audio(`${useRuntimeConfig().app.baseURL}voice/${clip.key}.mp3`)
  audio.onended = stop
  audio.onerror = stop
  playingKey.value = clip.key
  audio.play().catch(stop)
}
</script>

<template>
  <UContainer as="main" class="max-w-7xl space-y-6 py-8">
    <h1 ref="heading" tabindex="-1">Sprachclips</h1>
    <p>
      Alle aufgenommenen Texte zum Prüfen: was das Spiel sagt, was der Sprachdienst dafür bekommt, in welcher
      Stimmung und wann der Clip zuletzt gebaut wurde. Neu ist, was aus dem letzten Baulauf stammt. Modell: {{ config.model }}.
    </p>
    <p><UButton to="/sounds" color="neutral" variant="outline" aria-keyshortcuts="Escape">Zurück zu den Klängen (Escape)</UButton></p>

    <div class="flex flex-wrap items-end gap-3">
      <UFormField label="Suche in Text und Dateiname">
        <UInput v-model="search" type="search" class="w-72" />
      </UFormField>
      <UFormField label="Stimme"><USelect v-model="speaker" :items="speakers" class="w-44" /></UFormField>
      <UFormField label="Stimmung"><USelect v-model="mood" :items="moods" class="w-44" /></UFormField>
      <UFormField label="Stand"><USelect v-model="state" :items="states" class="w-44" /></UFormField>
      <UFormField label="Baulauf"><USelect v-model="build" :items="builds" class="w-64" /></UFormField>
    </div>
    <p role="status">{{ shown.length }} von {{ clips.length }} Clips</p>

    <UTable :data="shown" :columns="columns" :get-row-id="(clip) => clip.key" sticky class="max-h-[70vh]">
      <template #play-cell="{ row }">
        <UButton
          square
          size="sm"
          color="neutral"
          variant="outline"
          class="rounded-full"
          :disabled="row.original.state === 'missing'"
          :aria-label="`${playingKey === row.original.key ? 'Anhalten' : 'Abspielen'}: ${row.original.text}`"
          :aria-pressed="playingKey === row.original.key"
          @click="toggle(row.original)"
        >
          <svg viewBox="0 0 16 16" class="size-4" fill="currentColor" aria-hidden="true">
            <rect v-if="playingKey === row.original.key" x="3.5" y="3.5" width="9" height="9" rx="1" />
            <path v-else d="M5 2.8v10.4a.6.6 0 0 0 .92.5l8-5.2a.6.6 0 0 0 0-1l-8-5.2a.6.6 0 0 0-.92.5z" />
          </svg>
        </UButton>
      </template>
      <template #mood-cell="{ row }">
        <UBadge v-if="row.original.mood" :color="MOOD_COLORS[row.original.mood] ?? 'neutral'" variant="subtle">{{ row.original.mood }}</UBadge>
      </template>
      <template #text-cell="{ row }">
        <div class="min-w-96 space-y-0.5 whitespace-normal">
          <p class="text-highlighted">{{ row.original.text }}</p>
          <p v-if="row.original.say !== row.original.text" class="text-sm text-dimmed">Gelesen als: {{ row.original.say }}</p>
          <p v-if="row.original.context" class="text-sm text-dimmed">Davor: {{ row.original.context[0] }}</p>
          <p v-if="row.original.context" class="text-sm text-dimmed">Danach: {{ row.original.context[1] }}</p>
          <p class="font-mono text-xs text-dimmed">{{ row.original.key }}.mp3</p>
        </div>
      </template>
      <template #state-cell="{ row }">
        <div class="flex gap-1">
          <UBadge :color="row.original.state === 'current' ? 'success' : 'warning'" variant="subtle">{{ STATES[row.original.state] }}</UBadge>
          <UBadge v-if="row.original.isNew" color="info" variant="subtle">neu</UBadge>
        </div>
      </template>
      <template #changed-cell="{ row }">{{ time(row.original.changed) }}</template>
      <template #empty>Kein Clip passt zu Suche und Filtern.</template>
    </UTable>
  </UContainer>
</template>
