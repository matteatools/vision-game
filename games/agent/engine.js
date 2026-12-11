(function (root) {
  'use strict';

  function shuffle(values, random = Math.random) {
    const result = [...values];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  // Overlapping similarity groups belong to one family. Keeping the whole
  // family avoids splitting pairs that share an item with another group.
  function similarityFamilies(theme) {
    const neighbors = new Map(theme.items.map(item => [item.id, new Set()]));
    for (const group of theme.groups) {
      const [first, ...rest] = group.item_ids;
      for (const id of group.item_ids) {
        if (!neighbors.has(id)) throw new Error(`Unknown similarity item: ${id}`);
      }
      for (const id of rest) {
        neighbors.get(first).add(id);
        neighbors.get(id).add(first);
      }
    }
    const visited = new Set();
    const families = [];
    for (const id of neighbors.keys()) {
      if (visited.has(id)) continue;
      const family = [];
      const pending = [id];
      visited.add(id);
      while (pending.length) {
        const current = pending.pop();
        family.push(current);
        for (const neighbor of neighbors.get(current)) {
          if (!visited.has(neighbor)) { visited.add(neighbor); pending.push(neighbor); }
        }
      }
      families.push(family);
    }
    return families;
  }

  function selectItemIds(theme, count, random = Math.random) {
    if (![20, 40, 60].includes(count)) throw new Error('Choose 20, 40, or 60 items.');
    const allIds = theme.items.map(item => item.id);
    if (count === 60) return shuffle(allIds, random);
    const families = shuffle(similarityFamilies(theme), random);
    if (count === 20) {
      if (families.length < count) throw new Error('Not enough distinct similarity families.');
      return families.slice(0, count).map(family => family[Math.floor(random() * family.length)]);
    }
    // Exact subset sum: choose complete families, never trim a pair or trio
    // just to meet the 40-item limit. Shuffle first to vary each new session.
    const selections = new Map([[0, []]]);
    for (const family of families.filter(group => group.length >= 2)) {
      for (const [size, selected] of [...selections]) {
        const nextSize = size + family.length;
        if (nextSize <= count && !selections.has(nextSize)) {
          selections.set(nextSize, [...selected, ...family]);
        }
      }
    }
    if (!selections.has(count)) throw new Error('Cannot form 40 items from complete similarity families.');
    return shuffle(selections.get(count), random);
  }

  function sizesFor(total, random) {
    const sizes = [];
    while (total > 0) {
      const choices = [2, 3, 4, 5].filter(n => n <= total && total - n !== 1);
      const size = choices[Math.floor(random() * choices.length)];
      sizes.push(size);
      total -= size;
    }
    return sizes;
  }

  // Re-deal on every round. An item can never occur twice in the same scene.
  function createScenes(ids, random = Math.random, { singleCount = 0 } = {}) {
    if (ids.length < 5 || new Set(ids).size !== ids.length) {
      throw new Error('At least five distinct item IDs are required.');
    }
    if (!Number.isInteger(singleCount) || singleCount < 0 || singleCount > ids.length - 3) {
      throw new Error('Single appearances must leave at least three repeat items.');
    }
    // Choose again each round, within the selected difficulty's existing pool.
    const selection = shuffle(ids, random);
    const singles = new Set(selection.slice(0, singleCount));
    const repeats = selection.slice(singleCount);
    const sizes = sizesFor(ids.length * 2 - singleCount, random);
    for (let attempt = 0; attempt < 200; attempt++) {
      const deck = shuffle([...ids, ...repeats], random);
      let offset = 0;
      const scenes = sizes.map(size => {
        const scene = deck.slice(offset, offset + size);
        offset += size;
        return scene;
      });
      // Even the final scene requires memory: mix an unseen item with a repeat.
      const last = scenes.at(-1);
      const mixedEnding = !singleCount || (last.some(id => singles.has(id)) && last.some(id => !singles.has(id)));
      if (mixedEnding && scenes.every(scene => new Set(scene).size === scene.length)) return scenes;
    }
    // A bounded fallback also supports deterministic or pathological RNGs.
    const scenes = [];
    const lastSingle = singleCount ? selection[0] : null;
    const lastRepeat = singleCount ? repeats[0] : null;
    for (const pass of [ids.filter(id => id !== lastSingle), repeats.filter(id => id !== lastRepeat)]) {
      const deck = shuffle(pass, random);
      let offset = 0;
      for (const size of sizesFor(deck.length, random)) {
        scenes.push(deck.slice(offset, offset + size));
        offset += size;
      }
    }
    const dealt = shuffle(scenes, random);
    if (singleCount) dealt.push(shuffle([lastSingle, lastRepeat], random));
    return dealt;
  }

  class Round {
    constructor(ids, options = {}) {
      this.scenes = options.scenes || createScenes(ids, options.random, { singleCount: options.singleCount ?? 0 });
      const appearances = new Map();
      for (const id of this.scenes.flat()) appearances.set(id, (appearances.get(id) || 0) + 1);
      this.maxScore = [...appearances.values()].filter(count => count === 2).length;
      this.singleCount = [...appearances.values()].filter(count => count === 1).length;
      this.phase = 'ready';
      this.sceneIndex = -1;
      this.seen = new Map();
      this.secured = new Set();
      this.history = [];
      this.missed = 0;
      this.mistake = null;
    }
    get current() { return this.scenes[this.sceneIndex] || []; }
    get score() { return this.phase === 'busted' ? 0 : this.secured.size; }
    get perfect() { return this.phase === 'complete' && this.score === this.maxScore; }
    advance() {
      if (this.phase === 'busted' || this.phase === 'complete') return false;
      if (this.phase === 'active') {
        const entry = this.history.at(-1);
        entry.missed = this.current.filter(id => this.seen.get(id) === 2 && !this.secured.has(id));
        this.missed += entry.missed.length;
      }
      this.sceneIndex++;
      if (this.sceneIndex >= this.scenes.length) {
        this.phase = 'complete';
        return false;
      }
      this.phase = 'active';
      this.current.forEach(id => this.seen.set(id, (this.seen.get(id) || 0) + 1));
      this.history.push({ scene: this.sceneIndex + 1, ids: [...this.current], taken: [], missed: [], mistake: null });
      return true;
    }
    take(id) {
      if (this.phase !== 'active' || !this.current.includes(id) || this.secured.has(id)) {
        return { kind: 'ignored' };
      }
      if (this.seen.get(id) !== 2) {
        this.mistake = { id, scene: this.sceneIndex + 1, previousAppearances: this.seen.get(id) - 1 };
        this.history.at(-1).mistake = id;
        this.phase = 'busted';
        return { kind: 'busted', ...this.mistake };
      }
      this.secured.add(id);
      this.history.at(-1).taken.push(id);
      return { kind: 'secured', id, score: this.score };
    }
  }

  const api = { shuffle, similarityFamilies, selectItemIds, createScenes, Round };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AgentEngine = api;
})(typeof window === 'undefined' ? globalThis : window);
