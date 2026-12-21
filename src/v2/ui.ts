import './v2.css';

export interface UIHandlers { onTime: () => string; onView: () => string; onCam: () => string; }

export function mountUI(handlers: UIHandlers, timeLabel: string, viewLabel: string, camLabel: string) {
  document.body.insertAdjacentHTML('beforeend',
    `<div id="v2-bar"><button id="v2-time">Time: ${timeLabel}</button><button id="v2-view">View: ${viewLabel}</button><button id="v2-cam">Cam: ${camLabel}</button></div>
     <div id="v2-loading">Loading Mumbai…</div>`);
  const tb = document.getElementById('v2-time')!, vb = document.getElementById('v2-view')!, cb = document.getElementById('v2-cam')!;
  tb.onclick = () => { tb.textContent = 'Time: ' + handlers.onTime(); };
  vb.onclick = () => { vb.textContent = 'View: ' + handlers.onView(); };
  cb.onclick = () => { cb.textContent = 'Cam: ' + handlers.onCam(); };
  return {
    setTimeLabel: (s: string) => { tb.textContent = 'Time: ' + s; },
    setViewLabel: (s: string) => { vb.textContent = 'View: ' + s; },
    setCamLabel: (s: string) => { cb.textContent = 'Cam: ' + s; },
    showViewButton: (on: boolean) => { vb.style.display = on ? '' : 'none'; },
    hideLoading: () => document.getElementById('v2-loading')!.classList.add('done'),
  };
}
