// Escape führt auf jeder Seite einen Schritt zurück, egal wo der Fokus steht.
// Offene Auswahllisten schliessen sich selbst, und wer Escape schon verarbeitet hat, behält es.

import { onBeforeUnmount, onMounted } from 'vue'

const OPEN_POPUP = '[role="listbox"], [role="menu"], [role="dialog"]'

export function useBackKey(goBack) {
  const onKeydown = (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector(OPEN_POPUP)) return
    event.preventDefault()
    goBack()
  }
  onMounted(() => document.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))
}

// Nach einem Klick oder Tastendruck auf der Seite darf der Browser Klang ohne weiteren Startknopf abspielen
export const canPlaySound = () => Boolean(navigator.userActivation?.hasBeenActive)
