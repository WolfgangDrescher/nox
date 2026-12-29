<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import texts from '~/data/story.json'
import { allLevels, availableLevels, recommendedLevel } from '~/core/planner.js'

useHead({ title: `Hauptmenü – ${texts.title}` })

const game = shallowRef(null)
const startButton = ref(null)
const hasVoice = ref(true)
const { canInstall, install } = useInstall()

const menu = computed(() => {
  const current = game.value
  if (!current) return null
  void current.revision.value
  const { content, save, story } = current
  const open = availableLevels(content, save).map((level) => level.id)
  const recommended = recommendedLevel(content, save)
  return {
    recommended,
    startLabel: `${save.flags.checked ? 'Weiterspielen' : 'Spiel starten'}: ${story.level(recommended).name}`,
    echoHeard: save.flags.echoHeard,
    levels: allLevels(content.mechanics).map((level) => ({
      id: level.id,
      name: story.level(level.id).name,
      // Im Dev-Modus sind alle Missionen offen, um direkt hineinzuspringen
      open: import.meta.dev || open.includes(level.id),
      record: save.records[level.id],
    })),
  }
})

const saveProblem = computed(() => game.value?.saveProblem.value)
const checkVoices = () => { hasVoice.value = game.value.voice.germanVoices().length > 0 }

function play(levelId) {
  game.value.unlock()
  navigateTo({ path: '/game', query: { mission: levelId } })
}

onMounted(() => {
  game.value = useGame()
  checkVoices()
  window.speechSynthesis?.addEventListener('voiceschanged', checkVoices)
  startButton.value.$el.focus()
})
onBeforeUnmount(() => window.speechSynthesis?.removeEventListener('voiceschanged', checkVoices))
</script>

<template>
  <UContainer as="main" class="max-w-5xl space-y-6 py-8">
    <header>
      <h1>{{ texts.title }}</h1>
      <p class="text-muted">{{ texts.tagline }}</p>
    </header>

    <div id="start-notes" class="space-y-3">
      <UAlert
        v-if="!hasVoice"
        color="warning"
        variant="subtle"
        title="Achtung: Auf diesem Gerät wurde keine deutsche Stimme gefunden. Ohne sie bleibt das Spiel stumm."
        description="Bitte in den Windows-Einstellungen unter Zeit und Sprache eine deutsche Sprachausgabe installieren."
      />
      <UAlert
        v-if="menu?.echoHeard"
        color="warning"
        variant="subtle"
        title="Hinweis für Erwachsene: Der Bildschirmleser spricht im Spiel noch jede Taste mit."
        description="Unter Hilfe für Eltern steht, wie man das abstellt."
      />
      <UAlert
        v-if="saveProblem === 'corrupt'"
        color="warning"
        variant="subtle"
        title="Der gespeicherte Spielstand war nicht lesbar. Das Spiel beginnt mit einem neuen."
        description="Die alten Daten sind nicht gelöscht: Sie stecken im neuen Spielstand und lassen sich in den Einstellungen als Datei speichern."
      />
      <UAlert
        v-if="saveProblem === 'unavailable'"
        color="warning"
        variant="subtle"
        title="Dieser Browser speichert gerade keinen Spielstand. Fortschritt geht beim Schließen verloren."
      />
    </div>

    <UButton ref="startButton" size="xl" aria-describedby="start-notes" @click="play(menu.recommended)">
      {{ menu?.startLabel ?? 'Spiel starten' }}
    </UButton>

    <section v-if="menu" class="space-y-3">
      <h2>Missionen</h2>
      <ul class="space-y-2">
        <li v-for="level in menu.levels" :key="level.id">
          <UButton v-if="level.open" color="neutral" variant="subtle" @click="play(level.id)">
            {{ level.name }}{{ level.record ? `, Rekord ${level.record.score}, Wertung ${level.record.grade}` : '' }}
          </UButton>
          <span v-else class="text-dimmed">Gesperrt: {{ level.name }}</span>
        </li>
      </ul>
    </section>

    <section class="space-y-3">
      <h2>Mehr</h2>
      <ul class="space-y-2">
        <li><UButton to="/keys" color="neutral" variant="outline">Tonlabor: Tasten anhören und ausprobieren</UButton></li>
        <li><UButton to="/sounds" color="neutral" variant="outline">Klänge: alle Geräusche des Spiels anhören</UButton></li>
        <li><UButton to="/stats" color="neutral" variant="outline">Statistik</UButton></li>
        <li><UButton to="/settings" color="neutral" variant="outline">Einstellungen</UButton></li>
        <li><UButton to="/help" color="neutral" variant="outline">Hilfe für Eltern</UButton></li>
        <li v-if="canInstall"><UButton color="neutral" variant="outline" @click="install">Als App installieren</UButton></li>
      </ul>
    </section>

    <ParentDisplay />
  </UContainer>
</template>
