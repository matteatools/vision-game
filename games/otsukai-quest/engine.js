(function(root){
const D=typeof module!=='undefined'?require('./data.js'):root.GameData;
const N=typeof module!=='undefined'?require('./navigation.js'):root.GameNavigation;
const now = () => root.GameLifecycle?.clock.dateNow() ?? Date.now();
const sum=a=>a.reduce((n,c)=>n+c.value,0);
function changeBreakdown(amount){const out=[];for(const value of D.denominations){const count=Math.floor(amount/value);if(count){out.push({value,count});amount-=value*count;}}return out;}
const changeCount=amount=>changeBreakdown(amount).reduce((n,c)=>n+c.count,0);
const recordKey=(mode,stages)=>'three-days-v3-'+mode+'-'+stages.map(s=>Object.entries(s.order).sort(([a],[b])=>a.localeCompare(b)).map(([id,q])=>id+':'+q).join(',')).join('|');
class Game {
 constructor(stage,practice=false,mode='cash'){this.mode=mode==='card'?'card':'cash';this.stage=stage;this.practice=practice;this.bag={};this.wallet=[];this.tray=[];this.visible=[];this.cart={};this.location='home';this.nextId=0;this.extra=0;this.started=null;this.finished=null;this.failedAt=null;this.stats={moves:0,shuffles:0,changes:0,changeCoins:0,exact:0,returns:0};this.addMoney(Math.ceil(this.total(stage.order)/1000)*1000+500);for(const v of [100,50,10,10,5,1,1,1])this.addMoney(v);}
 total(items){return Object.entries(items).reduce((n,[id,q])=>n+D.products[id].price*q,0);}
 addMoney(amount){this.drawn=null;for(const value of D.denominations){while(amount>=value){this.wallet.push({id:++this.nextId,value});amount-=value;}}}
 start(){if(this.started===null)this.started=now();}
 elapsed(){const end=this.finished??this.failedAt??now(),t=this.travel;return this.started===null?0:((t?t.start:end)-this.started)/1000+this.extra+(t?t.cost*Math.min(1,(end-t.start)/t.duration):0);}
 distance(id){return N.distance(this.location,id);}
 beginTravel(id){if(this.travel)return false;const cost=this.distance(id);this.travel={id,from:this.location,start:now(),cost,duration:Math.max(650,Math.min(6000,cost*430))};return true;}
 endTravel(){if(!this.travel)return false;const t=this.travel;this.started+=now()-t.start;this.travel=null;this.move(t.id);return true;}
 move(id){this.cancel();const t=this.distance(id);this.extra+=t;this.stats.moves+=Number(t>0);this.location=id;this.cart={};return t;}
 openWallet(){this.cancel();if(!this.drawn)this.sample();else this.visible=this.drawn.filter(id=>this.wallet.some(c=>c.id===id));}
 sample(){const coins=this.wallet.filter(c=>c.value<1000);for(let i=coins.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[coins[i],coins[j]]=[coins[j],coins[i]];}this.visible=coins.map(c=>c.id);this.drawn=[...this.visible];}
 shuffle(){this.stats.shuffles++;this.sample();}
 select(id){const i=this.wallet.findIndex(c=>c.id===id);if(i<0)return false;const c=this.wallet[i];this.wallet.splice(i,1);this.tray.push(c);this.visible=this.visible.filter(x=>x!==id);return true;}
 undo(id){const i=this.tray.findIndex(c=>c.id===id);if(i<0)return;const [c]=this.tray.splice(i,1);this.wallet.push(c);if(c.value<1000){this.visible.push(id);if(this.drawn&&!this.drawn.includes(id))this.drawn.push(id);}}
 cancel(){this.wallet.push(...this.tray);this.tray=[];this.visible=[];}
 validCart(){return Object.keys(this.cart).length>0&&Object.entries(this.cart).every(([id,q])=>D.products[id]?.shop===this.location&&Number.isInteger(q)&&q>0&&q+(this.bag[id]||0)<=3);}
 payCard(){if(this.mode!=='card'||!this.validCart())return {ok:false};const cost=this.total(this.cart),balance=sum(this.wallet)+sum(this.tray);if(cost>balance)return {ok:false};for(const [id,q]of Object.entries(this.cart))this.bag[id]=(this.bag[id]||0)+q;this.wallet=[];this.tray=[];this.visible=[];this.addMoney(balance-cost);this.cart={};return {ok:true,cost,paid:cost,change:0,card:true};}
 pay(){if(this.mode!=='cash'||!this.validCart())return {ok:false};const cost=this.total(this.cart),paid=sum(this.tray);if(!cost||paid<cost)return {ok:false};if(Object.keys(this.cart).some(id=>D.products[id].shop!==this.location))return {ok:false};for(const [id,q]of Object.entries(this.cart))this.bag[id]=(this.bag[id]||0)+q;this.tray=[];const change=paid-cost;this.addMoney(change);const changePieces=changeCount(change),changeSeconds=changePieces*D.penalties.change;if(change){this.extra+=changeSeconds;this.stats.changes++;this.stats.changeCoins+=changePieces;}else this.stats.exact++;this.cart={};return {ok:true,cost,paid,change,changePieces,changeSeconds};}
 refund(id,qty){if(!Number.isInteger(qty)||qty<1||qty>(this.bag[id]||0)||D.products[id].shop!==this.location)return false;this.bag[id]-=qty;if(!this.bag[id])delete this.bag[id];this.addMoney(D.products[id].price*qty);this.extra+=D.penalties.refund;this.stats.returns++;return true;}
 shrine(){if(this.location!=='shrine')return null;const returned={};for(const [id,q]of Object.entries(this.bag)){const extra=q-(this.stage.order[id]||0);if(extra>0){returned[id]=extra;this.bag[id]-=extra;if(!this.bag[id])delete this.bag[id];}}const refund=this.total(returned);this.addMoney(refund);this.extra+=D.penalties.shrine;if(refund)this.stats.returns++;return {returned,refund};}
 differences(){return [...new Set([...Object.keys(this.stage.order),...Object.keys(this.bag)])].filter(id=>(this.stage.order[id]||0)!==(this.bag[id]||0)).map(id=>({id,want:this.stage.order[id]||0,have:this.bag[id]||0}));}
 fail(){this.failedAt??=now();}
 finish(){if(this.failedAt!==null)return false;if(this.finished!==null)return true;if(this.location!=='home'||this.differences().length)return false;this.finished=now();return true;}
}
class Week {
 constructor(mode='cash',stages=null){this.mode=mode==='card'?'card':'cash';this.results=[];this.stages=JSON.parse(JSON.stringify(stages||D.makeCourse()));this.game=new Game(this.stages[0],false,this.mode);}
 total(){return this.results.reduce((n,r)=>n+r.time,0);}
 completeDay(){const g=this.game;if(g.finished===null||g.differences().length||g.location!=='home')return false;if(this.results.length===g.stage.day)this.results.push({day:g.stage.day,weekday:g.stage.weekday,time:g.elapsed(),exact:g.stats.exact,payments:g.stats.exact+g.stats.changes});return true;}
 next(){if(this.results.length!==this.game.stage.day+1||this.results.length>=this.stages.length)return false;this.game=new Game(this.stages[this.results.length],false,this.mode);return this.game;}
 get complete(){return this.results.length===this.stages.length;}
 get key(){return recordKey(this.mode,this.stages);}
}
// A fixed course makes repeat time-attack records comparable.
const rushItems=['bread0','milk0','veg5','egg1','tofu1','fish3','fruit6','meat1','noodle5','veg7'];
class Rush extends Game {
 constructor(){
  super({id:'rush-v1',name:'ひたすら おかいもの',order:Object.fromEntries(rushItems.map(id=>[id,1]))},false,'cash');
  this.rush=true;this.index=0;this.wallet=[];this.nextId=0;this.addMoney(9999);this.lastPurchase=null;
 }
 get key(){return 'rush-v2-'+this.mode;}
 get current(){return D.products[rushItems[this.index]];}
 prepare(){if(this.finished!==null||this.index>=rushItems.length)return false;this.cancel();this.location=this.current.shop;this.cart={[this.current.id]:1};if(this.mode==='cash')this.openWallet();return true;}
 validCart(){return this.finished===null&&!!this.current&&Object.keys(this.cart).length===1&&this.cart[this.current.id]===1&&super.validCart();}
 completePurchase(result){
  if(!result.ok||!this.current||this.bag[this.current.id]!==1)return false;
  this.lastPurchase={...result,item:this.current};this.index++;
  if(this.index===rushItems.length)this.finished=now();else this.prepare();
  return true;
 }
}
const api={Game,Week,Rush,rushItems,sum,changeBreakdown,changeCount,recordKey};if(typeof module!=='undefined')module.exports=api;else root.GameEngine=api;
})(typeof window!=='undefined'?window:globalThis);

