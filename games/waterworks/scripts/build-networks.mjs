// Offline authoring only. The game loads checked boards and does no generation.
import fs from 'node:fs';
import {makeLevel,rotate,degree,solve,localDomains,analyze} from '../assets/network-core.js';
import {swapBoard} from './swap-boards.mjs';
function random(seed){return ()=>{seed|=0;seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};}
function shuffled(values,rng){values=[...values];for(let i=values.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[values[i],values[j]]=[values[j],values[i]];}return values;}
function candidate(rows,width,systems,seed){
  const columns=width+1,size=rows*columns,rng=random(seed),sourceRows=systems===1?[Math.floor(rows/2)]:[0,rows-1];
  const sources=sourceRows.map((row,family)=>({cell:row*columns,family})),solution=Array(size).fill(0),families=Array(size).fill(-1),parent=Array.from({length:size},(_,i)=>i),label=Array(size).fill(-1);
  const root=c=>{while(parent[c]!==c)c=parent[c];return c;};
  function join(a,b,d){const aa=root(a),bb=root(b);if(aa===bb||(label[aa]>=0&&label[bb]>=0))return false;parent[bb]=aa;label[aa]=Math.max(label[aa],label[bb]);solution[a]|=1<<d;solution[b]|=1<<((d+2)%4);return true;}
  for(const source of sources){label[source.cell]=source.family;join(source.cell,source.cell+1,1);}
  const edges=[];for(let r=0;r<rows;r++)for(let c=1;c<=width;c++){const i=r*columns+c;if(c<width)edges.push([i,i+1,1]);if(r<rows-1)edges.push([i,i+columns,2]);}
  for(const edge of shuffled(edges,rng))join(...edge);
  if(solution.some(mask=>degree(mask)===4))return null;
  for(const source of sources)families[source.cell]=source.family;
  const houseCounts=Array(systems).fill(0);
  for(let r=0;r<rows;r++)for(let c=1;c<=width;c++){const cell=r*columns+c;if(degree(solution[cell])===1){families[cell]=label[root(cell)];houseCounts[families[cell]]++;}}
  if(houseCounts.some(count=>count<2)||houseCounts.reduce((a,b)=>a+b,0)>9)return null;
  const data={rows,columns,sources,solution,families,initial:[...solution],seed};
  const level=makeLevel(data);if(!analyze(level,solution).complete)return null;
  const changeCount=Math.min(level.editable.length-2,systems===1?6:8);
  for(const cell of shuffled(level.editable,rng).slice(0,changeCount)){let mask=solution[cell];do{mask=rotate(mask);}while(mask===solution[cell]);if(rng()<.35&&degree(mask)!==2)mask=rotate(rotate(mask));data.initial[cell]=mask;}
  return makeLevel(data);
}
const courses=[['forest',4,4,1,4],['mountain',4,4,1,7],['park',4,4,2,5],['town',4,5,2],['factory',5,5,2]];
const names=[['もりの つながり','くるっと ひとまわり','はなれた おうち','つながりを よもう','もりの すみずみへ'],['みえない わかれみち','どちらを つなぐ？','やまの みずみち','みんなで ひとつ','おくまで とどけよう'],['ふたつの じゃぐち','あおと みどり','まぜずに とどけよう','いえの しるし','ふたつの みずみち'],['まちの パイプこうかん','わかれみちの さき','みずは どこへ？','とおくの おうち','まちじゅうへ'],['ふたくみの こうかん','うらがわの みずみち','いりくんだ パイプ','みずみちの たつじん','おやかたの しごと']];
const output=[];let seed=62000;
for(const [courseIndex,[course,rows,width,systems,minAmbiguous]] of courses.entries()){
  if(course==='town')seed=73000;
  if(course==='factory')seed=85000;
  let found=0,attempts=0;
  while(found<5&&attempts++<100000){
    const level=candidate(rows,width,systems,seed++);if(!level)continue;
    if(course==='town'||course==='factory'){
      const rng=random(level.seed+1000000);
      const board=swapBoard(level,course==='town'?1:2,found,values=>shuffled(values,rng));
      if(!board)continue;
      const index=found++,id=`${course}-${String(index+1).padStart(2,'0')}`;
      output.push({id,course,number:index+1,name:names[courseIndex][index],rows,columns:level.columns,sources:level.sources,families:level.families,solution:level.solution,seed:level.seed,...board});
      console.log(id,level.seed,board.swapCells,board.proof.plausible,'possible choices',board.proof.ambiguous,'ambiguous');
      continue;
    }
    const domains=localDomains(level),ambiguous=level.editable.filter(cell=>domains[cell].length>1).length;if(ambiguous<minAmbiguous)continue;
    const correct=solve(level);if(correct.exhausted||correct.solutions.length!==1)continue;
    const local=solve(level,level.initial,{global:false,maxSolutions:40});
    let witness=local.solutions.find(masks=>!analyze(level,masks).complete);if(!witness)continue;
    if(systems>1){
      // Colors must be essential, not cosmetic: without the house marks there
      // must be another fully supplied, leak-free, cycle-free two-system layout.
      const neutral={...level,homes:[],families:level.families.map((_,cell)=>level.sources.find(s=>s.cell===cell)?.family??-1)};
      const alternatives=solve(neutral,level.initial,{maxSolutions:40});
      if(alternatives.exhausted)continue;
      witness=alternatives.solutions.find(masks=>analyze(level,masks).wrongHomes.length>0);if(!witness)continue;
    }
    // Start with an internally consistent but globally wrong connection choice.
    // Add a few straightforward repairs outside that ambiguous area, so fixing
    // the obvious mouths cannot accidentally finish the whole board.
    const initial=[...witness],rng=random(level.seed+1000000);
    const obvious=level.editable.filter(cell=>domains[cell].length===1);
    for(const cell of shuffled(obvious,rng).slice(0,systems===1?4:5))initial[cell]=rotate(initial[cell]);
    const index=found++,id=`${course}-${String(index+1).padStart(2,'0')}`;
    output.push({id,course,number:index+1,name:names[courseIndex][index],rows:level.rows,columns:level.columns,sources:level.sources,families:level.families,solution:correct.masks,initial,seed:level.seed,proof:{ambiguous,localAlternatives:local.solutions.length,witness}});
    console.log(id,'seed',level.seed,'ambiguous',ambiguous,'locally valid',local.solutions.length,'houses',level.homes.length);
  }
  if(found!==5)throw Error(`Could not author enough ${course} boards`);
}
fs.writeFileSync(new URL('../assets/network-data.js',import.meta.url),'// Generated and validated offline by scripts/build-networks.mjs.\nexport const DATA='+JSON.stringify(output,null,2)+';\n');
