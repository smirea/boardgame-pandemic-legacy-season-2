# Launch Trailer Storyboard: Pandemic Legacy — Season 2

**Format:** 40.3 seconds · 16:9 Full HD (`1920×1080` @ 30 fps, `1209` frames, `yuv420p` TV range) · 48 kHz Stereo AAC
**Creative Direction:** Slow-Burn Maritime Post-Apocalyptic Survival Thriller — opens completely drumless over the fog-shrouded Atlantic Havens, awakens with a gentle cartographic pulse into Europe, pauses for a warm human companion discovery in Paris, snaps dark on the first Exposure Scar, turns at the midpoint with a live 2-card Infection-to-Incident collapse on Istanbul, escalates voicelessly through Package 6, `"2 - It's wearing off"`, and Frankfurt's crater blast, drops into 320ms of true digital silence for Mara Vance, then surges through 5 accelerating callback cuts and a 180ms black suction breath into a colossal foghorn BRAAM pulling back from Frankfurt's scar across the 52-city world.
**Production Principle:** 100% live engine, real production components, and real game voice acting. Every frame is rendered by the real Threlte 3D chart (`Board.svelte` / `Scene.svelte` / `Fog.svelte` / `Skull.svelte`), real `@repo/game` campaign snapshots (`campaignAt`), real 3D pawn vehicles (`Vehicle.svelte`), real search scratch-off & Companion art (`PlayerCard.svelte`), real character sheets (`CharacterSheet.svelte`), real Infection cards & Incident track (`InfectionCard.svelte` / `TurnDesk` / `Objectives`), real packages & perforated dossier doors (`Crate.svelte` / `DossierDoor.svelte`), and real spliced voice lines from `apps/ui/static/voices/*.mp3`, `apps/ui/static/voices/characters/*_companion.mp3`, and `apps/ui/static/sfx/scream-1.mp3`.

---

## Multi-Track Timeline & Escalation Architecture

Built on `@stefan.inc/boardgame-engine`'s declarative multi-track `createVideoTimeline` (`apps/ui/src/lib/trailer/storyboard.ts`) where **Shots**, **Spliced Voice Clips**, **3D FX / Foley Impacts**, **3D Vehicles & Supply Cubes**, and **Supercards** compile from one source of truth:

- **Board/Overlay Cadence:** Never more than two non-board overlay shots in a row (`B → B → B→O → O → B → O → O → B → O → 5×Climax → B`).
- **3-Act Foghorn Leitmotif (D Minor · 112 BPM):** (1) Lone distant D2 foghorn over drumless ocean at `0.05s` → (2) muffled dark D2 foghorn under the Istanbul Incident Slam at `18.76s` → (3) colossal cinema BRAAM + iron ship bell on the title slam at `35.28s`.
- **Curated Voice Track (5 distinct voices + Exposure Scream, zero back-to-back speaker repeats):**
  1. `0.36s – 3.88s` · **The Chronicler** (`01_01_01.mp3` @ `1.76s–5.28s`): *"Seventy-one years after the Fall."*
  2. `10.50s – 13.02s` · **Maren Vance** (`characters/survivor-2_companion.mp3` @ `0.00s–2.52s`): *"Ooh, hello! Think you can keep up?"*
  3. `14.75s – 15.87s` · **Exposure Scream** (`sfx/scream-1.mp3` @ `0.00s–1.12s`): Scar foil scratch-off impact.
  4. `19.32s – 20.88s` · **Kai "Sparks" Osei** (`bark_firstIncident_3.mp3` @ `1.10s–2.66s`, radio EQ): *"One city down. Don't let it be two."*
  5. `31.34s – 33.06s` · **Captain Mara Vance** (`pkg8_02.mp3` @ `5.10s–6.82s`, dry after 320ms true silence): *"This is hell on Earth."*
  6. `35.52s – 37.44s` · **The Chronicler** (`12_05_01.mp3` @ `12.90s–14.82s`): *"The fate of humanity…"*
  7. `37.72s – 39.30s` · **The Chronicler** (`12_05_01.mp3` @ `15.46s–17.04s`): *"…was in your hands."*

---

## Shot-by-Shot Director's Breakdown

