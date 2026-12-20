import { W } from './ctx';
import { PLACES } from './places';

export function mountMini(){
document.body.insertAdjacentHTML('beforeend','<canvas id="mini" width="150" height="150" aria-label="Minimap. Tap to open the city map" role="button" tabindex="0"></canvas>');
}

export function drawMini(){const mini=document.getElementById('mini') as HTMLCanvasElement,mg=mini.getContext('2d');const hero=W.hero;const MW=mini.width,MH=mini.height,cx=MW/2,cy=MH/2,sc=2.6;mg.clearRect(0,0,MW,MH);mg.save();mg.beginPath();mg.arc(cx,cy,cx-2,0,Math.PI*2);mg.clip();
mg.fillStyle='#2E4A5C';mg.fillRect(0,0,MW,MH);mg.translate(cx,cy);mg.rotate(-W.camYaw-Math.PI/2);mg.translate(-hero.position.x*sc,-hero.position.z*sc);
const sea=PLACES[W.place].sea;if(sea){mg.fillStyle='#1E4F6C';mg.fillRect(-200,4.8*sc,400,200)}
mg.fillStyle='#3a3d46';mg.fillRect(-60*sc,-4.8*sc,120*sc,9.6*sc);mg.fillRect(-4.8*sc,-44*sc,9.6*sc,(sea?48:88)*sc);
mg.fillStyle='#23272f';mg.fillRect(-60*sc,-2.4*sc,120*sc,4.8*sc);mg.fillRect(-2.4*sc,-44*sc,4.8*sc,(sea?46:88)*sc);
if(PLACES[W.place].locals)for(const p of W.npcObjs){mg.fillStyle='#FFC93C';mg.beginPath();mg.arc(p.position.x*sc,p.position.z*sc,4,0,7);mg.fill()}
mg.translate(hero.position.x*sc,hero.position.z*sc);mg.rotate(Math.PI-hero.rotation.y);mg.fillStyle='#F2A541';mg.beginPath();mg.moveTo(0,-8);mg.lineTo(6,6);mg.lineTo(-6,6);mg.closePath();mg.fill();mg.restore();
mg.strokeStyle='rgba(255,201,60,.8)';mg.lineWidth=3;mg.beginPath();mg.arc(cx,cy,cx-2,0,Math.PI*2);mg.stroke();}
