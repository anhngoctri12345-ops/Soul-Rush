# Soul Rush 3D — The Horned Gale, Kuroda

A Dark Souls II / Sekiro–inspired 3D third-person Boss Rush duel built with vanilla ES modules and **Three.js `0.187.0`** (`RoomEnvironment` IBL, selective HDR `UnrealBloomPass`, organic sculpted character rigs, quaternion pose blending, grounded Jump + Plunging Attacks, Roll-Only AOE attacks across 3 Kuroda phases, and a live `GFX: HIGH / LOW` toggle).

## Running Locally (HTTP Required)
Because this project uses browser ES-module `importmap`s, launch it over **HTTP** (local static server or GitHub Pages) rather than opening `index.html` via `file://`.

Quick testing query flags:
- `?phase=2` — Start directly in **Phase II: Storm Unsheathed** (`≤ 65%` HP, `170` Posture)
- `?phase=3` — Start directly in **Phase III: Eclipse of the Horned Gale** (`≤ 30%` HP, `200` Posture)
- `?debug=1` — Show live Kuroda AI habit-memory & neutral stance readout (`Tempo 1.00x`, `Stance`, `hugTimer`, `parrySpamRate`, `deflectWindow`)

## Controls
- `WASD` / Arrow Keys — Free camera-relative movement (or circular lock-on strafe)
- `Left-Click` — Instant 3-Hit Light Slash Combo (`0.18 s` combo-reset pause after Slash 3; `Air Light Slash` while mid-air)
- `Left Shift + Left-Click` or `Q` — *Ichimonji* Heavy Overhead Cleave (`Plunging Heavy Slam` while mid-air)
- `Right-Click` — Widened *Sekiro* Deflect (`0.34 s` fresh window, gentle spam decay `0.27 s` / `0.21 s`; `0.24 s` whiff lockout). Hold or block slightly late for **0 HP damage Guard** (strictly Posture penalty `+20..+34`, faster `30/s` recovery while holding Guard calmly). *Perfect Deflect adds only `+6` Posture and caps safely at `99/100`.*
- `E` — Grounded Thrust Lunge
- `F` — Grounded Jump (`0.70 s` snappy arc, clears low ground shockwave ripples, enables Air Slash & Plunging Heavy Slam)
- `Space` — Dodge Roll (`0.46 s`, `0.28 s` i-frames, no stamina cost — the ONLY defense against Kuroda's Roll-Only AOE blasts!)
- `R` — Healing Gourd (`4` charges, `+45%` HP, grounded only)
- `Tab` or `Middle-Click` — Toggle Lock-On / Free 360° Camera
- `Left-Click` or `E` near staggered Kuroda — Critical Deathblow (`150` dmg)
- Top-Right HUD: `GFX: HIGH / LOW`, `SFX (M)`, `HUD (U)`, `Hints (H)`, `Pause (Esc)`
