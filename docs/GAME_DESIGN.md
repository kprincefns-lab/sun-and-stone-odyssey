# SUN & STONE: ODYSSEY — Game Design & Technical Architecture

> A mobile-first 2D side-scrolling Action-Platformer & Open-World Metroidvania inspired by *Hollow Knight: Silksong* and *Dead Cells*, blending Ancient Mesoamerican (Aztec & Maya) and Ancient African (Great Zimbabwe, Kush/Meroë, Benin Empire, Lalibela & Timbuktu) civilizations with instant 2-Player Cross-Phone Co-op via QR Code.

---

## 1. Technical Stack & Mobile Fullscreen Architecture

- **Framework:** Next.js (App Router, TypeScript) + Tailwind CSS (Vercel zero-config deploy).
- **Engine:** Custom 60 FPS HTML5 `<canvas>` 2D tile-based engine (`1/60s` fixed timestep accumulator, `window.devicePixelRatio` Retina scaling, multi-layer parallax backgrounds, dynamic 2D additive glow/lighting particles, velocity-based camera look-ahead, and boss-arena framing).
- **Mobile Fullscreen & PWA:**
  - Viewport locked to `100dvh × 100dvw` with `viewport-fit=cover`, CSS `env(safe-area-inset-*)` padding, `touch-action: none`, `overscroll-behavior: none`, `user-select: none`.
  - 1-tap Fullscreen + `screen.orientation.lock('landscape')` button for Android/Desktop.
  - Screen Wake Lock (`navigator.wakeLock.request('screen')`) active during gameplay.
  - `public/manifest.json` configured with `"display": "standalone"` and `"orientation": "landscape"`.
  - Non-intrusive iOS Safari "Add to Home Screen for Fullscreen" banner when detected in non-standalone Safari.
- **Persistence:** `localStorage` key `sun_and_stone_save_v1` storing discovered rooms, unlocked traversal relics, collected artifacts, equipped 3 artifact slots, discovered lore tablets, unlocked weapons, defeated bosses, and player loadouts, with JSON/base64 Export & Import save code support.

---

## 2. Silksong Acrobatics & Dead Cells Combat Constants

### Movement & Platforming Physics (Fixed `dt = 1/60s`, `TILE_SIZE = 40px`)

| Parameter | Value | Purpose |
|---|---|---|
| Gravity | `1680 px/s²` | Crisp, readable arc |
| Max Fall Speed | `780 px/s` | Controlled terminal velocity |
| Run Speed | `310 px/s` | Snappy horizontal pace |
| Ground Acceleration / Friction | `2600 / 2200 px/s²` | Instant stop-start responsiveness |
| Jump Velocity | `-615 px/s` | Variable height (`vy *= 0.48` on early release) |
| Coyote Time | `100 ms` (`0.10s`) | Forgiving ledge jumps |
| Jump Input Buffer | `120 ms` (`0.12s`) | Pre-landing buffered jumps |
| Auto-Ledge Mantle | Top `14px` of solid ledge | Automatic upward vault so players never snag |
| Wall Slide Max Speed | `135 px/s` | Controlled wall descent with dust trail |
| Wall Jump Impulse | `(±360, -580) px/s` | Crisp Silksong-style vertical climbs |
| Downward Pogo Bounce | `-540 px/s` + resets dash | Attack downward mid-air to bounce off enemies, spikes, and grapple rings |

### Unlockable Traversal Relics

1. **Jaguar Wind-Dash** (`dash`) — Unlocked in **Chinampa Causeway** `(1,0)` (and preview-accessible via relic shrine in Tenochtitlan): `0.17s` burst at `760 px/s` with `0.22s` invulnerability frames (`i-frames`), gold-jade afterimages, and pass-through of enemies & projectiles (`0.55s` cooldown).
2. **Obsidian Silk-Grapple** (`grapple`) — Unlocked in **Glowing Cenote Vault** `(2,1)`: Fires a golden silk-obsidian tether (`340px` range) onto carved serpent rings, lanterns, or airborne enemies, zipping the player at `880 px/s` with momentum boost at release.
3. **Apedemak Sun-Slam** (`slam`) — Unlocked in **Starlit Burial Chamber** `(4,1)`: Mid-air down+skill dive at `960 px/s` that shatters cracked stone floors (`CRACKED_FLOOR` tiles) and triggers a golden shockwave dealing heavy AoE damage.

### Combat Feel & Telegraph System

