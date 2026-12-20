import * as THREE from 'three';
import { W, M, box, tmp, still, hooks } from './ctx';
import { S, C, R } from './renderer';
import { person } from './people';

// Bodies, positions and outfits only. Lines, opening words, chips and replies come from src/ai/fallbacks.ts.
const NPCS:any[]=[
{id:'raju',place:'andheri',name:'Raju',role:'Chaiwala · Andheri station road',col:0xF2A541,pos:[4,0,-3.2],o:{shirt:0xe8e2d0,pants:0x3a3a3a,mustache:true,apron:0x7a1f2b}},
{id:'tai',place:'andheri',name:'Sunita Tai',role:'Vada pav stall · since 1998',col:0xC8414B,pos:[-9,0,3.2],o:{shirt:0x2f8f6f,pants:0x2f8f6f,hair:0x1a1a1a,apron:0xF2A541}},
{id:'pappu',place:'andheri',name:'Pappu',role:'Auto driver · Andheri stand',col:0xF7D21E,pos:[16,0,2.8],o:{shirt:0x9a8a5a,pants:0x6b5e3a,mustache:true,cap:0x111111}},
{id:'dolly',place:'andheri',name:'Dolly',role:'Casting director · Film Studio Gate',col:0xE0457B,pos:[-24,0,-3.2],o:{shirt:0x1B1F3B,pants:0x1B1F3B,hair:0x2a1810,scarf:0xE0457B,glasses:true}},
{id:'farokh',place:'csmt',name:'Farokh uncle',role:'Irani cafe owner · Fort',col:0x8a6a4a,pos:[6,0,-3.2],o:{shirt:0xe8e2d0,pants:0x3a3a3a,hair:0xdddddd,glasses:true,apron:0x3b2a1f}},
{id:'anjali',place:'marine',name:'Anjali',role:'Aspiring actress · Marine Drive',col:0xC0809E,pos:[8,0,2.6],o:{shirt:0xC0809E,pants:0x5a3a7a,hair:0x1a1a1a,scarf:0xFFC93C}}
];

// role -> the NPC it replaces when a player takes that role (Naya has no NPC)
const ROLE_NPC:any={raju:'raju',sunita:'tai',pappu:'pappu',dolly:'dolly'};
let taken:any={};
export function applyNpcVisibility(){
W.npcObjs.forEach((p:any)=>{const n=p.userData.npc;const role=Object.keys(ROLE_NPC).find(r=>ROLE_NPC[r]===n.id);p.visible=n.place===W.place&&!(role&&taken[role])});
}
export function setRolesTaken(t:any){taken=t||{};applyNpcVisibility()}

export function createNpcs(dialogue:any){
W.npcs=NPCS.map(n=>({lines:[],open:'',chips:[],replies:[],...n,...dialogue[n.id]}));
W.npcObjs=W.npcs.map(n=>{const p=person(n.o);p.position.set(...n.pos as [number,number,number]);p.userData.npc=n;S.add(p);return p});
}

// chai cart + vada pav stall
export function createStalls(){
const cart=W.cart=new THREE.Group();cart.position.set(5.4,0,-3.4);S.add(cart);
box(1.8,1,1,M(0x7a4a2a),0,.5,0,cart);box(2.2,.1,1.5,M(0x7a1f2b,{emissive:0x300008}),0,2.1,.1,cart);box(.08,2.1,.08,M(0x222),-1,1,.6,cart);box(.08,2.1,.08,M(0x222),1,1,.6,cart);
const kettle=new THREE.Mesh(new THREE.CylinderGeometry(.18,.22,.35,12),M(0xb0b0b0,{metalness:.8,roughness:.3}));kettle.position.set(-.4,1.18,0);cart.add(kettle);
const cl=new THREE.PointLight(0xffa040,7,6,1.6);cl.position.set(0,1.8,.8);cart.add(cl);
const steam=W.steam=[];for(let i=0;i<10;i++){const s=new THREE.Mesh(new THREE.SphereGeometry(.12,8,6),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.25}));s.userData.t=i/10;cart.add(s);steam.push(s)}
const vstall=W.vstall=new THREE.Group();vstall.position.set(-10.2,0,3.6);S.add(vstall);
box(2.2,1,1,M(0x9a6a3a),0,.5,0,vstall);box(2.6,.1,1.5,M(0xF2A541,{emissive:0x402000}),0,2.1,-.1,vstall);const fry=new THREE.PointLight(0xff8a30,7,6,1.6);fry.position.set(0,1.6,-.8);vstall.add(fry);
const wok=new THREE.Mesh(new THREE.SphereGeometry(.35,12,6,0,Math.PI*2,Math.PI/2,Math.PI/2),M(0x333333,{metalness:.7}));wok.position.set(.4,1.25,0);vstall.add(wok);
}

// name tags and speech bubbles live in #lay (created by the UI mount)
export function initLabels(){
document.getElementById('lay').innerHTML=W.npcs.map(n=>`<div class="name" id="n-${n.id}">${n.name}</div><div class="bub" id="b-${n.id}" style="display:none"></div>`).join('');
}

export const proj=(p:any,el:any)=>{const s=p.clone().project(C);const vis=s.z<1&&Math.abs(s.x)<1.05&&s.y<1.05&&s.y>-1.05;el.style.display=vis?'block':'none';el.style.left=(s.x*.5+.5)*R.domElement.clientWidth+'px';el.style.top=((-s.y*.5+.5)*R.domElement.clientHeight)+'px';return vis};

// nearest NPC, turning to face the hero, idle breathing, Talk button
export function updateNearNpcs(t:number){
const talkBtn=document.getElementById('talk');
W.near=null;let nd=2.6;for(const p of W.npcObjs){const d=p.position.distanceTo(W.hero.position);const u=p.userData;
if(d<6){p.rotation.y=Math.atan2(W.hero.position.x-p.position.x,W.hero.position.z-p.position.z)}
if(!still){p.children[2].position.y=1.28+Math.sin(t*2+u.phase)*.02;u.arms[1].rotation.x=Math.sin(t*1.5+u.phase)*.25}
if(p.visible&&d<nd){nd=d;W.near=p}}
talkBtn.style.display=W.near&&!hooks.isOpen()?'block':'none';if(W.near)talkBtn.textContent='Talk to '+W.near.userData.npc.name;
}

let bubT=0,bubN=0,bubAge=99;
const BUB_LIFE=4,BUB_GAP=3;
export function updateBubbles(dt:number,t:number){
bubT-=dt;bubAge+=dt;
if(bubT<=0){bubT=BUB_LIFE+BUB_GAP;bubAge=0;for(let k=0;k<W.npcs.length;k++){bubN=(bubN+1)%W.npcs.length;if(W.npcObjs[bubN].visible)break}}
const live=bubAge<BUB_LIFE,fade=live?Math.min(1,(BUB_LIFE-bubAge)/.6):0;
W.npcObjs.forEach((p:any,i:number)=>{const n=p.userData.npc;const nm=document.getElementById('n-'+n.id),bb=document.getElementById('b-'+n.id);const vis=p.visible&&proj(tmp.set(p.position.x,2.55,p.position.z),nm);if(!p.visible)nm.style.display='none';
const d=p.position.distanceTo(W.hero.position);if(live&&vis&&p.visible&&i===bubN&&d<16&&!hooks.isOpen()){if(!n.lines.length){bb.style.display='none';return}bb.textContent=n.lines[Math.floor(t/7)%n.lines.length];proj(tmp.set(p.position.x,2.95,p.position.z),bb);bb.style.opacity=String(fade)}else bb.style.display='none'});
}
