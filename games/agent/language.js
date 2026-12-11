(function(root) {
  'use strict';
  const agentNames=typeof module!=='undefined'&&module.exports ? require('./agent-names.js?v=be6f67942b50').names : root.AgentNames.names;
  const itemVocabulary=typeof module!=='undefined'&&module.exports ? require('./item-vocabulary.js?v=2b2dd9064298') : root.AgentItemVocabulary;
  // Curated game vocabulary. Words containing non-elementary kanji (きおく,
  // だつらく, かんぺき, etc.) deliberately stay in kana. Names are never changed.
  const vocabulary=Object.freeze({
    ...itemVocabulary,
    'しょうこひん':'証拠品','しっぱい':'失敗','ほぞん':'保存','さいこう':'最高','さいきん':'最近','ふん':'分',
    'れんしゅう':'練習','せってい':'設定','はじめる':'始める','はじめた':'始めた','はじめて':'初めて','はじめの':'初めの',
    'もじ':'文字','かんじ':'漢字','しょうがっこう':'小学校','ならう':'習う',
    'とじる':'閉じる','つづける':'続ける','つづけて':'続けて','つぎ':'次','まえ':'前','さいご':'最後','さいしょ':'最初',
    'じぶん':'自分','ぜんいん':'全員','ぜんぶ':'全部','すべて':'全て','おなじ':'同じ','べつ':'別','にんずう':'人数',
    'ひとやすみ':'ひと休み','じかんせいげん':'時間制限','じかん':'時間','びょう':'秒','じゅんばん':'順番','じゅん':'順',
    'おぼえ':'覚え','おもいだ':'思い出','かくほずみ':'確保済み','かくにんずみ':'確認済み','かくほ':'確保','かくにん':'確認','かくてい':'確定',
    'しょうり':'勝利','しょうしゃ':'勝者','たいせん':'対戦','さくせん':'作戦','たっせい':'達成','けっか':'結果',
    'ごうけい':'合計','きろく':'記録','ほうこくしょ':'報告書','しょうごう':'照合',
    'じゅんび':'準備','こうたい':'交代','じゆう':'自由','しゅるい':'種類','ばめん':'場面','がめん':'画面','いちらん':'一覧',
    'くんれん':'訓練','ひみつ':'秘密','つうしん':'通信','どうぐ':'道具','さくせんしつ':'作戦室','りょうこう':'良好',
    'そうさ':'操作','なまえ':'名前','とうろく':'登録','おんがく':'音楽','こうかおん':'効果音','おおきさ':'大きさ',
    'じゅしん':'受信','あんごう':'暗号','にんめい':'任命',
    'よびだし':'呼び出し','かいし':'開始',
    'はやさ':'速さ','すばやく':'すばやく','えらぶ':'選ぶ','えらん':'選ん','みぢかな':'身近な','むずかしさ':'難しさ',
    'ただしく':'正しく','ただしい':'正しい','しんじ':'信じ','のこり':'残り','のこった':'残った','のこって':'残って','のこる':'残る','のこれ':'残れ',
    'とりのがし':'取りのがし','とりちがえ':'取りちがえ','みおくり':'見送り','みおくった':'見送った','みおくろう':'見送ろう',
    'とった':'取った','とって':'取って','とる':'取る','とれた':'取れた','とれない':'取れない','とれる':'取れる',
    'でてきた':'出てきた','でている':'出ている','でていない':'出ていない','でていた':'出ていた','でた':'出た','でる':'出る',
    'みせる':'見せる','みせた':'見せた','みられる':'見られる','みる':'見る','みて':'見て','みた':'見た','みえ':'見え',
    'おして':'おして','おした':'おした','おす':'おす','かず':'数','うけとる':'受け取る','うけとった':'受け取った',
    'かぞえ':'数え','かえた':'変えた','かえて':'変えて','かわる':'変わる','すすむ':'進む','すすめ':'進め','すすん':'進ん',
    'きこえる':'聞こえる','こえ':'声','おえる':'終える','おえて':'終えて','おえた':'終えた','おわる':'終わる','おわった':'終わった',
    'かち':'勝ち','かつ':'勝つ','たいき':'待機','の ばん':'の 番','いまの':'今の','こいじょう':'個以上','なんこ':'何個','にている':'似ている',
    'やりなおす':'やり直す','やりなおせる':'やり直せる','ためして':'試して','ためす':'試す','もういちど':'もう一度',
    'ほんばん':'本番','ひだりうえ':'左上','ひだり':'左','みぎ':'右','ちゅうし':'中止','けつだん':'決断',
    'あぶなく':'危なく','あずかった':'あずかった','そなえよう':'備えよう','みきわめ':'見きわめ',
    'とくべつ':'特別','まいかい':'毎回','あそぶ':'遊ぶ','あそびかた':'遊び方',
    'えを':'絵を','えが':'絵が','えは':'絵は','えで':'絵で','えも':'絵も','えの':'絵の','えだけ':'絵だけ',
    'ひとが':'人が','ひとに':'人に','ひとの':'人の','ひとへ':'人へ','ひとを':'人を',
    'おと あり':'音 あり','おと なし':'音 なし','おとの':'音の','つかう':'使う','つかって':'使って'
  });
  const protectedNames=new Set(agentNames);
  const escapeRegex=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const pattern=new RegExp([...new Set([...agentNames,...Object.keys(vocabulary)])].sort((a,b)=>b.length-a.length).map(escapeRegex).join('|'),'g');
  function convert(text,mode) {
    if(mode!=='kanji') return text;
    return text.replace(pattern,word=>protectedNames.has(word)?word:vocabulary[word])
      .replace(/(^|\s)え(?=[\s。、]|$)/g,'$1絵')
      .replace(/(\d)にん/g,'$1人')
      .replace(/(\d)こ(?=[\sのをがでにと。、]|$)/g,'$1個');
  }
  class TextMode {
    constructor(document,storage) {
      this.document=document;this.storage=storage;this.mode='kana';this.sources=new WeakMap();
      try {if(storage?.getItem('agent-text-mode-v1')==='kanji')this.mode='kanji';} catch {}
      const Observer=document.defaultView.MutationObserver;
      this.observer=new Observer(()=>this.refresh());
      document.addEventListener('click',event=>{
        const target=event.target.closest?.('#text-mode-button,[data-text-mode]');
        if(!target)return;
        this.setMode(target.id==='text-mode-button'?(this.mode==='kana'?'kanji':'kana'):target.dataset.textMode);
      });
      this.refresh();
    }
    setMode(mode) {
      if(!['kana','kanji'].includes(mode))return;
      this.mode=mode;
      try{this.storage?.setItem('agent-text-mode-v1',mode);}catch{}
      this.refresh();
    }
    translate(node,key,value,write) {
      let entries=this.sources.get(node);
      if(!entries){entries=new Map();this.sources.set(node,entries);}
      const previous=entries.get(key),source=previous&&value===previous.rendered?previous.source:value;
      const rendered=convert(source,this.mode);entries.set(key,{source,rendered});
      if(rendered!==value)write(rendered);
    }
    refresh() {
      this.observer.disconnect();
      const doc=this.document,ignore='script,style,noscript,[data-language-ignore]';
      const walker=doc.createTreeWalker(doc.body,4);let node;
      while((node=walker.nextNode())) {
        if(!node.parentElement?.closest(ignore))this.translate(node,'text',node.nodeValue,value=>{node.nodeValue=value;});
      }
      for(const el of doc.body.querySelectorAll('[aria-label],[aria-description],[title],[alt]')) {
        if(el.closest(ignore))continue;
        for(const attr of ['aria-label','aria-description','title','alt']) {
          if(el.hasAttribute(attr))this.translate(el,attr,el.getAttribute(attr),value=>el.setAttribute(attr,value));
        }
      }
      doc.body.dataset.textMode=this.mode;
      const toggle=doc.querySelector('#text-mode-button');
      if(toggle){toggle.textContent=this.mode==='kana'?'もじ：ひらがな':'文字：漢字';toggle.setAttribute('aria-label',this.mode==='kana'?'かんじモードに かえる':'ひらがなモードに変える');toggle.setAttribute('aria-pressed',String(this.mode==='kanji'));}
      for(const el of doc.querySelectorAll('[data-text-mode]'))el.setAttribute('aria-pressed',String(el.dataset.textMode===this.mode));
      this.observer.observe(doc.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['aria-label','aria-description','title','alt']});
    }
  }
  function mount(document) {
    let storage;try{storage=document.defaultView.localStorage;}catch{}
    return new TextMode(document,storage);
  }
  const api={convert,vocabulary,itemVocabulary,TextMode,mount};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.AgentLanguage=api;
})(typeof window==='undefined'?globalThis:window);
