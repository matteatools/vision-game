(function(root) {
  'use strict';
  const STORAGE_KEY='agent-solo-records-v1', LIMIT=100;
  const choices={12:20,24:40,36:60};
  function valid(record) {
    return record && typeof record.id==='string' && record.id.length<100 && Number.isFinite(Date.parse(record.date)) &&
      ['spy','school'].includes(record.theme) && choices[record.count]===record.choices &&
      Number.isInteger(record.captures) && record.captures>=0 && record.captures<=record.count &&
      ['complete','failed','stopped'].includes(record.result) &&
      (record.result!=='complete'||record.captures===record.count) &&
      ['memoryMs','selectionMs'].every(key=>Number.isFinite(record[key])&&record[key]>=0);
  }
  const keyOf=record=>`${record.theme}-${record.count}`;
  class SoloAttempt {
    constructor({count,theme,now=()=>performance.now(),date=()=>Date.now()}={}) {
      this.count=count;this.theme=theme;this.now=now;this.date=date;
      this.stage=null;this.visible=true;this.since=null;this.memoryMs=0;this.selectionMs=0;this.record=null;
    }
    flush() {
      if(this.since!==null) {
        const current=this.now(),elapsed=Math.max(0,current-this.since);
        if(this.stage==='memory')this.memoryMs+=elapsed;
        if(this.stage==='selection')this.selectionMs+=elapsed;
        this.since=current;
      }
    }
    activate(stage) {
      if(this.record||!['memory','selection'].includes(stage))return;
      if(this.stage===stage)return;
      this.flush();this.stage=stage;this.since=this.visible?this.now():null;
    }
    setVisible(visible) {
      if(this.record||this.visible===visible)return;
      this.flush();this.visible=visible;this.since=visible&&this.stage?this.now():null;
    }
    finish(captures,result) {
      if(this.record)return this.record;
      if(this.stage!=='selection')return null;
      this.flush();this.since=null;this.stage=null;
      const date=new Date(this.date()).toISOString();
      this.record=Object.freeze({id:`${date}-${Math.random().toString(36).slice(2,10)}`,date,theme:this.theme,
        count:this.count,choices:choices[this.count],captures,result,
        memoryMs:Math.round(this.memoryMs),selectionMs:Math.round(this.selectionMs)});
      return this.record;
    }
  }
  class RecordBook {
    constructor(storage) {
      this.storage=storage;this.records=[];this.best={};this.persistent=true;
      try {
        const saved=JSON.parse(storage?.getItem(STORAGE_KEY)||'null');
        if(saved?.version===1) {
          this.records=(Array.isArray(saved.records)?saved.records:[]).filter(valid).slice(0,LIMIT);
          for(const record of Object.values(saved.best||{}))if(valid(record))this.considerBest(record);
          for(const record of this.records)this.considerBest(record);
        }
      } catch { /* Corrupt or unavailable storage must not block play. */ }
    }
    considerBest(record) {
      const key=keyOf(record),previous=this.best[key];
      if(!previous||record.captures>previous.captures||record.captures===previous.captures&&record.date>previous.date)this.best[key]=record;
    }
    add(record) {
      if(!valid(record))return false;
      if(this.records.some(entry=>entry.id===record.id))return this.persistent;
      this.records.unshift(record);this.records=this.records.slice(0,LIMIT);this.considerBest(record);
      try {
        if(!this.storage?.setItem)throw new Error('Storage unavailable');
        this.storage.setItem(STORAGE_KEY,JSON.stringify({version:1,records:this.records,best:this.best}));
        this.persistent=true;
      } catch { this.persistent=false; }
      return this.persistent;
    }
    highest(theme,count) { return this.best[`${theme}-${count}`]?.captures??0; }
  }
  const api={SoloAttempt,RecordBook,STORAGE_KEY,LIMIT};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.AgentRecords=api;
})(typeof window==='undefined'?globalThis:window);
