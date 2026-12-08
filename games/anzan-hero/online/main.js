import {initializeApp} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js';
import {getAuth,setPersistence,browserSessionPersistence,signInAnonymously} from 'https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js';
import {getDatabase,ref,child,get,set,update,onValue,onDisconnect,serverTimestamp,increment} from '../../../assets/online-firebase.js?v=6232b62f13cb';
import {maximumHP,power,reply,deltas,outcome,ownStats,roomStage} from './model.js?v=65e3a5e9a360';
import {createAttackFeed} from './attack-feed.js?v=a42ebddd2778';
const $=id=>document.getElementById(id),M=window.MathBattle,G=window.GameModel;
const SAVE='monster-math-progress-v1',SESSION='anzan-coop-session';
const music=new Audio(),voices=new Set();music.loop=true;music.preload='none';music.volume=.12;let musicTrack='',scene='entry';
function syncMusic(){const next=scene==='battle'?'sounds/bgm/battle.mp3':scene==='lobby'?'sounds/bgm/base.mp3':'';if(next!==musicTrack){music.pause();musicTrack=next;if(next)music.src=next;}if(!sound||document.hidden||!next||held(session?.pub)){music.pause();return;}if(music.paused)music.play().catch(()=>{});}
function stopVoices(){voices.forEach(voice=>voice.pause());voices.clear();}
function playVoice(effect){
 if(!sound||document.hidden)return;
 if(voices.size>=6){const oldest=voices.values().next().value;oldest.pause();voices.delete(oldest);}
 const voice=new Audio('sounds/hero/'+(effect.sound||'hero-punch')+'.wav');voice.preload='none';voice.volume=.35/Math.sqrt(voices.size+1);voices.add(voice);
 const done=()=>voices.delete(voice);voice.addEventListener('ended',done,{once:true});voice.addEventListener('error',done,{once:true});voice.play().catch(done);
}

let client,session,entering=false,sound=false,input='',painted='',pending=false,advancing=false,settingsBusy=false,pauseBusy=false,lobbyError='';
const attackFeed=createAttackFeed({arena:$('sprite').parentElement,target:$('sprite'),team:$('team'),names:$('attackNames'),effects:G.effects,fallback:G.baseEffect,playSound:playVoice,stopSound:stopVoices});
let profile;try{profile=G.cleanProgress(JSON.parse(GameStorage.local.getItem(SAVE)||'null'));}catch{profile=G.cleanProgress(null);}
const say=t=>{$('notice').textContent=t;};
const now=()=>Date.now()+(session?.offset||0);
const held=p=>Math.min(...[p?.hold,p?.away].filter(n=>n>0),Infinity)===Infinity?0:Math.min(...[p.hold,p.away].filter(n=>n>0));
const latest=b=>Math.max(0,...Object.keys(b?.rounds||{}).map(Number));
const pauseDelay=r=>r?.resume?r.resume.before+r.resume.at-r.resume.from:0;
const begins=r=>r.start+(r.number===1?3000:0)+pauseDelay(r);
const ends=r=>begins(r)+10000;
function show(id){if(scene==='battle'&&id!=='battle')attackFeed.reset();scene=id;syncMusic();for(const name of ['entry','lobby','battle','result'])$(name).hidden=name!==id;}
function loadProfile(){try{profile=G.cleanProgress(JSON.parse(GameStorage.local.getItem(SAVE)||'null'));}catch{profile=G.cleanProgress(null);}}
function fillSelect(el,items){el.replaceChildren(...items.map(([v,t])=>new Option(t,v)));}
fillSelect($('course'),M.courses.map(c=>[c.id,c.name]));$('course').value=M.courses[0].id;
fillSelect($('enemy'),G.enemies.map((e,i)=>[i,(i<10?'ステージ ':'うらステージ ')+(i%10+1)+'：'+e.name]));

