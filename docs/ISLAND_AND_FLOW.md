# Saltlake Island and Flow · 0.8.0

## First ride

**Island ride** opens on the approach to Saltwater Bridge. Hold **Gas** or **Shift** for North Bay. The bridge is a long straight with space to practise small corrections. For a first challenge, select **Bridge Dash** at the start. At North Bay, **Summit Climb** heads into the mountains. For jumps, take Hangar Road west to Skyline Airpark.

Open **Map** with a tap or **Tab**. Pick one of 28 places by pin or name. **Set route** adds directions and a line on the road. A missed turn updates the route. **Fast travel** moves the group. The event button starts the selected activity. At a starting point, slow down and tap the activity or press **Enter**.

- The four race roads use existing course data. In solo play the event starts the original race with its rivals, traffic, hazards and results. **Back to island** in the pause menu returns to the start. From the podium it takes you to the finish.
- Nine timed rides stay on the island. Follow the gates in order. The timer starts when a rider moves a metre beyond the start. During a run, **Reset** returns that rider to their last cleared gate, facing the outgoing leg, and adds three seconds to their time. While exploring it finds the nearest road. Use **End time trial** to explore again.
- Practice sites open Free Mode, Drift Pad, Physics Test or 100 km Straight. The island itself also has the opening giant jump and a runway.
- Discoveries, solo wins and best times for the first rider are saved in this browser when storage is available. Terrain damage survives travel and race visits in the current session. Reloading clears terrain damage.

### Traffic, roaming racers and showdowns

Pink arrows mark racing crews. On the map, tap an arrow or choose a crew under **Roaming racers**. **Trace loop** directs you to the circuit by road and then follows it. **Ride along** puts you a few seconds ahead of the lead bike. **Challenge crew** (or pressing **Enter** when riding near a crew) launches a live 1-lap **Crew Showdown** right in island traffic with your live rank alongside the pack; winning records the crew on the map. The timed events clear motor traffic so a public road record is repeatable.

### Freestyle stunts, speed traps, rings and sky moods

- **Freestyle combo loop:** Near misses past traffic (or close wakes in the boat), sustained power drifts, wheelies, takedowns, and big air/flips across the entire island chain into a live multiplier that refills **Nitro** and banks into your best combo. Wiping out drops the unbanked chain.
- **10 Speed traps:** Roadside radar gantries across major stretches flash your km/h on pass, refill Nitro, and track Bronze, Silver and Gold records. Select any speed trap on the map to **Fast travel** onto a 175 m run-up facing the trap.
- **16 Speedhog rings, 4 off-road kickers and themed sections:** Spinning rings hover above jumps, summits, lookouts, four off-road stunt kickers (clickable on the map with launch run-up fast travel) and four **Salt Lake water rings** for the Marina boat. Eight named island sections (Red Rock Dunes with its natural sandstone arch and mesas, Volcano Ridge with Mount Aurora Observatory, Emerald Coast with Sunrise Beach cabanas, Midtown neon skyline, Port Salt container terminal, Saltlake Airfield strobes and parked planes, Wind Highlands and Palm Cove) are mapped with elevation contours and backcountry rocks.
- **Time trial medals and gate chimes:** Every timed ride awards Bronze, Silver and Gold medals, chimes on gate clearance, and tops up Nitro on each gate.
- **Sky moods:** Press **L** while riding (or use **Sky** on the map) to switch between **Day**, **Sunset** and **Night** (with glowing city windows and neon gates/rings).

Crowds gather at the starts, kiosks and pier. Walkers and joggers follow the verges, spectators turn and wave, and cyclists use the shoulders. Stop beside the bridge to try the red car. Press **F** or tap **Get off**, turn left and walk to its door. Press **F** or tap **Get in**. Brake to a stop before getting out. A parked car stays where you left it during that session.

### Palm Cove Marina

Open `?mode=marina` or find **Palm Cove Marina** on the west side of the lagoon. In solo play, choose **Take a boat** or press **Enter** at the pier. Use **Gas** or **Shift** and steer with the arrows or **A / D**. Hold **Brake** or **S** for reverse. You can cross under Saltwater Bridge between the concrete supports. The orange radar dot marks the dock. **Reset** returns the boat to its mooring. **Return to dock** puts you back on the pier.

### Island Grand Tour

Start at **Midtown** or open `?mode=tour`. The 16.6 km loop goes north on City Circuit, east across Emerald Pass, south along Hill Country and west through Copper Pass before returning to Midtown. All 119 gates use the same island simulation. The regular race entrances still offer their separate fields of opponents.

The map shows the completed section in turquoise and the course ahead in dashed yellow. **Resume** keeps the timer and gates. **Restart trial** starts a fresh lap. If a rider overshoots a gate, the compass points back to it. During a run the radar uses only the next 545 m of route geometry.

Amber chevrons and a **Brake** cue flag an approaching tight bend or launch crest when speed calls for it. The estimate uses road curvature, tyre grip, braking distance and 0.65 s of reaction time. It is advisory. The game never applies the brakes for the rider.

