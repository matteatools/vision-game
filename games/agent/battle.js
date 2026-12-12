(function(root) {
  'use strict';
  const { MemoryTraining } = typeof module !== 'undefined' && module.exports ? require('./training.js?v=ca125eb97c9c') : root.AgentTraining;
  const { assign } = typeof module !== 'undefined' && module.exports ? require('./agent-names.js?v=be6f67942b50') : root.AgentNames;
  class MemoryBattle extends MemoryTraining {
    constructor(ids, { count=12, players=2, firstPlayer=0, agentNames=null, random=Math.random }={}) {
      super(ids,{count,random});
      if (!Number.isInteger(players) || players<2 || players>8) throw new Error('Choose two to eight players.');
      if (!Number.isInteger(firstPlayer) || firstPlayer<0 || firstPlayer>=players) throw new Error('Invalid first player.');
      const reuseNames=Array.isArray(agentNames) && agentNames.length===players && agentNames.every(name=>typeof name==='string' && name.trim()) && new Set(agentNames).size===players;
      this.players=(reuseNames?agentNames:assign(players,random)).map((name,id)=>({id,name,confirmed:reuseNames,active:true,captures:0,reason:null}));
      this.confirmIndex=reuseNames?players:0; this.phase=reuseNames?'ready':'identifying';
      this.firstPlayer=firstPlayer; this.turnIndex=firstPlayer; this.turnNumber=1;
      this.turnCaptures=0; this.claimedBy=new Map(); this.rejected=new Set();
      this.turnHistory=[]; this.winner=null; this.winReason=null;
    }
    get currentPlayer() { return this.players[this.turnIndex]; }
    get remaining() { return this.maxScore-this.score; }
    get activePlayers() { return this.players.filter(player=>player.active); }
    confirmAgent(index) {
      if(this.phase!=='identifying'||index!==this.confirmIndex) return false;
      this.players[index].confirmed=true;
      if(++this.confirmIndex===this.players.length) this.phase='ready';
      return true;
    }
    completeOverview() {
      if(!super.completeOverview()) return false;
      this.phase='handoff'; return true;
    }
    beginTurn() {
      if (this.phase!=='handoff') return false;
      this.phase='recalling'; return true;
    }
    recordTurn(outcome,item=null) {
      this.turnHistory.push({turn:this.turnNumber,player:this.currentPlayer.id,captures:this.turnCaptures,outcome,item});
    }
    nextPlayer() {
      do { this.turnIndex=(this.turnIndex+1)%this.players.length; } while(!this.currentPlayer.active);
      this.turnCaptures=0; this.turnNumber++; this.phase='handoff';
    }
    win(player,reason) {
      this.winner=player.id; this.winReason=reason; this.phase='complete';
    }
    eliminate(reason,item=null) {
      const player=this.currentPlayer;
      player.active=false; player.reason=reason;
      this.recordTurn(reason,item);
      if (this.activePlayers.length===1) this.win(this.activePlayers[0],'survival');
      else this.nextPlayer();
      return {kind:'eliminated',player:player.id,reason,item};
    }
    take(id,expectedTurn=this.turnNumber) {
      if (this.phase!=='recalling' || expectedTurn!==this.turnNumber || !this.choices.includes(id) || this.secured.has(id) || this.rejected.has(id)) return {kind:'ignored'};
      if (!this.targets.has(id)) {
        this.rejected.add(id); this.mistake={id,player:this.currentPlayer.id,turn:this.turnNumber};
        return this.eliminate('wrong',id);
      }
      const player=this.currentPlayer;
      this.secured.add(id); this.claimedBy.set(id,player.id); player.captures++; this.turnCaptures++;
      const action={kind:'secured',id,player:player.id,score:this.score,turnCaptures:this.turnCaptures};
      if (this.remaining===0) { this.recordTurn('last',id); this.win(player,'last'); }
      return action;
    }
    endTurn(expectedTurn=this.turnNumber) {
      if (this.phase!=='recalling' || expectedTurn!==this.turnNumber) return {kind:'ignored'};
      if (this.turnCaptures===0) return this.eliminate('no-capture');
      this.recordTurn('pass'); this.nextPlayer(); return {kind:'handoff'};
    }
    // A battle can only end by its victory conditions, never by solo score submission.
    finish() { return false; }
  }
  if(typeof module!=='undefined'&&module.exports) module.exports={MemoryBattle};
  else root.AgentBattle={MemoryBattle};
})(typeof window==='undefined'?globalThis:window);
