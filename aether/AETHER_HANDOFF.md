# AETHER V2 — wide, flat, evolving liquid-metal network

Redesigned from V1 in Blender 5.2.1 through the Blender MCP addon (`execute_blender_code`).
The V1 compact shape, core, rings, tendrils and global breathing are removed. V2 is a wide, thin,
torn liquid formation built from a porous liquid-metal web, glassy emerald sheets, fine filaments,
reflective fragments, droplets, particles and fine luminous veins.

## Files

| File | What it is |
| --- | --- |
| `AETHER_MASTER.blend` | Editable master scene: 7-region hierarchy, 45 morph meshes, six animation states, materials, lights, camera, green haze world, compositor bloom. |
| `AETHER.glb` | Real-time export for Three.js / React Three Fiber. 45 mesh nodes, every mesh has the six morph targets with default weight 0. Neutral rest transforms, no baked animation, no lights/camera. 8.3 MB, 70,084 triangles. |
| `AETHER_PREVIEW.png` | 1280×720 Cycles hero render (frame 241, High Intensity), three-quarter front view. |
| `AETHER_ANIMATION_TEST.mp4` | 12 s, 960×540, 24 fps EEVEE render of frames 1–288 (Idle, Listening, Speaking, High Intensity) with state labels. |

## Scene hierarchy

```
AETHER_ROOT (empty; slow float only, scale is never animated)
├── AETHER_MEMBRANE (empty)
│   └── MEMBRANE_R1 … MEMBRANE_R7     thin torn glass sheets (MAT_AETHER_Liquid_Surface)
├── AETHER_WEB (empty)
│   └── WEB_R1 … WEB_R7               Voronoi liquid-metal ligaments + junction lumps (MAT_AETHER_Liquid_Metal)
├── AETHER_FILAMENTS (empty)
│   └── FILAMENTS_R1 … FILAMENTS_R7   fine companion strands, hairs and free tendrils (MAT_AETHER_Filament)
├── AETHER_ENERGY_VEINS (empty)
│   └── VEINS_R1 … VEINS_R7           luminous veins inside the ligaments, own material per region
├── AETHER_FRAGMENTS (empty)
│   └── FRAGMENTS_R1 … FRAGMENTS_R7   230 reflective liquid-metal shards
├── AETHER_DROPLETS (empty)
│   └── DROPLETS_C1 … DROPLETS_C5     110 droplets
├── AETHER_PARTICLES (empty)
│   └── PARTICLES_C1 … PARTICLES_C5   150 tiny motes
└── AETHER_LIGHTS (empty)
    ├── LIGHT_Key, LIGHT_Rim_L, LIGHT_Rim_R, LIGHT_Top, LIGHT_Under, LIGHT_Fill_R, LIGHT_Back_Top
AETHER_CAMERA (scene camera, lens 50 mm, three-quarter front, not parented to the root)
```

No `AETHER_CORE`, no `AETHER_WAVE_RINGS`, no `RING_*` objects and no ring materials exist any more.

## Geometry layers

- **Width / flatness:** structure spans about 10 units wide, 3.1 units tall and 1.4 units deep at rest (W/H 3.25, W/D ~7). During High Intensity it spreads to about 11.3 × 3.9 × 2.2. Overall bounds including floating droplets and particles are wider.
- **Layer A — membranes:** 7 overlapping irregular sheets (grid size 0.052) with noise-carved holes and gaps, gentle depth waves and micro ripples for wet highlights.
- **Layer B — liquid-metal web:** 123 seeds → Delaunay → Voronoi dual web, 235 thick ligaments with variable radius (0.016–0.078) and 188 junction lumps; plus 1,451 fine strands: ~550 companion strands along the web, 430 short hairs, 335 free branching tendrils.
- **Layer C — fragments:** 230 flat octahedral/tetrahedral metallic shards at random orientations, mostly on the camera side of the sheets.
- **Layer D — droplets:** 110 stretched glass droplets, sizes 0.012–0.09, near the formation and floating around it.
- **Layer E — internal energy:** 256 thin luminous vein tubes sitting on the camera-facing surface of web ligaments and along outer tendrils, split per region. No dominant central glow.
- **Particles:** 150 tiny emissive motes moved dynamically by the morph channels.

## Materials (Principled BSDF, glTF-exportable)

| Material | Used by | Key values |
| --- | --- | --- |
| `MAT_AETHER_Liquid_Surface` | membranes | emerald base, roughness 0.020, transmission 0.38, coat 1.0, slight emission; Cycles-only volume absorption adds depth |
| `MAT_AETHER_Liquid_Metal` | web ligaments + junction lumps | silver-green metal, metallic 1.0, roughness 0.028, coat 1.0 |
| `MAT_AETHER_Filament` | fine strands + tendrils | darker green metal, metallic 0.85, roughness 0.070, coat 1.0 |
| `MAT_AETHER_Fragment` | shards | bright chrome green, metallic 1.0, roughness 0.025, coat 1.0 |
| `MAT_AETHER_Droplet` | droplets | deep emerald glass, transmission 0.86, coat 1.0 |
| `MAT_AETHER_Particle` | particles | pale green emission 3.5 |
| `MAT_AETHER_Vein_R1 … R7` | veins per region | neon emission, strength animated per region (about 1.4–6.5) |

`extensionsUsed`: `KHR_materials_clearcoat`, `KHR_materials_transmission`, `KHR_materials_emissive_strength`, `KHR_materials_ior`.
World haze, camera, compositor bloom and Cycles volume absorption are Blender-only look elements.

