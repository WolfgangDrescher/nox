// Tonlabor zum Ausprobieren: jede Taste klingt und nennt ihren Buchstaben.
// Im Ratespiel gibt das Spiel einen Ton vor und der Spieler sucht die Taste dazu.

const REVEAL_AFTER_ERRORS = 3
const HINT_DELAY = 0.25

export function createExplorer({ world, story, audio, voice, rng, quizKeys }) {
  let speaksLetters = true
  let quiz = null
  let lastChar = null

  const say = (slot, vars) => voice.speak(story.line(slot, vars))

  function sound(char, role = 'hit') {
    lastChar = char
    audio.keyTone(char, role)
    return speaksLetters && role === 'hit' ? say('letter', { char }) : Promise.resolve('end')
  }

  function nextTarget() {
    const keys = quizKeys().filter((char) => char !== quiz.previous)
    quiz.target = keys[Math.floor(rng() * keys.length)]
    quiz.wrong = 0
    quiz.total += 1
    audio.keyTone(quiz.target, 'target')
  }

  function startQuiz() {
    const started = { target: null, previous: null, wrong: 0, right: 0, total: 0 }
    quiz = started
    say('exploreQuizOn').then(() => { if (quiz === started && !started.target) nextTarget() })
  }

  function stopQuiz() {
    const { right, total } = quiz
    quiz = null
    say('exploreQuizOff', { right, total })
  }

  function guess(char) {
    lastChar = char
    if (!quiz.target) return nextTarget()
    if (char !== quiz.target) {
      quiz.wrong += 1
      audio.sfx('error')
      if (quiz.wrong < REVEAL_AFTER_ERRORS) return audio.keyTone(quiz.target, 'hint', HINT_DELAY)
      return say('exploreReveal', { char: quiz.target })
    }
    if (quiz.wrong === 0) quiz.right += 1
    const current = quiz
    audio.sfx('zap', char)
    Object.assign(quiz, { target: null, previous: char })
    sound(char).then(() => { if (quiz === current && !current.target) nextTarget() })
  }

  function repeat() {
    if (quiz?.target) audio.keyTone(quiz.target, 'target')
    else if (lastChar) sound(lastChar)
  }

  function keyDown(input) {
    if (input.kind === 'silence') return voice.cancel()
    if (input.kind === 'numpad') return say('numpad')
    if (input.kind === 'control') {
      if (input.action === 'repeat') repeat()
      else if (input.action === 'status') say(quiz ? 'exploreQuizOn' : 'exploreIntro')
      return
    }
    if (input.kind !== 'key') return
    if (input.code === 'Enter') return quiz ? stopQuiz() : startQuiz()
    if (input.code === 'Space') {
      speaksLetters = !speaksLetters
      return say(speaksLetters ? 'exploreLettersOn' : 'exploreLettersOff')
    }
    if (!input.char) return
    if (quiz) guess(input.char)
    else sound(input.char)
  }

  return {
    start() {
      audio.setWorld(world)
      say('exploreIntro')
    },
    stop: () => voice.cancel(),
    keyDown,
    view: () => ({ lastChar, speaksLetters, quiz: quiz && { target: quiz.target, wrong: quiz.wrong, right: quiz.right, total: quiz.total } }),
  }
}
