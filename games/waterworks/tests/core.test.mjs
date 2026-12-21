import test from 'node:test';
import assert from 'node:assert/strict';
import {LEVELS,PRACTICE} from '../assets/network-levels.js';
import {exchangePlans,shapeKey} from './exchanges.mjs';
import {analyze,rotate,rotations,degree,solve,localDomains,makeLevel,hintFor,Network,restoreMasks} from '../assets/network-core.js';

// Independent edge/union validation, not the game's BFS or hint solver.
function validNetwork(level,masks){
  const parent=masks.map((_,i)=>i),root=c=>{while(parent[c]!==c)c=parent[c];return c;};
  for(const cell of level.active)for(let d=0;d<4;d++)if(masks[cell]&(1<<d)){
    const r=Math.floor(cell/level.columns)+[-1,0,1,0][d],c=cell%level.columns+[0,1,0,-1][d];
    if(r<0||r>=level.rows||c<0||c>=level.columns)return false;
    const next=r*level.columns+c;if(!(masks[next]&(1<<((d+2)%4))))return false;
    if(next>cell){const a=root(cell),b=root(next);if(a===b)return false;parent[b]=a;}
  }
  for(const cell of level.active){const sources=level.sources.filter(s=>root(s.cell)===root(cell));if(sources.length!==1)return false;if(level.homes.includes(cell)&&sources[0].family!==level.families[cell])return false;}
  return true;
}
for(const level of LEVELS)test(`${level.id}: unique solution requires network-wide reasoning`,()=>{
  assert.equal(analyze(level,level.initial).complete,false);assert.equal(validNetwork(level,level.initial),false);
  const result=solve(level);assert.equal(result.exhausted,false);assert.equal(result.solutions.length,1);assert.deepEqual(result.masks,level.solution);
  assert.equal(validNetwork(level,result.masks),true);
  const local=localDomains(level),ambiguous=level.editable.filter(cell=>local[cell].length>1);assert.ok(ambiguous.length>=4);
  const witness=analyze(level,level.proof.witness);assert.equal(witness.leaks.length,0,'Every neighboring mouth matches in the deliberately wrong alternative');
  assert.equal(witness.complete,false);assert.equal(validNetwork(level,level.proof.witness),false);
  assert.ok(witness.loops.size||witness.mixed.size||witness.wrongHomes.length||witness.dry.size);
  if(level.sources.length>1){assert.equal(witness.loops.size,0);assert.equal(witness.mixed.size,0);assert.equal(witness.dry.size,0);assert.ok(witness.wrongHomes.length>0,'House marks must resolve an otherwise valid routing alternative');}
  const obviousFixed=level.initial.map((mask,cell)=>local[cell].length===1?local[cell][0]:mask);
  assert.equal(analyze(level,obviousFixed).complete,false,'Fixing every locally forced tile must not finish the board');
  for(const cell of level.editable)if(!level.swapCells.includes(cell))assert.ok(rotations(level.initial[cell]).includes(result.masks[cell]),'An unmarked shape must not move');
  assert.deepEqual(restoreMasks(level,result.masks),result.masks);
  if(['forest','mountain','park'].includes(level.course))assert.deepEqual(level.swapCells,[]);
});
for(const level of LEVELS.slice(15))test(`${level.id}: only tracing the water distinguishes the exchange choices`,()=>{
  const expected=level.course==='town'?1:2,slots=level.swapCells;
  assert.ok(slots.length>=4&&slots.length<=6);
  assert.equal(new Set(slots).size,slots.length);
  assert.ok(slots.every(i=>level.symbols[i]==='P'&&level.editable.includes(i)));
  const plausible=new Set(),valid=[];
  const plans=exchangePlans(level,level.initial);
  for(const {masks,plan} of plans.values()){
    // Fix each shape placement, then solve only the neighboring mouths.
    const local=solve(level,masks,{swaps:false,global:false,maxSolutions:1000});
    assert.equal(local.exhausted,false);assert.ok(local.solutions.length<1000);
    for(const m of local.solutions){
      if(!validNetwork({...level,homes:[]},m))continue;
      if(validNetwork(level,m))valid.push({plan,m});
      if(plan.length!==expected)continue;
      const changed=slots.filter(i=>!rotations(level.initial[i]).includes(m[i]));
      if(changed.length===2*expected)plausible.add(changed.join(','));
    }
  }
  assert.equal(valid.length,1);assert.deepEqual(valid[0].m,level.solution);
  assert.equal(valid[0].plan.length,expected);assert.equal(level.proof.minSwaps,expected);
  assert.equal(new Set(valid[0].plan.flat()).size,expected*2);
  assert.equal(shapeKey(level,level.initial),shapeKey(level,level.proof.witness));
  assert.ok(plausible.size>=3);assert.equal(plausible.size,level.proof.plausible);
  const choices=[...plausible].map(key=>key.split(',').map(Number));
  for(const i of slots){
    assert.ok(choices.some(c=>c.includes(i)),'Every candidate can move in a fully supplied layout');
    assert.ok(choices.some(c=>!c.includes(i)),'No candidate is forced by the physical connections');
  }
  const flow=analyze(level,level.proof.witness);
  const distance=(a,b)=>Math.abs(Math.floor(a/level.columns)-Math.floor(b/level.columns))+Math.abs(a%level.columns-b%level.columns);
  assert.ok(flow.wrongHomes.some(h=>valid[0].plan.flat().every(i=>distance(h,i)>=2)));
  const hint=hintFor(level,level.proof.witness,slots);
  assert.equal(hint.type,'trace');assert.ok(flow.wrongHomes.includes(hint.cells[0]));
});
test('five practices teach rotation, house inlets, loops and dry paths, water systems and exchanges',()=>{
  assert.equal(PRACTICE.length,5);
  for(const level of PRACTICE){assert.equal(validNetwork(level,level.solution),true);assert.equal(solve(level).solutions.length,1);assert.equal(analyze(level,level.initial).complete,false);}
  const first=new Network(PRACTICE[0]);first.turn(6);assert.equal(analyze(first.level,first.masks).complete,true);
  const isolated=analyze(PRACTICE[2],PRACTICE[2].initial);assert.equal(isolated.leaks.length,0);assert.ok(isolated.loops.size||isolated.dry.size);
  assert.equal(PRACTICE[3].sources.length,2);
  const last=new Network(PRACTICE[4]);assert.equal(solve(last.level,last.masks,{swaps:false}).solutions.length,0);
  last.swap(...last.level.swapCells);assert.equal(analyze(last.level,last.masks).complete,true);
});
test('swapping respects slots and locks, retains orientation and is one undoable edit',()=>{
  const level=LEVELS[15],game=new Network(level),[a,b]=level.swapCells;
  const unmarked=level.editable.find(i=>level.symbols[i]==='P'&&!level.swapCells.includes(i));
  for(const cell of [a,level.sources[0].cell,level.homes[0],unmarked,-1,999])assert.equal(game.swap(a,cell),false);
  assert.equal(game.history.length,0);
  game.turn(a);game.lock(b);
  assert.equal(game.swap(a,b),false);assert.equal(game.swap(b,a),false);game.undo();
  const before=[...game.masks];assert.ok(game.swap(a,b));const moved=[...game.masks];
  assert.equal(moved[a],before[b]);assert.equal(moved[b],before[a]);assert.deepEqual(new Network(level,{masks:moved}).masks,moved);
  game.turn(a);assert.equal(game.masks[a],rotate(before[b]));game.undo();assert.deepEqual(game.masks,moved);
  game.undo();assert.deepEqual(game.masks,before);game.swap(a,b);game.reset();assert.deepEqual(game.masks,level.initial);
  game.undo();assert.deepEqual(game.masks,moved);
  const invalid=[...moved];invalid[a]=invalid[b];assert.deepEqual(restoreMasks(level,invalid),level.initial);
  const forged=[...moved];forged[a]=String(moved[a]);assert.deepEqual(restoreMasks(level,forged),level.initial);
  assert.equal(new Network(LEVELS[0]).swap(1,2),false);
});
test('all houses being supplied is insufficient if a closed dry circuit remains',()=>{
  const masks=[2,10,8,0,0,6,12,0,0,3,9,0],families=Array(12).fill(-1);families[0]=families[2]=0;
  const level=makeLevel({rows:3,columns:4,solution:masks,initial:masks,sources:[{cell:0,family:0}],families});
  const state=analyze(level,masks);assert.equal(state.reached.length,level.homes.length);assert.equal(state.leaks.length,0);assert.equal(state.complete,false);assert.equal(state.loops.size,4);
});
test('water systems cannot merge or supply the wrong marked house',()=>{
  const mixed=makeLevel({rows:1,columns:3,solution:[2,10,8],initial:[2,10,8],sources:[{cell:0,family:0},{cell:2,family:1}],families:[0,-1,1]});
  const state=analyze(mixed,mixed.initial);assert.equal(state.leaks.length,0);assert.equal(state.mixed.size,3);assert.equal(state.complete,false);
  const wrong=makeLevel({...mixed,sources:[{cell:0,family:0}]});const w=analyze(wrong,wrong.initial);assert.deepEqual(w.wrongHomes,[2]);assert.equal(w.complete,false);
});

