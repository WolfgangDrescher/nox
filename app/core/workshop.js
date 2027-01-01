// Werkstatt: Mit Schrott gekaufte Klänge. Gekauftes bleibt, ein- und ausschalten kostet nichts.

export function createWorkshop(items, save) {
  const { workshop } = save
  const find = (id) => items.find((item) => item.id === id)
  const isOwned = (id) => workshop.owned.includes(id)
  const isActive = (id) => workshop.active.includes(id)
  const canBuy = (id) => !isOwned(id) && save.scrap >= find(id).price

  // Ein Kauf schaltet den Artikel gleich ein
  function buy(id) {
    if (!canBuy(id)) return false
    save.scrap -= find(id).price
    workshop.owned.push(id)
    workshop.active.push(id)
    return true
  }

  function toggle(id) {
    if (!isOwned(id)) return false
    if (isActive(id)) workshop.active.splice(workshop.active.indexOf(id), 1)
    else workshop.active.push(id)
    return true
  }

  return { isOwned, isActive, canBuy, buy, toggle, missing: (id) => Math.max(0, find(id).price - save.scrap) }
}
