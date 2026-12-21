import { HUD, TILE, KERB, BLOCKS, BLOCK_SIZE, cellX, cellZ } from './config';
import { isRoad, roadCellList } from './roads';
import { PROM_X, SAND_FROM, SAND_TO } from './juhu';
import { parkedAutos } from './vehicles';
import { player } from './player';
import { cam } from './followCam';
import { drive } from './drive';

// Minimap and big map, both on plain 2D canvases (no 3D pass). The city is drawn ONCE into an offscreen canvas
// (north up, M.layerPx px per metre); each frame is then one drawImage of it under a rotation, plus the auto dots and the
// player arrow. World axes: x east, z south (north is -z). Heading yaw: forward = (sin yaw, cos yaw).
//   round map: rotated by theta = cam.yaw - PI so the camera's forward points up; the arrow is rotated by cam.yaw - yaw.
//   big map:   north up, never rotates; the arrow is rotated by PI - yaw.
const M = HUD.map, C = M.c, W = M.x1 - M.x0, H = M.z1 - M.z0;
let layer: HTMLCanvasElement;
let wrap: HTMLElement, cv: HTMLCanvasElement, ctx: CanvasRenderingContext2D;
let bigWrap: HTMLElement, bigCv: HTMLCanvasElement, bigCtx: CanvasRenderingContext2D;
let size = M.size, dpr = 1, bigW = 0, bigH = 0, big = false, zoomR = M.radiusFoot, tick = 0;
let last = { px: NaN, pz: NaN, cy: NaN, y: NaN, r: NaN, big: false, autos: -1 };

// ---- test probe: what the last frames really drew (matrices read back from the canvas context) ----
let probing = false;
export const setMapProbe = (on: boolean) => { probing = on; };
export const mapProbe = {
  roundLayer: null as DOMMatrix | null, roundArrow: null as DOMMatrix | null, roundN: { x: 0, y: 0 },
  bigArrow: null as DOMMatrix | null, bigPlayer: { x: 0, y: 0 }, size: 0, dpr: 1, bigW: 0, bigH: 0, drawn: 0,
};
const mat = (m: DOMMatrix | null) => m && { a: m.a, b: m.b, c: m.c, d: m.d, e: m.e, f: m.f };
export const mapProbeData = () => ({ ...mapProbe, roundLayer: mat(mapProbe.roundLayer), roundArrow: mat(mapProbe.roundArrow), bigArrow: mat(mapProbe.bigArrow) });
const times: number[] = []; let timeSum = 0, timeMax = 0;
export const mapStats = () => ({ avgMs: +(timeSum / Math.max(1, times.length)).toFixed(3), maxMs: +timeMax.toFixed(3), drawn: mapProbe.drawn });

export function mountMinimap() {
  document.body.insertAdjacentHTML('beforeend',
    `<div id="v2-map" role="button" aria-label="Map" tabindex="-1"><canvas></canvas></div>
     <div id="v2-bigmap" hidden role="button" aria-label="Close map"><canvas></canvas></div>`);
  wrap = document.getElementById('v2-map')!; cv = wrap.querySelector('canvas')!; ctx = cv.getContext('2d')!;
  bigWrap = document.getElementById('v2-bigmap')!; bigCv = bigWrap.querySelector('canvas')!; bigCtx = bigCv.getContext('2d')!;
  wrap.addEventListener('click', () => { toggleMap(); });
  bigWrap.addEventListener('click', () => { toggleMap(); });
  addEventListener('resize', () => { measure(true); });
  measure(true);
}

export const mapOpen = () => big;
export function toggleMap() {
  big = !big; bigWrap.hidden = !big; document.body.classList.toggle('map-open', big);
  if (big) measure(true);
  last.px = NaN;   // force a redraw
  return big;
}

