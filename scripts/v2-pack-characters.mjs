// Splits a combined Quaternius character GLB into one small, ready-to-tint GLB per character.
//   node scripts/v2-pack-characters.mjs --inspect <master.glb>
//   node scripts/v2-pack-characters.mjs <master.glb> <outDir> <Prefix[+Prefix2][:outName]>...
// The master GLB is the pack's FBX converted with three's FBXLoader + GLTFExporter (see docs/GDD-v4.md notes).
// A character is every mesh node whose name starts with "<Prefix>_" (Body, Head, Legs, Feet ...). For each one this:
//   - keeps the Idle_Neutral, Walk and Run clips (renamed Idle, Walk, Run) and removes all other clips
//   - makes every skin share the one animated skeleton (the FBX import made 48 copies) and resets the 100x armature scale
//   - merges the character into ONE mesh with ONE primitive: no normals (render with flatShading: true), welded vertices,
//     COLOR_0 = the material colour, _PART = tint class: 0 keep, 1 skin, 2 top, 3 bottom, 4 hair, 5 darker skin
import { NodeIO } from '@gltf-transform/core';
import { prune, dedup } from '@gltf-transform/functions';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const inspect = args[0] === '--inspect';
if (inspect) args.shift();
const [src, outDir, ...names] = args;
const io = new NodeIO();

const triCount = (mesh) => mesh.listPrimitives().reduce((n, p) => n + (p.getIndices() ? p.getIndices().getCount() : p.getAttribute('POSITION').getCount()) / 3, 0);
const indicesOf = (p) => p.getIndices()?.getArray() ?? Uint32Array.from({ length: p.getAttribute('POSITION').getCount() }, (_, i) => i);   // non-indexed primitives
const prefixOf = (n) => (n || '').split('_')[0];
const partOf = (n) => (n || '').split('_').slice(1).join('_');
const hex = (c) => '#' + c.slice(0, 3).map(v => Math.round(Math.pow(v, 1 / 2.2) * 255).toString(16).padStart(2, '0')).join('');

if (inspect) {
  const doc = await io.read(src), root = doc.getRoot();
  console.log('animations:', root.listAnimations().map(a => `${a.getName()} (${a.listChannels().length} ch)`).join(', '));
  console.log('skins:', root.listSkins().length, ' joints in first skin:', root.listSkins()[0]?.listJoints().length, ' nodes:', root.listNodes().length);
  console.log('bones:', root.listSkins()[0]?.listJoints().map(j => j.getName()).join(', '));
  const groups = {};
  for (const node of root.listNodes()) {
    const m = node.getMesh(); if (!m) continue;
    const g = (groups[prefixOf(node.getName())] ||= { parts: [], tris: 0, mats: new Set(), tex: false });
    g.parts.push(node.getName()); g.tris += triCount(m);
    for (const p of m.listPrimitives()) { const mat = p.getMaterial(); if (mat) { g.mats.add(`${mat.getName()}=${hex(mat.getBaseColorFactor())}`); if (mat.getBaseColorTexture()) g.tex = true; } }
  }
  for (const [k, g] of Object.entries(groups)) console.log(k.padEnd(10), String(g.tris).padStart(6), 'tris', g.tex ? 'TEXTURED' : 'flat', '|', g.parts.join(' '), '|', [...g.mats].join(' '));
  console.log('textures:', root.listTextures().length);
  let geo = 0, anim = 0; const attrs = {};
  for (const m of root.listMeshes()) for (const p of m.listPrimitives()) { for (const sem of p.listSemantics()) { const n = p.getAttribute(sem).getArray().byteLength; attrs[sem] = (attrs[sem] || 0) + n; geo += n; } if (p.getIndices()) geo += p.getIndices().getArray().byteLength; }
  for (const a of root.listAnimations()) { let b = 0; for (const sm of a.listSamplers()) b += sm.getInput().getArray().byteLength + sm.getOutput().getArray().byteLength; anim += b; console.log('clip', a.getName(), (b / 1024).toFixed(0) + ' kB', 'keys', a.listSamplers()[0]?.getInput().getCount()); }
  console.log('geometry kB', (geo / 1024).toFixed(0), 'animation kB', (anim / 1024).toFixed(0), JSON.stringify(attrs));
  process.exit(0);
}

