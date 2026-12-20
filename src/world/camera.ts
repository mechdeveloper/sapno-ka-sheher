import { W, tmp } from './ctx';
import { C } from './renderer';

export function updateCamera(dt:number){
const hero=W.hero;
W.camYaw+=W.camYawV;W.camYawV*=.85;const narrow=innerWidth/innerHeight<.9;const back=(narrow?9:7.5)+W.camDist,up=(narrow?4.4:3.2)+W.camDist*.35;const fx=Math.cos(W.camYaw),fz=Math.sin(W.camYaw);
C.position.lerp(tmp.set(hero.position.x-fx*back,up,hero.position.z-fz*back),Math.min(1,dt*5));C.lookAt(hero.position.x+fx*4,1.5,hero.position.z+fz*4);
}
