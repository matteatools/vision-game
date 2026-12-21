const D=GameData, {Game,Week,Rush,sum,changeBreakdown,changeCount,recordKey}=GameEngine, app=document.querySelector('#app');
let game=null,screen='title',previous='map',notice='',returnMode=false,sound=false,audioCtx;
let receipt=null,renderedScreen=null,shrineReceipt=null,returnFrom='map';
const N=GameNavigation;
const lifecycle = window.GameLifecycle;
const clock = lifecycle?.clock ?? window;
lifecycle?.configure({
 isActive: () => ['map', 'shop', 'checkout', 'receipt', 'bag', 'shrine', 'return-confirm'].includes(screen),
 cancelInput: stopSounds
});
let week=null,paymentMode='cash';
try{sound=localStorage.getItem('otsukai-quest-sound')==='on';}catch{}
let albumFrom='title',collection={};
try{collection=GameRewards.clean(JSON.parse(localStorage.getItem(GameRewards.key)||'{}'));}catch{}
const rarityNames={normal:'いつもの',rare:'レア',special:'とくべつレア'};
const pig=(mother=false)=>`<span class="character ${mother?'mother-art':'po-art'}" role="img" aria-label="${mother?'おかあさん':'こぶたの ポーくん'}"><img class="character-idle" src="assets/characters/${mother?'mother':'po-idle'}.webp" width="240" height="288" alt=""></span>`;

function stampView(s,count=1){return `<div class="stamp ${s.rarity}"><span>${s.icon}</span><b>${s.name}</b><small>${rarityNames[s.rarity]}${count>1?` · ${count}こ`:''}</small></div>`;}
function exactPraiseView(){
 if(game.mode!=='cash')return '';
 const wholeCourse=week&&week.complete;
 const exact=wholeCourse?week.results.reduce((n,r)=>n+(r.exact||0),0):game.stats.exact;
 const payments=wholeCourse?week.results.reduce((n,r)=>n+(r.payments||0),0):game.stats.exact+game.stats.changes;
 const scope=wholeCourse?'3にちかん':game.rush?'10ぴんのおかいもの':game.practice?'れんしゅう':'きょうのおかいもの';
 const title=exact>0&&exact===payments?'ぜんぶ ぴったり！':exact>=3?'ぴったり じょうず！':exact>0?'ぴったり できたね！':'つぎは ぴったりに ちょうせん！';
 const praise=exact>0&&exact===payments?'どのおかいけいも、ちょうどの おかねを えらべたね。すごい！':exact>0?exact+'かいも ぴったり！ おかねを じょうずに えらべたね。':'おかいもの がんばったね。つぎは 1かい、ぴったりを めざそう！';
 return '<section class="exact-praise" aria-label="ぴったりばらいの ひょうか"><small>'+scope+' · タイムとは べつの がんばり</small><h2>'+title+'</h2><b>ぴったり '+exact+'かい ／ おかいけい '+payments+'かい</b><p>おかあさん「'+praise+'」</p></section>';
}
function rewardView(){if(game.practice)return '<p>れんしゅう がんばったね！ スタートから スタンプを あつめよう。</p>';if(!game.reward)return '<p>さいごまで がんばったね！<br>つぎは もくひょうタイムで スタンプを もらおう。</p>';return `<section class="reward"><p>おかあさんから ごほうびの スタンプ！<br>${game.reward.isNew?'はじめての スタンプだよ！':'おなじ スタンプも かずが ふえるよ！'}</p>${stampView(game.reward)}</section>`;}
function street(){
 const places=Array.from({length:5},(_,row)=>['left','right'].map(side=>D.shops.find(s=>s.y===row&&s.side===side)||{id:'shrine',name:'じんじゃ',image:'assets/town/shrine.webp'})).flat();
 return '<div class="compact-town" aria-label="しょうてんがい">'+places.map(s=>`<button class="town-stop ${s.id===game.location?'here':''}" data-action="visit:${s.id}"><img src="${s.image}" width="320" height="240" alt=""><span><strong>${s.name}</strong><small>${s.id==='shrine'?`おもいだす・へんぴん 合計＋${game.distance('shrine')+D.penalties.shrine}びょう<br>いどう${game.distance('shrine')}＋おもいだす${D.penalties.shrine}`:s.id===game.location?'いま ここ':`いどう ＋${game.distance(s.id)}びょう`}</small></span></button>`).join('')+'</div><button class="town-return" data-action="visit:home"><img src="assets/town/home.webp" width="320" height="240" alt=""><strong>おうちへ かえる</strong><small>かえったら こたえあわせ · いどう ＋'+game.distance('home')+'びょう</small></button>';
}
const yen=n=>n.toLocaleString('ja-JP')+'えん';
const time=n=>`${Math.floor(n/60)}:${String(Math.floor(n%60)).padStart(2,'0')}.${Math.floor((n%1)*10)}`;
const btn=(label,action,cls='',disabled=false)=>`<button class="${cls}" data-action="${action}" ${disabled?'disabled':''}>${label}</button>`;
let records={};try{const r=JSON.parse(localStorage.getItem('otsukai-sanpo-week-best-v1')||'{}');if(r&&typeof r==='object'&&!Array.isArray(r))records=r;}catch{}
const best=id=>typeof records[id]==='number'&&Number.isFinite(records[id])?records[id]:null;
// Tiny synthesized cues: rounded tones, soft attacks, no downloaded audio assets.
const soundPatterns={
 click:[[660,0,.06]],
 purchase:[[523,0,.09],[659,.09,.13]],
 exact:[[1047,0,.09],[1568,.10,.18]],
 success:[[523,0,.12],[659,.13,.12],[784,.26,.12],[1047,.40,.28]],
 failure:[[440,0,.18],[349,.20,.26]]
};
soundPatterns['exact-success']=[...soundPatterns.exact,...soundPatterns.success.map(([f,t,d])=>[f,t+.34,d])];
const soundVoices=new Set();
function stopSounds(){for(const voice of soundVoices){try{voice.osc.stop();voice.osc.disconnect();voice.gain.disconnect();}catch{}}soundVoices.clear();}
function beep(kind='click'){
 if(!sound)return;
 try{
  audioCtx??=new(lifecycle?.AudioContext || window.AudioContext || window.webkitAudioContext)();
  const resumed=audioCtx.resume();if(resumed?.catch)resumed.catch(()=>{});
  stopSounds();
  const start=audioCtx.currentTime+.01;
  for(const [frequency,offset,duration]of soundPatterns[kind]||soundPatterns.click){
   const osc=audioCtx.createOscillator(),gain=audioCtx.createGain(),at=start+offset;
   osc.type=kind==='failure'?'sine':'triangle';osc.frequency.setValueAtTime(frequency,at);
   gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(kind==='click'?.025:.045,at+.012);gain.gain.exponentialRampToValueAtTime(.0001,at+duration);
   osc.connect(gain);gain.connect(audioCtx.destination);
   const voice={osc,gain};soundVoices.add(voice);
   osc.onended=()=>{soundVoices.delete(voice);osc.disconnect();gain.disconnect();};
   osc.start(at);osc.stop(at+duration+.015);
  }
 }catch{stopSounds();}
}