function equipment(){loadProfile();fillSelect($('hero'),G.heroRoster(profile).filter(h=>h.joined).map(h=>[h.id,h.name]));$('equipment').replaceChildren();for(let i=0;i<3;i++){const label=document.createElement('label');label.textContent=G.SLOT_LABELS[i];const select=document.createElement('select');select.id='equip'+i;fillSelect(select,G.ownedEffects(profile).filter(e=>e.slot===i).map(e=>[e.id,G.effectLabel(e)]));select.value=profile.collection.equippedEffectIds[i];select.onchange=unready;label.append(select);$('equipment').append(label);}}
function player(uid,token){return {uid,nick:$('nickname').value.trim().slice(0,8)||'ヒーロー',hero:$('hero').value,e0:$('equip0').value,e1:$('equip1').value,e2:$('equip2').value,ready:false};}
function config(){return {course:$('course').value,mode:$('mode').value,enemy:Number($('enemy').value)};}
function current(){const s=session,b=s?.pub?.battles?.[s.pub.active];return {s,b,r:b?.rounds?.[latest(b)],bid:s?.pub?.active};}
function isHost(){return session?.pub?.host===session?.uid;}
function busyBattle(){const {b}=current();return !!b&&!b.end;}
async function initialize(){const response=await fetch('../firebase-room-test/firebase-config.json');if(!response.ok)throw Error('通信設定を読めません。');const app=initializeApp(await response.json(),'anzan-coop'),auth=getAuth(app);await setPersistence(auth,browserSessionPersistence);await auth.authStateReady();const user=auth.currentUser||(await signInAnonymously(auth)).user;return {db:getDatabase(app),uid:user.uid};}
async function enter(create,resume){if(entering||session)return;let code=resume?.code||$('code').value.normalize('NFKC').trim();if(!create&&!/^\d{4}$/.test(code)){say('4けたの番号を入れてね。');return;}GameOnline.begin();entering=true;$('create').disabled=true;say('接続しています…');let s;
 try{client??=GameOnline.track(initialize).catch(e=>{client=null;throw e;});const {db,uid}=await client;let seat=resume?.seat,token=resume?.token||crypto.randomUUID(),room;
 if(create){for(let i=0;i<16;i++){code=String(crypto.getRandomValues(new Uint32Array(1))[0]%10000).padStart(4,'0');room=ref(db,'heroRooms/'+code);try{await set(room,{public:{host:uid,created:serverTimestamp(),config:config(),hold:0,away:0,players:{0:player(uid,token)}},private:{[uid]:{token}}});seat=0;break;}catch(e){if(!/permission/i.test(e.code))throw e;}}if(seat==null)throw Error('部屋を作れませんでした。');}
 else{room=ref(db,'heroRooms/'+code);if(!resume){const pub=(await get(child(room,'public'))).val();if(!pub||pub.created+7200000<now())throw Error('部屋がありません。番号を確認してね。');for(let i=0;i<6;i++){if(pub.players?.[i])continue;try{await update(room,{['public/players/'+i]:player(uid,token),['private/'+uid+'/token']:token});seat=i;break;}catch(e){if(!/permission/i.test(e.code))throw e;}}if(seat==null)throw Error('この部屋は6人でいっぱいです。');}}
 const pub=(await get(child(room,'public'))).val();if(pub?.players?.[seat]?.uid!==uid||(await get(child(room,'private/'+uid+'/token'))).val()!==token)throw Error('同じ席に戻れません。新しい部屋へ入り直してね。');
 GameOnline.watchRoom(()=>get(child(room,'public')));s=session={db,room,uid,seat,token,code,pub,own:{},offset:0,connected:false,stops:[],disconnect:null};GameStorage.session.setItem(SESSION,JSON.stringify({code,seat,token}));$('roomCode').textContent=code;
 s.stops.push(onValue(ref(db,'.info/serverTimeOffset'),snap=>s.offset=snap.val()||0));
 s.stops.push(onValue(child(room,'public'),snap=>{if(session!==s)return;s.pub=snap.val();if(!s.pub){s.connected=false;GameOnline.fail({status:404});say('部屋が終了しました。');return;}render();},e=>say('部屋の通信を確認してね。'+e.code)));
 s.stops.push(onValue(child(room,'private/'+uid),snap=>{if(session!==s)return;s.own=snap.val()||{};rewards();render();},e=>say('個人記録の通信を確認してね。'+e.code)));
 s.stops.push(onValue(ref(db,'.info/connected'),async snap=>{s.connected=false;if(!snap.val()||session!==s)return;try{const dc=onDisconnect(child(room,'public/online/'+uid));await dc.set(false);s.disconnect=dc;if(pub.host===uid){s.hostDisconnect=onDisconnect(child(room,'public/away'));await s.hostDisconnect.set(serverTimestamp());}await set(child(room,'public/online/'+uid),true);if(session===s){s.connected=true;render();}}catch(e){say('接続確認に失敗しました。'+e.code);}}));
 if(pub.host===uid)for(const key of ['course','mode','enemy'])$(key).value=pub.config[key]; $('hero').value=pub.players[seat].hero;$('nickname').value=pub.players[seat].nick;for(let i=0;i<3;i++)$('equip'+i).value=pub.players[seat]['e'+i];painted='';attackFeed.reset();s.timer=setInterval(render,100);render();
 }catch(e){if(s)close(s);else GameOnline.end();say(e.message);if(resume)GameStorage.session.removeItem(SESSION);}finally{entering=false;$('create').disabled=false;}}
