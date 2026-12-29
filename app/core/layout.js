// Physische Tastatur (deutsches ISO-Layout): Position, Finger und Zeichen je Taste.

export function createLayout(data) {
  const byCode = new Map()
  const byChar = new Map()
  for (const row of data.rows) {
    row.keys.forEach(([code, char], index) => {
      const column = row.firstColumn + index
      const finger = data.fingerByColumn[column]
      const key = { code, char, row: row.id, level: row.level, column, finger, hand: finger[0] }
      byCode.set(code, key)
      byChar.set(char, key)
    })
  }

  function pathTo(char) {
    const key = byChar.get(char)
    const homeColumn = data.homeColumnByFinger[key.finger]
    const towardsCenter = key.hand === 'L' ? 1 : -1
    return {
      finger: key.finger,
      rows: key.level,
      inward: (key.column - homeColumn) * towardsCenter,
      isAnchor: data.anchors.includes(char),
    }
  }

  function direction(fromChar, toChar) {
    const from = byChar.get(fromChar)
    const to = byChar.get(toChar)
    return { otherHand: from.hand !== to.hand, rows: to.level - from.level, columns: to.column - from.column }
  }

  return {
    rows: data.rows,
    anchors: data.anchors,
    keyByCode: (code) => byCode.get(code),
    keyByChar: (char) => byChar.get(char),
    codeOf: (char) => byChar.get(char).code,
    pathTo,
    direction,
  }
}
