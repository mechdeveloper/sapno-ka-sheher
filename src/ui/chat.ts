import { bus } from '../types/events';
import { SHOP_FALLBACK } from '../ai/fallbacks';
import { esc, kindBlurb, KIND_LABEL, winLine } from './data';

// Conversation sheet for Claude NPCs: sends talk.request, shows talk.reply (with its offer button), and falls back
// to the canned replies when nothing answers within a few seconds.
let open: any = null, typing = false, waitT: any = null, thinkEl: HTMLElement | null = null;
export const isChatOpen = () => !!open;

export function initChat() {
  const sheet = document.getElementById('sheet'), msgs = document.getElementById('msgs'), q = document.getElementById('q') as HTMLInputElement;
  const talkBtn = document.getElementById('talk');
  const add = (cls: string, t: string) => { const d = document.createElement('div'); d.className = 'm ' + cls; d.textContent = t; msgs.appendChild(d); msgs.scrollTop = msgs.scrollHeight; return d; };
  const done = () => { typing = false; clearTimeout(waitT); thinkEl = null; };
  const close = () => { sheet.style.display = 'none'; open = null; done(); };

  openTalkImpl = (n: any) => {
    open = n; n.i = n.i || 0; done();
    sheet.style.display = 'flex'; talkBtn.style.display = 'none';
    document.getElementById('who').textContent = n.name;
    document.getElementById('role').textContent = n.role;
    document.getElementById('av').style.background = '#' + n.col.toString(16).padStart(6, '0');
    msgs.innerHTML = ''; add('them', n.open);
    document.getElementById('chips').innerHTML = n.chips.map((c: string) => `<button type="button">${esc(c)}</button>`).join('');
  };
  document.getElementById('chips').addEventListener('click', (e: any) => { if (e.target.tagName === 'BUTTON') { q.value = e.target.textContent; send(); } });
  document.getElementById('close').addEventListener('click', close);
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) close(); });

  function send() {
    const t = q.value.trim();
    if (!t || !open || typing) return;
    add('me', t); q.value = ''; typing = true;
    const n = open;
    thinkEl = add('them', '\u2026');
    bus.emit('talk.request', { npcId: n.id, text: t });
    waitT = setTimeout(() => {   // nobody answered: canned reply
      if (open !== n || !typing) return;
      thinkEl.textContent = n.replies[n.i % n.replies.length]; n.i++; done(); msgs.scrollTop = msgs.scrollHeight;
    }, 7000);
  }
  document.getElementById('f').addEventListener('submit', (e) => { e.preventDefault(); send(); });

  bus.on('talk.reply', (m) => {
    if (!open || open.id !== m.npcId || !typing) return;
    const bubble = thinkEl; done();
    if (bubble) bubble.textContent = m.reply;
    if (m.relationshipChange) { const f = document.createElement('div'); f.className = 'fx'; f.textContent = `${open.name} will remember this`; msgs.appendChild(f); }
    if (m.offer && !String(open.id).startsWith('shop')) {
      const o = m.offer;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'offerbtn';
      b.innerHTML = `<b>${esc(KIND_LABEL[o.kind] || o.kind)}</b><small>${esc(kindBlurb(o.kind, o.price, o.dest))}</small><span>Accept</span>`;
      b.addEventListener('click', () => { b.disabled = true; b.querySelector('span').textContent = winLine(); bus.emit('offer.accept', { offer: o }); });
      msgs.appendChild(b);
    }
    msgs.scrollTop = msgs.scrollHeight;
  });
}

let openTalkImpl: (n: any) => void = () => {};
export const openTalk = (n: any) => openTalkImpl(n);

// tap a shop sign: s = [name, hindi name, bg colour, fg colour]
export function openShop(s: string[]) { openTalk({ id: `shop:${s[0]}|${s[1]}`, name: s[0], role: s[1] + ' \u00B7 shop', col: parseInt(s[2].slice(1), 16), ...SHOP_FALLBACK }); }
