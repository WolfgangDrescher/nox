// PWA-Installation über einen eigenen Knopf (Edge, Chrome): der Browser meldet sich per Ereignis.

import { shallowRef } from 'vue'

const installPrompt = shallowRef(null)
let listening = false

export function useInstall() {
  if (import.meta.client && !listening) {
    listening = true
    window.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault()
      installPrompt.value = event
    })
    window.addEventListener('appinstalled', () => { installPrompt.value = null })
  }

  async function install() {
    const prompt = installPrompt.value
    installPrompt.value = null
    await prompt?.prompt()
  }

  return { canInstall: installPrompt, install }
}
