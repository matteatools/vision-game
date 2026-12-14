import {analyze,shape,Repair,hintFor,restoreMasks} from './repair-core.js?v=5';
import {COURSES,LEVELS,PRACTICE} from './repair-levels.js?v=5.1';
import {cellArt} from './repair-art.js?v=5';

const root=document.getElementById('root'), storage=window.GameStorage.local;
const STORAGE_KEY='beaver-waterworks-progress-v5', clock=window.GameLifecycle.clock;
const allLevels=[...LEVELS,...PRACTICE];
let saved=readProgress(), courseId='forest', game=null, practice=false, won=false;
let mode='rotate', selected=null, hint=null, water=null, cells=[], tap=null, resultTimer=null, soundContext=null;
let soundEnabled=saved.sound!==false;
function readProgress(){
  try {
    const raw=JSON.parse(storage.getItem(STORAGE_KEY)||'{}'),completed={},drafts={};
    const matchesRevision=level=>(raw?.revisions?.[level.id]??1)===(level.revision??1);
    for(const level of LEVELS)if(matchesRevision(level)&&raw?.completed?.[level.id]===true)completed[level.id]=true;
    for(const level of allLevels)if(matchesRevision(level)&&Array.isArray(raw?.drafts?.[level.id]))drafts[level.id]=restoreMasks(level,raw.drafts[level.id]);
    return {completed,drafts,revisions:currentRevisions(),sound:raw?.sound!==false};
  }catch{return {completed:{},drafts:{},revisions:currentRevisions(),sound:true};}
}
function currentRevisions(){return Object.fromEntries(allLevels.map(level=>[level.id,level.revision??1]));}
function save(){storage.setItem(STORAGE_KEY,JSON.stringify(saved));}
function saveDraft(){if(game&&!practice&&!won){saved.drafts[game.level.id]=[...game.masks];save();}}
function sound(kind){
  if(!soundEnabled)return;
  try{
    if(!soundContext&&window.GameLifecycle.AudioContext)soundContext=new window.GameLifecycle.AudioContext();
    if(!soundContext)return;
    if(soundContext.state==='suspended')soundContext.resume().catch(()=>{});
    const time=soundContext.currentTime;
    (kind==='success'?[523,659,784]:kind==='swap'?[330,440]:[430]).forEach((frequency,index)=>{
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
function changeScreen(markup){cancelTap();stopResult();game=null;hint=null;water=null;selected=null;cells=[];root.innerHTML=markup;window.scrollTo(0,0);}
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
      <div class="ww-levels">${LEVELS.filter(level=>level.course===courseId).map(level=>`<button type="button" data-level="${level.id}" class="ww-level${saved.completed[level.id]?' is-done':''}"><span class="ww-level-number">${level.number}</span><strong>${level.name}</strong><span class="ww-level-status">${saved.completed[level.id]?'✓ かんりょう':saved.drafts[level.id]?'つづきから →':level.canSwap?'まわす ＋ いれかえ':'まわして しゅうり'}</span></button>`).join('')}</div>
      <p class="ww-select-note">すきな こうじから あそべるよ。はじめてなら「もり」の 1 から。</p>
    </section><div class="ww-select-footer">${foreman()}<p>むきも、かたちも、よく みるんじゃ。<br>くちを あわせて、みずもれを なおそう！</p>${button('practice','れんしゅう','ww-secondary')}</div></main>`);
}
function startLevel(level,isPractice=false,fresh=false){
  saveDraft();
  const course=COURSES.find(item=>item.id===level.course);
  changeScreen(`<main class="game-screen ww-game" style="--accent:${course.color}" data-level="${level.id}">
    <header class="ww-game-header">${button('back','← もどる','ww-back')}<div><small>${isPractice?'れんしゅう':course.name+'の こうじ'}</small><strong>${level.number} / ${isPractice?PRACTICE.length:5}</strong></div>${button('sound',soundEnabled?'♪ おと':'♪ なし','ww-sound')}</header>
    <section class="ww-workspace"><div class="ww-board-column">
      <div class="ww-board-heading"><span class="ww-eyebrow">きょうの おしごと</span><h1>${level.name}</h1></div>
      <div class="ww-stats"><span id="ww-homes"></span><span>なおせる パイプ <strong>${level.editable.length}<small>こ</small></strong></span></div>
      <div class="ww-board-frame"><div id="ww-board" class="ww-board" role="group" aria-label="すいどうこうじの ばんめん" style="--columns:${level.columns};--rows:${level.rows}">${level.symbols.map((symbol,index)=>{
        const editable=level.editable.includes(index),tag=editable?'button':'div';
        return `<${tag} ${editable?'type="button"':'role="img"'} class="ww-cell${editable?' is-editable':' is-fixed'}${symbol==='S'?' is-source':symbol==='H'?' is-home':symbol==='#'?' is-obstacle':''}" data-cell="${index}"><span class="ww-art-slot"></span>${editable?'<span class="ww-repair-mark" aria-hidden="true">↻</span>':''}<span class="ww-cell-mark" aria-hidden="true"></span></${tag}>`;
      }).join('')}</div></div>
      <p class="ww-legend"><span class="ww-repair-key"></span>きいろい マスを しゅうり <span class="ww-fixed-key"></span>ほかは こてい</p>
    </div><aside class="ww-side"><div class="ww-foreman-note">${foreman()}<div><span class="ww-eyebrow">げんおやかた</span><p id="ww-message" role="status" aria-live="polite"></p></div></div>
      ${level.canSwap?`<div class="ww-modes" role="group" aria-label="パイプの そうさ">${button('rotate','↻ まわす')}${button('swap','⇄ いれかえ')}</div><p id="ww-mode-note" class="ww-mode-note"></p>`:'<div class="ww-turn-note">↻ きいろい パイプを おして まわす</div>'}
      <div class="ww-instructions"><p><strong>くちと くちを あわせよう</strong><span>むきが ちがうと みずが もれるよ</span></p><p><strong>みんなの おうちへ</strong><span>みずもれ ゼロで こうじ かんりょう</span></p></div>
      <div class="ww-tools">${button('undo','<span aria-hidden="true">↶</span>ひとつ もどす')}${button('hint','<span aria-hidden="true">☀</span>ヒント')}${button('reset','<span aria-hidden="true">⟲</span>やりなおす')}</div>
      ${button('water','<span aria-hidden="true">💧</span>みずを ながす','ww-water')}
    </aside></section></main>`);
  game=new Repair(level,fresh||isPractice?undefined:saved.drafts[level.id]);practice=isPractice;won=false;mode='rotate';
  cells=[...root.querySelectorAll('[data-cell]')];
  root.querySelector('[data-action="sound"]').setAttribute('aria-pressed',String(soundEnabled));
  updateBoard();
  say(level.guide||(level.canSwap?'かたちが あわない ときは「いれかえ」。ふたつを おして こうかんじゃ。':'きいろい パイプを おして まわそう。くちの むきを よく みるんじゃ。'));
}
function say(message,mood='normal'){
  const element=root.querySelector('#ww-message');if(element)element.textContent=message;
  const face=root.querySelector('.ww-foreman-note .foreman');if(face)face.className=`foreman foreman-${mood}`;
}
function updateBoard(){
  if(!game)return;
  const {level,masks}=game,labels={straight:'まっすぐ',elbow:'まがり',tee:'わかれみち'},directions=['うえ','みぎ','した','ひだり'];
  cells.forEach((cell,index)=>{
    const symbol=level.symbols[index],wet=water?.wet.has(index)||false,leaks=water?.leaks.filter(leak=>leak.cell===index).map(leak=>leak.direction)||[];
    const signature=`${masks[index]}|${wet}|${leaks}`;
    if(cell.dataset.render!==signature){cell.dataset.render=signature;cell.querySelector('.ww-art-slot').innerHTML=cellArt(symbol,masks[index],{wet,leaks,course:level.course});}
    cell.dataset.mask=masks[index];cell.classList.toggle('is-wet',wet);cell.classList.toggle('is-selected',selected===index);
    cell.classList.toggle('is-hint',hint?.cells?.includes(index)||false);cell.classList.toggle('is-leaking',!!leaks.length);
    cell.querySelector('.ww-cell-mark').textContent=selected===index?'1':hint?.cells?.includes(index)?'?':'';
    let name=symbol==='S'?'じゃぐち':symbol==='H'?`おうち${wet?'、みずが とどいた':''}`:symbol==='#'?'しょうがいぶつ':masks[index]?`${labels[shape(masks[index])]}の パイプ`:'じめん';
    if(masks[index])name+=`。くちは ${directions.filter((_,d)=>masks[index]&(1<<d)).join('と')}`;
    if(level.editable.includes(index)){name+=mode==='rotate'?'。おすと みぎに まわす':'。おすと いれかえる ぶひんを えらぶ';cell.setAttribute('aria-pressed',String(selected===index));}
    else if(masks[index])name+='。こてい';
    cell.setAttribute('aria-label',`${Math.floor(index/level.columns)+1}だん ${index%level.columns+1}れつ、${name}`);
  });
  root.querySelector('#ww-homes').innerHTML=`おうち <strong>${water?water.reached.length:'—'}<small> / ${level.homes.length}</small></strong>`;
  root.querySelector('[data-action="undo"]').disabled=!game.history.length;
  root.querySelector('[data-action="reset"]').disabled=game.masks.every((mask,i)=>mask===level.initial[i]);
  for(const action of ['rotate','swap'])root.querySelector(`[data-action="${action}"]`)?.setAttribute('aria-pressed',String(mode===action));
  const note=root.querySelector('#ww-mode-note');if(note)note.textContent=mode==='rotate'?'パイプを おすと、みぎに 90ど まわるよ':selected===null?'いれかえる パイプを ふたつ おそう':'つぎに いれかえる パイプを おそう';
}
function edited(message,kind='turn'){stopResult();water=null;hint=null;selected=null;sound(kind);saveDraft();updateBoard();say(message);}
function useCell(index){
  if(!game||won||!game.level.editable.includes(index))return;
  if(mode==='rotate'){if(game.turn(index))edited('くちが むきあっているか、たしかめよう。');}
  else if(selected===null){selected=index;hint=null;updateBoard();say('もう ひとつの パイプを おすと、いれかわるぞい。');}
  else if(selected===index){selected=null;updateBoard();say('えらびなおせるぞい。ふたつの かたちを よく みよう。');}
  else if(game.swap(selected,index))edited('ぶひんを いれかえたぞい。むきも たしかめよう。','swap');
}
function showHint(){
  selected=null;hint=hintFor(game.level,game.masks);updateBoard();
  if(hint.type==='ready')say('つながっているようじゃ。「みずを ながす」で たしかめよう。');
  else if(hint.type==='swap')say('「?」の ふたつは、かたちを いれかえると よさそうじゃ。');
  else if(hint.type==='rotate')say('「?」の パイプの むきを かんがえてみよう。となりの くちは どこかな？');
  else say('じゃぐちから、くちの むきを ひとつずつ たしかめよう。');
}
function testWater(){
  stopResult();selected=null;hint=null;water=analyze(game.level,game.masks);updateBoard();
  if(!water.complete){say(water.leaks.length?'「!」の ところで みずもれじゃ。くちの むきや かたちを なおそう。':`あと ${game.level.homes.length-water.reached.length}けん。おうちの いりぐちまで つなごう。`,'worried');return;}
  say('みずもれ なし！ みんなの おうちへ とどいたぞい。','success');
  resultTimer=clock.setTimeout(()=>{resultTimer=null;showResult();},650);
}
function showResult(){
  if(!game||won||!water?.complete)return;
  won=true;const level=game.level;
  if(!practice){saved.completed[level.id]=true;delete saved.drafts[level.id];save();}sound('success');
  const last=practice?level.number===PRACTICE.length:LEVELS.indexOf(level)===LEVELS.length-1;
  const overlay=document.createElement('div');overlay.className='result-overlay ww-result';overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-labelledby','ww-result-title');
  overlay.innerHTML=`<section class="ww-result-card">${foreman('success',true)}<p class="ww-eyebrow">${practice?`${level.number}つめ できた！`:'こうじ かんりょう！'}</p><h2 id="ww-result-title">みずが とどいた！</h2><p>みずもれ ゼロ。いい しごとじゃ！</p><div class="ww-result-count"><span>とどいた おうち <strong>${level.homes.length}けん</strong></span><span>なおした パイプ <strong>${level.editable.length}かしょ</strong></span></div>${button('next',practice&&last?'ほんばんへ':last?'こうじを えらぶ':'つぎの こうじへ','ww-primary')}${button('retry','もういちど あそぶ','ww-secondary')}${button(practice?'title':'select',practice?'タイトルへ':'こうじを えらぶ','ww-text-button')}</section>`;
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
  if(action==='rotate'||action==='swap'){mode=action;selected=null;hint=null;updateBoard();return;}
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
// compatibility clicks and additional fingers cannot turn or exchange a pipe.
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
root.addEventListener('pointercancel',event=>{if(tap?.id===event.pointerId)cancelTap();});
root.addEventListener('lostpointercapture',event=>{if(tap?.id===event.pointerId)cancelTap();});
root.addEventListener('click',event=>{const target=event.target.closest('button');if(!target)return;if(event.detail>0){event.preventDefault();return;}activate(target);});
root.addEventListener('keydown',event=>{
  if(event.repeat&&['Enter',' '].includes(event.key)&&event.target.closest('button'))event.preventDefault();
  if(event.key==='Escape'&&selected!==null){selected=null;updateBoard();}
  const dialog=root.querySelector('[role="dialog"]');
  if(dialog&&event.key==='Tab'){const buttons=[...dialog.querySelectorAll('button')],current=buttons.indexOf(document.activeElement);event.preventDefault();buttons[(current+(event.shiftKey?-1:1)+buttons.length)%buttons.length].focus();return;}
  if(!game||event.target.dataset.cell===undefined)return;
  const direction={ArrowUp:[-1,0],ArrowRight:[0,1],ArrowDown:[1,0],ArrowLeft:[0,-1]}[event.key];if(!direction)return;
  event.preventDefault();const index=Number(event.target.dataset.cell),cols=game.level.columns;
  const candidates=game.level.editable.map(cell=>{const dr=Math.floor(cell/cols)-Math.floor(index/cols),dc=cell%cols-index%cols;return {cell,forward:dr*direction[0]+dc*direction[1],side:Math.abs(dr*direction[1]-dc*direction[0])};}).filter(item=>item.forward>0).sort((a,b)=>(a.side*10+a.forward)-(b.side*10+b.forward));
  if(candidates.length)cells[candidates[0].cell].focus();
});
window.addEventListener('game-input-cancel',()=>{cancelTap();selected=null;updateBoard();});
window.addEventListener('pagehide',()=>{cancelTap();saveDraft();});window.addEventListener('resize',cancelTap);
showTitle();
