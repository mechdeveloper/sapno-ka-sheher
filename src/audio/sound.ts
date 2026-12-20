// WebAudio: rain noise loop and auto horns. Moved verbatim from the concept's Sound button.
export function initSound(){
let ac:any=null;document.getElementById('snd').addEventListener('click',(e:any)=>{if(ac){ac.close();ac=null;e.target.textContent='Sound on';return}
try{ac=new AudioContext();const len=ac.sampleRate*2,buf=ac.createBuffer(1,len,ac.sampleRate),d=buf.getChannelData(0);let last=0;for(let i=0;i<len;i++){const w=Math.random()*2-1;last=(last+.02*w)/1.02;d[i]=last*3.5}
const src=ac.createBufferSource();src.buffer=buf;src.loop=true;const lp=ac.createBiquadFilter();lp.type='lowpass';lp.frequency.value=1200;const gn=ac.createGain();gn.gain.value=.5;src.connect(lp).connect(gn).connect(ac.destination);src.start();
const honk=()=>{if(!ac)return;const o=ac.createOscillator(),g=ac.createGain();o.type='square';o.frequency.value=420+Math.random()*120;g.gain.setValueAtTime(.0001,ac.currentTime);g.gain.exponentialRampToValueAtTime(.06,ac.currentTime+.02);g.gain.exponentialRampToValueAtTime(.0001,ac.currentTime+.25);o.connect(g).connect(ac.destination);o.start();o.stop(ac.currentTime+.3);setTimeout(honk,3000+Math.random()*6000)};setTimeout(honk,1500);e.target.textContent='Sound off'}catch(err){e.target.textContent='No sound here'}});
}
