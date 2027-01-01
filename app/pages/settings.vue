<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import texts from '~/data/story.json'
import sound from '~/data/sound.json'
import mechanics from '~/data/mechanics.json'

useHead({ title: `Einstellungen – ${texts.title}` })

const heading = ref(null)
const voices = ref([])
const message = ref('')
const resetButton = ref(null)
const confirmInput = ref(null)
const isConfirmingReset = ref(false)
const confirmWord = ref('')
const RESET_WORD = 'löschen'
const toneMaps = Object.entries(sound.tuning.maps).map(([value, map]) => ({ value, label: map.label }))
const voiceSources = [
  { value: 'recorded', label: 'Aufgenommene Stimme, wo es Aufnahmen gibt' },
  { value: 'system', label: 'Immer die Stimme dieses Geräts' },
]
const referencePitches = sound.tuning.referencePitches.map((value) => ({ value, label: `${value} Hertz` }))
const voiceItems = computed(() => voices.value.map((voice) => ({ value: voice.id, label: voice.name })))
const settings = reactive({
  voiceURI: undefined,
  voiceSource: 'recorded',
  speechRate: 1.2,
  clipRate: 1,
  speechVolume: 1,
  soundVolume: 0.8,
  musicVolume: 0.5,
  referencePitch: sound.tuning.defaultReference,
  toneMap: sound.tuning.defaultMap,
  swapSides: false,
})

let game = null

function readSettings() {
  Object.assign(settings, game.save.settings)
  settings.referencePitch ??= sound.tuning.defaultReference
  settings.toneMap ??= sound.tuning.defaultMap
  settings.voiceSource ??= 'recorded'
  settings.voiceURI = game.voice.chosenVoice()?.voiceURI
}

const readVoices = () => {
  voices.value = game.voice.germanVoices().map((voice) => ({ id: voice.voiceURI, name: voice.name }))
  settings.voiceURI = game.voice.chosenVoice()?.voiceURI
}

function store() {
  Object.assign(game.save.settings, settings, { voiceURI: settings.voiceURI || null })
  game.applySettings()
  game.persist()
}

const playVoiceSample = () => game.voice.speak(texts.voiceSample)

function withAudio(play) {
  game.unlock()
  game.audio.setWorld(mechanics.stages[0].world)
  play(game.audio)
}

const playReference = () => withAudio((audio) => audio.keyTone('j'))
const HOME_ROW_STEP = 0.28
const playHomeRow = () => withAudio((audio) => {
  [...'asdfjklö'].forEach((char, index) => audio.keyTone(char, 'hit', index * HOME_ROW_STEP))
})
const playSides = () => withAudio((audio) => {
  audio.signal('left')
  setTimeout(() => audio.signal('right'), 1200)
})

function exportSave() {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([game.storage.exportText(game.save)], { type: 'application/json' }))
  link.download = `spielstand-${new Date().toISOString().slice(0, 10)}.json`
  link.click()
  URL.revokeObjectURL(link.href)
  message.value = 'Spielstand wurde als Datei gespeichert.'
}

async function importSave(event) {
  const [file] = event.target.files
  if (!file) return
  const input = event.target
  try {
    game.replaceSave(game.storage.importText(await file.text()))
    readSettings()
    message.value = 'Spielstand wurde geladen.'
  } catch {
    message.value = 'Diese Datei ist kein gültiger Spielstand. Es wurde nichts geändert.'
  }
  input.value = ''
}

async function askReset() {
  confirmWord.value = ''
  isConfirmingReset.value = true
  await nextTick()
  confirmInput.value.inputRef.focus()
}

async function closeReset(text) {
  isConfirmingReset.value = false
  message.value = text
  await nextTick()
  resetButton.value.$el.focus()
}

function confirmReset() {
  if (confirmWord.value.trim().toLowerCase() !== RESET_WORD) {
    message.value = `Das Bestätigungswort stimmt nicht. Es wurde nichts gelöscht. Bitte das Wort ${RESET_WORD} eintippen.`
    confirmInput.value.inputRef.focus()
    return
  }
  game.resetProgress()
  closeReset('Der Spielstand wurde gelöscht. Das Spiel beginnt von vorn.')
}

// Escape bricht zuerst die Rückfrage ab, sonst geht es ins Menü
useBackKey(() => (isConfirmingReset.value ? closeReset('Abgebrochen. Es wurde nichts gelöscht.') : navigateTo('/')))

onMounted(() => {
  game = useGame()
  readSettings()
  readVoices()
  window.speechSynthesis?.addEventListener('voiceschanged', readVoices)
  heading.value.focus()
})
onBeforeUnmount(() => {
  window.speechSynthesis?.removeEventListener('voiceschanged', readVoices)
  game?.voice.cancel()
})
</script>

