import {analyze,shape,rotate,makeLevel,localDomains,solve} from '../assets/network-core.js';

// Scan a solved field row by row. North and west are already decided, so
// trying south/east enumerates every leak-free layout without moving a house.
// A pool has at most six slots: more than six shape changes cannot be relevant.
function routes(level){
  const {columns,rows,solution,symbols}=level;
  const masks=Array(solution.length).fill(0),left=Array(16).fill(0),routes=[];
  for(const mask of solution)left[shape(mask)]++;
  function visit(i,changed,count){
    if(i===masks.length){
      const flow=analyze(level,masks);
      if(!flow.dry.size&&!flow.mixed.size&&!flow.loops.size){
        routes.push({masks:[...masks],changed,wrong:flow.wrongHomes});
      }
      return;
    }
    const incoming=(i>=columns&&masks[i-columns]&4?1:0)|(i%columns&&masks[i-1]&2?8:0);
    for(let out=0;out<8;out+=2){
      if((out&2&&i%columns===columns-1)||(out&4&&i>=columns*(rows-1)))continue;
      const mask=incoming|out,kind=shape(mask);
      if(!left[kind])continue;
      if(symbols[i]==='P'?kind!==3&&kind!==5&&kind!==7:symbols[i]==='H'?kind!==1:mask!==solution[i])continue;
      const change=kind!==shape(solution[i]);
      if(change&&count===6)continue;
      masks[i]=mask;left[kind]--;
      visit(i+1,change?changed|(1<<i):changed,count+Number(change));
      left[kind]++;
    }
  }
  visit(0,0,0);
  return routes;
}
const bits=n=>{let count=0;while(n){n&=n-1;count++;}return count;};
const inside=(subset,set)=>(subset&set)===subset;
function moved(from,to,cells){
  let changed=0;
  for(const i of cells)if(shape(from[i])!==shape(to[i]))changed|=1<<i;
  return changed;
}
// Require independent exchanges (four different slots for two swaps).
function pairs(from,to,cells){
  const changed=cells.filter(i=>shape(from[i])!==shape(to[i]));
  while(changed.length){
    const a=changed.pop();
    const b=changed.findIndex(i=>shape(from[a])===shape(to[i])&&shape(from[i])===shape(to[a]));
    if(b<0)return false;
    changed.splice(b,1);
  }
  return true;
}

export function swapBoard(level,swaps,index,shuffle){
  const slots=swaps===1?[4,4,5,5,6][index]:6;
  const minimum=swaps===1?[3,3,3,4,4][index]:[3,4,4,5,5][index];
  // Alternate the pieces used in the solution. 3 = elbow, 5 = straight, 7 = tee.
  const pattern=swaps===1?['57','37','35','57','37'][index]:['3577','3377','3357','3577','3557'][index];
  const all=routes(level),correct=all.filter(r=>!r.wrong.length);
  if(correct.filter(r=>!r.changed).length!==1)return null;
  const validPools=new Set(),needed=2*swaps,cells=level.editable;
  const row=i=>Math.floor(i/level.columns),col=i=>i%level.columns;
  const distance=(a,b)=>Math.abs(row(a)-row(b))+Math.abs(col(a)-col(b));
  for(const start of all){
    if(!start.wrong.length||bits(start.changed)!==needed||!pairs(start.masks,level.solution,cells))continue;
    const movedCells=cells.filter(i=>start.changed&(1<<i));
    if(movedCells.map(i=>shape(start.masks[i])).sort().join('')!==pattern)continue;
    // At least one misrouted house must be away from the actual exchange.
    if(!start.wrong.some(h=>movedCells.every(i=>distance(h,i)>=2)))continue;
    if(!movedCells.some(i=>movedCells.some(j=>distance(i,j)>=3)))continue;
    const sameCost=[];
    for(const other of all){
      if(bits(start.changed|other.changed)>6)continue;
      const change=moved(start.masks,other.masks,cells);
      if(bits(change)===needed&&pairs(start.masks,other.masks,cells))sameCost.push(change);
    }
    // A different choice of partners must also supply every home, without
    // mixing the sources. No slot may be forced by fitting the mouths alone.
    const choices=[...new Set(sameCost)];
    if(choices.length<minimum)continue;
    validPools.clear();validPools.add(start.changed);
    for(const change of choices)for(const pool of validPools){
      if(bits(pool|change)<=slots)validPools.add(pool|change);
    }
    for(const pool of validPools){
      if(bits(pool)!==slots)continue;
      const plausible=choices.filter(change=>inside(change,pool));
      if(plausible.length<minimum||plausible.reduce((a,b)=>a&b)!==0)continue;
      if(correct.some(r=>r.changed&&inside(r.changed,pool)))continue;
      const swapCells=cells.filter(i=>pool&(1<<i)),initial=[...start.masks];
      if(Math.max(...swapCells.map(col))-Math.min(...swapCells.map(col))<2)continue;
      if(index>=3&&new Set(swapCells.map(i=>shape(initial[i]))).size<3)continue;
      const board=makeLevel({...level,initial,swapCells,revision:2});
      const domains=localDomains(board);
      const obvious=cells.filter(i=>domains[i].length===1);
      if(obvious.length<4)continue;
      for(const [n,i] of shuffle(obvious).slice(0,4).entries()){
        initial[i]=n===0?rotate(initial[i]):rotate(rotate(rotate(initial[i])));
      }
      const check=solve(board);
      if(check.exhausted||check.solutions.length!==1)throw Error('Unexpected exchange solution');
      return {initial,swapCells,revision:2,proof:{ambiguous:cells.length-obvious.length,
        minSwaps:swaps,plausible:plausible.length,witness:start.masks}};
    }
  }
  return null;
}
