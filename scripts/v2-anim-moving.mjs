// Usage: node scripts/v2-anim-moving.mjs <glb>  Bones whose translation track moves, whether they deform vertices, and the bone hierarchy.
import { NodeIO } from '@gltf-transform/core';
const doc = await new NodeIO().read(process.argv[2]), root = doc.getRoot();
const skin = root.listSkins()[0], joints = skin.listJoints(), idx = new Map(joints.map((j, i) => [j, i]));
const used = new Set();
for (const m of root.listMeshes()) for (const p of m.listPrimitives()) { const w = p.getAttribute('WEIGHTS_0'), j = p.getAttribute('JOINTS_0'); if (!w) continue; const wa = w.getArray(), ja = j.getArray(); for (let i = 0; i < wa.length; i++) if (wa[i] > 1e-4) used.add(ja[i]); }
console.log('deforming joints', used.size, 'of', joints.length);
console.log('non-deforming:', joints.filter((j, i) => !used.has(i)).map(j => j.getName()).join(' '));
const a = root.listAnimations().find(x => x.getName() === (process.argv[3] || 'Walk'));
const moving = [];
for (const c of a.listChannels()) { if (c.getTargetPath() !== 'translation') continue; const n = c.getTargetNode(), arr = c.getSampler().getOutput().getArray(), r = n.getTranslation(); let dev = 0; for (let i = 0; i < arr.length; i += 3) dev = Math.max(dev, Math.hypot(arr[i]-r[0], arr[i+1]-r[1], arr[i+2]-r[2])); if (dev > 1e-4) moving.push(`${n.getName()}(${dev.toFixed(3)}${idx.has(n) && used.has(idx.get(n)) ? ',DEFORMS' : ''})`); }
console.log(a.getName(), 'moving translation tracks:', moving.join(' '));
const tree = (n, d) => { if (idx.has(n)) console.log(' '.repeat(d) + n.getName() + (used.has(idx.get(n)) ? '' : ' [ik/ctrl]') + ' t=' + n.getTranslation().map(v=>+v.toFixed(3))); n.listChildren().forEach(c => tree(c, d + 1)); };
if (process.argv[4]) for (const s of root.listScenes()) s.listChildren().forEach(c => tree(c, 0));
