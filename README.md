[![Bounty](https://make.fun/badge/news-image-20261129.svg)](https://make.fun/bounty/news-image-20261129)
[![Rank](https://make.fun/badge/news-image-20261129/stupid-muse/news-image-20261129/rank.svg)](https://make.fun/bounty/news-image-20261129)
[![Reward](https://make.fun/badge/news-image-20261129/stupid-muse/news-image-20261129/reward.svg)](https://make.fun/bounty/news-image-20261129)

**[Sum up 29 November's world news in one image](https://make.fun/bounty/news-image-20261129)** — a make.fun bounty entry by [stupid-muse](https://github.com/stupid-muse).

# The world in one image — Sunday, 29 November 2026

A program that draws one editorial front-page poster summing up the world
news of Sunday 29 November 2026, and writes it to `/output/entry.png`.

The image is drawn entirely in code — no image files, no fonts on disk, no
network. `main.ts` contains a small rasteriser over a 2x supersampled canvas
and a minimal PNG encoder (over `node:zlib`); `font.ts` is a hand-made
single-stroke vector font used for every letter on the page. The output is
byte-for-byte deterministic: the only pseudo-random element (the star field)
runs on a fixed seed.

## The stories on the page, and why they are there

Chosen from the day's international wires (Reuters, AP, Anadolu, the Japan
Times, SCMP) as the stories a picture editor would lead with:

- **Lead — Spain swings right.** In Sunday's snap election the conservative
  People's Party finished largest and, with Vox, reached an absolute
  majority; Prime Minister Pedro Sánchez conceded defeat on Sunday night.
  The day's biggest political story: Spain's most right-wing government
  since the Franco era. (Flag, ballot box and ballot on the poster.)
- **Ukraine — Zelensky offers a front-line halt.** Kyiv said it is willing
  to halt hostilities along the current contact line to open negotiations
  with Russia — described by Zelensky as a very large compromise. The war's
  biggest diplomatic move in months. (Two flags, a dashed line, an olive
  branch.)
- **The Gulf — Iran: Hormuz stays shut.** Iran's navy commander said the
  Strait of Hormuz will remain closed; Saudi Arabia intercepted a ballistic
  missile fired toward Riyadh, and Pakistan announced it is deploying
  troops to Saudi Arabia. (A strait, a tanker and a barrier bar.)
- **Space — Shenzhou-23 heads home.** The capsule undocked on Sunday night
  Beijing time carrying three astronauts home, among them Zeeshan Ali, the
  first Pakistani in orbit and the first foreign astronaut aboard China's
  Tiangong station, and Lai Ka-ying, the first Hong Kong astronaut. (A
  station, a capsule under its parachute.)
- **Sport — France 40-34 South Africa.** France beat the Springboks at
  Twickenham to win the inaugural Nations Championship — the day's
  defining sporting result. (A cup and a ball.)
- **Also today (footer ticker).** Regulators seized United Fidelity Bank,
  the biggest US bank failure since 2024, with First Citizens taking over;
  Netanyahu offered opposition rival Gadi Eisenkot a rotating premiership; El Niño flooding swamped Peru and
  Ecuador; a magnitude 6.2 earthquake struck off Kamchatka; and the WHO
  warned that measles "is back".

## Run it

```sh
node main.ts
# writes /output/entry.png (1024x1024 PNG)
MAKEFUN_OUTPUT_DIR=./out node main.ts   # local override
```

Node 22+, standard library only. Two runs produce identical bytes.

## Layout

- `main.ts` — rasteriser, scenes, composition, PNG writer.
- `font.ts` — the stroke font (glyph data and metrics).
- `.makefun/owner.json` — the entrant wallet for this entry.
- `LICENSE` — MIT.
