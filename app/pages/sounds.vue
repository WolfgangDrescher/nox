<script setup>
import { onMounted, ref } from 'vue'
import guide from '~/data/soundGuide.json'
import texts from '~/data/story.json'

useHead({ title: `Klänge – ${texts.title}` })

const heading = ref(null)
useBackKey(() => navigateTo('/'))
onMounted(() => heading.value.focus())

function play(sound) {
  const game = useGame()
  game.unlock()
  game.audio.setWorld(game.content.mechanics.stages[0].world)
  game.audio.silence()
  for (const step of sound.play) {
    if (step.sfx) game.audio.sfx(step.sfx, step.char ?? null, step.at ?? 0)
    else game.audio.keyTone(step.tone, step.role, step.at ?? 0, step.gain ?? 1)
  }
}
</script>

<template>
  <UContainer as="main" class="max-w-5xl space-y-8 py-8">
    <h1 ref="heading" tabindex="-1">Klänge</h1>
    <p>Alle Geräusche des Spiels zum Anhören. Jeder Knopf spielt den Klang, darunter steht, wann er im Spiel kommt.</p>
    <p><UButton to="/" color="neutral" variant="outline" aria-keyshortcuts="Escape">Zurück zum Hauptmenü (Escape)</UButton></p>

    <section v-for="(group, groupIndex) in guide.groups" :key="group.title" class="space-y-3">
      <h2>{{ group.title }}</h2>
      <ul class="space-y-4">
        <li v-for="(sound, index) in group.sounds" :key="sound.name" class="space-y-1">
          <UButton color="neutral" variant="subtle" :aria-describedby="`sound-${groupIndex}-${index}`" @click="play(sound)">
            Anhören: {{ sound.name }}
          </UButton>
          <p :id="`sound-${groupIndex}-${index}`" class="text-muted">{{ sound.when }}</p>
        </li>
      </ul>
    </section>

    <section class="space-y-3">
      <h2>Stimmen</h2>
      <p class="text-muted">Zum Prüfen der Aufnahmen: jeder gesprochene Text mit Stimme, Stimmung und Stand.</p>
      <p><UButton to="/voices" color="neutral" variant="link" class="px-0">Sprachclips prüfen</UButton></p>
      <p><UButton to="/story" color="neutral" variant="link" class="px-0">Die Geschichte lesen und anhören</UButton></p>
    </section>
  </UContainer>
</template>