function close(s){GameOnline.end();clearInterval(s.timer);s.stops.forEach(f=>f());/* Keep server disconnect notices until this page leaves. */if(session===s){session=null;attackFeed.reset();}}
function memberNode(p,ready=false){const node=document.createElement('div');node.className='member'+(ready?' ready':'');node.dataset.uid=p.uid;const img=document.createElement('img');img.src=(G.heroes.find(h=>h.id===p.hero)||G.heroes[0]).image;img.alt='';const name=document.createElement('span');name.textContent=p.nick;node.append(img,name);return node;}
let rosterKey='';function roster(){const s=session,key=JSON.stringify([s.pub.players,s.pub.config,s.pub.online]);if(key===rosterKey)return;rosterKey=key;$('roster').replaceChildren(...Object.values(s.pub.players||{}).map(p=>{const node=memberNode(p,p.ready);const label=document.createElement('span');label.textContent=s.pub.online?.[p.uid]===false?'接続待ち':p.ready?'じゅんび OK':'じゅんび中';node.append(label);return node;}));}
function startBlockReason(){
 const s=session;if(!s?.connected)return 'せつぞくを かくにんしています…';
 if(busyBattle())return 'つぎの バトルから さんかできるよ。';
 if(settingsBusy)return '設定を かえています…';
 if(advancing)return 'バトルを はじめています…';
 if(Object.values(s.pub.players||{}).filter(p=>p.ready).length<2)return '2にん いじょう「じゅんび OK」にしてね。';
 if(isHost()&&!s.pub.players?.[s.seat]?.ready)return 'じぶんも「じゅんび OK」にしてね。';
 return '';
}
function renderLobby(){
 const s=session,host=isHost(),stage=s.pub.config.enemy;
 show('lobby');roster();$('settings').hidden=!host;$('start').hidden=!host;
 for(const key of ['course','mode','enemy']){if(!settingsBusy)$(key).value=s.pub.config[key];$(key).disabled=settingsBusy||advancing||busyBattle();}
 $('lobbyCourse').textContent=M.courses.find(c=>c.id===s.pub.config.course)?.name||'';
 $('lobbyCourse').textContent+=' ／ '+(s.pub.config.mode==='vision'?'ビジョン':'通常');
 $('roomStage').textContent=(stage<10?'ステージ ':'うらステージ ')+(stage%10+1)+' / 10';
 $('lobbyEnemy').textContent=G.enemies[stage].name;
 $('lobbyEnemyArt').hidden=false;
 {const src=enemyImage(stage,1,1);if($('lobbyEnemyArt').getAttribute('src')!==src)$('lobbyEnemyArt').src=src;}
 const reason=startBlockReason();$('start').disabled=!!reason;$('start').textContent='みんなで スタート';
 $('ready').disabled=!s.connected||busyBattle()||advancing;
 $('ready').textContent=s.pub.players?.[s.seat]?.ready?'じゅんびを とりけす':'じゅんび OK';
 $('waiting').textContent=lobbyError||reason||(host?'じゅんび OK！ スタートできるよ。':'へやを つくった ひとの スタートを まってね。');
 say(s.connected?'部屋番号 '+s.code+'：最大6人で協力！':'せつぞくを かくにんしています…');
}
function render(){const {s,b,r,bid}=current();if(!s?.pub)return;roster();const ownPlayer=s.pub.players?.[s.seat];if(!ownPlayer){say('席が終了しました。入り直してね。');return;}
 const participating=b?.members?.[s.seat]?.uid===s.uid;
 if(!b||!participating){renderLobby();return;}
 if(b.end){showResult(b,bid);return;}if(!r)return;show('battle');$('hostControls').hidden=!isHost();const hold=held(s.pub),time=hold||now(),start=begins(r),deadline=ends(r),mine=s.own[bid]?.[r.number],prev=b.rounds[r.number-1]?.outcome,shields=Math.max(0,(prev?.shields??5)-r.stats.wrong),hp=r.outcome?.hp??Math.max(0,(prev?.hp??b.maxHP)-r.stats.damage);
 $('round').textContent=r.number+' / 15問';$('shield').textContent='🛡 '+shields+' / 5';$('answered').textContent='せいかい '+r.stats.correct+' / '+b.n+'人';$('timer').textContent=hold?'いったん停止':time<start?'あと '+Math.ceil((start-time)/1000)+'秒で開始':r.outcome?'みんなの こうげき！':'あと '+Math.max(0,Math.ceil((deadline-time)/1000))+'秒';$('pause').textContent=hold?'つづける':'いったん とめる';$('hp').max=b.maxHP;$('hp').value=hp;$('hpText').textContent=hp+' / '+b.maxHP;$('enemyName').textContent=G.enemies[b.enemy].name;
 const key=bid+':'+r.number;if(painted!==key){painted=key;input='';$('digits').textContent='';$('equation').textContent=r.question.a+' '+r.question.symbol+' '+r.question.b+' = ?';drawAnswers(b,r);$('team').style.setProperty('--team-size',b.n);$('team').replaceChildren(...Object.values(b.members).map(p=>{const node=memberNode(p),mark=document.createElement('small');mark.className='team-answer';node.append(mark);return node;}));$('sprite').replaceChildren(Object.assign(document.createElement('img'),{src:enemyImage(b.enemy,hp,b.maxHP),alt:G.enemies[b.enemy].name}));$('attackNames').textContent='';}
 const locked=!s.connected||!!hold||!!r.outcome||time<start||time>=deadline||!!mine?.correct||pending||pauseBusy||(isHost()&&advancing);document.querySelectorAll('#answers button').forEach(button=>button.disabled=locked);
 $('combo').textContent=mine?.combo>=2?mine.combo+'コンボ！':'';$('feedback').textContent=!s.connected?'通信を確認しています…':hold?'進行役の「つづける」を待っています。':pending?'答えを送っています…':mine?.correct?'せいかい！ みんなを まっているよ':r.outcome?'みんなの こうげき！':mine?.wrong?'もういちど！ この問題で盾はもう減らないよ。':b.mode==='vision'?'まるい答えをタップ！':b.course==='multiply'?'1けたは すうじ → OK。2けたは そのまま！':'答えをタップ！';
 const image=$('sprite').querySelector('img'),source=enemyImage(b.enemy,hp,b.maxHP);if(image&&image.getAttribute('src')!==source)image.src=source;
 attackFeed.sync({key,attacks:r.attacks,members:b.members,blocked:!!hold||!s.connected});
 if(isHost()&&s.connected&&!hold&&!advancing&&!pending&&!pauseBusy){if(!r.outcome&&(time>=deadline||r.stats.correct===b.n))settle(b,r,bid);else if(r.outcome&&time>=r.outcome.closed+2000){if(r.outcome.result)finish(b,r,bid);else nextRound(b,r,bid);}}
 rewards();}
