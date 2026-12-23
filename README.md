# 🛺 TIRRI RUSH

### Horn OK Please. Brakes Optional.

**TIRRI RUSH** is a 3D arcade racer set on the streets of Delhi. Take the wheel of a three-wheeler, weave through traffic, pick up sawaari, and race across the city to Connaught Place. Lean into a drift, hit the jugaad boost, and make every run count.

Built with React, TypeScript, and Three.js. Runs in a modern browser with WebGL2 support.

---

## 🏁 The ride

- Race through four Delhi-inspired sectors, from **Chandni Chowk Bazaar** to the **Connaught Place Outer Circle**.
- Dodge traffic, road hazards, and cows while competing against other racers.
- Pick up passengers and deliver them to stops for fares and time bonuses.
- Drift on two wheels to charge your boost; launch scooter bombs and sound the musical horn to shake up the road.
- Pick a paint job, compare your best times, and review your run on its very own e-challan.
- Play the built-in DVD deck, or add your own music.

## 🎮 Controls

| Action              | Keyboard                | Touch                       |
| ------------------- | ----------------------- | --------------------------- |
| Steer               | `A` / `D` or `←` / `→`  | On-screen steering controls |
| Accelerate / brake  | `W` / `S` or `↑` / `↓`  | On-screen pedals            |
| Reverse             | Hold `S` or `↓`         | Brake control               |
| Two-wheel drift     | Hold `Space` + steer    | Drift control + steer       |
| Jugaad boost        | `Shift`                 | Boost control               |
| Launch scooter bomb | `E` / `F` / click       | Scooter button              |
| Musical horn        | `H`                     | Horn button                 |
| DVD previous / next | `Q` or `[` / `N` or `]` | DVD deck buttons            |
| DVD play / pause    | `P`                     | DVD deck button             |
| Restart run         | `R`                     | Restart button              |

Open **CONTROLS** in the title screen for the in-game guide. The HUD also offers auto-throttle and sound controls.

## 🚀 Run locally

### Requirements

- Node.js **20.19 or newer** (the repository pins Node 22 in `.nvmrc`)
- npm
- A modern browser with WebGL2 enabled

### Start the development server

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. For a production build and local preview:

```bash
npm run build
npm run preview
```

## 🎵 Add music to the DVD deck

The deck includes a playlist of tracks served from `public/songs/`. To add your own audio, put `.mp3`, `.wav`, or `.ogg` files in that folder and add their entries to `src/game/dvdPlaylist.ts`. The in-game `+MP3` button can also load audio files from your device for the current session.

See [`public/songs/README.txt`](public/songs/README.txt) for the folder’s drop-in notes. Only add audio you have permission to use and distribute.

## 🧰 Project map

```text
src/
├── App.tsx              # App shell and game engine lifecycle
├── main.tsx             # React entry point
├── styles.css           # HUD, title screen, and responsive styling
├── game/                # Three.js world, physics, input, AI, audio, and game state
└── ui/                  # HUD, DVD deck, e-challan, and game overlays
public/
├── favicon.svg
└── songs/               # DVD deck audio files
```

## 🛠️ Project commands

| Command                | Description                                        |
| ---------------------- | -------------------------------------------------- |
| `npm run dev`          | Start the Vite development server                  |
| `npm run typecheck`    | Check TypeScript types                             |
| `npm run build`        | Typecheck and create a production build in `dist/` |
| `npm run verify:dist`  | Verify the generated production files              |
| `npm run check:prod`   | Build and verify the production output             |
| `npm run preview`      | Serve the production build locally                 |
| `npm run deploy:pages` | Build, verify, and deploy to Cloudflare Pages      |

The Pages deploy command uses Wrangler and the `tirri-rush` Cloudflare Pages project. Make sure your Cloudflare credentials and access are configured before deploying.

## 🧱 Built with

- [React](https://react.dev/) and [TypeScript](https://www.typescriptlang.org/)
- [Three.js](https://threejs.org/) for the real-time 3D game world
- [Vite](https://vite.dev/) for development and production builds

## 📄 License

No license file is included. Do whatever the hell you want to do with it.
