export const DIRECTIONS = [[-1,0],[0,1],[1,0],[0,-1]];
export const SHAPES = { straight:[5,10], elbow:[3,6,9,12], tee:[7,11,13,14] };
export const SYMBOLS = {'─':10,'│':5,'┌':6,'┐':12,'└':3,'┘':9,'┬':14,'┴':11,'├':7,'┤':13};
export function rotate(mask) { return ((mask << 1) & 15) | (mask >> 3); }
export function shape(mask) { return Object.keys(SHAPES).find(key => SHAPES[key].includes(mask)); }
export function adjacent(level,cell,direction) {
  const row=Math.floor(cell/level.columns)+DIRECTIONS[direction][0], col=cell%level.columns+DIRECTIONS[direction][1];
  return row>=0&&row<level.rows&&col>=0&&col<level.columns ? row*level.columns+col : -1;
}
export function compileLevel(definition) {
  const rows=definition.map.length, columns=definition.map[0].length, symbols=definition.map.join('').split('');
  if(definition.map.some(row=>row.length!==columns)) throw Error(`Nonrectangular map ${definition.id}`);
  const source=symbols.indexOf('S'), homes=symbols.flatMap((symbol,i)=>symbol==='H'?[i]:[]);
  if(source<0||symbols.lastIndexOf('S')!==source||!homes.length) throw Error(`Missing endpoints ${definition.id}`);
  const masks=symbols.map(symbol=>SYMBOLS[symbol]||0), editable=definition.edit.map(([row,col])=>row*columns+col);
  masks[source]=2; // A wall-mounted supply tap always discharges to the right.
  for(const cell of homes) {
    const ports=[];
    for(let d=0;d<4;d++) { const next=adjacent({rows,columns},cell,d); if(next>=0&&(masks[next]&(1<<((d+2)%4)))) ports.push(d); }
    if(ports.length!==1) throw Error(`House needs one physical inlet ${definition.id}:${cell} (${ports})`);
    masks[cell]=1<<ports[0];
  }
  for(const cell of editable) if(!shape(masks[cell])) throw Error(`Not a repairable pipe ${definition.id}:${cell}`);
  if(new Set(editable).size!==editable.length) throw Error(`Duplicate repair tile ${definition.id}`);
  const initial=[...masks];
  editable.forEach((cell,i)=> { for(let n=0;n<(definition.turns?.[i]??[1,3,1,2,1,3,0][i%7]);n++) initial[cell]=rotate(initial[cell]); });
  for(const [a,b] of definition.exchanges||[]) [initial[editable[a]],initial[editable[b]]]=[initial[editable[b]],initial[editable[a]]];
  const level={...definition,rows,columns,symbols,source,homes,editable,solution:masks,initial,canSwap:!!definition.exchanges?.length};
  if(!analyze(level,masks).complete) throw Error(`Broken authored solution ${definition.id}`);
  if(analyze(level,initial).complete) throw Error(`Already solved ${definition.id}`);
  return level;
}

export function analyze(level,masks) {
  const wet=new Set([level.source]), distances=new Map([[level.source,0]]), queue=[level.source], leaks=[];
  for(let head=0;head<queue.length;head++) {
    const cell=queue[head];
    for(let d=0;d<4;d++) if(masks[cell]&(1<<d)) {
      const next=adjacent(level,cell,d);
      if(next<0||!(masks[next]&(1<<((d+2)%4)))) { leaks.push({cell,direction:d}); continue; }
      if(!wet.has(next)) { wet.add(next); distances.set(next,distances.get(cell)+1); queue.push(next); }
    }
  }
  const reached=level.homes.filter(cell=>wet.has(cell));
  return {wet,distances,leaks,reached,complete:reached.length===level.homes.length&&leaks.length===0};
}