function foodImage(p){return `<img class="food-image" src="${p.image}" width="192" height="192" alt="" decoding="async">`;}
const moneyLayouts=new WeakMap();
function moneyLayout(){
 let l=moneyLayouts.get(game);
 if(!l){l={tray:new MoneyUI.Layout(),trayNotes:new MoneyUI.Layout()};moneyLayouts.set(game,l);}
 if(l.draw!==game.drawn||!l.wallet){l.draw=game.drawn;l.wallet=new MoneyUI.Layout();l.walletNotes=new MoneyUI.Layout();}
 return l;
}
function moneyButton(c,undo=false,style=''){
 return `<button class="money illustrated-money v${c.value}" data-action="${undo?'undo':'coin'}:${c.id}" aria-label="${yen(c.value)}を ${undo?'さいふに もどす':'だす'}" style="${style}"><img src="assets/money/${c.value}.webp" width="${c.value===1000?240:128}" height="${c.value===1000?120:128}" alt="${c.value}えん" draggable="false"></button>`;
}
function moneyScatter(coins,area,undo=false){
 const positions=moneyLayout()[area].arrange(coins),pages=Math.max(1,...positions.map(p=>p.page+1));
 return `<div class="money-scatter" tabindex="0" role="region" aria-label="${undo?'トレー':'さいふ'}の こぜに・上下にスクロール">${Array.from({length:pages},(_,page)=>`<div class="coin-patch">${Array.from({length:Math.max(1,...positions.filter(p=>p.page===page).map(p=>p.slot%15+1))},(_,slot)=>{const p=positions.find(p=>p.page===page&&p.slot%15===slot);return '<div class="coin-space">'+(p?moneyButton(p,undo,`--coin-offset-x:${p.offsetX}px;--coin-offset-y:${p.offsetY}px;--money-angle:${p.angle}deg`):'')+'</div>';}).join('')}${!coins.length?'<p class="empty">こぜには ないよ</p>':''}</div>`).join('')}</div>`;
}

