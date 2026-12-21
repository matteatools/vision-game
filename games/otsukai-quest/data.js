(function(root){
const rows = [
 ['milk','ミルクや','🥛',0,0,[['ぎゅうにゅう',198,'ほん'],['スライスチーズ',238,'ふくろ'],['ピザようチーズ',298,'ふくろ'],['クリームチーズ',278,'こ'],['バター',348,'こ'],['ヨーグルト',108,'こ'],['なまクリーム',268,'こ']]],
 ['meat','にくや','🥩',1,0,[['ぎゅうにく',480,'パック'],['ぶたにく',298,'パック'],['とりにく',248,'パック'],['ぎゅうひきにく',320,'パック'],['ぶたひきにく',258,'パック'],['とりひきにく',218,'パック'],['ソーセージ',198,'ふくろ']]],
 ['veg','やおや','🥕',2,0,[['だいこん',158,'ほん'],['キャベツ',178,'こ'],['はくさい',198,'こ'],['レタス',138,'こ'],['トマト',98,'こ'],['にんじん',55,'ほん'],['じゃがいも',60,'こ'],['たまねぎ',43,'こ'],['ピーマン',38,'こ'],['もやし',29,'ふくろ']]],
 ['fish','さかなや','🐟',0,1,[['エビ',298,'パック'],['イカ',238,'はい'],['たら',158,'きれ'],['さけ',178,'きれ'],['たい',248,'きれ'],['マグロ',398,'パック'],['ぶり',198,'きれ']]],
 ['fruit','くだものや','🍎',1,1,[['いちご',398,'パック'],['ぶどう',348,'ふさ'],['マンゴー',498,'こ'],['オレンジ',98,'こ'],['ナッツ',198,'ふくろ'],['パイナップル',298,'こ'],['バナナ',128,'ふさ']]],
 ['tofu','とうふや','⬜',2,1,[['あつあげ',128,'パック'],['きぬどうふ',78,'こ'],['もめんどうふ',88,'こ'],['やきどうふ',108,'こ'],['あぶらあげ',68,'ふくろ'],['こんにゃく',98,'こ'],['いとこんにゃく',118,'ふくろ']]],
 ['bread','パンや','🍞',0,2,[['しょくパン',158,'ふくろ'],['ロールパン',168,'ふくろ'],['クロワッサン',128,'こ'],['フランスパン',218,'ほん'],['メロンパン',138,'こ'],['あんパン',118,'こ'],['クリームパン',128,'こ']]],
 ['egg','たまごや','🥚',1,2,[['しろたまご',28,'こ'],['あかたまご',35,'こ'],['うずらのたまご',15,'こ'],['ゆでたまご',48,'こ'],['おんせんたまご',58,'こ']]],
 ['noodle','めんや','🍝',2,2,[['うどん',48,'ふくろ'],['そば',68,'ふくろ'],['そうめん',158,'ふくろ'],['ちゅうかめん',78,'ふくろ'],['やきそばめん',58,'ふくろ'],['スパゲッティ',198,'ふくろ']]]
];
const shops=rows.map(([id,name,icon,x,y,items])=>({id,name,icon,x,y,products:items.map(([name,price,unit],i)=>({id:id+i,shop:id,name,price,unit}))}));
const products=Object.fromEntries(shops.flatMap(s=>s.products).map(p=>[p.id,p]));
for(const s of shops)s.image=`assets/town/${s.id}.webp`;
for(const p of Object.values(products))p.image=`assets/food/${p.id}.webp`;
// A single street: shops stand on either side, home at its near end.
shops.forEach((s,i)=>{s.x=i%2===0?-1:1;s.y=4-Math.floor(i/2);s.side=s.x<0?'left':'right';});
const recipes=[
 {id:'toast',name:'あさのトースト',order:{bread0:1,milk0:1}},
 {id:'banana',name:'バナナヨーグルト',order:{fruit6:1,milk5:2}},
 {id:'burger',name:'ハンバーグ',order:{meat3:2,veg7:1,egg0:2}},
 {id:'porkburger',name:'ぶたにくのハンバーグ',order:{meat4:2,veg7:2,egg1:1}},
 {id:'stew',name:'クリームシチュー',order:{meat2:1,veg6:2,veg5:1,milk0:1}},
 {id:'yakisoba',name:'やきそば',order:{noodle4:2,meat1:1,veg1:1,veg9:1}},
 {id:'tofusoup',name:'とうふスープ',order:{tofu1:1,veg0:1}},
 {id:'salmon',name:'さけのクリームパスタ',order:{fish3:2,noodle5:1,milk6:1,veg7:1}},
 {id:'fruits',name:'フルーツヨーグルト',order:{fruit0:1,fruit1:1,fruit3:1,milk5:2}},
 {id:'tropical',name:'トロピカルデザート',order:{fruit2:1,fruit5:1,fruit4:1,milk3:1}},
 {id:'sandwich',name:'チーズたまごサンド',order:{bread1:1,milk1:1,egg3:2,veg3:1}},
 {id:'pizza',name:'ピザトースト',order:{bread0:1,milk2:1,veg4:2,veg8:2}},
 {id:'hotdog',name:'ホットドッグ',order:{bread3:1,meat6:1,veg1:1}},
 {id:'croissant',name:'クロワッサンの あさごはん',order:{bread2:2,milk4:1,egg4:2}},
 {id:'snack',name:'おやつの パンセット',order:{bread4:1,bread5:1,bread6:1,milk0:1}},
 {id:'sukiyaki',name:'すきやき',order:{meat0:1,tofu3:1,tofu6:1,veg2:1}},
 {id:'oden',name:'おでん',order:{tofu0:1,tofu5:1,egg2:3,veg0:1}},
 {id:'udon',name:'きつねうどん',order:{noodle0:2,tofu4:1}},
 {id:'soba',name:'エビそば',order:{noodle1:2,fish0:1}},
 {id:'somen',name:'ひんやりそうめん',order:{noodle2:1,veg4:1,egg3:2}},
 {id:'ramen',name:'とりそぼろラーメン',order:{noodle3:2,meat5:1,veg9:1,egg4:2}},
 {id:'hotpot',name:'たらと とうふの おなべ',order:{fish2:2,tofu2:1,veg2:1}},
 {id:'squid',name:'イカと ピーマンの いためもの',order:{fish1:1,veg8:2}},
 {id:'seabream',name:'たいの バターやき',order:{fish4:2,milk4:1}},
 {id:'tuna',name:'マグロの サラダ',order:{fish5:1,veg3:1,veg4:1}},
 {id:'yellowtail',name:'ぶりだいこん',order:{fish6:2,veg0:1}}
];
function makeStage(id,recipeIds){const dishes=recipeIds.map(id=>recipes.find(r=>r.id===id)),order={};for(const r of dishes)for(const [id,q]of Object.entries(r.order))order[id]=(order[id]||0)+q;const count=Object.keys(order).length,stores=new Set(Object.keys(order).map(id=>products[id].shop)).size;return {id,name:dishes.map(r=>r.name).join(' ＋ '),dishes,order,level:Math.min(5,Math.ceil(count/2)),target:90+count*45+stores*20};}
const practiceStage = makeStage('practice', ['toast']);
practiceStage.order.milk0 = 2;

function makeCourse(random = Math.random) {
 const weekdays = ['げつようび', 'かようび', 'すいようび'];
 return weekdays.map((weekday, day) => {
  const typeCount = day + 2;
  const candidates = recipes.filter(recipe => Object.keys(recipe.order).length === typeCount);
  const recipe = candidates[Math.floor(random() * candidates.length)];
  const stage = makeStage('day-' + day, [recipe.id]);
  let extraTypes = 0;
  for (const id of Object.keys(stage.order)) {
   if (stage.order[id] > 1 && ++extraTypes > Math.floor(typeCount / 2)) stage.order[id] = 1;
  }
  return { ...stage, day, weekday };
 });
}
const stamps=[
 ['flower','おはな','✿','normal'],['apple','りんご','🍎','normal'],['bread','ふわふわパン','🍞','normal'],['foot','おさんぽ','🐾','normal'],['carrot','にんじん','🥕','normal'],['heart','ありがとう','♥','normal'],
 ['ribbon','おつかいリボン','🎀','rare'],['clover','よつば','🍀','rare'],['moon','おつきさま','☾','rare'],['rainbow','にじ','🌈','rare'],
 ['crown','ポーくんのおうかん','♛','special'],['star','きらきらスター','★','special']
].map(([id,name,icon,rarity])=>({id,name,icon,rarity}));
const data={shops,products,recipes,practiceStage,makeCourse,stamps,makeStage,denominations:[1000,500,100,50,10,5,1],home:{id:'home',x:0,y:5},penalties:{change:1,shuffle:0,refund:3,shrine:20}};
if(typeof module!=='undefined')module.exports=data;else root.GameData=data;
})(typeof window!=='undefined'?window:globalThis);
