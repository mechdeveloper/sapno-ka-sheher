import * as THREE from 'three';
import { W, tmp, hooks } from './ctx';
import { R, C } from './renderer';
import { PLACES } from './places';
import { swing } from './people';
import { pickRemote, reportLocal } from './remote';
import { bus } from '../types/events';

const keys:any={};
const ray=new THREE.Raycaster(),v2=new THREE.Vector2();
let drag:any=null;

export function clampPos(p:any){p.x=Math.max(-58,Math.min(58,p.x));if(Math.abs(p.x)<=3.8)p.z=Math.max(-42,Math.min(PLACES[W.place].sea?3.6:42,p.z));else p.z=Math.max(-4,Math.min(PLACES[W.place].sea?3.6:4,p.z))}

export function initInput(){
R.domElement.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,moved:false}});
R.domElement.addEventListener('pointermove',e=>{if(!drag||!(e.buttons||e.pointerType==='touch'))return;const dx=e.clientX-drag.x;if(Math.abs(dx)>6||drag.moved){drag.moved=true;W.camYawV-=dx*.006;drag.x=e.clientX}});
R.domElement.addEventListener('wheel',e=>{W.camDist=Math.max(-3,Math.min(8,W.camDist+e.deltaY*.01))},{passive:true});
R.domElement.addEventListener('pointerup',e=>{const d=drag;drag=null;if(!d||d.moved||hooks.isOpen())return;v2.set(e.clientX/R.domElement.clientWidth*2-1,-(e.clientY/R.domElement.clientHeight)*2+1);ray.setFromCamera(v2,C);
const hitN=ray.intersectObjects(W.npcObjs.filter((o:any)=>o.visible),true)[0];const hitR=pickRemote(ray);
if(hitR&&(!hitN||hitR.distance<=hitN.distance)){bus.emit('player.tap',{clientId:hitR.id});return}
if(hitN){let o:any=hitN.object;while(o&&!o.userData.npc)o=o.parent;if(o){const off=tmp.copy(W.hero.position).sub(o.position).setY(0).normalize().multiplyScalar(1.4);W.target=o.position.clone().add(off);W.target.userData=o;return}}
const hs=ray.intersectObjects(W.shopMeshes)[0];if(hs&&hs.distance<30){hooks.openShop(hs.object.userData.shop);return}
const h=ray.intersectObject(W.ground)[0];if(h){W.target=h.point.clone();W.target.y=0;clampPos(W.target)}});
addEventListener('keydown',e=>{if((e.target as any).id==='q')return;keys[e.key.toLowerCase()]=true});addEventListener('keyup',e=>{keys[e.key.toLowerCase()]=false});
}

// keyboard / tap-to-walk movement, turning and leg swing for the hero
export function updateHero(dt:number,t:number){
const hero=W.hero;
const f=new THREE.Vector3(Math.cos(W.camYaw),0,Math.sin(W.camYaw)),rt=new THREE.Vector3(-f.z,0,f.x);const mv=new THREE.Vector3().addScaledVector(f,(keys.w||keys.arrowup?1:0)-(keys.s||keys.arrowdown?1:0)).addScaledVector(rt,(keys.d||keys.arrowright?1:0)-(keys.a||keys.arrowleft?1:0));if(keys.q)W.camYawV+=dt*1.8;if(keys.e)W.camYawV-=dt*1.8;
let moving=false;
if(mv.lengthSq()>0){W.target=null;mv.normalize();hero.position.addScaledVector(mv,dt*(keys.shift?7.5:4.5));moving=true;W.heading=Math.atan2(mv.x,mv.z)}
else if(W.target){tmp.copy(W.target).sub(hero.position);tmp.y=0;const L=tmp.length();if(L<.15){const who=W.target.userData;W.target=null;if(who&&who.userData.npc)hooks.openTalk(who.userData.npc)}else{tmp.normalize();hero.position.addScaledVector(tmp,Math.min(L,dt*4.5));W.heading=Math.atan2(tmp.x,tmp.z);moving=true}}
clampPos(hero.position);reportLocal(moving);
hero.rotation.y+=((W.heading-hero.rotation.y+Math.PI*3)%(Math.PI*2)-Math.PI)*Math.min(1,dt*10);
swing(hero,moving?.6:0,t*9);
}
