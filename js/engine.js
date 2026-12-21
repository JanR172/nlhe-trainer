/* Engine: cards, hand evaluator, ranges, Monte Carlo equity. Shared global PK. */
(function (G) {
  const PK = G.PK || (G.PK = {});
  const RANKS = '23456789TJQKA';
  const SUITS = 'shdc';
  const SUIT_SYM = { s: '♠', h: '♥', d: '♦', c: '♣' };
  const RANK_NAME_CS = { 14: 'eso', 13: 'král', 12: 'dáma', 11: 'kluk', 10: 'desítka', 9: 'devítka', 8: 'osmička', 7: 'sedmička', 6: 'šestka', 5: 'pětka', 4: 'čtyřka', 3: 'trojka', 2: 'dvojka' };
  const RANK_PL_CS = { 14: 'esa', 13: 'krále', 12: 'dámy', 11: 'kluci', 10: 'desítky', 9: 'devítky', 8: 'osmičky', 7: 'sedmičky', 6: 'šestky', 5: 'pětky', 4: 'čtyřky', 3: 'trojky', 2: 'dvojky' };

  // card id 0..51: rank = (id>>2)+2 (2..14), suit = id&3
  const rankOf = c => (c >> 2) + 2;
  const suitOf = c => c & 3;
  const cardStr = c => RANKS[rankOf(c) - 2] + SUITS[suitOf(c)];
  const parseCard = s => (RANKS.indexOf(s[0].toUpperCase()) << 2) | SUITS.indexOf(s[1].toLowerCase());
  const rch = r => RANKS[r - 2];

  // ---------- evaluator ----------
  function straightHigh(mask) {
    if (mask & (1 << 14)) mask |= 2;
    for (let h = 14; h >= 5; h--) {
      const m = 31 << (h - 4);
      if ((mask & m) === m) return h;
    }
    return 0;
  }
  const rc = new Int8Array(15);
  // returns integer score; higher is better. category = score >> 20
  function evaluate(cards) {
    rc.fill(0);
    const sc = [0, 0, 0, 0], sm = [0, 0, 0, 0];
    let rmask = 0;
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i], r = (c >> 2) + 2, s = c & 3;
      rc[r]++; sc[s]++; sm[s] |= 1 << r; rmask |= 1 << r;
    }
    let fs = -1;
    for (let s = 0; s < 4; s++) if (sc[s] >= 5) fs = s;
    if (fs >= 0) {
      const sf = straightHigh(sm[fs]);
      if (sf) return (8 << 20) | (sf << 16);
    }
    let q = 0, t1 = 0, t2 = 0, p1 = 0, p2 = 0, p3 = 0;
    for (let r = 14; r >= 2; r--) {
      const n = rc[r];
      if (n === 4) q = r;
      else if (n === 3) { if (!t1) t1 = r; else if (!t2) t2 = r; }
      else if (n === 2) { if (!p1) p1 = r; else if (!p2) p2 = r; else if (!p3) p3 = r; }
    }
    const kick = (excl, k) => {
      let v = 0, got = 0;
      for (let r = 14; r >= 2 && got < k; r--) {
        if (rc[r] && excl.indexOf(r) < 0) { v = (v << 4) | r; got++; }
      }
      return v << (4 * (k - got));
    };
    if (q) return (7 << 20) | (q << 16) | (kick([q], 1) << 12);
    if (t1 && (t2 || p1)) return (6 << 20) | (t1 << 16) | (Math.max(t2, p1) << 12);
    if (fs >= 0) {
      let v = 0, got = 0;
      for (let r = 14; r >= 2 && got < 5; r--) if (sm[fs] & (1 << r)) { v = (v << 4) | r; got++; }
      return (5 << 20) | v;
    }
    const st = straightHigh(rmask);
    if (st) return (4 << 20) | (st << 16);
    if (t1) return (3 << 20) | (t1 << 16) | (kick([t1], 2) << 8);
    if (p1 && p2) return (2 << 20) | (p1 << 16) | (p2 << 12) | (kick([p1, p2], 1) << 8);
    if (p1) return (1 << 20) | (p1 << 16) | (kick([p1], 3) << 4);
    return kick([], 5);
  }
  const CAT_CS = ['Vysoká karta', 'Pár', 'Dva páry', 'Trojice', 'Postupka', 'Barva', 'Full house', 'Poker (čtveřice)', 'Postupka v barvě'];
  function describeScore(sc) {
    const cat = sc >> 20, a = (sc >> 16) & 15, b = (sc >> 12) & 15;
    switch (cat) {
      case 0: return 'Vysoká karta ' + RANK_NAME_CS[a];
      case 1: return 'Pár – ' + RANK_PL_CS[a];
      case 2: return 'Dva páry – ' + RANK_PL_CS[a] + ' a ' + RANK_PL_CS[b];
      case 3: return 'Trojice – ' + RANK_PL_CS[a];
      case 4: return 'Postupka do ' + (a === 14 ? 'esa' : RANK_NAME_CS[a] + 'y').replace('kingy', 'krále');
      case 5: return 'Barva, nejvyšší ' + RANK_NAME_CS[a];
      case 6: return 'Full house – ' + RANK_PL_CS[a] + ' a ' + RANK_PL_CS[b];
      case 7: return 'Poker – ' + RANK_PL_CS[a];
      case 8: return a === 14 ? 'Královská postupka v barvě' : 'Postupka v barvě';
    }
  }
  // fix "Postupka do" wording with explicit table
  const STRAIGHT_TO = { 5: 'pětky', 6: 'šestky', 7: 'sedmičky', 8: 'osmičky', 9: 'devítky', 10: 'desítky', 11: 'kluka', 12: 'dámy', 13: 'krále', 14: 'esa' };
  function describe(cards) {
    const sc = evaluate(cards);
    const cat = sc >> 20, a = (sc >> 16) & 15;
    if (cat === 4) return 'Postupka do ' + STRAIGHT_TO[a];
    if (cat === 8 && a !== 14) return 'Postupka v barvě do ' + STRAIGHT_TO[a];
    return describeScore(sc);
  }
  // best 5 cards (for highlighting): brute force 21 combos
  function best5(cards) {
    if (cards.length <= 5) return cards.slice();
    let best = -1, bestSet = null;
    const rec = (start, chosen) => {
      if (chosen.length === 5) { const sc = evaluate(chosen); if (sc > best) { best = sc; bestSet = chosen.slice(); } return; }
      for (let i = start; i < cards.length; i++) { chosen.push(cards[i]); rec(i + 1, chosen); chosen.pop(); }
    };
    rec(0, []);
    return bestSet;
  }

  // ---------- RNG / deck ----------
  function rand() {
    if (G.crypto && G.crypto.getRandomValues) { const a = new Uint32Array(1); G.crypto.getRandomValues(a); return a[0] / 4294967296; }
    return Math.random();
  }
  function shuffledDeck() {
    const d = []; for (let i = 0; i < 52; i++) d.push(i);
    for (let i = 51; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = d[i]; d[i] = d[j]; d[j] = t; }
    return d;
  }

  // ---------- 169 hand classes ----------
  // class string like "AKs", "AKo", "QQ"
  function handClass(c1, c2) {
    let r1 = rankOf(c1), r2 = rankOf(c2);
    if (r1 < r2) { const t = r1; r1 = r2; r2 = t; }
    if (r1 === r2) return rch(r1) + rch(r2);
    return rch(r1) + rch(r2) + (suitOf(c1) === suitOf(c2) ? 's' : 'o');
  }
  const ALL_CLASSES = [];
  for (let i = 12; i >= 0; i--) for (let j = 12; j >= 0; j--) {
    const a = RANKS[i], b = RANKS[j];
    if (i === j) ALL_CLASSES.push(a + b);
    else if (i > j) ALL_CLASSES.push(a + b + 's');
    else ALL_CLASSES.push(b + a + 'o');
  }
  // matrix cell (row i, col j) -> class; i,j 0 = Ace
  function matrixClass(i, j) {
    const a = RANKS[12 - i], b = RANKS[12 - j];
    if (i === j) return a + b;
    return i < j ? a + b + 's' : b + a + 'o';
  }
  function classCombos(cls) {
    const r1 = RANKS.indexOf(cls[0]) + 2, r2 = RANKS.indexOf(cls[1]) + 2;
    const out = [];
    for (let s1 = 0; s1 < 4; s1++) for (let s2 = 0; s2 < 4; s2++) {
      const c1 = ((r1 - 2) << 2) | s1, c2 = ((r2 - 2) << 2) | s2;
      if (r1 === r2) { if (s2 > s1) out.push([c1, c2]); }
      else if (cls[2] === 's' ? s1 === s2 : s1 !== s2) out.push([c1, c2]);
    }
    return out;
  }
  const classCount = cls => cls.length === 2 ? 6 : cls[2] === 's' ? 4 : 12;

  // range string parser: "22+, A2s+, KTs+, ATo+, KQo, 76s, A5s-A2s, 99-66"
  function parseRange(str) {
    const set = new Set();
    if (!str) return set;
    const ri = ch => RANKS.indexOf(ch.toUpperCase());
    for (let tok of str.split(',')) {
      tok = tok.trim(); if (!tok) continue;
      if (tok.includes('-')) {
        const [a, b] = tok.split('-').map(s => s.trim());
        if (a[0] === a[1]) { // pairs range
          let hi = ri(a[0]), lo = ri(b[0]); if (hi < lo) [hi, lo] = [lo, hi];
          for (let r = lo; r <= hi; r++) set.add(RANKS[r] + RANKS[r]);
        } else {
          const suf = a[2] || '';
          let hi = ri(a[1]), lo = ri(b[1]); if (hi < lo) [hi, lo] = [lo, hi];
          for (let r = lo; r <= hi; r++) set.add(a[0].toUpperCase() + RANKS[r] + suf);
        }
      } else if (tok.endsWith('+')) {
        const t = tok.slice(0, -1);
        if (t[0] === t[1]) { for (let r = ri(t[0]); r <= 12; r++) set.add(RANKS[r] + RANKS[r]); }
        else { const top = ri(t[0]); for (let r = ri(t[1]); r < top; r++) set.add(t[0].toUpperCase() + RANKS[r] + (t[2] || '')); }
      } else {
        if (tok.length === 2 && tok[0] !== tok[1]) { set.add(tok.toUpperCase() + 's'); set.add(tok.toUpperCase() + 'o'); }
        else set.add(tok[0].toUpperCase() + tok[1].toUpperCase() + (tok[2] || '').toLowerCase());
      }
    }
    return set;
  }
  function rangePercent(set) {
    let n = 0; set.forEach(c => n += classCount(c)); return n / 1326;
  }

  // ---------- Monte Carlo equity ----------
  // hero: [c1,c2]; opps: array of either {cards:[a,b]} fixed or {combos:[[a,b,w],...], total} weighted
  function pickWeighted(opp, dead) {
    const list = opp.combos;
    for (let tries = 0; tries < 60; tries++) {
      let x = rand() * opp.total, k = 0;
      // binary search on cumulative
      let lo = 0, hi = list.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (opp.cum[m] < x) lo = m + 1; else hi = m; }
      k = lo;
      const cb = list[k];
      if (!dead[cb[0]] && !dead[cb[1]]) return cb;
    }
    // fallback: uniform among not-dead
    const avail = list.filter(cb => !dead[cb[0]] && !dead[cb[1]]);
    return avail.length ? avail[Math.floor(rand() * avail.length)] : null;
  }
  function prepareRange(combos) { // combos [[a,b,w]]
    const cum = new Float64Array(combos.length); let t = 0;
    for (let i = 0; i < combos.length; i++) { t += combos[i][2]; cum[i] = t; }
    return { combos, cum, total: t };
  }
  function randomRange(dead) {
    const combos = [];
    for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) if (!dead || (!dead[a] && !dead[b])) combos.push([a, b, 1]);
    return prepareRange(combos);
  }
  function rangeFromClasses(set, weightFn) {
    const combos = [];
    set.forEach(cls => classCombos(cls).forEach(cb => combos.push([cb[0], cb[1], weightFn ? weightFn(cls) : 1])));
    return prepareRange(combos);
  }

  // returns {win, tie, equity} for hero; equity counts split shares
  function equity(hero, board, opps, iters) {
    iters = iters || 3000;
    let eq = 0, wins = 0, ties = 0, done = 0;
    const dead = new Uint8Array(52);
    const all7 = new Array(7);
    for (let it = 0; it < iters; it++) {
      dead.fill(0);
      dead[hero[0]] = dead[hero[1]] = 1;
      for (const c of board) dead[c] = 1;
      const oh = [];
      let ok = true;
      for (const o of opps) {
        let cb = o.cards || pickWeighted(o, dead);
        if (!cb || dead[cb[0]] || dead[cb[1]]) { ok = false; break; }
        dead[cb[0]] = dead[cb[1]] = 1; oh.push(cb);
      }
      if (!ok) continue;
      const b = board.slice();
      while (b.length < 5) {
        const c = Math.floor(rand() * 52);
        if (!dead[c]) { dead[c] = 1; b.push(c); }
      }
      const hs = evaluate([hero[0], hero[1], ...b]);
      let best = hs, nBest = 1, heroBest = true;
      for (const h of oh) {
        const s = evaluate([h[0], h[1], ...b]);
        if (s > best) { best = s; nBest = 1; heroBest = false; }
        else if (s === best) nBest++;
      }
      if (heroBest) { eq += 1 / nBest; if (nBest === 1) wins++; else ties++; }
      done++;
    }
    return { equity: done ? eq / done : 0, win: done ? wins / done : 0, tie: done ? ties / done : 0, n: done };
  }

  // range vs range equity on a board (both ranges prepared with prepareRange); returns equity of range A
  function rangeVsRange(rA, rB, board, iters) {
    iters = iters || 1500;
    const dead = new Uint8Array(52);
    let eq = 0, done = 0;
    for (let it = 0; it < iters; it++) {
      dead.fill(0); for (const c of board) dead[c] = 1;
      const a = pickWeighted(rA, dead); if (!a) continue; dead[a[0]] = dead[a[1]] = 1;
      const b = pickWeighted(rB, dead); if (!b) continue; dead[b[0]] = dead[b[1]] = 1;
      const bd = board.slice();
      while (bd.length < 5) { const c = Math.floor(rand() * 52); if (!dead[c]) { dead[c] = 1; bd.push(c); } }
      const sa = evaluate([a[0], a[1], ...bd]), sb = evaluate([b[0], b[1], ...bd]);
      eq += sa > sb ? 1 : sa === sb ? 0.5 : 0; done++;
    }
    return done ? eq / done : 0.5;
  }

  // exact equity enumeration for 1 opponent with known cards & board >= 3 (used by tests/calculator)
  function exactEquityHU(h1, h2, board) {
    const dead = new Set([...h1, ...h2, ...board]);
    const rest = []; for (let i = 0; i < 52; i++) if (!dead.has(i)) rest.push(i);
    const need = 5 - board.length;
    let eq = 0, n = 0;
    const rec = (start, chosen) => {
      if (chosen.length === need) {
        const b = board.concat(chosen);
        const a = evaluate([...h1, ...b]), c = evaluate([...h2, ...b]);
        eq += a > c ? 1 : a === c ? 0.5 : 0; n++; return;
      }
      for (let i = start; i < rest.length; i++) { chosen.push(rest[i]); rec(i + 1, chosen); chosen.pop(); }
    };
    rec(0, []);
    return eq / n;
  }

  // ---------- draws & outs ----------
  function drawInfo(hole, board) {
    const cards = hole.concat(board);
    const info = { flushDraw: false, nutFlushDraw: false, oesd: false, gutshot: false, backdoorFlush: false, outs: 0, outsList: [], overcards: 0 };
    if (board.length >= 5 || board.length < 3) return info;
    const cur = evaluate(cards);
    const curCat = cur >> 20;
    const dead = new Set(cards);
    // count improving cards: card that makes hero a better category that is likely best (straight+, or trips/two pair from pair)
    const outsSet = [];
    for (let c = 0; c < 52; c++) {
      if (dead.has(c)) continue;
      const ns = evaluate(cards.concat([c]));
      const nc = ns >> 20;
      // only count if hero's hole cards participate (board improvement doesn't count)
      const boardOnly = evaluate(board.concat([c]));
      if (nc >= 4 && nc > curCat && (boardOnly >> 20) < nc) outsSet.push(c);
    }
    // flush draw detection
    const sc = [0, 0, 0, 0]; cards.forEach(c => sc[suitOf(c)]++);
    for (let s = 0; s < 4; s++) {
      const holeS = hole.filter(c => suitOf(c) === s).length;
      if (sc[s] === 4 && holeS > 0 && curCat < 5) {
        info.flushDraw = true;
        const bRanks = new Set(board.filter(c => suitOf(c) === s).map(rankOf));
        let top = 14; while (bRanks.has(top)) top--;
        info.nutFlushDraw = hole.some(c => suitOf(c) === s && rankOf(c) === top);
      }
      if (sc[s] === 3 && holeS > 0 && board.length === 3) info.backdoorFlush = true;
    }
    // straight draws: count distinct ranks that complete a straight using hole
    if (curCat < 4) {
      let mask = 0; cards.forEach(c => mask |= 1 << rankOf(c));
      let bmask = 0; board.forEach(c => bmask |= 1 << rankOf(c));
      const comp = [];
      for (let r = 2; r <= 14; r++) {
        if (mask & (1 << r)) continue;
        if (straightHigh(mask | (1 << r)) && !straightHigh(bmask | (1 << r))) comp.push(r);
      }
      if (comp.length >= 2) info.oesd = true; else if (comp.length === 1) info.gutshot = true;
    }
    // overcards
    const topBoard = Math.max(...board.map(rankOf));
    if (curCat === 0) info.overcards = hole.filter(c => rankOf(c) > topBoard).length;
    info.outsList = outsSet;
    info.outs = outsSet.length;
    return info;
  }

  // "rule of 2 and 4"
  const outsToPct = (outs, cardsToCome) => {
    const unseen = cardsToCome === 2 ? 47 : 46;
    if (cardsToCome === 2) return 1 - ((47 - outs) / 47) * ((46 - outs) / 46);
    return outs / unseen;
  };

  // board texture
  function boardTexture(board) {
    if (board.length < 3) return null;
    const ranks = board.map(rankOf).sort((a, b) => b - a);
    const suits = [0, 0, 0, 0]; board.forEach(c => suits[suitOf(c)]++);
    const maxSuit = Math.max(...suits);
    const paired = new Set(ranks).size < ranks.length;
    let mask = 0; ranks.forEach(r => mask |= 1 << r); if (mask & (1 << 14)) mask |= 2;
    let conn = 0; // max ranks within any 5-window
    for (let h = 5; h <= 14; h++) { let k = 0; for (let r = h - 4; r <= h; r++) if (mask & (1 << r)) k++; conn = Math.max(conn, k); }
    const wet = (maxSuit >= 2 ? 1 : 0) + (conn >= 3 ? 1 : 0) + (maxSuit >= 3 ? 1 : 0) + (conn >= 4 ? 1 : 0);
    const highCards = ranks.filter(r => r >= 10).length;
    let label = [];
    if (maxSuit >= 3) label.push(maxSuit >= 4 ? 'čtyři karty jedné barvy' : 'monotónní/barevný');
    else if (maxSuit === 2) label.push('dvoubarevný');
    else label.push('duhový');
    if (paired) label.push('spárovaný');
    if (conn >= 3) label.push('propojený');
    label.push(highCards >= 2 ? 'vysoký' : highCards === 1 ? 'střední' : 'nízký');
    return { wet, paired, maxSuit, conn, highCards, top: ranks[0], label: label.join(', '), dry: wet === 0 };
  }

  Object.assign(PK, {
    RANKS, SUITS, SUIT_SYM, RANK_NAME_CS, rankOf, suitOf, cardStr, parseCard, evaluate, describe, best5, CAT_CS,
    rand, shuffledDeck, handClass, ALL_CLASSES, matrixClass, classCombos, classCount, parseRange, rangePercent,
    equity, rangeVsRange, exactEquityHU, prepareRange, randomRange, rangeFromClasses, drawInfo, outsToPct, boardTexture
  });
})(typeof window !== 'undefined' ? window : globalThis);