function banknotes(bills,undo=false){
 if(!bills.length)return '';
 return `<button class="note-stack" data-action="${undo?'undo':'coin'}:${bills[0].id}" aria-label="1,000えんを ${undo?'さいふに もどす':'だす'}"><img src="assets/money/1000.webp" width="120" height="60" alt="1,000えん"><b>×${bills.length}</b><small>1まい${undo?'もどす':'だす'}</small></button>`;
}
function trayMoney(){
 return '<div class="tray-tokens">'+D.denominations.filter(v=>v<1000).map(value=>{const coins=game.tray.filter(c=>c.value===value);return coins.length?`<button class="tray-token" data-action="undo:${coins[0].id}" aria-label="${value}えんを さいふに もどす"><img src="assets/money/${value}.webp" alt="${value}えん" width="44" height="44"><b>×${coins.length}</b></button>`:'';}).join('')+'</div>';
}
function paymentHint(total,paid){
 const change=Math.max(0,paid-total),pieces=changeCount(change),exact=paid===total;
 return `<section class="payment-feedback ${exact?'exact-payment':paid>total?'has-change':''}" aria-live="polite"><strong>${exact?'ぴったり！ おつり 0まい・＋0びょう':paid>total?`おつり ${pieces}まい → ＋${pieces}びょう`:`あと ${yen(total-paid)}。ぴったりを めざそう！`}</strong><div class="change-preview">${change?changeBreakdown(change).map(c=>`<span><img src="assets/money/${c.value}.webp" alt="${c.value}えん" width="40" height="40">×${c.count}</span>`).join(''):'<span>ぴったりなら まつじかん ゼロ！</span>'}</div><small>おつりを うけとると 1まいごとに ＋1びょう。すくないほど はやいよ！</small></section>`;
}
function list(items){return `<ul class="items">${Object.entries(items).filter(([,q])=>q>0).map(([id,q])=>`<li><span class="food-label">${foodImage(D.products[id])}<span>${D.products[id].name}</span></span><b>${q}${D.products[id].unit}</b></li>`).join('')}</ul>`;}
function header(){if(screen==='result'||screen==='rush-result')return '<header class="result-header"><span>おつかいクエスト · けっか</span></header>';return `<header><a href="#" data-action="quit">タイトルへ</a><div class="hud"><span>⏱ <b id="timer">${time(game.elapsed())}</b></span><span>${game.mode==='card'?'💳':'👛'} ${yen(sum(game.wallet)+sum(game.tray))}</span>${week?`<span class="week-hud">${game.stage.weekday} · ${game.stage.day+1}/${week.stages.length}にち<br>ごうけい <b id="week-timer">${time(week.total()+(week.results.length>game.stage.day?0:game.elapsed()))}</b></span>`:''}${game.rush?`<span class="rush-progress">${Math.min(game.index+1,10)} / 10ぴん</span>`:game.practice?'':`<span class="target" id="target">${game.elapsed()>game.stage.target?'じかんを すぎても だいじょうぶ':`ごほうびまで ${time(Math.max(0,game.stage.target-game.elapsed()))}`}</span>`}${btn('🛍 ふくろ','bag','small',screen==='bag'||screen==='result'||screen==='failure'||screen==='return-confirm')}</div>${tutorial()}</header>`;}
function practiceStep(){
 if(!game?.practice)return null;
 const hint=(step,text,action)=>({step,text,action});
 const differences=game.differences(),excess=differences.some(d=>d.have>d.want);
 const missing=Object.keys(game.stage.order).find(id=>(game.bag[id]||0)<game.stage.order[id]);
 const destination=excess?'shrine':missing?D.products[missing].shop:'home';
 if(screen==='home')return hint('じゅんび','しょくパン1ふくろ・ぎゅうにゅう2ほんを かうよ。「しゅっぱつ！」を おしてね。','depart');
 if(screen==='map')return hint(missing||excess?'① おみせを えらぶ':'できあがり',excess?'かいすぎたぶんは、じんじゃで へんぴんしよう。':missing?D.shops.find(s=>s.id===destination).name+'を タップしよう。':'ぜんぶ かえたね！ おうちへ かえろう。','visit:'+destination);
 if(screen==='shop'){
  if(returnMode)return hint('② しょうひんを えらぶ','「おかいもの」で しょうひんに もどろう。','buy');
  const wrong=Object.keys(game.cart).find(id=>game.cart[id]>Math.max(0,(game.stage.order[id]||0)-(game.bag[id]||0)));
  if(wrong)return hint('② かずを なおす',D.products[wrong].name+'の「−」を 1かい おしてね。','minus:'+wrong);
  const local=Object.keys(game.stage.order).find(id=>D.products[id].shop===game.location&&(game.bag[id]||0)+(game.cart[id]||0)<game.stage.order[id]);
  if(local){const p=D.products[local],left=game.stage.order[local]-(game.bag[local]||0)-(game.cart[local]||0);return hint('② しょうひんを えらぶ',p.name+'の「＋」を おしてね。あと '+left+p.unit+'だよ。','plus:'+local);}
  if(game.total(game.cart)>0)return hint('② えらべたね','「おかいけい」で、おかねを はらおう。','checkout');
  return hint('① おみせを えらぶ','「まちへ もどる」を おして、つぎへ いこう。','map');
 }
 if(screen==='checkout'){
  const needed=game.total(game.cart)-sum(game.tray);
  if(needed<=0)return hint('③ はらう',needed===0?'ぴったり！「ぴったりで はらう！」を おそう。':'たりているよ！「はらう」を おすと、おつりが もらえるよ。','pay');
  // Find a payable exact remainder when possible; otherwise guide one sufficient coin.
  const paths=new Map([[0,[]]]);
  for(const c of game.wallet)for(const [amount,path]of [...paths]){const next=amount+c.value;if(next<=needed&&(!paths.has(next)||paths.get(next).length>path.length+1))paths.set(next,[...path,c]);}
  const exact=paths.get(needed);
  const coin=exact?.[0]||[...game.wallet].filter(c=>c.value>=needed).sort((a,b)=>a.value-b.value)[0]||[...game.wallet].sort((a,b)=>b.value-a.value)[0];
  if(coin)return hint('③ おかねを だす',yen(coin.value)+'を 1まい タップしてね。'+(coin.value>needed?'おつりが でても だいじょうぶ。':''),'coin:'+coin.id);
  return hint('③ おかねを だす','「もどる」で かう かずを たしかめよう。','back-shop');
 }
 if(screen==='receipt')return hint('かえたね！',missing||excess?'「つぎの おみせへ」で まちに もどろう。':'ぜんぶ かえたね！ おうちへ かえろう。',missing||excess?'map':'visit:home');
 if(screen==='bag')return hint('かったもの','たしかめたら「もどる」を おそう。','close-bag');
 if(screen==='shrine')return hint('おもいだせたね','メモを たしかめたら「まちへ もどる」を おそう。','map');
 if(screen==='return-confirm')return hint('さいごの かくにん',differences.length?'まだ そろっていないよ。「まだ買い物する」を おそう。':'そろったね！「おうちへ帰る」を おそう。',differences.length?'cancel-home':'confirm-home');
 return null;
}
function tutorial(){const step=practiceStep();return step?`<aside class="guide practice-guide" id="practice-guide" role="status"><b>れんしゅう · ${step.step}</b><span>${step.text}</span></aside>`:'';}

