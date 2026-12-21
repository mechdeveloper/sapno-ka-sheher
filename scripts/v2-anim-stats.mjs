import { NodeIO } from '@gltf-transform/core';
const doc = await new NodeIO().read(process.argv[2]), root = doc.getRoot();
const len = v => Math.hypot(...v);
for (const a of root.listAnimations()) {
  console.log('clip', a.getName());
  const rows = [];
  for (const c of a.listChannels()) {
    const n = c.getTargetNode(), path = c.getTargetPath(), arr = c.getSampler().getOutput().getArray(), cnt = c.getSampler().getOutput().getCount();
    if (path === 'rotation') continue;
    let mn = [1e9,1e9,1e9], mx = [-1e9,-1e9,-1e9];
    for (let i = 0; i < cnt; i++) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], arr[i*3+k]); mx[k] = Math.max(mx[k], arr[i*3+k]); }
    const rest = path === 'scale' ? n.getScale() : n.getTranslation();
    rows.push([n.getName(), path, 'rest', rest.map(v=>+v.toFixed(4)).join(','), 'min', mn.map(v=>+v.toFixed(4)).join(','), 'max', mx.map(v=>+v.toFixed(4)).join(','), 'ratio|first|/|rest|', (len(arr.slice(0,3))/len(rest)).toFixed(3)]);
  }
  for (const r of rows.filter(r => /Hips|UpperLeg.L|LowerLeg.L|Foot.L|Root|Armature/i.test(r[0]) ).slice(0,12)) console.log(' ', r.join(' '));
  const sc = rows.filter(r=>r[1]==='scale'); console.log('  scale tracks', sc.length, 'non-identity', sc.filter(r=>r[5]!=='1,1,1'||r[7]!=='1,1,1').length);
  const tr = rows.filter(r=>r[1]==='translation'); console.log('  translation tracks', tr.length, 'ratio range', Math.min(...tr.map(r=>+r[9])), Math.max(...tr.map(r=>+r[9])));
}
