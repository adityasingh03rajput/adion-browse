# AETHER — living liquid-energy companion

Procedural prototype built in Blender 5.2.1 through the Blender MCP addon (`execute_blender_code`).

## Files

| File | What it is |
| --- | --- |
| `AETHER_MASTER.blend` | Editable master scene: hierarchy, morph targets, six animation states, materials, lights, camera, compositor bloom. |
| `AETHER.glb` | Real-time export for Three.js / React Three Fiber. Metallic-free Principled materials become glTF PBR with `KHR_materials_transmission`, `KHR_materials_clearcoat`, `KHR_materials_ior`, `KHR_materials_emissive_strength`. Morph targets exported, default weights 0. Lights/camera excluded. |
| `AETHER_PREVIEW.png` | 1280×720 cinematic Cycles render (front three-quarter, dark background). |
| `AETHER_ANIMATION_TEST.mp4` | 12 s, 960×540, 24 fps EEVEE render of states 01–04 (Idle, Listening, Speaking, High Intensity) with labels. |

## Scene hierarchy

```
AETHER_ROOT (empty, holds pose/float motion)
├── AETHER_CORE (mesh, 5120 tris, MAT_AETHER_Liquid_Surface)
│   └── AETHER_CORE_GLOW (mesh, 1280 tris, MAT_AETHER_Inner_Energy)
├── AETHER_MEMBRANE (mesh, 840 tris, MAT_AETHER_Liquid_Surface)
├── AETHER_TENDRILS (mesh, 2790 tris, MAT_AETHER_Liquid_Surface)
├── AETHER_DROPLETS (mesh, 2880 tris, MAT_AETHER_Droplet)
├── AETHER_ENERGY_VEINS (mesh, 3468 tris, MAT_AETHER_Vein)
├── AETHER_PARTICLES (mesh, 1440 tris, MAT_AETHER_Particle)
├── AETHER_WAVE_RINGS (empty)
│   └── RING_01 … RING_04 (meshes, MAT_AETHER_Ring_01 … _04)
└── AETHER_LIGHTS (empty)
    ├── LIGHT_Key, LIGHT_Rim_L, LIGHT_Rim_R, LIGHT_Under, LIGHT_Top (area)
    └── LIGHT_CoreGlow (point)
AETHER_CAMERA (scene camera, not parented to the root)
```

Total: 19,114 triangles. All meshes use smooth normals and clean names.

## Voice-reactive morph channels

Six relative shape keys on `AETHER_CORE`, `AETHER_CORE_GLOW`, `AETHER_MEMBRANE`, `AETHER_TENDRILS`, `AETHER_ENERGY_VEINS`, `AETHER_DROPLETS` (exported as glTF morph targets, in this order):

1. `Morph_Amplitude` — ripple breathing/swell
2. `Morph_Expansion` — outward growth
3. `Morph_Compression` — inward squeeze
4. `Morph_Wave` — travelling surface wave and swirl
5. `Morph_Tendril` — reach/twist of tendrils and outer mass
6. `Morph_Pulse` — localised energy pulses

Driver ideas for React Three Fiber + Web Audio API:

```js
const { nodes, materials } = useGLTF('/AETHER.glb');
const core = nodes.AETHER_CORE;
// in useFrame, below is passed straight to core.morphTargetInfluences
// each targetName resolves to an index: Morph_Amplitude, Morph_Expansion, ...
```

Suggested mapping: `AnalyserNode` RMS amplitude → `Morph_Amplitude`, `Morph_Pulse`; clamped voice intensity → `Morph_Expansion`; inverse envelope → `Morph_Compression`; bass/mid band energy → `Morph_Wave`; speech activity → `Morph_Tendril`. Scale all values 0..1.

Ring waves (`RING_01…04`) and particles (`AETHER_PARTICLES`) have no morph targets. Animate them in code: scale each ring from ~0.72 to ~1.18 and fade material opacity per cycle; rotate `AETHER_PARTICLES` around Y/Z for orbit motion. Ring materials are separate (`MAT_AETHER_Ring_01…04`) so opacity can change per ring.

## Animation states in the .blend

Timeline: 24 fps, frames 1–432 (18 s), marked with timeline markers:

| Marker | Frames | Content |
| --- | --- | --- |
| `STATE_01_IDLE` | 1–72 | gentle float, calm breathing, low glow |
| `STATE_02_LISTENING` | 73–144 | small contractions, surface vibration, wave rings, brighter energy |
| `STATE_03_SPEAKING` | 145–216 | squeeze/widen, membranes and tendrils stretch, travelling ripples, glow pulses |
| `STATE_04_HIGH_INTENSITY` | 217–288 | strongest compression/expansion, larger tendril reach, brighter veins, faster rings |
| `STATE_05_THINKING` | 289–360 | slow circulation, slow rotation, orbit motion, subtle contractions |
| `STATE_06_RESPONSE` | 361–432 | smooth outward expansion, flowing pulses, ease back to idle |

Keyframed channels: morph values on all six morph meshes, `AETHER_ROOT` location/rotation/scale, ring scale and ring material alpha, droplet float, particle rotation, emission strength of inner energy / liquid surface / veins, and `LIGHT_CoreGlow` energy.

## Look-dev notes

- Colour system: emerald `#00FF46`, prime neon `#39FF14`, deep green `#003B17`, soft pale particle glow.
- Liquid surface uses Principled BSDF with transmission 0.94, IOR 1.42, high clearcoat, plus a Cycles-only Volume Absorption node to deepen thick liquid; glTF keeps the Principled parameters.
- Bloom is done in Blender 5.2 compositor through the `AETHER_COMPOSITOR` node group (Glare: Bloom). In Three.js use a bloom post pass.
- `AETHER_README` text block inside the .blend repeats this summary.
