# Saltlake Island

[Start at Saltwater Bridge](https://placentacream.github.io/Saltlake-Speedhogs/?mode=island). Hold **Gas** or **Shift** for North Bay. For a first timed ride, start **Bridge Dash** from the bridge. At North Bay, take **Summit Climb** into the mountains. Hangar Road leads west to the giant jump at Skyline Airpark.

## Find a ride

Open **Map** or press **Tab**. The map has 28 places plus roaming crews, speed traps and stunt ramps. Select a pin or use the list. **Set route** adds directions and updates the route if you miss a turn. **Fast travel** moves the group. Slow down near a starting point and tap the activity or press **Enter**.

| Destination | What happens there |
| --- | --- |
| City Circuit, Emerald Pass, Hill Country and Copper Pass | Start a solo race with the original rivals, traffic and hazards. **Back to island** takes you to the start from pause or to the finish from the podium. |
| Nine time trials | Follow the gates in order. The timer starts when you cross the start. **Reset** returns you to the last gate facing the next leg and adds three seconds. **End time trial** returns to exploration. |
| Skyline Airpark, Drift Pad, The Workshop and South Runway | Start Free Mode, Drift Pad, Physics Test or the 100 km Straight. You can also ride the Airpark and the runway directly on the island. |
| [Palm Cove Marina](https://placentacream.github.io/Saltlake-Speedhogs/?mode=marina) | Choose **Take a boat** in solo play. Steer with the arrows or **A / D**, accelerate with **Gas** or **Shift**, and hold **Brake** or **S** to reverse. **Return to dock** puts you back on the bike. |
| [Midtown](https://placentacream.github.io/Saltlake-Speedhogs/?mode=tour) | The Island Grand Tour links the four race roads into a 16.6 km lap with 119 gates. The map marks the covered section in turquoise and the route ahead in dashed yellow. If you miss a gate, the compass points back to it. |

Amber chevrons warn of a tight bend or a launch crest. On the default H bike, press **Space** to brake. **S** lifts the front wheel. The steering arrows accept sliding input on phones. You can change the time of day under **Sky** or press **L** in solo play.

## People, vehicles and challenges

- **Roaming racers** appear as pink arrows. Select a crew, then choose **Trace loop** to follow their circuit, **Ride along** to join them, or **Challenge crew** for a one-lap showdown in traffic.
- **Street traffic** includes drivers, riders, pedestrians and cyclists. To drive a parked car, stop, press **F** or tap **Get off**, walk to its door and press **F** or tap **Get in**. Brake to a stop before getting out. A parked car stays where you left it during that session.
- **Stunts** include near misses, drifts, wheelies and flips. Chain moves for a multiplier and nitro. A crash loses the unbanked combo.
- **Speed traps** record medals at ten roadside gantries. Fast travel places you on the approach. **Speedhog rings** include four in the water, one above the Airpark jump, four at smaller kickers and seven at landmarks.
- **Progress** for the first rider saves in this browser when storage is available. It includes discoveries, times, wins, rings, traps, crews and the best combo. Ground damage persists on the island across visits to races during this session.

## Split-screen

Select two to four **Riders** on the map to gather at the chosen location. Pick **Race together** to follow a course through the gates. The first rider to cross the start begins the shared timer. Finish order, recovery penalties and directions are individual.

| Rider | Gas | Left and right | Brake | Nitro | Lift | Reset |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Shift | A / D | Space | N | S | R |
| 2 | ↑ | ← / → | ↓ | / | . | , |
| 3 | T | F / H | G | Y | 4 | 5 |
| 4 | I | J / L | K | O | U | 8 |

This table uses H. For A and C, rider 1 swaps **S** and **Space**. Touch controls operate rider 1. The game assigns one controller to each rider when available. With fewer controllers, the first riders can share a keyboard. The map and pause menu are shared. All players use the same device.

The main menu's **4P Split** starts the separate four-bike sprint on Hill Country. Press **P** to pause the sprint, **R** to restart it or **Escape** to return to the title.

## Source and automated checks

The route graph, terrain, map and checkpoints share coordinates. The mesh worker builds terrain ahead of the riders. Close to the Airpark, the island uses the original park vertices so the tyres and rendered triangles agree at the lips. The kickers sit on level approaches blended into the surrounding terrain. Jump rings only record a crossing.

The island uses the racing game's selected handling mode. `src/race/ride.js` feeds the same powertrain, tyre, steering and suspension code for player-controlled bikes. The island adds road surfaces, route guidance, per-rider starting positions and recovery. Changing events preserves the selected bike handling.

Run `npm test` as described in the [build guide](../README.md#build-and-verify). The following checks target this integration.

| Test | Coverage |
| --- | --- |
| `tests/published-handling.test.mjs` | H turns, braking, flight, touchdown, rider position and wall contact against the v0.3.486 standalone. |
| `tests/island.test.mjs` | Road connectivity, rendered heights, navigation, touch steering and multiple local riders. |
| `tests/tour.test.mjs` | One complete Grand Tour using keyboard input with a 120 Hz simulation. |
| `tests/island-activities.test.mjs` | All ten bikes across five jump rings, terrain, stunts, trials, crew races and restarts. The pilot uses throttle and pitch corrections on some builds. |
| `tests/population.test.mjs` | Traffic lanes, crew movement, pedestrians, vessels and switching from bike to car to boat on a phone viewport. |
