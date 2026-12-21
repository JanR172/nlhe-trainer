/* Game engine: No-Limit Texas Hold'em table rules (blinds, antes, betting rounds, min-raise, incomplete all-in, side pots). */
(function (G) {
  const PK = G.PK;
  const STREETS = ['preflop', 'flop', 'turn', 'river'];
  const STREET_CS = { preflop: 'Preflop', flop: 'Flop', turn: 'Turn', river: 'River', showdown: 'Showdown' };

  class Game {
    constructor(cfg) {
      this.cfg = cfg; // {n, sb, bb, ante, stackBB, types:[], names:[], autoRebuy}
      this.players = [];
      for (let i = 0; i < cfg.n; i++) {
        this.players.push({ seat: i, name: cfg.names[i], type: cfg.types[i], isHero: i === 0, stack: cfg.bb * cfg.stackBB, buyins: 1, hud: { hands: 0, vpip: 0, pfr: 0, agg: 0, pas: 0, fbet: 0, fbetOpp: 0, wtsd: 0 } });
      }
      this.button = Math.floor(PK.rand() * cfg.n);
      this.handNo = 0;
      this.log = [];
      this.listeners = [];
    }
    on(fn) { this.listeners.push(fn); }
    emit(ev, data) { this.listeners.forEach(f => f(ev, data)); }
    next(i) { return (i + 1) % this.players.length; }
    inHand(p) { return p.cards && !p.folded && !p.out; }
    canAct(p) { return this.inHand(p) && !p.allIn; }
    nextFrom(i, pred) { let j = i; for (let k = 0; k < this.players.length; k++) { j = this.next(j); if (pred(this.players[j])) return j; } return -1; }
    get pot() { return this.players.reduce((a, p) => a + (p.total || 0), 0) ; }
    get bbv() { return this.cfg.bb; }

    startHand() {
      const cfg = this.cfg;
      for (const p of this.players) {
        if (p.stack <= 0 && !p.isHero && cfg.autoRebuy) { p.stack = cfg.bb * cfg.stackBB; p.buyins++; p.rebought = true; } else p.rebought = false;
        p.out = p.stack <= 0;
      }
      const live = this.players.filter(p => !p.out);
      if (live.length < 2 || this.players[0].out) return false;
      this.handNo++;
      this.button = this.nextFrom(this.handNo === 1 ? this.button - 1 + this.players.length : this.button, p => !p.out);
      this.deck = PK.shuffledDeck();
      this.board = [];
      this.street = 'preflop';
      this.actions = []; // {seat, street, type, to, amount, allIn, boardLen}
      this.result = null;
      this.startStacks = {};
      for (const p of this.players) {
        this.startStacks[p.seat] = p.stack;
        Object.assign(p, { cards: p.out ? null : [], bet: 0, total: 0, folded: false, allIn: false, needs: false, canRaise: true, actedRound: false, last: null, shown: false, won: 0 });
      }
      const n = live.length;
      const order = []; // live seats starting at button
      let s = this.button; for (let k = 0; k < n; k++) { order.push(s); s = this.nextFrom(s, p => !p.out); }
      this.order = order;
      // positions
      const posList = PK.positions(n);
      this.pos = {};
      if (n === 2) { this.pos[order[0]] = 'BTN'; this.pos[order[1]] = 'BB'; }
      else { for (let k = 0; k < n; k++) this.pos[order[(k + 3) % n]] = posList[k]; }
      // antes
      if (cfg.ante > 0) for (const seat of order) this.put(this.players[seat], Math.min(cfg.ante, this.players[seat].stack), true);
      const sbSeat = n === 2 ? order[0] : order[1];
      const bbSeat = n === 2 ? order[1] : order[2];
      this.sbSeat = sbSeat; this.bbSeat = bbSeat;
      this.put(this.players[sbSeat], Math.min(cfg.sb, this.players[sbSeat].stack));
      this.players[sbSeat].last = { type: 'sb', to: this.players[sbSeat].bet };
      this.put(this.players[bbSeat], Math.min(cfg.bb, this.players[bbSeat].stack));
      this.players[bbSeat].last = { type: 'bb', to: this.players[bbSeat].bet };
      this.currentBet = cfg.bb;
      this.minRaise = cfg.bb;
      this.lastAggressor = null; this.lastAggressorPre = null; this.prevAggressor = null;
      this.raisesPre = 0;
      // deal: two rounds starting left of button
      for (let r = 0; r < 2; r++) for (let k = 1; k <= n; k++) this.players[order[k % n]].cards.push(this.deck.pop());
      for (const seat of order) { const p = this.players[seat]; p.needs = !p.allIn; p.hud.hands++; }
      this.vpipDone = {}; this.pfrDone = {};
      this.toAct = n === 2 ? order[0] : this.nextFrom(bbSeat, p => this.canAct(p));
      this.emit('start');
      // everyone all-in from blinds?
      if (this.toAct < 0) this.checkRoundEnd();
      return true;
    }
    put(p, amt, ante) {
      amt = Math.min(amt, p.stack);
      p.stack -= amt; p.total += amt;
      if (!ante) p.bet += amt;
      if (p.stack === 0) p.allIn = true;
      return amt;
    }
    countCanAct() { return this.players.filter(p => this.canAct(p)).length; }
    countInHand() { return this.players.filter(p => this.inHand(p)).length; }

    legal(seat) {
      const p = this.players[seat];
      const toCall = Math.max(0, this.currentBet - p.bet);
      const call = Math.min(toCall, p.stack);
      const maxTo = p.bet + p.stack;
      const others = this.players.filter(q => q !== p && this.canAct(q)).length;
      const canRaise = p.canRaise && p.stack > toCall && (others > 0 || false);
      let minTo = this.currentBet === 0 ? Math.min(this.cfg.bb, maxTo) : this.currentBet + this.minRaise;
      if (minTo > maxTo) minTo = maxTo;
      return { toCall, call, canCheck: toCall === 0, canRaise, minTo, maxTo, isBet: this.currentBet === 0, bet: p.bet, stack: p.stack };
    }

    act(seat, type, to) {
      if (seat !== this.toAct) throw new Error('Not your turn');
      const p = this.players[seat];
      const L = this.legal(seat);
      let rec = { seat, street: this.street, type, boardLen: this.board.length, potBefore: this.pot, toCallBefore: L.toCall, currentBefore: this.currentBet };
      if (type === 'check' && !L.canCheck) type = 'call';
      if (type === 'call' && L.toCall === 0) type = 'check';
      if ((type === 'raise' || type === 'bet' || type === 'allin') && !L.canRaise) type = L.toCall ? 'call' : 'check';
      if (type === 'fold') {
        if (L.toCall === 0) type = 'check'; // never fold when checking is free
        else p.folded = true;
      }
      if (type === 'call') { rec.amount = this.put(p, L.call); if (p.allIn) rec.allIn = true; rec.to = p.bet; }
      if (type === 'allin') { to = L.maxTo; type = L.isBet ? 'bet' : 'raise'; }
      if (type === 'raise' || type === 'bet') {
        to = Math.round(Math.max(L.minTo, Math.min(to, L.maxTo)));
        const prevBet = this.currentBet;
        rec.amount = this.put(p, to - p.bet);
        rec.to = p.bet; type = prevBet === 0 ? 'bet' : 'raise';
        const raiseBy = p.bet - prevBet;
        if (raiseBy >= this.minRaise) { // full raise reopens action
          this.minRaise = raiseBy;
          for (const q of this.players) if (q !== p && this.canAct(q)) { q.needs = true; q.canRaise = true; q.actedRound = false; }
        } else if (p.bet > prevBet) { // incomplete all-in raise
          for (const q of this.players) if (q !== p && this.canAct(q)) { q.needs = true; if (q.actedRound) q.canRaise = false; }
        }
        this.currentBet = Math.max(prevBet, p.bet);
        this.lastAggressor = seat;
        if (this.street === 'preflop') this.raisesPre++;
        if (p.allIn) rec.allIn = true;
      }
      rec.type = type;
      p.needs = false; p.actedRound = true;
      p.last = { type, to: p.bet, allIn: p.allIn };
      this.actions.push(rec);
      // HUD
      const h = p.hud;
      if (this.street === 'preflop') {
        if ((type === 'call' || type === 'raise' || type === 'bet') && !this.vpipDone[seat]) { this.vpipDone[seat] = 1; h.vpip++; }
        if ((type === 'raise' || type === 'bet') && !this.pfrDone[seat]) { this.pfrDone[seat] = 1; h.pfr++; }
      } else {
        if (type === 'raise' || type === 'bet') h.agg++;
        if (type === 'call') h.pas++;
        if (rec.toCallBefore > 0) { h.fbetOpp++; if (type === 'fold') h.fbet++; }
      }
      this.emit('action', rec);
      if (this.countInHand() === 1) return this.finish();
      this.checkRoundEnd();
      return rec;
    }

    roundDone() {
      return this.players.every(q => !this.canAct(q) || (!q.needs && q.bet === this.currentBet));
    }
    checkRoundEnd() {
      if (!this.roundDone()) {
        this.toAct = this.nextFrom(this.toAct, q => this.canAct(q) && (q.needs || q.bet < this.currentBet));
        this.emit('turn', this.toAct);
        return;
      }
      // round complete
      const canActCount = this.countCanAct();
      if (this.street === 'river') return this.finish();
      const runout = canActCount <= 1;
      this.nextStreet();
      if (runout) {
        while (this.street !== 'river') this.nextStreet(true);
        return this.finish();
      }
    }
    nextStreet(silent) {
      if (this.street === 'preflop') this.lastAggressorPre = this.lastAggressor;
      this.prevAggressor = this.lastAggressor; this.lastAggressor = null;
      for (const p of this.players) { p.bet = 0; if (this.canAct(p)) { p.needs = true; p.canRaise = true; p.actedRound = false; } if (p.cards && !p.folded) p.last = p.allIn ? { type: 'allinmark' } : null; }
      this.currentBet = 0; this.minRaise = this.cfg.bb;
      const idx = STREETS.indexOf(this.street);
      this.street = STREETS[idx + 1];
      this.deck.pop(); // burn
      const k = this.street === 'flop' ? 3 : 1;
      for (let i = 0; i < k; i++) this.board.push(this.deck.pop());
      this.toAct = this.nextFrom(this.button, q => this.canAct(q));
      this.emit('street', this.street);
      if (!silent) {
        if (this.countCanAct() <= 1) return;
        this.emit('turn', this.toAct);
      }
    }
    computePots() {
      const contrib = this.players.filter(p => p.cards).map(p => ({ seat: p.seat, total: p.total, live: !p.folded }));
      const levels = [...new Set(contrib.map(c => c.total).filter(t => t > 0))].sort((a, b) => a - b);
      const pots = []; let prev = 0;
      for (const lv of levels) {
        let amt = 0;
        for (const c of contrib) amt += Math.max(0, Math.min(c.total, lv) - prev);
        const elig = contrib.filter(c => c.live && c.total >= lv).map(c => c.seat);
        if (amt > 0) {
          if (elig.length === 0 && pots.length) pots[pots.length - 1].amount += amt;
          else if (pots.length && pots[pots.length - 1].elig.join() === elig.join()) pots[pots.length - 1].amount += amt;
          else pots.push({ amount: amt, elig });
        }
        prev = lv;
      }
      return pots;
    }
    finish() {
      this.street = this.countInHand() > 1 ? 'showdown' : this.street;
      const pots = this.computePots();
      const live = this.players.filter(p => this.inHand(p));
      const showdown = live.length > 1;
      const scores = {};
      if (showdown) { for (const p of live) { scores[p.seat] = PK.evaluate(p.cards.concat(this.board)); p.shown = true; p.hud.wtsd++; } }
      const res = { pots: [], showdown, scores };
      for (const pot of pots) {
        let winners;
        if (pot.elig.length === 1) winners = pot.elig;
        else { const best = Math.max(...pot.elig.map(s => scores[s])); winners = pot.elig.filter(s => scores[s] === best); }
        // odd chips go to first winner left of the button
        const ordered = []; let s = this.button; for (let k = 0; k < this.players.length; k++) { s = this.next(s); if (winners.includes(s)) ordered.push(s); }
        const share = Math.floor(pot.amount / winners.length); let rem = pot.amount - share * winners.length;
        const paid = {};
        for (const w of ordered) { let a = share + (rem > 0 ? 1 : 0); if (rem > 0) rem--; this.players[w].stack += a; this.players[w].won += a; paid[w] = a; }
        res.pots.push({ amount: pot.amount, winners: ordered, paid, single: pot.elig.length === 1 });
      }
      res.net = {};
      for (const p of this.players) if (p.cards) res.net[p.seat] = p.stack - this.startStacks[p.seat];
      this.result = res;
      this.toAct = -1;
      this.emit('end', res);
      return res;
    }
  }

  PK.Game = Game; PK.STREETS = STREETS; PK.STREET_CS = STREET_CS;
})(typeof window !== 'undefined' ? window : globalThis);
