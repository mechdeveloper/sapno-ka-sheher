import * as THREE from 'three';
import { W, M, box, rnd, pick } from './ctx';
import { S } from './renderer';

const skin=[0x8d5524,0xa46a3c,0xc68642,0x7a4a24,0xb07945];
export function person(o:any){const g=new THREE.Group();const sm=M(o.skin??pick(skin),{roughness:.7});
const legs=[];for(const s of[-1,1]){const l=new THREE.Group();l.position.set(s*.13,.82,0);const lm=box(.17,.82,.2,M(o.pants??0x2a2f45),0,-.41,0,l);g.add(l);legs.push(l)}
const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.27,.5,4,10),M(o.shirt,{roughness:.8}));torso.position.y=1.28;torso.scale.z=.75;g.add(torso);
const arms=[];for(const s of[-1,1]){const a=new THREE.Group();a.position.set(s*.36,1.55,0);box(.12,.62,.14,M(o.shirt),0,-.3,0,a);box(.12,.12,.12,sm,0,-.64,0,a);g.add(a);arms.push(a)}
const head=new THREE.Mesh(new THREE.SphereGeometry(.23,16,12),sm);head.position.y=1.98;head.scale.set(1,1.08,1);g.add(head);
const hair=new THREE.Mesh(new THREE.SphereGeometry(.245,16,8,0,Math.PI*2,0,Math.PI/2.1),M(o.hair??0x111111,{roughness:.9}));hair.position.y=2.02;g.add(hair);
for(const s of[-1,1])box(.05,.05,.02,M(0x111111),s*.08,2.02,.215,g);
if(o.mustache)box(.22,.05,.05,M(0x111111),0,1.92,.22,g);
if(o.cap)box(.5,.1,.5,M(o.cap),0,2.22,0,g);
if(o.apron)box(.42,.55,.05,M(o.apron),0,1.15,.21,g);
if(o.scarf)box(.46,.12,.34,M(o.scarf),0,1.72,0,g);
if(o.pack)box(.4,.5,.2,M(o.pack),0,1.35,-.27,g);
if(o.glasses)box(.3,.07,.03,M(0x111111),0,2.03,.235,g);
if(o.umbrella){const u=new THREE.Mesh(new THREE.ConeGeometry(.75,.35,10,1,true),M(o.umbrella,{side:THREE.DoubleSide,roughness:.5}));u.position.y=2.75;u.userData.umb=1;g.add(u);box(.03,.8,.03,M(0x222222),.05,2.3,0,g).userData.umb=1}
g.userData={legs,arms,phase:rnd()*6};return g}
export const swing=(p:any,amt:number,t:number)=>{const u=p.userData;u.legs[0].rotation.x=Math.sin(t)*amt;u.legs[1].rotation.x=-Math.sin(t)*amt;u.arms[0].rotation.x=-Math.sin(t)*amt*.8;u.arms[1].rotation.x=Math.sin(t)*amt*.8};

// Crowd with umbrellas. Must run after the NPC bodies and before the idle people (keeps the RNG sequence of the concept).
export function createCrowd(){
const ucol=[0x1B1F3B,0xC8414B,0x1E6F8C,0x2b2b2b,0x5a3a7a,0x0f6e56];
const NC=34;for(let i=0;i<NC;i++){const p=person({shirt:pick([0xe8e2d0,0x7f93c4,0xd98b6b,0x5DCAA5,0xc0809e,0x9a8a5a]),pants:pick([0x2a2f45,0x3a3a3a,0x6b5e3a]),umbrella:rnd()>.25?pick(ucol):null,hair:0x111111});const ax=rnd()<.3?'z':'x';const lane=pick([-3.9,-3.4,3.4,3.9]);p.userData.walk={ax,u:-44+rnd()*88,lane,dir:rnd()>.5?1:-1,sp:1+rnd()*.8};S.add(p);W.crowd.push(p)}
}

// Cricket players, parked watchers. Order matches the concept exactly.
export function createIdle(){
const still3=(o:any,x:number,z:number,ry:number)=>{const p=person(o);p.position.set(x,0,z);p.rotation.y=ry;S.add(p);W.idle.push(p);return p};

for(let i=0;i<3;i++)still3({shirt:pick([0x7f93c4,0xd98b6b,0x9a8a5a]),pants:0x2a2f45},6.6+i*.8,-2.2,Math.PI*1.1);
const bat=W.bat=still3({shirt:0xffffff,pants:0x1B1F3B},-20,1.6,Math.PI/2);const bw=new THREE.Mesh(new THREE.BoxGeometry(.12,.9,.08),M(0xd4a072));bw.position.set(.3,1.1,.3);bat.add(bw);bat.userData.bat=bw;
still3({shirt:0xC8414B,pants:0x2a2f45},-14,1.6,-Math.PI/2);still3({shirt:0x5DCAA5,pants:0x3a3a3a},-17,-1.2,0);
const ball=W.ball=new THREE.Mesh(new THREE.SphereGeometry(.08,8,6),M(0xC8414B));S.add(ball);
for(const [x,z,ry] of[[12,-3.9,Math.PI*.5],[13,-3.9,-Math.PI*.5]])still3({shirt:pick([0xe8e2d0,0x5a3a7a]),pants:0x3a3a3a},x,z,ry);
}

export function createHero(){
const hero=W.hero=person({shirt:0xFFC93C,pants:0x1B1F3B,hair:0x1a1a1a});hero.position.set(-2,0,0.5);S.add(hero);
const hb=new THREE.Mesh(new THREE.BoxGeometry(.45,.5,.25),M(0xC8414B));hb.position.set(0,1.35,-.27);hero.add(hb);
const ring=W.ring=new THREE.Mesh(new THREE.RingGeometry(.5,.62,32),new THREE.MeshBasicMaterial({color:0xffc93c,transparent:true,opacity:.7}));ring.rotation.x=-Math.PI/2;ring.position.y=.04;hero.add(ring);
}

let crowdLimit=34;
export function setCrowdSize(n:number){crowdLimit=n}
export function updateCrowd(dt:number,t:number){
W.crowd.forEach((p:any,i:number)=>{p.visible=i<crowdLimit;if(!p.visible)return;const w=p.userData.walk;w.u+=w.dir*w.sp*dt;if(w.u>46)w.u=-46;if(w.u<-46)w.u=46;if(w.ax==='x'){p.position.set(w.u,0,w.lane);p.rotation.y=w.dir>0?Math.PI/2:-Math.PI/2}else{p.position.set(w.lane,0,w.u);p.rotation.y=w.dir>0?0:Math.PI}swing(p,.5,t*7*w.sp+p.userData.phase)});
const bat=W.bat,ball=W.ball;if(bat.visible){const k=(t*.8)%1;ball.position.set(-14-k*6,1+Math.sin(k*Math.PI)*.8,1.6);bat.userData.bat.rotation.x=k>.85?-1.4:0}
}