- **Hit-Stop Freeze Frames:** `35ms` on melee crits/heavy strikes, `50ms` on perfect parries, elemental detonations, and boss staggers.
- **Enemy Attack Telegraphs:** Every hostile attack displays a `0.35s` bright yellow→red `!` warning glint and wind-up flash prior to active hitboxes so players can Dodge-Roll (`dash`) or Parry (`secondary` with shield / timed counter).
- **Parry-Stun:** Parrying within the `0.22s` active window reflects projectiles, stuns melee attackers for `1.4s`, restores `15` stamina/energy, and triggers a `50ms` hit-stop + metallic ring SFX.
- **Healing Gourd:** `3` charges (heals `45%` Max HP), refills automatically at **Solar Ley-Gate Shrines** (which also act as fast-travel/respawn anchors).

---

## 3. Weapon Arsenal (12 Authentic Weapons)

Rarity tiers: `Common` (`1.0×`), `Rare` (`1.22×`), `Relic` (`1.45×`).
Affixes: `bleed` (stacking DoT), `venom` (poison + slow), `solar` (burn burst), `shock` (chain stun arc).

| ID | Name | Slot | Damage | Range / Speed | Affix | Signature Trait |
|---|---|---|---|---|---|---|
| `macuahuitl` | Aztec Macuahuitl | Primary | 26 | 72px / 0.34s | Bleed | Wide obsidian cleave + bleed stacks |
| `jade_daggers` | Jade Cenote Twin-Daggers | Primary | 15 | 52px / 0.19s | Venom | Rapid 3-hit Silksong flurry + +35% pogo bounce dmg |
| `zulu_iklwa` | Zulu Iklwa & Hide Shield | Primary | 22 | 76px / 0.28s | Bleed | Fast spear thrust; holding Secondary triggers Shield Parry-Stun |
| `shango_oshe` | Yoruba Shango Double-Axe (Oshé) | Primary | 38 | 82px / 0.48s | Shock | Heavy thunder slam + chain lightning to nearby foes |
| `benin_halberd` | Benin Cast-Bronze Halberd | Primary | 30 | 98px / 0.40s | Solar | Sweeping royal arc hitting overhead & front |
| `kush_shotel` | Kushite Iron Shotel | Primary | 25 | 68px / 0.30s | Solar | Curved blade ignores enemy guards + ignites |
| `lalibela_glaive` | Lalibela Solar Glaive | Primary | 34 | 94px / 0.36s | Solar | Radiant crescent wave extends melee reach |
| `mayan_atlatl` | Mayan Atlatl | Secondary | 24 | 540px / 0.38s | Bleed | High-velocity armor-piercing dart |
| `mambele_kpinga` | Central African Mambele (Kpinga) | Secondary | 20 | 320px / 0.44s | Venom | Multi-blade boomerang piercing both ways |
| `nubian_bow` | Nubian Composite Bow | Secondary | 22 | 640px / 0.32s | Solar | Rapid shots + piercing solar shaft on 3rd shot |
| `obsidian_sling` | Tenochca Obsidian Sling | Secondary | 28 | 420px / 0.46s | Solar | Lobbed volcanic orb with splash impact |
| `zimbabwe_chakram` | Soapstone Sun-Chakram | Secondary | 21 | 480px / 0.36s | Shock | Ricochets off walls and between enemies |

### 2-Player Elemental Synergies

- **Venom + Shock → Storm Detonation:** `45` bonus AoE damage, electric emerald shockwave, `1.2s` stun.
- **Bleed + Solar Burn → Crimson Flare:** `52` bonus burst damage, fiery crimson nova, refreshes burn.
- **Shock + Solar Burn → Supernova Arc:** Chains `36` solar lightning to up to 3 nearby enemies.
- **Venom + Bleed → Miasma Rupture:** Leaves a `3s` corrosive mist dealing continuous damage.

---

## 4. Interconnected Metroidvania World Map (`src/data/worldMap.ts`)

Grid layout: **6 Biomes × 3 Interconnected Chambers = 18 Rooms** (`28×16` tiles = `1120×640` world units per standard room, boss arenas `32×16`).

```
Row 0:  [0,0 Tenochtitlan Plaza] — [1,0 Chinampa Causeway] — [2,0 Quetzalcoatl Temple] — [3,0 Zimbabwe Towers] — [4,0 Great Enclosure] — [5,0 Savanna Watch] — [6,0 Benin Ramparts] — [7,0 Hall of Plaques]
                                          |                        |                        |                        |                        |                                              |
Row 1:                             [1,1 Tikal Canopy]     — [2,1 Glowing Cenote]         [3,1 Meroë Descent]  — [4,1 Starlit Chamber]  — [5,1 Kush Royal Vault]  [6,1 Lalibela Descent] — [7,1 Oba's Citadel]
                                          |                                                                                                                               |
Row 2:                             [1,2 Jade Sanctum]                                                                                                          [6,2 Sankore Vault]   — [7,2 Eclipse Altar]
```

### Room Registry & Progression Gates