function render(){
 const oldCoins=document.querySelector('.wallet .money-scatter');
 const coinScroll=screen==='checkout'&&renderedScreen===screen+(game?.rush?':'+game.index:'')?(oldCoins?.scrollTop||0):0;
 let html='';
 if(screen==='title'||screen==='mode'){
 html=titleView();

 }else if(screen==='album'){
 html=`<main class="album"><div class="section-heading"><div><div class="eyebrow">ポーくんの たからもの</div><h1>ごほうび スタンプちょう</h1></div>${btn('もどる','close-album','secondary')}</div><p>${Object.keys(collection).length} / ${D.stamps.length}しゅるい · ぜんぶで ${Object.values(collection).reduce((a,b)=>a+b,0)}こ</p><div class="stamp-grid">${D.stamps.map(s=>collection[s.id]?stampView(s,collection[s.id]):'<div class="stamp locked"><span>？</span><b>まだの スタンプ</b><small>'+rarityNames[s.rarity]+'</small></div>').join('')}</div><p>もくひょうタイム いないで もどると、1こ もらえるよ。<br>はやいほど レアが でやすいよ。おなじものが でることも あるよ。</p><details><summary>レアの でやすさ</summary><p>もくひょうの 60%いない：レア 40%・とくべつレア 20%<br>80%いない：レア 25%・とくべつレア 10%<br>もくひょう いない：レア 17%・とくべつレア 3%</p></details></main>`;
 }else{
 html=header()+`<main class="${screen}-screen"><div class="notice" role="status">${notice||'おつかいは、ゆっくりでも だいじょうぶ。'}</div>`;
 if(screen==='rush-home')html+=rushIntro();
 if(screen==='rush-result')html+=rushResult();
 if(screen==='home')html+=`<section class="home panel"><div class="family">${pig(true)}${pig()}</div><div class="eyebrow">${game.practice?'れんしゅう':game.stage.weekday} · ${Object.keys(game.stage.order).length}しゅるい</div><h1>${game.stage.name}</h1><p>ポーくん、きょうは これを つくるよ！<br>おかいものを おねがいね。</p>${week&&game.stage.day===0?courseRecordView():''}<h2>きょうの かいものメモ</h2>${list(game.stage.order)}<p class="target-intro">${game.practice?'れんしゅうは、ゆっくりで いいよ。':`もくひょう ${time(game.stage.target)} いないで スタンプを あげるね！<br>すぎても だいじょうぶ。さいごまで やってみよう。`}</p><p class="muted">${game.started===null?'しゅっぱつすると タイムが はじまるよ。':'おねがいを ききなおしている あいだも タイムは すすむよ。'}</p><div class="actions">${btn(game.started===null?'しゅっぱつ！':'おかいものへ','depart','primary')}</div><details><summary>あそびかた</summary><p>おみせを タップして いどう。おみせの ばしょで かかる じかんが かわるよ。<br>${game.mode==='card'?'カードなら おかねを かぞえず おかいけい。へんぴんは ＋3びょう。':'おつりは 1まいごとに ＋1びょう。ぴったりなら ＋0びょう！ ならべなおしは ＋0びょう、へんぴんは ＋3びょう。'}<br>かえるまえなら かいなおせるよ。かえったときに ちがっていたら しっぱい。ふあんなときは じんじゃで たしかめよう。</p></details></section>`;
 if(screen==='map')html+=`<div class="section-heading"><div><div class="eyebrow">おみせを タップして はいろう</div><h1>ポーくんの しょうてんがい</h1></div><span class="pill">いま：${game.location==='home'?'おうち':N.place(game.location).name}</span></div>${street()}`;
 if(screen==='return-confirm')html+=returnConfirmView();
 if(screen==='shrine')html+=shrineView();
 if(screen==='failure')html+=`<section class="panel narrow"><div class="family">${pig(true)}${pig()}</div><div class="eyebrow">こんかいは しっぱい</div><h1>おねがいと ちがっていたね</h1><p>こんかいの ちょうせんは おしまい。<br>つぎは かえるまえに、じんじゃで たしかめよう！</p><div class="actions">${week?btn('おなじ3にちかんを はじめから','retry-course','primary'):btn('れんしゅうを はじめから','again','primary')}${btn('タイトルへ','title','secondary')}</div></section>`;
 if(screen==='shop'){
 const s=D.shops.find(s=>s.id===game.location),owned=s.products.filter(p=>game.bag[p.id]||game.shopRefunds?.[p.id]),shortfall=Math.max(0,game.total(game.cart)-sum(game.wallet)-sum(game.tray));
 html+=`<div class="section-heading"><h1 class="shop-title"><img src="${s.image}" width="320" height="240" alt="">${s.name}</h1>${btn('まちへ もどる','map','secondary')}</div><div class="tabs">${btn('おかいもの','buy',!returnMode?'active':'')}${btn('へんぴんする','returns',returnMode?'active':'')}</div>`;
 if(returnMode)html+=`<p>かえす かずを えらんでね。おかねが もどるよ。</p><div class="products return-products">${owned.map(p=>returnProduct(p)).join('')||'<p class="panel">この おみせで かったものは ないよ。</p>'}</div>`;
 else html+=`<div class="products">${s.products.map(p=>`<article class="product ${game.cart[p.id]?'selected':''}">${foodImage(p)}<h2>${p.name}</h2><p>${yen(p.price)} / 1${p.unit}</p><div class="stepper">${btn('−',`minus:${p.id}`,'',!game.cart[p.id])}<output aria-label="${p.name}の かず">${game.cart[p.id]||0}</output>${btn('＋',`plus:${p.id}`,'',(game.cart[p.id]||0)+(game.bag[p.id]||0)>=3)}</div><small>${yen((game.cart[p.id]||0)*p.price)}</small></article>`).join('')}</div><div class="checkout-bar"><span>ごうけい <b>${yen(game.total(game.cart))}</b>${shortfall?`<small class="funds-error" role="status">あと ${yen(shortfall)} たりないよ。<br>かずを へらすか、かったものを へんぴんしてね。</small>`:''}</span>${btn(shortfall?'おかねが たりないよ':game.mode==='card'?'💳 カードで かう':'おかいけい →','checkout','primary',!game.total(game.cart)||shortfall>0)}</div>`;
 }
 if(screen==='checkout')html+=checkoutView();
 if(screen==='receipt')html+=`<section class="panel narrow receipt"><span class="scene-icon">🛍️</span><h1>おかいもの できたよ！</h1><p>かったものは ふくろに いれたよ。<br>つぎは どこへ いこう？</p>${list(receipt.items)}<p>${receipt.card?'カードで おかいけい：'+yen(receipt.paid):'はらった おかね：'+yen(receipt.paid)+'<br>おつり：'+yen(receipt.change)}</p>${receipt.card?'':`<div class="payment-feedback ${receipt.change?'has-change':'exact-payment'}">${receipt.change?`おつり ${receipt.changePieces}まいを うけとったよ<br>タイムに ＋${receipt.changeSeconds}びょう`:'ぴったり！ じょうずに はらえたね！<br>タイムの ついかは ＋0びょう！'}</div>`}${!receipt.card&&receipt.change===0?`<p class="exact-count" role="status">きょうの ぴったり：${game.stats.exact}かい！</p>`:''}<div class="receipt-actions">${btn('つぎの おみせへ →','map','primary')}${btn('🏠 おうちへ かえる', 'visit:home','secondary')}${btn('この おみせで つづける','continue-shop','quiet')}</div></section>`;
 if(screen==='bag')html+=`<section class="panel narrow"><h1>🛍 かいものぶくろ</h1><p>これまでに かったものだよ。</p>${Object.keys(game.bag).length?list(game.bag):'<p class="empty">まだ なにも はいっていないよ。</p>'}${btn('もどる','close-bag','primary')}</section>`;
 if(screen==='result')html+=normalResult();
 html+='</main>';
 }
 const step=practiceStep();
 if(step)html=html.replace('data-action="'+step.action+'"','data-practice-current="true" aria-describedby="practice-guide" data-action="'+step.action+'"');
 app.innerHTML=html+`<button class="sound-toggle" data-action="sound" aria-label="おとを ${sound?'オフ':'オン'}にする" aria-pressed="${sound}">♪ おと ${sound?'ON':'OFF'}</button>`;
 const newCoins=document.querySelector('.wallet .money-scatter');
 if(newCoins)newCoins.scrollTop=coinScroll;
 if(game?.practice&&screen==='checkout')document.querySelector('[data-practice-current]')?.scrollIntoView?.({block:'nearest',inline:'nearest'});
 const view=screen+(game?.rush?':'+game.index:'');
 if(renderedScreen!==view){window.scrollTo(0,0);renderedScreen=view;}
 
}
function courseRecordView(){
 const current=best(week.key),before=week.previousBest;
 const delta=week.complete&&before!==null?Math.round((week.total()-before)*10):null;
 const comparison=delta===null?'はじめての きろく！':delta===0?'まえの ベストと おなじ！':'まえの ベストより '+(Math.abs(delta)/10).toFixed(1)+'びょう '+(delta<0?'はやい！':'おそい');
 return '<div class="course-record"><b>この おつかいの ベスト：'+(current===null?'まだ きろくなし':time(current))+'</b>'+(week.complete?'<span>'+comparison+'</span>':'')+'<small>おなじ3にちかん・おなじ はらいかたで くらべるよ</small></div>';
}
function returnConfirmView(){
 return `<div class="return-heading"><h1>ほんとうに これで あっているかな？</h1><p>かえったら こたえあわせ。まちがっていたら、ちょうせんは おしまいだよ。</p><small>ふあんなときは、じんじゃで たしかめよう。いどう ＋${game.distance('home')}びょう</small></div><section class="panel return-bag" aria-label="かったもの"><h2>かったもの</h2>${Object.keys(game.bag).length?list(game.bag):'<p>まだ なにも かっていないよ。</p>'}</section><nav class="return-actions" aria-label="かえるか えらぶ">${btn('おうちへ帰る','confirm-home','primary')}${btn('まだ買い物する','cancel-home','secondary')}</nav>`;
}
function returnProduct(p){
 const remaining=game.bag[p.id]||0,refunded=game.shopRefunds?.[p.id];
 return `<article class="product return-product">${foodImage(p)}<h2>${p.name}</h2><p>もっている：${remaining}${p.unit}</p>${remaining?`<label>かえす かず <select id="return-${p.id}">${Array.from({length:remaining},(_,i)=>`<option>${i+1}</option>`).join('')}</select></label>`:''}${btn(remaining?'へんぴん ＋3びょう':'へんぴんできたよ',`refund:${p.id}`,'secondary',!remaining)}${refunded?`<p class="refund-feedback" role="status"><strong>${yen(refunded.amount)} もどったよ！</strong><span>${refunded.qty}${p.unit} へんぴんできたよ · ＋3びょう</span></p>`:''}</article>`;
}
function shrineView(){
 const count=Object.keys(shrineReceipt.returned).length;
 return `<div class="shrine-heading"><h1>おねがいを おもいだした！</h1><p>合計＋${shrineReceipt.travelSeconds+D.penalties.shrine}びょう <small>（いどう ${shrineReceipt.travelSeconds}びょう ＋ おもいだす・へんぴん ${D.penalties.shrine}びょう）</small></p></div><section class="panel shrine-memo" aria-label="かうものの メモ"><h2>かうものの メモ</h2>${list(game.stage.order)}</section><section class="shrine-refunds" aria-label="へんぴんの けっか"><p class="refund-summary">${count?`${count}しゅるい へんぴん · ${yen(shrineReceipt.refund)} もどったよ`:'へんぴん 0しゅるい · へんきん 0えん'}</p>${count?`<details class="refund-details"><summary>へんぴんしたものを みる</summary>${list(shrineReceipt.returned)}</details>`:''}</section><nav class="shrine-actions" aria-label="まちへ もどる">${btn('まちへ もどる','map','primary')}</nav>`;
}
function resultDetails(){
 return `<details class="result-details"><summary>くわしい きろく・かったもの</summary>${week?`<h3>ひごとの タイム</h3><ol>${week.results.map(r=>`<li>${r.weekday}：${time(r.time)}</li>`).join('')}</ol>`:''}<h3>${week?game.stage.weekday+'の ':''}うちわけ</h3><p>そうさ ${time(game.elapsed()-game.extra)} ＋ いどうなど ${game.extra}びょう</p><div class="stats"><span>いどう ${game.stats.moves}かい</span><span>おつり ${game.stats.changeCoins}まい</span><span>ならべなおし ${game.stats.shuffles}かい</span><span>へんぴん ${game.stats.returns}かい</span></div><p>のこった おかね：${yen(sum(game.wallet))}</p><h3>${week?game.stage.weekday+'に ':''}かったもの</h3>${list(game.bag)}</details>`;
}
function resultActions(primary,extra=''){
 return `<nav class="result-actions" aria-label="つぎの あそびかた">${primary}<div class="result-secondary">${extra}${btn('タイトルへ','title','quiet')}</div></nav>`;
}
function normalResult(){
 const complete=week&&week.complete;
 const primary=week&&!complete?btn('つぎのひへ →','next-day','primary'):week?btn('おなじ おつかいに ちょうせん','retry-course','primary'):btn('もういちど','again','primary');
 return `<section class="panel result result-content"><div class="result-overview"><h1>${complete?'3にちかん コンプリート！':game.practice?'れんしゅう だいせいこう！':game.stage.weekday+' だいせいこう！'}</h1><p>ありがとう！ ぜんぶ そろったね。</p><div class="result-time-label">${complete?'3にちかんの ごうけい':'きょうの タイム'}</div><div class="big-time">${time(complete?week.total():game.elapsed())}</div>${complete?courseRecordView():week?`<p>ここまでの ごうけい：${time(week.total())} · ${week.results.length}/${week.stages.length}にち</p>`:''}</div>${exactPraiseView()}<div class="result-reward">${rewardView()}${btn('スタンプちょう','album','secondary')}</div>${resultDetails()}</section>${resultActions(primary,complete?btn('あたらしい おつかい','again','secondary'):'')}`;
}

