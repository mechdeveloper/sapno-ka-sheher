// Static HUD, chat sheet, hint and sound button markup (moved verbatim from the concept).
// The HUD numbers are the concept's placeholders; later work binds them to GameState.
const MARKUP=`<div class="hud">
<div class="row"><span class="place" id="placeName">Andheri West</span><button class="chip tb" id="timeBtn" type="button">Day 3 · Afternoon</button><button class="chip tb" id="rainBtn" type="button">Monsoon: off</button><span class="chip">₹23,450</span><span class="chip">Energy <span class="bar"><i></i></span> 62</span><span class="chip">Rep 34</span></div>
<div class="row"><button class="btn b1" id="mapBtn" type="button">City map</button><button class="btn b2" id="fs" type="button">Full screen</button><button class="btn b2" type="button">End my story</button></div>
</div>
<div id="lay"></div>
<button class="talk" id="talk" type="button">Talk</button>
<section class="sheet" id="sheet" aria-label="Conversation">
<div class="sh"><span class="av" id="av"></span><div><b id="who">Raju</b><small id="role">Chaiwala · Andheri station road</small></div><button class="x" id="close" type="button" aria-label="Close conversation">✕</button></div>
<div class="msgs" id="msgs"></div>
<form id="f"><label for="q" style="position:absolute;left:-9999px">Say something</label><input id="q" placeholder="Say anything…" autocomplete="off"><button class="go" aria-label="Send">→</button></form>
<div class="chips" id="chips"></div>
</section>
<p class="hint" id="hint">Tap to walk · drag to look around · tap people or shop signs · circle map to travel · laptop: WASD, Shift to run, Q/E to turn, scroll to zoom</p>
<button class="btn b2 snd" id="snd" type="button">Sound on</button>`;

export function mountUI(){ document.body.insertAdjacentHTML('beforeend',MARKUP); }
