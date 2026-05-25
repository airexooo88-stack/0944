# NIGHTDRIFT

Atmospheric low-poly arcade racing game running in the browser.
Built with **Vite + TypeScript + Three.js**, custom arcade vehicle physics, post-processed for a night-time PSX-inspired feel.

## Running locally

```bash
pnpm install      # (npm install / yarn also fine)
pnpm dev          # starts Vite dev server on http://localhost:5173
```

Other commands:

```bash
pnpm build        # type-check + production bundle (dist/)
pnpm typecheck    # tsc --noEmit
pnpm lint         # eslint src/**/*.ts
pnpm preview      # serve the built bundle
```

## Controls

| Action      | Keys                          |
|-------------|-------------------------------|
| Accelerate  | `W` / `↑`                     |
| Brake/Reverse | `S` / `↓`                   |
| Steer       | `A` `D` / `←` `→`             |
| Handbrake (drift) | `Space` or `Shift`      |
| Respawn     | `R`                           |
| Start race  | `Enter`, `Space`, or menu button |

## Architecture

```
src/
  core/         Game loop, config, clock, math
  scene/        Scene assembly, Track (Catmull-Rom), Environment, Sky
  vehicle/      CarMesh (procedural geometry), Vehicle (arcade physics)
  camera/       ChaseCamera (spring-damped follow)
  input/        InputManager (keyboard, gamepad-ready)
  ai/           AIDriver (waypoint racing-line follower)
  state/        RaceState (phase machine, checkpoint + lap counting)
  postfx/       Film grain + vignette + slight chromatic aberration
  ui/           Menu, HUD, FinishOverlay
  styles/       main.css
```

The game runs a **fixed 120 Hz physics step** decoupled from variable-rate rendering.

## Status

First vertical slice: track, vehicle, chase camera, 1 AI opponent, HUD, race start/lap/finish loop, post-FX.
See conversation thread for what's next.