function checkHome(){
 if(game.finish()){
  screen='result';beep('success');GameRewards.award(game,collection);
  if(game.reward){try{localStorage.setItem(GameRewards.key,JSON.stringify(collection));}catch{notice='スタンプを ほぞんできなかったよ。';}}
  if(week){week.completeDay();if(week.complete){const key=week.key,t=week.total();if(best(key)===null||t<best(key)){records[key]=t;try{localStorage.setItem('otsukai-sanpo-week-best-v1',JSON.stringify(records));notice='3にちかんの じこベスト！';}catch{notice='クリア！ きろくを ほぞんできなかったよ。';}}}}
 }else {game.fail();beep('failure');screen='failure';notice='もういちど、はじめから ちょうせんしよう。';}
}
function start(practice,stages=null){week=practice?null:new Week(paymentMode,stages);if(week)week.previousBest=best(week.key);game=week?week.game:new Game(D.practiceStage,true,paymentMode);screen='home';notice='';receipt=null;returnMode=false;render();}
function completePurchase(r,items){if(game.rush){if(game.completePurchase(r)){beep(game.finished!==null?(r.change===0?'exact-success':'success'):(r.change===0?'exact':'purchase'));notice=game.lastPurchase.item.name+'を かったよ！';if(game.finished!==null){screen='rush-result';saveRushRecord();}else screen='checkout';}return;}if(r.ok){receipt={...r,items};screen='receipt';notice=r.card?'カードで ピッ！ ありがとう！':r.change?`ありがとう！ おつりは ${yen(r.change)}。${r.changePieces}まいで ＋${r.changeSeconds}びょう`:'ぴったり！ ＋0びょうで おかいけい！';beep(!r.card&&r.change===0?'exact':'purchase');}}

