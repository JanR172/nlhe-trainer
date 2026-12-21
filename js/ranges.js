/* Preflop knowledge: hand strength table, position charts, preflop advisor. */
(function (G) {
  const PK = G.PK;
  // Equity of each of the 169 starting hands vs 1 and vs 2 random hands (Monte Carlo, precomputed).
  const PF_EQ = {"22":[0.493,0.3],"33":[0.529,0.333],"44":[0.575,0.378],"55":[0.608,0.405],"66":[0.637,0.443],"77":[0.663,0.458],"88":[0.687,0.502],"99":[0.723,0.542],"AA":[0.855,0.741],"AKs":[0.673,0.512],"AQs":[0.669,0.496],"AJs":[0.659,0.496],"ATs":[0.643,0.482],"A9s":[0.632,0.463],"A8s":[0.623,0.434],"A7s":[0.615,0.425],"A6s":[0.605,0.411],"A5s":[0.596,0.415],"A4s":[0.59,0.397],"A3s":[0.589,0.387],"A2s":[0.575,0.384],"AKo":[0.664,0.493],"KK":[0.824,0.683],"KQs":[0.633,0.468],"KJs":[0.62,0.461],"KTs":[0.616,0.464],"K9s":[0.597,0.416],"K8s":[0.577,0.391],"K7s":[0.582,0.386],"K6s":[0.571,0.398],"K5s":[0.553,0.36],"K4s":[0.55,0.362],"K3s":[0.531,0.347],"K2s":[0.538,0.337],"AQo":[0.643,0.474],"KQo":[0.618,0.451],"QQ":[0.8,0.649],"QJs":[0.612,0.431],"QTs":[0.591,0.429],"Q9s":[0.572,0.404],"Q8s":[0.564,0.395],"Q7s":[0.541,0.363],"Q6s":[0.538,0.362],"Q5s":[0.53,0.348],"Q4s":[0.525,0.342],"Q3s":[0.512,0.338],"Q2s":[0.497,0.326],"AJo":[0.63,0.464],"KJo":[0.599,0.442],"QJo":[0.587,0.423],"JJ":[0.776,0.604],"JTs":[0.58,0.417],"J9s":[0.555,0.391],"J8s":[0.548,0.374],"J7s":[0.521,0.353],"J6s":[0.503,0.335],"J5s":[0.506,0.316],"J4s":[0.507,0.313],"J3s":[0.49,0.316],"J2s":[0.47,0.297],"ATo":[0.624,0.45],"KTo":[0.592,0.42],"QTo":[0.579,0.413],"JTo":[0.554,0.381],"TT":[0.745,0.564],"T9s":[0.538,0.386],"T8s":[0.515,0.381],"T7s":[0.502,0.362],"T6s":[0.489,0.326],"T5s":[0.47,0.306],"T4s":[0.465,0.301],"T3s":[0.464,0.284],"T2s":[0.44,0.286],"A9o":[0.612,0.414],"K9o":[0.579,0.4],"Q9o":[0.55,0.373],"J9o":[0.536,0.37],"T9o":[0.515,0.361],"98s":[0.514,0.364],"97s":[0.487,0.336],"96s":[0.478,0.324],"95s":[0.453,0.305],"94s":[0.439,0.295],"93s":[0.438,0.274],"92s":[0.419,0.28],"A8o":[0.591,0.404],"K8o":[0.561,0.365],"Q8o":[0.53,0.35],"J8o":[0.513,0.33],"T8o":[0.503,0.328],"98o":[0.489,0.324],"87s":[0.481,0.339],"86s":[0.459,0.326],"85s":[0.443,0.296],"84s":[0.423,0.292],"83s":[0.404,0.263],"82s":[0.412,0.254],"A7o":[0.584,0.395],"K7o":[0.556,0.358],"Q7o":[0.514,0.326],"J7o":[0.491,0.315],"T7o":[0.476,0.308],"97o":[0.471,0.306],"87o":[0.447,0.303],"76s":[0.455,0.315],"75s":[0.439,0.3],"74s":[0.419,0.299],"73s":[0.405,0.252],"72s":[0.374,0.26],"A6o":[0.572,0.371],"K6o":[0.548,0.342],"Q6o":[0.512,0.321],"J6o":[0.474,0.3],"T6o":[0.469,0.286],"96o":[0.446,0.29],"86o":[0.432,0.289],"76o":[0.424,0.287],"65s":[0.433,0.301],"64s":[0.411,0.294],"63s":[0.385,0.269],"62s":[0.383,0.258],"A5o":[0.573,0.39],"K5o":[0.535,0.348],"Q5o":[0.493,0.308],"J5o":[0.471,0.297],"T5o":[0.441,0.257],"95o":[0.432,0.255],"85o":[0.406,0.268],"75o":[0.406,0.268],"65o":[0.397,0.26],"54s":[0.411,0.287],"53s":[0.392,0.279],"52s":[0.378,0.259],"A4o":[0.567,0.374],"K4o":[0.523,0.326],"Q4o":[0.492,0.298],"J4o":[0.468,0.283],"T4o":[0.443,0.274],"94o":[0.407,0.244],"84o":[0.388,0.244],"74o":[0.379,0.248],"64o":[0.375,0.231],"54o":[0.377,0.25],"43s":[0.39,0.259],"42s":[0.362,0.256],"A3o":[0.552,0.354],"K3o":[0.515,0.317],"Q3o":[0.485,0.294],"J3o":[0.461,0.268],"T3o":[0.428,0.267],"93o":[0.409,0.231],"83o":[0.376,0.223],"73o":[0.372,0.224],"63o":[0.366,0.225],"53o":[0.364,0.234],"43o":[0.353,0.224],"32s":[0.356,0.24],"A2o":[0.547,0.35],"K2o":[0.494,0.311],"Q2o":[0.486,0.284],"J2o":[0.446,0.272],"T2o":[0.422,0.25],"92o":[0.387,0.222],"82o":[0.372,0.217],"72o":[0.354,0.199],"62o":[0.344,0.212],"52o":[0.348,0.22],"42o":[0.329,0.205],"32o":[0.322,0.198]};
  const score = c => PF_EQ[c][0] * 0.5 + PF_EQ[c][1] * 0.75;
  const ORDER = Object.keys(PF_EQ).sort((a, b) => score(b) - score(a));
  // percentile (0 = best) by combos
  const PCT = {}; { let acc = 0; for (const c of ORDER) { PCT[c] = (acc + PK.classCount(c) / 2) / 1326; acc += PK.classCount(c); } }
  const topSet = p => { const s = new Set(); let acc = 0; for (const c of ORDER) { if (acc / 1326 >= p) break; s.add(c); acc += PK.classCount(c); } return s; };

  const R = PK.parseRange;
  const RFI = {
    UTG: R('77+, A9s+, A5s, KTs+, QTs+, JTs, T9s, AJo+, KQo'),
    UTG1: R('66+, A8s+, A5s-A4s, KTs+, QTs+, JTs, T9s, 98s, AJo+, KQo'),
    MP: R('55+, A7s+, A5s-A3s, K9s+, Q9s+, J9s+, T9s, 98s, 87s, ATo+, KJo+'),
    LJ: R('22+, A2s+, K8s+, Q9s+, J9s+, T9s, 98s, 87s, 76s, 65s, ATo+, KJo+, QJo'),
    HJ: R('22+, A2s+, K6s+, Q8s+, J8s+, T8s+, 97s+, 86s+, 75s+, 65s, 54s, A9o+, KTo+, QTo+, JTo'),
    CO: R('22+, A2s+, K3s+, Q6s+, J7s+, T7s+, 96s+, 85s+, 75s+, 64s+, 54s, A7o+, A5o, K9o+, Q9o+, J9o+, T9o'),
    BTN: R('22+, A2s+, K2s+, Q2s+, J4s+, T6s+, 95s+, 85s+, 74s+, 63s+, 53s+, 43s, A2o+, K8o+, Q9o+, J9o+, T8o+, 98o, 87o'),
    SB: R('22+, A2s+, K2s+, Q4s+, J6s+, T6s+, 96s+, 85s+, 75s+, 64s+, 54s, A2o+, K8o+, Q9o+, J9o+, T9o'),
    HU: topSet(0.82)
  };
  const POS_CS = { UTG: 'UTG (první po blindech)', UTG1: 'UTG+1', MP: 'MP (střední pozice)', LJ: 'LJ (lowjack)', HJ: 'HJ (hijack)', CO: 'CO (cutoff)', BTN: 'BTN (button)', SB: 'SB (malý blind)', BB: 'BB (velký blind)' };
  const POS_SHORT = { UTG1: 'UTG+1' };

  // positions in preflop action order for n players (index 0 acts first preflop, last two are blinds, except HU)
  function positions(n) {
    if (n === 2) return ['BTN', 'BB']; // BTN is also SB
    const early = ['UTG', 'UTG1', 'MP', 'LJ', 'HJ', 'CO'];
    return early.slice(6 - (n - 3)).concat(['BTN', 'SB', 'BB']);
  }
  const lateness = pos => ({ UTG: 0, UTG1: 0, MP: 0, LJ: 0, HJ: 1, CO: 1, BTN: 2, SB: 2, BB: 3 }[pos]);

  const VS = [
    { v3: R('QQ+, AKs, AKo'), b3: R('A5s, A4s'), call: R('JJ-22, AQs-ATs, KQs-KJs, QJs, JTs, T9s, 98s, AQo'), bb: R('A9s-A2s, KTs, QTs, J9s, 87s, 76s, 65s, AJo, KQo') },
    { v3: R('JJ+, AQs+, AKo'), b3: R('A5s-A4s, K9s, 76s'), call: R('TT-22, AJs-A9s, KQs-KTs, QJs-QTs, JTs, T9s, 98s, 87s, AQo, AJo, KQo'), bb: R('A8s-A2s, K9s-K6s, Q9s, J9s, T8s, 97s, 86s, 76s, 65s, 54s, ATo, KJo, QJo') },
    { v3: R('TT+, AJs+, KQs, AQo+'), b3: R('A5s-A2s, K9s-K8s, Q9s, J9s, T8s, 76s, 65s, KJo, ATo'), call: R('99-22, ATs-A6s, KJs-KTs, QJs-QTs, JTs, T9s, 98s, 87s, AJo, KQo'), bb: R('K9s-K2s, Q9s-Q4s, J8s-J6s, T7s+, 96s+, 85s+, 75s+, 64s+, 53s+, 43s, A9o-A2o, KTo-K8o, QTo+, J9o+, T8o+, 98o, 87o, 76o') }
  ];
  const SB_EXTRA_3B = R('99-77, ATs, KJs, QJs, JTs, AJo, KQo');
  const FOURBET_V = R('QQ+, AKs, AKo'), FOURBET_B = R('A5s'), CALL3B = R('JJ-TT, AQs-AJs, KQs, QJs, JTs, AQo'), CALL3B_IP = R('99-77, ATs, KJs, T9s');

  const has = (set, c) => set.has(c);
  const pctStr = p => Math.round(p * 100) + ' %';

  // ctx: {cls, pos, n, eff (bb), situation:'unopened'|'limped'|'open'|'3bet'|'4bet', openerPos, openBB, callers, limpers, ip, toCall(bb), facingAllIn}
  function advise(ctx) {
    const c = ctx.cls, pct = PCT[c];
    const out = { best: 'fold', size: 0, alt: [], lines: [], chart: null, cls: c, pct };
    const L = s => out.lines.push(s);
    L(`Hand ${c} patří mezi nejlepších ${pctStr(pct)} startovních handů.`);
    // --- short stack push/fold
    if (ctx.eff <= 12 && (ctx.situation === 'unopened' || ctx.situation === 'limped')) {
      const base = { UTG: .12, UTG1: .13, MP: .15, LJ: .17, HJ: .2, CO: .26, BTN: .38, SB: .55, BB: .3 }[ctx.pos] || .2;
      const jp = Math.min(0.9, base * Math.pow(10 / Math.max(ctx.eff, 3), 0.6) * (ctx.n === 2 ? 1.5 : 1));
      L(`Efektivní stack je jen ${ctx.eff.toFixed(1)} bb. Při stacku pod ~12 bb je nejlepší strategie push/fold: buď all-in, nebo fold. Z pozice ${POS_CS[ctx.pos]} se tlačí zhruba nejlepších ${pctStr(jp)} handů.`);
      if (pct <= jp) { out.best = 'allin'; L('Tvoje karta je v rozsahu pro all-in.'); }
      else { out.best = ctx.pos === 'BB' && ctx.toCall === 0 ? 'check' : 'fold'; L('Hand je mimo rozsah pro all-in, proto fold (nebo check, je-li zdarma).'); }
      return out;
    }
    if (ctx.facingAllIn && ctx.situation !== 'unopened' && ctx.eff <= 25) {
      // calling a shove: equity vs range compared in coach; approximate pre-range
      const callP = Math.min(0.45, 0.08 + 0.25 * (ctx.potOdds || 0.4));
      L(`Soupeř je all-in. Dorovnávat se vyplatí, pokud hand patří zhruba do nejlepších ${pctStr(callP)} (závisí na rozsahu soupeře a pot odds ${pctStr(ctx.potOdds || 0)}).`);
      out.best = pct <= callP ? 'call' : 'fold';
      return out;
    }
    if (ctx.situation === 'unopened') {
      const key = ctx.n === 2 ? 'HU' : ctx.pos;
      const set = RFI[key] || RFI.BTN;
      out.chart = { name: 'Otevření (RFI) z ' + (ctx.n === 2 ? 'buttonu heads-up' : POS_CS[ctx.pos]), set };
      if (ctx.pos === 'BB') { out.best = 'check'; L('Všichni dorovnali nebo foldli, jsi na big blindu – check je zdarma.'); return out; }
      const open = ctx.pos === 'SB' ? 3 : 2.5;
      L(`Z pozice ${POS_CS[ctx.pos]} se při ${ctx.n} hráčích otevírá asi ${pctStr(PK.rangePercent(set))} handů raisem na ${open} bb.`);
      if (has(set, c)) { out.best = 'raise'; out.size = open; L('Hand je v otevíracím rozsahu → raise. Limpovat (jen dorovnat BB) se nedoporučuje: vzdáváš iniciativu a šanci vyhrát pot hned.'); }
      else { out.best = 'fold'; L('Hand je mimo otevírací rozsah této pozice → fold. Za tebou sedí ještě hráči, kteří mohou mít silnější karty, a po flopu bys hrál bez pozice.'); }
      return out;
    }
    if (ctx.situation === 'limped') {
      const key = ctx.n === 2 ? 'HU' : ctx.pos === 'BB' ? 'CO' : ctx.pos;
      const rfi = RFI[key] || RFI.BTN;
      const isoP = PK.rangePercent(rfi) * 0.6;
      const iso = pct <= isoP;
      const size = 3 + ctx.limpers;
      L(`Před tebou ${ctx.limpers === 1 ? 'limpnul 1 hráč' : 'limpli ' + ctx.limpers + ' hráči'}. Limpeři mají obvykle slabší, nerozvinutý rozsah, proto se proti nim hraje izolační raise (cca ${size} bb = 3 bb + 1 bb za každého limpera).`);
      if (iso) { out.best = 'raise'; out.size = size; L(`${c} je dost silný na izolaci (nejlepších ~${pctStr(isoP)}).`); }
      else if (ctx.pos === 'BB') { out.best = 'check'; L('Na big blindu můžeš zadarmo vidět flop – check.'); }
      else if (has(rfi, c) && (c.length === 2 || c[2] === 's')) { out.best = 'call'; L('Spekulativní hand (malý pár nebo suited) – v limpnutém potu je levné vidět flop a trefit set/barvu (overlimp).'); out.alt.push('raise'); }
      else if (ctx.pos === 'SB' && pct < 0.5) { out.best = 'call'; L('Ze small blindu stojí dorovnání jen půl bb a pot už je velký – doplnit (complete) je v pořádku.'); }
      else { out.best = 'fold'; L('Na izolaci je hand slabý a na spekulativní dorovnání se nehodí → fold.'); }
      return out;
    }
    const lat = Math.min(2, lateness(ctx.openerPos || 'CO'));
    const tbl = VS[lat];
    if (ctx.situation === 'open') {
      const isBB = ctx.pos === 'BB', isSB = ctx.pos === 'SB';
      const callers = ctx.callers || 0;
      let v3 = tbl.v3, b3 = callers ? new Set() : tbl.b3;
      let call = new Set([...tbl.call, ...(isBB ? tbl.bb : [])]);
      if (isSB && lat === 2) { b3 = new Set([...b3, ...SB_EXTRA_3B]); call = new Set(); }
      if (ctx.openBB > 4) { // big open: tighten calls
        const lim = 0.12; call = new Set([...call].filter(x => PCT[x] < lim || x.length === 2));
      }
      const mult = (ctx.ip ? 3 : 4) + callers;
      const size = Math.round(ctx.openBB * mult * 2) / 2;
      L(`Hráč z ${POS_CS[ctx.openerPos] || 'pozice'} otevřel na ${ctx.openBB} bb${callers ? ' a ' + callers + '× bylo dorovnáno (squeeze spot)' : ''}. ${['Otevření z rané pozice znamená silný rozsah.', 'Otevření ze střední pozice je středně široké.', 'Otevření z pozdní pozice je široké – často krádež blindů.'][lat]}`);
      out.chart = { name: '3-bet proti ' + (ctx.openerPos || 'open'), set: new Set([...v3, ...b3]), call };
      if (has(v3, c)) { out.best = 'raise'; out.size = size; L(`${c} je v 3-bet rozsahu pro hodnotu → re-raise na ~${size} bb (${ctx.ip ? '3×' : '4× mimo pozici'}${callers ? ' + 1× za každého callera' : ''}).`); }
      else if (has(b3, c)) { out.best = 'raise'; out.size = size; out.alt.push('fold'); L(`${c} je dobrý 3-bet bluff: blokuje silné handy soupeře (např. eso blokuje AA/AK) a když dostaneš call, má dobrou hratelnost.`); }
      else if (has(call, c)) { out.best = 'call'; L(isBB ? `Na BB už máš 1 bb v potu, takže stačí dorovnat ${ctx.toCall.toFixed(1)} bb – ${c} má dost equity i hratelnosti na obranu.` : `${c} je hand na dorovnání: hraje dobře po flopu${ctx.ip ? ' a máš pozici' : ''}, ale na 3-bet není dost silný.`); }
      else { out.best = 'fold'; L(`${c} proti tomuto rozsahu nemá dost equity ani hratelnosti → fold.${isSB && lat === 2 ? ' Ze SB proti stealu se hraje strategie 3-bet nebo fold, dorovnání mimo pozici je ztrátové.' : ''}`); }
      if (ctx.eff <= 25 && out.best === 'raise') { out.best = 'allin'; L(`Při efektivním stacku ${ctx.eff.toFixed(0)} bb je 3-bet rovnou all-in (3-bet shove), protože normální 3-bet by zavázal většinu stacku.`); }
      return out;
    }
    if (ctx.situation === '3bet') {
      L(`Čelíš 3-betu${ctx.openerPos ? ' od ' + (POS_CS[ctx.openerPos] || '') : ''}. Rozsah 3-betu je úzký, takže se dál hraje jen menší část handů.`);
      const call = new Set([...CALL3B, ...(ctx.ip && ctx.eff >= 60 ? CALL3B_IP : [])]);
      out.chart = { name: 'Reakce na 3-bet', set: new Set([...FOURBET_V, ...FOURBET_B]), call };
      const size = Math.round(ctx.raiseToBB * 2.2 * 2) / 2;
      if (has(FOURBET_V, c)) { out.best = ctx.eff <= 40 ? 'allin' : 'raise'; out.size = size; L(`${c} je top rozsah → 4-bet${ctx.eff <= 40 ? ' all-in (stack je krátký)' : ' na ~' + size + ' bb'}.`); }
      else if (has(FOURBET_B, c)) { out.best = 'raise'; out.size = size; out.alt.push('fold'); L('A5s je klasický 4-bet bluff: eso blokuje AA a AK soupeře.'); }
      else if (has(call, c)) { out.best = 'call'; L(`${c} je dost silný na dorovnání 3-betu${ctx.ip ? ' v pozici' : ''}, ale ne na 4-bet.`); }
      else { out.best = 'fold'; L(`${c} je proti 3-bet rozsahu dominovaný nebo nemá implied odds → fold.`); }
      return out;
    }
    // 4bet+
    L('Čelíš 4-betu nebo většímu raisu. Tady se pokračuje jen s prémiovými handy.');
    const jam = R('KK+, AKs'), callS = R('QQ, AKo');
    if (has(jam, c)) { out.best = 'allin'; L(`${c} → all-in.`); }
    else if (has(callS, c)) { out.best = ctx.eff <= 60 ? 'allin' : 'call'; L(`${c} je hraniční: ${ctx.eff <= 60 ? 'při kratším stacku all-in' : 'dorovnat a rozhodnout po flopu'}.`); }
    else { out.best = 'fold'; L('Fold – proti 4-bet rozsahu jsi ve špatné kondici.'); }
    return out;
  }

  Object.assign(PK, { PF_EQ, PF_ORDER: ORDER, PF_PCT: PCT, topSet, RFI, VS, POS_CS, POS_SHORT, positions, preflopAdvise: advise, lateness });
})(typeof window !== 'undefined' ? window : globalThis);