`node --test tests/tour.test.mjs` drives the full loop with keyboard events. The pilot looks ahead for bends and slows for the crest cue. It uses the normal 120 Hz simulation and makes decisions 12 times a second. The test checks every gate, the saved finish, errors, wrecks and penalties. Its runtime is independent of real-time rendering.

### Local split-screen

Pick **Local riders** on the map to gather at the selected location. Everyone rides bikes on the same island. Choose **Race together** to race along a course through gates. The first rider across the start begins everyone's timer. Finishes, recovery penalties and guidance are individual. Touch controls operate the first bike. A shared keyboard or gamepads cover the others.

| Rider | Gas | Left / right | Brake | Nitro | Lift | Reset |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Shift | A / D | S | N | Space | R |
| 2 | ↑ | ← / → | ↓ | / | . | , |
| 3 | T | F / H | G | Y | 4 | 5 |
| 4 | I | J / L | K | O | U | 8 |

With enough gamepads each rider gets one. With fewer pads the first one or two riders can use the keyboard. Some keyboards drop simultaneous key presses. The map and pause menu are shared. There is no network multiplayer.

## How the bike works

Use `?mode=pad` to go directly to the Drift Pad for a flat steering test. Use `?mode=free` for the jump and `?mode=island` for roads. All three start with Flow.

