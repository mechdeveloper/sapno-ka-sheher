// Remote player avatars, speech bubbles and the glue between the world and src/net (via the bus only).
import * as THREE from 'three';
import { W, tmp } from './ctx';
import { buildPlace } from './places';
import { S, C, R } from './renderer';
import { person, swing } from './people';
import { setRolesTaken, proj } from './npcs';
import { bus } from '../types/events';
import type { PlayerInfo, PlaceId, RoleId } from '../types/net';

// Role outfits, built from the concept's person() so they match the NPCs.
const OUTFITS: Record<RoleId, { o: any; icon: string }> = {
  raju:   { o: { shirt: 0xe8e2d0, pants: 0x3a3a3a, mustache: true, apron: 0x7a1f2b }, icon: '☕' },
  sunita: { o: { shirt: 0x2f8f6f, pants: 0x2f8f6f, hair: 0x1a1a1a, apron: 0xF2A541 }, icon: '🥔' },
  pappu:  { o: { shirt: 0x9a8a5a, pants: 0x6b5e3a, mustache: true, cap: 0x111111 }, icon: '🛺' },
  dolly:  { o: { shirt: 0x1B1F3B, pants: 0x1B1F3B, hair: 0x2a1810, scarf: 0xE0457B, glasses: true }, icon: '🎬' },
  naya:   { o: { shirt: 0xFFC93C, pants: 0x1B1F3B, hair: 0x1a1a1a, pack: 0xC8414B }, icon: '🌟' },
};
const SPAWN = { x: -6, z: 0 };
const DELAY = 100;           // ms behind the newest position (GDD "Smoothness")
const BUBBLE_MS = 5000;

interface Snap { t: number; x: number; z: number; h: number; m: boolean }
interface Avatar { id: string; root: any; info: PlayerInfo; role: RoleId; place: PlaceId; online: boolean; buf: Snap[]; name: string; tag: any }

const avatars = new Map<string, Avatar>();
let myId = '';
let netOn = false;
let n = 0;

// ---------- sprites
function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function mkSprite(tex: any, sx: number, sy: number, y: number) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, fog: false, toneMapped: false }));
  s.scale.set(sx, sy, 1); s.userData.base = [sx, sy]; s.position.y = y; s.renderOrder = 10; return s;
}
function nameTag(name: string) {
  const m = document.createElement('canvas').getContext('2d'); m.font = '700 46px Inter, sans-serif';
  const w = Math.min(560, Math.ceil(m.measureText(name).width) + 56), h = 80;
  const tex = canvasTex(w, h, g => {
    g.fillStyle = 'rgba(11,14,38,.78)'; g.beginPath(); g.roundRect(2, 2, w - 4, h - 4, 30); g.fill();
    g.strokeStyle = 'rgba(255,201,60,.7)'; g.lineWidth = 3; g.stroke();
    g.font = '700 46px Inter, sans-serif'; g.fillStyle = '#FFC93C'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(name, w / 2, h / 2 + 2, w - 40);
  });
  return mkSprite(tex, .38 * w / h, .38, 2.5);
}
function iconBadge(icon: string) {
  const tex = canvasTex(128, 128, g => {
    g.fillStyle = 'rgba(11,14,38,.82)'; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill();
    g.strokeStyle = '#FFC93C'; g.lineWidth = 6; g.stroke();
    g.font = '64px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(icon, 64, 70);
  });
  return mkSprite(tex, .5, .5, 2.95);
}

// Deterministic spread around the start: hash of the clientId to a ring of radius 2 to 4 m.
export function spawnFor(id: string) {
  let h = 2166136261; for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  const ang = ((h >>> 0) % 3600) / 3600 * Math.PI * 2, r = 2 + (((h >>> 12) >>> 0) % 100) / 100 * 2;
  return new THREE.Vector3(SPAWN.x + Math.cos(ang) * r, 0, SPAWN.z + Math.sin(ang) * r * .7);
}