| Coord | Room ID | Biome | Key Features & Secrets |
|---|---|---|---|
| `(0,0)` | `tenoch_plaza` | Tenochtitlan (Aztec) | Spawn, Solar Ley-Gate, Tutorial Chest (Atlatl), Lore Tablet #1, Piedra del Sol Artifact (hidden high ledge), Breakable wall east |
| `(1,0)` | `tenoch_causeway` | Tenochtitlan (Aztec) | **Jaguar Wind-Dash Relic Pedestal**, Chinampa thin platforms, Lore #2, Breakable secret wall → Coyolxauhqui Disc Artifact |
| `(2,0)` | `tenoch_temple` | Tenochtitlan (Aztec) | **Mini-Boss: Obsidian Jaguar Warden**, Weapon Chest (Zulu Iklwa), Lore #3, Exits East (Zimbabwe) & Down (Tikal) |
| `(1,1)` | `tikal_canopy` | Tikal (Maya) | Vertical jungle pyramid, vine platforms, Venom Stalkers, Weapon Chest (Jade Daggers), Lore #4 |
| `(2,1)` | `tikal_cenote` | Tikal (Maya) | **Obsidian Silk-Grapple Relic Pedestal**, Glowing cenote water, Breakable mossy wall → Dresden Codex Artifact, Lore #5 |
| `(1,2)` | `tikal_sanctum` | Tikal (Maya) | **Boss: Feathered Cenote Serpent**, Pakal's Jade Mask Artifact, Palenque Sun Tablet Artifact, Lore #6 |
| `(3,0)` | `zimbabwe_approach` | Great Zimbabwe | Sweeping granite arches, Solar Ley-Gate, Weapon Chest (Mambele Kpinga), Lore #7 |
| `(4,0)` | `zimbabwe_enclosure` | Great Zimbabwe | Grapple ring chasm, secret high masonry alcove → Soapstone Bird Artifact, Weapon Chest (Chakram), Lore #8 |
| `(5,0)` | `zimbabwe_watch` | Great Zimbabwe | **Mini-Boss: Granite Lion Sentinel**, Weapon Chest (Nubian Bow), Lore #9, Exits East (Benin) & Down (Meroë) |
| `(3,1)` | `meroe_descent` | Meroë (Kush) | Steep Nubian sandstone shafts, glowing iron forge vents, Weapon Chest (Kushite Shotel), Lore #10 |
| `(4,1)` | `meroe_chamber` | Meroë (Kush) | **Apedemak Sun-Slam Relic Pedestal**, Cracked floor → Queen Amanishakheto's Gold Armlet Artifact, Lore #11 |
| `(5,1)` | `meroe_vault` | Meroë (Kush) | **Boss: Apedemak Lion-Colossus**, Meroë Royal Iron Ankh Artifact, Lore #12 |
| `(6,0)` | `benin_ramparts` | Benin Empire | Red-earth battlements, storm lightning pylons, Solar Ley-Gate, Weapon Chest (Benin Halberd), Lore #13 |
| `(7,0)` | `benin_plaques` | Benin Empire | Dash + Grapple gauntlet, Breakable bronze wall → Queen Idia Ivory Mask Artifact, Weapon Chest (Shango Oshé), Lore #14 |
| `(7,1)` | `benin_citadel` | Benin Empire | **Boss: Storm-Forged Leopard Warden**, Ife Bronze Head Artifact, Lore #15, Exit West (Lalibela) |
| `(6,1)` | `lalibela_descent` | Lalibela & Timbuktu | Downward-carved red-tuff monolith shaft, Cracked floor shortcut, Weapon Chest (Lalibela Glaive), Lore #16 |
| `(6,2)` | `timbuktu_vault` | Lalibela & Timbuktu | Glowing star-manuscript chamber, Solar Ley-Gate, Sankore Astronomy Manuscript Artifact, Lalibela Cross Artifact, Lore #17 |
| `(7,2)` | `eclipse_altar` | Lalibela & Timbuktu | **Final Boss: Eclipse Sovereign of Sun & Stone**, Relic Vault Chest, Lore #18 |

---

## 5. Artifacts & Historical Lore Codex (`src/data/artifactsLore.ts`)

12 Collectible Artifacts (3 equippable Artifact Slots granting live gameplay perks) + 18 Carved Lore Tablets. Every Codex entry clearly separates **Real Historical Fact** from **Mythological Lore**.

