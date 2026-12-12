(() => {
  'use strict';
  const app = document.querySelector('#app'), announcer = document.querySelector('#announcer');
  const catalog = window.AGENT_ASSETS, assetRoot = './記憶ゲーム_イラスト120点_第3版/';
  const lifecycle = window.GameLifecycle;
  const clock = lifecycle?.clock ?? {
    now: () => performance.now(),
    setTimeout: (callback, delay) => window.setTimeout(callback, delay),
    clearTimeout: id => window.clearTimeout(id)
  };
  const audioStorageKey = 'agent-audio-v1';
  let savedAudio = {};
  try { savedAudio = JSON.parse(localStorage.getItem(audioStorageKey)) || {}; } catch { /* Storage is optional. */ }
  const volume = (value, fallback) => typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback;
  const settings = { theme: 'spy', sound: typeof savedAudio.enabled === 'boolean' ? savedAudio.enabled : true,
    musicVolume: volume(savedAudio.music, .38), effectsVolume: volume(savedAudio.effects, .65) };
  const sound = new AgentAudio({ enabled: settings.sound, musicVolume: settings.musicVolume, effectsVolume: settings.effectsVolume });
  const effects = new AgentEffects({ shell: document.querySelector('.shell'), overlay: document.querySelector('#disconnect-overlay'), completionOverlay: document.querySelector('#complete-overlay'), clock });
  const communicationOptions = {sound,clock,isHidden:()=>document.hidden,reduceMotion:()=>window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches??false};
  const appointment = new AgentAppointment(communicationOptions), handoff = new AgentHandoff(communicationOptions);
  for (const theme of Object.values(catalog.themes)) for (const item of theme.items) item.name = window.AGENT_READINGS[item.id] || item.name;
  const loadedThemes = new Set();
  let phase = 'home';
  let countdownTimer = 0, deadline = 0, loadingToken = 0;
  let trainingPractice = false;
  const trainingFlashDuration = 100;
  let training = null, trainingPage = 0, trainingCount = 12, trainingResume = null;
  let recordStorage;
  try { recordStorage=localStorage; } catch {}
  const recordBook=new AgentRecords.RecordBook(recordStorage);
  let soloAttempt=null;
  let trainingMode = 'solo', battlePlayerCount = 2, battleFirstPlayer = 0;
  let rematchNames = null;
  const isBattle = () => training instanceof AgentBattle.MemoryBattle;
  const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const items = () => catalog.themes[settings.theme].items;
  const byId = id => items().find(item => item.id === id);
  const picture = (item, extra = '') => `<img src="${assetRoot + item.file}" alt="${escape(item.name)}" draggable="false" ${extra}>`;
  const bind = (selector, event, handler) => app.querySelector(selector)?.addEventListener(event, handler);
  const announce = text => { announcer.textContent = text; };
  const screen = name => {
    document.body.dataset.screen = name;
    const caption = document.querySelector('.footer span:last-child');
    if (caption) caption.textContent = trainingPractice ? 'れんしゅう' : phase.startsWith('training-') ? (trainingMode === 'battle' ? 'みんなで たいせん' : 'ひとりで あそぶ') : 'きおくと けつだん';
  };
  function stopTimers() { clock.clearTimeout(countdownTimer); countdownTimer = 0; appointment.cancel(); handoff.cancel(); }
  function saveAudio() {
    try { localStorage.setItem(audioStorageKey, JSON.stringify({ enabled: settings.sound, music: settings.musicVolume, effects: settings.effectsVolume })); } catch { /* Storage is optional. */ }
  }
  function updateSoundButton() {
    const button = document.querySelector('#sound-button');
    button.textContent = `おと ${settings.sound ? 'あり' : 'なし'}`;
    button.setAttribute('aria-pressed', settings.sound);
  }
  updateSoundButton();
  // Create and resume the audio context in the first real user gesture.
  document.addEventListener('pointerdown', () => { void sound.unlock(); }, { capture: true });
  document.addEventListener('keydown', event => { if (!event.repeat) void sound.unlock(); }, { capture: true });
  document.querySelector('#sound-button').addEventListener('click', () => {
    settings.sound = !settings.sound;
    sound.setEnabled(settings.sound); saveAudio(); updateSoundButton();
  });
  document.querySelector('.brand').addEventListener('click', event => {
    event.preventDefault();
    if (phase === 'training-flash' || phase === 'training-countdown') pauseTraining();
    else if (phase !== 'loading' && phase !== 'disconnect' && phase !== 'completing') renderHome();
  });
  document.querySelector('#home-corner').addEventListener('click',()=>{
    if(!['loading','disconnect','completing'].includes(phase))renderHome();
  });
  const durationText=ms=>{
    const seconds=Math.round(ms/100)/10,minutes=Math.floor(seconds/60);
    return `${minutes?`${minutes}ふん `:''}${(seconds%60).toFixed(1)}びょう`;
  };
  function saveSoloAttempt() {
    if(!soloAttempt||isBattle()||trainingPractice)return;
    const result=training.phase==='busted'?'failed':training.perfect?'complete':training.phase==='finished'?'stopped':null;
    if(result)recordBook.add(soloAttempt.finish(training.score,result));
  }
  function renderSoloRecords(theme=settings.theme,count='all') {
    const dialog=document.querySelector('#solo-records-dialog');
    const entries=recordBook.records.filter(r=>r.theme===theme&&(count==='all'||r.count===Number(count)));
    const stamp={failed:'ミッション しっぱい',complete:'パーフェクト',stopped:'ここまでで しゅうりょう'};
    const dateText=date=>new Date(date).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
    dialog.innerHTML=`<div class="settings-heading"><div><p class="eyebrow">ミッションの きろく</p><h2 id="solo-records-title">ひとりの きろく</h2></div><button id="close-records" class="quiet-button">とじる</button></div>
      <div class="record-filters"><label>しょうこひん<select id="record-theme"><option value="spy" ${theme==='spy'?'selected':''}>ひみつどうぐ</option><option value="school" ${theme==='school'?'selected':''}>みぢかな もの</option></select></label><label>おぼえる かず<select id="record-count"><option value="all">すべて</option>${[12,24,36].map(n=>`<option value="${n}" ${String(n)===String(count)?'selected':''}>${n}こ</option>`).join('')}</select></label></div>
      <p class="record-best-label">さいこうの かくほすう</p><div class="record-bests">${[12,24,36].map(n=>`<div><span>${n}こ</span><strong>${recordBook.highest(theme,n)}<small> / ${n}</small></strong></div>`).join('')}</div>
      <p class="record-storage-note">${recordBook.persistent?'この ブラウザに ほぞん。<br>さいきんの 100かい。':'この ブラウザでは ほぞんできない。いまの きろくだけ ひょうじ。'}</p>
      <ol class="solo-record-list">${entries.length?entries.map(r=>`<li><div class="solo-record-heading"><time>${dateText(r.date)}</time><span class="record-outcome ${r.result}">${stamp[r.result]}</span></div><div class="solo-record-score"><b>${r.captures}<small> / ${r.count}</small></b><span>かくほ</span></div><dl><div><dt>おぼえた じかん</dt><dd>${durationText(r.memoryMs)}</dd></div><div><dt>えらんだ じかん</dt><dd>${durationText(r.selectionMs)}</dd></div></dl></li>`).join(''):'<li class="records-empty">まだ きろくは ない。</li>'}</ol>`;
    if(!dialog.open)dialog.showModal();
    dialog.querySelector('#close-records').addEventListener('click',()=>dialog.close());
    dialog.querySelector('#record-theme').addEventListener('change',e=>renderSoloRecords(e.target.value,count));
    dialog.querySelector('#record-count').addEventListener('change',e=>renderSoloRecords(theme,e.target.value));
  }
  function renderHome() {
    rematchNames = null;
    stopTimers(); effects.cancel(); soloAttempt=null; phase = 'home'; trainingPractice = false; screen('title'); sound.setScene('lobby');
    app.innerHTML = `<section class="title-screen" aria-labelledby="title">
      <h1 id="title" class="title-logo" data-language-ignore><img src="art/title-logo-kanji-ruby-v2.webp" alt="AGENT — 記憶と決断（きおくとけつだん）" width="1983" height="793"></h1>
      <div class="title-menu">
        <div class="title-actions"><button id="practice" class="secondary"><svg class="title-action-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6M9 16h4"/></svg><span>れんしゅう</span></button><button id="training" class="primary"><span>はじめる</span><svg class="title-start-icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M3 7V3h4M17 3h4v4M21 17v4h-4M7 21H3v-4M7 12h10M13 8l4 4-4 4"/></svg></button></div>
        <button id="settings" class="title-settings" aria-haspopup="dialog" aria-controls="settings-dialog"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 7h5m4 0h9M3 17h11m4 0h3"/><circle cx="10" cy="7" r="2"/><circle cx="16" cy="17" r="2"/></svg><span>せってい</span></button>
        <div class="title-links">
          <button id="solo-records" class="quiet-button title-records">ひとりの きろく</button>
          <a class="quiet-button title-park-link" href="../../index.html#games">ゲームパークへ もどる</a>
        </div>
        <p id="loading-status" role="status"></p>
      </div></section><dialog id="settings-dialog" aria-labelledby="settings-title"></dialog>`;
    bind('#practice', 'click', renderPracticeIntro); bind('#settings', 'click', renderSettings);
    bind('#training', 'click', renderTrainingIntro);
    bind('#solo-records','click',()=>renderSoloRecords());
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  function renderSettings() {
    const dialog = app.querySelector('#settings-dialog');
    dialog.innerHTML = `<div class="settings-heading"><div><p class="eyebrow">きみの さくせん</p><h2 id="settings-title">せってい</h2></div><button id="close-settings" class="quiet-button">とじる</button></div>
      <section class="text-settings"><h3 class="field-label">もじの せってい</h3><div class="segmented" role="group" aria-label="もじの せってい" data-language-ignore><button data-text-mode="kana">ひらがな</button><button data-text-mode="kanji">漢字</button></div><p>かんじモードは、しょうがっこうで ならう かんじを つかう。</p></section>
      <div class="settings-row"><div><h3 class="field-label">つかう しょうこひん</h3><div class="segmented" role="group" aria-label="つかう しょうこひん"><button data-theme="spy" aria-pressed="${settings.theme === 'spy'}">ひみつどうぐ</button><button data-theme="school" aria-pressed="${settings.theme === 'school'}">みぢかな もの</button></div></div></div>
      <div class="sound-settings"><h3 class="field-label">おとの おおきさ</h3><div class="sound-sliders">
      <label for="music-volume"><span>おんがく <output id="music-level">${Math.round(settings.musicVolume * 100)}%</output></span><input id="music-volume" type="range" min="0" max="100" value="${Math.round(settings.musicVolume * 100)}"></label>
      <label for="effects-volume"><span>こうかおん <output id="effects-level">${Math.round(settings.effectsVolume * 100)}%</output></span><input id="effects-volume" type="range" min="0" max="100" value="${Math.round(settings.effectsVolume * 100)}"></label></div><p>「おと なし」の ときは、どちらも ならない。</p></div>
      <p class="settings-note">おぼえる かずと あそびかたは、「はじめる」の あとで えらべる。</p>`;
    if (!dialog.open) dialog.showModal();
    dialog.querySelectorAll('[data-theme]').forEach(button => button.addEventListener('click', () => {
      settings.theme = button.dataset.theme;
      dialog.querySelectorAll('[data-theme]').forEach(control => control.setAttribute('aria-pressed', control.dataset.theme === settings.theme));
    }));
    bind('#close-settings', 'click', () => dialog.close());
    for (const kind of ['music', 'effects']) {
      bind(`#${kind}-volume`, 'input', event => {
        settings[`${kind}Volume`] = Number(event.target.value) / 100;
        dialog.querySelector(`#${kind}-level`).textContent = `${event.target.value}%`;
        sound.setVolumes(settings.musicVolume, settings.effectsVolume); saveAudio();
      });
    }
    bind('#effects-volume', 'change', () => sound.effect('ui'));
  }
  async function preloadTheme() {
    if (loadedThemes.has(settings.theme)) return;
    const theme = settings.theme;
    await Promise.all(items().map(item => new Promise((resolve, reject) => {
      const img = new Image(); img.onload = () => img.naturalWidth ? resolve() : reject(new Error(item.id));
      img.onerror = () => reject(new Error(item.id)); img.src = assetRoot + item.file;
    })));
    loadedThemes.add(theme);
  }
  function itemButtons(current, secured = new Set()) {
    return current.map((id, index) => `<button class="item ${secured.has(id) ? 'captured' : ''}" data-id="${id}" aria-label="${escape(byId(id).name)}を ${secured.has(id) ? 'とった' : 'とる'}" aria-keyshortcuts="${index + 1}" ${secured.has(id) ? 'disabled' : ''}>${picture(byId(id), 'aria-hidden="true"')}${secured.has(id) ? '<span class="capture-mark"><b>✓</b>かくほ</span>' : ''}</button>`).join('');
  }
  function markCaptured(button, id) {
    button.disabled = true; button.classList.add('captured');
    button.setAttribute('aria-label', `${byId(id).name}を とった`);
    button.insertAdjacentHTML('beforeend', '<span class="capture-mark"><b>✓</b>かくほ</span>');
  }
  function disconnect(onFinished, detail = 'きろくを かくにんせよ', eliminated = null) {
    stopTimers(); phase = 'disconnect'; sound.disconnect();
    const overlay=document.querySelector('#disconnect-overlay');
    overlay.dataset.elimination=String(!!eliminated);
    overlay.querySelector('#elimination-identity').hidden=!eliminated;
    overlay.querySelector('#elimination-name').textContent=eliminated?.name||'';
    overlay.querySelector('#elimination-seat').textContent=eliminated?`プレイヤー ${eliminated.id+1} / エージェント`:'';
    overlay.querySelector('#disconnect-detail').textContent=detail;
    overlay.querySelector('#elimination-next').hidden=!eliminated;
    overlay.querySelector('#elimination-next').textContent=eliminated?.next||'';
    announce(`${eliminated?`${eliminated.name}が だつらく。プレイヤー ${eliminated.id+1}。`:''}ミッション しっぱい。${detail}。`);
    effects.disconnect(onFinished,{elimination:!!eliminated});
  }
  function showCompletion({ final = false, perfect = false, victor = null, channel, heading, detail, message }, callback) {
    stopTimers(); phase = 'completing'; sound.setScene('silent');
    const overlay = document.querySelector('#complete-overlay');
    overlay.dataset.final = String(final); overlay.dataset.perfect = String(perfect);
    overlay.dataset.victory = String(!!victor);
    overlay.querySelector('#victory-identity').hidden = !victor;
    overlay.querySelector('#victory-name').textContent = victor?.name || '';
    overlay.querySelector('#victory-seat').textContent = victor ? `プレイヤー ${victor.id+1} / エージェント` : '';
    overlay.querySelector('#complete-channel').textContent = channel || (perfect ? 'パーフェクト' : 'つうしん りょうこう');
    overlay.querySelector('#complete-heading').textContent = heading;
    overlay.querySelector('#complete-detail').textContent = detail;
    overlay.querySelector('#complete-message').textContent = message;
    announce(`${victor ? `${victor.name}、` : ''}${heading.replace(/\n/g, ' ')}。${detail}。`);
    sound.effect(victor ? 'victory' : perfect ? 'perfect' : 'complete'); effects.complete(callback, { final, perfect, victory:!!victor });
  }
  function renderPracticeIntro() {
    stopTimers(); effects.cancel(); trainingPractice=true; phase='training-intro'; screen('training'); sound.setScene('lobby');
    app.innerHTML=`<section class="training-briefing"><p class="eyebrow">れんしゅう / XXX からの つうしん</p><h1>まずは、3こから。</h1>
      <div class="command-panel"><div class="command-source"><strong>XXX</strong><small>ひみつの つうしん</small></div><p>きこえるか、エージェント。<br>いちらんで 3この しょうこひんを おぼえ、6この なかから かくほせよ。</p></div>
      <ol class="training-rules"><li>まずは しょうこひんが すばやく でる。そのあと、いちらんを ゆっくり みて おぼえる。</li><li>「おぼえた」を おすと、いちらんは かくれる。でてきた しょうこひんだけを とろう。</li><li>れんしゅうでは、まちがえても やりなおせる。わすれたら いちらんを みなおせる。</li></ol>
      <div class="action-group"><button id="training-start" class="primary">れんしゅうを はじめる</button></div><p id="loading-status" role="status"></p></section>`;
    bind('#training-start','click',startTraining); 
    window.scrollTo({top:0,behavior:'instant'});
  }
  function renderPracticeComplete() {
    stopTimers(); phase='practice-complete'; screen('result'); sound.setScene('silent');
    app.innerHTML=`<section class="practice-complete"><p class="eyebrow">XXX からの つうしん</p><h1>じゅんびは できた。</h1><p>よし、3こ すべて かくほした。<br>つぎは、きみの きおくと けつだんが たよりだ。</p>
      <ol><li>ひとりで あそぶときは、まちがえたら ミッション しっぱい。そこまでの かくほすうが スコアになる。</li><li>たいせんでは、1こいじょう とったら すきなところで こうたいできる。</li><li>さいごの しょうこひんを とった ひとが かち。まちがい・0こでの こうたいは だつらく。さいごの ひとりも かち。</li></ol>
      <p>エージェントには、いちどの しっぱいも ゆるされない。<br>きおくを しんじて、かくほせよ。</p><div class="action-group"><button id="practice-main" class="primary">ほんばんへ</button><button id="practice-again" class="secondary">もういちど れんしゅう</button></div></section>`;
    bind('#practice-main','click',renderTrainingIntro); bind('#practice-again','click',renderPracticeIntro); 
    window.scrollTo({top:0,behavior:'instant'}); announce('れんしゅう かんりょう。ほんばんの じゅんびは できた。');
  }
  function renderTrainingIntro() {
    trainingPractice = false;
    stopTimers(); effects.cancel(); phase = 'training-intro'; screen('training'); sound.setScene('lobby');
    const mode = AgentTraining.modes.find(mode => mode.count === trainingCount);
    app.innerHTML = `<section class="training-briefing mission-setup"><p class="eyebrow">ミッション せってい</p><h1>ミッションの じゅんび</h1>
      <div class="training-mode-switch" role="group" aria-label="あそびかた"><button id="training-solo" class="secondary" aria-pressed="${trainingMode === 'solo'}">ひとりで</button><button id="training-battle" class="secondary" aria-pressed="${trainingMode === 'battle'}">みんなで たいせん</button></div>
      <div class="training-setup"><label for="training-size">おぼえる かず<select id="training-size">${AgentTraining.modes.map(({count})=>`<option value="${count}" ${count === trainingCount ? 'selected' : ''}>${count}こ</option>`).join('')}</select></label><div class="training-sequence"><b id="training-preview-count">${trainingCount}</b><span>おぼえる</span><i aria-hidden="true">→</i><b id="training-preview-choices">${mode.choices}</b><span>から えらぶ</span></div></div>
      ${trainingMode === 'battle' ? `<div class="battle-setup"><label for="battle-players">あそぶ にんずう<select id="battle-players">${[2,3,4,5,6,7,8].map(n=>`<option value="${n}" ${n===battlePlayerCount?'selected':''}>${n}にん</option>`).join('')}</select></label><label for="battle-first">はじめの ひと<select id="battle-first">${Array.from({length:battlePlayerCount},(_,i)=>`<option value="${i}" ${i===battleFirstPlayer?'selected':''}>${rematchNames ? escape(rematchNames[i]) : `プレイヤー ${i+1}`}</option>`).join('')}</select></label>${rematchNames ? '<button id="battle-new-members" class="quiet-button">メンバーを かえる</button>' : ''}</div>` : ''}
      <div class="action-group"><button id="training-start" class="primary">${trainingMode === 'battle' ? (rematchNames ? 'おなじ メンバーで はじめる' : 'ネームを うけとる') : 'ミッションを はじめる'}</button></div><p id="loading-status" role="status"></p></section>`;
    for (const mode of ['solo','battle']) bind(`#training-${mode}`, 'click', () => { trainingMode=mode; if(mode==='solo') rematchNames=null; renderTrainingIntro(); app.querySelector(`#training-${mode}`).focus({preventScroll:true}); });
    bind('#battle-players', 'change', event => {
      const count=Number(event.target.value); if (!Number.isInteger(count)||count<2||count>8) return;
      if(count!==battlePlayerCount) rematchNames=null;
      battlePlayerCount=count; battleFirstPlayer=Math.min(battleFirstPlayer,count-1);
      renderTrainingIntro(); app.querySelector('#battle-players').focus({preventScroll:true});
    });
    bind('#battle-new-members', 'click', () => {
      rematchNames=null; renderTrainingIntro(); app.querySelector('#battle-players').focus({preventScroll:true});
    });
    bind('#battle-first', 'change', event => { const index=Number(event.target.value); if(Number.isInteger(index)&&index>=0&&index<battlePlayerCount) battleFirstPlayer=index; });
    bind('#training-size', 'change', event => {
      const count = Number(event.target.value);
      const mode = AgentTraining.modes.find(mode => mode.count === count);
      if (!mode) return;
      trainingCount = count;
      app.querySelector('#training-preview-count').textContent = count;
      app.querySelector('#training-preview-choices').textContent = mode.choices;
      announce(`${count}この しょうこひんを おぼえよう。`);
    });
    bind('#training-start', 'click', startTraining); 
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  async function startTraining() {
    if (phase !== 'training-intro') return;
    phase = 'loading'; const token = ++loadingToken;
    app.querySelectorAll('button,select').forEach(button => { button.disabled = true; });
    app.querySelector('#loading-status').textContent = 'じゅんび している…';
    try {
      void sound.unlock(); await preloadTheme(); if (token !== loadingToken) return;
      training = !trainingPractice && trainingMode === 'battle'
        ? new AgentBattle.MemoryBattle(items().map(item => item.id), {count:trainingCount,players:battlePlayerCount,firstPlayer:battleFirstPlayer,agentNames:rematchNames})
        : new AgentTraining.MemoryTraining(items().map(item => item.id), {count:trainingCount,practice:trainingPractice});
      trainingPage = 0;
      soloAttempt=!trainingPractice&&!isBattle()?new AgentRecords.SoloAttempt({count:trainingCount,theme:settings.theme,now:clock.now}):null;
      soloAttempt?.setVisible(!document.hidden);
      if (isBattle() && training.phase==='identifying') renderBattleIdentity();
      else { startTrainingCountdown(); if (document.hidden) background(); }
    } catch { if(trainingPractice) renderPracticeIntro(); else renderTrainingIntro(); app.querySelector('#loading-status').textContent = 'しょうこひんを よみこめなかった。もういちど ためしてね。'; }
  }
  function startTrainingCountdown() {
    stopTimers(); phase = 'training-countdown'; screen('training'); sound.setScene('practice');
    app.innerHTML = `<section class="training-game"><div class="mission-header"><div><p class="eyebrow">${trainingPractice?'れんしゅう':'ミッション'}</p><h1>${isBattle() ? 'みんなで ' : ''}${training.maxScore}この しょうこひんを おぼえよう</h1></div><button id="training-pause" class="quiet-button">ひとやすみ</button></div><div class="stage flash-stage"><div class="training-countdown"><div id="training-count" class="countdown-number">3</div>${trainingPractice?'<p>まずは しょうこひんが でる。あとで いちらんを みられる。</p>':''}</div><div id="training-cover" class="cover" hidden></div></div></section>`;
    bind('#training-pause', 'click', pauseTraining); let count = 3;
    const tick = () => {
      if (phase !== 'training-countdown') return;
      app.querySelector('#training-count').textContent = count; sound.effect('countdown'); announce(`じゅんび、${count}`);
      countdownTimer = clock.setTimeout(() => { if (--count > 0) tick(); else { training.start(); renderTrainingFlash(); } }, 700);
    }; tick();
  }
  function renderTrainingFlash(duration = trainingFlashDuration) {
    stopTimers(); phase = 'training-flash'; screen('training'); sound.setScene('practice');
    const item = byId(training.current), number = training.index + 1;
    app.innerHTML = `<section class="training-game"><div class="mission-header"><div><p class="eyebrow">${trainingPractice?'れんしゅう':'ミッション'} / フラッシュ</p><h1>${number}<small> / ${training.maxScore}</small></h1></div><button id="training-pause" class="quiet-button">ひとやすみ</button></div><div class="stage flash-stage"><div id="flash-image" class="flash-image" style="--flash-time:${duration}ms">${picture(item)}</div><div class="flash-meter" role="progressbar" aria-label="でてきた かず" aria-valuenow="${number}" aria-valuemin="0" aria-valuemax="${training.maxScore}"><span style="width:${number / training.maxScore * 100}%"></span></div><div id="training-cover" class="cover" hidden></div></div>${trainingPractice?'<p class="training-hint">いまは みるだけ。あとで ぜんぶの しょうこひんを ゆっくり みられる。</p>':''}</section>`;
    bind('#training-pause', 'click', pauseTraining); announce(`${number}こめ。${item.name}。`); sound.effect('scene');
    deadline = clock.now() + duration;
    countdownTimer = clock.setTimeout(() => {
      if (phase !== 'training-flash') return;
      if (training.advance()) renderTrainingFlash();
      else renderTrainingOverview();
    }, duration);
  }
  function pauseTraining() {
    if (phase !== 'training-flash' && phase !== 'training-countdown') return;
    trainingResume = { phase, remaining: Math.max(1, deadline - clock.now()) };
    stopTimers(); phase = 'training-paused'; sound.setScene('silent');
    const image = app.querySelector('#flash-image'); if (image) image.hidden = true;
    const cover = app.querySelector('#training-cover'); cover.hidden = false;
    cover.innerHTML = '<h2>ひとやすみ</h2><p>しょうこひんの じゅんばんと じかんは とまっている。</p><div class="action-group"><button id="training-resume" class="primary">つづける</button></div>';
    app.querySelector('#training-pause').disabled = true;
    bind('#training-resume', 'click', () => { if (trainingResume.phase === 'training-countdown') startTrainingCountdown(); else renderTrainingFlash(trainingResume.remaining); });
     app.querySelector('#training-resume').focus({ preventScroll: true });
  }
  function renderTrainingRecall() {
    if (training.phase==='reviewing') { renderTrainingOverview(); return; }
    if (isBattle()) { if (training.phase==='handoff') renderBattleHandoff(); else renderBattleRecall(); return; }
    stopTimers(); phase = 'training-recall'; screen('training'); sound.setScene('practice');
    const page = training.page(trainingPage);
    app.innerHTML = `<section class="training-recall ${trainingPractice?'training-practice':''}"><div class="mission-header"><div><p class="eyebrow">${trainingPractice?'れんしゅう':'ミッション'} / かくほ</p><h1>でてきた しょうこひんを とろう</h1></div><div class="training-score">かくほ <b id="training-score">${training.score}</b><small> / ${training.maxScore}</small></div></div>${trainingPractice?'<p class="training-hint">XXX：おぼえた 3こだけを とれ。れんしゅうは やりなおせる。</p>':''}
      <div class="stage training-choice-stage"><div class="stage-top"><span>きおくを しょうごうせよ</span><span id="training-page-label">${trainingPage + 1} / ${training.pageCount} ページ</span></div><div id="training-items" class="training-items">${itemButtons(page, training.secured)}</div></div>
      <div class="training-pager" ${trainingPractice?'hidden':''}><button id="training-prev" class="secondary" ${trainingPage === 0 ? 'disabled' : ''}>← まえの ページ</button><span>${trainingPage * 10 + 1}–${Math.min(trainingPage * 10 + 10,training.choices.length)} / ${training.choices.length}</span><button id="training-next" class="secondary" ${trainingPage === training.pageCount - 1 ? 'disabled' : ''}>つぎの ページ →</button></div>
      <p id="training-feedback" class="practice-feedback" role="status">${trainingPractice?'おぼえている しょうこひんだけを かくほせよ。':''}</p><div class="training-end"><button id="training-finish" class="quiet-button">${trainingPractice?'いちらんを もういちど みる':'ここまでで おわる'}</button></div></section>`;
    app.querySelectorAll('#training-items .item').forEach(button => button.addEventListener('click', () => {
      if (phase !== 'training-recall' || !training.page(trainingPage).includes(button.dataset.id)) return;
      const id = button.dataset.id, action = training.take(id);
      if (action.kind === 'retry') {
        const message=`${byId(id).name}は、いちらんに なかった。れんしゅうなので、もういちど えらぼう。`;
        app.querySelector('#training-feedback').textContent=message; sound.effect('ui'); announce(message); return;
      }
      if (action.kind === 'busted') { saveSoloAttempt(); disconnect(renderTrainingResult); return; }
      if (action.kind !== 'secured') return;
      markCaptured(button, id); const score = app.querySelector('#training-score'); score.textContent = training.score;
      app.querySelector('#training-feedback').textContent = 'きおくと いっち。かくほ。';
      sound.effect('secured'); effects.capture(button, score); announce(`${byId(id).name}を かくほ。いま ${training.score}てん。`);
      if(training.perfect)saveSoloAttempt();
      if (training.perfect) showCompletion({ perfect: true, heading: trainingPractice?'れんしゅう かんりょう':`${training.maxScore}こ すべて かくほ`, detail: `${trainingPractice?'れんしゅう':'ミッション'} / ${training.score}てん`, message: 'いちど みた すべてを おぼえていたな。\nみごとだ、エージェント。' }, trainingPractice?renderPracticeComplete:renderTrainingResult);
    }));
    const move = change => { if (phase !== 'training-recall') return; trainingPage += change; renderTrainingRecall(); app.querySelector(change > 0 ? '#training-next' : '#training-prev').focus({ preventScroll: true }); };
    bind('#training-prev', 'click', () => { if (trainingPage > 0) move(-1); });
    bind('#training-next', 'click', () => { if (trainingPage < training.pageCount - 1) move(1); });
    bind('#training-finish', 'click', () => {
      if(phase!=='training-recall') return;
      if(trainingPractice) { if(training.reviewAgain()) renderTrainingOverview(); }
      else if (training.finish()) { saveSoloAttempt(); renderTrainingResult(); }
    });
    announce(`${trainingPage + 1}ページ。かくほ ${training.score}こ。`);
  }
  function renderTrainingResult() {
    if (isBattle()) { renderBattleResult(); return; }
    stopTimers(); phase = 'training-result'; screen('result'); sound.setScene('silent');
    const wrong = training.mistake ? byId(training.mistake) : null;
    saveSoloAttempt();
    const saved=soloAttempt?.record;
    app.innerHTML = `<section class="debrief report training-report ${training.perfect ? 'report-perfect' : ''}"><div class="report-meta"><span>きおくの ほうこくしょ</span><span>ミッション</span></div><div class="result-heading"><div><p class="eyebrow">${training.perfect ? 'パーフェクト' : wrong ? 'ミッション しっぱい' : 'かくほを おえた'}</p><h1>${training.perfect ? 'すべて おもいだした。' : 'きおくの きろく'}</h1></div></div><div class="result-scores"><div class="result-score"><span>スコア</span><strong>${training.score}<small> / ${training.maxScore}</small></strong></div><div class="result-score"><span>のこった しょうこひん</span><strong>${training.maxScore - training.score}<small>こ</small></strong></div></div>
      ${wrong ? `<section class="mistake-proof"><figure class="evidence-photo">${picture(wrong)}</figure><div><h2>「${escape(wrong.name)}」は、でていなかった。</h2><p>でてきた ${training.maxScore}こは、したの きろくで たしかめられる。</p></div></section>` : ''}
      <div class="result-actions"><p>${training.perfect ? `${training.maxScore}この きおく、すべて しょうごうできた。` : `${training.score}この きおくを かくほした。`}</p><div class="action-group"><button id="training-again" class="primary">もういちど</button></div></div>
      <section class="history"><h2>でてきた ${training.maxScore}この しょうこひん</h2><p>✓ かくほずみ</p><div class="training-history">${training.sequence.map((id,index)=>`<figure class="training-evidence ${training.secured.has(id) ? 'taken' : ''}">${picture(byId(id))}<figcaption>${index + 1}<span>${training.secured.has(id) ? '✓ かくほ' : 'とっていない'}</span></figcaption></figure>`).join('')}</div></section></section>`;
    if(saved)app.querySelector('.result-scores').insertAdjacentHTML('afterend',`<section class="solo-time-report" aria-label="じかんの きろく"><dl><div><dt>おぼえた じかん</dt><dd>${durationText(saved.memoryMs)}</dd></div><div><dt>えらんだ じかん</dt><dd>${durationText(saved.selectionMs)}</dd></div></dl><div class="record-saved-line"><p>${recordBook.persistent?'かくほすうと じかんを ほぞんした。':'きろくを ほぞんできなかった。'}</p><button id="result-records" class="quiet-button">これまでの きろく</button></div></section>`);
    bind('#result-records','click',()=>renderSoloRecords(settings.theme,String(training.maxScore)));
    bind('#training-again', 'click', renderTrainingIntro);
    window.scrollTo({ top: 0, behavior: 'instant' }); announce(`ミッション しゅうりょう。スコア ${training.score}てん。`); app.querySelector('#training-again').focus({ preventScroll: true });
  }

  const playerColors = ['#d7ca8c','#92c7c1','#c4a9d4','#d1a17c','#9dbb7e','#9eafd3','#d5aab5','#b6c6aa'];

  function renderBattleIdentity() {
    if (!isBattle() || !['identifying','ready'].includes(training.phase)) return;
    stopTimers(); phase='training-identity'; screen('training'); sound.setScene('lobby');
    const currentBattle=training;
    if(training.phase==='ready') {
      app.innerHTML=`<section class="battle-handoff battle-team-ready"><p class="eyebrow">エージェント とうろく かんりょう</p><h1 tabindex="-1" id="battle-identity-title">みんな、そろったな。</h1><div class="battle-roster">${training.players.map(player=>`<div class="battle-player" style="--player-color:${playerColors[player.id]}"><small class="battle-seat">プレイヤー ${player.id+1}</small><strong>${escape(player.name)}</strong><span>✓ かくにんずみ</span></div>`).join('')}</div><p>はじめは <strong>${escape(training.currentPlayer.name)}</strong>の ばん。</p><div class="action-group"><button id="battle-memorize" class="primary">みんなで おぼえる</button><button id="battle-setup-back" class="secondary">せっていに もどる</button></div></section>`;
      bind('#battle-memorize','click',()=>{
        if(phase!=='training-identity'||training!==currentBattle||training.phase!=='ready') return;
        startTrainingCountdown(); if(document.hidden) background();
      });
      announce('みんなの ネームを かくにんした。じゅんびが できたら、みんなで おぼえる。');
    } else {
      const index=training.confirmIndex, player=training.players[index];
      sound.setScene('identity');
      app.innerHTML=`<section class="battle-handoff agent-identity" data-appointment="receiving" style="--player-color:${playerColors[index]}">
        <div class="agent-file-meta"><span class="agent-channel"><i aria-hidden="true"></i>ひみつの つうしん</span><span>${String(index+1).padStart(2,'0')} / ${String(training.players.length).padStart(2,'0')}</span></div>
        <div class="agent-clearance" aria-hidden="true"><svg viewBox="0 0 64 64"><path d="M32 4 53 15v22L32 59 11 37V15Z"/><path d="m21 39 11-20 11 20M26 31h12"/><path class="agent-clearance-orbit" d="M6 22V10h12m28 0h12v12M6 42v12h12m28 0h12V42"/></svg></div>
        <p class="eyebrow">プレイヤー ${index+1}へ</p><h1 id="battle-identity-title" tabindex="-1">きみの エージェントネームは</h1>
        <div class="agent-name-window"><div class="agent-name-mask" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div><p class="agent-assigned-name" id="agent-assigned-name" data-language-ignore hidden>${escape(player.name)}</p><span class="agent-name-scan" aria-hidden="true"></span></div>
        <p class="agent-name-ending" id="agent-name-ending" aria-hidden="true">だ。</p>
        <div class="agent-authorization"><span class="agent-authorization-line" aria-hidden="true"></span><p id="agent-identity-status">つうしんを じゅしんちゅう</p><span class="agent-authorization-line" aria-hidden="true"></span></div>
        <div class="agent-directive"><span>XXX</span><p>きみを、エージェントに にんめいする。</p></div>
        <ol class="agent-confirm-progress" aria-label="ネームの かくにん">${training.players.map(p=>`<li class="${p.confirmed?'confirmed':p.id===index?'checking':''}" aria-label="プレイヤー ${p.id+1}、${p.confirmed?'かくにんずみ':p.id===index?'かくにんちゅう':'これから'}">${p.confirmed?'✓':p.id+1}</li>`).join('')}</ol>
        <div class="action-group"><button id="battle-name-confirm" class="primary" disabled>つうしんを かくにんちゅう</button><button id="battle-setup-back" class="secondary">せっていに もどる</button></div><p class="handoff-note">プレイヤー ${index+1}が、かくにん。</p></section>`;
      const panel=app.querySelector('.agent-identity'), confirmButton=app.querySelector('#battle-name-confirm');
      const stages={receiving:'つうしんを じゅしんちゅう',verifying:'あんごうを しょうごうちゅう',revealed:'ネームを かくてい',appointed:'にんめい かんりょう',accepted:'にんめいを うけた'};
      appointment.present({
        onStage(stage) {
          panel.dataset.appointment=stage;
          const revealed=['revealed','appointed','accepted'].includes(stage);
          app.querySelector('#agent-assigned-name').hidden=!revealed;
          app.querySelector('#agent-name-ending').setAttribute('aria-hidden',!revealed);
          app.querySelector('#agent-identity-status').textContent=stages[stage];
          confirmButton.disabled=stage!=='appointed';
          confirmButton.textContent=stage==='accepted'?'かくにんずみ':stage==='appointed'?'かくにんした':'つうしんを かくにんちゅう';
        },
        onReady() { announce(`プレイヤー ${index+1}。きみの エージェントネームは、${player.name}だ。きみを、エージェントに にんめいする。かくにんしたを おしてね。`); }
      });
      bind('#battle-name-confirm','click',()=>{
        if(phase!=='training-identity'||training!==currentBattle||!appointment.ready||!training.confirmAgent(index)) return;
        appointment.confirm(()=>{ if(phase==='training-identity'&&training===currentBattle) renderBattleIdentity(); });
      });
    }
    bind('#battle-setup-back','click',renderTrainingIntro);
    window.scrollTo({top:0,behavior:'instant'});
    app.querySelector('#battle-identity-title').focus({preventScroll:true});
  }

  function battleRoster() {
    return training.players.map(player => `<div class="battle-player ${!player.active ? 'out' : ''} ${training.phase !== 'complete' && training.currentPlayer.id === player.id ? 'current' : ''} ${training.winner === player.id ? 'winner' : ''}" style="--player-color:${playerColors[player.id]}"><small class="battle-seat">プレイヤー ${player.id+1}</small><strong>${escape(player.name)}</strong><span>${training.winner === player.id ? 'しょうり' : !player.active ? 'だつらく' : training.phase === 'complete' ? 'しゅうりょう' : training.currentPlayer.id === player.id ? 'いまの ばん' : 'たいき'} / ${player.captures}こ かくほ</span></div>`).join('');
  }
  function battleTurnDescription(entry) {
    if (!entry) return '';
    if (entry.outcome === 'wrong') return `でていない「${byId(entry.item).name}」を えらんで、だつらく。`;
    if (entry.outcome === 'no-capture') return 'この ばんで 1こも かくほせず、リタイアして だつらく。';
    if (entry.outcome === 'last') return 'さいごの しょうこひんを かくほして、しょうり。';
    return 'つぎの エージェントへ こうたい。';
  }
  function battleAgentReports() {
    return training.players.map(player=>{
      const entries=training.turnHistory.filter(entry=>entry.player===player.id);
      // Each agent's evidence comes from their own history, not the last global mistake.
      const ending=entries.find(entry=>entry.outcome==='wrong'||entry.outcome==='no-capture');
      const won=training.winner===player.id, state=won?'winner':ending?'out':'finished';
      const outcome=won?training.winReason:ending?.outcome||(entries.length?'finished':'no-turn');
      const reason=won?(training.winReason==='last'?'さいごの しょうこひんを かくほした。':'さいごの ひとりまで のこった。')
        :ending?.outcome==='wrong'?'でていない しょうこひんを えらんだ。'
        :ending?.outcome==='no-capture'?'この ばんで 1こも かくほせず、リタイアした。'
        :entries.length?'だつらくせずに、たいせんが おわった。':'じぶんの ばんが くるまえに、たいせんが おわった。';
      const wrong=ending?.outcome==='wrong'?byId(ending.item):null;
      return `<article class="agent-record ${state}" data-agent-record="${player.id}" data-outcome="${outcome}" aria-labelledby="agent-record-name-${player.id}">
        <div class="agent-record-top"><div class="agent-record-person"><small>プレイヤー ${player.id+1}</small><h3 id="agent-record-name-${player.id}" data-language-ignore>${escape(player.name)}</h3></div><div class="agent-record-count"><span>ごうけい</span><strong>${player.captures}<small>こ</small></strong><span>かくほ</span></div></div>
        <div class="agent-record-state"><span class="agent-record-stamp">${won?'しょうり':ending?'だつらく':'だつらくなし'}</span>${ending?`<small>${ending.turn}ばんめの てばん</small>`:''}</div>
        <p class="agent-record-reason">${reason}</p>
        ${wrong?`<figure class="agent-record-evidence">${picture(wrong,'aria-hidden="true"')}<figcaption><small>えらんだ しょうこひん</small><span>${escape(wrong.name)}</span></figcaption></figure>`:''}
      </article>`;
    }).join('');
  }

  function renderTrainingOverview() {
    if(training.phase!=='reviewing') return;
    stopTimers(); phase='training-overview'; screen('training'); sound.setScene('practice');
    const currentTraining=training, together=isBattle(), doneLabel=together ? 'みんな おぼえた' : 'おぼえた';
    soloAttempt?.activate('memory');
    app.innerHTML=`<section class="training-study ${trainingPractice?'training-practice':''}" aria-labelledby="training-study-title"><div class="mission-header"><div><p class="eyebrow">${trainingPractice?'れんしゅう':'ミッション'} / ${together ? 'みんなで おぼえる' : 'おぼえる'}</p><h1 id="training-study-title" tabindex="-1">この ${training.maxScore}こを おぼえよう</h1></div><span class="training-study-total">${training.maxScore}こ / いちらん</span></div>${trainingPractice?'<p class="training-study-guide">じかんせいげんは ない。じゆうに みて おぼえよう。</p>':''}<ol class="training-study-grid" aria-label="おぼえる しょうこひんの いちらん">${training.sequence.map((id,index)=>`<li><figure>${picture(byId(id))}<figcaption>${index+1}</figcaption></figure></li>`).join('')}</ol><div class="training-study-actions"><p>${trainingPractice?'すすむと いちらんは かくれる。':'じかんせいげん なし'}</p><button id="training-study-done" class="primary">${doneLabel}</button></div></section>`;
    bind('#training-study-done','click',()=>{
      if(phase!=='training-overview'||training!==currentTraining||!training.completeOverview()) return;
      soloAttempt?.activate('selection');
      sound.effect('scene'); renderTrainingRecall();
      window.scrollTo({top:0,behavior:'instant'});
    });
    window.scrollTo({top:0,behavior:'instant'});
    app.querySelector('#training-study-title').focus({preventScroll:true});
    announce(`でてきた ${training.maxScore}この しょうこひんを ぜんぶ みられる。じかんせいげんは ない。おぼえたら、${doneLabel}を おしてね。`);
  }

  function renderBattleHandoff() {
    if(!isBattle()||training.phase!=='handoff')return;
    stopTimers(); phase='training-handoff'; screen('training'); sound.setScene('handoff');
    const currentBattle=training, token=training.turnNumber, previous=training.turnHistory.at(-1), player=training.currentPlayer;
    const from=previous?training.players[previous.player]:null;
    app.innerHTML=`<section class="battle-handoff agent-handoff" data-handoff="routing" style="--player-color:${playerColors[player.id]}" aria-labelledby="battle-handoff-title">
      <div class="handoff-meta"><span>${previous?'エージェント こうたい':'ミッション かいし'}</span><span>${token}ばんめ</span></div>
      <div class="handoff-previous">${from?`<span data-language-ignore>${escape(from.name)}</span><small>${previous.outcome==='pass'?`${previous.captures}こ かくほして、こうたい。`:'だつらく。つぎの エージェントへ。'}</small>`:'ミッションを かいしする。'}</div>
      <div class="handoff-signal" aria-hidden="true"><i></i><span></span><i></i></div>
      <p class="eyebrow">${previous?'つぎの エージェント':'さいしょの エージェント'}</p>
      <p class="handoff-seat">プレイヤー ${player.id+1}</p>
      <h1 id="battle-handoff-title" tabindex="-1"><span class="handoff-name" data-language-ignore>${escape(player.name)}</span><small>の ばん</small></h1>
      <p id="handoff-status" class="handoff-status">つうしんを きりかえちゅう</p>
      <div class="handoff-order"><span>XXX</span><p>きおくを しんじて、かくほせよ。</p></div>
      <p class="handoff-remaining">のこり <strong>${training.remaining}</strong>こ / さいごの しょうこひんで しょうり</p>
      <div class="action-group"><button id="battle-ready" class="primary" disabled>つうしんを きりかえちゅう</button></div>
      
      <div class="battle-roster">${battleRoster()}</div>
    </section>`;
    const panel=app.querySelector('.agent-handoff'), startButton=app.querySelector('#battle-ready');
    handoff.present({
      onStage(stage) {
        panel.dataset.handoff=stage;
        startButton.disabled=stage!=='ready';
        startButton.textContent=stage==='ready'?`${player.name}、はじめる`:stage==='accepted'?'かくほを かいし':'つうしんを きりかえちゅう';
        app.querySelector('#handoff-status').textContent={routing:'つうしんを きりかえちゅう',called:'エージェントを よびだし',ready:'つうしん りょうこう / そうさを まつ',accepted:'つうしん かくにん / かくほを かいし'}[stage];
      },
      onReady() { announce(`つぎは、${player.name}の ばん。プレイヤー ${player.id+1}。のこり ${training.remaining}こ。じゅんびが できたら、はじめるを おしてね。`); }
    });
    bind('#battle-ready','click',()=>{
      if(phase!=='training-handoff'||training!==currentBattle||training.turnNumber!==token||!handoff.ready)return;
      if(handoff.confirm(()=>{
        if(phase!=='training-handoff-starting'||training!==currentBattle||training.turnNumber!==token||!training.beginTurn())return;
        renderBattleRecall(true); window.scrollTo({top:0,behavior:'instant'});
        app.querySelector('#battle-turn-title').focus({preventScroll:true});
      }))phase='training-handoff-starting';
    });
    
    window.scrollTo({top:0,behavior:'instant'});
    app.querySelector('#battle-handoff-title').focus({preventScroll:true});
  }
  function battleItemMarkup(page) {
    return page.map((id,index)=>{
      const captured=training.secured.has(id), rejected=training.rejected.has(id), owner=training.claimedBy.get(id);
      const label=captured ? `${byId(id).name}は ${training.players[owner].name}が かくほずみ` : rejected ? `${byId(id).name}は はずれ` : `${byId(id).name}を とる`;
      return `<button class="item ${captured?'captured':''} ${rejected?'rejected':''}" data-id="${id}" aria-label="${escape(label)}" aria-keyshortcuts="${index===9?'0':index+1}" ${captured||rejected?'disabled':''}>${picture(byId(id),'aria-hidden="true"')}${captured ? `<span class="capture-mark"><b>✓</b>かくほ</span><span class="battle-owner">${training.players[owner].name}</span>` : rejected ? '<span class="rejected-mark">× はずれ</span>' : ''}</button>`;
    }).join('');
  }
  function renderBattleRecall(enter=false) {
    if (training.phase!=='recalling') return;
    stopTimers();phase='training-recall';screen('training');sound.setScene('practice');
    const player=training.currentPlayer, token=training.turnNumber, page=training.page(trainingPage);
    const rosterOpen=!enter && app.querySelector('#battle-team-panel')?.open;
    app.innerHTML=`<section class="training-recall battle-recall ${enter?'turn-enter':''}" style="--player-color:${playerColors[player.id]}"><div class="mission-header battle-active-agent"><div><p class="eyebrow">いまの エージェント / プレイヤー ${player.id+1}</p><h1 id="battle-turn-title" tabindex="-1"><span data-language-ignore>${escape(player.name)}</span><small>の ばん</small></h1></div><div class="battle-progress"><div class="training-score">みんなで <b id="training-score">${training.score}</b><small> / ${training.maxScore}</small></div><p>のこり <b id="battle-remaining">${training.remaining}</b>こ</p><p>このばん <b id="battle-turn-count">${training.turnCaptures}</b>こ</p></div></div>
      <details id="battle-team-panel" class="battle-team-panel" ${rosterOpen?'open':''}><summary><span>みんなの きろく</span><small>のこり ${training.players.filter(p=>p.active).length} / ${training.players.length}にん</small><span class="team-panel-toggle" aria-hidden="true"></span></summary><p class="battle-team-note">なまえ / とった かず</p><div id="battle-roster" class="battle-roster">${battleRoster()}</div></details>
      <div class="stage training-choice-stage"><div class="stage-top"><span>さいごの 1こで しょうり</span><span id="training-page-label">${trainingPage+1} / ${training.pageCount} ページ</span></div><div id="training-items" class="training-items">${battleItemMarkup(page)}</div></div>
      <div class="training-pager"><button id="training-prev" class="secondary" ${trainingPage===0?'disabled':''}>← まえの ページ</button><span>${trainingPage*10+1}–${trainingPage*10+10} / ${training.choices.length}</span><button id="training-next" class="secondary" ${trainingPage===training.pageCount-1?'disabled':''}>つぎの ページ →</button></div>
      <p id="training-feedback" class="practice-feedback" role="status"></p><div class="battle-actions"><button id="battle-end" class="${training.turnCaptures?'primary':'secondary retire-button'}">${training.turnCaptures?'ここで おえて つぎの ひとへ':'とれないので リタイア'}</button><p id="battle-end-note">${training.turnCaptures?'':'0こで おえると、だつらく。'}</p></div></section>`;
    app.querySelectorAll('#training-items .item').forEach(button=>button.addEventListener('click',()=>{
      if (phase!=='training-recall'||training.turnNumber!==token||!page.includes(button.dataset.id)) return;
      const id=button.dataset.id, action=training.take(id,token);
      if(action.kind==='ignored') return;
      if(action.kind==='eliminated') { battleEliminated(action); return; }
      markCaptured(button,id);
      button.insertAdjacentHTML('beforeend',`<span class="battle-owner">${player.name}</span>`);
      const score=app.querySelector('#training-score');score.textContent=training.score;
      app.querySelector('#battle-remaining').textContent=training.remaining;
      app.querySelector('#battle-turn-count').textContent=action.turnCaptures;
      app.querySelector('#battle-roster').innerHTML=battleRoster();
      app.querySelector('#training-feedback').textContent=`${player.name}が かくほ。のこり ${training.remaining}こ。`;
      const end=app.querySelector('#battle-end');end.textContent='ここで おえて つぎの ひとへ';end.className='primary';
      app.querySelector('#battle-end-note').textContent='';
      sound.effect('secured');effects.capture(button,score);announce(`${player.name}が ${byId(id).name}を かくほ。のこり ${training.remaining}こ。`);
      if(training.phase==='complete') finishBattle();

    }));
    const move=change=>{
      if(phase!=='training-recall'||training.turnNumber!==token) return;
      trainingPage+=change;renderBattleRecall();
      app.querySelector(change>0?'#training-next':'#training-prev').focus({preventScroll:true});
    };
    bind('#training-prev','click',()=>{if(trainingPage>0)move(-1);});
    bind('#training-next','click',()=>{if(trainingPage<training.pageCount-1)move(1);});
    bind('#battle-end','click',()=>{
      if(phase!=='training-recall')return;
      const action=training.endTurn(token);
      if(action.kind==='eliminated')battleEliminated(action);
      else if(action.kind==='handoff')renderBattleHandoff();
    });
    announce(`${player.name}の ばん。${trainingPage+1}ページ。のこり ${training.remaining}こ。`);
  }
  function battleEliminated(action) {
    const player=training.players[action.player];
    const detail=action.reason==='wrong'?'でていない しょうこひんを えらんだ':'この ばんで 1こも かくほしなかった';
    disconnect(()=>{if(training.phase==='complete')finishBattle();else renderBattleHandoff();},detail,
      {id:player.id,name:player.name,next:training.phase==='complete'?'しょうしゃを かくにんする':'つぎの エージェントへ こうたいする'});
  }
  function finishBattle() {
    if(training.phase!=='complete'||phase==='completing'||phase==='training-battle-result')return;
    const winner=training.players[training.winner],last=training.winReason==='last';
    showCompletion({victor:winner,channel:'しょうしゃ かくてい',heading:'しょうり',
      detail:last?'さいごの しょうこひんを かくほ':'さいごまで のこった エージェント',
      message:last?'さいごの いっしゅんを つかんだな。\nきみの しょうりを みとめる。':'さいごまで のこったな。\nきみの しょうりを みとめる。'},renderBattleResult);
  }
  function renderBattleResult() {
    stopTimers();phase='training-battle-result';screen('result');sound.setScene('silent');
    const winner=training.players[training.winner],last=training.winReason==='last';
    app.innerHTML=`<section class="debrief report battle-report"><div class="report-meta"><span>たいせんの ほうこくしょ</span><span>${training.players.length}にん / ${training.maxScore}こ</span></div><div class="victory-report"><p class="eyebrow">しょうしゃ かくてい</p><p class="victory-seat">プレイヤー ${winner.id+1} / エージェント</p><h1 id="victory-result-title" class="winner-name" tabindex="-1" data-language-ignore>${escape(winner.name)}</h1><p class="victory-verdict">しょうり</p><p class="victory-reason">${last?'さいごの しょうこひんを かくほして しょうり。':'さいごの ひとりまで のこって しょうり。'}</p><p class="victory-signed">きみの しょうりを みとめる。<span>— XXX</span></p></div>
      <section class="agent-records" aria-labelledby="agent-records-title"><div class="agent-records-heading"><h2 id="agent-records-title">みんなの きろく</h2><p>エージェントごとの かくほと けっか。</p></div><div class="agent-record-grid">${battleAgentReports()}</div><p class="agent-records-note">かくほした かずは きろく。いちばん おおく とった ひとが かつ、とは かぎらない。</p></section>
      <div class="result-scores"><div class="result-score"><span>みんなで かくほ</span><strong>${training.score}<small> / ${training.maxScore}</small></strong></div><div class="result-score"><span>のこった しょうこひん</span><strong>${training.remaining}<small>こ</small></strong></div><div class="result-score"><span>ばんの かず</span><strong>${training.turnHistory.length}<small>かい</small></strong></div></div>
      <div class="result-actions"><p>つぎは はじめの ひとを かえて、もういちど。</p><div class="action-group"><button id="battle-again" class="primary">はじめの ひとを かえて もういちど</button></div></div>
      <section class="battle-timeline" aria-labelledby="battle-log-title"><h2 id="battle-log-title" class="battle-log-heading">たいせんの ながれ</h2><ol class="battle-log">${training.turnHistory.map(entry=>`<li class="battle-log-entry ${entry.outcome==='wrong'||entry.outcome==='no-capture'?'out':entry.outcome==='last'?'winner':''}"><div><small class="battle-log-turn">${entry.turn}ばんめの てばん / プレイヤー ${entry.player+1}</small><strong class="battle-log-agent" data-language-ignore>${escape(training.players[entry.player].name)}</strong><p>${escape(battleTurnDescription(entry))}</p></div><span class="battle-log-captures"><small>この ばんの かくほ</small><b>${entry.captures}</b>こ</span></li>`).join('')}</ol></section>
      <section class="history"><h2>でてきた ${training.maxScore}この しょうこひん</h2><p>でた じゅんばんと、かくほした ひとの きろく。</p><div class="training-history">${training.sequence.map((id,index)=>`<figure class="training-evidence ${training.secured.has(id)?'taken':''}">${picture(byId(id))}<figcaption>${index+1}<span>${training.secured.has(id)?training.players[training.claimedBy.get(id)].name:'とっていない'}</span></figcaption></figure>`).join('')}</div></section></section>`;
    bind('#battle-again','click',()=>{
      rematchNames=training.players.map(player=>player.name);
      battleFirstPlayer=(training.firstPlayer+1)%training.players.length;
      renderTrainingIntro();
    });
    
    window.scrollTo({top:0,behavior:'instant'});announce(`${winner.name}の かち。${last?'さいごの しょうこひんを かくほ。':'さいごまで のこった。'}`);
    app.querySelector('#victory-result-title').focus({preventScroll:true});
  }

  document.addEventListener('keydown', event => {
    if(document.querySelector('#solo-records-dialog').open)return;
    if (event.repeat || /SELECT|INPUT|TEXTAREA/.test(event.target.tagName)) return;
    if ((phase === 'training-flash' || phase === 'training-countdown') && event.code === 'Escape') { event.preventDefault(); pauseTraining(); }
    else if (phase === 'training-paused' && event.code === 'Escape') { event.preventDefault(); app.querySelector('#training-resume')?.click(); }
    else if (phase === 'training-recall' && event.code === 'ArrowRight') { event.preventDefault(); app.querySelector('#training-next')?.click(); }
    else if (phase === 'training-recall' && event.code === 'ArrowLeft') { event.preventDefault(); app.querySelector('#training-prev')?.click(); }
    else if (phase === 'training-recall' && /^[0-9]$/.test(event.key)) { event.preventDefault(); app.querySelectorAll('#training-items .item')[event.key === '0' ? 9 : Number(event.key) - 1]?.click(); }
  });
  function background() {
    soloAttempt?.setVisible(false);
    sound.setHidden(true);
    if (lifecycle) return;
    appointment.settle();
    handoff.settle();
    if (phase === 'training-flash' || phase === 'training-countdown') pauseTraining();

    if (phase === 'disconnect' || phase === 'completing') effects.finish();
  }
  function restoreForeground() {
    sound.setHidden(document.hidden);
    soloAttempt?.setVisible(!document.hidden);
  }
  if (lifecycle) {
    const activePhases = new Set([
      'loading', 'training-countdown', 'training-flash', 'training-overview',
      'training-recall', 'training-identity', 'training-handoff',
      'training-handoff-starting', 'disconnect', 'completing'
    ]);
    lifecycle.configure({
      isActive: () => activePhases.has(phase),
      isPaused: () => phase === 'training-paused'
    });
    window.addEventListener('game-suspended', background);
    window.addEventListener('game-resumed', restoreForeground);
  } else {
    document.addEventListener('visibilitychange', () => { if (document.hidden) background(); else restoreForeground(); });
    window.addEventListener('pagehide', background);
    window.addEventListener('pageshow', restoreForeground);
  }
  window.AgentLanguage?.mount(document);
  renderHome();
})();