## Voice-reactive morph channels

Every one of the 45 reactive meshes has the same six morph targets, in this order:
`Morph_Amplitude`, `Morph_Expansion`, `Morph_Compression`, `Morph_Wave`, `Morph_Tendril`, `Morph_Pulse`.

Each region `i` (and cluster `c` for droplets/particles) has its own spatially local displacement field, computed with seeded value-noise fbm, domain warping and curl noise around the region centre, so the same channel behaves differently in every region:

1. `Morph_Amplitude` — lateral curl-noise fluid flow with a small depth drift.
2. `Morph_Expansion` — local outward stretch around three hotspots per region plus a lateral outward bias; not a global scale.
3. `Morph_Compression` — local collapse toward two hotspots with swirl and vertical fold.
4. `Morph_Wave` — domain-warped travelling ripples through each region, different wave vector and phase per region.
5. `Morph_Tendril` — strong region-local curl push, outward separation, and masked pull toward reconnect attractors; returns to rest as the weight falls (reconnection).
6. `Morph_Pulse` — sparse small high-frequency vibration zones for fine turbulence.

Fragments get per-shard rigid rotation/translation on top of the field; droplets and particles get per-object displacement so each moves independently.

### Three.js runtime hints

```js
const regions = ['R1','R2','R3','R4','R5','R6','R7'];
// every reactive mesh exposes morphTargetInfluences in the order above
const meshes = Object.values(nodes).filter(n => n.isMesh && n.morphTargetDictionary);
// drive each mesh's weights from its own noise phase; do NOT scale the root or all meshes together
// e.g. weights[mesh][k] = intensity(voice, state)[k] * regionGain(regionIndex, k, time)
```

Suggested mapping: microphone RMS → region-local `Morph_Amplitude` and `Morph_Pulse`; bass → `Morph_Wave`; voice activation / loudness peak → `Morph_Tendril` (strand separation) and `Morph_Expansion` (local stretch); quiet gaps → `Morph_Compression` returning to rest. Use different noise phases and frequencies per region (`R1..R7`, `C1..C5`). For fragments/droplets/particles, animate each region/cluster node group with tiny independent drift and rotation. Render membranes with `side: THREE.DoubleSide`, add a bloom pass, and tint the environment deep green to approximate the Blender haze.

## Animation in the .blend

24 fps, frames 1–432 (18 s), markers:

| Marker | Frames | Content |
| --- | --- | --- |
| `STATE_01_IDLE` | 1–72 | slow local fluid drift, tiny ripples, low glow; no breathing, no heartbeat |
| `STATE_02_LISTENING` | 73–144 | local wave patches and surface agitation, sparse pulses, slight drift |
| `STATE_03_SPEAKING` | 145–216 | stronger independent lateral stretch, collapse zones, faster tendrils, region drift |
| `STATE_04_HIGH_INTENSITY` | 217–288 | aggressive local stretching, separation/reconnection, turbulence, particles flying out, brighter highlight energy |
| `STATE_05_THINKING` | 289–360 | calmer uneven drift and compression |
| `STATE_06_RESPONSE` | 361–432 | flowing stretch and waves easing back toward idle |

Keyed data: morph weights on all 45 meshes (every 4 frames, noise-driven, aperiodic, phase-shifted per region and channel), region drift on membrane/web/filaments/veins/fragments objects, cluster drift/rotation on droplets/particles, root float (no scale keys), light energy shimmer, per-region vein emission strength. 29,430 morph keys in total.

The 12 s test (`AETHER_ANIMATION_TEST.mp4`) renders frames 1–288: 0–3 s Idle, 3–6 s Listening, 6–9 s Speaking, 9–12 s High Intensity.

## QC results (frames 1, 25, 49, 97, 145, 193, 241, 289 = 0, 1, 2, 4, 6, 8, 10, 12 s)

- Silhouette changes across all sampled frames; structure-only bbox moves from 9.96×3.06×1.43 at 0 s to 11.29×3.92×2.23 at 10 s (spreads, bulges, opens gaps) and back toward 10.46×3.28×1.59 at 12 s.
- Wide and flat: W/H 3.21–3.25 at rest/Listening, 2.87–2.98 while Speaking/High; depth stays 1.4–2.2 against width 10–11.3.
- Strands, membranes, web ligaments, droplets and particles are visible in the Cycles QC renders and EEVEE video frames.
- No central knot: seven overlapping regions spread across the width; no core object or centre bright source.
- No heartbeat: root scale stays (1, 1, 1) with no scale keys; target intensities per channel vary independently; region weights are uncorrelated (e.g. at 8 s Tendril weights on WEB R1..R7 are 0.84, 0.85, 0.36, 0.08, 0.88, 0.06, 0.55).
- No circular audio rings: no ring objects, meshes or materials in the .blend or the GLB.
- Different regions move independently: per-region weights, object drift and per-region vein glow all use different seeds/phases.

## Verification notes

- `.blend` check: 62 objects, 45 meshes, 45 morph meshes, 43,529 vertices, 70,084 triangles, 7 lights, 1 camera, markers and frame range correct, forbidden RING/CORE names absent.
- `.glb` check: glTF 2.0, 8,307,952 bytes, 45 mesh nodes, 45 morph meshes, all with the exact six target names, all default weights 0, neutral node transforms, 70,084 triangles, 47,069 vertices, 0 animations, 0 cameras, no lights.
