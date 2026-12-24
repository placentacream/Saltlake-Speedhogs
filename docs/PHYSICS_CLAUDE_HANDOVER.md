# Saltlake Speedhogs — Physics development handover
24 December 2026

## Mission
Claude: investigate the underlying motorcycle simulation, not merely the latest steering coefficient. Treat the historical feedback as cumulative requirements. Physics not rules: use mass, inertia, friction, forces, torque, suspension, damping, momentum, contact geometry and joint strength. No guaranteed spinouts, forced crashes, ejections, pose snaps or hidden steering locks. Player and NPCs obey the same laws. Ground and air share a continuous physical state. Bounded physical control torque is acceptable; overwriting velocity or orientation is not.

Repository: placentacream/Saltlake-Speedhogs. Inspect actual main/index.html and historical snapshots; latest referenced experimental file is Speedhogs-0.3.440-H.html, not necessarily main.

## Desired handling
Sharp yet smooth turning, easy at low speed, progressive carving and sliding at higher speed, like skiing. Heading and travel direction can diverge; momentum persists sideways. Grip builds, releases and returns progressively. Sustained turning at speed must permit gradual, controllable full 360-degree spinouts, not immediate or excessively fast rotation. No scripted guarantee on every turn. Ordinary top-speed turns should slide less while sustained loading can still break grip. Punchy acceleration from rest like C; springy suspension like A/C; physical braking and load transfer. No abrupt straightening while holding turn.

## Historical evidence
- Early v0.3.33 reportedly unified ground and air handling after rejection of separate airborne controller. AI collision rotational effects reportedly not fully applied. v0.3.122 debris sleeping/waking; v0.3.129 sweep-and-prune and diagnostics reportedly introduced. Verify source.
- A: glidy, gentle skid, smooth post-turn correction, easy slow-speed turning, useful suspension benchmark.
- B: more physical and punchy initial takeoff but snappy steering, instantly shoots in turned direction.
- C 1.0: gold standard for GROUND handling, smooth responsive steering, punchy launch, springy bounce, good 360 spinouts and drift, natural camera. C 7.0 unresponsive. C air physics explicitly rejected. v0.3.247 reportedly retained A/B/C 1.0 and added C 2.0 progressive lateral response; v0.3.289 useful baseline.
- D 0.3.290: requested rigid chassis, independent front/rear spring-dampers, combined-slip tyres, capped PD balance torque. Earlier integration targets r.physicsVariant, OU(), gi(), stepModeD(state,input,env); verify current code. Early D fell over immediately, spun underground, jolted, locked steering, slid on takeoff, snapped upright on landing. Later D drift improved and air authority reduced but repeated regressions: heavy/locked feel, speed wobble, spin disabled or too fast, steering too snappy then too soft.
- D 0.3.321 (also called D 2.321): best so far, drift like skiing. D 0.3.329 closer but still inconsistent full spins and steering balance.
- D 0.3.382–388: central-axis airborne rotation experiments; held left/right caused unwanted sideways front/back flips while rotating. 0.3.387 explicitly rejected. Keyboard-controlled isolated rotating-axis simulation requested.
- H 0.3.438–440: barely able to turn, missing spinouts and turning slide, artificial feel. Latest request: skiing; remove self-righting except lopsidedness, remaining assistance begins much sooner; question whether air physics truly same, whether ramp impact slows bike, launch spinning. Intermediate E/F/G details require source inspection.

## Ground physics investigation
Audit all writers of position, velocity, heading, orientation, angular velocity, steering and grounded state. Check legacy/new controllers running simultaneously, direct yaw increments, velocity alignment, clamps, speed gates, excessive damping and stabilization fighting input. These are hypotheses, not verified bugs.
Use one chassis with mass/inertia and front/rear contacts. Compute point velocity v + omega cross r, project onto contact tangent plane, compute longitudinal slip and lateral slip angle. Apply bounded combined-slip tyre forces at actual contacts; friction circle/ellipse, independently observable front/rear grip, progressive post-peak response, regularize low-speed slip. Avoid simply damping lateral velocity. Investigate excessive yaw damping, steering saturation, rear grip never breaking, front grip instantly realigning travel, balance torque coupled to yaw, angular velocity resets. Compare C and D321 traces before tuning. Separate rider stabilization from steering; bounded lean/balance torque must not cancel yaw.
Inspect engine torque, gearing, wheel speed, traction, brake distribution and dynamic normal loads. Earlier D would not accelerate until switching modes; ESC menu trapped input. Verify fresh load directly into intended mode.

