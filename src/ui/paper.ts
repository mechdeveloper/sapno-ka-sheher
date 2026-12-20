// Story cards (/act outcomes), the action box, and the Sapno Times newspaper screen.
import { bus } from '../types/events';
import type { Effects, Newspaper } from '../types/net';
import { $, el, st, emitPending, toast } from './ctx';
import { esc, rs, winLine, oopsLine } from './data';

const ACTION_IDEAS = ['I sing on Marine Drive for tips', 'I help a tourist find Gateway of India', 'I bargain for a fake Rolex'];

function fxChips(e?: Effects) {
  if (!e) return '';
  const c: string[] = [];
  if (e.money) c.push(`<span class="${e.money > 0 ? 'up' : 'dn'}">${e.money > 0 ? '+' : '-'}${rs(Math.abs(e.money))}</span>`);
  if (e.energy) c.push(`<span class="${e.energy > 0 ? 'up' : 'dn'}">${e.energy > 0 ? '+' : ''}${e.energy} energy</span>`);
  if (e.reputation) c.push(`<span class="${e.reputation > 0 ? 'up' : 'dn'}">${e.reputation > 0 ? '+' : ''}${e.reputation} rep</span>`);
  if (e.timeCost) c.push('<span>time moves on</span>');
  return c.length ? `<div class="fxrow">${c.join('')}</div>` : '';
}

function storyHeading(e?: Effects) {
  const m = e?.money || 0, r = e?.reputation || 0;
  if (m > 0 || r > 0) return winLine();
  if (m < 0 || r < 0) return oopsLine();
  return 'Arre, kuch nahi hua';
}

let storyEl: HTMLElement | null = null;
export function showStory(text: string, effects?: Effects) {
  storyEl?.remove();
  storyEl = el('div', 'modal');
  storyEl.innerHTML = `<div class="card story" role="dialog" aria-label="Story"><p class="kick">${esc(storyHeading(effects))}</p><p class="body">${esc(text)}</p>${fxChips(effects)}<button class="btn big b1" type="button" data-ok>Aage badho</button></div>`;
  document.body.appendChild(storyEl);
  storyEl.addEventListener('click', (e: any) => { if (e.target === storyEl || e.target.closest('[data-ok]')) { storyEl.remove(); storyEl = null; } });
}

// ---- action box: free text through /act
export function openActionBox() {
  if ($('actbox')) return;
  const w = el('div', 'modal'); w.id = 'actbox';
  w.innerHTML = `<div class="card actbox" role="dialog" aria-label="What do you do?"><div class="ch"><b>Kya karna hai?</b><button class="x" type="button" data-close aria-label="Close">\u2715</button></div>
<p class="sub small">Type anything you want to try in ${esc($('placeName').textContent)}. Claude decides what happens.</p>
<form id="abForm" class="inrow"><label for="abText" style="position:absolute;left:-9999px">Action</label><input id="abText" maxlength="140" placeholder="I sing on Marine Drive for tips" autocomplete="off"><button class="go" aria-label="Do it">\u2192</button></form>
<div class="chips wrapchips">${ACTION_IDEAS.map((a) => `<button type="button" data-idea>${esc(a)}</button>`).join('')}</div></div>`;
  document.body.appendChild(w);
  const go = (t: string) => { t = t.trim(); if (!t) return; w.remove(); toast('Soch raha hai\u2026', 'info', 1800); emitPending('act.request', { text: t }); };
  w.addEventListener('click', (e: any) => { if (e.target === w || e.target.closest('[data-close]')) w.remove(); const i = e.target.closest('[data-idea]'); if (i) go(i.textContent); });
  w.querySelector('#abForm').addEventListener('submit', (e) => { e.preventDefault(); go((w.querySelector('#abText') as HTMLInputElement).value); });
  (w.querySelector('#abText') as HTMLInputElement).focus();
}

// ---- newspaper
let paperEl: HTMLElement | null = null;
const todayLine = () => new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export function showPaper(p: Newspaper) {
  if (!p) return;
  paperEl?.remove();
  const s = st();
  const quotes = (p.pull_quotes || []).slice(0, 4).map((q) => `<blockquote>\u201C${esc(q.quote)}\u201D<cite>${esc(q.npc)}</cite></blockquote>`).join('');
  const story = esc(p.story || '').split(/\n+/).map((x) => `<p>${x}</p>`).join('');
  paperEl = el('section', 'paper');
  paperEl.setAttribute('aria-label', 'The Sapno Times');
  paperEl.innerHTML = `<article class="sheetp"><header><p class="mast">The Sapno Times</p><p class="dateline">${esc(todayLine())} \u00B7 Mumbai \u00B7 Raat ka edition \u00B7 \u20B92</p></header>
<h1>${esc(p.headline || 'Ek aur din, ek aur sapna')}</h1>${p.subhead ? `<h2>${esc(p.subhead)}</h2>` : ''}
<div class="cols">${story}</div>${quotes ? `<div class="quotes">${quotes}</div>` : ''}
${p.sidebar_fact ? `<aside><b>Mumbai fact</b> ${esc(p.sidebar_fact)}</aside>` : ''}
<div class="prow2"><button class="btn big b1" type="button" id="ppAgain">Naya din shuru karo</button></div></article>`;
  document.body.appendChild(paperEl);
  paperEl.scrollTop = 0;
  paperEl.querySelector('#ppAgain').addEventListener('click', () => { location.href = location.pathname; });
  void s;
}

export function initPaper() {
  bus.on('story.card', (m) => showStory(m.text, m.effects));
  bus.on('net.newspaper', (m) => showPaper(m.paper));
  bus.on('story.end', (m) => {
    const s = st();
    if (s.paper) return showPaper(s.paper);
    showPaper({ headline: m.headline, subhead: '', story: s.lifeLog.join('\n'), pull_quotes: [], sidebar_fact: '' });
  });
  bus.on('net.day_over', () => toast('Din khatam. Akhbaar chhap raha hai\u2026', 'info', 5000));
}