function enemyImage(index,hp,max){const e=G.enemies[index];return e.powered?e.file+'-awaken-'+(hp<=0?'defeat':hp/max<=.2?3:hp/max<=.4?2:1)+'.webp':e.file+'-'+M.stage(hp,max)+'.webp';}
function drawAnswers(b,r){const field=$('answers');field.className=b.mode==='vision'?'vision':'';const values=b.mode==='vision'?Object.values(r.question.choices):b.course==='multiply'?[1,2,3,4,5,6,7,8,9,'けす',0,'OK']:M.answerValues(b.course);field.replaceChildren(...values.map((value,i)=>{const button=document.createElement('button');button.type='button';button.textContent=value;button.dataset.value=value;if(value==='OK'){button.className='submit';button.setAttribute('aria-label','OK。こたえを きめる');}button.style.setProperty('--tilt',((i%3)-1)*6+'deg');button.onclick=()=>choose(value,b.id+':'+r.number);return button;}));}
async function choose(value,expected){const {s,b,r,bid}=current();if(!r||expected!==bid+':'+r.number)return;if(pending||pauseBusy||(isHost()&&advancing)||!s?.connected||held(s.pub)||r.outcome||now()<begins(r)||now()>=ends(r))return;let v=Number(value);if(b.course==='multiply'&&b.mode!=='vision'){if(value==='けす'){input='';$('digits').textContent='';return;}if(value==='OK'){if(!input)return;}else{if(!/^\d$/.test(String(value)))return;input+=value;$('digits').textContent=input.padEnd(2,'_');if(input.length<2)return;}v=Number(input);input='';$('digits').textContent=String(v);}const old=s.own[bid]?.[r.number],prior=s.own[bid]?.[r.number-1];if(old?.correct)return;const data=reply(old,prior,r.question,v,now(),begins(r),crypto.randomUUID());const changes=deltas(old,data),base='public/battles/'+bid+'/rounds/'+r.number,path='private/'+s.uid+'/'+bid+'/'+r.number;delete data.ms;data.base=begins(r);data.at=serverTimestamp();pending=true;render();const patch={[path]:data};for(const [key,amount]of Object.entries(changes))patch[base+'/stats/'+key]=increment(amount);if(data.correct){const slot=data.combo===10?2:data.combo===5?1:0;patch[base+'/attacks/'+s.uid]={effect:b.members[s.seat]['e'+slot],slot};}
 try{await update(s.room,patch);}catch(e){say(/permission/i.test(e.code)?'締切・回答の状態を確認しています。':'送信できませんでした。もう一度押してね。');}finally{pending=false;render();}}