[Angus's handover](PHYSICS_CLAUDE_HANDOVER.md) asks for quick corrections, gradual loss of grip and continuous momentum across jumps. The reference implementation splits wheel drive, steering and suspension across separate updates. The H prototype also couples steering response to balance and slip corrections. The new **F · Flow** path handles the coupled forces once per tick. Original, Classic and Carve remain selectable for comparison.

- `src/race/ride.js` converts input into drive, braking, weight shift and steering. Sliding a thumb between the arrows gives intermediate steering. AI keeps its own pace and lane planner. Both feed `rideFlow` in races. Free Mode and the island use the same controlled bike. Cars keep their four-wheel physics.
- A thumb can start in the gap between the steering arrows and slide in either direction. The lit arrow follows the current input. The thin bar shows how much steering is being requested. Lifting or losing the touch returns the request to neutral.
- In Flow, a road reset checks room to accelerate past a pile-up. The bike takes a clear lane or backs up in six-metre steps. It checks moving traffic, loose parts, ramps, craters and active silverbacks. City traffic lights and helicopter warnings advance only with simulation steps. The three-second reset penalty stays on the race clock.
- `src/physics/flow.js` calculates velocity at each wheel, spring and damper loads, brake bias and combined tyre forces. Each tyre has a grip budget and a relaxing shear state. The rear can slide under sustained load. Grip returns as the patch unloads. There is no turn duration that triggers a spin.
- The chassis carries velocity, yaw, bank, pitch and their rates through takeoff. Yaw is around gravity, roll around the forward tangent and pitch around the banked axle. In the air use **A/D**, **Z/X** and **W/S** respectively. Normal load controls the contribution of the tyres and lean balance. Small aerodynamic and rider corrections remain in flight. This is a game model with tuned forces and a simplified inertia model.
- `src/physics/ride-flow.js` samples terrain and resolves the park perimeter as a circular wall. It refines contacts near the lip and accounts for the changing coordinate frame on drawn roads. The existing collision, ejection and damage systems handle impacts.

### Building and checking jumps

Free Mode and the island share the Airpark floor in `src/park/layout.js`. The island leaves the perimeter open. A ramp changes the height under the tyres. Its slope, approach speed, suspension loads and landing elevation determine the flight. Keep the same bike physics on and off the ramp.

The 64 m opening jump is intentionally oversized. The 13 m jump sits to the right so slower bikes have room to land. The next jump on the centre line is a 6 m tabletop. Its yellow approach rises over 68 m, followed by a 50 m deck and an 84 m rounded landing marked in teal. The 19 m jump is to the left, clear of the landing zone.

At full throttle in Free Mode the stock Flow bike left the former 26 m approach at 164 km/h and 24.2°, with 3.88 s in the air. The new approach gave 165 km/h and 9.8°, with 1.80 s in the air and an 81 m flight. The island measured 1.81 s from its map start. These are observations from 120 Hz runs. The simulation has no airtime target.

While both tyres are off the ground, Flow compares the wheel speeds for drive control and suspends the wheelie limiter. Changing the terrain underneath a bike in free flight must leave its wheel speeds, pitch and trajectory unchanged. The regression test in `tests/park.test.mjs` compares every tick of the same flight over flat and undulating ground.

The wheelie indicator and island scoring share the contact check in `src/physics/ground.js`. The rear must carry the bike, the front must unload and the nose must rise relative to the local grade. A normal climb earns no wheelie points or extra nitro.

For the four separate island jumps, `src/island/ramps.js` adds a height profile to the local terrain. Check the ground under the whole approach, face and landing. Place the lip on a 4 m terrain grid line. The map start is `runup` metres behind the foot of the jump. Set the ring and paint relative to the sampled surface the bike rides.

The automated checks in `tests/island-activities.test.mjs` compare the shared ramps with the rendered terrain and drive the stock bike and every garage preset from all five island jump starts. They check the forces at takeoff, interpolate the rider's path through each ring, verify gravity during flight and check for a stable landing. Rebuild the single file with `npm run build` and run `npm test` before sharing a change.

## Measured handling

`npm run handling` drives the game through its input handlers at 120 Hz. It records every third tick. The following Chromium run uses the same starting state per test. Turns and braking start at 36 m/s on the flat pad. The 0.2 s tap and full turn use full throttle.

| Measurement | C · Carve | F · Flow |
| --- | ---: | ---: |
| From rest to 20 m/s | 3.550 s | 2.475 s |
| Heading after 0.5 s, short tap | 10.20° | 4.09° |
| Heading after 0.5 s, held turn | 23.18° | 20.24° |
| First 90° between heading and travel, held turn | Never in 7.5 s | 3.375 s |
| First full heading revolution | 6.600 s | 5.525 s |
| Straight stop to under 0.3 m/s | 61.13 m | 56.29 m |
| Peak elevation on the Free Mode ramp | 94.00 m | 92.47 m |

![Standing start, heading compared with travel, steering release and tyre tracks](flow-handling.svg)

The original Carve test completes a circle. Flow continues travelling sideways through part of its rotation. The short tap changes direction less, which helps on narrow roads. A useful next comparison is how easily a rider can link two opposite bends on Copper Pass after a long slide.

The comparison is against the selectable Carve in upstream 0.3.291 at `eed1056`. The branch starts at the handover commit `78447f4`. The H branch inspected was `00075e0`. No separate C 1.0, D321, D329, D382–388 or H438–439 snapshots could be verified, so the table makes no numerical claims about them. The existing regression recordings for 0.3.243 and 0.3.290 remain intact.

## Performance and diagnostics

The island uses 52 connected road segments covering 53.8 km and 33 junctions. The route graph, height samples, minimap and checkpoint courses share the same geometry. Near terrain uses 96 m tiles sampled every 4 m. Airpark tiles subdivide those triangles to retain the original 2 m ramp profiles. The renderer can omit midpoints only where the surface stays identical.

A worker prepares tiles ahead. A synchronous path covers first sight and browsers without workers. The renderer uses camera-relative geometry, instanced plants, distance-based detail and a shared least-recently-used mesh cache. The limits are 256 terrain blocks, 36 staged meshes or 6 MiB of vertex data, eight worker requests and 540 cached mesh buffers or 44 MiB. Split-screen renders multiple views of one simulation.

Island traffic uses 15 two-way circuits on the road network. The initial population includes 168 moving cars, 47 commuter motorbikes, 18 racers in eight crews and 42 parked cars. Beyond the riders’ immediate area, drivers follow lane distances at 10 Hz, with lookahead for bends, queues and junctions. Within 73 metres they use the game’s vehicle physics. The bodies stay active to 118 metres to avoid changing representations repeatedly. Local players share this set of vehicles.

Pedestrians, cyclists, 44 vessels and aircraft use the same island clock. Only nearby people need individual contact checks. Distant vehicles, water traffic and moving scenery share a reusable mesh buffer. The rental and other vessels use the lake floor below the suspended deck. Run `node --test tests/population.test.mjs` to check route continuity, crew positions, foot traffic, the boat crossing, a parked car round trip and phone controls.

**F8** opens diagnostics. The rolling capture keeps 3,600 frames and a manual recording keeps up to 18,000. It includes wheel loads, slip, forces, normals, travel, balance, attitude, input, frame stages, dropped ticks and GPU timings where supported. Simulation advances in 1/120 s steps with bounded catch-up after stalls.

`npm run handling` writes `profile.json`, `traces.json` and `handling.svg` in `.artifacts/physics/`. The pile-up uses two rows of four bikes closing at 72 m/s for 480 ticks. Seven riders fell, with peaks of 65 pieces and 47 sleeping. Reusing rotation scratch space and rejecting distant wreck components before detailed contact tests reduced the median tick from 9.0 to 8.2 ms and the 95th percentile from 30.0 to 22.7 ms in a paired cloud run. The debris, sleep and fallen counts matched on every tick.

A separate Hill Country comparison used full throttle for 1,320 ticks with 51 cars and five rivals. The first 120 ticks were excluded from timing. I ran the previous build, the new build twice, then the previous build again in the same Chromium session. Rejecting distant car contacts before computing panel deformation and reusing cliff and cable calculations reduced the median tick from 7.3–7.5 to 5.4–5.7 ms. The 95th percentile fell from 16.3–17.7 to 13.7–14.7 ms. The worst single tick reached 103.9 ms. The sampled rider, vehicle and fragment states matched at all 240 snapshots on Hill Country and all 208 on Physics Test with the same seed and sound disabled for the comparison.

Heavy crashes can still hitch. A separate warmed run measured 8.1 ms median, 24.5 ms at the 95th percentile and 201.8 ms worst. Ragdoll and debris work dominated. Three render submissions took 471.2 ms on first draw, then 31.0 and 15.6 ms. These timings include CPU submission on cloud Chromium with software WebGL. They do not establish GPU throughput or frame rate on a physical phone.
