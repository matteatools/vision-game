import {rotations} from '../assets/network-core.js';

// Enumerate shape placements in order of actual swap count. Turning any
// piece before/after a swap cannot change the reachable shape placements.
export function shapeKey(level,masks){
  return level.swapCells.map(cell=>Math.min(...rotations(masks[cell]))).join(',');
}
export function exchangePlans(level,from){
  const queue=[{masks:[...from],plan:[]}],seen=new Map([[shapeKey(level,from),queue[0]]]);
  for(const state of queue){
    for(const a of level.swapCells)for(const b of level.swapCells){
      if(a>=b)continue;
      const masks=[...state.masks];
      [masks[a],masks[b]]=[masks[b],masks[a]];
      const key=shapeKey(level,masks);
      if(seen.has(key))continue;
      const next={masks,plan:[...state.plan,[a,b]]};
      queue.push(next);seen.set(key,next);
    }
  }
  return seen;
}
