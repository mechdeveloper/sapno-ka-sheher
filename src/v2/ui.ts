import './v2.css';

export function mountUI(handlers: { onTime: () => string; onView: () => string }, timeLabel: string, viewLabel: string) {
  document.body.insertAdjacentHTML('beforeend',
    `<div id="v2-bar"><button id="v2-time">Time: ${timeLabel}</button><button id="v2-view">View: ${viewLabel}</button></div>
     <div id="v2-loading">Loading Mumbai…</div>`);
  const tb = document.getElementById('v2-time')!, vb = document.getElementById('v2-view')!;
  tb.onclick = () => { tb.textContent = 'Time: ' + handlers.onTime(); };
  vb.onclick = () => { vb.textContent = 'View: ' + handlers.onView(); };
  return {
    setTimeLabel: (s: string) => { tb.textContent = 'Time: ' + s; },
    setViewLabel: (s: string) => { vb.textContent = 'View: ' + s; },
    hideLoading: () => document.getElementById('v2-loading')!.classList.add('done'),
  };
}