| Shot | Time | Dur | Surface | Choreography & Escalation | Supercard |
|---|---|---:|---|---|---|
| **01 · Cold Open** | `0.00s – 5.40s` | 5.40s | `board` (`month1-atlantic`) | Drumless atmospheric open: sea-mist iris glides open onto the fogged Atlantic Havens; slow rising crane as 4 golden supply cubes drift gently to São Paulo, Lagos, New York & London. | `YEAR 71 · POST-FALL` → `THE HAVENS ARE ALL THAT REMAIN.` |
| **02 · Part the Fog** | `5.40s – 9.40s` | 4.00s | `board` (`month4-expansion`) | Voiceless musical awakening (soft cello + light frame-drum): volumetric fog erodes across Europe & Africa as 3D Ship, Truck (London→Paris) & Aircraft deploy, ending tightly framed on Paris. | `RECON · SEA LANES · SUPPLY LINES` → `PART THE FOG.` |
| **03 · Search & Companion** | `9.40s – 13.10s` | 3.70s | `search` (Paris match-cut) | Real Paris `PlayerCard` rises out of Paris; deterministic coin-scrape wipe peels away `"Search the land"` foil to reveal the painted **Engineer** companion as Maren (`survivor-2`) greets her: *"Ooh, hello! Think you can keep up?"* | `SEARCH THE MAINLAND · RECRUIT ALLIES` → `FIND SURVIVORS.` |
| **04 · Forge Your Crew** | `13.10s – 15.90s` | 2.80s | `crew` (`CharacterSheet` × 3) | Maren continues onto the left of the Crew Triad; push-in on Kael's Exposure track scratches to a crimson **SCAR** + real scream + **first heavy war drums**. | `EXPOSURE · ABILITIES · SCARS` → `RISK EVERYTHING.` |
| **05 · Infection → Incident** | `15.90s – 21.10s` | 5.20s | `board` (`month8-infection`) | Midpoint turn: `TurnDesk` flips `ISTANBUL` #1 draining its last supply cube (`1→0`) → 700ms low-drone empty-city hold → `ISTANBUL` #2 stacks atop it → real 1050ms 3D `Skull.svelte` swells & folds into a plague cube + Foghorn #2 → `Objectives` Incident Track surges to pip `6/8` launching double-time drums + Kai L-cut (*"One city down. Don't let it be two."*). | `INFECTION STEP · INCIDENT TRACK` → `RUN OUT. WATCH IT SPREAD.` |
| **06 · Unseal the Legacy** | `21.10s – 24.30s` | 3.20s | `unseal` (`Crate` + `DossierDoor`) | Voiceless tactile escalation: Package 6 lid pops, Doors 18/22/55 tear open, City/Event/Companion cards fan before **Hollow Men Gather** slams center frame. | `8 PACKAGES · 69 DOSSIER DOORS` → `UNSEAL THE TRUTH.` |
| **07 · Wearing Off** | `24.30s – 26.90s` | 2.60s | `wearing-off` (5 × Epidemic) | Voiceless rapid-fire rewrite: 5 Epidemic cards get slapped with `"2 - It's wearing off"` masking tape under rising dissonant strings & pre-lapped Frankfurt rumble. | `SEPTEMBER · DOOR 55` → `THE RULES WILL CHANGE.` |
| **08 · Frankfurt Falls** | `26.90s – 31.00s` | 4.10s | `board` (`month11-cataclysm`) | Voiceless storm cataclysm paying off *"Don't let it be two"*: London cubes shatter, Frankfurt detonates in a fiery 3D crater blast, plague outbreaks erupt across Istanbul & Lagos amid Hollow Men. | *(None — words drop away)* |
| **09 · Silence Drop** | `31.00s – 33.80s` | 2.80s | `utopia` (Mara Noir, spoiler-free) | 320ms true digital zero → completely dry Captain Mara Vance (*"This is hell on Earth."*) → single visceral heartbeat → screaming tremolo riser. | *(None)* |
| **10A–E · 5 Callback Cuts** | `33.80s – 35.10s` | 1.30s | `330 → 290 → 250 → 230 → 200ms` | Five accelerating callback hits: (A) Kael's SCAR, (B) Hollow Men Gather, (C) **Incident Track 8/8 Final Skull Pip slamming lit**, (D) Eurasia triple detonation, (E) Maren half-lit in crimson shadow. | *(None)* |
| **11 · Title Slam** | `35.10s – 40.30s` | 5.20s | `board` (`month12-finale`) | 180ms black suction breath → Foghorn #3 colossal BRAAM + ship bell pulling back from Frankfurt's crater to unveil the full 52-city globe + `PANDEMIC LEGACY: SEASON 2` + 4 lab emblems + fade to black. | `PANDEMIC LEGACY: SEASON 2` |

---

## Reproducing & Tuning

- **Interactive Director's NLE Workbench:** Run `bun run dev` and open `/debug/trailer` to scrub across multi-track Shots, Spliced Voices, 3D FX, and Titles, solo/mute Music vs Voices vs SFX, loop any shot, and inspect live `@repo/game` engine telemetry.
- **Automated 1080p MP4 Export:** Run `./scripts/export-trailer.ts` (or `bun run trailer:export`) to deterministically capture all 1,209 frames at `1920×1080` and mix the procedural 48 kHz score with the real spliced game voice lines into `docs/media/trailer.mp4` and `docs/media/trailer-poster.png`.
