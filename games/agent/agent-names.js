(function(root) {
  'use strict';
  const {shuffle}=typeof module!=='undefined'&&module.exports ? require('./engine.js?v=14590ff08af2') : root.AgentEngine;
  // Mix unrelated creatures, sounds, actions and objects with dramatic code names.
  // Avoid insults and clusters of near-identical foods or sweets.
  const everyday=Object.freeze([
    'かまぼこ','ためいき','かぼちゃ','わに','かぶとむし','プルプル','ポコット','なまえなし','ピーチ','マウス',
    'ポッポ','プリンちゃん','ハート','タナボタ','やじるし','マメデンキ','ヨコナラビ','どんぐり','トランポリン','モグラ',
    'オフロケット','パラシュート','サボテン','エコー','アマヤドリ','ペンギン','ツナワタリ','ピンポン','ハコニワ','しゃもじ',
    'ゴゴイチ','ロケット','こもれび','ハシビロコウ','ブーメラン','おりがみ','まばたき','ヌノブクロ','モコモコ','たきび',
    'レモン','アンテナ','かげぼうし','アメンボ','カドマル','くしゃみ','ラッパ','トコトコ','ノキシタ','トンネル',
    'シーソー','タビマクラ','トビイシ','コロコロ','すなどけい','カメレオン','ランタン','ハーモニカ','ヒトマズ','ウラオモテ',
    'くらげ','ゼンマイ','バネジカケ','わたぐも','ドミノ','ワタリドリ','すいへいせん','トントン','ヘソクリ','かりのすがた'
  ]);
  const dramatic=Object.freeze([
    'ボス','エリート','かがやき','ひめ','サンダーボルト','シャドウ','エース','ジョーカー','キング','オーロラ',
    'ミラクル','ダイヤ','ゴールド','ゼロ','ファントム','ブレイズ','フロスト','ミラージュ','クロノス','ルミナス',
    'テンペスト','インフィニティ','ブラックノヴァ','ブルーフレイム','アークライト','スカーレット','スティールハート','スターゲイザー','サイレントノヴァ','オーバードライブ'
  ]);
  const names=Object.freeze([...everyday,...dramatic]);
  function assign(count,random=Math.random) {
    if(!Number.isInteger(count)||count<2||count>8) throw new Error('Choose two to eight agent names.');
    return shuffle(names,random).slice(0,count);
  }
  const api={everyday,dramatic,names,assign};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  else root.AgentNames=api;
})(typeof window==='undefined'?globalThis:window);
