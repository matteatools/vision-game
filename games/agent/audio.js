(function(root) {
  'use strict';
  class AgentAudio {
    constructor(options={}) {
      this.data=options.data||root.AGENT_AUDIO_DATA||{};
      this.createContext=options.createContext||(()=>new (root.AudioContext||root.webkitAudioContext)());
      this.enabled=options.enabled??true; this.musicVolume=options.musicVolume??.38; this.effectsVolume=options.effectsVolume??.65;
      this.scene='silent'; this.hidden=false; this.progress=0; this.buffers={}; this.fx=new Set(); this.musicVoices=new Set();
      this.music=null; this.offset=0; this.lastEffect=new Map(); this.context=null; this.ready=null;
    }
    async unlock() {
      if(!this.enabled||this.hidden)return false;
      try {
        if(!this.context) {
          const ctx=this.context=this.createContext();
          this.master=ctx.createGain();this.master.gain.value=.9;
          this.limiter=ctx.createDynamicsCompressor();this.limiter.threshold.value=-10;this.limiter.knee.value=6;this.limiter.ratio.value=5;this.limiter.attack.value=.003;this.limiter.release.value=.12;
          this.master.connect(this.limiter);this.limiter.connect(ctx.destination);
          this.filter=ctx.createBiquadFilter();this.filter.type='lowpass';this.filter.Q.value=.4;
          this.musicGain=ctx.createGain();this.musicGain.gain.value=0;
          this.filter.connect(this.musicGain);this.musicGain.connect(this.master);
          this.fxGain=ctx.createGain();this.fxGain.gain.value=this.effectsVolume;this.fxGain.connect(this.master);
          this.ready=Promise.all(Object.entries(this.data).map(async([name,base64])=>{
            const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
            this.buffers[name]=await ctx.decodeAudioData(bytes.buffer);
          })).then(()=>true).catch(()=>false);
        }
        if(this.context.state!=='running')await this.context.resume();
        const loaded=await this.ready;
        if(loaded)this.sync();
        return loaded;
      } catch { return false; }
    }
    setEnabled(enabled) {
      this.enabled=!!enabled;
      if(!this.enabled){this.stopMusic(true);this.stopEffects();}
      else void this.unlock();
    }
    setVolumes(music,effects) {
      this.musicVolume=Math.max(0,Math.min(1,music));this.effectsVolume=Math.max(0,Math.min(1,effects));this.mix();
    }
    setScene(scene) {
      if(scene!==this.scene){this.stopEffects();this.scene=scene;}
      this.sync();
    }
    setProgress(progress) {this.progress=Math.max(0,Math.min(1,progress));this.mix();}
    setHidden(hidden) {
      this.hidden=hidden;
      if(hidden){this.stopMusic(true);this.stopEffects();}else this.sync();
    }
    mix() {
      if(!this.context)return;
      const t=this.context.currentTime;
      const level=['identity','handoff'].includes(this.scene)?.22:this.scene==='lobby'?.45:this.scene==='practice'?.65:.85+this.progress*.18;
      const gain=this.musicVolume*1.6*level;
      this.fxGain.gain.setTargetAtTime(this.effectsVolume,t,.025);
      if(this.music)this.musicGain.gain.setTargetAtTime(gain,t,.08);
      this.filter.frequency.setTargetAtTime(this.scene==='mission'?1600+this.progress*1000:this.scene==='practice'?1300:850,t,.18);
    }
    sync() {
      if(!this.context||!this.buffers.music)return;
      if(!this.enabled||this.hidden||this.scene==='silent'){this.stopMusic(false);return;}
      if(!this.music) {
        // End any fading predecessor before starting a single replacement loop.
        for(const voice of this.musicVoices){try{voice.stop();}catch{}voice.disconnect();}
        this.musicVoices.clear();
        const source=this.context.createBufferSource();source.buffer=this.buffers.music;source.loop=true;source.connect(this.filter);
        const voice={source,started:this.context.currentTime,offset:this.offset};this.music=voice;this.musicVoices.add(source);
        source.onended=()=>{source.disconnect();this.musicVoices.delete(source);};
        this.musicGain.gain.cancelScheduledValues(this.context.currentTime);this.musicGain.gain.setValueAtTime(0,this.context.currentTime);
        source.start(this.context.currentTime,this.offset%source.buffer.duration);
      }
      this.mix();
    }
    stopMusic(immediate=false) {
      if(!this.context)return;
      const now=this.context.currentTime;
      if(this.music) {
        this.offset=(this.music.offset+now-this.music.started)%this.buffers.music.duration;
        this.music=null;
      }
      this.musicGain.gain.cancelScheduledValues(now);
      if(immediate)this.musicGain.gain.setValueAtTime(0,now);
      else {this.musicGain.gain.setValueAtTime(this.musicGain.gain.value,now);this.musicGain.gain.linearRampToValueAtTime(0,now+.025);}
      for(const source of this.musicVoices){try{source.stop(now+(immediate?0:.025));}catch{}}
      if(immediate){for(const source of this.musicVoices)source.disconnect();this.musicVoices.clear();}
    }
    stopEffects() {
      for(const source of this.fx){try{source.stop();}catch{}source.disconnect();}
      this.fx.clear();this.lastEffect.clear();
    }
    effect(name) {
      if(!this.enabled||this.hidden||!this.context||this.context.state!=='running'||!this.buffers[name])return;
      const now=this.context.currentTime;
      if(now-(this.lastEffect.get(name)??-Infinity)<.03)return;
      this.lastEffect.set(name,now);
      if(this.fx.size>=6){const oldest=this.fx.values().next().value;try{oldest.stop();}catch{}oldest.disconnect();this.fx.delete(oldest);}
      const source=this.context.createBufferSource();source.buffer=this.buffers[name];source.connect(this.fxGain);this.fx.add(source);
      source.onended=()=>{source.disconnect();this.fx.delete(source);};source.start(now);
    }
    disconnect() {
      this.scene='silent';this.stopMusic(true);this.stopEffects();this.effect('out');
    }
  }
  if(typeof module!=='undefined'&&module.exports)module.exports={AgentAudio};else root.AgentAudio=AgentAudio;
})(typeof window==='undefined'?globalThis:window);
