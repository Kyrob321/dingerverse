# Credits — 3D assets (all CC0 / public domain)

All models come from Kenney (www.kenney.nl), released under Creative Commons Zero (CC0 1.0):
http://creativecommons.org/publicdomain/zero/1.0/ — free for personal and commercial use, no permission needed.
Downloaded from the OpenGameArt.org mirrors of Kenney's packs on 2026-11-26. Each pack's own License.txt confirms CC0.

| Pack | Version | Used for | Source |
|---|---|---|---|
| City Kit (Commercial) | 2.1 | Downtown skyline + ride skyscrapers | https://opengameart.org/content/city-kit-commercial |
| Space Kit | 1.0 | Moon craters, rocks, satellites, UFO craft, wormhole portal, meteors | https://opengameart.org/content/space-kit |
| Nature Kit | 2.1 | Magma Bowl rock spires | https://opengameart.org/content/nature-kit |
| Holiday Kit | 2.0 | Brain Freeze snowmen, snowy trees, candy canes, presents | https://opengameart.org/content/holiday-kit |
| Food Kit | 2.0 | Giant ice cream, sundaes, junk food to smash, watermelon ball | https://opengameart.org/content/food-kit |
| Blocky Characters | 2.0 | Batters, pitchers (rigged, with animation clips) | https://opengameart.org/content/blocky-characters |
| Particle Pack | 1.0 | Ball and bat trails and crew auras: flames, smoke, stars, sparkles, lightning, swirls, hearts (`game/assets/balls/fx_*.png`) | https://opengameart.org/content/particle-pack-80-sprites |

## Ball textures — ambientCG (CC0 1.0)

From ambientCG (https://ambientcg.com), all released under CC0 1.0 (https://docs.ambientcg.com/license/). Downloaded 2026-11-26, resized to 256 px.

| Asset | Used for | File |
|---|---|---|
| Lava 004 (colour + emission) | MAGMA CORE ball, MAGMA CLUB bat | `game/assets/balls/lava_color.png`, `lava_glow.png` |
| Ice 004 (colour) | FROSTBITE ball, ICICLE bat | `game/assets/balls/ice_color.png` |
| Leather 037 (normal map) | Leather grain on the BASEBALL | `game/assets/balls/leather_normal.png` |
| Metal 048 C (colour) | Surface detail on the 24K DINGER ball and GOLDEN LUMBER bat | `game/assets/balls/gold_detail.png` |
| Wood 048 (colour) | CLASSIC ASH bat | `game/assets/balls/wood_ash.png` |
| Wood 051 (colour) | MIDNIGHT MAPLE bat | `game/assets/balls/wood_maple.png` |

Processing: `blender/build_libs.py` (Blender 5.3, headless) imports the packs, joins each model, puts the pivot at
bottom-centre, dedupes textures and exports per-planet GLB libraries to `game/assets/`. Raw packs live in
`assets-src/` (git-ignored). Everything else (code, sounds, UI, characters' helmets/bats, the balls' shine maps) is original.

## Locker turntable — ambientCG (CC0 1.0)

| Asset | Used for | Source |
|---|---|---|
| Diamond Plate 008 C | Crew turntable in the locker (`game/assets/balls/plate_color.png`, `plate_normal.png`, resized to 256 px) | https://ambientcg.com/view?id=DiamondPlate008C |


## Fonts — Google Fonts (SIL Open Font License 1.1)

Loaded from Google Fonts (https://fonts.google.com). OFL 1.1: https://openfontlicense.org

| Font | Designer | Used for |
|---|---|---|
| Bungee | David Jonathan Ross | Logo, buttons, headings, the intro greeting |
| Bungee Shade | David Jonathan Ross | Display lettering |
| Barlow Condensed | Jeremy Tribby | Body text, stats, small print |

## Code libraries (MIT License), served by jsDelivr

| Library | Version | Used for | Source |
|---|---|---|---|
| three.js | 0.170.0 | All 3D rendering | https://threejs.org · https://github.com/mrdoob/three.js |
| qrcode-generator | 1.4.4 (Kazuhiko Arase) | The "play on your phone" QR code | https://github.com/kazuhikoarase/qrcode-generator |

## Music and sound

All sound effects and music are synthesized in the browser by the game's own code (no audio files).
The intro melody is "We Wish You a Merry Christmas", a traditional English carol in the public domain.

## Tools

Blender (https://www.blender.org, GPL) was used offline to prepare the models; nothing from Blender ships with the game.

- Home-screen icon (game/icons/*.png): original art drawn in code for this game (game/tests/icon.js).

## Music — made with Suno

The four music layers (`game/assets/music/stomp|riff|hook|lead.m4a`) were generated with Suno (https://suno.com,
model v6-mini, Free plan) on 2026-12-09 from text prompts written for this game, then cut into bar-locked
loops by `tools/music/build_loops.py`. Free-plan Suno songs are for non-commercial use with attribution;
Dingerverse is free and credits Suno in HOW TO PLAY. Song pages: stomp 02f71a0b, riff 1f49fc89,
hook bb78a93d, lead d8837f2b (suno.com/song/<id>).
