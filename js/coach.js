/* Coach: estimates opponent ranges, hero equity, EV of each option, recommends the best move and explains why. */
(function (G) {
  const PK = G.PK;
  const pc = x => Math.round(x * 100) + ' %';
  const pc1 = x => (Math.round(x * 1000) / 10).toLocaleString('cs-CZ') + ' %';
  const fbb = (chips, bb) => { const v = chips / bb; return (Math.abs(v) >= 10 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString('cs-CZ') + ' bb'; };
  const cardTxt = c => PK.RANKS[PK.rankOf(c) - 2].replace('T', '10') + PK.SUIT_SYM[PK.SUITS[PK.suitOf(c)]];

  // ----- opponent profile (true type, or estimate from HUD when types are hidden)
  function profileFor(g, seat) {
    const p = g.players[seat];
    if (!g.cfg.hideTypes) return { prof: PK.TYPES[p.type], label: PK.TYPES[p.type].name, known: true };
    const h = p.hud;
    if (h.hands < 12) return { prof: PK.UNKNOWN_TYPE, label: 'neznámý (málo dat: ' + h.hands + ' handů)', known: false };
    const v = h.vpip / h.hands, r = h.pfr / h.hands;
    const af = h.pas ? h.agg / h.pas : h.agg;
    let best = null, bd = 1e9;
    for (const k of PK.TYPE_KEYS) {
      const T = PK.TYPES[k];
      const d = (T.vpip - v) ** 2 * 2 + (T.pfr - r) ** 2 * 3 + (Math.min(af, 4) / 10 - (T.bluff + .1)) ** 2 * 0.3;
      if (d < bd) { bd = d; best = k; }
    }
    return { prof: PK.TYPES[best], label: 'odhad z HUD ≈ ' + PK.TYPES[best].name + ` (VPIP ${pc(v)}, PFR ${pc(r)}, ${h.hands} handů)`, known: false };
  }

  // ----- combo classification on a board
  function straightComp(mask, bmask) {
    let n = 0;
    const sh = m => { if (m & (1 << 14)) m |= 2; for (let h = 14; h >= 5; h--) { const w = 31 << (h - 4); if ((m & w) === w) return h; } return 0; };
    for (let r = 2; r <= 14; r++) { if (mask & (1 << r)) continue; if (sh(mask | (1 << r)) && !sh(bmask | (1 << r))) n++; }
    return n;
  }
  function comboClass(c1, c2, board) {
    const sc = PK.evaluate([c1, c2, ...board]), cat = sc >> 20;
    const bsc = PK.evaluate(board), bcat = bsc >> 20;
    const r1 = PK.rankOf(c1), r2 = PK.rankOf(c2);
    const branks = board.map(PK.rankOf); const top = Math.max(...branks);
    if (cat >= 3 && cat > bcat) {
      // trips on paired board with weak kicker still strong; flush/straight = strong
      return 'strong';
    }
    if (cat === 2 && bcat < 1) return 'strong';
    if (cat === 2 && bcat === 1) { // paired board: one real pair
      const pr = r1 === r2 ? r1 : branks.includes(r1) ? r1 : branks.includes(r2) ? r2 : 0;
      if (!pr) return 'air';
      return pr >= top ? 'top' : 'mid';
    }
    if (cat === 1 && bcat === 0) {
      const pr = r1 === r2 ? r1 : branks.includes(r1) ? r1 : r2;
      if (r1 === r2 && r1 > top) return 'top';
      if (pr === top) return 'top';
      return 'mid';
    }
    if (cat === 3 && bcat === 3) return 'air';
    if (board.length < 5) {
      const s1 = PK.suitOf(c1), s2 = PK.suitOf(c2);
      const cnt = s => board.filter(c => PK.suitOf(c) === s).length;
      if (cnt(s1) + 1 + (s1 === s2 ? 1 : 0) >= 4 && cnt(s1) <= 3) return 'draw';
      if (s2 !== s1 && cnt(s2) + 1 >= 4) return 'draw';
      let m = 0, bm = 0; for (const c of board) { m |= 1 << PK.rankOf(c); bm |= 1 << PK.rankOf(c); } m |= (1 << r1) | (1 << r2);
      if (straightComp(m, bm) >= 2) return 'draw';
    }
    return 'air';
  }
  const CLS_CS = { strong: 'silné (dva páry+)', top: 'top pár / overpár', mid: 'slabší pár', draw: 'draw', air: 'nic / blaf' };

  // ----- preflop weight for an opponent from his preflop actions
  function preflopWeights(g, seat, prof) {
    const acts = g.actions.filter(a => a.street === 'preflop');
    const pos = g.pos[seat];
    const posF = g.order.length === 2 ? 2 : { UTG: .65, UTG1: .7, MP: .8, LJ: .9, HJ: 1, CO: 1.25, BTN: 1.6, SB: 1.2, BB: 1.1 }[pos] || 1;
    let raisesBefore = 0;
    let fn = pct => 1, desc = 'náhodný rozsah';
    for (const a of acts) {
      if (a.seat === seat) {
        if (a.type === 'raise' || a.type === 'bet') {
          if (raisesBefore === 0) { const t = Math.min(.6, prof.pfr * posF); fn = pct => pct < t ? 1 : 0.02; desc = `otevření raisem (~${pc(t)} nejlepších handů)`; }
          else if (raisesBefore === 1) { const t = prof.tb + .02; fn = pct => pct < t ? 1 : 0.02; desc = `3-bet (~${pc(t)} nejlepších)`; }
          else { const t = Math.max(.025, prof.tb * .35); fn = pct => pct < t ? 1 : 0.01; desc = `4-bet+ (~${pc(t)} nejlepších)`; }
        } else if (a.type === 'call') {
          if (raisesBefore === 0) { const t = Math.min(.85, prof.vpip * posF), top = prof.pfr * .6; fn = pct => pct < top ? .35 : pct < t ? 1 : .03; desc = `limp (~${pc(t)} handů, nejsilnější by spíš raisoval)`; }
          else if (raisesBefore === 1) { const lo = prof.tb * .6, hi = Math.min(.7, prof.vpip * (pos === 'BB' ? 1.3 : 1) * 0.85); fn = pct => pct < lo ? .35 : pct < hi ? 1 : .03; desc = `dorovnání raisu (~${pc(lo)}–${pc(hi)} handů)`; }
          else { const t = Math.max(.05, prof.pfr * .5); fn = pct => pct < t ? 1 : .03; desc = `dorovnání 3-betu (~${pc(t)} nejlepších)`; }
        } else if (a.type === 'check') { const t = prof.pfr; fn = pct => pct < t ? .5 : 1; desc = 'check na BB (široký rozsah bez nejsilnějších handů)'; }
      }
      if (a.type === 'raise' || a.type === 'bet') raisesBefore++;
    }
    return { fn, desc };
  }
  function postFactor(act, cls, prof, river) {
    if (act === 'bet' || act === 'raise') return { strong: 1, top: .75, mid: .3, draw: river ? prof.bluff : .55, air: prof.bluff * .9 }[cls];
    if (act === 'call') return { strong: .55, top: 1, mid: .85, draw: river ? .1 : .85, air: river ? Math.max(.02, -prof.stick * .6) : Math.max(.08, -prof.stick * 2 + .1) }[cls];
    if (act === 'check') return { strong: .35, top: .65, mid: 1, draw: .8, air: 1 }[cls];
    return 1;
  }
  function oppRange(g, seat, hero, prof) {
    const pre = preflopWeights(g, seat, prof);
    const dead = new Uint8Array(52); hero.forEach(c => dead[c] = 1); g.board.forEach(c => dead[c] = 1);
    const myActs = g.actions.filter(a => a.seat === seat && a.street !== 'preflop');
    const combos = []; const mix = { strong: 0, top: 0, mid: 0, draw: 0, air: 0 };
    for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) {
      if (dead[a] || dead[b]) continue;
      let w = pre.fn(PK.PF_PCT[PK.handClass(a, b)]);
      for (const act of myActs) {
        const bd = g.board.slice(0, act.boardLen);
        w *= postFactor(act.type, comboClass(a, b, bd), prof, act.boardLen === 5);
      }
      if (w <= 0.0005) continue;
      const cls = g.board.length >= 3 ? comboClass(a, b, g.board) : 'pre';
      combos.push([a, b, w, cls]);
      if (mix[cls] !== undefined) mix[cls] += w;
    }
    const tot = combos.reduce((s, c) => s + c[2], 0) || 1;
    for (const k in mix) mix[k] /= tot;
    return { combos, mix, desc: pre.desc, nActs: myActs.length };
  }
  function foldProb(cls, prof, sizeFrac, river) {
    let f = { strong: 0, top: .07, mid: .5, draw: river ? .85 : .33, air: .85, pre: .5 }[cls];
    const stickMul = Math.max(.25, Math.min(1.4, 1 + prof.stick * 2.6));
    const sizeMul = 0.7 + 0.4 * Math.min(sizeFrac, 2);
    if (cls !== 'strong') f = Math.min(.97, f * stickMul * sizeMul);
    if (prof === PK.TYPES.maniac) f *= .7;
    return f;
  }

  // ===== main analysis =====
  function analyze(g, heroSeat) {
    const hero = g.players[heroSeat];
    const L = g.legal(heroSeat);
    const bb = g.cfg.bb;
    const pot = g.pot;
    const opps = g.players.filter(q => q !== hero && g.inHand(q));
    const effStack = Math.min(hero.stack + hero.bet, Math.max(...opps.map(q => q.stack + q.bet)));
    const A = { street: g.street, pos: g.pos[heroSeat], legal: L, pot, bb, toCall: L.call, lines: [], opts: [], eff: effStack, nOpp: opps.length, board: g.board.slice(), cards: hero.cards.slice() };
    A.cls = PK.handClass(hero.cards[0], hero.cards[1]);
    A.potOdds = L.call > 0 ? L.call / (pot + L.call) : 0;
    A.spr = pot > 0 ? (effStack - hero.bet) / pot : 0;
    const ip = isIP(g, heroSeat);
    A.ip = ip;
    // opponent ranges
    A.opp = opps.map(q => { const pr = profileFor(g, q.seat); const rg = oppRange(g, q.seat, hero.cards, pr.prof); return { seat: q.seat, name: q.name, prof: pr.prof, label: pr.label, known: pr.known, range: rg }; });
    const prep = A.opp.map(o => PK.prepareRange(o.range.combos.map(c => [c[0], c[1], c[2]])));
    const iters = g.street === 'preflop' ? 1600 : 2600;
    A.eq = PK.equity(hero.cards, g.board, prep, iters).equity;

    if (g.street === 'preflop') return analyzePre(g, heroSeat, A);

    // ----- postflop
    const river = g.street === 'river';
    const handSc = PK.evaluate(hero.cards.concat(g.board));
    A.handDesc = PK.describe(hero.cards.concat(g.board));
    A.heroClass = comboClass(hero.cards[0], hero.cards[1], g.board);
    A.texture = PK.boardTexture(g.board);
    A.draw = PK.drawInfo(hero.cards, g.board);
    const R = river ? 1 : ip ? 0.95 : 0.82;
    // calling ranges for small / big sizes
    const callRange = frac => A.opp.map(o => PK.prepareRange(o.range.combos.map(c => [c[0], c[1], c[2] * (1 - foldProb(c[3], o.prof, frac, river))])));
    const eqSmall = PK.equity(hero.cards, g.board, callRange(0.33), 1400).equity;
    const eqBig = PK.equity(hero.cards, g.board, callRange(1.0), 1400).equity;
    const eqCalled = frac => eqSmall + (eqBig - eqSmall) * Math.min(1, Math.max(0, (frac - 0.33) / 0.67));
    const FE = frac => A.opp.reduce((acc, o) => {
      let w = 0, f = 0; for (const c of o.range.combos) { w += c[2]; f += c[2] * foldProb(c[3], o.prof, frac, river); }
      return acc * (w ? f / w : 0);
    }, 1);
    const oppMaxBet = Math.max(...opps.map(q => q.bet));
    const implied = (!river && (A.draw.flushDraw || A.draw.oesd)) ? PK.outsToPct(A.draw.outs, 1) * Math.min(hero.stack - L.call, Math.max(...opps.map(q => q.stack))) * 0.12 : 0;
    A.implied = implied;
    const evAgg = to => {
      const a = to - hero.bet; const frac = (to - g.currentBet) / Math.max(pot + (to - hero.bet) - (to - g.currentBet), 1);
      const sizeFrac = (to - oppMaxBet) / Math.max(pot + L.call, 1);
      const fe = FE(Math.max(sizeFrac, 0.2));
      const callAdd = Math.min(to, Math.max(...opps.map(q => q.bet + q.stack))) - oppMaxBet;
      const eqc = eqCalled(Math.max(sizeFrac, 0.2));
      return { ev: fe * pot + (1 - fe) * (eqc * (pot + a + callAdd) * (river ? 1 : 0.97) - a), fe, eqc, frac: sizeFrac };
    };
    if (L.canCheck) {
      A.opts.push({ type: 'check', label: 'Check', ev: A.eq * pot * R });
    } else {
      A.opts.push({ type: 'fold', label: 'Fold', ev: 0 });
      A.opts.push({ type: 'call', label: 'Call ' + fbb(L.call, bb), ev: A.eq * (pot + L.call) * (river ? 1 : (ip ? 0.95 : 0.85)) - L.call + implied, to: hero.bet + L.call });
    }
    if (L.canRaise) {
      const cands = [];
      if (L.isBet) for (const f of [0.33, 0.5, 0.75, 1, 1.5]) cands.push({ to: Math.round(pot * f), label: 'Bet ' + Math.round(f * 100) + ' % potu' });
      else for (const m of [2.5, 3.5]) { const to = Math.round(g.currentBet * m + (pot - g.currentBet - oppMaxBet) * 0.3 * 0); cands.push({ to: Math.round(g.currentBet * m), label: 'Raise na ' + m + '×' }); }
      cands.push({ to: L.maxTo, label: 'All-in' });
      const seen = new Set();
      for (const c of cands) {
        let to = Math.max(L.minTo, Math.min(L.maxTo, c.to));
        if (to > L.maxTo * 0.9) to = L.maxTo;
        if (seen.has(to)) continue; seen.add(to);
        const r = evAgg(to);
        A.opts.push({ type: to === L.maxTo ? 'allin' : L.isBet ? 'bet' : 'raise', label: to === L.maxTo ? 'All-in ' + fbb(to, bb) : c.label + ' (' + fbb(to, bb) + ')', to, ev: r.ev, fe: r.fe, eqc: r.eqc, frac: r.frac });
      }
    }
    A.evAgg = evAgg;
    // range & nut advantage vs the main opponent (hero's range estimated as a solid regular)
    try {
      const main = A.opp.slice().sort((a, b) => g.players[b.seat].bet - g.players[a.seat].bet)[0];
      const hr = oppRange(g, heroSeat, [], PK.TYPES.reg);
      const or = oppRange(g, main.seat, [], main.prof);
      A.heroRange = hr; A.mainOpp = main;
      A.rangeAdv = PK.rangeVsRange(PK.prepareRange(hr.combos), PK.prepareRange(or.combos), g.board, 1500);
      A.nutHero = hr.mix.strong; A.nutOpp = or.mix.strong;
    } catch (e) { A.rangeAdv = null; }
    A.opts.sort((a, b) => b.ev - a.ev);
    A.best = A.opts[0];
    explainPost(g, A, hero);
    return A;
  }

  function isIP(g, seat) {
    // hero acts last postflop among players in hand?
    let last = -1; let s = g.button;
    for (let k = 0; k < g.players.length; k++) { const q = g.players[s]; if (g.inHand(q)) { last = s; break; } s = (s - 1 + g.players.length) % g.players.length; }
    return last === seat;
  }

  function explainPost(g, A, hero) {
    const L = A.lines, bb = A.bb;
    const boardTxt = A.board.map(cardTxt).join(' ');
    const boardPlays = A.heroClass === 'air' && (PK.evaluate(A.cards.concat(A.board)) >> 20) >= 1;
    L.push({ k: 'hand', t: `Máš ${A.cards.map(cardTxt).join(' ')} → ${A.handDesc}${boardPlays ? ' – ale hraje to board, tvoje karty nic nepřidávají' : ' (' + (CLS_CS[A.heroClass] || '') + ')'}. Board ${boardTxt}: ${A.texture.label}.` });
    const d = A.draw;
    if (A.street !== 'river' && (d.flushDraw || d.oesd || d.gutshot)) {
      const kinds = [d.flushDraw ? (d.nutFlushDraw ? 'nut flush draw' : 'flush draw') : '', d.oesd ? 'oboustranný straight draw' : '', !d.oesd && d.gutshot ? 'gutshot' : ''].filter(Boolean).join(' + ');
      const one = PK.outsToPct(d.outs, 1), two = PK.outsToPct(d.outs, 2);
      L.push({ k: 'draw', t: `Draw: ${kinds}, ${d.outs} outů. Šance na trefu na další kartě ${pc1(one)}${A.street === 'flop' ? `, do riveru ${pc1(two)}` : ''}. (Pravidlo 2 a 4: outy × ${A.street === 'flop' ? '4 ≈ ' + d.outs * 4 : '2 ≈ ' + d.outs * 2} %.)` });
    }
    for (const o of A.opp) {
      const m = o.range.mix;
      const mixTxt = ['strong', 'top', 'mid', 'draw', 'air'].filter(k => m[k] > 0.03).map(k => `${CLS_CS[k]} ${pc(m[k])}`).join(', ');
      L.push({ k: 'range', t: `${o.name} (${o.label}): preflop ${o.range.desc}${o.range.nActs ? ', po jeho akcích po flopu je rozsah zúžený' : ''}. Složení rozsahu teď: ${mixTxt}.` });
    }
    L.push({ k: 'eq', t: `Tvoje equity proti tomuto odhadu: ${pc(A.eq)}${A.nOpp > 1 ? ` (proti ${A.nOpp} soupeřům, férový podíl by byl ${pc(1 / (A.nOpp + 1))})` : ''}.` });
    if (A.toCall > 0) {
      L.push({ k: 'odds', t: `Pot odds: dorovnáváš ${fbb(A.toCall, bb)} do potu ${fbb(A.pot + A.toCall, bb)} → potřebuješ aspoň ${pc1(A.potOdds)} equity. ${A.eq >= A.potOdds ? 'Equity stačí' : 'Equity nestačí'} (${pc(A.eq)} ${A.eq >= A.potOdds ? '≥' : '<'} ${pc(A.potOdds)}).${A.implied > 0 ? ` K tomu implied odds z drawu (~+${fbb(A.implied, bb)}).` : ''}` });
    }
    if (A.rangeAdv != null) {
      const ra = A.rangeAdv, nm = A.mainOpp.name;
      const raTxt = ra >= 0.56 ? `máš výhodu rozsahu (${pc(ra)}) – tvé akce v handu reprezentují silnější karty, proto můžeš sázet často a malou sázkou` : ra <= 0.44 ? `výhodu rozsahu má ${nm} (tvůj rozsah má jen ${pc(ra)}) – hraj opatrněji, víc checkuj` : `rozsahy jsou zhruba vyrovnané (${pc(ra)})`;
      const nutTxt = A.nutHero - A.nutOpp >= 0.05 && A.nutHero > A.nutOpp * 1.4 ? `Nut advantage je na tvé straně (silné kombinace ${pc(A.nutHero)} vs. ${pc(A.nutOpp)}) – můžeš používat i velké sázky a overbety.` : A.nutOpp - A.nutHero >= 0.05 && A.nutOpp > A.nutHero * 1.4 ? `Silných kombinací má víc ${nm} (${pc(A.nutOpp)} vs. tvých ${pc(A.nutHero)}) – velké sázky a raisy soupeře ber vážně.` : `Silné kombinace máte podobně (${pc(A.nutHero)} vs. ${pc(A.nutOpp)}).`;
      L.push({ k: 'range', t: `Celé rozsahy: ${raTxt}. ${nutTxt}` });
    }
    const b = A.best;
    const prof0 = A.opp[0] && A.opp[0].prof;
    if (b.type === 'bet' || b.type === 'raise' || b.type === 'allin') {
      const valueBet = b.eqc >= 0.5;
      if (valueBet) L.push({ k: 'why', t: `Doporučení: ${b.label}. Je to sázka pro hodnotu – i když soupeř zaplatí, máš proti jeho dorovnávacímu rozsahu ~${pc(b.eqc)} equity. Platí ti horší handy.` });
      else {
        const be = (b.to - hero.bet) / (A.pot + (b.to - hero.bet));
        L.push({ k: 'why', t: `Doporučení: ${b.label} jako ${A.draw.flushDraw || A.draw.oesd ? 'semi-blaf (máš draw jako zálohu)' : 'blaf'}. Soupeř podle odhadu složí ~${pc(b.fe)} případů; blaf této velikosti se vyplatí, když fold > ${pc(be)}.` });
      }
    } else if (b.type === 'call') {
      L.push({ k: 'why', t: `Doporučení: call. Equity pokrývá pot odds, ale raise by většinou složil horší handy a zaplatil jen lepší.` });
    } else if (b.type === 'check') {
      const agg = A.opts.find(o => o.type === 'bet' || o.type === 'allin');
      L.push({ k: 'why', t: `Doporučení: check. ${A.eq > 0.5 ? 'Máš slušnou equity, ale sázka by nezaplatila dost horších handů – check kontroluje velikost potu (pot control).' : 'Na blaf soupeř nesloží dost často a na hodnotu nejsi dost silný.'}${agg ? ` Nejlepší sázka by měla EV ${fbb(agg.ev, bb)} vs. check ${fbb(b.ev, bb)}.` : ''}` });
    } else {
      if (A.eq >= A.potOdds) L.push({ k: 'why', t: `Doporučení: fold. Equity ${pc(A.eq)} jen těsně pokrývá pot odds, ale ${A.ip ? '' : 'mimo pozici a '}na dalších ulicích ji celou nezrealizuješ (budeš čelit dalším sázkám a často složíš). Po započtení realizace je call mírně ztrátový – rozdíl je ale malý.` });
      else L.push({ k: 'why', t: `Doporučení: fold. Proti rozsahu, který takhle hraje, nemáš dost equity (${pc(A.eq)} vs. potřebných ${pc(A.potOdds)}).` });
    }
    if (A.spr > 0 && A.spr < 2.5 && (A.heroClass === 'top' || A.heroClass === 'strong')) L.push({ k: 'spr', t: `SPR je jen ${A.spr.toFixed(1)} – se silnou rukou jsi prakticky zavázán k potu, all-in je přirozený.` });
    if (A.street === 'river' && A.texture.maxSuit >= 3) {
      const suit = [0, 1, 2, 3].find(s => A.board.filter(c => PK.suitOf(c) === s).length >= 3);
      const ace = A.cards.find(c => PK.suitOf(c) === suit && PK.rankOf(c) === 14);
      if (ace !== undefined && A.heroClass !== 'strong') L.push({ k: 'block', t: `Blocker: držíš ${cardTxt(ace)}, takže soupeř nemůže mít nut flush – dobrá karta na blaf.` });
    }
    if (prof0 && A.opp.length === 1 && A.opp[0].known !== false && prof0.exploit) L.push({ k: 'exploit', t: `Proti typu ${prof0.name}: ${prof0.exploit}` });
    L.push({ k: 'pos', t: A.ip ? 'Hraješ v pozici (jednáš poslední) – můžeš lépe realizovat equity a kontrolovat pot.' : 'Hraješ mimo pozici – na dalších ulicích jednáš první, equity se realizuje hůř.' });
  }

  function analyzePre(g, heroSeat, A) {
    const hero = g.players[heroSeat], bb = A.bb;
    const acts = g.actions.filter(a => a.street === 'preflop');
    const raises = acts.filter(a => a.type === 'raise' || a.type === 'bet');
    const heroRaised = raises.some(a => a.seat === heroSeat);
    let situation = 'unopened';
    const limpers = acts.filter(a => a.type === 'call' && raises.length === 0).length;
    if (raises.length === 0) situation = limpers ? 'limped' : 'unopened';
    else if (raises.length === 1) situation = 'open';
    else if (raises.length === 2) situation = heroRaised || acts.some(a => a.seat === heroSeat && a.type === 'call') ? '3bet' : '3bet';
    else situation = '4bet';
    if (raises.length === 2 && !acts.some(a => a.seat === heroSeat)) situation = '3bet';
    const firstRaise = raises[0];
    const lastRaise = raises[raises.length - 1];
    const openerSeat = firstRaise ? firstRaise.seat : null;
    const callersAfterOpen = firstRaise ? acts.filter(a => a.type === 'call' && acts.indexOf(a) > acts.indexOf(firstRaise)).length : 0;
    const facingAllIn = g.players.some(q => q !== hero && g.inHand(q) && q.allIn && q.bet > hero.bet);
    const ctx = {
      cls: A.cls, pos: A.pos, n: g.order.length, eff: A.eff / bb, situation, limpers,
      openerPos: openerSeat != null ? g.pos[openerSeat] : null, openBB: firstRaise ? firstRaise.to / bb : 0,
      raiseToBB: lastRaise ? lastRaise.to / bb : 0, callers: callersAfterOpen, ip: isIPpre(g, heroSeat, lastRaise), toCall: A.toCall / bb,
      facingAllIn, potOdds: A.potOdds
    };
    if (situation === '3bet' && lastRaise) ctx.openerPos = g.pos[lastRaise.seat];
    A.situation = situation;
    const adv = PK.preflopAdvise(ctx);
    A.pre = adv;
    A.ctx = ctx;
    const L = g.legal(heroSeat);
    // map advice to an option
    let best;
    if (adv.best === 'raise' && L.canRaise) {
      let to = Math.round(adv.size * bb);
      to = Math.max(L.minTo, Math.min(L.maxTo, to));
      best = { type: to >= L.maxTo ? 'allin' : 'raise', to, label: to >= L.maxTo ? 'All-in' : 'Raise na ' + fbb(to, bb) };
    } else if ((adv.best === 'allin' || adv.best === 'raise') && L.canRaise) best = { type: 'allin', to: L.maxTo, label: 'All-in ' + fbb(L.maxTo, bb) };
    else if (adv.best === 'allin' || adv.best === 'raise' || adv.best === 'call') best = L.canCheck ? { type: 'check', label: 'Check' } : { type: 'call', label: 'Call ' + fbb(L.call, bb) };
    else if (adv.best === 'check') best = L.canCheck ? { type: 'check', label: 'Check' } : { type: 'fold', label: 'Fold' };
    else best = L.canCheck ? { type: 'check', label: 'Check' } : { type: 'fold', label: 'Fold' };
    A.best = best;
    // EV of calling (rough) for context
    if (A.toCall > 0) A.evCall = A.eq * (A.pot + A.toCall) * 0.8 - A.toCall;
    A.lines = adv.lines.map(t => ({ k: 'pre', t }));
    if (A.opp.length) {
      const o = A.opp.filter(o => o.range.desc !== 'náhodný rozsah');
      if (o.length) A.lines.push({ k: 'range', t: o.map(x => `${x.name} (${x.label}): ${x.range.desc}`).join('; ') + '.' });
    }
    A.lines.push({ k: 'eq', t: `Equity proti odhadnutým rozsahům ${A.nOpp} soupeřů ve hře: ~${pc(A.eq)}${A.toCall > 0 ? `, pot odds pro call: ${pc1(A.potOdds)}` : ''}.` });
    return A;
  }
  function isIPpre(g, seat, lastRaise) {
    if (!lastRaise) return false;
    const order = g.order; const n = order.length;
    // postflop order: SB, BB, ..., BTN; IP vs raiser if hero acts later postflop
    const post = k => { const i = order.indexOf(k); return n === 2 ? (i === 0 ? 1 : 0) : (i + n - 1) % n; };
    return post(seat) > post(lastRaise.seat);
  }

  // grade the hero's action against the analysis
  function grade(A, act) {
    const bb = A.bb;
    const norm = t => (t === 'bet' || t === 'raise') ? 'raise' : t;
    const out = { best: A.best.label, bestType: A.best.type };
    if (A.street === 'preflop') {
      const heroT = norm(act.type), bestT = norm(A.best.type);
      const same = heroT === bestT || (heroT === 'allin' && bestT === 'raise' && A.eff / bb <= 30) || (heroT === 'raise' && bestT === 'allin' && act.to >= A.legal.maxTo * 0.6);
      const altOk = A.pre.alt.map(norm).includes(heroT);
      // borderline hand -> mixed strategy
      const set = A.pre.chart ? new Set([...(A.pre.chart.set || []), ...(A.pre.chart.call || [])]) : null;
      let border = false;
      if (set && set.size) { const thr = Math.max(...[...set].map(c => PK.PF_PCT[c])); border = Math.abs(A.pre.pct - thr) < 0.025; }
      if (same) {
        out.grade = 'good';
        if (heroT === 'raise' && A.best.to && act.to && (act.to / A.best.to > 1.7 || act.to / A.best.to < 0.65)) { out.grade = 'ok'; out.note = `Správná akce, ale velikost ${fbb(act.to, bb)} se liší od standardu ~${fbb(A.best.to, bb)}.`; }
      } else if (altOk || border) { out.grade = 'ok'; out.note = border ? 'Hraniční hand – v teorii se hraje smíšeně, tvoje volba je přijatelná.' : 'Přijatelná alternativa.'; }
      else out.grade = 'bad';
      out.loss = null;
      if (A.toCall > 0 && A.evCall != null) {
        const evC = A.evCall; // fold = 0
        if (heroT === 'fold' && (bestT === 'call')) out.loss = Math.max(0, evC) / bb;
        if (heroT === 'call' && bestT === 'fold') out.loss = Math.max(0, -evC) / bb;
      }
      return out;
    }
    // postflop: EV of hero action
    let evHero;
    const t = act.type;
    if (t === 'fold') evHero = 0;
    else if (t === 'check') evHero = (A.opts.find(o => o.type === 'check') || { ev: 0 }).ev;
    else if (t === 'call') evHero = (A.opts.find(o => o.type === 'call') || { ev: 0 }).ev;
    else evHero = A.evAgg(act.to).ev;
    const loss = Math.max(0, A.best.ev - evHero);
    out.loss = loss / bb; out.evHero = evHero / bb; out.evBest = A.best.ev / bb;
    const potBB = A.pot / bb;
    if (loss / bb <= Math.max(0.35, potBB * 0.025)) out.grade = 'good';
    else if (loss / bb <= Math.max(1.2, potBB * 0.06)) out.grade = 'ok';
    else out.grade = 'bad';
    if (out.grade === 'good' && norm(t) !== norm(A.best.type)) out.note = 'Jiná akce než doporučená, ale EV je skoro stejné – obě volby jsou v pořádku.';
    if (norm(t) === norm(A.best.type) && out.grade !== 'good') out.note = 'Správný typ akce, ale velikost sázky stojí EV.';
    return out;
  }

  // situation label used for statistics
  function spotKey(A) {
    if (A.street === 'preflop') return { unopened: 'Preflop: otevření', limped: 'Preflop: proti limperům', open: 'Preflop: proti raisu', '3bet': 'Preflop: proti 3-betu', '4bet': 'Preflop: proti 4-betu+' }[A.situation] || 'Preflop';
    const s = PK.STREET_CS[A.street];
    return s + (A.toCall > 0 ? ': čelím sázce' : ': první/po checku');
  }

  PK.coach = { analyze, grade, spotKey, comboClass, CLS_CS, profileFor, fbb, cardTxt, pc };
})(typeof window !== 'undefined' ? window : globalThis);