// ---- tint classes -------------------------------------------------------------------------------------------------
const KEEP = 0, SKIN = 1, TOP = 2, BOTTOM = 3, HAIR = 4, SKIN_DARK = 5;
function classify(matName, meshPart, dominant) {
  if (/^Skin_Dark/i.test(matName)) return SKIN_DARK;
  if (/^Skin/i.test(matName)) return SKIN;
  if (/^(Hair|Eyebrow|Moustache|Beard)/i.test(matName)) return HAIR;
  if (matName === dominant) return meshPart === 'Body' ? TOP : meshPart === 'Legs' ? BOTTOM : KEEP;
  return KEEP;
}

fs.mkdirSync(outDir, { recursive: true });
const CLIPS = { 'CharacterArmature|Idle_Neutral': 'Idle', 'CharacterArmature|Walk': 'Walk', 'CharacterArmature|Run': 'Run', Idle_Neutral: 'Idle', Walk: 'Walk', Run: 'Run' };
// METRES=1: the master GLB comes from scripts/v2-blender-bake.py (already metres, IK baked), not from the FBX (centimetres, no knee bend)
const METRES = process.env.METRES === '1';
for (const spec of names) {
  const [prefixes, outName = spec.split(':')[0].split('+')[0].toLowerCase()] = spec.split(':');
  const wanted = prefixes.split('+');   // "Formal+Formad" merges a misspelt head mesh into the same character
  const doc = await io.read(src), root = doc.getRoot();

  // 1. keep only this character's mesh nodes
  const meshNodes = [];
  for (const node of root.listNodes()) {
    if (!node.getMesh()) continue;
    if (wanted.includes(prefixOf(node.getName()))) meshNodes.push(node); else node.dispose();
  }
  if (!meshNodes.length) throw new Error('no meshes for ' + prefixes);

  // 2. clips: keep three, rename; dispose channels and samplers of the rest (they keep thousands of accessors alive)
  for (const a of root.listAnimations()) {
    const k = CLIPS[a.getName()];
    if (k) { a.setName(k); continue; }
    for (const c of a.listChannels()) c.dispose();
    for (const sm of a.listSamplers()) sm.dispose();
    a.dispose();
  }

  // the animated skeleton = every node a channel targets (taken BEFORE tracks are dropped below)
  const animated = new Map();
  for (const a of root.listAnimations()) for (const c of a.listChannels()) { const n = c.getTargetNode(); if (n) animated.set(n.getName(), n); }

  // 2b. leaner clips: no scale tracks, no translation track that never moves, nothing for the PT (pole target) bones.
  //     What stays: rotations, plus the translation of Body (hips bob) and of Foot L/R (the foot bones are not children of the legs).
  for (const a of root.listAnimations()) for (const c of a.listChannels()) {
    const path_ = c.getTargetPath(), n = c.getTargetNode()?.getName() ?? '';
    let drop = path_ === 'scale' || /^PT/.test(n);
    if (!drop && path_ === 'translation') {
      const v = c.getSampler().getOutput().getArray(); drop = true;
      for (let i = 3; i < v.length; i++) if (Math.abs(v[i] - v[i % 3]) > 1e-4) { drop = false; break; }
    }
    if (drop) { const sm = c.getSampler(); c.dispose(); if (!sm.listParents().some(p => p.propertyType === 'AnimationChannel')) sm.dispose(); }
  }

  // 3. every skin to the animated bones (matched by name), delete the other skeleton copies
  const skinNodes = [];
  for (const skin of root.listSkins()) {
    const old = skin.listJoints(), fresh = old.map(j => animated.get(j.getName()));
    if (fresh.some(j => !j)) throw new Error('joint without an animated twin in ' + prefixes);
    old.forEach(j => skin.removeJoint(j)); fresh.forEach(j => skin.addJoint(j));
    skin.setSkeleton(null); skinNodes.push(skin);
  }
  const usedSkins = [...new Set(meshNodes.map(n => n.getSkin()))];
  const ref = usedSkins[0].listJoints().map(j => j.getName()).join(',');
  for (const s of usedSkins) if (s.listJoints().map(j => j.getName()).join(',') !== ref) throw new Error('skins differ in ' + prefixes);

  // 4. skinned mesh node transforms are ignored by glTF: reset them. The pack is modelled in centimetres (a 183 unit tall
  //    man), so the topmost node gets scale 0.01 below (step 6) to make the file metres.
  for (const n of meshNodes) { n.setTranslation([0, 0, 0]); n.setRotation([0, 0, 0, 1]); n.setScale([1, 1, 1]); }

  // 5. merge the character's primitives into one welded primitive with baked colour and tint class
  const buffer = root.listBuffers()[0];
  const pos = [], jnt = [], wgt = [], col = [], part = [], idx = [];
  const seenPrim = new Set();
  for (const node of meshNodes) {
    const mesh = node.getMesh(), meshPart = partOf(node.getName());
    const prims = mesh.listPrimitives();
    const triByMat = {};
    for (const p of prims) { const nm = p.getMaterial()?.getName() ?? ''; if (!/^(Skin|Hair|Eyebrow|Moustache|Beard|Eye$)/i.test(nm)) triByMat[nm] = (triByMat[nm] || 0) + indicesOf(p).length; }
    const dominant = Object.entries(triByMat).sort((a, b) => b[1] - a[1])[0]?.[0];
    for (const p of prims) {
      const iArr = indicesOf(p), mat = p.getMaterial(), nm = mat?.getName() ?? '';
      let h = 0; for (let i = 0; i < iArr.length; i++) h = (h * 31 + iArr[i]) | 0;
      const dupKey = node.getName() + '|' + nm + '|' + iArr.length + '|' + h;
      if (seenPrim.has(dupKey)) continue;           // the FBX import emits some material groups twice
      seenPrim.add(dupKey);
      const P = p.getAttribute('POSITION'), J = p.getAttribute('JOINTS_0'), W = p.getAttribute('WEIGHTS_0');
      const c = mat ? mat.getBaseColorFactor() : [0.5, 0.5, 0.5, 1], cls = classify(nm, meshPart, dominant);
      const remap = new Map(), v = [0, 0, 0], j = [0, 0, 0, 0], w = [0, 0, 0, 0];
      for (let k = 0; k < iArr.length; k++) {
        const src = iArr[k]; P.getElement(src, v); J.getElement(src, j); W.getElement(src, w);
        const key = v.map(x => x.toFixed(5)).join() + '|' + j.join() + '|' + w.map(x => x.toFixed(4)).join();
        let at = remap.get(key);
        if (at === undefined) { at = pos.length / 3; remap.set(key, at); pos.push(...v); jnt.push(...j); wgt.push(...w); col.push(c[0], c[1], c[2]); part.push(cls); }
        idx.push(at);
      }
    }
  }
  const acc = (arr, type) => doc.createAccessor().setArray(arr).setType(type).setBuffer(buffer);
  const material = doc.createMaterial('character').setBaseColorFactor([1, 1, 1, 1]).setRoughnessFactor(0.85).setMetallicFactor(0);
  const prim = doc.createPrimitive().setMaterial(material)
    .setAttribute('POSITION', acc(new Float32Array(pos), 'VEC3'))
    .setAttribute('JOINTS_0', acc(new Uint8Array(jnt), 'VEC4'))
    .setAttribute('WEIGHTS_0', acc(new Float32Array(wgt), 'VEC4'))
    .setAttribute('COLOR_0', acc(new Float32Array(col), 'VEC3'))
    .setAttribute('_PART', acc(new Uint8Array(part), 'SCALAR'))
    .setIndices(acc(new Uint16Array(idx), 'SCALAR'));
  const mesh = doc.createMesh(outName).addPrimitive(prim);
  const keepNode = meshNodes[0];
  keepNode.setName(outName).setMesh(mesh);
  for (const n of meshNodes.slice(1)) n.dispose();

  // 6. drop everything that is not the animated skeleton, its parents or the one mesh node
  const keep = new Set();
  const keepWithParents = (n) => { for (let x = n; x && !keep.has(x); x = x.getParentNode()) keep.add(x); };
  for (const n of animated.values()) keepWithParents(n);
  keepWithParents(keepNode);
  for (const n of root.listNodes()) if (!keep.has(n)) n.dispose();
  for (const s of root.listSkins()) if (s !== keepNode.getSkin()) s.dispose();
  let top = keepNode; while (top.getParentNode()) top = top.getParentNode();
  if (!METRES) top.setScale([0.01, 0.01, 0.01]);
  await doc.transform(prune(), dedup());

  const out = path.join(outDir, outName + '.glb');
  await io.write(out, doc);
  console.log(out, (fs.statSync(out).size / 1024).toFixed(0) + ' kB', pos.length / 3 + ' vertices', idx.length / 3 + ' triangles');
}
