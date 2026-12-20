import * as THREE from 'three';
import { W, M as M0, box, glow } from './ctx';
// vehicle materials get a small emissive (25% of the base colour) so no face renders black
const M=(c:any,o:any={})=>M0(c,{emissive:c,emissiveIntensity:.25,...o});
import { S } from './renderer';

// Vehicles are built in the concept's order: parked autos, bus, taxi, dog, three moving autos.
export function createVehicles(){
const mkAuto=(x:number,z:number,r:number)=>{const a=new THREE.Group();box(1.7,1,1.15,M(0xF7D21E,{roughness:.35}),0,.75,0,a);box(1.5,.12,1.2,M(0x111111),0,1.3,0,a);box(.5,.6,1.1,M(0x1a1a1a),.45,.9,0,a);for(const [wx,wz] of[[-.6,.55],[-.6,-.55],[.75,0]]){const w=new THREE.Mesh(new THREE.CylinderGeometry(.22,.22,.15,12),M(0x111111));w.rotation.x=Math.PI/2;w.position.set(wx,.22,wz);a.add(w)}const hl=new THREE.Mesh(new THREE.SphereGeometry(.1,8,6),glow(0xfff2c0,3));hl.position.set(.88,.85,0);a.add(hl);a.position.set(x,0,z);a.rotation.y=r;S.add(a);return a};
const mkCar=(len:number,col:any,topCol:any,label?:string)=>{const a=new THREE.Group();box(len,len>4?2.4:.8,1.5,M(col,{roughness:.4}),0,len>4?1.5:.6,0,a);box(len*.6,.45,1.4,M(topCol),-.1,len>4?2.9:1.2,0,a);if(len>4){for(let i=0;i<5;i++)box(1,.7,1.52,glow(0xffe2a8,1.2),-3+i*1.5,2,0,a)}for(const wx of[-len/2+.6,len/2-.6])for(const wz of[-.7,.7]){const w=new THREE.Mesh(new THREE.CylinderGeometry(.3,.3,.15,12),M(0x111111));w.rotation.x=Math.PI/2;w.position.set(wx,.3,wz);a.add(w)}S.add(a);return a};
W.parked=[mkAuto(18.5,3.4,Math.PI/2),mkAuto(20.8,3.4,Math.PI/2)];
{const bus=mkCar(8,0xC8414B,0xb03440);bus.userData={dir:1,lane:-1.2,t:10};W.autos.push(bus);const taxi=mkCar(2.6,0x111111,0xF7D21E);taxi.userData={dir:-1,lane:1.2,t:55};W.autos.push(taxi)}
{const dog=new THREE.Group();box(.7,.3,.35,M(0x8a6a4a),0,.2,0,dog);box(.3,.25,.3,M(0x8a6a4a),.42,.25,0,dog);dog.position.set(-3,0.15,-3.9);dog.rotation.y=.3;S.add(dog)}
for(let i=0;i<3;i++){const a=mkAuto(-40+i*30,i%2?1.2:-1.2,i%2?Math.PI:0);a.userData={dir:i%2?-1:1,lane:i%2?1.2:-1.2,t:i*30};W.autos.push(a)}
}

// train on a bridge at the end
export function createTrain(){
const train=W.train=new THREE.Group();for(let i=0;i<4;i++){box(2.4,2,6,M(i%2?0x8a2e3b:0xa0323f,{roughness:.5}),0,7.6,i*6.3,train);box(2.42,.35,6.02,glow(0xffd27a,1.6),0,8,i*6.3,train)}train.position.set(52,0,-60);S.add(train);
}

export function updateVehicles(dt:number){
for(const a of W.autos){const u=a.userData;u.t+=dt*8*u.dir;a.position.set(((u.t%100)+100)%100-50,0,u.lane);a.rotation.y=u.dir>0?0:Math.PI}
const train=W.train;train.visible=W.bridgeOn;train.position.z+=dt*10;if(train.position.z>45)train.position.z=-70;
}
