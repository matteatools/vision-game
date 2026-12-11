(function(root) {
  'use strict';
  // Communication presentation only; the battle model owns confirmation and turns.
  class AgentAppointment {
    constructor({sound,clock=root,reduceMotion=()=>root.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches??false,isHidden=()=>!!root.document?.hidden}) {
      this.sound=sound;this.clock=clock;this.reduceMotion=reduceMotion;this.isHidden=isHidden;
      this.timer=null;this.serial=0;this.stage=null;this.view=null;this.next=null;
      this.sequence=[['receiving',0],['verifying',350],['revealed',550],['appointed',550]];
      this.effectPrefix='identity';this.confirmDuration=420;
    }
    get readyStage() { return this.sequence.at(-1)[0]; }
    get ready() { return this.stage===this.readyStage; }
    cancel() {
      this.serial++;this.clock.clearTimeout(this.timer);this.timer=null;
      if(this.stage!==null)this.sound.stopEffects();
      this.stage=null;this.view=null;this.next=null;
    }
    later(delay,callback) {
      const serial=++this.serial;
      this.timer=this.clock.setTimeout(()=>{
        if(serial!==this.serial)return;
        this.timer=null;callback();
      },delay);
    }
    show(stage,quiet=false) {
      this.stage=stage;this.view?.onStage(stage);
      if(!quiet)this.sound.effect(`${this.effectPrefix}-${stage}`);
      if(this.ready)this.view?.onReady();
    }
    present(view) {
      this.cancel();this.view=view;
      if(this.reduceMotion()||this.isHidden()) { this.show(this.readyStage,this.isHidden());return; }
      let index=0;
      const advance=()=>{
        this.show(this.sequence[index++][0]);
        if(index<this.sequence.length)this.later(this.sequence[index][1],advance);
      };
      advance();
    }
    confirm(next) {
      if(!this.ready)return false;
      this.next=next;this.show('accepted');
      this.later(this.reduceMotion()?180:this.confirmDuration,()=>this.finish());
      return true;
    }
    finish() {
      const next=this.next;this.cancel();next?.();
    }
    settle() {
      if(this.stage===null)return;
      if(this.stage==='accepted') { this.finish();return; }
      if(this.ready)return;
      this.serial++;this.clock.clearTimeout(this.timer);this.timer=null;
      this.sound.stopEffects();this.show(this.readyStage,true);
    }
  }
  class AgentHandoff extends AgentAppointment {
    constructor(options) {
      super(options);
      this.sequence=[['routing',0],['called',260],['ready',440]];
      this.effectPrefix='handoff';this.confirmDuration=360;
    }
  }
  if(typeof module!=='undefined'&&module.exports)module.exports={AgentAppointment,AgentHandoff};
  else { root.AgentAppointment=AgentAppointment;root.AgentHandoff=AgentHandoff; }
})(typeof window==='undefined'?globalThis:window);