// css size of the round map (CSS decides: 150 px, or 96 px on phones) and of the big map (fits the window, keeps the city's shape)
function measure(force = false) {
  const s = wrap.clientWidth || M.size, d = Math.min(window.devicePixelRatio || 1, 2);
  if (force || s !== size || d !== dpr) { size = s; dpr = d; cv.width = cv.height = Math.round(s * d); last.px = NaN; }
  if (big) {
    // phone in landscape: stay between the left and right control columns, so no driving button is covered while the map is open
    const side = document.body.classList.contains('touch') && innerWidth > innerHeight ? M.bigSide : 0;
    let w = Math.min(innerWidth * 0.92 - 2 * side, M.bigMax), h = w * H / W; const maxH = innerHeight * 0.8;
    if (h > maxH) { h = maxH; w = h * W / H; }
    if (force || Math.abs(w - bigW) > 0.5 || Math.abs(h - bigH) > 0.5) {
      bigW = w; bigH = h; bigCv.style.width = w + 'px'; bigCv.style.height = h + 'px'; bigCv.width = Math.round(w * dpr); bigCv.height = Math.round(h * dpr); last.px = NaN;
    }
  }
}

// ---- the static city, drawn once from the real layout ----
export function buildMinimapLayer() {
  const k = M.layerPx; layer = document.createElement('canvas'); layer.width = W * k; layer.height = H * k;
  const g = layer.getContext('2d')!;
  g.scale(k, k); g.translate(-M.x0, -M.z0);
  const rect = (c: string, x: number, z: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x, z, w, h); };
  rect(C.earth, M.x0, M.z0, W, H);
  rect(C.sea, M.x0, M.z0, SAND_TO - M.x0, H);                                  // sea
  rect(C.sand, SAND_TO, -75, SAND_FROM - SAND_TO, 150);                        // beach
  rect(C.wet, SAND_TO - 2, -75, 6, 150);                                       // wet sand
  rect(C.grass, -135, -25, 90, 20); rect(C.grass, -135, 5, 90, 20);            // Juhu Road verges
  rect(C.prom, PROM_X - 4, -35, 8, 70);                                        // promenade
  for (const b of BLOCKS) rect(C.slab, b.cx - BLOCK_SIZE / 2, b.cz - BLOCK_SIZE / 2, BLOCK_SIZE, BLOCK_SIZE);
  // roads: each cell's asphalt square plus an arm to every neighbouring road cell
  const half = TILE / 2, arms: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  const cells = roadCellList();
  for (const [i, j] of cells) {
    const x = cellX(i), z = cellZ(j); rect(C.road, x - KERB, z - KERB, KERB * 2, KERB * 2);
    for (const [dx, dz] of arms) if (isRoad(i + dx, j + dz))
      rect(C.road, dx ? (dx > 0 ? x : x - half) : x - KERB, dz ? (dz > 0 ? z : z - half) : z - KERB, dx ? half : KERB * 2, dz ? half : KERB * 2);
  }
  g.strokeStyle = 'rgba(244,241,234,.35)'; g.lineWidth = 0.4; g.setLineDash([2, 2]);   // centre lines
  g.beginPath();
  for (const [i, j] of cells) for (const [dx, dz] of arms) if (dx + dz > 0 && isRoad(i + dx, j + dz)) { g.moveTo(cellX(i), cellZ(j)); g.lineTo(cellX(i) + dx * TILE, cellZ(j) + dz * TILE); }
  g.stroke();
}

const arrowPath = (g: CanvasRenderingContext2D, s: number) => {
  s *= 1.25;
  g.beginPath(); g.moveTo(0, -9 * s); g.lineTo(6 * s, 7 * s); g.lineTo(0, 3.5 * s); g.lineTo(-6 * s, 7 * s); g.closePath();
  g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2; g.strokeStyle = C.ink; g.lineJoin = 'round'; g.stroke();
};
const dot = (g: CanvasRenderingContext2D, x: number, y: number, r: number) => {
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = C.auto; g.fill(); g.lineWidth = 1; g.strokeStyle = C.ink; g.stroke();
};
const PLACE_LABELS: [string, number, number][] = [['Andheri West', 0, -52], ['Juhu Road', -90, -30], ['Juhu Beach', -170, -62], ['Sea', -208, 0]];

