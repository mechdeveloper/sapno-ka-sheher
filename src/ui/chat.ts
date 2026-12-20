import { SHOP_FALLBACK } from '../ai/fallbacks';

// Conversation sheet. Moved from the concept; replies come from the offline fallback for now.
let open:any=null,typing=false;
export const isChatOpen=()=>!!open;

export function initChat(){
const sheet=document.getElementById('sheet'),msgs=document.getElementById('msgs'),q=document.getElementById('q') as HTMLInputElement;
const talkBtn=document.getElementById('talk');
const add=(cls:string,t:string)=>{const d=document.createElement('div');d.className='m '+cls;d.textContent=t;msgs.appendChild(d);msgs.scrollTop=msgs.scrollHeight};
openTalkImpl=(n:any)=>{open=n;n.i=n.i||0;sheet.style.display='flex';talkBtn.style.display='none';document.getElementById('who').textContent=n.name;document.getElementById('role').textContent=n.role;document.getElementById('av').style.background='#'+n.col.toString(16).padStart(6,'0');msgs.innerHTML='';add('them',n.open);document.getElementById('chips').innerHTML=n.chips.map((c:string)=>`<button type="button">${c}</button>`).join('');};
document.getElementById('chips').addEventListener('click',(e:any)=>{if(e.target.tagName==='BUTTON'){q.value=e.target.textContent;send()}});
document.getElementById('close').addEventListener('click',()=>{sheet.style.display='none';open=null});
function send(){const t=q.value.trim();if(!t||!open||typing)return;add('me',t);q.value='';typing=true;const n=open;const d=document.createElement('div');d.className='m them';d.textContent='…';msgs.appendChild(d);setTimeout(()=>{d.textContent=n.replies[n.i%n.replies.length];n.i++;typing=false;msgs.scrollTop=msgs.scrollHeight;if(n.i===2){const f=document.createElement('div');f.className='fx';f.textContent='Raju will remember this · +3 reputation';if(n.id!=='raju')f.textContent=n.name+' will remember this · +3 reputation';msgs.appendChild(f)}},900)}
document.getElementById('f').addEventListener('submit',e=>{e.preventDefault();send()});
}

let openTalkImpl:(n:any)=>void=()=>{};
export const openTalk=(n:any)=>openTalkImpl(n);

// tap a shop sign: s = [name, hindi name, bg colour, fg colour]
export function openShop(s:string[]){openTalk({id:'shop',name:s[0],role:s[1]+' · shop',col:parseInt(s[2].slice(1),16),...SHOP_FALLBACK})}