// Find a valid repair closest to the current layout, using port constraints and
// the actual finite set of parts. Nothing chooses a shape for the player.
export function solve(level,current=level.initial,{allowSwap=level.canSwap,limit=10000}={}) {
  const variable=new Set(level.editable), quota={straight:0,elbow:0,tee:0};
  for(const cell of level.editable) quota[shape(current[cell])]++;
  const possibilities=Object.keys(SHAPES).filter(kind=>quota[kind]>0).flatMap(kind=>SHAPES[kind]);
  let nodes=0,best=null,bestCost=Infinity;
  const domains=level.solution.map((mask,cell)=>variable.has(cell)?(allowSwap?[...possibilities]:[...SHAPES[shape(current[cell])]]):[mask]);
  function propagate(state) {
    let changed=true;
    while(changed) {
      changed=false;
      for(const cell of level.editable) {
        const allowed=state[cell].filter(mask=>DIRECTIONS.every((_,d)=> {
          const next=adjacent(level,cell,d), on=!!(mask&(1<<d));
          return next<0?!on:state[next].some(other=>!!(other&(1<<((d+2)%4)))===on);
        }));
        if(!allowed.length)return false;
        if(allowed.length!==state[cell].length){state[cell]=allowed;changed=true;}
      }
      if(allowSwap) for(const kind of Object.keys(SHAPES)) {
        const certain=level.editable.filter(cell=>state[cell].every(mask=>shape(mask)===kind));
        const possible=level.editable.filter(cell=>state[cell].some(mask=>shape(mask)===kind));
        if(certain.length>quota[kind]||possible.length<quota[kind])return false;
        if(certain.length===quota[kind]) for(const cell of possible) if(!certain.includes(cell)) {
          const reduced=state[cell].filter(mask=>shape(mask)!==kind);if(!reduced.length)return false;
          if(reduced.length!==state[cell].length){state[cell]=reduced;changed=true;}
        }
        if(possible.length===quota[kind])for(const cell of possible){
          const reduced=state[cell].filter(mask=>shape(mask)===kind);
          if(reduced.length!==state[cell].length){state[cell]=reduced;changed=true;}
        }
      }
    }
    return true;
  }
  function search(state) {
    if(++nodes>limit||!propagate(state))return;
    const lower=level.editable.filter(cell=>!state[cell].includes(current[cell])).length;
    if(lower>=bestCost)return;
    const pending=level.editable.filter(cell=>state[cell].length>1).sort((a,b)=>state[a].length-state[b].length);
    if(!pending.length) {
      const masks=state.map(values=>values[0]);
      if(analyze(level,masks).complete){best=masks;bestCost=lower;}return;
    }
    const cell=pending[0], options=[...state[cell]].sort((a,b)=>(b===current[cell])-(a===current[cell]));
    for(const mask of options){const branch=state.map(values=>[...values]);branch[cell]=[mask];search(branch);}
  }
  search(domains);
  return {masks:best,cost:bestCost,nodes};
}

export function hintFor(level,masks) {
  if(analyze(level,masks).complete)return {type:'ready'};
  const target=solve(level,masks).masks;
  if(!target)return {type:'none'};
  const wrongShape=level.editable.find(cell=>shape(masks[cell])!==shape(target[cell]));
  if(wrongShape!==undefined){
    const partner=level.editable.find(cell=>cell!==wrongShape&&shape(masks[cell])===shape(target[wrongShape])&&shape(masks[cell])!==shape(target[cell]));
    return {type:'swap',cells:[wrongShape,partner]};
  }
  const water=analyze(level,masks);
  const wrong=level.editable.filter(cell=>masks[cell]!==target[cell]);
  const cell=wrong.find(cell=>water.wet.has(cell)||DIRECTIONS.some((_,d)=>water.wet.has(adjacent(level,cell,d))))??wrong[0];
  return {type:'rotate',cells:[cell]};
}

export function restoreMasks(level,value) {
  if(!Array.isArray(value)||value.length!==level.initial.length)return [...level.initial];
  for(let cell=0;cell<value.length;cell++) {
    if(!level.editable.includes(cell)){if(value[cell]!==level.initial[cell])return [...level.initial];}
    else if(!shape(value[cell]))return [...level.initial];
    else if(!level.canSwap&&shape(value[cell])!==shape(level.initial[cell]))return [...level.initial];
  }
  const inventory=masks=>level.editable.map(cell=>shape(masks[cell])).sort().join(',');
  return inventory(value)===inventory(level.initial)?[...value]:[...level.initial];
}

export class Repair {
  constructor(level,draft) { this.level=level;this.masks=restoreMasks(level,draft);this.history=[];this.moves=0; }
  remember(){this.history.push([...this.masks]);if(this.history.length>150)this.history.shift();this.moves++;}
  turn(cell){if(!this.level.editable.includes(cell))return false;this.remember();this.masks[cell]=rotate(this.masks[cell]);return true;}
  swap(a,b){if(!this.level.canSwap||a===b||!this.level.editable.includes(a)||!this.level.editable.includes(b))return false;this.remember();[this.masks[a],this.masks[b]]=[this.masks[b],this.masks[a]];return true;}
  undo(){if(!this.history.length)return false;this.masks=this.history.pop();this.moves=Math.max(0,this.moves-1);return true;}
  reset(){if(this.masks.every((mask,i)=>mask===this.level.initial[i]))return false;this.remember();this.masks=[...this.level.initial];return true;}
}
