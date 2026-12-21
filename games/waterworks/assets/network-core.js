// Directions are N/E/S/W bits. The smallest rotation identifies a pipe shape.
export const DIRECTIONS=[[-1,0],[0,1],[1,0],[0,-1]];
export const rotate=mask=>((mask<<1)&15)|(mask>>3);
export function rotations(mask){const values=[];for(let i=0;i<4;i++){if(!values.includes(mask))values.push(mask);mask=rotate(mask);}return values;}
export const degree=mask=>[1,2,4,8].filter(bit=>mask&bit).length;
const shapes=Array.from({length:16},(_,mask)=>Math.min(...rotations(mask)));
export const shape=mask=>shapes[mask];
export function adjacent(level,cell,d){const r=Math.floor(cell/level.columns)+DIRECTIONS[d][0],c=cell%level.columns+DIRECTIONS[d][1];return r>=0&&r<level.rows&&c>=0&&c<level.columns?r*level.columns+c:-1;}
export function analyze(level,masks){
  const components=[],componentOf=Array(masks.length).fill(-1),leaks=[];
  for(const start of level.active){
    if(componentOf[start]>=0)continue;
    const cells=[start],id=components.length;componentOf[start]=id;let edges=0;
    for(let head=0;head<cells.length;head++){
      const cell=cells[head];
      for(let d=0;d<4;d++)if(masks[cell]&(1<<d)){
        const next=adjacent(level,cell,d);
        if(next<0||!(masks[next]&(1<<((d+2)%4)))){leaks.push({cell,direction:d});continue;}
        edges++;if(componentOf[next]<0){componentOf[next]=id;cells.push(next);}
      }
    }
    const sources=level.sources.filter(source=>componentOf[source.cell]===id);
    const supply=sources.reduce((bits,source)=>bits|(1<<source.family),0);
    components.push({cells,sources,supply,loop:edges/2>=cells.length});
  }
  const wet=new Set(),reached=[],wrongHomes=[],mixed=new Set(),loops=new Set(),dry=new Set(),supply=Array(masks.length).fill(0);
  for(const component of components){
    for(const cell of component.cells){supply[cell]=component.supply;if(component.supply)wet.add(cell);else dry.add(cell);if(component.sources.length>1)mixed.add(cell);}
  }
  // Highlight the actual cycle edges, not houses or branches merely attached to it.
  const entered=Array(masks.length).fill(-1),low=Array(masks.length).fill(-1);let time=0;
  function visit(cell,parent){
    entered[cell]=low[cell]=time++;
    for(let d=0;d<4;d++)if(masks[cell]&(1<<d)){
      const next=adjacent(level,cell,d);if(next<0||next===parent||!(masks[next]&(1<<((d+2)%4))))continue;
      if(entered[next]<0){visit(next,cell);low[cell]=Math.min(low[cell],low[next]);if(low[next]<=entered[cell]){loops.add(cell);loops.add(next);}}
      else{low[cell]=Math.min(low[cell],entered[next]);if(entered[next]<entered[cell]){loops.add(cell);loops.add(next);}}
    }
  }
  for(const component of components)if(component.loop)visit(component.cells[0],-1);
  for(const cell of level.homes){if(supply[cell]===(1<<level.families[cell]))reached.push(cell);else if(supply[cell])wrongHomes.push(cell);}
  const complete=!leaks.length&&!dry.size&&!mixed.size&&!loops.size&&!wrongHomes.length&&reached.length===level.homes.length;
  return {components,componentOf,leaks,wet,reached,wrongHomes,mixed,loops,dry,supply,complete};
}

