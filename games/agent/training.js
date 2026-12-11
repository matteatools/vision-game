(function (root) {
  'use strict';
  const { shuffle } = typeof module !== 'undefined' && module.exports ? require('./engine.js?v=14590ff08af2') : root.AgentEngine;
  const modes = Object.freeze([
    Object.freeze({ count:12, choices:20 }),
    Object.freeze({ count:24, choices:40 }),
    Object.freeze({ count:36, choices:60 })
  ]);
  class MemoryTraining {
    constructor(ids, { count = 12, practice = false, random = Math.random } = {}) {
      if (ids.length !== 60 || new Set(ids).size !== 60) throw new Error('Memory training requires 60 different items.');
      this.practice = practice === true;
      const mode = this.practice ? { count:3, choices:6 } : modes.find(mode => mode.count === count);
      if (!mode) throw new Error('Choose 12, 24, or 36 items to memorize.');
      this.sequence = shuffle(ids, random).slice(0, mode.count);
      this.targets = new Set(this.sequence);
      const decoys = shuffle(ids.filter(id => !this.targets.has(id)), random).slice(0, mode.choices - mode.count);
      this.choices = shuffle([...this.sequence, ...decoys], random);
      this.secured = new Set(); this.mistake = null;
      this.phase = 'ready'; this.index = -1;
    }
    get score() { return this.secured.size; }
    get maxScore() { return this.sequence.length; }
    get perfect() { return this.phase === 'complete' && this.score === this.maxScore; }
    get current() { return this.phase === 'memorizing' ? this.sequence[this.index] : null; }
    get pageCount() { return Math.ceil(this.choices.length / 10); }
    page(index) {
      if (!Number.isInteger(index) || index < 0 || index >= this.pageCount) throw new Error('Invalid training page.');
      return this.choices.slice(index * 10, index * 10 + 10);
    }
    start() {
      if (this.phase !== 'ready') return false;
      this.phase = 'memorizing'; this.index = 0; return true;
    }
    advance() {
      if (this.phase !== 'memorizing') return false;
      this.index++;
      if (this.index === this.sequence.length) this.phase = 'reviewing';
      return this.phase === 'memorizing';
    }
    completeOverview() {
      if (this.phase !== 'reviewing') return false;
      this.phase = 'recalling'; return true;
    }
    reviewAgain() {
      if (!this.practice || this.phase !== 'recalling') return false;
      this.phase = 'reviewing'; return true;
    }
    take(id) {
      if (this.phase !== 'recalling' || !this.choices.includes(id) || this.secured.has(id)) return { kind: 'ignored' };
      if (!this.targets.has(id)) {
        if (this.practice) return { kind:'retry', id, score:this.score };
        this.mistake = id; this.phase = 'busted';
        return { kind: 'busted', id, score: this.score };
      }
      this.secured.add(id);
      if (this.score === this.maxScore) this.phase = 'complete';
      return { kind: 'secured', id, score: this.score };
    }
    finish() {
      if (this.phase !== 'recalling') return false;
      this.phase = 'finished'; return true;
    }
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { MemoryTraining, modes };
  else root.AgentTraining = { MemoryTraining, modes };
})(typeof window === 'undefined' ? globalThis : window);
