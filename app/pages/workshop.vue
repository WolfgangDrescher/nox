<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import sound from '~/data/sound.json'
import texts from '~/data/story.json'
import workshopData from '~/data/workshop.json'
import { createWorkshop } from '~/core/workshop.js'

useHead({ title: `Werkstatt – ${texts.title}` })

const PREVIEW_MUSIC_VOLUME = 0.5
// Nur in der Entwicklung: Schrott zum Ausprobieren der Werkstatt
const isDev = import.meta.dev
const DEV_SCRAP = 10000

const heading = ref(null)
const game = shallowRef(null)
const note = ref('')
let workshop = null
let previewTimer = null

useBackKey(() => navigateTo('/'))
onMounted(() => {
  game.value = useGame()
  workshop = createWorkshop(workshopData.items, game.value.save)
  heading.value.focus()
})
onBeforeUnmount(stopPreview)

const shelf = computed(() => {
  const current = game.value
  if (!current) return null
  void current.revision.value
  return {
    scrap: current.save.scrap,
    items: workshopData.items.map((item) => ({
      ...item,
      owned: workshop.isOwned(item.id),
      active: workshop.isActive(item.id),
      affordable: workshop.canBuy(item.id),
      missing: workshop.missing(item.id),
    })),
  }
})

const stateOf = (item) => (item.active ? 'gekauft, eingeschaltet' : item.owned ? 'gekauft, ausgeschaltet' : `${item.price} Kilo Schrott`)

function announce(text) {
  note.value = ''
  nextTick(() => { note.value = text })
}

function stopPreview() {
  clearTimeout(previewTimer)
  game.value?.audio?.stopMusic()
}

// Kostprobe: Der Artikel gilt nur für diese Klänge als eingeschaltet, danach wieder der Spielstand
function preview(item) {
  game.value.unlock()
  const { audio, save, content } = game.value
  stopPreview()
  audio.silence()
  audio.setWorld(content.mechanics.stages[0].world)
  audio.configure({ ...save.settings, musicVolume: save.settings.musicVolume || PREVIEW_MUSIC_VOLUME }, [item.id])
  if (item.preview.music) {
    audio.startMusic('menu', sound.music.menu.arrangements[item.preview.music])
    previewTimer = setTimeout(() => {
      audio.stopMusic()
      game.value.applySettings()
    }, item.preview.seconds * 1000)
    return
  }
  for (const step of item.preview.play) audio.sfx(step.sfx, null, step.at ?? 0)
  game.value.applySettings()
}

function settle(text) {
  game.value.applySettings()
  game.value.persist()
  announce(`${text} Du hast ${game.value.save.scrap} Kilo Schrott.`)
}

function buy(item) {
  if (!workshop.buy(item.id)) return announce(`Für ${item.name} fehlen noch ${item.missing} Kilo Schrott.`)
  settle(`Gekauft und eingeschaltet: ${item.name}.`)
}

// Der Titel bleibt unberührt: Geschenkter Schrott zählt nicht als gesammelt
function addDevScrap() {
  game.value.save.scrap += DEV_SCRAP
  settle(`${DEV_SCRAP} Kilo Schrott dazu.`)
}

function toggle(item) {
  workshop.toggle(item.id)
  settle(`${item.name} ist jetzt ${workshop.isActive(item.id) ? 'eingeschaltet' : 'ausgeschaltet'}.`)
}
</script>

<template>
  <UContainer as="main" class="max-w-5xl space-y-6 py-8">
    <h1 ref="heading" tabindex="-1">Werkstatt</h1>
    <p>
      Aus dem Schrott der abgeschossenen Sonden baut die Station neue Klänge. Nichts davon macht das Spiel leichter,
      und was gekauft ist, bleibt: Es lässt sich jederzeit aus- und wieder einschalten.
    </p>
    <p v-if="shelf">Du hast {{ shelf.scrap }} Kilo Schrott.</p>
    <p><UButton to="/" color="neutral" variant="outline" aria-keyshortcuts="Escape">Zurück zum Hauptmenü (Escape)</UButton></p>
    <p v-if="isDev"><UButton color="warning" variant="outline" @click="addDevScrap">Entwicklung: {{ DEV_SCRAP }} Kilo Schrott dazu</UButton></p>
    <p role="status">{{ note }}</p>

    <ul v-if="shelf" class="space-y-4">
      <li v-for="item in shelf.items" :key="item.id">
        <UCard>
          <template #header>
            <h2>{{ item.name }}: {{ stateOf(item) }}</h2>
          </template>
          <div class="space-y-3">
            <p :id="`item-${item.id}`">{{ item.description }}</p>
            <div class="flex flex-wrap gap-3">
              <UButton color="neutral" variant="subtle" :aria-describedby="`item-${item.id}`" @click="preview(item)">
                Anhören: {{ item.name }}
              </UButton>
              <UButton v-if="item.owned" color="neutral" variant="outline" @click="toggle(item)">
                {{ item.active ? 'Ausschalten' : 'Einschalten' }}: {{ item.name }}
              </UButton>
              <UButton v-else :color="item.affordable ? 'primary' : 'neutral'" :variant="item.affordable ? 'solid' : 'ghost'" :aria-disabled="!item.affordable" @click="buy(item)">
                {{ item.affordable ? `Kaufen für ${item.price} Kilo Schrott` : `Noch nicht genug Schrott, es fehlen ${item.missing} Kilo` }}: {{ item.name }}
              </UButton>
            </div>
          </div>
        </UCard>
      </li>
    </ul>
  </UContainer>
</template>
