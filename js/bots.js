/* Opponent profiles and bot decisions. */
(function (G) {
  const PK = G.PK;
  // vpip/pfr/tb = preflop frequencies; bluff = postflop bluff frequency; stick = how much lower than pot odds they still call;
  // value = hand strength (vs random) needed to bet for value; raiseT = strength to raise; fold* = fold tendencies used by the coach.
  const TYPES = {
    tag: { name: 'TAG', long: 'Tight-agresivní regulár', color: '#3d8bfd', vpip: .22, pfr: .18, tb: .07, limp: 0, bluff: .16, cbet: .65, stick: .02, value: .70, raiseT: .86, size: .66,
      desc: 'Hraje málo handů, ale agresivně. Jeho sázky znamenají sílu, blafuje s mírou. Nejbližší „správné“ hře.',
      exploit: 'Respektuj jeho raise na turnu a riveru, krádeže jeho blindů dělej s rozvahou.' },
    lag: { name: 'LAG', long: 'Loose-agresivní hráč', color: '#a259ff', vpip: .32, pfr: .26, tb: .11, limp: 0, bluff: .3, cbet: .75, stick: .0, value: .64, raiseT: .82, size: .7,
      desc: 'Hraje hodně handů a tlačí na pot. Často c-betuje a 3-betuje, umí blafovat i na riveru.',
      exploit: 'Dorovnávej o něco širší rozsah, nechej ho blafovat do tvých silných handů.' },
    nit: { name: 'Nit', long: 'Skála (nit)', color: '#9aa5b1', vpip: .12, pfr: .09, tb: .03, limp: .01, bluff: .04, cbet: .5, stick: .1, value: .78, raiseT: .9, size: .6,
      desc: 'Hraje jen prémiové handy. Když sází nebo raisuje, skoro vždy má silnou ruku.',
      exploit: 'Často mu kraď blindy a pot, ale proti jeho agresi rychle foldni marginální handy.' },
    station: { name: 'Calling station', long: 'Calling station', color: '#f2b544', vpip: .52, pfr: .06, tb: .02, limp: .35, bluff: .05, cbet: .3, stick: -.22, value: .8, raiseT: .93, size: .5,
      desc: 'Dorovná skoro všechno – i se slabým párem nebo nedotaženým drawem. Sám sází málo.',
      exploit: 'Neblafuj! Sázej pro hodnotu i se středně silnými handy, klidně větší sázky.' },
    maniac: { name: 'Maniak', long: 'Maniak (crazy)', color: '#ef4444', vpip: .62, pfr: .45, tb: .25, limp: 0, bluff: .55, cbet: .9, stick: -.12, value: .55, raiseT: .66, size: 1.0,
      desc: 'Raisuje a sází téměř pořád, často all-in s ničím. Hra proti němu je divoká.',
      exploit: 'Nech ho sázet, dorovnávej lehčeji, trapuj silné handy a neblafuj ho.' },
    fish: { name: 'Ryba', long: 'Rekreační hráč (ryba)', color: '#2fbfa0', vpip: .42, pfr: .08, tb: .03, limp: .3, bluff: .12, cbet: .4, stick: -.12, value: .74, raiseT: .9, size: .45,
      desc: 'Často limpuje, hraje „aby viděl flop“, honí drawy a dělá nepravidelné sázky.',
      exploit: 'Izoluj jeho limpy, sázej pro hodnotu, s blafy opatrně.' },
    reg: { name: 'Vyvážený', long: 'Vyvážený (GTO-like)', color: '#22c55e', vpip: .25, pfr: .2, tb: .08, limp: 0, bluff: .22, cbet: .6, stick: 0, value: .68, raiseT: .84, size: .6,
      desc: 'Hraje podle teoretických chartů a vyvažuje sázky. Těžký soupeř bez zjevných slabin.',
      exploit: 'Hraj solidně podle teorie, žádný velký exploit tu není.' }
  };
  const UNKNOWN = { name: 'Neznámý', vpip: .3, pfr: .16, tb: .06, limp: .1, bluff: .2, cbet: .6, stick: -.03, value: .7, raiseT: .86, size: .6 };
  const TYPE_KEYS = Object.keys(TYPES);

  const NAMES = ['Karel', 'Lucie', 'Tomáš', 'Eva', 'Marek', 'Jana', 'Petr', 'Klára', 'Ondra', 'Veronika', 'Radek', 'Bára', 'Filip', 'Tereza'];

  // quick postflop strength: equity vs random hands for given number of opponents
  function strength(cards, board, opps) {
    return PK.equity(cards, board, Array.from({ length: Math.min(opps, 3) }, () => RND), 260).equity;
  }
  let RND = null;
  const ensureRnd = () => { if (!RND) RND = PK.randomRange(); };

  function roundChip(x, g) { const u = Math.max(1, Math.round(g.cfg.bb / 2)); return Math.max(u, Math.round(x / u) * u); }

  function decide(g, seat) {
    ensureRnd();
    const p = g.players[seat], T = TYPES[p.type] || UNKNOWN, L = g.legal(seat);
    const bb = g.cfg.bb, pot = g.pot, r = PK.rand();
    const opps = g.players.filter(q => q !== p && g.inHand(q)).length;
    const eff = Math.min(p.stack + p.bet, Math.max(...g.players.filter(q => q !== p && g.inHand(q)).map(q => q.stack + q.bet))) / bb;
    const raiseTo = to => {
      to = roundChip(to, g);
      if (to >= L.maxTo * 0.85) return { type: 'allin' };
      return { type: 'raise', to: Math.max(L.minTo, to) };
    };
    const passive = () => L.canCheck ? { type: 'check' } : { type: 'fold' };
    if (g.street === 'preflop') {
      const cls = PK.handClass(p.cards[0], p.cards[1]);
      const pct = PK.PF_PCT[cls];
      const pos = g.pos[seat];
      const posF = g.order.length === 2 ? 2 : { UTG: .65, UTG1: .7, MP: .8, LJ: .9, HJ: 1, CO: 1.25, BTN: 1.6, SB: 1.2, BB: 1.1 }[pos] || 1;
      const jitter = 0.9 + r * 0.2;
      const raisesSoFar = g.actions.filter(a => a.street === 'preflop' && (a.type === 'raise' || a.type === 'bet')).length;
      const facing = L.toCall / bb;
      if (raisesSoFar === 0) {
        const limpers = g.actions.filter(a => a.street === 'preflop' && a.type === 'call').length;
        if (pct < T.pfr * posF * jitter * (limpers ? 0.8 : 1)) {
          if (eff < 14) return { type: 'allin' };
          const size = (p.type === 'maniac' ? 3 + r * 3 : p.type === 'fish' ? 3 + r * 2 : (pos === 'SB' ? 3 : 2.5)) + limpers;
          return raiseTo(size * bb);
        }
        if (L.canCheck) return { type: 'check' };
        if (pct < T.vpip * posF * jitter && (T.limp > 0.05 || pos === 'SB' && pct < T.vpip)) return { type: 'call' };
        if (pos === 'SB' && T.limp > 0.2 && pct < 0.7) return { type: 'call' };
        return { type: 'fold' };
      }
      // facing raise(s)
      const sizeF = Math.min(1, 3.5 / Math.max(facing, 1));
      const bbBonus = pos === 'BB' ? 1.35 : 1;
      if (raisesSoFar === 1) {
        if (pct < T.tb * jitter * (posF > 1 ? 1.2 : 1)) { if (eff < 30) return { type: 'allin' }; return raiseTo(g.currentBet * (p.type === 'maniac' ? 3 + r : 3.2)); }
        const callLim = (T.vpip - T.pfr * 0.6) * sizeF * bbBonus * jitter * (T.stick < -0.1 ? 1.1 : 1.05);
        if (pct < callLim && L.call / bb <= eff) return { type: 'call' };
        return passive();
      }
      // 3bet+
      if (pct < T.tb * 0.35 * jitter + (p.type === 'maniac' ? 0.1 : 0)) return { type: 'allin' };
      const lim = (p.type === 'station' || p.type === 'fish' ? .12 : p.type === 'maniac' ? .2 : .06) * sizeF;
      if (pct < lim) return { type: 'call' };
      return passive();
    }
    // postflop
    const hs = strength(p.cards, g.board, opps);
    const need = (opps - 1) * 0.06; // multiway: need more strength
    const isAggressorPre = g.lastAggressorPre === seat;
    const draw = PK.drawInfo(p.cards, g.board);
    const hasDraw = draw.flushDraw || draw.oesd;
    const streetIdx = PK.STREETS.indexOf(g.street);
    const betSize = frac => { const b = pot * frac * (0.85 + r * 0.3); return b; };
    if (L.toCall === 0) {
      if (hs > T.value + need) { if (r < (p.type === 'station' ? 0.55 : 0.85)) return raiseTo(L.bet + betSize(T.size)); return { type: 'check' }; }
      const firstToAct = g.actions.filter(a => a.street === g.street).length === 0;
      if (streetIdx === 1 && g.lastAggressorPre === seat && r < T.cbet * (opps > 1 ? 0.6 : 1)) return raiseTo(betSize(p.type === 'maniac' ? .8 : .4));
      if (hasDraw && r < T.bluff * 1.6 && streetIdx < 3) return raiseTo(betSize(T.size));
      if (r < T.bluff * (opps > 1 ? 0.5 : 1) * (firstToAct ? 0.8 : 1.2)) return raiseTo(betSize(T.size));
      return { type: 'check' };
    }
    const potOdds = L.call / (pot + L.call);
    if (hs > T.raiseT + need && L.canRaise && r < 0.75) return raiseTo(g.currentBet * 2.5 + pot * 0.3);
    if (L.canRaise && hasDraw && streetIdx < 3 && r < T.bluff * 0.45) return raiseTo(g.currentBet * 2.6 + pot * 0.2);
    if (L.canRaise && r < T.bluff * 0.12) return raiseTo(g.currentBet * 2.8 + pot * 0.3);
    let req = potOdds + 0.18 + need + T.stick;
    if (hasDraw && streetIdx < 3) req -= 0.12;
    if (L.call >= p.stack) req += 0.05;
    if (hs >= req) return { type: 'call' };
    // stations call with any pair
    if (p.type === 'station' && (PK.evaluate(p.cards.concat(g.board)) >> 20) >= 1 && r < 0.8) return { type: 'call' };
    if (p.type === 'maniac' && r < 0.2) return { type: 'call' };
    return { type: 'fold' };
  }

  PK.TYPES = TYPES; PK.TYPE_KEYS = TYPE_KEYS; PK.UNKNOWN_TYPE = UNKNOWN; PK.BOT_NAMES = NAMES; PK.botDecide = decide;
})(typeof window !== 'undefined' ? window : globalThis);
