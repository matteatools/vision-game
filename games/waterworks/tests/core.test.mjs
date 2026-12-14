import test from 'node:test';
import assert from 'node:assert/strict';
import {LEVELS,PRACTICE} from '../assets/repair-levels.js';
import {analyze,rotate,shape,solve,hintFor,Repair,restoreMasks,SHAPES} from '../assets/repair-core.js';

for(const level of [...LEVELS,...PRACTICE])test(`${level.id}: repairable, starts broken, finite inventory`,()=>{
  assert.equal(analyze(level,level.initial).complete,false);
  assert.equal(analyze(level,level.solution).complete,true);
  const result=solve(level);assert.ok(result.masks);assert.ok(result.cost>0);assert.equal(analyze(level,result.masks).complete,true);
  const parts=masks=>level.editable.map(cell=>shape(masks[cell])).sort();
  assert.deepEqual(parts(result.masks),parts(level.initial));
  for(let cell=0;cell<level.initial.length;cell++)if(!level.editable.includes(cell))assert.equal(result.masks[cell],level.initial[cell]);
  if(level.canSwap)assert.equal(solve(level,level.initial,{allowSwap:false}).masks,null,'Wrong shapes cannot be repaired just by rotating');
  assert.ok(level.editable.length<=7,'Avoid turning dozens of identical pieces');
});
test('actual ports are required; reaching houses with a leak is not success',()=>{
  const level={rows:2,columns:3,source:0,homes:[2]};
  const wrong=analyze(level,[2,5,8,0,0,0]);assert.equal(wrong.reached.length,0);assert.equal(wrong.leaks.length,1);
  const leaking=analyze(level,[2,14,8,0,0,0]);assert.equal(leaking.reached.length,1);assert.equal(leaking.complete,false);assert.deepEqual(leaking.leaks,[{cell:1,direction:2}]);
  assert.equal(analyze(level,[2,10,8,0,0,0]).complete,true);
});
test('opening stages require several repairs, even when every orientation is tried',()=>{
  const minimumRepairs=[4,5,5,6,6],homeCounts=[2,2,3,3,4];
  for(const [index,level] of LEVELS.slice(0,5).entries()){
    // Enumerate orientations independently of the hint solver: no alternate
    // water route may turn the opening into another one-click exercise.
    const masks=[...level.initial];let best=Infinity;
    function visit(depth,changed){
      if(changed>=best)return;
      if(depth===level.editable.length){if(analyze(level,masks).complete)best=changed;return;}
      const cell=level.editable[depth];
      for(const mask of SHAPES[shape(level.initial[cell])]){masks[cell]=mask;visit(depth+1,changed+Number(mask!==level.initial[cell]));}
    }
    visit(0,0);assert.equal(best,minimumRepairs[index],level.id);assert.equal(level.homes.length,homeCounts[index]);
  }
  const practice=new Repair(PRACTICE[0]);practice.turn(practice.level.editable[0]);assert.equal(analyze(practice.level,practice.masks).complete,true,'Keep the first practice focused on learning one tap');
});
test('rotation changes one chosen pipe, never its shape or neighbors',()=>{
  const level=LEVELS[1],game=new Repair(level),before=[...game.masks],cell=level.editable[0];
  assert.equal(game.turn(level.source),false);assert.equal(game.turn(cell),true);
  assert.equal(game.masks[cell],rotate(before[cell]));assert.equal(shape(game.masks[cell]),shape(before[cell]));
  assert.deepEqual(game.masks.filter((_,i)=>i!==cell),before.filter((_,i)=>i!==cell));
  for(let i=0;i<3;i++)game.turn(cell);assert.deepEqual(game.masks,before);
});
test('swap, undo and reset preserve parts and recover exact states',()=>{
  const game=new Repair(LEVELS[5]),[a,b]=game.level.editable,initial=[...game.masks];
  assert.equal(game.swap(a,game.level.source),false);assert.equal(game.swap(a,a),false);
  game.swap(a,b);assert.equal(game.masks[a],initial[b]);assert.equal(game.masks[b],initial[a]);
  const swapped=[...game.masks];game.turn(a);game.undo();assert.deepEqual(game.masks,swapped);
  game.reset();assert.deepEqual(game.masks,initial);game.undo();assert.deepEqual(game.masks,swapped);game.undo();assert.deepEqual(game.masks,initial);
  const simple=new Repair(LEVELS[0]);assert.equal(simple.swap(...simple.level.editable),false);
});
test('hints identify decisions without editing and recover every puzzle',()=>{
  for(const level of [...LEVELS,...PRACTICE]){
    const game=new Repair(level);
    for(let step=0;step<100&&!analyze(level,game.masks).complete;step++){
      const before=[...game.masks],hint=hintFor(level,game.masks);assert.deepEqual(game.masks,before);
      assert.ok(hint.cells.every(cell=>level.editable.includes(cell)));
      if(hint.type==='swap')game.swap(...hint.cells);else {assert.equal(hint.type,'rotate');game.turn(hint.cells[0]);}
    }
    assert.equal(analyze(level,game.masks).complete,true,level.id);assert.deepEqual(hintFor(level,game.masks),{type:'ready'});
  }
});
test('restoration rejects changed fixed cells, forged parts and malformed arrays',()=>{
  for(const level of [LEVELS[0],LEVELS[5]]){
    const game=new Repair(level);game.turn(level.editable[0]);assert.deepEqual(restoreMasks(level,game.masks),game.masks);
    for(const value of [null,{},[],[...level.initial,0]])assert.deepEqual(restoreMasks(level,value),level.initial);
    const fixed=[...level.initial];fixed[level.source]=8;assert.deepEqual(restoreMasks(level,fixed),level.initial);
    const forged=[...level.initial];forged[level.editable[0]]=15;assert.deepEqual(restoreMasks(level,forged),level.initial);
    const wrong=[...level.initial];wrong[level.editable[0]]=shape(wrong[level.editable[0]])==='tee'?10:7;assert.deepEqual(restoreMasks(level,wrong),level.initial);
  }
});
test('each course has five stages; practice teaches all part types',()=>{
  assert.equal(LEVELS.length,25);assert.equal(PRACTICE.length,4);assert.equal(new Set(LEVELS.map(level=>level.id)).size,25);
  for(const course of ['forest','mountain','park','town','factory'])assert.equal(LEVELS.filter(level=>level.course===course).length,5);
  const kinds=new Set(PRACTICE.flatMap(level=>level.editable.map(cell=>shape(level.solution[cell]))));assert.deepEqual([...kinds].sort(),['elbow','straight','tee']);
});
