# Launch Trailer Storyboard: Pandemic Legacy — Season 2

**Format:** 30.0 seconds · 16:9 Full HD (`1920×1080` rendered from `1280×720` @ `1.5×` DPR) · 30 fps (900 frames) · 48 kHz Stereo
**Creative Direction:** Maritime Post-Apocalyptic Survival Thriller meets Vintage Heritage Cartography — lamp-lit survey charts, billowing domain-warped fog of war, brass foghorns and bowed cello dread, razor-sharp voiceover splicing from the full voiced cast, and Steam launch-trailer rhythmic escalation.
**Production Principle:** 100% live engine, real production components, and real game voice acting. Every frame is rendered by the real Threlte 3D chart (`Board.svelte` / `Scene.svelte` / `Fog.svelte`), real `@repo/game` campaign snapshots (`campaignAt`), real 3D pawn vehicles (`Vehicle.svelte`), real character sheets (`CharacterSheet.svelte`), real packages & perforated dossier doors (`Crate.svelte` / `DossierDoor.svelte`), real map-cropped City, Companion, Event, Epidemic & Hollow Men cards (`PlayerCard.svelte` / `InfectionCard.svelte`), the real Frequency Scanner (`ScannerDialog.svelte`), and real spliced voice lines from `apps/ui/static/voices/*.mp3` and `apps/ui/static/sfx/scream-1.mp3`.

---

## Multi-Track Timeline & Audio Architecture

Built on a declarative multi-track timeline engine (`apps/ui/src/lib/trailer/timeline.ts`) where **Shots**, **Spliced Voice Clips**, **3D FX / Foley Impacts**, **3D Vehicles & Supply Cubes**, and **Supercards** share one compiled single source of truth:

