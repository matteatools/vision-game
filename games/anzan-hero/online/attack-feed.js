// Each accepted answer has its own visual layer; other players never cancel it.
export function createAttackFeed({arena,target,team,names,effects,fallback,playSound,stopSound}){
 const byId=new Map(effects.map(effect=>[effect.id,effect]));
 const seen=new Set(),timers=new Set(),layers=new Map();
 let roundKey=null,paused=false;
 const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 function later(callback,ms){const timer=setTimeout(()=>{timers.delete(timer);callback();},ms);timers.add(timer);}
 function clearVisuals(){
  timers.forEach(clearTimeout);timers.clear();
  layers.forEach((_,node)=>node.remove());layers.clear();
  team.querySelectorAll('.just-correct').forEach(node=>node.classList.remove('just-correct'));
  stopSound();
 }
 function reset(){clearVisuals();seen.clear();roundKey=null;paused=false;names.replaceChildren();}
 function place(node,entry){
  const a=arena.getBoundingClientRect(),t=target.getBoundingClientRect();
  const spread=Math.min(t.width*.28,42),size=Math.min(entry.effect.ultimate?t.height*1.65:t.height*1.14,a.width*.78,a.height*.84);
  const lane=entry.index%3-1,row=Math.floor(entry.index/3);
  const x=Math.max(size*.35,Math.min(a.width-size*.35,t.left-a.left+t.width/2+lane*spread));
  const y=t.top-a.top+t.height/2+(row?18:-8);
  Object.assign(node.style,{left:(x-size/2)+'px',top:(y-size/2)+'px',width:size+'px',height:size+'px'});
  node.style.setProperty('--uf-size',size+'px');
 }
 function card(uid){return [...team.children].find(node=>node.dataset.uid===uid);}
 function receipt(entry){
  const item=document.createElement('span');item.className='coop-receipt';item.dataset.uid=entry.uid;item.dataset.effect=entry.effect.id;
  const who=document.createElement('b'),what=document.createElement('span');
  who.textContent=entry.player.nick||'ヒーロー';what.textContent=entry.effect.name;
  item.title=who.textContent+'：'+what.textContent;item.append(who,what);names.append(item);
 }
 function animate(entry){
  if(document.hidden||paused||!target.isConnected||arena.hidden)return;
  const node=document.createElement('div'),ultimate=!!entry.effect.ultimate;
  node.className=ultimate?'coop-attack ultimate-stage uf-'+entry.effect.ultimateKind:'coop-attack attack-effects hero-effect';
  if(reduced()&&!ultimate)node.classList.add('attack-effects-reduced');
  node.dataset.attackKey=roundKey+':'+entry.uid;node.dataset.uid=entry.uid;node.dataset.effect=entry.effect.id;node.dataset.slot=String(entry.slot);
  node.setAttribute('aria-hidden','true');
  node.style.setProperty('--effect-color',entry.effect.color);
  node.style.setProperty('--uf-color',entry.effect.color);node.style.setProperty('--uf-accent',entry.effect.accent);
  node.style.setProperty('--uf-x','50%');node.style.setProperty('--uf-y','50%');
  // Reuse the actual skill artwork and animation classes, without the solo player's singleton.
  const art=window.AttackEffects.icon(entry.effect);
  node.innerHTML=ultimate?'<div class="uf-ring uf-ring-one"></div><div class="uf-ring uf-ring-two"></div><div class="uf-art">'+art+'</div><div class="uf-impact"></div>':art;
  place(node,entry);arena.append(node);layers.set(node,entry);
  const member=card(entry.uid);if(member){member.classList.add('just-correct');later(()=>member.classList.remove('just-correct'),650);}
  playSound(entry.effect);
  later(()=>{node.remove();layers.delete(node);},reduced()?(ultimate?700:320):ultimate?2000:760);
 }
 function sync({key,attacks={},members={},blocked=false}){
  const initial=roundKey===null;
  if(roundKey!==key){clearVisuals();seen.clear();names.replaceChildren();roundKey=key;}
  if(blocked&&!paused)clearVisuals();paused=blocked;
  const players=Object.values(members),fresh=[];
  for(const [uid,attack] of Object.entries(attacks)){
   const index=players.findIndex(p=>p.uid===uid);if(index<0)continue;
   const member=card(uid);if(member){member.classList.add('answered');const mark=member.querySelector('.team-answer');if(mark)mark.textContent='せいかい！';}
   if(seen.has(uid))continue;seen.add(uid);
   const entry={uid,index,player:players[index],slot:attack.slot,effect:byId.get(attack.effect)||fallback};receipt(entry);
   // A reloaded/rejoined or hidden tab shows current status without replaying old hits.
   if(!initial&&!blocked&&!document.hidden)fresh.push(entry);
  }
  fresh.forEach((entry,i)=>{
   // Short staggering makes a simultaneous volley visible. Final moves start together
   // so every two-second animation fits the existing round-end interval.
   const delay=entry.effect.ultimate?0:i*90;
   if(delay)later(()=>animate(entry),delay);else animate(entry);
  });
 }
 window.addEventListener('resize',()=>layers.forEach((entry,node)=>place(node,entry)));
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clearVisuals();});
 return {sync,reset};
}