// ---------- avatars
function make(info: PlayerInfo): Avatar {
  const def = OUTFITS[info.role] || OUTFITS.naya;
  const root = person(def.o);
  root.userData.clientId = info.clientId;
  const hit = new THREE.Mesh(new THREE.CylinderGeometry(.65, .65, 2.4, 8), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 1.2; root.add(hit);
  const tag = nameTag(info.name || 'Player'); root.add(tag); root.add(iconBadge(def.icon));
  const k = n++;
  root.position.copy(spawnFor(info.clientId));
  const ip: any = (info as any).pos || ((typeof (info as any).x === 'number') ? info : null); if (ip && typeof ip.x === 'number') { root.position.set(ip.x, 0, ip.z); root.rotation.y = ip.heading || 0; }
  root.visible = false; S.add(root);
  return { id: info.clientId, root, info, role: info.role, place: info.place, online: info.online !== false, buf: [], name: info.name, tag };
}
function dispose(a: Avatar) {
  S.remove(a.root);
  a.root.traverse((o: any) => { if (o.material?.map) o.material.map.dispose(); if (o.material) o.material.dispose?.(); if (o.geometry) o.geometry.dispose?.(); });
  bubbles.get(a.id)?.el.remove(); bubbles.delete(a.id); avatars.delete(a.id);
}
function clearAll() { [...avatars.values()].forEach(dispose); setRolesTaken({}); }

function sync(players: PlayerInfo[], taken: any) {
  setRolesTaken(taken);
  const seen = new Set<string>(); let added = false;
  for (const p of players) {
    if (p.clientId === myId) continue;
    seen.add(p.clientId);
    let a = avatars.get(p.clientId);
    if (a && (a.role !== p.role || a.name !== p.name)) { dispose(a); a = undefined; }
    if (!a) { a = make(p); avatars.set(p.clientId, a); added = true; }
    a.info = p; a.online = p.online !== false;
    if (a.place !== p.place) { a.place = p.place; a.buf.length = 0; a.root.position.copy(spawnFor(a.id)); }
  }
  for (const a of [...avatars.values()]) if (!seen.has(a.id)) dispose(a);
  if (added) announce();   // let the newcomer see where we stand
}

// systems emits player.restore after a reconnect welcome: teleport the local player.
function restoreMine(m: { place: PlaceId; x: number; z: number; heading: number }) {
  if (!W.hero) return;
  if (m.place && m.place !== W.place) buildPlace(m.place);
  W.hero.position.set(m.x, 0, m.z); W.target = null;
  if (typeof m.heading === 'number') W.heading = m.heading;
  announce();
}

// ---------- local position out
let wasMoving = false;
export function announce(moving = false) {
  if (!netOn || !W.hero) return;
  bus.emit('pos.local', { place: W.place, x: W.hero.position.x, z: W.hero.position.z, heading: W.heading, moving });
}
/** Called every frame by updateHero. Emits while moving, and once on stopping. */
export function reportLocal(moving: boolean) {
  if (moving || wasMoving) announce(moving);
  wasMoving = moving;
}

// ---------- per frame
const angDiff = (a: number, b: number) => ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
export function updateRemotes(dt: number, t: number) {
  const now = performance.now(), rt = now - DELAY;
  for (const a of avatars.values()) {
    const vis = a.online && a.place === W.place;
    a.root.visible = vis;
    if (!vis) continue;
    const b = a.buf; let moving = false, h = a.root.rotation.y;
    if (b.length) {
      let i = -1; for (let k = 0; k < b.length; k++) { if (b[k].t <= rt) i = k; else break; }
      if (i > 0) b.splice(0, i), i = 0;
      let x: number, z: number, hd: number;
      if (i < 0) { x = a.root.position.x; z = a.root.position.z; hd = h; }   // newest data not old enough yet: hold
      else if (i >= b.length - 1) { const s = b[b.length - 1]; x = s.x; z = s.z; hd = s.h; moving = s.m; }
      else { const s0 = b[0], s1 = b[1], k = (rt - s0.t) / Math.max(1, s1.t - s0.t); x = s0.x + (s1.x - s0.x) * k; z = s0.z + (s1.z - s0.z) * k; hd = s0.h + angDiff(s0.h, s1.h) * k; moving = s0.m || Math.hypot(s1.x - s0.x, s1.z - s0.z) > .02; }
      a.root.position.x = x; a.root.position.z = z; h = hd;
    }
    a.root.rotation.y += angDiff(a.root.rotation.y, h) * Math.min(1, dt * 10);
    swing(a.root, moving ? .6 : 0, t * 9);
    // cap the on-screen height of tag and badge (px). Uses view-space depth, not distance, so an
    // avatar beside or near the camera is clamped correctly; hidden when closer than 1 m or behind it.
    const viewH = Math.max(1, R.domElement.clientHeight), tanH = Math.tan(C.fov * Math.PI / 360);
    for (const ch of a.root.children) if (ch.isSprite) {
      tmp.set(a.root.position.x, ch.position.y, a.root.position.z).applyMatrix4(C.matrixWorldInverse);
      const depth = -tmp.z;
      if (depth < 1) { ch.visible = false; continue; }
      ch.visible = true;
      const pxToWorld = depth * 2 * tanH / viewH;
      const [bx, by] = ch.userData.base;
      const hpx = Math.min(26, Math.max(12, by / pxToWorld));
      const k = Math.min(hpx * pxToWorld / by, 120 * pxToWorld / bx);
      ch.scale.set(bx * k, by * k, 1);
    }
  }
}

export function onRemotePos(m: { from: string; place: PlaceId; x: number; z: number; heading: number; moving: boolean }) {
  const a = avatars.get(m.from); if (!a) return;
  if (a.place !== m.place) { a.place = m.place; a.buf.length = 0; a.root.position.set(m.x, 0, m.z); }
  a.buf.push({ t: performance.now(), x: m.x, z: m.z, h: m.heading, m: m.moving });
  if (a.buf.length > 40) a.buf.shift();
}

// ---------- tapping
/** Nearest visible remote avatar under the ray, or null. */
export function pickRemote(ray: THREE.Raycaster): { id: string; distance: number } | null {
  const roots = [...avatars.values()].filter(a => a.root.visible).map(a => a.root);
  if (!roots.length) return null;
  const h = ray.intersectObjects(roots, true)[0]; if (!h) return null;
  let o: any = h.object; while (o && !o.userData.clientId) o = o.parent;
  return o ? { id: o.userData.clientId, distance: h.distance } : null;
}

// ---------- speech bubbles (DOM, same .bub style as the NPC lines)
const bubbles = new Map<string, { el: HTMLElement; until: number }>();
/** Show a chat bubble over a player (remote, or the local player when clientId is ours). */
export function showBubble(clientId: string, text: string) {
  if (!text || (clientId !== myId && !avatars.has(clientId))) return;
  let b = bubbles.get(clientId);
  if (!b) { const el = document.createElement('div'); el.className = 'bub'; el.style.display = 'none'; (document.getElementById('lay') || document.body).appendChild(el); b = { el, until: 0 }; bubbles.set(clientId, b); }
  b.el.textContent = String(text).slice(0, 80); b.until = performance.now() + BUBBLE_MS;
}
/** Call after the camera moved this frame so bubbles stay pinned to the head. */
export function updateBubbles2() {
  C.updateMatrixWorld();
  const now = performance.now();
  for (const [id, b] of bubbles) {
    const mine = id === myId, a = avatars.get(id);
    const obj = mine ? W.hero : a?.root;
    if (!obj || now > b.until || (!mine && !obj.visible)) { b.el.style.display = 'none'; if (now > b.until) { b.el.remove(); bubbles.delete(id); } continue; }
    proj(tmp.set(obj.position.x, mine ? 2.75 : 3.4, obj.position.z), b.el);
  }
}

// ---------- bus wiring
export function initRemote() {
  bus.on('net.welcome', m => { myId = m.you; netOn = true; sync(m.players, m.rolesTaken); announce(); });
  bus.on('net.players', m => sync(m.players, m.rolesTaken));
  bus.on('player.restore', m => restoreMine(m));
  bus.on('net.pos', m => onRemotePos(m));
  bus.on('net.travel', m => { const a = avatars.get(m.from); if (a && a.place !== m.place) { a.place = m.place; a.buf.length = 0; a.root.position.copy(spawnFor(a.id)); } });
  bus.on('net.left', m => { const a = avatars.get(m.clientId); if (a) dispose(a); });
  bus.on('net.chat', m => showBubble(m.from, m.text));
  bus.on('net.status', m => {
    if (m.status === 'online') { netOn = true; announce(); }
    else if (m.status === 'off') { netOn = false; clearAll(); myId = ''; }
    else netOn = false;
  });
  bus.on('game.new', () => { if (!netOn) clearAll(); });
  bus.on('room.leave', () => { netOn = false; clearAll(); myId = ''; });
}

/** Positions of remote avatars visible in the current place (for the minimap). */
export function visibleRemotes() { return [...avatars.values()].filter(a => a.root.visible).map(a => a.root.position); }