app.addEventListener('click',e=>{
 const button=e.target.closest('[data-action]');if(!button||button.disabled||game?.travel)return;e.preventDefault();const [action,id]=button.dataset.action.split(':');if(!['sound','pay','confirm-home','check'].includes(action))beep();
 notice='';
 switch(action){
 case 'rush-start':startRush();return;
 case 'rush-depart':game.start();game.prepare();screen='checkout';break;
 case 'start':screen='mode';break;
 case 'choose-mode':if(screen==='mode'&&['cash','card'].includes(id)){paymentMode=id;start(false);return;}break;
 case 'practice':paymentMode='cash';start(true);return;
 case 'sound':sound=!sound;try{localStorage.setItem('otsukai-quest-sound',sound?'on':'off');}catch{}if(sound)beep();else stopSounds();break;
 case 'album':albumFrom=screen;screen='album';break;
 case 'close-album':screen=albumFrom;break;
 case 'title':screen='title';break;
 case 'retry-course':if(week&&((week.complete&&screen==='result')||screen==='failure')){paymentMode=week.mode;start(false,week.stages);}return;
 case 'again':if(game.rush)startRush();else start(game.practice);return;
 case 'quit':if(confirm('タイトルに もどる？ この おつかいは はじめからに なるよ。'))screen='title';break;
 case 'next-day':if(week&&screen==='result'){const next=week.next();if(next){game=next;screen='home';returnMode=false;receipt=null;shrineReceipt=null;}}break;
 case 'depart':game.start();screen='map';break;
 case 'confirm-home':if(screen==='return-confirm')visitPlace('home',true);return;
 case 'cancel-home':if(screen==='return-confirm')screen=returnFrom;break;
 case 'visit':visitPlace(id);return;
 
 case 'map':game.shopRefunds={};game.cart={};screen='map';break;
 case 'bag':previous=screen;screen='bag';break;
 case 'close-bag':screen=previous;break;
 case 'buy':game.shopRefunds={};returnMode=false;break;
 case 'returns':returnMode=true;break;
 case 'plus':game.cart[id]=Math.min(3-(game.bag[id]||0),(game.cart[id]||0)+1);break;
 case 'minus':game.cart[id]=Math.max(0,(game.cart[id]||0)-1);if(!game.cart[id])delete game.cart[id];break;
 case 'checkout':if(game.total(game.cart)>sum(game.wallet)){notice='おかねが たりないよ。かずを へらすか、かったものを へんぴんしてね。';break;}if(game.mode==='card'){const items={...game.cart};completePurchase(game.payCard(),items);}else{game.openWallet();screen='checkout';}break;
 case 'back-shop':game.cancel();screen='shop';break;
 case 'coin':game.select(Number(id));break;
 case 'undo':game.undo(Number(id));break;
 case 'clear':for(const c of [...game.tray])game.undo(c.id);break;
 case 'shuffle':game.shuffle();notice='こぜにを ならべなおしたよ。ついか ＋0びょう';break;
 case 'pay':{const items={...game.cart};completePurchase(game.pay(),items);break;}
 case 'continue-shop':screen='shop';returnMode=false;break;
 case 'refund':{const q=Number(document.getElementById('return-'+id)?.value);if(game.refund(id,q)){game.shopRefunds??={};game.shopRefunds[id]={qty:q,amount:D.products[id].price*q};}break;}
 case 'check':checkHome();break;
 }
 render();
});
clock.setInterval(()=>{const t=document.getElementById('timer');if(t&&game)t.textContent=time(game.elapsed());const wt=document.getElementById('week-timer');if(wt&&week)wt.textContent=time(week.total()+(week.results.length>game.stage.day?0:game.elapsed()));const target=document.getElementById('target');if(target&&game)target.textContent=game.elapsed()>game.stage.target?'じかんを すぎても だいじょうぶ':`ごほうびまで ${time(Math.max(0,game.stage.target-game.elapsed()))}`;},100);
render();