function initialDomains(level,current,locks=[],swaps=true){
  const locked=new Set(locks);
  const pool=swaps?[...new Set(level.swapCells.flatMap(i=>rotations(current[i])))]:[];
  return level.initial.map((mask,cell)=>{
    if(!level.editable.includes(cell))return [mask];
    if(locked.has(cell))return [current[cell]];
    return swaps&&level.swapCells.includes(cell)?[...pool]:rotations(current[cell]);
  });
}
// The same inventory must fit the marked cells, even after several exchanges.
function fitsInventory(level,domains){
  const left=new Map();
  for(const cell of level.swapCells){
    const kind=shape(level.initial[cell]);
    left.set(kind,(left.get(kind)||0)+1);
  }
  for(const cell of level.swapCells){
    const kind=shape(domains[cell][0]);
    if(domains[cell].every(mask=>shape(mask)===kind)){
      if(!left.get(kind))return false;
      left.set(kind,left.get(kind)-1);
    }
  }
  return true;
}
// Deliberately local only: matches neighboring mouths and the board boundary.
// This is also the baseline used to reject puzzles that give the answer away.
export function propagateLocal(level,domains){
  let changed=true;
  while(changed){changed=false;
    for(const cell of level.active){
      const allowed=domains[cell].filter(mask=>DIRECTIONS.every((_,d)=>{
        const next=adjacent(level,cell,d),open=!!(mask&(1<<d));
        return next<0?!open:domains[next].some(other=>!!(other&(1<<((d+2)%4)))===open);
      }));
      if(!allowed.length)return false;
      if(allowed.length!==domains[cell].length){domains[cell]=allowed;changed=true;}
    }
  }
  return true;
}
export function localDomains(level){const domains=initialDomains(level,level.initial);return propagateLocal(level,domains)?domains:null;}

