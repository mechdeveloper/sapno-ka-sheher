// Usage: node scripts/v2-anim-dev.mjs <glb>  Max deviation of every scale / translation track from the node's rest value.
import { NodeIO } from '@gltf-transform/core';
const doc = await new NodeIO().read(process.argv[2]);
for (const a of doc.getRoot().listAnimations()) {
  let ms = 0, mt = 0, ws = '', wt = '';
  for (const c of a.listChannels()) {
    const p = c.getTargetPath(); if (p === 'rotation') continue;
    const n = c.getTargetNode(), arr = c.getSampler().getOutput().getArray(), rest = p === 'scale' ? n.getScale() : n.getTranslation();
    let dev = 0; for (let i = 0; i < arr.length; i += 3) dev = Math.max(dev, Math.hypot(arr[i]-rest[0], arr[i+1]-rest[1], arr[i+2]-rest[2]));
    const rel = dev / (Math.hypot(...rest) || 1);
    if (p === 'scale' && dev > ms) { ms = dev; ws = n.getName(); } if (p === 'translation' && dev > mt) { mt = dev; wt = n.getName(); }
  }
  console.log(a.getName().padEnd(5), 'max scale dev', ms.toFixed(5), ws, '| max translation dev', mt.toFixed(5), wt);
}
