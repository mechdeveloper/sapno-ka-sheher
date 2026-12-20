// Full screen button and the 12 second fade of the controls hint (moved from the concept).
export function initButtons(){
document.getElementById('fs').addEventListener('click',()=>{try{document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen().catch(()=>{})}catch(e){}});
setTimeout(()=>{const h=document.getElementById('hint');if(h)h.style.opacity='0'},12000);
}