function globalPossible(level,domains){
  const parent=Array.from({length:domains.length},(_,i)=>i),labels=level.families.map(f=>f<0?0:1<<f);
  const root=cell=>{while(parent[cell]!==cell){parent[cell]=parent[parent[cell]];cell=parent[cell];}return cell;};
  // Forced edges must not create a loop or combine different water systems.
  for(const cell of level.active)for(let d=0;d<4;d++){
    const next=adjacent(level,cell,d);if(next<=cell||!domains[cell].every(mask=>mask&(1<<d)))continue;
    let a=root(cell),b=root(next);if(a===b)return false;
    const combined=labels[a]|labels[b];if(combined&&(combined&(combined-1)))return false;
    parent[b]=a;labels[a]=combined;
  }
  // Even with every still-possible edge, each component must be able to reach a source.
  const seen=new Set(),sourceCells=new Set(level.sources.map(source=>source.cell));
  for(const start of level.active)if(!seen.has(start)){
    const queue=[start];seen.add(start);let canReachSource=false;
    for(let head=0;head<queue.length;head++){
      const cell=queue[head];if(sourceCells.has(cell))canReachSource=true;
      for(let d=0;d<4;d++)if(domains[cell].some(mask=>mask&(1<<d))){const next=adjacent(level,cell,d);if(next>=0&&!seen.has(next)){seen.add(next);queue.push(next);}}
    }
    if(!canReachSource)return false;
  }
  return true;
}
export function solve(level,current=level.initial,{global=true,maxSolutions=2,limit=100000,locks=[],swaps=true}={}){
  const solutions=[];let nodes=0,exhausted=false;
  function search(domains){
    if(solutions.length>=maxSolutions)return;
    if(++nodes>limit){exhausted=true;return;}
    if(!propagateLocal(level,domains)||!fitsInventory(level,domains)||(global&&!globalPossible(level,domains)))return;
    const pending=level.editable.filter(cell=>domains[cell].length>1).sort((a,b)=>domains[a].length-domains[b].length);
    if(!pending.length){const masks=domains.map(values=>values[0]);if(!global||analyze(level,masks).complete)solutions.push(masks);return;}
    const cell=pending[0],options=[...domains[cell]].sort((a,b)=>(b===current[cell])-(a===current[cell]));
    for(const mask of options){const branch=domains.map(values=>[...values]);branch[cell]=[mask];search(branch);if(solutions.length>=maxSolutions||exhausted)return;}
  }
  search(initialDomains(level,current,locks,swaps));return {masks:solutions[0]||null,solutions,nodes,exhausted};
}
export function makeLevel(data){
  const active=data.solution.flatMap((mask,cell)=>mask?[cell]:[]),sources=data.sources,sourceCells=new Set(sources.map(source=>source.cell));
  const homes=active.filter(cell=>!sourceCells.has(cell)&&degree(data.solution[cell])===1);
  const editable=active.filter(cell=>!sourceCells.has(cell)&&!(data.fixed||[]).includes(cell));
  const symbols=data.solution.map((mask,cell)=>sourceCells.has(cell)?'S':homes.includes(cell)?'H':mask?'P':'.');
  return {swapCells:[],revision:1,...data,active,homes,editable,symbols};
}
export function hintFor(level,masks,locks=[]){
  const flow=analyze(level,masks);
  if(flow.complete)return {type:'ready'};
  if(level.swapCells.length){
    // A hint points back to the route. It never grades the selected pair,
    // including when the player has put a flag on a candidate.
    const home=flow.wrongHomes[0]??level.homes.find(i=>flow.dry.has(i));
    if(home!==undefined)return {type:'trace',cells:[home],family:level.families[home]};
    const source=level.sources.find(s=>flow.wet.has(s.cell));
    return {type:'trace-all',cells:[source.cell]};
  }
  // On rotation-only boards a hint may suggest a single orientation to revisit.
  const target=level.solution;
  const wrongLocked=locks.find(cell=>masks[cell]!==target[cell]);
  if(wrongLocked!==undefined)return {type:'unlock',cells:[wrongLocked]};
  const wrong=level.editable.filter(cell=>masks[cell]!==target[cell]);
  const cell=wrong.find(cell=>level.homes.includes(cell))??wrong[0];
  return {type:'rotate',cells:[cell]};
}
export function restoreMasks(level,value){
  if(!Array.isArray(value)||value.length!==level.initial.length)return [...level.initial];
  for(let cell=0;cell<value.length;cell++){
    const mask=value[cell];
    if(!Number.isInteger(mask)||mask<0||mask>15)return [...level.initial];
    if(level.swapCells.includes(cell))continue;
    if(level.editable.includes(cell)?shape(mask)!==shape(level.initial[cell]):mask!==level.initial[cell])return [...level.initial];
  }
  if(!fitsInventory(level,value.map(mask=>[mask])))return [...level.initial];
  return [...value];
}
export class Network {
  constructor(level,draft){this.level=level;this.masks=restoreMasks(level,draft?.masks||draft);this.locks=new Set(Array.isArray(draft?.locks)?draft.locks.filter(cell=>level.editable.includes(cell)):[]);this.history=[];}
  remember(){this.history.push({masks:[...this.masks],locks:[...this.locks]});if(this.history.length>200)this.history.shift();}
  turn(cell){if(!this.level.editable.includes(cell)||this.locks.has(cell))return false;this.remember();this.masks[cell]=rotate(this.masks[cell]);return true;}
  swap(a,b){
    if(a===b||![a,b].every(cell=>this.level.swapCells.includes(cell)&&!this.locks.has(cell)))return false;
    if(this.masks[a]===this.masks[b])return false;
    this.remember();
    [this.masks[a],this.masks[b]]=[this.masks[b],this.masks[a]];
    return true;
  }
  lock(cell){if(!this.level.editable.includes(cell))return false;this.remember();this.locks.has(cell)?this.locks.delete(cell):this.locks.add(cell);return true;}
  undo(){const previous=this.history.pop();if(!previous)return false;this.masks=previous.masks;this.locks=new Set(previous.locks);return true;}
  reset(){if(!this.locks.size&&this.masks.every((mask,i)=>mask===this.level.initial[i]))return false;this.remember();this.masks=[...this.level.initial];this.locks.clear();return true;}
}
