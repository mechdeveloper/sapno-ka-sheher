import { W } from './ctx';
import { C } from './renderer';
import { PLACES, buildPlace } from './places';
import { bus } from '../types/events';
import { announce } from './remote';

// Dharavi and BKC are not open today (GDD: "Coming soon").
export const OPEN_PLACES=['andheri','csmt','marine'];

const MARKUP=`<section id="citymap" aria-label="City map">
<div class="cm"><div class="cmh"><b>Mumbai</b><span>Tap a place to take the local train there</span><button class="x" id="mapClose" type="button" aria-label="Close map">✕</button></div>
<svg viewBox="0 0 200 340" role="img" aria-label="Map of Mumbai with travel stops">
<rect width="200" height="340" fill="#16365a"/>
<path d="M60,8 C40,40 46,90 50,120 C55,160 30,200 34,240 C37,270 50,300 70,332 C86,322 96,282 102,250 C112,210 142,200 152,170 C162,140 152,100 142,60 C132,30 100,8 60,8 Z" fill="#2E4A5C" stroke="#FFC93C" stroke-opacity=".35"/>
<path d="M140,8 C170,40 190,120 196,200 L200,0 Z" fill="#2a4a3c"/>
<polyline points="42,84 70,70 58,128 92,188 40,262 62,300" fill="none" stroke="#F4F1EA" stroke-width="2" stroke-dasharray="5 4" opacity=".6"/>
<polyline points="70,70 118,150 92,188" fill="none" stroke="#F2A541" stroke-width="2" stroke-dasharray="5 4" opacity=".6"/>
<text x="10" y="330" class="sea">Arabian Sea</text>
<g id="pins"></g>
</svg></div></section>
<div id="trip"><div class="tr"></div><b>Agli station</b></div>`;

export function mountCityMap(){ document.body.insertAdjacentHTML('beforeend',MARKUP); }

// city map + travel
export function initCityMap(){
const mapEl=document.getElementById('citymap'),pins=document.getElementById('pins');
const extra=[{name:'Bandra',x:52,y:130},{name:'Juhu',x:38,y:106}];
pins.innerHTML=Object.entries(PLACES).map(([k,p]:[string,any])=>OPEN_PLACES.includes(k)
?`<g class="pin" data-k="${k}" tabindex="0" role="button" aria-label="Travel to ${p.name}"><circle cx="${p.x}" cy="${p.y}" r="9"/><text x="${p.x+13}" y="${p.y+4}">${p.name}</text></g>`
:`<g class="pin lock" data-lock="${k}" aria-label="${p.name}, coming soon"><circle cx="${p.x}" cy="${p.y}" r="7"/><text x="${p.x+12}" y="${p.y+1}" style="font-size:9px">${p.name}<tspan x="${p.x+12}" dy="10">Coming soon</tspan></text></g>`).join('')+extra.map(p=>`<g class="pin lock"><circle cx="${p.x}" cy="${p.y}" r="6"/><text x="${p.x+10}" y="${p.y+1}" style="font-size:9px">${p.name}<tspan x="${p.x+10}" dy="10">Coming soon</tspan></text></g>`).join('');
const markHere=()=>pins.querySelectorAll('.pin').forEach((g:any)=>g.classList.toggle('here',g.dataset.k===W.place));
const openMap=()=>{markHere();mapEl.style.display='flex'};
document.getElementById('mini').addEventListener('click',openMap);document.getElementById('mini').addEventListener('keydown',(e:any)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openMap()}});document.getElementById('mapBtn').addEventListener('click',openMap);
document.getElementById('mapClose').addEventListener('click',()=>mapEl.style.display='none');
const trip=document.getElementById('trip');
// Visual travel (train screen, rebuild the place). Runs for every 'travel' bus event, whoever sends it.
function travelTo(k:string){if(!OPEN_PLACES.includes(k)||k===W.place)return;mapEl.style.display='none';trip.querySelector('b').textContent='Agli station: '+PLACES[k].name;trip.style.display='flex';
setTimeout(()=>{buildPlace(k);W.hero.position.set(-6,0,0);W.target=null;W.camYaw=0;C.position.set(-13.5,3.2,0);announce()},450);setTimeout(()=>trip.style.display='none',1500)}
bus.on('travel',e=>travelTo(e.place));
// A pin tap only announces the intent. systems charges the fare, net tells the room, and the line above moves the camera.
function travel(k:string){if(k===W.place||!OPEN_PLACES.includes(k)){mapEl.style.display='none';return}mapEl.style.display='none';bus.emit('travel',{place:k as any})}
pins.addEventListener('click',(e:any)=>{const g=e.target.closest('.pin');if(g&&g.dataset.k)travel(g.dataset.k)});
pins.addEventListener('keydown',(e:any)=>{const g=e.target.closest('.pin');if(g&&g.dataset.k&&(e.key==='Enter'||e.key===' ')){e.preventDefault();travel(g.dataset.k)}});
}
