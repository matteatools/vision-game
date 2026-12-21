import {analyze,degree,Network,hintFor} from './network-core.js?v=24c583b600fc';
import {COURSES,LEVELS,PRACTICE} from './network-levels.js?v=5000ac37c19a';
import {cellArt} from './network-art.js?v=29e842bcc837';

const root=document.getElementById('root'), storage=window.GameStorage.local;
const STORAGE_KEY='beaver-waterworks-progress-v7', clock=window.GameLifecycle.clock;
const allLevels=[...LEVELS,...PRACTICE];
let saved=readProgress(), courseId='forest', game=null, practice=false, won=false;
let mode='rotate', selected=null, hint=null, water=null, cells=[], tap=null, resultTimer=null, soundContext=null;
let soundEnabled=saved.sound!==false;
function readProgress(){
  try {
    const raw=JSON.parse(storage.getItem(STORAGE_KEY)??storage.getItem('beaver-waterworks-progress-v6')??'{}'),completed={},drafts={};
    const matchesRevision=level=>(raw?.revisions?.[level.id]??1)===(level.revision??1);
    for(const level of LEVELS)if(matchesRevision(level)&&raw?.completed?.[level.id]===true)completed[level.id]=true;
    for(const level of allLevels)if(matchesRevision(level)&&raw?.drafts?.[level.id]){const draft=new Network(level,raw.drafts[level.id]);drafts[level.id]={masks:draft.masks,locks:[...draft.locks]};}
    let sound=raw?.sound;
    if(sound===undefined){try{sound=JSON.parse(storage.getItem('beaver-waterworks-progress-v5')||'{}')?.sound;}catch{/* Ignore a malformed old record. */}}
    return {completed,drafts,revisions:currentRevisions(),sound:sound!==false};
  }catch{return {completed:{},drafts:{},revisions:currentRevisions(),sound:true};}
}
function currentRevisions(){return Object.fromEntries(allLevels.map(level=>[level.id,level.revision??1]));}
function save(){storage.setItem(STORAGE_KEY,JSON.stringify(saved));}
function saveDraft(){if(game&&!practice&&!won){saved.drafts[game.level.id]={masks:[...game.masks],locks:[...game.locks]};save();}}
function sound(kind){
  if(!soundEnabled)return;
  try{
    if(!soundContext&&window.GameLifecycle.AudioContext)soundContext=new window.GameLifecycle.AudioContext();
    if(!soundContext)return;
    if(soundContext.state==='suspended')soundContext.resume().catch(()=>{});
    const time=soundContext.currentTime;
    (kind==='success'?[523,659,784]:kind==='swap'?[392,523]:[430]).forEach((frequency,index)=>{
      const oscillator=soundContext.createOscillator(),gain=soundContext.createGain(),start=time+index*.09;
      oscillator.type='sine';oscillator.frequency.value=frequency;
      gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(.035,start+.008);gain.gain.exponentialRampToValueAtTime(.001,start+.11);
      oscillator.connect(gain);gain.connect(soundContext.destination);oscillator.start(start);oscillator.stop(start+.12);
      oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();};
    });
  }catch{/* Restricted audio never blocks a repair. */}
}
const foreman=(mood='normal',large=false)=>`<span class="foreman foreman-${mood}${large?' is-large':''}" role="img" aria-label="げんおやかた"></span>`;
const button=(action,label,className='')=>`<button type="button" data-action="${action}" class="${className}">${label}</button>`;
function stopResult(){if(resultTimer!==null)clock.clearTimeout(resultTimer);resultTimer=null;}
function cancelTap(){const previous=tap;tap=null;if(previous&&root.hasPointerCapture(previous.id))root.releasePointerCapture(previous.id);}
function changeScreen(markup){cancelTap();stopResult();game=null;selected=null;hint=null;water=null;cells=[];root.innerHTML=markup;window.scrollTo(0,0);}
function showTitle(){
  saveDraft();
  changeScreen(`<main class="title-screen">
    <div class="title-progress" aria-label="かんりょう ${Object.keys(saved.completed).length}"><span>なおした ばしょ</span><strong>${Object.keys(saved.completed).length}<small>/25</small></strong></div>
    <img class="title-logo-image" src="./title-logo-waterworks-v1.webp" alt="ビーバーおやかたの すいどうこうじ" width="1200" height="658" fetchpriority="high">
    <div class="title-actions">
      ${button('practice','<span aria-hidden="true">🔧</span>れんしゅう','menu-button menu-practice')}
      ${button('select','<span aria-hidden="true">💧</span>スタート','menu-button menu-start')}
      <a class="park-link" href="../../index.html#games">ゲームパークへ もどる</a>
    </div></main>`);
}
function showSelect(){
  saveDraft();
  const course=COURSES.find(item=>item.id===courseId);
  changeScreen(`<main class="ww-select workshop-screen" style="--accent:${course.color}">
    <header class="ww-select-header">${button('title','← もどる','ww-back')}<div><p>げんおやかたの こうじノート</p><h1>どこの パイプを なおす？</h1></div><span class="ww-total">${Object.keys(saved.completed).length}<small> / 25</small></span></header>
    <nav class="ww-courses" aria-label="こうじの ばしょ">${COURSES.map(item=>`<button type="button" data-course="${item.id}" aria-pressed="${item.id===courseId}" style="--tab-color:${item.color}"><span aria-hidden="true">${item.icon}</span><strong>${item.name}</strong><small>${LEVELS.filter(level=>level.course===item.id&&saved.completed[level.id]).length} / 5</small></button>`).join('')}</nav>
    <section class="ww-level-panel"><div class="ww-course-heading"><span aria-hidden="true">${course.icon}</span><div><h2>${course.name}の こうじ</h2><p>${course.theme}</p></div></div>
      <div class="ww-levels">${LEVELS.filter(level=>level.course===courseId).map(level=>`<button type="button" data-level="${level.id}" class="ww-level${saved.completed[level.id]?' is-done':''}"><span class="ww-level-number">${level.number}</span><strong>${level.name}</strong><span class="ww-level-status">${saved.completed[level.id]?'✓ かんりょう':saved.drafts[level.id]?'つづきから →':level.swapCells.length?`⇄ こうかん ${level.proof.minSwaps}くみ`:level.sources.length>1?'ふたつの みず':'ひとつの みず'}</span></button>`).join('')}</div>
      <p class="ww-select-note">すきな こうじから あそべるよ。はじめてなら「もり」の 1 から。</p>
    </section><div class="ww-select-footer">${foreman()}<p>となりだけでなく、さきの みちも よむんじゃ。<br>すべての パイプと おうちへ とどけよう！</p>${button('practice','れんしゅう','ww-secondary')}</div></main>`);
}
function startLevel(level,isPractice=false,fresh=false){
  saveDraft();
  const course=COURSES.find(item=>item.id===level.course),canSwap=level.swapCells.length>0;
  changeScreen(`<main class="game-screen ww-game ww-network${canSwap?' ww-exchange':''}" style="--accent:${course.color}" data-level="${level.id}">
    <header class="ww-game-header">${button('back','← もどる','ww-back')}<div><small>${isPractice?'れんしゅう':course.name+'の こうじ'}</small><strong>${level.number} / ${isPractice?PRACTICE.length:5}</strong></div>${button('sound',soundEnabled?'♪ おと':'♪ なし','ww-sound')}</header>
    <section class="ww-workspace"><div class="ww-board-column">
      <div class="ww-board-heading"><span class="ww-eyebrow">きょうの おしごと</span><h1>${level.name}</h1></div>
      <div class="ww-stats"><span id="ww-homes"></span><span id="ww-flow"></span></div>
      <div class="ww-board-frame"><div id="ww-board" class="ww-board" role="group" aria-label="すいどうこうじの ばんめん" style="--columns:${level.columns};--rows:${level.rows}">${level.symbols.map((symbol,index)=>{
        const editable=level.editable.includes(index),tag=editable?'button':'div';
        return `<${tag} ${editable?'type="button"':'role="img"'} class="ww-cell${editable?' is-editable':' is-fixed'}${symbol==='S'?' is-source':symbol==='H'?' is-home':level.swapCells.includes(index)?' is-swappable':''}" data-cell="${index}"><span class="ww-art-slot"></span>${level.swapCells.includes(index)?'<span class="ww-swap-mark" aria-hidden="true">⇄</span>':editable?'<span class="ww-repair-mark" aria-hidden="true">↻</span>':''}<span class="ww-cell-mark" aria-hidden="true"></span></${tag}>`;
      }).join('')}</div></div>
      <p class="ww-legend">${level.sources.length>1?'<span class="ww-system-blue">💧 あおの みず</span><span class="ww-system-green">🌿 みどりの みず</span>':canSwap?'':'おうちの つぎても おして まわせるよ'}${canSwap?'<span class="ww-swap-key"><b aria-hidden="true">⇄</b> こうかんできる</span>':''}</p>
    </div><aside class="ww-side"><div class="ww-foreman-note">${foreman()}<div><span class="ww-eyebrow">げんおやかた</span><p id="ww-message" role="status" aria-live="polite"></p></div></div>
      <div class="ww-modes" role="group" aria-label="パイプの そうさ">${button('rotate','↻ まわす')}${canSwap?button('swap','⇄ こうかん'):''}${button('lock','⚑ かりどめ')}</div><p id="ww-mode-note" class="ww-mode-note"></p>
      <div class="ww-instructions"><p><strong>ぜんぶの みちへ とどけよう</strong><span>わっかや はなれた パイプも なおそう</span></p><p><strong>${level.sources.length>1?'おなじ しるしの おうちへ':'おうちの つぎても まわせる'}</strong><span>${level.sources.length>1?'あおと みどりの みずは まぜない':'「かりどめ」は じぶんの めじるし'}</span></p></div>
      <div class="ww-tools">${button('undo','<span aria-hidden="true">↶</span>ひとつ もどす')}${button('hint','<span aria-hidden="true">☀</span>ヒント')}${button('reset','<span aria-hidden="true">⟲</span>やりなおす')}</div>
      ${button('water','<span aria-hidden="true">💧</span>みずを ながす','ww-water')}
    </aside></section></main>`);
  game=new Network(level,fresh||isPractice?undefined:saved.drafts[level.id]);practice=isPractice;won=false;mode='rotate';
  cells=[...root.querySelectorAll('[data-cell]')];
  root.querySelector('[data-action="sound"]').setAttribute('aria-pressed',String(soundEnabled));
  updateBoard();
  say(level.guide||(canSwap?`⇄ を ${level.proof.minSwaps}くみ こうかんじゃ。おうちの しるしを たどろう。`:level.sources.length>1?'おなじ しるしの じゃぐちと おうちを つなごう。ふたつの みずは まぜないぞい。':'くちが あっていても、はなれた みちは ないかな？ すべての パイプへ とどけよう。'));
}
function say(message,mood='normal'){
  const element=root.querySelector('#ww-message');if(element)element.textContent=message;
  const face=root.querySelector('.ww-foreman-note .foreman');if(face)face.className=`foreman foreman-${mood}`;
}
function updateBoard(){
  if(!game)return;
  const {level,masks}=game,directions=['うえ','みぎ','した','ひだり'];
  root.querySelector('#ww-board').dataset.mode=mode;
  cells.forEach((cell,index)=>{
    const symbol=level.symbols[index],supply=water?.supply[index]||0,leaks=water?.leaks.filter(leak=>leak.cell===index).map(leak=>leak.direction)||[],locked=game.locks.has(index);
    const signature=`${masks[index]}|${supply}|${leaks}`;
    if(cell.dataset.render!==signature){cell.dataset.render=signature;cell.querySelector('.ww-art-slot').innerHTML=cellArt(symbol,masks[index],{supply,leaks,family:level.families[index]});}
    cell.dataset.mask=masks[index];cell.dataset.supply=supply;cell.classList.toggle('is-wet',!!supply);cell.classList.toggle('is-locked',locked);
    cell.classList.toggle('is-dry',!!water?.dry.has(index));cell.classList.toggle('is-mixed',!!water?.mixed.has(index));cell.classList.toggle('is-loop',!!water?.loops.has(index));
    cell.classList.toggle('is-wrong-home',!!water?.wrongHomes.includes(index));
    cell.classList.toggle('is-hint',hint?.cells?.includes(index)||false);cell.classList.toggle('is-leaking',!!leaks.length);
    cell.classList.toggle('is-selected',selected===index);
    cell.querySelector('.ww-cell-mark').textContent=selected===index?'1':hint?.cells?.includes(index)?'?':locked?'⚑':'';
    let name=symbol==='S'?'じゃぐち':symbol==='H'?`おうち${water?.reached.includes(index)?'、みずが とどいた':''}`:masks[index]?(degree(masks[index])===3?'わかれみち':masks[index]===5||masks[index]===10?'まっすぐ':'まがり')+'の パイプ':'じめん';
    if(symbol==='S'||symbol==='H')name+=level.families[index]===1?'、みどりの はっぱ':'、あおい しずく';
    if(masks[index])name+=`。くちは ${directions.filter((_,d)=>masks[index]&(1<<d)).join('と')}`;
    if(level.editable.includes(index)){
      const candidate=level.swapCells.includes(index);
      if(candidate)name+='。こうかんの しるし';
      if(mode==='lock')name+=locked?'。おすと かりどめを はずす':'。おすと かりどめ';
      else if(locked)name+='。かりどめ ちゅう';
      else if(mode==='swap')name+=!candidate?'。こうかん できない':selected===index?'。ひとつめ。おすと とりけし':selected===null?'。おすと えらぶ':'。おすと こうかん';
      else name+='。おすと みぎに まわす';
      cell.setAttribute('aria-pressed',String(mode==='swap'?selected===index:locked));
    }
    else if(masks[index])name+='。こてい';
    cell.setAttribute('aria-label',`${Math.floor(index/level.columns)+1}だん ${index%level.columns+1}れつ、${name}`);
  });
  root.querySelector('#ww-homes').innerHTML=`おうち <strong>${water?water.reached.length:'—'}<small> / ${level.homes.length}</small></strong>`;
  root.querySelector('#ww-flow').innerHTML=`みずみち <strong>${water?water.wet.size-level.sources.length:'—'}<small> / ${level.active.length-level.sources.length}</small></strong>`;
  root.querySelector('[data-action="undo"]').disabled=!game.history.length;
  root.querySelector('[data-action="reset"]').disabled=!game.locks.size&&game.masks.every((mask,i)=>mask===level.initial[i]);
  for(const action of ['rotate','swap','lock'])root.querySelector(`[data-action="${action}"]`)?.setAttribute('aria-pressed',String(mode===action));
  const note=root.querySelector('#ww-mode-note');
  if(mode==='swap')note.textContent=selected===null?'⇄ の パイプを ひとつ えらぼう':'つぎの ⇄ を おそう。おなじ ばしょで とりけし';
  else if(mode==='lock')note.textContent='おすと かりどめ。もういちどで はずす';
  else note.textContent=level.swapCells.length?'「こうかん」で ⇄ を ふたつ えらぼう':'おうちの つぎても、おして まわそう';
}
function edited(message,kind='turn'){stopResult();selected=null;water=null;hint=null;sound(kind);saveDraft();updateBoard();say(message);}
function useCell(index){
  if(!game||won||!game.level.editable.includes(index))return;
  if(mode==='swap'){
    if(!game.level.swapCells.includes(index)){say('⇄ の しるしが ある パイプを えらぶんじゃ。');return;}
    if(game.locks.has(index)){say('かりどめ ちゅうじゃ。はたを はずすと こうかんできるぞい。');return;}
    if(selected===index){selected=null;updateBoard();say('えらびなおせるぞい。');return;}
    if(selected===null){selected=index;hint=null;updateBoard();say('どれと いれかえる？ もう ひとつの ⇄ を おすんじゃ。');return;}
    if(!game.swap(selected,index)){say('かたちも むきも おなじじゃ。ほかの ⇄ を えらぼう。');return;}
    mode='rotate';
    edited('いれかえたぞい。おすと また まわせるよ。','swap');
    return;
  }
  if(mode==='rotate'){if(game.turn(index))edited('この みちは、どこへ つながるかな？');else say('かりどめ ちゅうじゃ。「かりどめ」で おすと はずせるぞい。');}
  else if(game.lock(index)){hint=null;saveDraft();updateBoard();say(game.locks.has(index)?'ここに めじるしを つけたぞい。正解かどうかは、ぜんたいで たしかめよう。':'かりどめを はずしたぞい。');}
}
function showHint(){
  selected=null;mode='rotate';
  hint=hintFor(game.level,game.masks,[...game.locks]);updateBoard();
  if(hint.type==='ready')say('つながっているようじゃ。「みずを ながす」で たしかめよう。');
  else if(hint.type==='trace')say(practice?'⇄ は「こうかん」で いれかえ、「まわす」で むきを あわせるぞい。':`「?」の おうちから、${hint.family?'みどり':'あお'}の じゃぐちまで ぎゃくに たどってみよう。`);
  else if(hint.type==='trace-all')say('じゃぐちから たどって、わっかや はなれた みちを さがそう。');
  else if(hint.type==='unlock')say('「?」の かりどめを はずして、さきの みちまで かんがえなおそう。');
  else if(hint.type==='rotate')say('「?」から さきの つながりを みよう。じゃぐちまで たどれるかな？');
  else say('じゃぐちから、くちの むきを ひとつずつ たしかめよう。');
}
function testWater(){
  stopResult();selected=null;mode='rotate';hint=null;water=analyze(game.level,game.masks);updateBoard();
  if(!water.complete){
    const message=water.mixed.size?'ふたつの みずが まざっているぞい。つながりを わけよう。':water.wrongHomes.length?'ちがう しるしの みずが とどいているぞい。じゃぐちから たどってみよう。':water.loops.size?'わっかの みちが できているぞい。まわりの みちと つなぎなおそう。':water.leaks.length?'「!」は くちが あっていない ところじゃ。さきの つながりも みよう。':'みずが とどかない みちが あるぞい。ぜんぶを じゃぐちに つなごう。';
    say(message,'worried');return;
  }
  say('みずもれ なし！ みんなの おうちへ とどいたぞい。','success');
  resultTimer=clock.setTimeout(()=>{resultTimer=null;showResult();},650);
}
function showResult(){
  if(!game||won||!water?.complete)return;
  won=true;const level=game.level;
  if(!practice){saved.completed[level.id]=true;delete saved.drafts[level.id];save();}sound('success');
  const last=practice?level.number===PRACTICE.length:LEVELS.indexOf(level)===LEVELS.length-1;
  const overlay=document.createElement('div');overlay.className='result-overlay ww-result';overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-labelledby','ww-result-title');
  overlay.innerHTML=`<section class="ww-result-card">${foreman('success',true)}<p class="ww-eyebrow">${practice?`${level.number}つめ できた！`:'こうじ かんりょう！'}</p><h2 id="ww-result-title">みずが とどいた！</h2><p>ぜんぶの みちに とどいたぞい！</p><div class="ww-result-count"><span>とどいた おうち <strong>${level.homes.length}けん</strong></span><span>つないだ みずみち <strong>${level.active.length-level.sources.length}マス</strong></span></div>${button('next',practice&&last?'ほんばんへ':last?'こうじを えらぶ':'つぎの こうじへ','ww-primary')}${button('retry','もういちど あそぶ','ww-secondary')}${button(practice?'title':'select',practice?'タイトルへ':'こうじを えらぶ','ww-text-button')}</section>`;
  const screen=root.querySelector('.ww-game');screen.append(overlay);for(const child of screen.children)if(child!==overlay)child.inert=true;overlay.querySelector('button').focus();
}
function activate(target){
  if(!target||target.disabled||target.closest('[inert]')||window.GameLifecycle.suspended)return;
  if(target.dataset.cell!==undefined){useCell(Number(target.dataset.cell));return;}
  if(target.dataset.course){courseId=target.dataset.course;showSelect();return;}
  if(target.dataset.level){startLevel(LEVELS.find(level=>level.id===target.dataset.level));return;}
  const action=target.dataset.action;
  if(action==='title'){showTitle();return;}if(action==='select'){showSelect();return;}
  if(action==='practice'){startLevel(PRACTICE[0],true,true);return;}
  if(action==='back'){practice?showTitle():showSelect();return;}
  if(action==='sound'){soundEnabled=!soundEnabled;saved.sound=soundEnabled;save();target.textContent=soundEnabled?'♪ おと':'♪ なし';target.setAttribute('aria-pressed',String(soundEnabled));return;}
  if(!game)return;
  if(action==='rotate'||action==='lock'||action==='swap'){
    mode=action;selected=null;hint=null;updateBoard();
    if(action==='swap')say('⇄ の パイプを ふたつ おすと、ばしょが いれかわるぞい。');
    else if(action==='lock')say('はたを つけると、まちがえて うごかすのを ふせげるぞい。');
    else say('パイプも おうちの つぎても、おすと まわるぞい。');
    return;
  }
  if(action==='undo'&&game.undo())edited('ひとつ まえに もどしたぞい。');
  if(action==='reset'&&game.reset())edited('はじめの ぶひんに もどしたぞい。');
  if(action==='hint')showHint();if(action==='water')testWater();
  if(action==='retry'){const level=game.level,isPractice=practice;game=null;startLevel(level,isPractice,true);}
  if(action==='next'){
    const level=game.level,isPractice=practice;game=null;
    const next=isPractice?PRACTICE[PRACTICE.indexOf(level)+1]:LEVELS[LEVELS.indexOf(level)+1];
    if(next){courseId=next.course;startLevel(next,isPractice);}else{courseId=isPractice?'forest':level.course;showSelect();}
  }
}
// A release on the same button owns one action. Pointer cancellation, dragging,
// compatibility clicks and additional fingers cannot change the board.
root.addEventListener('pointerdown',event=>{
  if(!event.isPrimary||event.button>0||tap||window.GameLifecycle.suspended)return;
  const target=event.target.closest('button');if(!target||target.disabled||target.closest('[inert]'))return;
  tap={id:event.pointerId,target,x:event.clientX,y:event.clientY,moved:false};root.setPointerCapture(event.pointerId);
});
root.addEventListener('pointermove',event=>{if(tap&&tap.id===event.pointerId&&Math.hypot(event.clientX-tap.x,event.clientY-tap.y)>12)tap.moved=true;});
root.addEventListener('pointerup',event=>{
  if(!tap||tap.id!==event.pointerId)return;
  const current=tap,released=document.elementFromPoint(event.clientX,event.clientY)?.closest('button');cancelTap();
  if(!current.moved&&released===current.target)activate(current.target);
});
function cancelInteraction(){
  cancelTap();
  if(selected!==null){selected=null;mode='rotate';say('こうかんを とりけしたぞい。');updateBoard();}
}
for(const name of ['pointercancel','lostpointercapture']){
  root.addEventListener(name,event=>{if(tap?.id===event.pointerId)cancelInteraction();});
}
root.addEventListener('click',event=>{const target=event.target.closest('button');if(!target)return;if(event.detail>0){event.preventDefault();return;}activate(target);});
root.addEventListener('keydown',event=>{
  if(event.repeat&&['Enter',' '].includes(event.key)&&event.target.closest('button'))event.preventDefault();
  if(event.key==='Escape'&&game&&!won){activate(root.querySelector('[data-action="rotate"]'));}
  const dialog=root.querySelector('[role="dialog"]');
  if(dialog&&event.key==='Tab'){const buttons=[...dialog.querySelectorAll('button')],current=buttons.indexOf(document.activeElement);event.preventDefault();buttons[(current+(event.shiftKey?-1:1)+buttons.length)%buttons.length].focus();return;}
  if(!game||event.target.dataset.cell===undefined)return;
  const direction={ArrowUp:[-1,0],ArrowRight:[0,1],ArrowDown:[1,0],ArrowLeft:[0,-1]}[event.key];if(!direction)return;
  event.preventDefault();const index=Number(event.target.dataset.cell),cols=game.level.columns;
  const candidates=game.level.editable.map(cell=>{const dr=Math.floor(cell/cols)-Math.floor(index/cols),dc=cell%cols-index%cols;return {cell,forward:dr*direction[0]+dc*direction[1],side:Math.abs(dr*direction[1]-dc*direction[0])};}).filter(item=>item.forward>0).sort((a,b)=>(a.side*10+a.forward)-(b.side*10+b.forward));
  if(candidates.length)cells[candidates[0].cell].focus();
});
window.addEventListener('game-input-cancel',cancelInteraction);
window.addEventListener('pagehide',()=>{cancelTap();saveDraft();});window.addEventListener('resize',cancelTap);
showTitle();