<template>
  <UContainer as="main" class="max-w-3xl space-y-6 py-8">
    <h1 ref="heading" tabindex="-1">Einstellungen</h1>
    <UButton to="/" color="neutral" variant="outline" aria-keyshortcuts="Escape">Zurück zum Hauptmenü (Escape)</UButton>

    <UCard>
      <template #header><h2>Stimme</h2></template>
      <div class="space-y-5">
        <URadioGroup v-model="settings.voiceSource" legend="Sprecher" :items="voiceSources" @change="store" />
        <UFormField label="Stimme dieses Geräts">
          <USelect
            v-model="settings.voiceURI"
            :items="voiceItems"
            :disabled="!voiceItems.length"
            :placeholder="voiceItems.length ? 'Stimme wählen' : 'Keine deutsche Stimme installiert'"
            class="w-full"
            @change="store"
          />
        </UFormField>
        <UFormField :label="`Tempo der aufgenommenen Stimmen: ${Math.round(settings.clipRate * 100)} Prozent`">
          <USlider v-model="settings.clipRate" :min="0.8" :max="2" :step="0.1" aria-label="Tempo der aufgenommenen Stimmen" @change="store" />
        </UFormField>
        <UFormField :label="`Sprechtempo der Stimme dieses Geräts: ${settings.speechRate.toFixed(1)}-fach`">
          <USlider v-model="settings.speechRate" :min="0.8" :max="3" :step="0.1" aria-label="Sprechtempo der Stimme dieses Geräts" @change="store" />
        </UFormField>
        <UFormField :label="`Lautstärke der Stimme: ${Math.round(settings.speechVolume * 100)} Prozent`">
          <USlider v-model="settings.speechVolume" :min="0.1" :max="1" :step="0.1" aria-label="Lautstärke der Stimme" @change="store" />
        </UFormField>
        <UButton color="neutral" variant="subtle" @click="playVoiceSample">Stimme anhören</UButton>
      </div>
    </UCard>

    <UCard>
      <template #header><h2>Klang</h2></template>
      <div class="space-y-5">
        <UFormField :label="`Lautstärke der Klänge: ${Math.round(settings.soundVolume * 100)} Prozent`">
          <USlider v-model="settings.soundVolume" :min="0.1" :max="1" :step="0.1" aria-label="Lautstärke der Klänge" @change="store" />
        </UFormField>
        <UFormField :label="`Lautstärke der Musik im Hauptmenü: ${settings.musicVolume ? `${Math.round(settings.musicVolume * 100)} Prozent` : 'aus'}`">
          <USlider v-model="settings.musicVolume" :min="0" :max="1" :step="0.1" aria-label="Lautstärke der Musik im Hauptmenü, 0 schaltet sie aus" @change="store" />
        </UFormField>
        <URadioGroup v-model="settings.toneMap" legend="Tonbelegung der Tasten" :items="toneMaps" @change="store" />
        <UButton color="neutral" variant="subtle" @click="playHomeRow">Grundreihe anhören: A, S, D, F, J, K, L, Ö</UButton>
        <URadioGroup v-model="settings.referencePitch" legend="Kammerton" orientation="horizontal" :items="referencePitches" @change="store" />
        <UButton color="neutral" variant="subtle" @click="playReference">Kammerton anhören</UButton>
        <USwitch v-model="settings.swapSides" label="Links und rechts tauschen" @change="store" />
        <UButton color="neutral" variant="subtle" @click="playSides">Seiten anhören: erst links, dann rechts</UButton>
      </div>
    </UCard>

    <UCard>
      <template #header><h2>Spielstand</h2></template>
      <div class="space-y-5">
        <UButton color="neutral" variant="subtle" @click="exportSave">Spielstand als Datei speichern</UButton>
        <UFormField label="Spielstand aus Datei laden">
          <UInput type="file" accept="application/json,.json" @change="importSave" />
        </UFormField>

        <h3>Spielstand löschen</h3>
        <UButton v-if="!isConfirmingReset" ref="resetButton" color="error" variant="subtle" @click="askReset">
          Spielstand löschen, mit Rückfrage
        </UButton>
        <form
          v-else
          class="space-y-4 rounded-lg border border-error p-4"
          aria-labelledby="reset-title"
          @submit.prevent="confirmReset"
        >
          <p id="reset-title">
            <strong>Wirklich den ganzen Spielstand löschen?</strong>
            Fortschritt, Rekorde, Rang, Spielzeit und alles, was das Spiel über die Tasten gelernt hat, gehen verloren.
            Das lässt sich nicht rückgängig machen. Die Einstellungen für Stimme und Klang bleiben.
            Tipp: vorher den Spielstand als Datei speichern.
          </p>
          <UFormField :label="`Zum Bestätigen das Wort «${RESET_WORD}» eintippen`">
            <UInput ref="confirmInput" v-model="confirmWord" autocomplete="off" autocapitalize="off" spellcheck="false" />
          </UFormField>
          <div class="flex flex-wrap gap-3">
            <UButton size="lg" @click="closeReset('Abgebrochen. Es wurde nichts gelöscht.')">Abbrechen, nichts löschen</UButton>
            <UButton size="lg" type="submit" color="error">Endgültig löschen</UButton>
          </div>
        </form>
        <p role="status">{{ message }}</p>
      </div>
    </UCard>
  </UContainer>
</template>
