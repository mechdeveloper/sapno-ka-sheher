import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { PLAY } from './config';

// Quaternius CC0 characters (public/assets/quaternius, see its README). One skinned mesh each, 62 bones, in metres,
// facing +z, clips Idle / Walk / Run. The leg IK of the pack rig is baked into plain rotations in Blender
// (scripts/v2-blender-bake.py), so there is no runtime IK. Vertex attribute `color` holds the pack colour and `_part` the tint class.
export type CharKey = 'men-casual' | 'men-casual2' | 'men-suit' | 'women-casual' | 'women-formal';
export const CHAR_KEYS: CharKey[] = ['men-casual', 'men-casual2', 'men-suit', 'women-casual', 'women-formal'];
export const isFemale = (k: CharKey) => k.startsWith('women');
const FILES: Record<CharKey, string> = {
  'men-casual': 'modular-men/casual', 'men-casual2': 'modular-men/casual2', 'men-suit': 'modular-men/suit',
  'women-casual': 'modular-women/casual', 'women-formal': 'modular-women/formal',
};

interface Loaded { scene: THREE.Group; clips: Record<string, THREE.AnimationClip>; }
const loaded = {} as Record<CharKey, Loaded>;
export const charsLoaded = () => Object.keys(loaded).length === CHAR_KEYS.length;

export async function loadCharacters() {
  const loader = new GLTFLoader();
  await Promise.all(CHAR_KEYS.map(async (key) => {
    const g = await loader.loadAsync(import.meta.env.BASE_URL + 'assets/quaternius/' + FILES[key] + '.glb');
    const clips: Record<string, THREE.AnimationClip> = {};
    for (const a of g.animations) clips[a.name] = a;
    loaded[key] = { scene: g.scene, clips };
  }));
}

// ---- outfits ----
export interface Outfit { skin: number; top: number; bottom: number; hair: number; }
export function makeOutfit(rand: () => number, female: boolean): Outfit {
  const C = PLAY.char, pick = (a: number[]) => a[Math.floor(rand() * a.length)];
  const skin = pick(C.skin), hair = C.hair;
  if (female) {
    if (rand() < C.womenSariShare) { const s = pick(C.sari); return { skin, top: s, bottom: s, hair }; }
    return { skin, top: pick(C.kurta), bottom: pick(C.kurtaBottom), hair };
  }
  if (rand() < C.menKurtaShare) return { skin, top: pick(C.kurta), bottom: pick(C.kurtaBottom), hair };
  return { skin, top: pick(C.shirt), bottom: pick(C.trousers), hair };
}

const KEEP = 0, SKIN = 1, TOP = 2, BOTTOM = 3, HAIR = 4, SKIN_DARK = 5;
const _c = new THREE.Color();
// Rewrites the `color` attribute of a private copy of the geometry: classes 1 to 5 get the outfit colours.
function tint(geo: THREE.BufferGeometry, o: Outfit) {
  const part = geo.getAttribute('_part'), col = geo.getAttribute('color') as THREE.BufferAttribute;
  const lut: (THREE.Color | null)[] = [null, new THREE.Color(o.skin), new THREE.Color(o.top), new THREE.Color(o.bottom), new THREE.Color(o.hair), new THREE.Color(o.skin).multiplyScalar(0.8)];
  for (let i = 0; i < col.count; i++) { const c = lut[part.getX(i)]; if (c) col.setXYZ(i, c.r, c.g, c.b); }
  col.needsUpdate = true;
}

let sharedMaterial: THREE.MeshStandardMaterial;
const material = () => (sharedMaterial ||= new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.85 }));

export type Anim = 'idle' | 'walk' | 'run';
export interface Character {
  root: THREE.Group;                       // add this to the scene; origin at the feet, faces +z
  mesh: THREE.SkinnedMesh;
  mixer: THREE.AnimationMixer;
  actions: Record<Anim, THREE.AnimationAction>;
  bone: (name: string) => THREE.Object3D | undefined;
  play: (a: Anim, timeScale?: number, fade?: number) => void;
  current: Anim;
  locomote: (speed: number, dt: number) => void;   // blends idle / walk / run from the ground speed, one shared gait phase, no foot sliding
  update: (dt: number) => void;                    // advances the mixer (kept as the one entry point for every character)
}