function startRush(){week=null;game=new Rush();screen='rush-home';notice='';receipt=null;returnMode=false;render();}
function rushIntro(){return `<section class="panel narrow home"><div class="family">${pig()}</div><h1>ひたすら おかいもの</h1><p>さいふは <b>9,999えん</b>。ぜんぶで <b>10ぴん</b>！<br>かうものが 1ぴんずつ でてくるよ。<br>おかいけいが すんだら、すぐ つぎの おかいもの！</p><p>10ぴんめを かうと ゴール。おうちへ かえらなくて いいよ。<br>${game.mode==='cash'?'おつりは 1まいごとに ＋1びょう。ぴったりを めざそう！':'カードを タッチして どんどん かおう！'}</p><p class="muted">まいかい おなじ 10ぴん。いどうの じかんは かからないよ。</p>${btn('タイムアタック スタート！','rush-depart','primary')}${btn('タイトルへ','title','quiet')}</section>`;}
function rushItem(){const p=game.current;return `<section class="rush-item" aria-live="polite">${foodImage(p)}<div><small>${game.index+1} / 10ぴん · ${D.shops.find(s=>s.id===p.shop).name}</small><h2>${p.name} <span>1${p.unit}</span></h2><strong>${yen(p.price)}</strong></div>${game.lastPurchase?`<small class="rush-last">まえの おつり<br>${yen(game.lastPurchase.change)}<br>＋${game.lastPurchase.changeSeconds||0}びょう</small>`:''}</section>`;}
function saveRushRecord(){const key=game.key,t=game.elapsed();if(best(key)===null||t<best(key)){records[key]=t;try{localStorage.setItem('otsukai-sanpo-week-best-v1',JSON.stringify(records));notice='10ぴんの じこベスト！';}catch{notice='クリア！ きろくを ほぞんできなかったよ。';}}}
function rushResult(){return `<section class="panel result result-content"><div class="result-overview"><h1>10ぴん コンプリート！</h1><div class="result-time-label">10ぴんの ごうけいタイム</div><div class="big-time">${time(game.elapsed())}</div><p>ベスト：${time(best(game.key)??game.elapsed())}</p></div>${exactPraiseView()}${resultDetails()}</section>${resultActions(btn('もういちど','again','primary'))}`;}

