import {makeLevel,rotate} from './network-core.js?v=24c583b600fc';
import {DATA} from './network-data.js?v=0e39c31056d2';
export const COURSES=[
  {id:'forest',name:'もり',icon:'🌲',color:'#4f8052',theme:'はなれた みちを ひとつに'},
  {id:'mountain',name:'やま',icon:'⛰️',color:'#637f91',theme:'わっかと つながりを よもう'},
  {id:'park',name:'こうえん',icon:'🌳',color:'#258978',theme:'ふたつの みずを まぜずに'},
  {id:'town',name:'まち',icon:'🏘️',color:'#b16c46',theme:'みずの ゆくさきを よんで、パイプを こうかん'},
  {id:'factory',name:'こうじょう',icon:'⚙️',color:'#92703d',theme:'6ほんの パイプから 2くみを こうかん'},
];
export const LEVELS=DATA.map(makeLevel);
function practice(number,name,rows,columns,solution,sources,families,turns,guide){
  const initial=[...solution];for(const [cell,count] of turns)for(let n=0;n<count;n++)initial[cell]=rotate(initial[cell]);
  return makeLevel({id:`practice-${number}`,course:sources.length>1?'park':'forest',number,name,rows,columns,solution,initial,sources,families,guide,fixed:number===1?[5,7]:[]});
}
export const PRACTICE=[
  practice(1,'おして まわそう',3,4,[0,0,0,0,2,10,10,8,0,0,0,0],[{cell:4,family:0}],[-1,-1,-1,-1,0,-1,-1,0,-1,-1,-1,-1],[[6,1]],'パイプを おすと みぎに まわるぞい。おうちまで つないで「みずを ながす」じゃ。'),
  practice(2,'いえの つぎて',2,4,[0,6,10,8,2,11,10,8],[{cell:4,family:0}],[-1,-1,-1,0,0,-1,-1,0],[[1,1],[3,1],[5,1]],'おうちを おすと、つぎての むきが かわるぞい。すべての いえと パイプへ みずを とどけよう。'),
  {...LEVELS[0],id:'practice-3',number:3,name:'はなれた みち',initial:[...LEVELS[0].proof.witness],guide:'くちが あっていても、つながらない みちが あるぞい。わっかを ほどいて、じゃぐちから ぜんぶに とどけよう。'},
  practice(4,'ふたつの みず',3,4,[2,10,12,0,0,0,3,8,2,10,10,8],[{cell:0,family:0},{cell:8,family:1}],[0,-1,-1,-1,-1,-1,-1,0,1,-1,-1,1],[[2,1],[6,1],[10,1]],'あおい しずくと、みどりの はっぱ。おなじ しるしの おうちへ。ふたつの みずは まぜないぞい。'),
  makeLevel({id:'practice-5',course:'town',number:5,name:'パイプを こうかん',rows:2,columns:4,
    solution:[0,0,6,8,2,10,9,0],initial:[0,0,10,8,2,6,9,0],swapCells:[2,5],
    sources:[{cell:4,family:0}],families:[-1,-1,-1,0,0,-1,-1,-1],
    guide:'「こうかん」を おして、⇄ の パイプを ひとつずつ おすんじゃ。ふたつの ばしょが いれかわるぞい。'}),
];