- **Key & Tempo:** D Minor / D Aeolian (`D2 = 73.42 Hz`, matching Season 2's `adrift` & `reckoning` campaign tones) at 112 BPM, shifting into F# Phrygian / B Locrian crisis tension and resolving in a colossal maritime foghorn braam & iron ship-bell toll.
- **Automatic Voice Sidechain Ducking:** Every spliced voice clip automatically drives a smooth attack/release sidechain envelope on the procedural music bus so every syllable cuts through with theatrical clarity.
- **Spliced Game Voice Track (12 sample-accurate splices across 5 cast voices + scream):**
  1. `0.04s – 3.56s` · **The Chronicler** (`01_01_01.mp3` @ `1.76s–5.28s`): *"Seventy-one years after the Fall."*
  2. `3.62s – 7.08s` · **Dr. Tomas Renn** (`bark_connected_1.mp3` @ `0.24s–3.70s`, shortwave radio EQ): *"Another city on the grid… They can hear us again."*
  3. `8.30s – 9.42s` · **Exposure Scream** (`sfx/scream-1.mp3` @ `0.00s–1.12s`): Scar scratch-off impact scream.
  4. `9.34s – 12.42s` · **Kai "Sparks" Osei** (`bark_hollow_1.mp3` @ `0.24s–3.32s`, shortwave radio EQ): *"Movement on the scopes. Hollow Men—and they're not passing through."*
  5. `12.58s – 13.90s` · **Kai "Sparks" Osei** (`08_04_01.mp3` @ `1.84s–3.16s`, scanner EQ): *"The Frequency Scanner is live."*
  6. `14.32s – 16.18s` · **Dr. Tomas Renn** (`09_03_02.mp3` @ `7.38s–9.24s`): *"Step two is no longer safe!"*
  7. `16.26s – 18.14s` · **Dr. Tomas Renn** (`09_03_02.mp3` @ `9.70s–11.58s`): *"They are coming back into play!"*
  8. `18.20s – 22.30s` · **The Chronicler** (`door21_01.mp3` @ `4.94s–9.04s`): *"Frankfurt is gone—burned off the chart."*
  9. `22.38s – 23.74s` · **Captain Mara Vance** (`pkg8_02.mp3` @ `3.24s–4.60s`): *"This is no utopia."*
  10. `23.70s – 25.42s` · **Captain Mara Vance** (`pkg8_02.mp3` @ `5.10s–6.82s`): *"This is hell on Earth."*
  11. `26.11s – 28.03s` · **The Chronicler** (`12_05_01.mp3` @ `12.90s–14.82s`): *"The fate of humanity…"*
  12. `28.11s – 29.69s` · **The Chronicler** (`12_05_01.mp3` @ `15.46s–17.04s`): *"…was in your hands."*

---

## Shot-by-Shot Director's Breakdown

| Shot | Time | Duration | Engine State / Surface | Action, Camera & Choreography | Super / Title Copy |
|---|---|---|---|---|---|
| **01 · Cold Open** | `0.00s – 3.30s` | 3.30s | `month1-atlantic` · Sea-Mist Iris → 3D `Board` | Parchment & sea-mist iris tears open onto the fog-shrouded 3D Atlantic havens. Camera cranes up past the South Atlantic Stockpile as 5 golden supply cubes arc into New York, London, Cairo, Lagos & São Paulo. | `YEAR 71 · POST-FALL` → `THE HAVENS ARE ALL THAT REMAIN.` |
| **02 · Part the Fog** | `3.30s – 6.60s` | 3.30s | `month4-expansion` · 3D `Board` (`Fog` live erosion + `Vehicle`) | Tracking dolly east as volumetric 3D Fog of War erodes live off Europe & North Africa. Simultaneously a 3D Ship sails from Northwatch to London, a Supply Truck drives Paris→Istanbul, and an Aircraft banks over Cairo. | `RECON · SEA LANES · SUPPLY LINES` → `PART THE FOG. RECONNECT THE WORLD.` |
| **03 · Forge Your Crew** | `6.60s – 9.20s` | 2.60s | `CharacterSheet` × 3 + live Exposure scratch | Three full-height living survivors slam in with waist-up figures, abilities, home havens & supply cubes; camera zooms onto Kael's exposure box scratching off to a crimson **SCAR** with game scream. | `EXPOSURE · ABILITIES · SCARS` → `FORGE YOUR CREW. RISK EVERYTHING.` |
| **04 · Unseal the Legacy** | `9.20s – 12.30s` | 3.10s | `Crate` + `DossierDoor` + `PlayerCard` + `InfectionCard` | Package 6 lifts its taped lid, Dossier Doors 18, 22 & 55 tear open, map-cropped City cards, Local Resistance Companion & Airlift Event fan out before **Hollow Men Gather** slams center frame. | `8 PACKAGES · 69 DOSSIER DOORS` → `UNSEAL A 12-MONTH MYSTERY.` |
| **05 · Frequency Scanner** | `12.30s – 14.30s` | 2.00s | `ScannerDialog` (live dial sweep) | Push-in on the Frequency Scanner as triangulated bands `9.2`, `9.31`, and `11.88` scratch open sequentially revealing secret Doors `43`, `52`, and `35`. | `SATELLITE TOWERS · RADIO CIPHERS` → `CRACK THEIR FREQUENCIES.` |
| **06 · "2 - It's Wearing Off"** | `14.30s – 18.10s` | 3.80s | 5 × `PlayerCard` (`epidemic` + `wearingOff`) | The iconic September 09-03 twist: 5 Epidemic cards fan across the dark chart as crooked `"2 - It's wearing off"` tape stickers slam violently onto Step 2 one by one. | `SEPTEMBER · DOOR 55` → `THE CURE IS WEARING OFF.` |
| **07 · Frankfurt Falls** | `18.10s – 22.25s` | 4.15s | `month11-cataclysm` · 3D `Board` + `BoardExplosion` | Storm-lit dread lighting drops over Europe & Africa. Supply cubes shatter off London; **Frankfurt** detonates in a fiery 3D crater blast with physical camera shake; green plague shockwaves erupt across **Istanbul** and **Lagos** amid 3D Hollow Men. | `INCIDENTS · HOLLOW MEN · PLAGUE` → `CITIES WILL FALL FOREVER.` |
| **08 · Utopia Betrayal** | `22.25s – 25.25s` | 3.00s | Cast Noir Reveal (`Mara` → `Vey`) | Music cuts to stark heartbeat silence as Captain Mara Vance emerges from dark storm shadow, slashing to defected Hollow Man **Vey** confronting Utopia's secret. | `UTOPIA · PEARL LAB · THE TRUTH` → `12 MONTHS. PERMANENT CONSEQUENCES.` |
| **09 · 4-Beat Climax Surge** | `25.25s – 26.45s` | 1.20s | 4 × `0.30s` Hard Cuts | Four beat-locked war-drum cuts: (1) 3D Airliner over storm Europe, (2) Exposed Carrier Card, (3) 5 Vandalized Epidemics, (4) Triple simultaneous explosions across Utopia, Shanghai & Lake Baikal. | *(Pure rhythmic visual surge)* |
| **10 · Title Slam** | `26.45s – 30.00s` | 3.55s | `month12-finale` · 52-City Globe Pull-Back + Title Lockup | Colossal maritime foghorn braam & ship bell toll slam **PANDEMIC LEGACY: SEASON 2** over the entire glowing 52-location world chart with OPAL, JADE, TOPAZ & PEARL lab sigils, followed by crisp fade to black. | `PANDEMIC LEGACY: SEASON 2` · `12 MONTHS · 2–4 PLAYERS · WEBRTC CO-OP` |

---

## Reproducing & Tuning

- **Interactive Director's NLE Workbench:** Run `bun run dev` and open `/debug/trailer` to scrub across multi-track Shots, Spliced Voices, 3D FX, and Titles, solo/mute Music vs Voices vs SFX, loop any shot, and inspect live `@repo/game` engine telemetry.
- **Automated 1080p MP4 Export:** Run `./scripts/export-trailer.ts` (or `bun run trailer:export`) to deterministically capture all 900 frames at `1920×1080` and mix the procedural 48 kHz score with the real spliced game voice lines into `docs/media/trailer.mp4` and `docs/media/trailer-poster.png`.
