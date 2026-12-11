(function(root) {
  'use strict';
  class AgentEffects {
    constructor({shell,overlay,completionOverlay,clock=root,reduceMotion=()=>root.matchMedia('(prefers-reduced-motion: reduce)').matches}) {
      this.shell=shell;this.overlay=overlay;this.completionOverlay=completionOverlay;this.clock=clock;this.reduceMotion=reduceMotion;this.timer=null;this.callback=null;this.serial=0;
    }
    capture(button,score) {
      button?.classList.add('capture-confirm');
      if(button)button.insertAdjacentHTML('beforeend','<span class="capture-lock" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span class="capture-bonus" aria-hidden="true">＋1</span>');
      if(score&&!this.reduceMotion()) {
        score.getAnimations?.().forEach(animation=>animation.cancel());
        score.animate?.([{color:'#f6f8d9',transform:'scale(1.3)'},{color:'#e5ebc8',transform:'scale(.96)',offset:.6},{color:'#d6e4b5',transform:'scale(1)'}],{duration:380,easing:'ease-out'});
      }
    }
    disconnect(callback,{elimination=false}={}) {
      this.cancel();this.callback=callback;const serial=++this.serial;
      this.shell.setAttribute('inert','');this.shell.ownerDocument.body.dataset.signal='lost';
      this.overlay.hidden=false;
      const duration=this.reduceMotion()?(elimination?1800:1200):(elimination?3000:2200);
      this.timer=this.clock.setTimeout(()=>{if(serial===this.serial)this.finish();},duration);
    }
    complete(callback,{final=false,perfect=false,victory=false}={}) {
      this.cancel();this.callback=callback;const serial=++this.serial;
      this.shell.setAttribute('inert','');this.shell.ownerDocument.body.dataset.signal='complete';
      this.completionOverlay.hidden=false;
      const duration=this.reduceMotion()?(final||perfect||victory?1600:1200):(victory?3400:perfect?(final?3400:3000):(final?2900:2400));
      this.timer=this.clock.setTimeout(()=>{if(serial===this.serial)this.finish();},duration);
    }
    finish() {const callback=this.callback;this.cancel();callback?.();}
    cancel() {
      this.serial++;if(this.timer!==null)this.clock.clearTimeout(this.timer);
      this.timer=null;this.callback=null;this.overlay.hidden=true;
      if(this.completionOverlay)this.completionOverlay.hidden=true;
      delete this.shell.ownerDocument.body.dataset.signal;this.shell.removeAttribute('inert');
    }
  }
  if(typeof module!=='undefined'&&module.exports)module.exports={AgentEffects};else root.AgentEffects=AgentEffects;
})(typeof window==='undefined'?globalThis:window);