function titleView(){return `<section class="title title-redesign title-illustrated title-quest"><picture class="title-painting" aria-hidden="true"><source media="(max-aspect-ratio: 3/4)" srcset="assets/ui/title-scene-portrait.webp"><img src="assets/ui/title-scene-wide.webp" alt="" fetchpriority="high"></picture><h1 class="game-logo"><img src="assets/ui/title-logo-quest.webp" alt="おつかいクエスト" width="800" height="400"></h1><div class="title-menu ${screen==='mode'?'payment-selection':'four-buttons'}">${screen==='mode'?`<h2>はらいかたを えらぼう</h2>${btn('カードばらい <small>（かんたん）</small>','choose-mode:card','secondary')}${btn('げんきんばらい <small>（おすすめ）</small>','choose-mode:cash','primary')}${btn('もどる','title','quiet')}`:`${btn('れんしゅう','practice','secondary')}${btn('スタート','start','primary')}${btn('スタンプ帳','album','secondary')}${btn('ひたすらおかいもの','rush-start','secondary')}`}</div><a class="park-return" href="../../index.html#games">ゲームパークへ もどる</a></section>`;}

function checkoutView(){
 const total=game.total(game.cart),paid=sum(game.tray),coins=game.wallet.filter(c=>game.visible.includes(c.id)),bills=game.wallet.filter(c=>c.value===1000),change=Math.max(0,paid-total),pieces=changeCount(change);
 return `<div class="checkout-heading"><div>${game.rush?rushItem():`<h1>おかいけい</h1><span class="checkout-items">${Object.entries(game.cart).map(([id,q])=>D.products[id].name+' ×'+q).join('・')}</span>`}</div>${game.rush?btn('やめる','quit','quiet'):btn('もどる','back-shop','secondary')}</div><div class="payment-live"><div class="payment-summary"><span>だいきん<b>${yen(total)}</b></span><span>だした おかね<b>${yen(paid)}</b></span><span>${paid>=total?'おつり':'あと'}<b>${yen(Math.abs(paid-total))}</b></span></div><div class="payment-verdict ${paid===total?'exact-payment':''}" role="status">${paid===total?'ぴったり！ ＋0びょう':paid>total?`おつり ${pieces}まい → ＋${pieces}びょう`:'おつりは 1まい ＋1びょう。ぴったりを めざそう！'}</div></div><div class="checkout-layout"><section class="panel wallet"><div class="section-heading"><h2>さいふ <small>タップで だす</small></h2>${btn('ならべなおす ＋0びょう','shuffle','secondary')}</div>${moneyScatter(coins,'wallet')}${banknotes(bills)}<small class="wallet-count">こぜに ${game.wallet.filter(c=>c.value<1000).length}まい ／ ↕ さいふを スクロール</small></section><section class="panel tray"><div class="section-heading"><h2>トレー <small>タップで もどす</small></h2>${btn('ぜんぶ もどす','clear','quiet',!game.tray.length)}</div><div class="tray-content">${trayMoney()}${banknotes(game.tray.filter(c=>c.value===1000),true)}${!game.tray.length?'<span class="empty">ここに おかねを だしてね</span>':''}</div></section></div><div class="pay-footer">${btn(paid<total?'あと '+yen(total-paid):paid===total?'ぴったりで はらう！':`はらう · おつり ＋${pieces}びょう`,'pay','primary',paid<total)}</div>`;
}
