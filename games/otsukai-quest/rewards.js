(function(root){
const D=typeof module!=='undefined'?require('./data.js'):root.GameData;
const key='otsukai-sanpo-stamps-v1';
function clean(raw){const out={};if(!raw||typeof raw!=='object')return out;for(const s of D.stamps)if(Number.isSafeInteger(raw[s.id])&&raw[s.id]>0)out[s.id]=raw[s.id];return out;}
function chances(elapsed,target){if(!Number.isFinite(elapsed)||!Number.isFinite(target)||elapsed<0||target<=0||elapsed>target)return null;const ratio=elapsed/target;return ratio<=.6?{normal:.40,rare:.40,special:.20}:ratio<=.8?{normal:.65,rare:.25,special:.10}:{normal:.80,rare:.17,special:.03};}
function award(game,collection,rng=Math.random){if(game.finished===null)return null;if(game.rewardChecked)return game.reward;game.rewardChecked=true;game.reward=null;if(game.practice)return null;const rates=chances(game.elapsed(),game.stage.target);if(!rates)return null;const roll=rng(),rarity=roll<rates.special?'special':roll<rates.special+rates.rare?'rare':'normal';const pool=D.stamps.filter(s=>s.rarity===rarity),stamp=pool[Math.min(pool.length-1,Math.floor(rng()*pool.length))];game.reward={...stamp,isNew:!collection[stamp.id]};collection[stamp.id]=(collection[stamp.id]||0)+1;return game.reward;}
const api={key,clean,chances,award};if(typeof module!=='undefined')module.exports=api;else root.GameRewards=api;
})(typeof window!=='undefined'?window:globalThis);