async function unready(){if(!session||busyBattle())return;const p=player(session.uid,session.token);try{await set(child(session.room,'public/players/'+session.seat),p);}catch(e){say('変更できませんでした。'+e.code);}}
async function settings(){
 if(!session||!isHost()||busyBattle()||settingsBusy||advancing)return;
 const s=session,c=config();settingsBusy=true;lobbyError='';render();
 try{await set(child(s.room,'public/config'),c);}catch(e){lobbyError='設定を かえられませんでした。もういちど ためしてね。';}
 finally{settingsBusy=false;if(session===s)render();}
}
async function startBattle(){
 const s=session;if(!s||!isHost()||startBlockReason())return;
 const members=Object.fromEntries(Object.entries(s.pub.players).filter(([,p])=>p.ready)),n=Object.keys(members).length;
 const c=config(),id=crypto.randomUUID(),pool=M.shuffle(M.stagePool(c.course,c.enemy)),questions={};
 for(let i=1;i<=15;i++){const q=pool[(i-1)%pool.length];questions[i]={...q,choices:M.visionChoices(c.course,q.answer)};}
 advancing=true;lobbyError='';render();
 try{
  // Save the host-selected stage and mode before starting.
  await set(child(s.room,'public/config'),c);
  if(session!==s||busyBattle()||!s.connected)return;
  const battle={id,...c,n,maxHP:maximumHP(n),members,questions,rounds:{1:{number:1,start:serverTimestamp(),question:questions[1],stats:{correct:0,wrong:0,damage:0}}}};
  await update(s.room,{'public/active':id,['public/battles/'+id]:battle,'public/hold':0,'public/away':0});
 }catch(e){lobbyError='はじめられませんでした。もういちど スタートしてね。';}
 finally{advancing=false;if(session===s)render();}
}
async function settle(b,r,bid){advancing=true;const previous=b.rounds[r.number-1]?.outcome,o=outcome(r.stats,b.n,previous?.hp??b.maxHP,previous?.shields??5,r.number,now());o.closed=serverTimestamp();delete o.nextAt;try{await set(child(session.room,'public/battles/'+bid+'/rounds/'+r.number+'/outcome'),o);}catch(e){if(!/permission/i.test(e.code))say('集計を再確認しています。');}finally{advancing=false;}}
async function nextRound(b,r,bid){if(r.number>=15)return;advancing=true;const number=r.number+1;try{await set(child(session.room,'public/battles/'+bid+'/rounds/'+number),{number,start:serverTimestamp(),question:b.questions[number],stats:{correct:0,wrong:0,damage:0}});}catch(e){if(!/permission/i.test(e.code))say('次の問題の通信を確認しています。');}finally{advancing=false;}}
async function finish(b,r,bid){advancing=true;try{await set(child(session.room,'public/battles/'+bid+'/end'),{result:r.outcome.result,round:r.number,at:serverTimestamp()});}catch(e){if(!/permission/i.test(e.code))say('結果を確認しています。');}finally{advancing=false;}}
async function pause(){const {s,b,r,bid}=current();if(!s||!isHost()||pauseBusy||pending)return;pauseBusy=true;render();try{if(!held(s.pub))await set(child(s.room,'public/hold'),serverTimestamp());else{const patch={'public/hold':0,'public/away':0};if(r&&!r.outcome)patch['public/battles/'+bid+'/rounds/'+r.number+'/resume']={at:serverTimestamp(),from:held(s.pub),before:pauseDelay(r)};await update(s.room,patch);}}catch(e){say('停止状態の更新に失敗しました。'+e.code);}finally{pauseBusy=false;render();}}
async function abort(){const {s,b,r,bid}=current();if(!s||!isHost()||!b||b.end)return;try{await set(child(s.room,'public/battles/'+bid+'/end'),{result:'abort',round:r?.number||1,at:serverTimestamp()});}catch(e){say('中断できませんでした。'+e.code);}}
function rewards(){const s=session;if(!s)return;for(const [id,b]of Object.entries(s.pub.battles||{})){if(b.end?.result!=='win'||!Object.values(b.members).some(p=>p.uid===s.uid))continue;const stats=ownStats(s.own[id]);if(stats.correct<1||stats.answered<Math.ceil(b.end.round/2))continue;try{loadProfile();const event='coop-'+s.code+'-'+id+'-'+s.uid;const next=G.awardCoopVictory(profile,event);if(next.reward){GameStorage.local.setItem(SAVE,JSON.stringify(next.progress));profile=next.progress;}}catch{say('報酬を保存できません。ブラウザの保存設定を確認してね。');}}}
function showResult(b,bid){show('result');rewards();const st=ownStats(session.own[bid]),eligible=b.end.result==='win'&&st.correct>0&&st.answered>=Math.ceil(b.end.round/2);$('resultTitle').textContent=({win:'みんなの かち！',loss:'シールドが なくなった！',limit:'15問 おつかれさま！',abort:'バトルを中断しました'})[b.end.result];const rounds=Object.values(b.rounds);$('teamResult').textContent='合計こうげき '+rounds.reduce((s,r)=>s+(r.outcome?.damage||0),0)+' ／ 全員初回せいかい '+rounds.filter(r=>r.outcome?.all).length+'回';$('myResult').textContent='あなた：'+st.correct+'問せいかい ／ 正答率 '+(st.attempts?Math.round(st.correct/st.attempts*100)+'%':'—')+' ／ 平均 '+(st.average==null?'—':st.average.toFixed(1)+'秒')+' ／ 最大 '+st.maxCombo+'コンボ';$('reward').textContent=eligible?'勝利のごほうび：10パワー（同じバトルは1回だけ）':'今回のパワー報酬はありません。';const complete=roomStage(session.pub.battles,G.enemies.length)===G.enemies.length;if(complete)$('resultTitle').textContent='おもて・うら ぜんぶ クリア！';$('again').textContent=complete?'へやに もどる':isHost()?(b.end.result==='win'?'つぎの あいてへ':'もういちど じゅんび'):'じゅんび画面へ';}
async function leave(){if(entering||(session&&!GameOnline.state.connected))return GameOnline.exit();const s=session;if(!s){location.href=new URL('../',location.href).href;return;}if(isHost()&&busyBattle())await abort();try{await set(child(s.room,'public/online/'+s.uid),false);if(!isHost()&&!busyBattle())await set(child(s.room,'public/players/'+s.seat),null);else await set(child(s.room,'public/players/'+s.seat+'/ready'),false);}catch{}close(s);GameStorage.session.removeItem(SESSION);location.href=new URL('../',location.href).href;}
$('create').onclick=()=>enter(true);$('joinForm').onsubmit=e=>{e.preventDefault();enter(false);};$('ready').onclick=async()=>{const s=session;if(!s)return;try{const p=player(s.uid,s.token);p.ready=!s.pub.players[s.seat].ready;await set(child(s.room,'public/players/'+s.seat),p);}catch(e){say('準備を送れませんでした。'+e.code);}};$('start').onclick=startBattle;$('pause').onclick=pause;$('abort').onclick=abort;$('exit').onclick=leave;
$('again').onclick=async()=>{const {s,b}=current();if(!s||settingsBusy)return;lobbyError='';if(isHost()&&b?.end?.result==='win'&&s.pub.config.enemy===b.enemy&&b.enemy<G.enemies.length-1){settingsBusy=true;$('again').disabled=true;try{await set(child(s.room,'public/config'),{...s.pub.config,enemy:b.enemy+1});}catch{lobbyError='次のステージを選び直してね。';}finally{settingsBusy=false;$('again').disabled=false;}}if(session===s){s.showLobby=true;render();}};
// A finished battle remains readable for reconnects and reward recovery. The
// local lobby preference only changes the screen, never the recorded result.
const baseRender=render;render=function(){const {s,b}=current();if(s?.showLobby&&b?.end){renderLobby();return;}if(s&&!b?.end)s.showLobby=false;baseRender();};
for(const key of ['course','mode','enemy'])$(key).onchange=settings;$('hero').onchange=unready;$('nickname').onchange=unready;
$('sound').onclick=()=>{sound=!sound;$('sound').textContent=sound?'おと ON':'おと OFF';if(!sound)stopVoices();syncMusic();};document.addEventListener('visibilitychange',()=>{if(document.hidden)stopVoices();syncMusic();});
function invite(){const url=new URL(location.href);url.search='';url.searchParams.set('room',session.code);return url.href;}$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(invite());say('参加リンクをコピーしました。');}catch{say(invite());}};$('qrButton').onclick=async()=>{try{const {default:qr}=await import('./qr.js?v=e4afaa06e2d3');$('qr').replaceChildren();const canvas=document.createElement('canvas');await qr.toCanvas(canvas,invite(),{width:240,margin:2});$('qr').append(canvas);$('qr').hidden=!$('qr').hidden;}catch{say('QRを表示できません。番号か参加リンクで入ってね。');}};
equipment();const roomParam=new URL(location.href).searchParams.get('room');if(/^\d{4}$/.test(roomParam))$('code').value=roomParam;const saved=GameStorage.session.readRoomSession(SESSION,6);if(saved)enter(false,saved);
