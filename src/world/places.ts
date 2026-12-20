import * as THREE from 'three';
import { W, G, M, box, glow, rnd, pick } from './ctx';
import { sign } from './signs';
import { applyTime } from './timeOfDay';
import { applyNpcVisibility } from './npcs';

export const PLACES:any={
csmt:{name:'CSMT & Fort',x:62,y:300,pal:[0xb59a7a,0x9c8468,0xc9b28e,0x8a7560],h:[10,16],shops:[['Fort Book Stall','फोर्ट बुक स्टॉल','#3b2a1f','#FFC93C'],['Bombay Lassi','बॉम्बे लस्सी','#F4F1EA','#7a1f2b'],['Heritage Tours','हेरिटेज टूर्स','#1B1F3B','#F4F1EA'],['Irani Cafe','ईरानी कैफ़े','#3b2a1f','#FFC93C']],bulbs:false,landmark:'csmt'},
marine:{name:'Marine Drive',x:40,y:262,pal:[0xe8dcc0,0xd6c7a6,0xc9d6d0,0xe0c9b0],h:[8,12],shops:[['Sea View Cafe','सी व्यू कैफ़े','#1E6F8C','#F4F1EA'],['Art Deco Stores','आर्ट डेको','#F4F1EA','#1B1F3B']],bulbs:false,sea:true},
dharavi:{name:'Dharavi',x:92,y:188,pal:[0x8a8f9a,0x9c7a5a,0xa8a35e,0x7f93c4],h:[3,6],shops:[['Leather Works','लेदर वर्क्स','#5a3a1f','#FFC93C'],['Pottery Lane','कुम्हारवाड़ा','#a0522d','#F4F1EA'],['Recycling Unit','रीसाइक्लिंग','#2b2b2b','#5DCAA5'],['Tailoring','सिलाई','#5a3a7a','#F4F1EA']],bulbs:true,tarps:true,bridge:true},
bkc:{name:'BKC',x:118,y:150,pal:[0x24344d,0x2e4a5c,0x1f2a44],h:[22,40],shops:[['Startup Hub','स्टार्टअप हब','#0b0e26','#5ad8ff'],['Global Bank','ग्लोबल बैंक','#0b0e26','#F4F1EA']],bulbs:false,glass:true},
andheri:{name:'Andheri West',x:70,y:70,pal:[0xd98b6b,0x7fb0a8,0xe3cf9e,0xc0809e,0x7f93c4,0xa8a35e,0xd4a072,0x9ec7d9],h:[7,16],shops:[['Raju Chai Centre','राजू चाय','#7a1f2b','#FFC93C'],['Shree Vada Pav','श्री वडा पाव','#F2A541','#1B1F3B'],['Laxmi Kirana','लक्ष्मी किराना','#1E6F8C','#F4F1EA'],['Mobile Repair','मोबाइल रिपेयर','#2b2b2b','#5DCAA5'],['Bombay Tailors','बॉम्बे टेलर्स','#5a3a7a','#F4F1EA'],['Sai Medical','साई मेडिकल','#0f6e56','#F4F1EA'],['Irani Cafe','ईरानी कैफ़े','#3b2a1f','#FFC93C'],['Film Studio Gate','फ़िल्म स्टूडियो','#1B1F3B','#ff7ab0']],bulbs:true,bridge:true,locals:true}};
const winGeo=new THREE.PlaneGeometry(0.9,1.1);const o3=new THREE.Object3D();
export function buildPlace(key){W.place=key;const P=PLACES[key];G.clear();W.winData=[];W.bulbData=[];W.lamps=[];W.wetMats=[];W.seed=key.length*97+11;
const gm=M(0x20252f,{roughness:.12,metalness:.35});W.wetMats.push(gm);W.ground=box(160,0.2,100,gm,0,-0.1,0);W.ground.name='ground-base';const rm=M(0x23272f,{roughness:.5,emissive:0x23272f,emissiveIntensity:.3,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});box(9.6,0.25,88,rm,0,-0.113,0).name='road-cross';box(160,0.25,9.6,rm,0,-0.113,0).name='road-main';
const sw=M(0x3a3d46,{roughness:.8,emissive:0x3a3d46,emissiveIntensity:.3,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});for(const x of[-32.4,32.4])box(55.2,0.25,2.4,sw,x,-0.113,-3.6).name='sidewalk-n';if(!P.sea)for(const x of[-32.4,32.4])box(55.2,0.25,2.4,sw,x,-0.113,3.6).name='sidewalk-s';
for(let i=0;i<14;i++){const pm=M(0x1a2540,{roughness:.05,metalness:.35});const p=new THREE.Mesh(new THREE.CircleGeometry(0.6+rnd()*1.4,20),pm);p.rotation.x=-Math.PI/2;p.position.set(-45+rnd()*90,0.03,-2+rnd()*4);p.userData.puddle=true;p.name='puddle';G.add(p)}
let si=0;W.shopMeshes=[];
function building(P,axis,side,u0,w){const h=P.h[0]+rnd()*(P.h[1]-P.h[0]),d=7,fz=side*4.79;
const pos=(u:number,y:number,off:number):[number,number,number]=>axis==='x'?[u,y,fz-side*off]:[fz-side*off,y,u];
const bx=(la,hh,ln,m,u,y,off)=>{const p=pos(u,y,off);return axis==='x'?box(la,hh,ln,m,...p):box(ln,hh,la,m,...p)};
const face=axis==='x'?(side>0?Math.PI:0):(side>0?-Math.PI/2:Math.PI/2);
const col=new THREE.Color(pick(P.pal)).multiplyScalar(P.glass?1:.62);bx(w-0.15,h,d,M(col,P.glass?{roughness:.15,metalness:.8}:{roughness:.9}),u0+w/2,h/2,-d/2-.01);
if(!P.glass||rnd()<.3){bx(w-1,2.6,0.1,M(0x14161c,{roughness:.6}),u0+w/2,1.3,0);
const s=P.shops[si++%P.shops.length];const sb=new THREE.Mesh(new THREE.PlaneGeometry(w-0.8,1.2),sign(s[0],s[1],s[2],s[3]));sb.position.set(...pos(u0+w/2,P.tarps?2.9:3.4,.06));sb.rotation.y=face;sb.userData.shop=s;G.add(sb);W.shopMeshes.push(sb);
bx(w-1,0.08,0.1,glow(0xffd9a0,3),u0+w/2,2.65,.08)}
if(P.tarps)bx(w-.1,.12,d+.4,M(pick([0x1f5fbf,0x2a6fd6,0x3a3a3a,0x8a8f9a]),{roughness:.6}),u0+w/2,h+.06,-d/2);
const step=P.glass?1.3:2.2;for(let y=P.glass?3.5:4.8;y<h-0.8;y+=step){for(let k=0;k<Math.floor((w-1)/1.6);k++){const wu=u0+1.2+k*1.6;W.winData.push({p:[...pos(wu,y,.02),face],c:pick(P.glass?[0xbfe6ff,0xffffff,0x9fd3e6]:[0xffc86b,0xffe2a8,0x9fd3e6,0xff9a5a,0xff7ab0]),lit:rnd()>(P.glass?.2:.3)});
if(!P.glass&&rnd()<.35){bx(1.4,0.12,0.9,M(0x2a2d36),wu,y-0.75,.45);bx(1.4,0.5,0.05,M(0x444444,{metalness:.6}),wu,y-0.45,.88);
if(rnd()<.5)for(let c=0;c<3;c++){const cl=new THREE.Mesh(new THREE.PlaneGeometry(.3,.5),M(pick([0xC8414B,0xFFC93C,0x1E6F8C,0xF4F1EA,0x5DCAA5]),{side:THREE.DoubleSide}));cl.position.set(...pos(wu-.45+c*.45,y-.1,.85));cl.rotation.y=face;G.add(cl)}}
if(!P.glass&&rnd()<.2)bx(0.7,0.5,0.5,M(0xcfcfcf),wu+0.5,y+0.85,.3)}}
if(!P.glass&&rnd()>.5){const t=new THREE.Mesh(new THREE.CylinderGeometry(.5,.5,.9,10),M(0x111111));t.position.set(...pos(u0+w/2,h+.45,-d/2));G.add(t)}
if(!P.glass&&!P.tarps&&rnd()<.25){const po=new THREE.Mesh(new THREE.PlaneGeometry(1.1,1.5),M(pick([0xC8414B,0xF2A541,0x5a3a7a,0x1E6F8C])));po.position.set(...pos(u0+.9,1.6,.07));po.rotation.y=face;G.add(po)}}
const wOf=P=>P.glass?8+Math.floor(rnd()*4):(P.tarps?3+Math.floor(rnd()*2):5+Math.floor(rnd()*3));
for(const side of[-1,1]){if(side>0&&P.sea)continue;let x=-60;while(x<60){const w=wOf(P);if(x+w>-4.8&&x<4.8){x=4.8;continue}building(P,'x',side,x,w);x+=w}}
if(!P.sea)for(const side of[-1,1]){for(const [a,b] of[[-44,-12],[12,44]]){let z=a;while(z<b){const w=wOf(P);if(z+w>b)break;building(P,'z',side,z,w);z+=w}}}
else{for(const side of[-1,1]){let z=-44;while(z<-12){const w=wOf(P);if(z+w>-12)break;building(P,'z',side,z,w);z+=w}}}
W.im=new THREE.InstancedMesh(winGeo,new THREE.MeshBasicMaterial({color:0xffffff,side:THREE.DoubleSide}),Math.max(1,W.winData.length));
W.winData.forEach((wd,i)=>{const [x,y,z,r]=wd.p;o3.position.set(x,y,z);o3.rotation.set(0,r,0);o3.updateMatrix();W.im.setMatrixAt(i,o3.matrix)});G.add(W.im);
if(P.bulbs){const bc=[0xffc93c,0xff5a8a,0x5ad8ff,0x9dff6a];for(let x=-44;x<=44;x+=11){for(let i=0;i<=16;i++){const t=i/16,z=-4.6+t*9.2,y=(P.tarps?5.2:7.2)-Math.sin(t*Math.PI)*1.4;W.bulbData.push({p:[x+Math.sin(t*3)*.2,y,z],c:bc[i%4]})}}}
W.bm=new THREE.InstancedMesh(new THREE.SphereGeometry(.09,8,6),new THREE.MeshBasicMaterial({color:0xffffff}),Math.max(1,W.bulbData.length));
W.bulbData.forEach((b,i)=>{o3.position.set(...(b.p as [number,number,number]));o3.rotation.set(0,0,0);o3.updateMatrix();W.bm.setMatrixAt(i,o3.matrix)});W.bm.visible=W.bulbData.length>0;G.add(W.bm);
for(let x=-50;x<=50;x+=20){box(.18,7,.18,M(0x222222),x,3.5,-4.4);box(1.6,.15,.3,M(0x222222),x,7,-3.7);box(.6,.2,.4,glow(0xffd27a,2.5),x+.7,6.85,-3.6);const pl=new THREE.PointLight(0xffb45a,12,14,1.7);pl.position.set(x+.7,6.5,-2.8);G.add(pl);W.lamps.push(pl)}
if(P.sea){const sea=new THREE.Mesh(new THREE.PlaneGeometry(120,80),M(0x1E4F6C,{roughness:.1,metalness:.6}));sea.name='sea';sea.rotation.x=-Math.PI/2;sea.position.set(0,-.4,44);G.add(sea);W.wetMats.push(sea.material);
box(120,.9,.25,M(0xd9d2c0),0,.45,5);for(let i=0;i<40;i++){const tp=new THREE.Mesh(new THREE.TetrahedronGeometry(.7),M(0x8a857a,{roughness:.9}));tp.position.set(-48+i*2.4+rnd(),.1,6.2+rnd()*1.2);tp.rotation.set(rnd()*3,rnd()*3,rnd()*3);G.add(tp)}
for(let i=0;i<70;i++){const a=i/69*Math.PI*.9;const bl=new THREE.Mesh(new THREE.SphereGeometry(.18,6,4),glow(0xffd27a,3));bl.position.set(Math.cos(a+.1)*-60+20,.6,Math.sin(a+.1)*30+18);bl.userData.necklace=true;G.add(bl)}}
if(P.landmark==='csmt'){const st=M(0xc9b28e,{roughness:.8});box(4,12,30,st,50,6,0);box(5,4,8,st,50,14,0);const dome=new THREE.Mesh(new THREE.SphereGeometry(3,20,12,0,Math.PI*2,0,Math.PI/2),M(0x6f8f7a,{roughness:.6}));dome.position.set(50,16,0);G.add(dome);
for(const z of[-12,-6,6,12]){const t=new THREE.Mesh(new THREE.ConeGeometry(1,3,8),st);t.position.set(50,13.5,z);G.add(t)}for(const z of[-10,-5,0,5,10])box(.2,3,1.6,glow(0xffd27a,2),47.9,3,z)}
W.bridgeOn=!!P.bridge;if(P.bridge){box(3,0.6,40,M(0x3a3530),52,6.2,0);for(const z of[-12,0,12])box(1.2,6,1.2,M(0x3a3530),52,3,z)}
const loc=!!P.locals;[W.cart,W.vstall,...W.parked,...W.idle,W.ball].forEach(o=>o.visible=loc);applyNpcVisibility();
document.getElementById('placeName').textContent=P.name;applyTime()}