// call every frame after the follow camera
export function updateMinimap(dt: number) {
  const t0 = performance.now();
  if ((++tick & 31) === 0) measure();
  zoomR += ((drive.active ? M.radiusDrive : M.radiusFoot) - zoomR) * (1 - Math.exp(-M.ease * dt));
  let mask = 0; for (let i = 0; i < parkedAutos.length; i++) if (parkedAutos[i].handle.active) mask |= 1 << i;
  const px = player.x, pz = player.z, yaw = player.yaw, cy = cam.yaw;
  const l = last, same = Math.abs(px - l.px) < 0.02 && Math.abs(pz - l.pz) < 0.02 && Math.abs(cy - l.cy) < 0.002 && Math.abs(yaw - l.y) < 0.002 && Math.abs(zoomR - l.r) < 0.05 && big === l.big && mask === l.autos;
  if (!same) {
    l.px = px; l.pz = pz; l.cy = cy; l.y = yaw; l.r = zoomR; l.big = big; l.autos = mask;
    drawRound(px, pz, yaw, cy, mask);
    if (big) drawBig(px, pz, yaw, mask);
    mapProbe.drawn++;
  }
  const ms = performance.now() - t0; times.push(ms); timeSum += ms; if (ms > timeMax) timeMax = ms;
  if (times.length > 240) timeSum -= times.shift()!;
}

function drawRound(px: number, pz: number, yaw: number, cy: number, mask: number) {
  const S = size, R = S / 2, zoom = R / zoomR, theta = cy - Math.PI;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, S, S);
  ctx.save(); ctx.beginPath(); ctx.arc(R, R, R - 1, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = C.earth; ctx.fillRect(0, 0, S, S);
  ctx.translate(R, R); ctx.rotate(theta); ctx.scale(zoom, zoom); ctx.translate(-px, -pz);   // world metres -> map pixels
  ctx.drawImage(layer, M.x0, M.z0, W, H);
  if (probing) mapProbe.roundLayer = ctx.getTransform();
  for (let i = 0; i < parkedAutos.length; i++) if (mask & (1 << i)) dot(ctx, parkedAutos[i].x, parkedAutos[i].z, 2.8 / zoom);
  ctx.restore();
  ctx.save(); ctx.translate(R, R); ctx.rotate(cy - yaw);   // the arrow: forward is up on screen when the player faces where the camera looks
  arrowPath(ctx, S / 150 * 1.1 + 0.2);
  if (probing) mapProbe.roundArrow = ctx.getTransform();
  ctx.restore();
  const nx = R + (R - 9) * Math.sin(theta), ny = R - (R - 9) * Math.cos(theta);   // north is (0, -1) in the world
  ctx.beginPath(); ctx.arc(nx, ny, 7.5, 0, Math.PI * 2); ctx.fillStyle = C.ink; ctx.fill();
  ctx.fillStyle = C.gold; ctx.font = '800 10px "Baloo 2", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('N', nx, ny + 0.5);
  if (probing) { mapProbe.roundN = { x: nx, y: ny }; mapProbe.size = S; mapProbe.dpr = dpr; }
}

function drawBig(px: number, pz: number, yaw: number, mask: number) {
  const g = bigCtx, w = bigW, h = bigH, k = w / W, X = (x: number) => (x - M.x0) * k, Z = (z: number) => (z - M.z0) * k;
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  g.drawImage(layer, 0, 0, w, h);
  g.font = '800 14px "Baloo 2", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 4; g.strokeStyle = 'rgba(27,31,59,.85)'; g.fillStyle = '#fff';
  for (const [n, x, z] of PLACE_LABELS) { g.strokeText(n, X(x), Z(z)); g.fillText(n, X(x), Z(z)); }
  for (let i = 0; i < parkedAutos.length; i++) if (mask & (1 << i)) dot(g, X(parkedAutos[i].x), Z(parkedAutos[i].z), 3.2);
  g.save(); g.translate(X(px), Z(pz)); g.rotate(Math.PI - yaw); arrowPath(g, 1.3);   // north up: forward (sin yaw, cos yaw) turns the arrow by PI - yaw
  if (probing) { mapProbe.bigArrow = g.getTransform(); mapProbe.bigPlayer = { x: X(px), y: Z(pz) }; mapProbe.bigW = w; mapProbe.bigH = h; mapProbe.dpr = dpr; }
  g.restore();
  g.beginPath(); g.arc(w - 22, 22, 13, 0, Math.PI * 2); g.fillStyle = C.ink; g.fill();   // fixed north marker
  g.fillStyle = C.gold; g.font = '800 13px "Baloo 2", sans-serif'; g.fillText('N', w - 22, 23);
  g.beginPath(); g.moveTo(w - 22, 4); g.lineTo(w - 18, 11); g.lineTo(w - 26, 11); g.closePath(); g.fill();
}
