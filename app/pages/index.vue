<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import texts from '~/data/story.json'
import sound from '~/data/sound.json'
import { allLevels, lockOf, recommendedLevel } from '~/core/planner.js'

useHead({ title: `Hauptmenü – ${texts.title}` })

const game = shallowRef(null)
const route = useRoute()
const startButton = ref(null)
const hasVoice = ref(true)
const lockNote = ref('')
const { canInstall, install } = useInstall()

const menu = computed(() => {
  const current = game.value
  if (!current) return null
  void current.revision.value
  const { content, save, story } = current
  const recommended = recommendedLevel(content, save)
  const letters = (chars) => chars.map((char) => char.toUpperCase()).join(', ')
  // Als Auftrag formuliert: was zu tun ist, damit sich das Level öffnet
  const lockText = (lock) => (lock.requires
    ? `Spiele ${story.level(lock.requires).name} bis zum Ende, dann öffnet sie sich.`
    : `Diese Tasten sitzen noch nicht sicher: ${letters(lock.keys)}. Spiele ${story.level(lock.practice).name} weiter, dann öffnet sie sich.`)
  return {
    recommended,
    startLabel: `${save.flags.checked ? 'Weiterspielen' : 'Spiel starten'}: ${story.level(recommended).name}`,
    echoHeard: save.flags.echoHeard,
    rank: story.rank(save.xp),
    scrap: save.scrap,
    levels: allLevels(content.mechanics).map((level) => {
      // Im Dev-Modus sind alle Missionen offen, um direkt hineinzuspringen; ?locks zeigt die Sperren trotzdem
      const lock = import.meta.dev && !('locks' in route.query) ? null : lockOf(content, save, level)
      return {
        id: level.id,
        name: story.level(level.id).name,
        lock: lock && lockText(lock),
        isNew: Boolean(level.requires) && !save.progress.started[level.id],
        record: save.records[level.id],
      }
    }),
  }
})

const saveProblem = computed(() => game.value?.saveProblem.value)
const checkVoices = () => { hasVoice.value = game.value.voice.germanVoices().length > 0 }

function play(levelId) {
  game.value.unlock()
  navigateTo({ path: '/game', query: { mission: levelId } })
}

// Ein gesperrtes Level startet nicht: Es klingt verschlossen und sagt noch einmal, was es öffnet
function knock(level) {
  game.value.unlock()
  game.value.audio.sfx('lock')
  lockNote.value = ''
  nextTick(() => { lockNote.value = `${level.name} ist noch gesperrt. ${level.lock}` })
}

// Musik braucht einen ersten Tastendruck oder Klick auf der Seite, vorher erlaubt der Browser keinen Klang
function startMusic() {
  const current = game.value
  if (!current.save.settings.musicVolume) return
  current.unlock()
  const arrangement = current.save.workshop.active.includes('fullMusic') ? 'full' : 'base'
  current.audio.startMusic('menu', sound.music.menu.arrangements[arrangement])
}
const stopMusic = () => game.value?.audio?.stopMusic()
const startMusicOnce = () => {
  document.removeEventListener('keydown', startMusicOnce)
  document.removeEventListener('pointerdown', startMusicOnce)
  startMusic()
}

onMounted(() => {
  game.value = useGame()
  checkVoices()
  window.speechSynthesis?.addEventListener('voiceschanged', checkVoices)
  startButton.value.$el.focus()
  if (canPlaySound()) startMusic()
  else {
    document.addEventListener('keydown', startMusicOnce)
    document.addEventListener('pointerdown', startMusicOnce)
  }
})
onBeforeUnmount(() => {
  window.speechSynthesis?.removeEventListener('voiceschanged', checkVoices)
  document.removeEventListener('keydown', startMusicOnce)
  document.removeEventListener('pointerdown', startMusicOnce)
  stopMusic()
})
</script>

<template>
  <UContainer as="main" class="max-w-5xl space-y-6 py-8">
    <header>
      <h1>{{ texts.title }}</h1>
      <p class="text-muted">{{ texts.tagline }}</p>
      <p v-if="menu">Rang: {{ menu.rank }}. Schrott: {{ menu.scrap }} Kilo.</p>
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
          <UButton v-if="!level.lock" color="neutral" variant="subtle" @click="play(level.id)">
            {{ level.name }}{{ level.isNew ? ', neu' : '' }}{{ level.record ? `, Rekord ${level.record.score}, Wertung ${level.record.grade}` : '' }}
          </UButton>
          <UButton v-else color="neutral" variant="ghost" aria-disabled="true" @click="knock(level)">
            {{ level.name }}, gesperrt. {{ level.lock }}
          </UButton>
        </li>
      </ul>
      <p role="status" class="text-muted">{{ lockNote }}</p>
    </section>

    <section class="space-y-3">
      <h2>Mehr</h2>
      <ul class="space-y-2">
        <li><UButton to="/workshop" color="neutral" variant="outline">Werkstatt: aus Schrott neue Klänge bauen</UButton></li>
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
