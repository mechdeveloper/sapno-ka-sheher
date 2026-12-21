// Usage: node scripts/v2-glb-summary.mjs <glb...>  Height, triangles, clips with track types, scale of the top nodes, material colours.
import { NodeIO } from '@gltf-transform/core';
for (const f of process.argv.slice(2)) {
  const doc = await new NodeIO().read(f), root = doc.getRoot();
  const mesh = root.listMeshes()[0], p = mesh.listPrimitives()[0], P = p.getAttribute('POSITION');
  let mn = 1e9, mx = -1e9, v = [0,0,0]; for (let i = 0; i < P.getCount(); i++) { P.getElement(i, v); mn = Math.min(mn, v[1]); mx = Math.max(mx, v[1]); }
  const top = root.listNodes().filter(n => !n.getParentNode()).map(n => n.getName() + ' s=' + n.getScale().map(x => +x.toFixed(3)));
  console.log(f.split('/').slice(-2).join('/'), 'tris', p.getIndices().getCount() / 3, 'meshYextent(local)', (mx - mn).toFixed(3), 'top', top.join(' | '), 'kB', (await import('node:fs')).statSync(f).size >> 10);
  for (const a of root.listAnimations()) { const t = {}; for (const c of a.listChannels()) t[c.getTargetPath()] = (t[c.getTargetPath()] || 0) + 1; console.log('   ', a.getName(), JSON.stringify(t)); }
}
