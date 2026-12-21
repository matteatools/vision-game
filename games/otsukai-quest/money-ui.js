(function(root){
// Positions are stable while selecting coins. A new draw (shuffle) gets a new layout.
function slots(rng=Math.random){
 let out=[];
 for(let attempt=0;attempt<8;attempt++){
  out=[];
  for(let tries=0;tries<6000&&out.length<15;tries++){
   const p={x:32+rng()*236,y:34+rng()*272,angle:-18+rng()*36};
   if(out.every(q=>Math.hypot(p.x-q.x,p.y-q.y)>=62))out.push(p);
  }
  if(out.length===15)return out;
 }
 // Bounded fallback keeps touch targets separate, even with a poor RNG.
 return Array.from({length:15},(_,i)=>({x:44+(i%3)*106+(rng()-.5)*12,y:34+Math.floor(i/3)*68,angle:-18+rng()*36}));
}
class Layout {
 constructor(rng=Math.random){this.rng=rng;this.pages=[];this.positions=new Map();}
 arrange(items){
  const occupied=new Set(),pending=[];
  for(const item of items){const slot=this.positions.get(item.id);if(slot!==undefined&&!occupied.has(slot))occupied.add(slot);else pending.push(item);}
  for(const item of pending){let slot=0;while(occupied.has(slot))slot++;this.positions.set(item.id,slot);occupied.add(slot);}
  return items.map(item=>{const slot=this.positions.get(item.id),page=Math.floor(slot/15);while(this.pages.length<=page)this.pages.push(slots(this.rng));const point=this.pages[page][slot%15];return {...item,...point,offsetX:Math.floor(point.x%13)-6,offsetY:Math.floor(point.y%13)-6,page,slot};});
 }
}
const api={slots,Layout};if(typeof module!=='undefined')module.exports=api;else root.MoneyUI=api;
})(typeof window!=='undefined'?window:globalThis);