export function makeCharacter(key: CharKey, outfit: Outfit): Character {
  const src = loaded[key];
  const clone = SkeletonUtils.clone(src.scene) as THREE.Group;
  let mesh!: THREE.SkinnedMesh;
  clone.traverse((o: any) => { if (o.isSkinnedMesh) mesh = o; });
  mesh.geometry = mesh.geometry.clone(); tint(mesh.geometry, outfit);
  mesh.material = material(); mesh.castShadow = false; mesh.receiveShadow = false; mesh.frustumCulled = false;
  const female = isFemale(key);
  const root = new THREE.Group(); root.add(clone);
  mesh.geometry.computeBoundingBox();            // bind pose, metres, feet at y = 0: the top of the box is the model's height
  root.scale.setScalar((female ? PLAY.char.womenHeight : PLAY.char.menHeight) / mesh.geometry.boundingBox!.max.y);   // the only scale in the hierarchy
  const mixer = new THREE.AnimationMixer(clone);
  const actions = {} as Record<Anim, THREE.AnimationAction>;
  let phase = 0; const w = { idle: 1, walk: 0, run: 0 };
  (['idle', 'walk', 'run'] as Anim[]).forEach((a) => {
    const act = mixer.clipAction(src.clips[a[0].toUpperCase() + a.slice(1)]); act.play(); act.setEffectiveWeight(a === 'idle' ? 1 : 0); actions[a] = act;
  });
  const ch: Character = {
    root, mesh, mixer, actions, current: 'idle',
    bone: (n) => clone.getObjectByName(n),
    play(a, timeScale = 1, fade = PLAY.char.fade) {
      for (const k of Object.keys(actions) as Anim[]) {
        const act = actions[k];
        if (k === a) { if (ch.current !== a) { act.reset(); act.setEffectiveWeight(1); act.play(); act.crossFadeFrom(actions[ch.current], fade, false); } act.setEffectiveTimeScale(timeScale); }
      }
      ch.current = a;
    },
    locomote(speed, dt) {
      const G = PLAY.gait, sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
      const moving = sm(G.idleOut0, G.idleOut1, speed), run = sm(G.runIn0, G.runIn1, speed);
      const tw = { idle: 1 - moving, walk: moving * (1 - run), run: moving * run }, k = 1 - Math.exp(-G.weightEase * dt);
      const wd = actions.walk.getClip().duration, rd = actions.run.getClip().duration;
      // one gait phase for both clips: cycles per second from the measured metres per cycle (stride length), blended with the weights
      const cps = speed / G.walkStride * (1 - run) + speed / G.runStride * run;
      phase = (phase + cps * dt) % 1;
      for (const a of ['idle', 'walk', 'run'] as Anim[]) {
        w[a] += (tw[a] - w[a]) * k;
        const act = actions[a]; act.enabled = true; act.setEffectiveWeight(Math.max(w[a], 1e-4));
        if (a === 'walk') { act.setEffectiveTimeScale(0); act.time = phase * wd; }
        else if (a === 'run') { act.setEffectiveTimeScale(0); act.time = ((phase + G.runPhase) % 1) * rd; }   // left foot forward at the same phase
      }
      ch.current = w.run > 0.5 ? 'run' : w.walk > 0.5 ? 'walk' : 'idle';
    },
    update(dt) { mixer.update(dt); },
  };
  return ch;
}

// ---- test line-up (?test=1&chars=1): 10 people, two outfits per model, half walking ----
const lineup: Character[] = [];
// a row across the road at x, starting at z0, everyone facing west (-x)
export function buildCharacterLineup(parent: THREE.Object3D, x: number, z0: number, seed = 7) {
  let s = seed; const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  CHAR_KEYS.forEach((key, i) => [0, 1].forEach((j) => {
    const c = makeCharacter(key, makeOutfit(rand, isFemale(key)));
    c.root.position.set(x, 0.2, z0 + (i * 2 + j) * 0.85); c.root.rotation.y = -Math.PI / 2;
    if ((i + j) % 2 === 0) c.play('walk'); else c.play('idle');
    parent.add(c.root); lineup.push(c);
  }));
}
export function updateCharacterTest(dt: number) { for (const c of lineup) c.update(dt); }