1. **Piedra del Sol (Aztec Sun Stone)** — `+18% Solar & Fire Damage`
2. **Coyolxauhqui Monolith Disc** — `+12% Dash Distance & -15% Dash Cooldown`
3. **Dresden Codex (Maya Astronomy)** — `Reveals nearby breakable walls & secret chests on minimap`
4. **Pakal's Jade Funerary Mask** — `+25 Max HP & +1 Healing Gourd Charge`
5. **Palenque Tablet of the Sun** — `+20% Aerial Pogo & Jump Attack Damage`
6. **Great Zimbabwe Soapstone Bird** — `+15% Movement Speed & Higher Wall-Jump`
7. **Queen Amanishakheto's Gold Armlet** — `+20% Crit Chance & Gold/Loot Magnetism`
8. **Meroë Royal Iron Ankh** — `Partner Revive 2× faster & +25% Revive HP`
9. **Queen Idia's Benin Ivory Mask** — `+0.10s Parry Window & +30% Parry Counter Damage`
10. **Ife Cast-Bronze Head** — `+22% Elemental Synergy Detonation Damage`
11. **Timbuktu Sankore Star Manuscript** — `+25% Secondary / Ranged Weapon Speed & Damage`
12. **Lalibela Rock-Hewn Processional Cross** — `Regenerate 1 HP/sec while standing still & +15% Damage Reduction`

---

## 6. 2-Player Cross-Phone Co-op Protocol (`src/net/coopManager.ts`)

- **Room Code Format:** `SUN-XXXX` (4 uppercase alphanumeric characters excluding ambiguous `0/O/1/I`).
- **QR Code Join URL:** `https://<origin>/?join=SUN-XXXX`.
- **Transport Architecture:**
  - **Primary:** PeerJS WebRTC DataChannel (`peerjs`) with peer ID `sunstone-v1-<ROOM_CODE>` for direct cross-phone P2P over the internet on Vercel.
  - **Automatic Resilient Fallback:** Same-origin lightweight signaling/relay endpoint `/api/coop` (Next.js App Router route) used automatically if public PeerJS signaling is unreachable (e.g., strict enterprise firewalls or sandboxed CI/Playwright testing), ensuring seamless 2-device sync across separate browser contexts and phones.
- **Authoritative Tick & Snapshot Cadence:**
  - Host runs world simulation at `60 Hz` and broadcasts compact `WorldSnapshot` JSON packets at `25–30 Hz` containing: `roomId`, `tick`, `players[2]`, `enemies[]`, `projectiles[]`, `drops[]`, `chests[]`, `effects[]`, `pings[]`, `synergies[]`.
  - Guest transmits `InputPacket` at `30 Hz` (and immediately on discrete presses): `{ seq, moveX, aimX, aimY, jump, jumpPressed, dashPressed, atk1Pressed, atk2Pressed, grapplePressed, interactHeld, interactPressed, healPressed, dropPressed, warpPressed, pingType }`.
  - Guest interpolates remote entities smoothly while predicting local movement for responsive touch controls.
- **Co-op Interactions:**
  - **Partner Revive:** Downed player enters kneeling spirit form; partner holds `INTERACT` within `65px` for `2.0s` (progress ring rendered above body) to revive at `50%` HP.
  - **Weapon Drop & Trade:** Swap/Drop button drops spare weapon as a glowing world pickup; partner presses `INTERACT` to equip.
  - **Warp to Partner:** 1-tap warp button teleports player beside partner (even across room transitions).
  - **Emote Pings:** Radial/bar quick pings (`Secret!`, `Loot!`, `Heal!`, `Boss!`) visible as directional markers on HUD & world.

---

## 7. Art & Audio Asset Pipeline

- **Generated Visuals (`public/assets/`):**
  - 6 Biome Parallax Backdrops (`bg_tenochtitlan.png`, `bg_tikal.png`, `bg_zimbabwe.png`, `bg_meroe.png`, `bg_benin.png`, `bg_lalibela.png`)
  - 2 Playable Heroes (`hero_p1_aztec.png`, `hero_p2_african.png`) with articulated limb/weapon animation in Canvas
  - 6 Enemy & Boss Sprites (`enemy_jaguar.png`, `enemy_serpent.png`, `enemy_granite.png`, `enemy_anubis_lion.png`, `enemy_bronze_leopard.png`, `boss_eclipse.png`)
  - 6 Tile Textures & Interactive Props (`tile_aztec.png`, `tile_maya.png`, `tile_zimbabwe.png`, `tile_meroe.png`, `tile_benin.png`, `tile_lalibela.png`, `chest.png`, `shrine.png`)
  - Artifact Relic Sheet (`artifacts_sheet.png`) cleaned via `scripts/process_sprites.py`
- **Procedural Audio (`public/audio/` via `scripts/generate_audio_assets.py`):**
  - Looping biome BGM tracks blending pentatonic clay flutes, teponaztli wood drums, djembe/dunun bass rhythms, and balafon arpeggios.
  - High-impact combat & UI WAV SFX (`slash.wav`, `heavy_hit.wav`, `parry.wav`, `bow.wav`, `dash.wav`, `grapple.wav`, `slam.wav`, `jump.wav`, `chest.wav`, `artifact.wav`, `synergy.wav`, `hurt.wav`, `revive.wav`).
