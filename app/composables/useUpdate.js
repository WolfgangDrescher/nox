// Neue Version: Sie wartet, bis das Hauptmenü offen ist, und lädt die Seite dann neu.
// So läuft nie altes Spiel mit neuen Dateien, und kein Durchgang bricht ab.

import { ref, watch } from 'vue'

const MARK = 'nox:updated'
const MENU = '/'

// Ohne Sitzungsspeicher entfällt nur die Meldung
const mark = {
  set() { try { sessionStorage.setItem(MARK, '1') } catch {} },
  take() { try { return sessionStorage.getItem(MARK) } catch { return null } finally { try { sessionStorage.removeItem(MARK) } catch {} } },
}

export function useUpdate() {
  const updated = ref(false)
  if (!import.meta.client) return { updated }

  const { $pwa } = useNuxtApp()
  const route = useRoute()
  watch(() => $pwa?.needRefresh && route.path === MENU, (due) => {
    if (!due) return
    mark.set()
    $pwa.updateServiceWorker(true)
  }, { immediate: true })

  // Erst nach dem Laden füllen, damit der Bildschirmleser die Meldung vorliest
  function announce() {
    if (!mark.take()) return
    setTimeout(() => { updated.value = true }, 500)
  }

  return { updated, announce }
}
