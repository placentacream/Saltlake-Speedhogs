# Saltlake Speedhogs

[Play the published version of Saltlake Speedhogs](https://placentacream.github.io/Saltlake-Speedhogs/)

Open the included `index.html` in a WebGL browser to play this build locally. The file contains the game, fonts, artwork, sound effects and four original MP3s. It works offline.

The opening follows four bikes across the salt flats. After the title settles, six live camera shots follow the pack through the city and hills. Press **Enter**, **Space** or **Escape** to skip the opening, or tap **Skip**. Use the arrow keys and **Enter**, the mouse or touch to browse the menu. **Options** lets you replay the intro or turn off title motion. The menu also respects the system setting for reduced motion.

Choose **Start Race** and select **Copper Pass**, **City Circuit** or **Hill Country**. Press **P** or **Escape** during a race to pause, browse the controls or return to the main menu. Press **E** to open the course editor.

## Soundtrack

**Saltlake Speedhogs** plays over the intro and main menu. If the browser blocks autoplay, tap **Play music** or use the menu to start the song. **Replay intro** restarts it.

Races and Free Mode shuffle **Bogged in Saltlake**, **Brooklyn Saltlake**, **Backlog Speedhog** and **Saltlake Speedhogs**. The first song differs from the title music. Each round plays all four songs once, and the next round starts with a different song from the last one. Pausing, muting or switching tabs preserves the current position. The speaker and **Sound** controls cover both music and effects.

## Free Mode

Choose **Free Mode** or open the game with `?mode=free` to ride Skyline Airpark. Hold **Shift** or the **Gas** button to charge up the 64 m launch ramp and jump through the three rings. Follow the centre line for more jumps, or turn off it to explore the bowls and halfpipes. There are no opponents, time limits or reset penalties. **R** or **Restart jump** takes you straight back to the launch. The game remembers your longest jump in this browser.

- On the ground, **A / D** steers, **S** brakes then reverses, **Space** hops and **N** boosts.
- In the air, **W / S** pitches the bike forward or backward and **A / D** spins it left or right. The arrow keys work too. Tap to adjust, hold to keep turning or press the opposite direction to counter the rotation. Mix both axes and hold **Space** to take your hands off the bars.
- The live readout measures angular travel from takeoff. A complete 360° earns a trick. Reversing unwinds a partial turn, while completed turns stay on the tally. Your orientation at touchdown affects the direction and slide of the landing.

## Riding and driving

Hold Shift to accelerate, steer with A and D, and press S to brake.

On a race course, brake to a stop and press **F** or tap **Get Off**. Use **← / →** or **A / D** to turn yourself and the camera. Tap for a small adjustment or hold to turn around. Use **↑ / W** to walk where you’re looking and **↓ / S** to step backwards. Hold **Shift** while walking to run.

On a phone, hold **Forward** or **Run** and use the arrows to turn. Tap **Back** to step backwards. You can also turn while standing still. Follow the bike arrow and distance back to your bike, then press **F** or tap **Get On**. Reset returns you to the road with the usual three-second penalty.

To try a car, walk forward from the start to the teal car on the left. Press **F** or tap **Get In** near any stopped car, including police cruisers and cars crossing at junctions. Traffic will try to brake for you if there’s room. Wrecks and cars missing two or more wheels cannot be driven. Buses and trains are off limits.

Use **W / Shift** for gas, **A / D** to steer, **S** to brake and **Space** to reverse, or use the matching phone controls. Stop and press **F** or tap **Get Out** to park. Your bike stays where you left it. You can finish the race in a car. While you walk, your race position is measured from where you left your last vehicle.

Weapons work on foot and on the bike. They’re stowed while driving. Press **M** or tap **Weapon** to cycle through fists, machete and spiked bat. Use **J / K** or **L Hit / R Hit** to strike. Hold and release to charge. Press **G** or tap **Pistol** to draw your pistol, then click or tap a target. Your selection carries over when you get off or back on.

City Circuit runs for 4 km. Watch for cross traffic, oncoming cars and pedestrians. Street lights and traffic signals can break loose in a crash. Pedestrians who survive a knockdown get up and run for the footpath. Use the striped ramps to jump over crossings or land on shop awnings.

Each City Circuit pedestrian has a 15% chance of being friendly. Walk nearby or slow down so they can approach you. They’ll say one line and follow you. Stop and wait for them to get on your bike or into your car. They’ll get out with you. You can have one companion at a time. Weapons and crashes can kill them.

During a race, a fresh bike appears at the edge of the road near the crash site two seconds after a rival drops out, if the road is clear. A pedestrian runs over, jumps onto the bike and races in their own clothes. Your companion stays with you. Police riders don’t open a place in the race.

For the rooftop route, line up with the blue ramp on the right at 1,400 m. Approach straight at around 150 km/h. Follow the turquoise roof markings, then steer left to return to the avenue.

Yellow buses cross at road junctions. Silver and teal three-car trains use the rail crossings. A bike can nudge a bus, while a car crash or blast can knock it out of its lane.

Police cars pull alongside before swerving towards you. Dodge them in traffic or disable them with gunfire or melee attacks. Police riders do not count towards your race position.

Expect two to six helicopter encounters per race, one at a time. The last chase starts around 3,200 m. Move clear of the red targeting marks. Each direct hit costs 50% of a full bike’s condition.

Press G to draw your pistol, aim with the mouse and click to shoot. On a phone, tap **PISTOL** and then tap the target. One hit to the red rotor hub, two to the tail rotor or four to the body will bring it down. Steer clear of the wreck. It explodes on impact and burns for 16 seconds.

Change lanes when a helicopter dives. The final dive starts around 3,820 m. You can also knock it down with a bat or machete as it passes.

Cars lose steering range at speed. Brake before a tight turn. Crashes can dent panels, tear off parts, disable the car or roll it onto its roof. Only a direct frontal impact at a closing speed of at least 180 km/h can trigger a car explosion. Damage alone cannot.

A violent crash can throw you clear of the car. If you survive, you get up automatically once you stop sliding. A fatal crash returns you to your bike with a three-second penalty.

A machete can sever a limb in one hit. Pedestrians with fatal body or limb injuries crawl and bleed for 20–35 seconds after landing. A pistol, machete or spiked bat hit to the head kills immediately. Fists don’t have this effect.

On foot, hold **J** or **K** for at least 0.35 seconds and release to swing high. Face a fallen pedestrian’s head at close range to swing down automatically.

## Build and verify

Use Node.js 20 or newer and Chromium with WebGL. Set `CHROMIUM` to the browser executable if it is outside the standard Linux paths. Development dependencies are pinned in the lockfile.

```sh
npm ci
npm run build
npm test
npm start
```

The server listens on port 3000 by default. Set `PORT` to change it. Edit the source under `src/`, then rebuild and commit the generated `index.html` with the source. GitHub Pages can still serve the file directly.

- `src/title/` contains the opening models, logo, shaders, menus and live camera sequence. Three.js supplies the opening geometry and camera math. The background demo uses the game's WebGL renderer and rider simulation. Run `npm run frames` before building when the still artwork or course thumbnails need regenerating.
- `src/race/`, `src/physics/`, `src/render/` and `src/world/` contain racing, simulation, rendering and courses. `src/state.js` holds the shared session state. The title discards its rolling starts before a real race.
- `src/music/` holds the four tracks, playback and shuffle logic. The build also writes a streaming copy to `.artifacts/web/`. The preview server uses this copy when available and supports byte ranges for seeking.
- `src/park/` contains the terrain, camera, controls and trick counter for Skyline Airpark. The park and the races share pitch and yaw dynamics in `src/physics/rotation.js`. The counter reads the resulting angles after each step.
- `src/editor/` contains the editor and its course validator. `src/vendor/cannon.js` is the bundled physics library.
- `npm test` runs the browser and simulation checks, including the stripe direction, title sequence, camera cuts, touch and keyboard navigation, editor transitions, both original race traces, measured aerial tricks, two-finger park controls and the offline build. It also fails when the checked-in game is out of date.

## Custom builds

Run `npm run pack -- examples/copper-pass.json` to build a playable edition with its own course, rider colours, bike paint and traffic palette. The command accepts an ordinary editor export too. It validates the file, starts a race in Chromium, tests the throttle, checks the rendered limbs and hair against the moving rider, captures a course thumbnail and launches the final build. The standalone game and an editable course export land in `.artifacts/copper-pass/`. The directory name comes from the input filename.

Use [Copper Pass](examples/copper-pass.json) as a template. A version 1 edition wraps one editor export in `course`. Its optional fields are `rider` (name, jacket, jeans, bandana, hair), `bike` (name, paint, trim) and `traffic` (six colours). Use six hexadecimal digits per colour. These settings customise the existing models. City Circuit and Hill Country retain their original appearance and handling.

The road path uses points on the editor's 640 by 400 grid. The game resamples the path to the specified distance in metres. Put jumps, cars, crates, barriers and boulders in `course.items`. The exact ranges live in [the editor validator](src/editor/validate.js). The game build includes Copper Pass in the first slot and each pack replaces that slot with its own course.
