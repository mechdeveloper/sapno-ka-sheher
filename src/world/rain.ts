import * as THREE from 'three';
import { W, rnd } from './ctx';
import { S } from './renderer';

const N=5000;
let active=N;
export function setRainDensity(k:number){active=Math.round(N*k);if(W.rg)W.rg.setDrawRange(0,active*2);if(W.rain)W.rain.material.opacity=k<1?.4:.3}
export function createRain(){
const rp=new Float32Array(N*6);for(let i=0;i<N;i++){const x=(rnd()-.5)*50,y=rnd()*22,z=(rnd()-.5)*50;rp.set([x,y,z,x-.05,y-.7,z],i*6)}
const rg=W.rg=new THREE.BufferGeometry();rg.setAttribute('position',new THREE.BufferAttribute(rp,3));const rain=W.rain=new THREE.LineSegments(rg,new THREE.LineBasicMaterial({color:0xaec8ff,transparent:true,opacity:.3}));S.add(rain);setRainDensity(active/N);
}

export function updateRain(dt:number){
const rg=W.rg;
if(W.rainOn){const pa=rg.attributes.position.array;for(let i=0;i<active;i++){let y=pa[i*6+1]-dt*20;if(y<0)y+=22;pa[i*6+1]=y;pa[i*6+4]=y-.7}rg.attributes.position.needsUpdate=true}
W.rain.position.set(W.hero.position.x,0,W.hero.position.z);
}
