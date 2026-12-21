// Usage: node scripts/v2-anim-report.mjs <glb>   Lists track types per bone for each clip, rest-pose bone lengths, hips travel per clip.
import { NodeIO } from '@gltf-transform/core';
const doc = await new NodeIO().read(process.argv[2]), root = doc.getRoot();
const skin = root.listSkins()[0], joints = skin.listJoints();
console.log('joints', joints.length, 'skeleton root', skin.getSkeleton()?.getName());
const sc = (n) => n.getScale().map(v => +v.toFixed(4)).join(',');
const nonUnit = root.listNodes().filter(n => n.getScale().some(v => Math.abs(v - 1) > 1e-4));
console.log('nodes with non-unit rest scale:', nonUnit.map(n => n.getName() + '[' + sc(n) + ']').join(' ') || 'none');
let p = joints[0]; while (p.getParentNode()) { p = p.getParentNode(); console.log('ancestor', p.getName(), 'scale', sc(p), 'rot', p.getRotation().map(v=>+v.toFixed(3))); }
for (const a of root.listAnimations()) {
  const by = {}; let dur = 0;
  for (const c of a.listChannels()) { const k = c.getTargetNode()?.getName(); (by[k] ||= {})[c.getTargetPath()] = c.getSampler().getInput().getCount(); dur = Math.max(dur, c.getSampler().getInput().getMax([])[0]); }
  const sum = {}; for (const [b, t] of Object.entries(by)) { const key = Object.keys(t).sort().join('+'); (sum[key] ||= []).push(b); }
  console.log('\nclip', a.getName(), 'dur', dur.toFixed(3));
  for (const [k, bs] of Object.entries(sum)) console.log('  ', k.padEnd(28), bs.length, bs.length < 6 ? bs.join(',') : '');
}
