<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import texts from '~/data/story.json'
import { attachInput } from '~/core/input.js'
import { recommendedLevel } from '~/core/planner.js'

const TICK_MS = 30

const route = useRoute()
const area = ref(null)
const startButton = ref(null)
const resumeButton = ref(null)
const state = ref('waiting')
const where = ref('')
const liveSource = shallowRef(null)
const live = computed(() => liveSource.value?.value ?? null)

let game = null
let detachInput = null
let ticker = null
let leaving = false

useHead({
  title: computed(() => (state.value === 'paused' ? `Pause: ${where.value}` : `${texts.playArea} – ${texts.title}`)),
})

async function focusArea() {
  await nextTick()
  area.value?.focus()
}

async function begin() {
  game.unlock()
  const requested = route.query.mission
  const known = game.content.mechanics.stages.some((stage) => stage.levels.some((level) => level.id === requested))
  state.value = 'running'
  await focusArea()
  game.session.start(known ? requested : recommendedLevel(game.content, game.save))
}

// Escape nach dem Run führt direkt ins Menü, sonst in die Pause
function onEscape() {
  if (game.session.isFinished()) navigateTo('/')
  else pause()
}

async function pause() {
  if (state.value !== 'running' || leaving) return
  game.session.pause()
  where.value = game.session.statusText()
  state.value = 'paused'
  await nextTick()
  resumeButton.value?.$el.focus()
}

async function resume() {
  state.value = 'running'
  await focusArea()
  game.session.resume()
}

async function restart() {
  state.value = 'running'
  await focusArea()
  game.session.restart()
}

onMounted(async () => {
  game = useGame()
  game.onPauseRequest = onEscape
  liveSource.value = game.live
  detachInput = attachInput(area.value, game.layout, {
    onDown: (input) => game.session?.keyDown(input),
    onUp: (code) => game.session?.keyUp(code),
  })
  ticker = setInterval(() => game.session?.tick(), TICK_MS)
  window.addEventListener('blur', pause)
  document.addEventListener('visibilitychange', pause)

  if (game.audio) return begin()
  await nextTick()
  startButton.value.$el.focus()
})

onBeforeUnmount(() => {
  leaving = true
  detachInput?.()
  clearInterval(ticker)
  window.removeEventListener('blur', pause)
  document.removeEventListener('visibilitychange', pause)
  if (!game) return
  game.onPauseRequest = null
  game.session?.stop()
  game.live.value = null
})
</script>

<template>
  <UContainer as="main" class="max-w-5xl space-y-6 py-8">
    <h1>{{ texts.title }}</h1>

    <UButton v-if="state === 'waiting'" ref="startButton" size="xl" @click="begin">Spiel starten</UButton>

    <div
      v-show="state === 'running'"
      ref="area"
      class="play-area"
      role="application"
      tabindex="0"
      :aria-label="texts.playArea"
      @blur="pause"
    />

    <section v-if="state === 'paused'" class="space-y-3" aria-labelledby="pause-title" @keydown.esc="resume">
      <h2 id="pause-title">Pause</h2>
      <p id="pause-where">{{ where }}</p>
      <div class="flex flex-wrap gap-3">
        <UButton ref="resumeButton" size="xl" aria-describedby="pause-where" @click="resume">Weiterspielen</UButton>
        <UButton size="xl" color="neutral" variant="subtle" @click="restart">Mission neu starten</UButton>
        <UButton size="xl" color="neutral" variant="outline" to="/">Zum Hauptmenü</UButton>
      </div>
    </section>

    <ParentDisplay :live="live" />
  </UContainer>
</template>