test('cycle feedback highlights the loop without marking attached houses or branches',()=>{
  const masks=[2,14,12,0,0,3,11,8],families=[0,-1,-1,-1,-1,-1,-1,0];
  const level=makeLevel({rows:2,columns:4,solution:masks,initial:masks,sources:[{cell:0,family:0}],families});
  const state=analyze(level,masks);assert.equal(state.leaks.length,0);assert.equal(state.dry.size,0);
  assert.deepEqual([...state.loops].sort((a,b)=>a-b),[1,2,5,6]);assert.equal(state.complete,false);
});
test('rotation, notes, undo and reset keep every part and source intact',()=>{
  const level=LEVELS[0],game=new Network(level),cell=level.editable[0],before=[...game.masks];
  assert.equal(game.turn(level.sources[0].cell),false);game.turn(cell);assert.equal(game.masks[cell],rotate(before[cell]));
  assert.deepEqual(game.masks.filter((_,i)=>i!==cell),before.filter((_,i)=>i!==cell));
  game.lock(cell);assert.equal(game.turn(cell),false);game.undo();assert.equal(game.locks.size,0);game.undo();assert.deepEqual(game.masks,before);
  game.turn(cell);game.lock(cell);game.reset();assert.deepEqual(game.masks,before);assert.equal(game.locks.size,0);game.undo();assert.equal(game.locks.has(cell),true);
});
test('hints do not mutate state and can recover a wrong locked decision',()=>{
  const level=LEVELS[0],game=new Network(level),wrong=level.editable.find(cell=>game.masks[cell]!==level.solution[cell]);game.lock(wrong);
  assert.deepEqual(hintFor(level,game.masks,[...game.locks]),{type:'unlock',cells:[wrong]});game.lock(wrong);
  for(let step=0;step<100&&!analyze(level,game.masks).complete;step++){const before=[...game.masks],hint=hintFor(level,game.masks);assert.deepEqual(game.masks,before);game.turn(hint.cells[0]);}
  assert.equal(analyze(level,game.masks).complete,true);
});
test('save data cannot change shapes, sources or inject invalid locks',()=>{
  const level=LEVELS[10],game=new Network(level);game.turn(level.editable[0]);
  assert.deepEqual(restoreMasks(level,game.masks),game.masks);
  for(const bad of [null,{},[],[...level.initial,0]])assert.deepEqual(restoreMasks(level,bad),level.initial);
  const source=[...game.masks];source[level.sources[0].cell]=8;assert.deepEqual(restoreMasks(level,source),level.initial);
  const forged=[...level.initial];forged[level.editable[0]]=degree(forged[level.editable[0]])===1?10:1;assert.deepEqual(restoreMasks(level,forged),level.initial);
  const restored=new Network(level,{masks:game.masks,locks:[-1,999,level.sources[0].cell,level.editable[0]]});assert.deepEqual([...restored.locks],[level.editable[0]]);
});