## Air, ramps, bowls and landing
Same linear/angular momentum state in air and on ground. Contact loss removes tyre/suspension forces; gravity and bounded rider/drive reaction torques remain. Preserve launch angular velocity and drift momentum. Air authority weaker than ground but useful; no separate pose solver or erasing existing spin.
Use quaternion or equivalent robust orientation; define body forward/right/up, world up and contact normal. Isolate axis controls: held left/right must not become unintended pitch flips as bike rotates. Determine whether intended spin axis is stable world/launch or body axis; demonstrate alternatives if needed. Simultaneous rotation must work without Euler resets or contact-transition resets.
Ramp impact changes momentum via contact forces, suspension, friction and gravity; climbing/striking may reduce forward speed but no fixed slowdown. Smooth ramps redirect velocity with appropriate tangential momentum. Test different slopes and approach angles, including drifting launch.
Bowls/half-pipes: align appropriately to local surface including near-vertical surfaces when contact permits. No world-upright forcing or magnetic wall glue. Earlier failures: inability to climb, straightening on slopes, poor bowl retention, fall-through. Check normals, collision detection and suspension ray directions.
Landing: allow lopsided contact, compression, rebound, actual impact-induced flip/ejection. No upright snap. Latest H request removes self-righting except lopsidedness, with remaining assistance earlier; clarify exact timing/strength through playtest. Ordinary jump camera independent of crash camera.

## Architecture and preservation
Long-term seamless open-world island and four-player local split-screen. Streaming terrain, spatial partitioning, floating origin, instancing, persistent interactions. Preserve destructible bikes, component collisions, ragdolls, wreckage, deformation, suspension, tyres, shadows, polygon detail, resolution and simulation frequency. No dynamic resolution scaling to hide bottlenecks.
Eight-bike pileups caused slowdown. Profile broadphase, contact growth, solver iterations, sleep/wake, allocation/GC and rendering separately. Prior debris processing reportedly improved 2.90 to 2.32 ms; rebenchmark. CPU/GPU separately. Learn from Havok/Box2D principles without wholesale replacement; propose deeper refactor if evidence warrants. Terrain Rider (https://terrainrider.com/) discussed as design reference for unified chassis, directional suspension raycasts, contact-plane forces, Pacejka-style response, contact torque and bounded balance, not verified proprietary implementation.
Preserve collaborator features: rider customization, front camera, car suspension, shadows, helicopter pursuits, sprint animations, controller support, rumble, weapon wheel and music. Restore F8 diagnostics, retain A/B/C comparisons, accurate visible build version.

## Regression tests
Repeatable test road and ramp/bowl course; identical inputs and fixed simulation timestep. Record speed, heading, travel direction, yaw rate, roll/pitch, steering input/angle, front/rear slip angle and longitudinal slip, normal loads, tyre force utilization, suspension travel, contact normals, balance torque, state resets, mode/build, frame time and substeps. Plot heading vs travel direction and tyre tracks.
1. Fresh load acceleration without mode switching; compare C time to target speed.
2. Low-speed circles and reversal: no lock/jolt.
3. Medium/high-speed sustained turn both ways: progressive slide, attainable 360, no instant/excessive spin.
4. Release steering mid-drift: natural recovery, no velocity snap.
5. Straight/turning braking: combined grip/load transfer.
6. Straight/sideways ramp launches with and without existing spin: momentum preserved.
7. Held left/right plus simultaneous pitch/roll in air: no unintended axis swap.
8. Lopsided landing/rebound: no upright snap.
9. Bowl traversal/contact loss: no fall-through or forced upright pose.
10. Multi-bike collisions/debris pileups: shared laws and stable performance.
Do not claim success from syntax checks. Report tests actually run, measured outcomes, limitations and subjective playtest questions. Numerical targets not established; derive from reference builds.

## Instructions to Claude
1. Retrieve current source and historical C 1.0, D321, D329, D382–388, H438–440 if available. Preserve originals and map builds to commits. Read physics, input, camera, collision and initialization before editing.
2. Audit actual force/state flow, legacy/new interactions and causes of regressions. Separate code facts from hypotheses. Compare good builds quantitatively rather than blindly copying coefficients.
3. Decide incremental correction vs unified chassis refactor; explain tradeoffs, retain selectable reference mode. No unrelated engine/rendering rewrite.
4. Implement smallest coherent root-cause change in a versioned experimental build. Do not cycle sensitivity without checking drift, spinout, suspension and air together. Ensure balance cannot cancel yaw/contact-normal alignment.
5. Run regression suite before each build; exact changelog, before/after metrics, known limitations and next playtest question. Preserve unrelated features; do not push game changes to main without explicit instruction.

Acceptance: can the bike carve sharply and smoothly, slide like skiing, build into a controllable full spin, launch with existing momentum, rotate coherently in air and land with physical suspension and impact response, without artificial locks or forced outcomes?
