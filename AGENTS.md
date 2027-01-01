# AGENTS.md

Notes for coding agents working in this repository. What the game is and how voice clips, sounds and saves work in detail is described in `README.md` (German); this file only covers what to respect when changing things.

## Project

Nox is an audio game for a blind child that teaches touch typing along the way. Target device: a Windows laptop with JAWS, a German QWERTZ keyboard (ISO), Chrome or Edge. The player has absolute pitch: every key has a fixed tone.

Nuxt 4 with `srcDir` `app/`, plain JavaScript (no TypeScript), built statically with `nuxt generate`, works offline as a PWA. The interface uses Nuxt UI and Tailwind 4.

## Commands

```sh
npm install
npm run dev          # development, all missions are unlocked in the menu
npm test             # Vitest, must pass before every commit
npm run generate     # static site into .output/public, must build without errors
npm run voice:check  # checks that all voice clips are current
```

## Non-negotiable rules

Controls and accessibility:

- Everything works with the keyboard alone. Escape leads back from every page and every focus state (`useBackKey`); in the game it opens the pause first.
- During a run only the game speaks, in the menus only the screen reader. No live regions (`aria-live`, `role="alert"`) in the game.
- The play area is a plain element with `role="application"`; the Braille display only ever gets a fixed label, never words or scores.
- The parents' display is `aria-hidden`.
- No F keys. Keys are read by physical position (`app/core/input.js`).
- The game pauses when it loses focus.

Sound:

- Every key keeps its tone. Tone maps and sound effects are data in `app/data/sound.json`, none of it belongs in code.
- The error sound is unpitched, followed by the hint tone of the correct key.
- Every sound effect triggered by `run.js` or `session.js` needs an entry in `app/data/soundGuide.json` (a test checks this).
- Nothing sounds like points during combat. Scrap is counted up audibly only after the mission, and any key skips the count.
- Music plays in the main menu only, never during a run: the player types by the key tones, and music would mask them. It has its own volume setting and can be switched off.
- Keep fundamentals above roughly 70 Hz and rely on harmonics: the target device is a laptop, and deep sounds simply vanish on its speakers.

Offline and data:

- No network requests at runtime: no web fonts, no icons from a server, no analytics.
- The save lives under the single localStorage key `nox.save` with a version number. New fields get a reader in `app/core/storage.js` so that older, newer and damaged saves stay readable; a change of format needs a migration.
- A new field that should start from existing progress (like scrap from the points already earned) needs a version bump and a migration, not just a default.

Rewards:

- Workshop items only make the game nicer, never easier. They may change noises and the menu music, never the key tones, never the difficulty, and learning missions are never sold. A test checks that skins only replace sound effects.
- Workshop items are described as data (`app/data/workshop.json`, `skins` and `music` in `sound.json`) and need no voice clips: the screen reader speaks on that page. Sounds are generated in the browser; a short recording in `public/sfx/` may replace one (`samples` on the skin), own or openly licensed, with its source noted in the README. Agents do not add recordings themselves.
- Titles depend on all scrap ever collected, the balance only on what is left. Buying never costs a title. Titles are earned, not sold.
- Title stages are one-word adjectives in `rankStages`, the same for every rank, and their order is fixed by the owner.
- Prices follow the ladder in the README (about 5000 scrap per mission run): there is always a near goal and a far one. When missions are added, add items in the next tier rather than raising existing prices.
- Scrap is not the score. Points grow with word length, so a sentence or a blitz round would pay many times a short mission. Scrap is the level's `scrap` value in `mechanics.json` times the share of a flawless run. Every new level needs a `scrap` value: at most a quarter above the mission before, and a blitz round below any mission. Tests check this and the title ladder.
- Rank thresholds and prices are estimates without the player's real results. Revisit them when missions are added.

Telling the player what is going on:

