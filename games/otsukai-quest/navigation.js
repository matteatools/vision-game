(function(root){
const D=typeof module!=='undefined'?require('./data.js'):root.GameData;
function place(id){if(id==='home')return D.home;if(id==='shrine')return {id,x:1,y:0,name:'じんじゃ'};if(/^road[0-4]$/.test(id))return {id,x:0,y:Number(id.slice(4)),name:'みち'};const shop=D.shops.find(s=>s.id===id);if(!shop)throw Error('Unknown destination');return shop;}
function route(from,to){const a=place(from),b=place(to);return [a,{x:0,y:a.y},{x:0,y:b.y},b].filter((p,i,all)=>!i||p.x!==all[i-1].x||p.y!==all[i-1].y);}
function distance(from,to){if(from===to)return 0;return route(from,to).slice(1).reduce((n,p,i)=>{const a=route(from,to)[i];return n+Math.abs(p.x-a.x)+Math.abs(p.y-a.y);},0)*2;}
function next(from,direction){const a=place(from);if(a.x!==0)return ((a.x<0&&direction==='right')||(a.x>0&&direction==='left'))?'road'+a.y:null;if(direction==='up')return a.y>0?'road'+(a.y-1):null;if(direction==='down')return a.y<4?'road'+(a.y+1):a.y===4?'home':null;const x=direction==='left'?-1:direction==='right'?1:0;if(!x||a.y===5)return null;return D.shops.find(s=>s.x===x&&s.y===a.y)?.id||(x===1&&a.y===0?'shrine':null);}
function point(points,fraction){const lengths=points.slice(1).map((p,i)=>Math.hypot(p.x-points[i].x,p.y-points[i].y)),total=lengths.reduce((a,b)=>a+b,0);let left=Math.max(0,Math.min(1,fraction))*total;for(let i=0;i<lengths.length;i++){if(left<=lengths[i]&&lengths[i]>0){const t=left/lengths[i];return {x:points[i].x+(points[i+1].x-points[i].x)*t,y:points[i].y+(points[i+1].y-points[i].y)*t};}left-=lengths[i];}return points.at(-1);}
const api={place,route,distance,next,point};if(typeof module!=='undefined')module.exports=api;else root.GameNavigation=api;
})(typeof window!=='undefined'?window:globalThis);

