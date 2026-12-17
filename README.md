# Turbo Tails

**[Play Turbo Tails in your browser](https://savusavu.github.io/turbo_tails/)**

Use a phone, tablet, or desktop browser with WebGL 2. For offline play, download [index.html](https://github.com/SavuSavu/turbo_tails/raw/refs/heads/main/index.html) and open it locally. The game includes all artwork, fonts and code in one file.

Choose the circuit with the flag button at the bottom right or the left and right arrow keys. Select **Single Player** for seven computer opponents or **Split Screen** for a local two-player race with six computer opponents.

## Phone controls

Start a race to use touch steering. Hold the left or right arrow and slide between them to change direction. Auto-acceleration is on by default. Hold **Brake** to slow down or reverse, hold **Drift** while turning, and tap the item above the pedals to use it.

For gyro steering, open **Touch / Tilt** on the title screen or **Pause → Steering** during a race. Hold the phone in your normal playing position, tap **Tilt**, and allow motion access if prompted. Turn the phone like a steering wheel. Tap **Recenter** to set a new straight-ahead position. Open the HTTPS game link for tilt. Touch steering stays available if the browser cannot provide motion readings.

Turn off **Auto-accelerate** in the same menu to use a manual **Gas** button. This preference is saved on your device.

In split-screen, each player gets separate touch buttons. Tilt steers P1 only. A connected gamepad replaces the touch controls for its assigned racer. Landscape gives both players more space.

## Keyboard and controller

| Action | Player 1 | Player 2 | Standard gamepad |
| --- | --- | --- | --- |
| Accelerate | W | ↑ | RT or A |
| Brake, then reverse | S | ↓ | LT or B |
| Steer | A / D | ← / → | Left stick or D-pad |
| Drift | Left Shift | Right Shift | RB or X |
| Use item | Space | Enter | LB or Y |
| Pause | Escape | Escape | Start |

## Power-ups

Drive through a colored token to fill your single item slot. Use **Space** for P1, **Enter** for P2, or **LB / Y** on either gamepad. The order of the four tokens changes from row to row.

| Token | Effect |
| --- | --- |
| Yellow banana | Drops a peel behind your kart. The first other kart to touch it spins out. Unused peels disappear after 14 seconds. |
| Pink rocket | Chases the nearest racer ahead within 180 m. If nobody is in range, you get a short dash instead. |
| Blue shield | Blocks one rocket, peel, or giant cat hit. Expires after seven seconds. |
| Orange turbo | Gives just over two seconds of extra speed. |

Watch for the incoming rocket warning and activate a shield before impact. You can pick up a new item while the shield is active. Dot and Coco also collect and use items.

## Dodging the lucky cat

Twice per lap, a giant waving cat drops into the center of the road and banknotes rain down. Listen for a meow and look for the yellow warning. Pick a side early and stay wide until you pass the paws. A hit spins you out and takes your held item. The banknotes are a visual effect.

Rivals now accelerate harder, take tighter lines through bends, and aim for boost pads. Save a turbo for a straight or use it to recover after leaving the grass.

## Two controllers

1. Open **Split Screen** and press a trigger on each connected gamepad.
2. Check the P1 and P2 badges. Each badge lights up when you squeeze that controller’s trigger. Choose **Swap Controllers** if you want to trade places.
3. Select **Start Race**. Both players can drive at the same time. Either player can press Start to pause and swap controllers.

If a controller disconnects, the race pauses. The other player keeps their kart. Activate a replacement controller to fill the empty spot, then choose **Resume**.

Solo mode accepts either keyboard layout. When sharing a keyboard and one controller, choose **Switch Controller** to assign the controller to either player. Some keyboards limit how many keys they can report simultaneously.

Hold drift while turning at speed. Release once charged to accelerate. Orange road markings give an immediate boost. Finish three laps to record a best time on the current circuit. Records use local browser storage when available.

## Development

Edit the files in `src/`. With Node.js 22 installed, use `npm ci`, `npm test` and `npm run build` to install dependencies, run the simulation and input tests, and regenerate the standalone game. The build inlines Three.js, Barlow and Barlow Condensed, including their license notices, and the original title illustration in `assets/`.

GitHub Pages serves the root of `main`. After changing the game, commit the rebuilt `index.html` with your source changes so the live version stays in sync.
