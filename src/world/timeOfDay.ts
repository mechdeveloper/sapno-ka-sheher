import * as THREE from 'three';
import { W, G } from './ctx';
import { bus } from '../types/events';
import { R, S, hemi, dl, bloom } from './renderer';

export const TIMES:any[]=[
{k:'Morning',sky:0xbcd6ea,hemi:[0xffffff,0x806a50,1.1],sun:[0xffe0b0,1.8,[30,18,-10]],win:0,bulb:.5,lamp:0,bloom:.22,exp:1.0,fog:.012},
{k:'Afternoon',sky:0x9cc9ee,hemi:[0xffffff,0x8a7a60,1.3],sun:[0xffffff,2.2,[10,30,5]],win:0,bulb:.4,lamp:0,bloom:.18,exp:1.0,fog:.01},
{k:'Evening',sky:0xd9774f,hemi:[0xffb08a,0x40203a,.85],sun:[0xff8a4a,1.3,[-30,8,10]],win:1,bulb:1.8,lamp:.6,bloom:.55,exp:1.05,fog:.018},
{k:'Night',sky:0x141a3d,hemi:[0x7d8fe0,0x2a1a20,.75],sun:[0x9fb2ff,.55,[-10,20,8]],win:1.5,bulb:3,lamp:1,bloom:.7,exp:1.1,fog:.02}];
export function applyTime(){const T=TIMES[W.ti];(S.background as any).set(W.rainOn?new THREE.Color(T.sky).multiplyScalar(.6):T.sky);(S.fog as any).color.copy(S.background);(S.fog as any).density=T.fog*(W.rainOn?1.5:1);
hemi.color.set(T.hemi[0]);hemi.groundColor.set(T.hemi[1]);hemi.intensity=T.hemi[2]*(W.rainOn?.75:1);dl.color.set(T.sun[0]);dl.intensity=T.sun[1]*(W.rainOn?.5:1);dl.position.set(...(T.sun[2] as [number,number,number]));
const day=T.win===0;const c=new THREE.Color();
W.winData.forEach((w,i)=>{if(day)c.set(w.lit?0x9fb4c8:0x3e4c64);else c.set(w.c).multiplyScalar(w.lit?T.win:.1);W.im.setColorAt(i,c)});if(W.im.instanceColor)W.im.instanceColor.needsUpdate=true;
W.bulbData.forEach((b,i)=>{c.set(b.c).multiplyScalar(T.bulb);W.bm.setColorAt(i,c)});if(W.bm.instanceColor)W.bm.instanceColor.needsUpdate=true;
W.lamps.forEach(l=>l.intensity=12*T.lamp);
G.traverse((o:any)=>{if(o.userData.necklace)o.visible=!day;if(o.userData.puddle)o.visible=W.rainOn;if(o.material&&o.material.map)o.material.color.set(day?0xffffff:0xbbbbbb)});
W.wetMats.forEach(m=>{m.roughness=W.rainOn?.12:.85;m.metalness=W.rainOn?.35:.05});if(W.ground){W.ground.material.roughness=W.rainOn?.12:.5;W.ground.material.metalness=W.rainOn?.35:0}
S.traverse((o:any)=>{if(o.userData.umb)o.visible=W.rainOn});W.rain.visible=W.rainOn;
bloom.strength=T.bloom;R.toneMappingExposure=T.exp;
document.getElementById('rainBtn').textContent=W.rainOn?'Monsoon: on':'Monsoon: off'}
// Evening monsoon: about 50% of evenings, same for everyone in a room (hash of the room code), random in solo.
let roomCode='',autoRain=false,userRain=false;
bus.on('room.join',e=>{roomCode=String(e.code||'').toUpperCase()});
bus.on('room.leave',()=>{roomCode=''});
function eveningRains(){
if(!roomCode)return Math.random()<.5;
let h=2166136261;for(let i=0;i<roomCode.length;i++){h^=roomCode.charCodeAt(i);h=Math.imul(h,16777619)}
return ((h>>>0)>>>7)%2===0}
export function setTimeOfDay(k:string){const i=TIMES.findIndex(t=>t.k===k);if(i<0||i===W.ti)return;W.ti=i;
if(k==='Evening'){if(!W.rainOn&&eveningRains()){W.rainOn=true;autoRain=true}}
else if(autoRain){autoRain=false;if(!userRain)W.rainOn=false}
applyTime()}
export function cycleTime(){W.ti=(W.ti+1)%TIMES.length;applyTime()}
export function toggleRain(){W.rainOn=!W.rainOn;userRain=W.rainOn;autoRain=false;applyTime()}
