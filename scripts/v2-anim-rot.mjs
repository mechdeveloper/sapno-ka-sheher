// Usage: node scripts/v2-anim-rot.mjs <glb> <clip> <bone...>  Rotation range (degrees from first key) of the given bones.
import { NodeIO } from '@gltf-transform/core';
const [f, clip, ...bones] = process.argv.slice(2);
const a = (await new NodeIO().read(f)).getRoot().listAnimations().find(x => x.getName() === clip);
for (const c of a.listChannels()) {
  if (c.getTargetPath() !== 'rotation' || !bones.includes(c.getTargetNode().getName())) continue;
  const q = c.getSampler().getOutput().getArray(); let mx = 0;
  for (let i = 4; i < q.length; i += 4) { const d = Math.abs(q[i]*q[0]+q[i+1]*q[1]+q[i+2]*q[2]+q[i+3]*q[3]); mx = Math.max(mx, 2 * Math.acos(Math.min(1, d)) * 180 / Math.PI); }
  console.log(c.getTargetNode().getName().padEnd(12), 'keys', q.length / 4, 'max rot change deg', mx.toFixed(1));
}
