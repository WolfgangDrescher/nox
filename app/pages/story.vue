<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { clipKey } from '~/core/clips.js'
import { allLevels } from '~/core/planner.js'
import mechanics from '~/data/mechanics.json'
import texts from '~/data/story.json'
import built from '~/data/voice.json'

useHead({ title: `Die Geschichte – ${texts.title}` })

const PARTS = [
  { id: 'before', label: 'Vor dem Einsatz' },
  { id: 'finale', label: 'Vor dem Schlusskampf' },
  { id: 'after', label: 'Danach' },
]

const SPEAKERS = { erebos: 'Erebos' }

const line = (entry) => (typeof entry === 'string' ? { text: entry, voice: null } : { voice: null, ...entry })
// Die ganze Erzählung in Spielreihenfolge, jede Zeile mit ihrer Nummer zum Vorlesen am Stück
const lines = []
const chapters = allLevels(mechanics).map((level) => ({
  id: level.id,
  name: texts.levels[level.id].name,
  parts: PARTS.map((part) => ({
    ...part,
    lines: texts.levels[level.id][part.id].map((entry) => {
      const told = { ...line(entry), index: lines.length }
      told.hasClip = clipKey(told.voice, told.text) in built.clips
      lines.push(told)
      return told
    }),
  })).filter((part) => part.lines.length),
}))
const missing = lines.filter((told) => !told.hasClip).length

const heading = ref(null)
const game = shallowRef(null)
const playing = ref(null)
let reading = 0

useBackKey(() => navigateTo('/sounds'))
onMounted(() => {
  game.value = useGame()
  heading.value.focus()
})
onBeforeUnmount(stop)

function stop() {
  reading += 1
  playing.value = null
  game.value?.voice.cancel()
}

// Liest ab einer Zeile bis zum Ende des Kapitels oder der ganzen Geschichte
async function read(from, until) {
  stop()
  game.value.unlock()
  const run = reading
  for (let index = from; index < until && run === reading; index++) {
    playing.value = index
    await nextTick()
    document.getElementById(`line-${index}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    const { text, voice } = lines[index]
    const reason = await game.value.voice.speak(text, game.value.story.voiceOf(voice))
    if (reason !== 'end') return
  }
  if (run === reading) playing.value = null
}

const readChapter = (chapter) => {
  const all = chapter.parts.flatMap((part) => part.lines)
  read(all[0].index, all.at(-1).index + 1)
}
</script>

<template>
  <UContainer as="main" class="max-w-3xl space-y-6 py-8">
    <h1 ref="heading" tabindex="-1">Die Geschichte</h1>
    <p>
      Alles, was Nox und Erebos vor, in und nach den Missionen erzählen, in der Reihenfolge des Spiels. Zum Lesen und
      zum Anhören, ohne eine Taste zu tippen.
    </p>
    <p v-if="missing">
      {{ missing }} von {{ lines.length }} Zeilen haben noch keinen Clip. Dort liest die Stimme des Geräts.
    </p>
    <div class="flex flex-wrap gap-3">
      <UButton :disabled="!game" @click="read(0, lines.length)">Ganze Geschichte vorlesen</UButton>
      <UButton color="neutral" variant="outline" :disabled="playing === null" @click="stop">Anhalten</UButton>
      <UButton to="/sounds" color="neutral" variant="outline" aria-keyshortcuts="Escape">Zurück zu den Klängen (Escape)</UButton>
    </div>

    <section v-for="chapter in chapters" :key="chapter.id" class="space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2>{{ chapter.name }}</h2>
        <UButton size="sm" color="neutral" variant="outline" :disabled="!game" @click="readChapter(chapter)">
          Vorlesen: {{ chapter.name }}
        </UButton>
      </div>
      <div v-for="part in chapter.parts" :key="part.id" class="space-y-2">
        <h3 class="text-sm text-dimmed">{{ part.label }}</h3>
        <p
          v-for="told in part.lines"
          :id="`line-${told.index}`"
          :key="told.index"
          class="rounded-md border-l-4 py-1 pl-3"
          :class="[told.voice ? 'border-warning' : 'border-default', playing === told.index ? 'bg-elevated' : '']"
          :aria-current="playing === told.index ? 'true' : undefined"
        >
          <strong>{{ SPEAKERS[told.voice] ?? 'Nox' }}:</strong>
          {{ told.text }}
          <UBadge v-if="told.mood" color="neutral" variant="subtle">{{ told.mood }}</UBadge>
          <UBadge v-if="!told.hasClip" color="warning" variant="subtle">ohne Clip</UBadge>
        </p>
      </div>
    </section>
  </UContainer>
</template>