- A locked level must say what opens it, as an instruction, and must be reachable with Tab. `lockOf` in `planner.js` is the single source for the reason. The first blitz round (`settled` in `mechanics.json`) needs more than the mission before it: every key it uses must be settled. Later blitz rounds open with their mission alone, because with twenty keys that lock would hold the player up for too long.
- A mission only counts when played to the end; the pause says so before the player leaves.
- Sideways moves are called right and left, never towards the middle or outwards.
- The game cannot tell which finger presses a key. Fingers are taught by the tutorial (`type: "tutorial"`), by the roll call before every known mission and by the parents' display; a lesson that sends a finger away from the home row ends with the grip on both notches (F and J together).
- A mechanic explained once in passing is forgotten. Introduce it with a guided step the player has to perform, as the impulse lesson does, and name the sound that will remind of it.

## Structure

- `app/core/`: the game core as framework-free ES modules, testable without a browser. No Vue, and no DOM outside `audio.js`, `voice.js`, `clipPlayer.js`, `input.js` and `storage.js`. `run.js` is a state machine that emits effects; `session.js` carries them out.
- `app/data/`: all content as JSON. Texts in `story.json`, the curriculum in `curriculum.json`, the numbers of the mechanics in `mechanics.json`. New texts, words and tuning values go there, not into code.
- `app/pages/`, `app/composables/`: Vue only as a thin shell around the core.
- `scripts/`: building and checking the voice clips.
- `tests/`: Vitest. New logic in the core gets a test.

## Voice clips

- The clips in `public/voice/`, the manifest `app/data/voice.json` and the dates in `app/data/voiceDates.json` are built only by the repository owner with `npm run voice` and then committed. Agents do not call the speech service, do not create clips and do not edit `voice.json` by hand.
- The API key lives only in the local `.env` and belongs neither in the repository nor in the GitHub Action.
- Any change to a spoken text, a practice word or `scripts/voice.config.json` makes clips stale, and the Action then fails at `voice:check`. Mention such changes in your report, with the number of affected clips from `npm run voice -- --dry-run`.
- The mood of a line is set on the line in `story.json` (`mood`), and so is a speaker other than the narrator (`voice`).
- Only fixed sentences become clips. A text with a value from play in it (`{score}`) is spoken by the device voice. If a number has to be in a clip, write it out in the text and add a test that ties it to the value in `mechanics.json`.
- Finger, path and key are separate sentences (`path` in `story.json`: "Linker Zeigefinger.", "Eine Reihe nach oben.", then the letter). Each is one clip, played in a row, so a new key costs no new recording. Keep every announcement that names a finger or a path built from these parts; never write a key's path into a fixed sentence.
- In menus, on the workshop page and in the pause the screen reader speaks, so texts there need no clips.
- Every level with `requires` needs its own `unlocked` sentence in `story.json`.

## Code style

- Plain JavaScript, ES modules, small functions with descriptive names. A simple, minimal architecture over abstraction in advance.
- Identifiers in English. Comments and all interface texts in German.
- Comments short and precise, two lines at most. If code needs a long comment, its structure is usually wrong.
- No comments in the `<template>` of Vue files.
- Build the interface from Nuxt UI components; custom CSS only where no component fits.
- Icons are collected into the bundle when the dev server starts. A newly used icon stays invisible until a restart, so a button must never consist of an icon alone: give it a border or text, or draw the symbol inline.
- `npm run dev` shows every level unlocked. Add `?locks` to the address to see the real locks and their texts.

## Git

- The main branch is `master`. Do not push: deliver changes as one patch file with all commits since `origin/master` (`git format-patch`).
- Commit messages in English, imperative mood, normally without a body.
- No fixup commits: fold corrections to unpublished commits into the commit they belong to. On top of published commits, add a new commit.
- An agent appears neither as author nor as co-author and leaves no reference to itself in commits.

## What cannot be checked automatically

Two helpers exist for what can be checked. The test player in `tests/session.test.js` plays whole missions by ear alone; when the game asks the player for something new, teach the test player to react to it, do not bypass it. And sound can be measured without ears by rendering `app/core/audio.js` in a headless browser with an `OfflineAudioContext`: that shows whether a sound is audible, clips, keeps its pitch or is cut off.

Tests and the build say nothing about how something sounds or how JAWS behaves. When you change sound, speech output or focus behaviour, say honestly in your report what was measured and what was not heard or checked on the target device. The checklist for testing with JAWS is at the end of `README.md`.
