/* UI: table, hero actions, coach panel, statistics, rules, solver drawer. */
{
  const PK = window.PK, C = PK.coach;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nf = (x, d = 1) => (Math.round(x * 10 ** d) / 10 ** d).toLocaleString('cs-CZ');
  const pc = x => Math.round(x * 100) + ' %';
  const SUIT_CL = ['s', 'h', 'd', 'c'];
  const SET_KEY = 'nlhe-trainer-settings-v1';

  // ---------- settings ----------
  const DEF = { n: 6, blinds: '5/10', stack: 100, ante: '0', speed: 650, hide: false, rebuy: true, four: true, seats: [], hintFirst: false, format: 'cash', lvl: 10 };
  let S = Object.assign({}, DEF);
  let localHadPrefs = false; try { localHadPrefs = !!localStorage.getItem('nlhe-trainer-settings-v1'); } catch (e) { }
  try { Object.assign(S, JSON.parse(localStorage.getItem(SET_KEY) || '{}')); } catch (e) { }
  let prefTimer = null;
  const saveS = () => { if (PK.guest) return; try { localStorage.setItem(SET_KEY, JSON.stringify(S)); } catch (e) { } clearTimeout(prefTimer); prefTimer = setTimeout(() => PK.store.savePrefs(Object.assign({}, S)), 800); };

  let game = null, timer = null, curA = null, curHand = null, hintUsed = false, decisions = [];

  // ---------- cards ----------
  function cardHTML(c, cls = '') {
    if (c == null) return `<div class="card empty ${cls}"></div>`;
    if (c === 'back') return `<div class="card back ${cls}"></div>`;
    const r = PK.RANKS[PK.rankOf(c) - 2].replace('T', '10'), s = PK.SUITS[PK.suitOf(c)];
    return `<div class="card c-${s} ${cls}" data-c="${c}"><span class="r">${r}</span><span class="s">${PK.SUIT_SYM[s]}</span></div>`;
  }
  const chips = x => x.toLocaleString('cs-CZ');
  const bbs = x => game ? nf(x / game.cfg.bb) + ' bb' : '';

  // ---------- setup modal ----------
  function typeOptions(sel) {
    return `<option value="random"${sel === 'random' ? ' selected' : ''}>Náhodně</option>` + PK.TYPE_KEYS.map(k => `<option value="${k}"${sel === k ? ' selected' : ''}>${esc(PK.TYPES[k].long)}</option>`).join('');
  }
  function renderSeatCfg() {
    const n = +$('s-n').value;
    let h = '';
    for (let i = 1; i < n; i++) h += `<label>Hráč ${i}<select id="s-seat-${i}">${typeOptions(S.seats[i] || 'random')}</select></label>`;
    $('s-seats').innerHTML = h;
  }
  function openSetup() {
    $('s-n').value = S.n; $('o-n').textContent = S.n;
    $('s-blinds').value = S.blinds; $('s-stack').value = S.stack; $('o-stack').textContent = S.stack + ' bb';
    $('s-ante').value = S.ante; $('s-speed').value = S.speed; $('s-hide').checked = S.hide; $('s-rebuy').checked = S.rebuy; $('s-4c').checked = S.four;
    $('s-format').value = S.format || 'cash'; $('s-lvl').value = S.lvl || 10; syncFormat();
    renderSeatCfg();
    $('setup').hidden = false;
  }
  $('s-n').addEventListener('input', () => { $('o-n').textContent = $('s-n').value; for (let i = 1; i < 9; i++) { const e = $('s-seat-' + i); if (e) S.seats[i] = e.value; } renderSeatCfg(); });
  $('s-stack').addEventListener('input', () => $('o-stack').textContent = $('s-stack').value + ' bb');
  $('s-randall').addEventListener('click', () => { document.querySelectorAll('#s-seats select').forEach(s => s.value = 'random'); });
  $('s-mixall').addEventListener('click', () => { const mix = ['tag', 'fish', 'station', 'lag', 'nit', 'maniac', 'reg', 'fish']; document.querySelectorAll('#s-seats select').forEach((s, i) => s.value = mix[i % mix.length]); });
  function syncFormat() { const sng = $('s-format').value === 'sng'; $('s-lvl-wrap').hidden = !sng; $('s-rebuy-wrap').hidden = sng; }
  $('s-format').addEventListener('change', syncFormat);
  $('s-home').addEventListener('click', () => {
    $('s-n').value = 6; $('o-n').textContent = 6; $('s-blinds').value = '5/10'; $('s-stack').value = 100; $('o-stack').textContent = '100 bb'; $('s-ante').value = '0';
    renderSeatCfg(); document.querySelectorAll('#s-seats select').forEach(s => s.value = 'random');
  });
  $('s-cancel').addEventListener('click', () => { if (game) $('setup').hidden = true; });
  $('btn-new').addEventListener('click', openSetup);
  $('setup-form').addEventListener('submit', e => {
    e.preventDefault();
    S.n = +$('s-n').value; S.blinds = $('s-blinds').value; S.stack = +$('s-stack').value; S.ante = $('s-ante').value; S.speed = +$('s-speed').value;
    S.hide = $('s-hide').checked; S.rebuy = $('s-rebuy').checked; S.four = $('s-4c').checked; S.format = $('s-format').value; S.lvl = +$('s-lvl').value;
    S.seats = []; for (let i = 1; i < S.n; i++) S.seats[i] = $('s-seat-' + i).value;
    saveS(); $('setup').hidden = true; newGame();
  });

  function newGame() {
    clearTimeout(timer);
    const [sb, bb] = S.blinds.split('/').map(Number);
    const names = [...PK.BOT_NAMES].sort(() => PK.rand() - .5);
    const types = ['tag'], nm = ['Ty'];
    for (let i = 1; i < S.n; i++) { const t = S.seats[i] && S.seats[i] !== 'random' ? S.seats[i] : PK.TYPE_KEYS[Math.floor(PK.rand() * PK.TYPE_KEYS.length)]; types.push(t); nm.push(names[i - 1]); }
    const sng = S.format === 'sng';
    game = new PK.Game({ n: S.n, sb, bb, ante: Math.round(bb * +S.ante), stackBB: S.stack, types, names: nm, autoRebuy: sng ? false : S.rebuy, hideTypes: S.hide });
    game.sng = sng ? { sb, bb, ante: +S.ante, lvl: S.lvl || 10, level: 1, n: S.n } : null;
    $('opt-hide').checked = S.hide;
    document.body.classList.toggle('four', S.four);
    updateInfo();
    showView('table');
    startHand();
  }

  const SNG_MULT = [1, 1.5, 2, 3, 4, 6, 8, 10, 15, 20, 30, 40, 60, 80, 100, 150, 200];
  function updateInfo() {
    const c = game.cfg;
    let t = `Blindy ${chips(c.sb)}/${chips(c.bb)}${c.ante ? ', ante ' + chips(c.ante) : ''} · ${game.players.length} hráčů`;
    if (game.sng) { const left = game.sng.level * game.sng.lvl - game.handNo; t = `Turnaj · level ${game.sng.level} · ` + t + ` · ${left <= 0 ? 'blindy se zvýší po tomto handu' : 'zvýšení za ' + left + ' ' + (left === 1 ? 'hand' : left < 5 ? 'handy' : 'handů')} · ve hře ${game.players.filter(p => p.stack > 0).length}`; }
    else t += ` · stack ${S.stack} bb`;
    $('info-blinds').textContent = t;
  }
  function sngLevelUp() {
    const s = game.sng; if (!s) return;
    const lv = Math.min(SNG_MULT.length, Math.floor(game.handNo / s.lvl) + 1);
    if (lv !== s.level) {
      s.level = lv; const m = SNG_MULT[lv - 1];
      const bb = Math.max(2, Math.round(s.bb * m / s.sb) * s.sb);
      game.cfg.bb = bb; game.cfg.sb = Math.floor(bb / 2); game.cfg.ante = lv >= 4 ? Math.round(bb * Math.max(s.ante, 0.125)) : Math.round(bb * s.ante);
      toast(`Blindy se zvyšují: ${chips(game.cfg.sb)}/${chips(game.cfg.bb)}${game.cfg.ante ? ', ante ' + chips(game.cfg.ante) : ''}`);
    }
  }
  function sngOver() {
    if (!game.sng) return false;
    const alive = game.players.filter(p => p.stack > 0);
    if (game.players[0].stack <= 0) { endTournament(alive.length + 1); return true; }
    if (alive.length === 1) { endTournament(1); return true; }
    return false;
  }
  function endTournament(place, keep) {
    $('handover').hidden = false; $('acts').hidden = true; $('waiting').hidden = true;
    $('result-text').innerHTML = (keep ? $('result-text').innerHTML + '<hr style="border-color:var(--line)">' : '') + `<b style="font-family:Outfit;font-size:20px;color:${place === 1 ? 'var(--good)' : 'var(--ink)'}">${place === 1 ? 'Vyhrál jsi turnaj!' : 'Turnaj skončil – ' + place + '. místo z ' + game.sng.n}</b><div class="muted">Odehráno ${game.handNo} handů, poslední level ${game.sng.level}.</div>`;
    $('a-next').hidden = true; $('a-rebuy').hidden = true; $('a-again').hidden = false;
  }
  let toastT = null;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 3500); }

  // ---------- table rendering ----------
  function seatXY(i, n, r = 1) {
    const ang = (90 + i * 360 / n) * Math.PI / 180;
    const narrow = window.innerWidth < 640;
    const rx = (narrow ? 40 : 45) * r, ry = (narrow ? 44 : 43) * r;
    return [50 + rx * Math.cos(ang), 50 + ry * Math.sin(ang)];
  }
  const ACT_CS = { fold: 'Fold', check: 'Check', call: 'Call', bet: 'Bet', raise: 'Raise', sb: 'SB', bb: 'BB', allinmark: 'All-in' };
  function render() {
    if (!game) return;
    const n = game.players.length;
    let h = '';
    const showAll = !!game.result && game.result.showdown;
    const winners = new Set(); if (game.result) game.result.pots.forEach(p => p.winners.forEach(w => winners.add(w)));
    const best5 = new Set();
    if (game.result && game.result.showdown) for (const w of winners) { const p = game.players[w]; (PK.best5(p.cards.concat(game.board)) || []).forEach(c => best5.add(c)); }
    for (const p of game.players) {
      const [x, y] = seatXY(p.seat, n);
      const T = PK.TYPES[p.type];
      const cls = ['seat', p.isHero ? 'hero' : '', p.folded ? 'folded' : '', game.toAct === p.seat && !game.result ? 'turn' : '', winners.has(p.seat) ? 'win' : ''].join(' ');
      let cards = '';
      if (p.cards && p.cards.length) {
        if (p.isHero || (showAll && p.shown && !p.folded)) cards = p.cards.map(c => cardHTML(c, (p.isHero ? '' : 'sm') + (best5.has(c) && winners.has(p.seat) ? ' hl' : ''))).join('');
        else if (!p.folded) cards = cardHTML('back', 'sm') + cardHTML('back', 'sm');
      }
      const tag = p.isHero ? '<span class="tg" style="background:#4f9cff">Ty</span>' : game.cfg.hideTypes ? '<span class="tg" style="background:#7d8f86">?</span>' : `<span class="tg" style="background:${T.color}" title="${esc(T.desc)}">${esc(T.name)}</span>`;
      const hud = !p.isHero && p.hud.hands >= 5 ? `<div class="muted" style="font-size:11px">VPIP ${pc(p.hud.vpip / p.hud.hands)} · PFR ${pc(p.hud.pfr / p.hud.hands)}</div>` : '';
      let last = '';
      if (p.last && !game.result) { const t = p.last.type; last = `<span class="lastact">${ACT_CS[t] || t}${(t === 'call' || t === 'bet' || t === 'raise') && p.bet ? ' ' + chips(p.bet) : ''}${p.allIn && t !== 'allinmark' ? ' · all-in' : ''}</span>`; }
      if (p.out) last = '<span class="lastact">mimo hru</span>';
      let sd = '';
      if (showAll && p.shown && !p.folded) sd = `<div style="font-size:11px;color:#cfe9da">${esc(PK.describe(p.cards.concat(game.board)))}</div>`;
      if (game.result && winners.has(p.seat)) sd += `<div style="font-size:12px;color:var(--good);font-weight:700">+${chips(p.won)}</div>`;
      h += `<div class="${cls}" style="left:${x}%;top:${y}%"><div class="hole">${cards}</div><div class="plate">${last}<span class="ps">${esc(game.pos[p.seat] || '')}</span><div class="nm">${esc(p.name)}</div><div class="st">${chips(p.stack)} <span class="muted" style="font-size:11px">(${nf(p.stack / game.cfg.bb)} bb)</span></div>${tag}${hud}${sd}</div></div>`;
      if (p.bet > 0 && !game.result) { const [bx, by] = seatXY(p.seat, n, 0.62); h += `<div class="betchip" style="left:${bx}%;top:${by}%"><i></i>${chips(p.bet)}</div>`; }
      if (p.seat === game.button) { const [dx, dy] = seatXY(p.seat + 0.42, n, 0.7); h += `<div class="dealer" style="left:${dx}%;top:${dy}%">D</div>`; }
    }
    $('seats').innerHTML = h;
    const b = game.board.map(c => cardHTML(c, best5.has(c) ? 'hl' : '')).join('') + Array.from({ length: 5 - game.board.length }, () => cardHTML(null)).join('');
    $('board').innerHTML = b;
    $('pot').innerHTML = `Pot ${chips(game.pot)} <small>(${nf(game.pot / game.cfg.bb)} bb)</small>`;
    $('street').textContent = PK.STREET_CS[game.street] || '';
    $('info-hand').textContent = 'Hand #' + game.handNo;
  }

  // ---------- game loop ----------
  function startHand() {
    clearTimeout(timer);
    $('a-again').hidden = true;
    if (sngOver()) return;
    if (game.players[0].stack <= 0) { showRebuy(); return; }
    sngLevelUp();
    if (!game.startHand()) { $('result-text').textContent = 'U stolu není dost hráčů s žetony.'; return; }
    decisions = []; curA = null;
    const hero = game.players[0];
    updateInfo();
    curHand = { kind: 'hand', fmt: game.sng ? 'sng' : 'cash', id: Date.now().toString(36) + Math.floor(PK.rand() * 1e6).toString(36), t: Date.now(), n: game.order.length, pos: game.pos[0], cls: PK.handClass(hero.cards[0], hero.cards[1]), cards: hero.cards.slice(), stackBB: Math.round(game.startStacks[0] / game.cfg.bb), decisions: [] };
    $('coach-list').innerHTML = '<p class="muted empty">Nový hand. Tvoje pozice: <b>' + esc(PK.POS_CS[game.pos[0]] || game.pos[0]) + '</b>.</p>';
    $('handover').hidden = true; $('strip').hidden = true;
    renderLog();
    step();
  }
  function step() {
    render(); renderLog();
    if (game.result) return onEnd();
    const s = game.toAct;
    if (s < 0) return;
    if (s === 0) return heroTurn();
    showWaiting(true);
    const fast = game.players[0].folded;
    timer = setTimeout(() => {
      const d = PK.botDecide(game, s);
      game.act(s, d.type, d.to);
      step();
    }, fast ? Math.min(S.speed, 220) : S.speed);
  }
  function showWaiting(on) { $('waiting').hidden = !on; $('acts').hidden = on; }

  function heroTurn() {
    showWaiting(false);
    hintUsed = false;
    $('hintbox').hidden = true;
    ['a-fold', 'a-call', 'a-raise', 'a-hint'].forEach(id => $(id).disabled = true);
    $('a-call').textContent = 'Počítám…';
    setTimeout(() => {
      curA = C.analyze(game, 0);
      setupActions();
      if ($('opt-hintfirst').checked) showHint();
      renderSpot();
    }, 30);
  }
  let sizeTo = 0;
  function setupActions() {
    const L = game.legal(0), bb = game.cfg.bb;
    $('a-fold').disabled = L.canCheck; // folding when check is free is never right
    $('a-fold').title = L.canCheck ? 'Check je zdarma, fold nedává smysl' : '';
    $('a-call').disabled = false;
    $('a-call').textContent = L.canCheck ? 'Check' : (L.call >= L.stack ? 'Call all-in ' : 'Call ') + chips(L.call);
    $('a-hint').disabled = false;
    const sizer = $('sizer');
    if (!L.canRaise) { $('a-raise').disabled = true; $('a-raise').textContent = L.isBet ? 'Bet' : 'Raise'; sizer.hidden = true; return; }
    sizer.hidden = false; $('a-raise').disabled = false;
    const r = $('size-range'); r.min = L.minTo; r.max = L.maxTo; r.step = Math.max(1, game.cfg.sb);
    // default size: recommended size if aggression is best, else standard
    let def;
    if (game.street === 'preflop') def = L.isBet || game.currentBet === bb ? Math.round(bb * 2.5 + (curA.ctx && curA.ctx.limpers ? curA.ctx.limpers * bb : 0)) : game.currentBet * 3;
    else def = L.isBet ? Math.round(game.pot * 0.66) : Math.round(game.currentBet * 2.5);
    setSize(def);
    // presets
    const pot = game.pot, pres = [];
    if (game.street === 'preflop') {
      if (game.currentBet <= bb) [2.2, 2.5, 3, 4].forEach(m => pres.push([m + ' bb', Math.round(m * bb) + (curA.ctx ? curA.ctx.limpers * bb : 0)]));
      else[2.5, 3, 4].forEach(m => pres.push([m + '×', Math.round(game.currentBet * m)]));
    } else if (L.isBet) [[.33, '33 %'], [.5, '50 %'], [.75, '75 %'], [1, 'pot'], [1.5, '150 %']].forEach(([f, l]) => pres.push([l, Math.round(pot * f)]));
    else { [2.5, 3].forEach(m => pres.push([m + '×', Math.round(game.currentBet * m)])); pres.push(['pot', game.currentBet + pot + L.toCall]); }
    pres.push(['All-in', L.maxTo]);
    $('presets').innerHTML = pres.filter(p => p[1] >= L.minTo || p[0] === 'All-in').map(p => `<button type="button" data-to="${Math.min(p[1], L.maxTo)}">${p[0]}</button>`).join('');
  }
  function setSize(to) {
    const L = game.legal(0);
    to = Math.max(L.minTo, Math.min(L.maxTo, Math.round(to)));
    sizeTo = to;
    $('size-range').value = to; $('size-num').value = String(Math.round(to / game.cfg.bb * 10) / 10);
    $('a-raise').textContent = (to >= L.maxTo ? 'All-in ' : L.isBet ? 'Bet ' : 'Raise na ') + chips(to);
  }
  $('presets').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setSize(+b.dataset.to); });
  $('size-range').addEventListener('input', e => setSize(+e.target.value));
  $('size-num').addEventListener('change', e => { const v = parseFloat(String(e.target.value).replace(',', '.')); if (!isNaN(v)) setSize(v * game.cfg.bb); });
  $('a-fold').addEventListener('click', () => heroAct('fold'));
  $('a-call').addEventListener('click', () => { const L = game.legal(0); heroAct(L.canCheck ? 'check' : 'call'); });
  $('a-raise').addEventListener('click', () => { const L = game.legal(0); heroAct(sizeTo >= L.maxTo ? 'allin' : (L.isBet ? 'bet' : 'raise'), sizeTo); });
  $('a-hint').addEventListener('click', showHint);
  document.addEventListener('keydown', e => {
    if (!game || game.toAct !== 0 || $('acts').hidden || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (e.key === 'f' && !$('a-fold').disabled) $('a-fold').click();
    if (e.key === 'c' && !$('a-call').disabled) $('a-call').click();
    if (e.key === 'r' && !$('a-raise').disabled) $('a-raise').click();
  });
  function showHint() {
    if (!curA) return;
    hintUsed = true;
    const why = curA.lines.find(l => l.k === 'why');
    $('hintbox').innerHTML = `<b>Doporučení: ${esc(curA.best.label)}</b>${why ? '<br>' + esc(why.t.replace(/^Doporučení: [^.]*\.\s*/, '')) : ''}<br><span style="opacity:.75">Rozhodnutí se uloží jako „s nápovědou“.</span>`;
    $('hintbox').hidden = false;
  }

  function heroAct(type, to) {
    if (!curA || game.toAct !== 0) return;
    const L = game.legal(0);
    if (type === 'allin') to = L.maxTo;
    const A = curA; curA = null;
    const g = C.grade(A, { type, to });
    const heroLabel = type === 'fold' ? 'Fold' : type === 'check' ? 'Check' : type === 'call' ? 'Call ' + C.fbb(L.call, game.cfg.bb) : type === 'allin' ? 'All-in ' + C.fbb(to, game.cfg.bb) : (L.isBet ? 'Bet ' : 'Raise na ') + C.fbb(to, game.cfg.bb);
    const opp0 = A.opp.slice().sort((a, b) => game.players[b.seat].bet - game.players[a.seat].bet)[0];
    const rec = {
      s: A.street, k: C.spotKey(A), pos: A.pos, a: type === 'bet' ? 'raise' : type, b: A.best.type === 'bet' ? 'raise' : A.best.type, g: g.grade, l: g.loss == null ? null : Math.round(g.loss * 100) / 100,
      eq: Math.round(A.eq * 1000) / 1000, po: Math.round(A.potOdds * 1000) / 1000, hc: A.heroClass || null, hint: hintUsed, n: A.nOpp,
      vs: opp0 ? (game.cfg.hideTypes ? '?' : game.players[opp0.seat].type) : null, cls: A.cls, cards: A.cards.slice(), board: A.board.slice(), al: heroLabel, bl: A.best.label
    };
    rec.spot = buildReviewSpot(A, L);
    rec.lines = A.lines.map(l => l.t).slice(0, 10);
    curHand.decisions.push(rec);
    if (g.grade === 'bad' && !hintUsed) {
      const id = curHand.id + '-' + (curHand.decisions.length - 1);
      PK.store.saveReview({ id, t: Date.now(), due: Date.now(), box: 0, hits: 0, misses: 0, rec });
    }
    renderDecision(A, g, heroLabel, rec);
    showStrip(g, heroLabel, A.best.label);
    $('hintbox').hidden = true;
    showWaiting(true);
    game.act(0, type === 'allin' ? 'allin' : type, to);
    step();
  }

  // compact snapshot of the decision so it can be replayed later as a spaced-repetition card
  function buildReviewSpot(A, L) {
    const bb = game.cfg.bb, r1 = x => Math.round(x * 10) / 10;
    const hist = []; let st = '';
    for (const a of game.actions) {
      if (a.street !== st) { st = a.street; hist.push('— ' + PK.STREET_CS[st] + (a.boardLen ? ' ' + game.board.slice(0, a.boardLen).map(C.cardTxt).join(' ') : '')); }
      const p = game.players[a.seat];
      const who = p.isHero ? 'Ty' : p.name + (game.cfg.hideTypes ? '' : ' (' + PK.TYPES[p.type].name + ')');
      hist.push(`${who} (${game.pos[a.seat]}): ${ACT_CS[a.type] || a.type}${a.to && a.type !== 'check' && a.type !== 'fold' ? ' ' + r1(a.to / bb) + ' bb' : ''}${a.allIn ? ' all-in' : ''}`);
    }
    let opts;
    if (A.street === 'preflop') {
      const cand = [];
      if (!L.canCheck) cand.push({ t: 'fold', l: 'Fold' });
      cand.push(L.canCheck ? { t: 'check', l: 'Check' } : { t: 'call', l: 'Call ' + C.fbb(L.call, bb) });
      if (L.canRaise) {
        const to = A.best.to && A.best.type !== 'allin' ? A.best.to : (game.currentBet <= bb ? Math.round(2.5 * bb) : game.currentBet * 3);
        if (to < L.maxTo) cand.push({ t: 'raise', to, l: 'Raise na ' + C.fbb(to, bb) });
        cand.push({ t: 'allin', to: L.maxTo, l: 'All-in ' + C.fbb(L.maxTo, bb) });
      }
      opts = cand.map(o => ({ l: o.l, t: o.t, g: C.grade(A, { type: o.t, to: o.to }).grade }));
    } else {
      opts = A.opts.slice(0, 7).map(o => ({ l: o.label, t: o.type, ev: Math.round(o.ev / bb * 100) / 100 }));
    }
    return { pot: r1(A.pot / bb), call: r1(A.toCall / bb), eff: r1(A.eff / bb), hist, opts, best: A.best.label, n: game.order.length };
  }
  function showStrip(g, heroLabel, bestLabel) {
    const el = $('strip');
    el.className = 'strip ' + g.grade;
    el.innerHTML = `<span class="badge ${g.grade}">${GRADE_CS[g.grade]}</span> <span>Tvůj tah: <b>${esc(heroLabel)}</b>${g.grade !== 'good' ? ` · lepší: <b>${esc(bestLabel)}</b>` : ''}${g.loss > 0.05 ? ` · −${nf(g.loss)} bb` : ''}</span><button type="button" class="linkbtn" id="strip-more">Rozbor</button>`;
    el.hidden = false;
    $('strip-more').addEventListener('click', () => { $('coach').scrollIntoView({ behavior: 'smooth', block: 'start' }); const d = $('coach-list').querySelector('.dec'); if (d) d.classList.remove('old'); });
  }

  // ---------- coach panel ----------
  const GRADE_CS = { good: 'Správně', ok: 'Nepřesnost', bad: 'Chyba' };
  function renderDecision(A, g, heroLabel, rec) {
    const list = $('coach-list');
    const empty = list.querySelector('.empty'); if (empty) empty.remove();
    const bb = game.cfg.bb;
    const nums = [];
    nums.push(`<span>Equity <b>${pc(A.eq)}</b></span>`);
    if (A.toCall > 0) nums.push(`<span>Pot odds <b>${nf(A.potOdds * 100)} %</b></span>`);
    nums.push(`<span>Pot <b>${C.fbb(A.pot, bb)}</b></span>`);
    if (A.street !== 'preflop') { nums.push(`<span>SPR <b>${nf(A.spr)}</b></span>`); if (A.draw && A.draw.outs) nums.push(`<span>Outy <b>${A.draw.outs}</b></span>`); }
    else nums.push(`<span>Hand <b>${esc(A.cls)}</b> · top ${pc(A.pre.pct)}</span>`);
    let ev = '';
    if (A.street !== 'preflop' && A.opts.length) {
      const top = A.opts.slice(0, 7);
      const max = Math.max(...top.map(o => o.ev), 0.0001), min = Math.min(...top.map(o => o.ev), 0);
      const span = max - min || 1;
      ev = '<div class="evbars"><div class="muted">Odhad EV jednotlivých možností (bb):</div>' + top.map(o => {
        const w = (o.ev - min) / span * 100;
        return `<div class="evbar ${o === A.best ? 'best' : ''}"><span>${esc(o.label)}</span><div class="bar"><i style="left:0;width:${Math.max(2, w)}%"></i></div><span class="v">${nf(o.ev / bb)}</span></div>`;
      }).join('') + '</div>';
    }
    const lossTxt = g.loss != null && g.loss > 0.05 ? `<span class="muted">ztráta ~${nf(g.loss)} bb</span>` : '';
    const el = document.createElement('div');
    el.className = 'dec';
    el.innerHTML = `<div class="hd"><span class="badge ${g.grade}">${GRADE_CS[g.grade]}</span><b>${esc(PK.STREET_CS[A.street])}</b><span class="muted">${esc(A.pos)} · ${A.cards.map(C.cardTxt).join(' ')}${A.board.length ? ' · ' + A.board.map(C.cardTxt).join(' ') : ''}</span>${lossTxt}${rec.hint ? '<span class="badge info">s nápovědou</span>' : ''}</div>
      <div class="mv">Tvůj tah: <b>${esc(heroLabel)}</b> · Optimální: <b>${esc(A.best.label)}</b></div>
      ${g.note ? `<div class="muted" style="font-size:13.5px">${esc(g.note)}</div>` : ''}
      <ul>${A.lines.map(l => `<li class="${l.k === 'why' ? 'why' : ''}">${esc(l.t)}</li>`).join('')}</ul>
      <div class="nums">${nums.join('')}</div>${ev}
      ${window.claude ? `<div class="ask"><input type="text" placeholder="Zeptej se Clauda, např. proč ne call?" aria-label="Otázka pro Clauda"><button class="btn ghost" type="button">Zeptej se</button></div>
      <div class="answer" hidden></div>` : ''}`;
    if (window.claude) {
      const inp = el.querySelector('.ask input'), btn = el.querySelector('.ask button'), out = el.querySelector('.answer');
      const spotData = buildSpot(A, g, heroLabel);
      const go = () => askClaude(spotData, inp.value.trim(), out, btn);
      btn.addEventListener('click', go);
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    }
    list.querySelectorAll('.dec:not(.old)').forEach(d => d.classList.add('old'));
    el.querySelector('.hd').addEventListener('click', () => el.classList.toggle('old'));
    list.prepend(el);
  }
  function buildSpot(A, g, heroLabel) {
    const bb = game.cfg.bb;
    return {
      ulice: PK.STREET_CS[A.street], pozice: A.pos, hracu_u_stolu: game.order.length, moje_karty: A.cards.map(PK.cardStr).join(' '), board: A.board.map(PK.cardStr).join(' '),
      pot_bb: +(A.pot / bb).toFixed(1), k_dorovnani_bb: +(A.toCall / bb).toFixed(1), efektivni_stack_bb: +(A.eff / bb).toFixed(1),
      soupeři: A.opp.map(o => ({ jmeno: o.name, typ: o.label, odhad_rozsahu: o.range.desc, slozeni_rozsahu: o.range.mix })),
      prubeh_handu: game.actions.map(a => `${PK.STREET_CS[a.street]}: ${game.players[a.seat].name} ${a.type}${a.to ? ' na ' + (a.to / bb).toFixed(1) + 'bb' : ''}`).join('; '),
      muj_tah: heroLabel, doporuceni_trenazeru: A.best.label, hodnoceni: g.grade, equity: +A.eq.toFixed(3), pot_odds: +A.potOdds.toFixed(3), vysvetleni: A.lines.map(l => l.t)
    };
  }
  async function askClaude(spot, q, out, btn) {
    out.hidden = false; out.textContent = 'Přemýšlím…'; btn.disabled = true;
    try {
      const sample = window.claude && window.claude.use ? await window.claude.use('sample') : null;
      if (!sample) { out.textContent = 'Dotazy na Clauda tady nejsou dostupné (je potřeba otevřít trenažér přihlášený na claude.ai).'; return; }
      const prompt = `Jsi zkušený trenér No-Limit Texas Hold'em pokeru. Odpovídej česky, srozumitelně pro hráče, který se teprve učí, maximálně asi 170 slov, konkrétně k této situaci a s čísly tam, kde pomáhají (equity, pot odds, outy, blockery, pozice, typ soupeře). Trenažér používá odhadový model, ne plný GTO solver: pokud s jeho doporučením nesouhlasíš, řekni to a vysvětli proč.\n\nSituace (JSON):\n${JSON.stringify(spot)}\n\nOtázka hráče: ${q || 'Vysvětli mi, proč je optimální tah právě tenhle a co bych si z toho měl odnést.'}`;
      await sample(prompt, { onText: ({ text }) => { out.textContent = text; } , cache: false });
    } catch (e) {
      out.textContent = e && e.code === 'not_granted' ? 'Přístup ke Claudovi nebyl povolen.' : e && e.code === 'rate_limited' ? 'Teď je moc dotazů, zkus to za chvíli.' : 'Nepodařilo se získat odpověď.';
    } finally { btn.disabled = false; }
  }

  function renderLog() {
    if (!game || !game.actions) return;
    let h = '', st = '';
    for (const a of game.actions) {
      if (a.street !== st) { st = a.street; h += `<li><b>${PK.STREET_CS[st]}</b>${a.boardLen ? ' ' + game.board.slice(0, a.boardLen).map(C.cardTxt).join(' ') : ''}</li>`; }
      const p = game.players[a.seat];
      h += `<li>${esc(p.name)}: ${ACT_CS[a.type] || a.type}${a.to && a.type !== 'check' && a.type !== 'fold' ? ' ' + chips(a.to) : ''}${a.allIn ? ' (all-in)' : ''}</li>`;
    }
    $('hand-log').innerHTML = h;
  }

  function onEnd() {
    clearTimeout(timer);
    showWaiting(false); $('acts').hidden = true; $('handover').hidden = false;
    const res = game.result, bb = game.cfg.bb;
    const net = res.net[0] || 0;
    const lines = [];
    res.pots.forEach((p, i) => {
      const names = p.winners.map(w => game.players[w].name).join(', ');
      const desc = res.showdown && p.winners.length && !p.single ? ' – ' + PK.describe(game.players[p.winners[0]].cards.concat(game.board)) : '';
      lines.push(`${p.single && res.pots.length > 1 ? 'Nedorovnaná část' : i === 0 ? 'Hlavní pot' : 'Side pot ' + i} ${chips(p.amount)}: ${names}${p.winners.length > 1 ? ' (dělí se)' : ''}${desc}`);
    });
    $('result-text').innerHTML = `<b style="font-family:Outfit;font-size:18px;color:${net > 0 ? 'var(--good)' : net < 0 ? 'var(--bad)' : 'var(--ink)'}">${net > 0 ? 'Vyhrál jsi' : net < 0 ? 'Prohrál jsi' : 'Vyrovnáno'} ${chips(Math.abs(net))} (${nf(net / bb)} bb)</b><div class="muted" style="font-size:14px">${lines.map(esc).join('<br>')}</div>`;
    $('a-rebuy').hidden = game.players[0].stack > 0 || !!game.sng;
    $('a-next').hidden = game.players[0].stack <= 0;
    updateInfo();
    if (game.sng) { const alive = game.players.filter(p => p.stack > 0); if (game.players[0].stack <= 0) endTournament(alive.length + 1, true); else if (alive.length === 1) endTournament(1, true); }
    // save hand
    if (curHand) {
      curHand.net = Math.round(net / bb * 100) / 100;
      curHand.board = game.board.slice();
      curHand.sd = !!res.showdown && !game.players[0].folded;
      curHand.won = net > 0;
      PK.store.add(curHand);
      // hand summary in coach
      const goods = curHand.decisions.filter(d => d.g === 'good').length;
      const sum = document.createElement('div'); sum.className = 'handsum';
      sum.innerHTML = `<b>Shrnutí handu:</b> ${curHand.decisions.length} rozhodnutí, ${goods} správně. Výsledek ${nf(curHand.net)} bb.${curHand.decisions.some(d => d.g === 'bad') ? ' Projdi si karty s červeným hodnocením níže.' : ''}`;
      $('coach-list').prepend(sum);
      curHand = null;
    }
    render();
  }
  function showRebuy() { $('handover').hidden = false; $('acts').hidden = true; $('waiting').hidden = true; $('result-text').textContent = 'Došly ti žetony.'; $('a-rebuy').hidden = false; $('a-next').hidden = true; }
  $('a-next').addEventListener('click', startHand);
  $('a-again').addEventListener('click', () => { $('a-again').hidden = true; newGame(); });
  $('a-rebuy').addEventListener('click', () => { game.players[0].stack = game.cfg.bb * game.cfg.stackBB; game.players[0].buyins++; $('a-rebuy').hidden = true; $('a-next').hidden = false; render(); startHand(); });
  $('opt-hide').addEventListener('change', e => { if (!game) return; game.cfg.hideTypes = e.target.checked; S.hide = e.target.checked; saveS(); render(); });
  $('opt-hintfirst').checked = !!S.hintFirst;
  $('opt-hintfirst').addEventListener('change', e => { S.hintFirst = e.target.checked; saveS(); });
  window.addEventListener('resize', () => render());

  // ---------- views ----------
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => showView(t.dataset.view)));
  function showView(v) {
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.view === v));
    ['table', 'drill', 'review', 'stats', 'rules'].forEach(x => $('v-' + x).hidden = x !== v);
    if (v === 'stats') renderStats();
    if (v === 'drill' && PK.drill) PK.drill.show();
    if (v === 'review' && PK.review) PK.review.show();
    if (v === 'rules') renderRules();
    if (location.hash.slice(1) !== v) history.replaceState(null, '', v === 'table' ? location.pathname + location.search : '#' + v);
  }

  // ---------- statistics ----------
  const score = d => d.g === 'good' ? 1 : d.g === 'ok' ? .5 : 0;
  const AGG = new Set(['raise', 'allin']);
  function group(ds, key) {
    const m = new Map();
    for (const d of ds) { const k = key(d); if (k == null) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(d); }
    return [...m.entries()].map(([k, a]) => ({ k, n: a.length, acc: a.reduce((s, d) => s + score(d), 0) / a.length, loss: a.reduce((s, d) => s + (d.l || 0), 0) }));
  }
  const accColor = a => a >= .8 ? 'var(--good)' : a >= .6 ? 'var(--ok)' : 'var(--bad)';
  function bars(rows, label = r => r.k) {
    if (!rows.length) return '<p class="muted">Zatím málo dat.</p>';
    return '<div class="bars">' + rows.map(r => `<div class="brow"><span>${esc(label(r))} <span class="muted">(${r.n})</span></span><div class="bar"><i style="width:${Math.round(r.acc * 100)}%;background:${accColor(r.acc)}"></i></div><span class="v">${pc(r.acc)}</span></div>`).join('') + '</div>';
  }
  function renderStats() {
    const src = S.statSrc || 'all', per = S.statPer || 'all';
    const since = per === 'today' ? new Date(new Date().toDateString()).getTime() : per === '7d' ? Date.now() - 7 * 864e5 : per === '30d' ? Date.now() - 30 * 864e5 : 0;
    const all = PK.store.hands.filter(h => h.t >= since);
    const hands = all.filter(h => (h.kind || 'hand') === 'hand');
    const ds = all.filter(h => src === 'all' || (h.kind || 'hand') === src).flatMap(h => (h.decisions || []).map(d => Object.assign({ hpos: h.pos }, d)));
    const el = $('stats');
    const filt = `<div class="row filt"><label>Zdroj <select id="st-src"><option value="all">hra i drill</option><option value="hand">jen hra u stolu</option><option value="drill">jen drill</option></select></label>
      <label>Období <select id="st-per"><option value="all">vše</option><option value="today">dnes</option><option value="7d">7 dní</option><option value="30d">30 dní</option></select></label></div>`;
    const bindFilt = () => { $('st-src').value = src; $('st-per').value = per; $('st-src').addEventListener('change', e => { S.statSrc = e.target.value; saveS(); renderStats(); }); $('st-per').addEventListener('change', e => { S.statPer = e.target.value; saveS(); renderStats(); }); };
    if (!ds.length) { el.innerHTML = `<h2>Moje statistiky</h2>${filt}<p class="muted">Pro tento výběr tu zatím nic není. Odehraj pár handů nebo drill – každé tvoje rozhodnutí se uloží i s hodnocením a tady uvidíš, co ti jde a co ne.</p>${dataTools()}`; bindFilt(); bindDataTools(); return; }
    const acc = ds.reduce((s, d) => s + score(d), 0) / ds.length;
    const net = hands.reduce((s, h) => s + (h.net || 0), 0);
    const bad = ds.filter(d => d.g === 'bad').length;
    const post = ds.filter(d => d.s !== 'preflop' && d.l != null);
    const avgLoss = post.length ? post.reduce((s, d) => s + d.l, 0) / post.length : 0;
    const last50 = ds.slice(-50), accLast = last50.reduce((s, d) => s + score(d), 0) / last50.length;
    // tendencies
    const tend = [
      { t: 'Foldnul jsi, i když bylo lepší hrát dál', n: ds.filter(d => d.g === 'bad' && d.a === 'fold' && d.b !== 'fold').length, tip: 'Hlídej pot odds: když je tvoje equity vyšší než potřebné procento, dorovnej.' },
      { t: 'Dorovnal jsi, kde byl lepší fold', n: ds.filter(d => d.g === 'bad' && d.a === 'call' && d.b === 'fold').length, tip: 'Než dorovnáš, odhadni rozsah soupeře – po jeho sázce bývá silnější, než se zdá.' },
      { t: 'Hrál jsi pasivně, kde měla být sázka/raise', n: ds.filter(d => d.g === 'bad' && (d.a === 'call' || d.a === 'check') && AGG.has(d.b)).length, tip: 'Se silnými handy sázej pro hodnotu, s drawy zkus semi-blaf.' },
      { t: 'Sázel/raisoval jsi, kde byl lepší check/call/fold', n: ds.filter(d => d.g === 'bad' && AGG.has(d.a) && !AGG.has(d.b)).length, tip: 'Blafuj hlavně proti hráčům, kteří umí foldnout, a se střední silou kontroluj pot.' },
      { t: 'Správná akce, ale špatná velikost sázky', n: ds.filter(d => d.g !== 'good' && d.a === d.b && AGG.has(d.a)).length, tip: 'Preflop otevírej 2–3 bb, 3-bet 3× v pozici / 4× mimo pozici, po flopu 33–75 % potu.' }
    ].sort((a, b) => b.n - a.n);
    const spots = group(ds, d => d.k).sort((a, b) => a.acc - b.acc);
    const leaks = spots.filter(r => r.n >= 4 && r.acc < .7).slice(0, 4);
    const strong = spots.filter(r => r.n >= 4 && r.acc >= .8).sort((a, b) => b.acc - a.acc).slice(0, 4);
    const byStreet = ['preflop', 'flop', 'turn', 'river'].map(s => group(ds.filter(d => d.s === s), () => PK.STREET_CS[s])[0]).filter(Boolean);
    const byPos = group(ds, d => d.pos).sort((a, b) => ['UTG', 'UTG1', 'MP', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'].indexOf(a.k) - ['UTG', 'UTG1', 'MP', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'].indexOf(b.k));
    const byVs = group(ds.filter(d => d.vs && d.vs !== '?'), d => PK.TYPES[d.vs] ? PK.TYPES[d.vs].long : d.vs).sort((a, b) => b.n - a.n);
    const byClass = group(ds.filter(d => d.hc), d => C.CLS_CS[d.hc]).sort((a, b) => a.acc - b.acc);
    const resByPos = (() => { const m = {}; hands.forEach(h => { m[h.pos] = m[h.pos] || { k: h.pos, n: 0, net: 0 }; m[h.pos].n++; m[h.pos].net += h.net || 0; }); return Object.values(m); })();
    const mistakes = ds.filter(d => d.g === 'bad').slice(-12).reverse();
    const cardsMini = arr => (arr || []).map(c => cardHTML(c, 'xs')).join('');
    el.innerHTML = `
      <h2>${ds.length < 80 ? `Zatím ${pc(acc)} správných rozhodnutí z ${ds.length}` : accLast >= acc ? `Zlepšuješ se: ${pc(accLast)} správně v posledních 50 rozhodnutích` : `Posledních 50 rozhodnutí (${pc(accLast)}) je pod tvým průměrem ${pc(acc)}`}</h2>
      ${filt}
      <div class="kpis">
        <div class="kpi"><b>${hands.length}</b><span>odehraných handů</span></div>
        <div class="kpi"><b>${ds.length}</b><span>tvých rozhodnutí</span></div>
        <div class="kpi"><b style="color:${accColor(acc)}">${pc(acc)}</b><span>přesnost celkem (nepřesnost = ½)</span></div>
        <div class="kpi"><b>${bad}</b><span>chyb</span></div>
        <div class="kpi"><b>${nf(avgLoss, 2)}</b><span>prům. EV ztráta po flopu (bb/rozhodnutí)</span></div>
        <div class="kpi"><b style="color:${net >= 0 ? 'var(--good)' : 'var(--bad)'}">${nf(net / Math.max(1, hands.length) * 100)}</b><span>výsledek bb/100 handů (${nf(net)} bb)</span></div>
      </div>
      <div class="card2"><h3>Vývoj přesnosti</h3><svg id="trend" width="100%" height="180" role="img" aria-label="Vývoj přesnosti po blocích 20 rozhodnutí"></svg></div>
      <div class="cols">
        <div class="card2"><h3>Na čem zapracovat</h3>${leaks.length ? leaks.map(r => `<div class="leak"><b>${esc(r.k)}</b> – přesnost ${pc(r.acc)} z ${r.n} rozhodnutí${r.loss > 0 ? `, ztráta ~${nf(r.loss)} bb` : ''}.</div>`).join('') : '<p class="muted">Žádná situace zatím nemá přesnost pod 70 % (počítám od 4 rozhodnutí).</p>'}
          <h3 style="margin-top:14px">Typické chyby</h3>${tend.filter(t => t.n).map(t => `<div class="leak"><b>${t.n}×</b> ${esc(t.t)}<div class="muted" style="font-size:13.5px">${esc(t.tip)}</div></div>`).join('') || '<p class="muted">Zatím žádný opakovaný vzorec.</p>'}</div>
        <div class="card2"><h3>Co ti jde</h3>${strong.length ? strong.map(r => `<div class="strong"><b>${esc(r.k)}</b> – přesnost ${pc(r.acc)} z ${r.n} rozhodnutí.</div>`).join('') : '<p class="muted">Až budeš mít aspoň 4 rozhodnutí v jedné situaci s přesností nad 80 %, objeví se tady.</p>'}</div>
      </div>
      <div class="cols">
        <div class="card2"><h3>Přesnost podle situace</h3>${bars(spots.slice().sort((a, b) => b.n - a.n))}</div>
        <div class="card2"><h3>Podle ulice</h3>${bars(byStreet)}<h3 style="margin-top:14px">Podle síly tvé ruky (po flopu)</h3>${bars(byClass)}</div>
        <div class="card2"><h3>Podle pozice</h3>${bars(byPos, r => PK.POS_CS[r.k] || r.k)}
          <h3 style="margin-top:14px">Výsledek podle pozice</h3><div class="bars">${resByPos.map(r => `<div class="brow"><span>${esc(r.k)} <span class="muted">(${r.n})</span></span><div class="bar"><i style="width:${Math.min(100, Math.abs(r.net) / Math.max(...resByPos.map(x => Math.abs(x.net)), 1) * 100)}%;background:${r.net >= 0 ? 'var(--good)' : 'var(--bad)'}"></i></div><span class="v">${nf(r.net)} bb</span></div>`).join('')}</div></div>
        <div class="card2"><h3>Proti typům soupeřů</h3>${bars(byVs)}<p class="muted" style="font-size:13px">Počítá se jen u her s viditelnými typy.</p></div>
      </div>
      <div class="card2"><h3>Poslední chyby</h3>${mistakes.length ? mistakes.map(d => `<div class="mist"><span class="cs">${cardsMini(d.cards)}</span><b>${esc(d.cls || '')}</b><span class="muted">${esc(PK.STREET_CS[d.s])} · ${esc(d.pos)}</span><span class="cs">${cardsMini(d.board)}</span><span>Hrál jsi <b>${esc(d.al || d.a)}</b>, lepší bylo <b>${esc(d.bl || d.b)}</b>${d.l ? ` (−${nf(d.l)} bb)` : ''}</span></div>`).join('') : '<p class="muted">Žádné chyby. Skvělé!</p>'}</div>
      ${handHistory(hands)}
      ${dataTools()}`;
    drawTrend(ds);
    bindFilt(); bindDataTools();
    el.querySelectorAll('.hh-row').forEach(r => r.addEventListener('click', () => r.nextElementSibling.hidden = !r.nextElementSibling.hidden));
  }
  function handHistory(hands) {
    const last = hands.slice(-40).reverse();
    if (!last.length) return '';
    const GC = { good: 'Správně', ok: 'Nepřesnost', bad: 'Chyba' };
    return `<div class="card2"><h3>Historie handů</h3><p class="muted" style="font-size:13px">Klikni na hand pro rozbor rozhodnutí.</p>${last.map(h => `
      <div class="hh-row" role="button" tabindex="0"><span class="cs">${(h.cards || []).map(c => cardHTML(c, 'xs')).join('')}</span><span class="muted">${new Date(h.t).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</span><b>${esc(h.pos || '')}</b><span class="cs">${(h.board || []).map(c => cardHTML(c, 'xs')).join('')}</span><span>${(h.decisions || []).map(d => `<span class="dot ${d.g}" title="${GC[d.g] || ''}"></span>`).join('')}</span><b style="margin-left:auto;color:${(h.net || 0) >= 0 ? 'var(--good)' : 'var(--bad)'}">${(h.net || 0) > 0 ? '+' : ''}${nf(h.net || 0)} bb</b></div>
      <div class="hh-det" hidden>${(h.decisions || []).map(d => `<div class="hh-dec"><span class="badge ${d.g}">${GC[d.g] || ''}</span> <b>${esc(PK.STREET_CS[d.s] || d.s)}</b> · hrál jsi <b>${esc(d.al || d.a)}</b>, optimální <b>${esc(d.bl || d.b)}</b>${d.l ? ` (−${nf(d.l)} bb)` : ''}${d.lines ? `<ul>${d.lines.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}${d.spot && d.spot.hist ? `<details><summary>Průběh</summary><div class="muted" style="font-size:13px">${d.spot.hist.map(esc).join('<br>')}</div></details>` : ''}</div>`).join('') || '<p class="muted">V tomto handu jsi nerozhodoval (např. walk na BB).</p>'}</div>`).join('')}</div>`;
  }
  function dataTools() {
    return `<div class="card2"><h3>Tvoje data</h3><p class="muted" style="font-size:14px">${esc(PK.store.status)}. ${PK.store.mode === 'cloud' ? 'Data jsou soukromá, vidíš je jen ty po přihlášení na libovolném zařízení.' : PK.store.mode === 'guest' ? 'Hraješ jako host: nic se neukládá, po obnovení stránky statistiky zmizí. Export ti je ale před odchodem zkopíruje.' : ''} Export ti zkopíruje celou historii jako JSON (hodí se pro přenos do verze 2.1). Import přidá handy ze souboru nebo vloženého textu, duplicity přeskočí.</p>
      <div class="row"><button class="btn ghost" id="st-copy">Exportovat (zkopírovat JSON)</button><label class="btn ghost" style="display:inline-flex;align-items:center">Importovat ze souboru<input type="file" id="st-file" accept=".json,application/json" hidden></label><button class="btn ghost" id="st-paste">Vložit JSON</button><button class="btn danger" id="st-reset">Smazat všechna data</button></div>
      <textarea id="st-json" rows="4" placeholder="Sem vlož exportovaná data a klikni znovu na Vložit JSON" hidden></textarea>
      <p class="muted" id="st-msg" aria-live="polite"></p></div>`;
  }
  async function importJSON(txt) {
    let arr; try { arr = JSON.parse(txt); } catch (e) { $('st-msg').textContent = 'Tohle není platný JSON.'; return; }
    if (arr && arr.hands) arr = arr.hands;
    if (!Array.isArray(arr)) { $('st-msg').textContent = 'Čekal jsem seznam handů.'; return; }
    const have = new Set(PK.store.hands.map(h => h.id));
    const add = arr.filter(h => h && h.id && typeof h.t === 'number' && Array.isArray(h.decisions) && !have.has(h.id));
    $('st-msg').textContent = `Importuji ${add.length} handů…`;
    for (const h of add) await PK.store.add(Object.assign({ kind: 'hand' }, h));
    $('st-msg').textContent = `Hotovo: přidáno ${add.length}, přeskočeno ${arr.length - add.length} (už uložené nebo neplatné).`;
    renderStats();
  }
  function bindDataTools() {
    $('st-copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(JSON.stringify({ app: 'nlhe-trainer', v: 2, hands: PK.store.hands, reviews: PK.store.reviews })); $('st-msg').textContent = `Zkopírováno ${PK.store.hands.length} záznamů.`; } catch (e) { $('st-json').hidden = false; $('st-json').value = JSON.stringify({ app: 'nlhe-trainer', v: 2, hands: PK.store.hands }); $('st-json').select(); $('st-msg').textContent = 'Schránka není dostupná – data jsou v poli výše, zkopíruj je ručně.'; } });
    $('st-file').addEventListener('change', async e => { const f = e.target.files[0]; if (f) importJSON(await f.text()); });
    $('st-paste').addEventListener('click', () => { const t = $('st-json'); if (t.hidden || !t.value.trim()) { t.hidden = false; t.focus(); return; } importJSON(t.value); });
    $('st-reset').addEventListener('click', () => confirmBox('Opravdu smazat všechny uložené handy, drilly a opakování? Nejde to vrátit.', async () => { await PK.store.clear(); renderStats(); }));
  }
  function drawTrend(ds) {
    const svg = $('trend'); if (!svg) return;
    const draw = () => {
      const W = svg.clientWidth || 600, H = 180, pad = 30;
      const chunk = 20, pts = [];
      for (let i = 0; i < ds.length; i += chunk) { const a = ds.slice(i, i + chunk); if (a.length >= 5) pts.push(a.reduce((s, d) => s + score(d), 0) / a.length); }
      if (pts.length < 2) { svg.innerHTML = `<text x="10" y="90">Graf se ukáže po ${chunk * 2} rozhodnutích.</text>`; return; }
      const x = i => pad + i * (W - pad - 10) / (pts.length - 1), y = v => 10 + (1 - v) * (H - 40);
      let g = [0, .5, 1].map(v => `<line x1="${pad}" x2="${W - 10}" y1="${y(v)}" y2="${y(v)}" stroke="#24382e"/><text x="0" y="${y(v) + 4}">${v * 100} %</text>`).join('');
      g += `<polyline fill="none" stroke="#f0c35a" stroke-width="2.5" points="${pts.map((v, i) => x(i) + ',' + y(v)).join(' ')}"/>`;
      g += pts.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="3.5" fill="#f0c35a"><title>Blok ${i + 1}: ${pc(v)}</title></circle>`).join('');
      g += `<text x="${pad}" y="${H - 4}">starší</text><text x="${W - 60}" y="${H - 4}">nejnovější</text>`;
      svg.innerHTML = g;
    };
    draw();
    const ro = new ResizeObserver(draw); ro.observe(svg);
  }
  function confirmBox(text, yes) {
    $('confirm-text').textContent = text; $('confirm').hidden = false;
    const close = () => { $('confirm').hidden = true; $('confirm-yes').onclick = null; };
    $('confirm-no').onclick = close;
    $('confirm-yes').onclick = () => { close(); yes(); };
  }
  let prefsApplied = false;
  PK.store.on(() => {
    if (!$('v-stats').hidden) renderStats();
    $('sync-state').textContent = PK.store.mode === 'cloud' ? 'ukládá se k účtu' : PK.store.mode === 'guest' ? 'host, neukládá se' : 'ukládá se v prohlížeči';
    $('acct').textContent = PK.store.status;
    $('acct').classList.toggle('cloud', PK.store.mode === 'cloud');
    const due = PK.review ? PK.review.dueCount() : 0;
    $('tab-review').textContent = due ? `Opakování (${due})` : 'Opakování';
    if (!prefsApplied && PK.store.mode === 'cloud' && PK.store.prefs && !localHadPrefs) { prefsApplied = true; Object.assign(S, PK.store.prefs); if (!game && S.seats && S.seats.length) { $('setup').hidden = true; newGame(); } }
  });

  // ---------- rules ----------
  function renderRules() {
    const P = PK.parseCard;
    const ex = s => s.split(' ').map(x => cardHTML(P(x), 'xs')).join('');
    const ranks = [
      ['Královská postupka v barvě', 'A K Q J 10 v jedné barvě', 'As Ks Qs Js Ts', '0,0032 %'],
      ['Postupka v barvě', 'pět po sobě jdoucích v jedné barvě', '9h 8h 7h 6h 5h', '0,028 %'],
      ['Poker (čtveřice)', 'čtyři stejné hodnoty', 'Qs Qh Qd Qc 7s', '0,17 %'],
      ['Full house', 'trojice + pár', 'Js Jh Jd 4c 4s', '2,6 %'],
      ['Barva (flush)', 'pět karet stejné barvy', 'Ad Jd 8d 6d 2d', '3,0 %'],
      ['Postupka', 'pět po sobě jdoucích (A-2-3-4-5 je nejnižší)', 'Tc 9d 8s 7h 6c', '4,6 %'],
      ['Trojice', 'tři stejné hodnoty', '7s 7h 7d Kc 2s', '4,8 %'],
      ['Dva páry', 'dva různé páry', 'As Ad 9c 9h 5s', '23,5 %'],
      ['Pár', 'dvě stejné hodnoty', 'Ks Kh Qd 8c 3s', '43,8 %'],
      ['Vysoká karta', 'nic z výše uvedeného', 'Ah Jd 8c 5s 3h', '17,4 %']
    ];
    $('rules').innerHTML = `
      <h2>Pravidla No-Limit Texas Hold'em</h2>
      <div class="cols">
        <div class="card2"><h3>Pořadí handů</h3><p class="muted" style="font-size:13.5px">Poslední sloupec je pravděpodobnost, že nejlepších 5 ze 7 karet (2 tvoje + 5 na stole) bude právě tato kombinace.</p>
          ${ranks.map((r, i) => `<div class="rank"><b>${i + 1}</b><div><b>${r[0]}</b><div class="muted" style="font-size:13px">${r[1]}</div></div><div class="ex">${ex(r[2])}</div><span class="muted">${r[3]}</span></div>`).join('')}
        </div>
        <div class="card2 rules"><h3>Průběh handu</h3><ol>
          <li><b>Blindy:</b> hráč vlevo od dealera (D) dává small blind, další big blind. Heads-up (2 hráči) dává dealer small blind a preflop hraje první, po flopu poslední.</li>
          <li><b>Preflop:</b> každý dostane 2 karty, první hraje hráč vlevo od big blindu. Big blind má na konci „opci“ – může i raisovat, když ostatní jen dorovnali.</li>
          <li><b>Flop</b> (3 karty), <b>turn</b> (1), <b>river</b> (1): po každém rozdání sázkové kolo, začíná první aktivní hráč vlevo od dealera.</li>
          <li><b>Showdown:</b> zbylí hráči ukážou karty, vyhrává nejlepších 5 karet ze 7. Při shodě se pot dělí, lichý žeton dostane první vítěz vlevo od dealera.</li>
        </ol>
        <h3>Sázky v No-Limit</h3><ul>
          <li>Minimální bet je big blind. Minimální raise je o stejnou částku jako poslední bet nebo raise (bet 10 → raise aspoň na 20; raise z 10 na 30 → další raise aspoň na 50).</li>
          <li>Maximum je celý stack (all-in), kdykoli.</li>
          <li>All-in menší než plný raise <b>neotevírá</b> sázení hráčům, kteří už jednali – ti mohou jen dorovnat nebo foldnout.</li>
          <li>Hráč all-in hraje jen o část potu, do které přispěl; zbytek tvoří <b>side pot</b> mezi ostatními.</li>
          <li>Nedorovnaná část sázky se vrací sázejícímu.</li>
          <li>Při showdownu po poslední sázce ukazuje první ten, kdo na riveru vsadil nebo raisoval naposled; když se jen checkovalo, ukazuje první hráč vlevo od dealera.</li>
          <li>Velikost sázky se řídí tím, co hráč <b>řekne</b>; když jen hodí žetony, platí jeden větší žeton bez slova jako call.</li>
        </ul>
        <p class="muted" style="font-size:13px">Trenažér hraje podle oficiálních pravidel Poker TDA (min. raise, neúplný all-in, side poty, heads-up blindy, lichý žeton). Zjednodušení: když hráč vypadne, button se posune na dalšího hráče ve hře (TDA používá „dead button“) – na trénink rozhodnutí to vliv nemá.</p></div>
      </div>
      <div class="card2"><h3>Pozice (od nejhorší po nejlepší)</h3><p>${['UTG', 'UTG1', 'MP', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'].map(p => `<b>${esc(PK.POS_CS[p])}</b>`).join(' → ')}. Čím později jednáš, tím víc informací máš, a proto můžeš hrát víc handů. BTN je nejlepší pozice (po flopu jedná poslední), blindy jsou nejhorší (po flopu jednají první).</p></div>
      <h2>Typy hráčů</h2>
      <div class="types">${PK.TYPE_KEYS.map(k => { const T = PK.TYPES[k]; return `<div class="type" style="border-top-color:${T.color}"><h3>${esc(T.long)}</h3><p class="muted" style="font-size:13px">VPIP ~${pc(T.vpip)} · PFR ~${pc(T.pfr)} · 3-bet ~${pc(T.tb)}</p><p>${esc(T.desc)}</p><p><b>Jak na něj:</b> ${esc(T.exploit)}</p></div>`; }).join('')}</div>
      <div class="card2"><h3>Slovníček</h3><ul class="rules">
        <li><b>Equity</b> – tvůj podíl na potu, kdyby se dohrály všechny karty (pravděpodobnost výhry + polovina remíz).</li>
        <li><b>Pot odds</b> – kolik % equity potřebuješ na call: k dorovnání / (pot + k dorovnání). Sázka půl potu → 25 %, pot → 33 %.</li>
        <li><b>Outy</b> – karty, které ti zlepší ruku na pravděpodobně vítěznou. Pravidlo 2 a 4: outy × 4 ≈ % do riveru (z flopu), outy × 2 ≈ % na další kartu.</li>
        <li><b>Implied odds</b> – kolik ještě vyhraješ na dalších ulicích, když trefíš draw.</li>
        <li><b>SPR</b> – poměr efektivního stacku a potu. Nízké SPR = jsi víc zavázaný k potu.</li>
        <li><b>VPIP / PFR</b> – jak často hráč dobrovolně dá peníze preflop / jak často raisuje preflop.</li>
        <li><b>C-bet</b> – sázka na flopu od hráče, který preflop raisoval. <b>3-bet</b> – re-raise proti raisu. <b>Limp</b> – jen dorovnání big blindu.</li>
        <li><b>Blocker</b> – karta v tvé ruce, která snižuje šanci, že soupeř má určitou kombinaci (např. A♥ na barevném boardu blokuje nut flush).</li>
        <li><b>Fold equity</b> – zisk z toho, že soupeř na tvou sázku složí. Blaf o velikosti B do potu P se vyplatí, když soupeř složí víc než B/(P+B).</li>
      </ul></div>`;
  }

  // ---------- drawer (solver) ----------
  function openDrawer(on) {
    $('drawer').classList.toggle('open', on); $('scrim').hidden = !on; $('btn-solver').setAttribute('aria-expanded', on); $('drawer').setAttribute('aria-hidden', !on);
    if (on) { renderOdds(); renderCharts(); renderSpot(); }
  }
  $('btn-solver').addEventListener('click', () => openDrawer(!$('drawer').classList.contains('open')));
  $('drawer-close').addEventListener('click', () => openDrawer(false));
  $('scrim').addEventListener('click', () => openDrawer(false));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') openDrawer(false); });
  document.querySelectorAll('.dtab').forEach(t => t.addEventListener('click', () => {
    document.querySelectorAll('.dtab').forEach(x => x.classList.toggle('on', x === t));
    ['eq', 'odds', 'charts', 'spot'].forEach(d => $('d-' + d).hidden = d !== t.dataset.d);
  }));

  // equity calculator
  const EQ = { hero: [null, null], board: [null, null, null, null, null], opps: [{ text: '', cards: [null, null] }], active: null };
  function usedCards() { const u = new Set(); [...EQ.hero, ...EQ.board, ...EQ.opps.flatMap(o => o.cards)].forEach(c => c != null && u.add(c)); return u; }
  function slotHTML(group, i, c) { const a = EQ.active && EQ.active[0] === group && EQ.active[1] === i ? ' active' : ''; return c == null ? `<div class="card empty sm${a}" data-g="${group}" data-i="${i}" role="button" tabindex="0" aria-label="Vybrat kartu"></div>` : cardHTML(c, 'sm' + a).replace('<div class="card', `<div data-g="${group}" data-i="${i}" role="button" tabindex="0" class="card`); }
  function renderEq() {
    $('eq-hero').innerHTML = EQ.hero.map((c, i) => slotHTML('h', i, c)).join('');
    $('eq-board').innerHTML = EQ.board.map((c, i) => slotHTML('b', i, c)).join('');
    $('eq-opps').innerHTML = EQ.opps.map((o, k) => `<div class="opp"><div class="row"><b>Soupeř ${k + 1}</b>${EQ.opps.length > 1 ? `<button class="btn ghost" data-rm="${k}" style="min-height:34px;padding:4px 10px">Odebrat</button>` : ''}</div>
      <div class="row"><div class="slots">${o.cards.map((c, i) => slotHTML('o' + k, i, c)).join('')}</div><span class="muted">nebo rozsah:</span><input type="text" data-rng="${k}" value="${esc(o.text)}" placeholder="např. top 15 %, nebo 77+, AJs+, KQo" aria-label="Rozsah soupeře ${k + 1}"></div></div>`).join('');
    const u = usedCards();
    if (EQ.active) {
      $('picker').hidden = false;
      let h = '';
      for (let s = 0; s < 4; s++) for (let r = 14; r >= 2; r--) { const c = ((r - 2) << 2) | s; const su = PK.SUITS[s]; h += `<button type="button" class="c-${su}" data-pick="${c}" ${u.has(c) ? 'disabled' : ''}>${PK.RANKS[r - 2].replace('T', '10')}${PK.SUIT_SYM[su]}</button>`; }
      $('picker').innerHTML = h;
    } else $('picker').hidden = true;
  }
  function setSlot(g, i, c) { if (g === 'h') EQ.hero[i] = c; else if (g === 'b') EQ.board[i] = c; else EQ.opps[+g.slice(1)].cards[i] = c; }
  function getSlot(g, i) { return g === 'h' ? EQ.hero[i] : g === 'b' ? EQ.board[i] : EQ.opps[+g.slice(1)].cards[i]; }
  $('d-eq').addEventListener('click', e => {
    const s = e.target.closest('[data-g]');
    if (s) { const g = s.dataset.g, i = +s.dataset.i; if (getSlot(g, i) != null) setSlot(g, i, null); EQ.active = [g, i]; renderEq(); return; }
    const p = e.target.closest('[data-pick]');
    if (p && EQ.active) {
      setSlot(EQ.active[0], EQ.active[1], +p.dataset.pick);
      // advance to next empty slot in the same group
      const [g, i] = EQ.active; const len = g === 'b' ? 5 : 2;
      EQ.active = i + 1 < len ? [g, i + 1] : null;
      if (g === 'b' && i + 1 < len && getSlot(g, i + 1) != null) EQ.active = null;
      renderEq(); return;
    }
    const rm = e.target.closest('[data-rm]'); if (rm) { EQ.opps.splice(+rm.dataset.rm, 1); renderEq(); }
  });
  $('d-eq').addEventListener('input', e => { const k = e.target.dataset.rng; if (k != null) EQ.opps[+k].text = e.target.value; });
  $('eq-addopp').addEventListener('click', () => { if (EQ.opps.length < 8) EQ.opps.push({ text: '', cards: [null, null] }); renderEq(); });
  $('eq-clear').addEventListener('click', () => { EQ.hero = [null, null]; EQ.board = [null, null, null, null, null]; EQ.opps = [{ text: '', cards: [null, null] }]; EQ.active = null; $('eq-out').innerHTML = ''; renderEq(); });
  $('eq-fromhand').addEventListener('click', () => {
    if (!game || !game.players[0].cards) return;
    EQ.hero = game.players[0].cards.slice();
    EQ.board = [0, 1, 2, 3, 4].map(i => game.board[i] ?? null);
    const opps = game.players.filter(p => !p.isHero && game.inHand(p));
    const A = curA;
    EQ.opps = opps.map(p => ({ text: A && A.street === 'preflop' ? '' : '', cards: [null, null], seat: p.seat }));
    if (!EQ.opps.length) EQ.opps = [{ text: '', cards: [null, null] }];
    EQ.active = null; renderEq();
    $('eq-out').innerHTML = '<p class="muted">Soupeři mají náhodný rozsah. Napiš jim rozsah (např. „top 20 %“), nebo se podívej do záložky Aktuální spot na odhad trenéra.</p>';
  });
  function rangeFor(txt) {
    const t = (txt || '').trim().toLowerCase();
    if (!t) return null;
    const m = t.match(/(\d+(?:[.,]\d+)?)\s*%/);
    if (m) return PK.topSet(parseFloat(m[1].replace(',', '.')) / 100);
    return PK.parseRange(txt);
  }
  $('eq-run').addEventListener('click', () => {
    const hero = EQ.hero; const board = EQ.board.filter(c => c != null);
    if (hero.some(c => c == null)) { $('eq-out').innerHTML = '<p class="muted">Vyber obě tvoje karty.</p>'; return; }
    if (board.length && board.length < 3) { $('eq-out').innerHTML = '<p class="muted">Board má mít 0, 3, 4 nebo 5 karet.</p>'; return; }
    const opps = []; const descs = [];
    for (const o of EQ.opps) {
      if (o.cards.every(c => c != null)) { opps.push({ cards: o.cards.slice() }); descs.push(o.cards.map(C.cardTxt).join(' ')); }
      else {
        let set; try { set = rangeFor(o.text); } catch (e) { set = null; }
        if (set && set.size) { opps.push(PK.rangeFromClasses(set)); descs.push(`rozsah ${pc(PK.rangePercent(set))} handů`); }
        else { opps.push(PK.randomRange()); descs.push('náhodná ruka'); }
      }
    }
    $('eq-out').innerHTML = '<p class="muted">Počítám…</p>';
    setTimeout(() => {
      let r;
      if (opps.length === 1 && opps[0].cards && board.length >= 3) { const e = PK.exactEquityHU(hero, opps[0].cards, board); r = { equity: e, exact: true }; }
      else r = PK.equity(hero, board, opps, opps.length > 3 ? 8000 : 15000);
      const fair = 1 / (opps.length + 1);
      $('eq-out').innerHTML = `<div class="eqres">
        <div class="line"><b>Ty (${hero.map(C.cardTxt).join(' ')})</b><div class="bar"><i style="width:${r.equity * 100}%"></i></div><b>${nf(r.equity * 100)} %</b></div>
        ${opps.length === 1 ? `<div class="line"><span>Soupeř (${esc(descs[0])})</span><div class="bar"><i style="width:${(1 - r.equity) * 100}%;background:var(--bad)"></i></div><b>${nf((1 - r.equity) * 100)} %</b></div>` : `<div class="muted">Soupeři: ${descs.map(esc).join(' · ')}. Férový podíl by byl ${pc(fair)}.</div>`}
        <div class="muted" style="font-size:13px">${r.exact ? 'Přesný výpočet přes všechny zbývající karty.' : `Monte Carlo, ${r.n.toLocaleString('cs-CZ')} simulací (odchylka ~±1 %). Výhra ${nf(r.win * 100)} %, remíza ${nf(r.tie * 100)} %.`}${board.length ? ' Aktuálně: ' + esc(PK.describe(hero.concat(board))) + '.' : ''}</div></div>`;
    }, 20);
  });

  // pot odds & outs
  function renderOdds() {
    if ($('d-odds').dataset.done) return; $('d-odds').dataset.done = 1;
    let rows = '';
    for (let o = 1; o <= 21; o++) rows += `<tr><td>${o}</td><td>${nf(o / 47 * 100)} %</td><td>${nf(o / 46 * 100)} %</td><td><b>${nf(PK.outsToPct(o, 2) * 100)} %</b></td><td class="muted">${o * 4 > 100 ? '–' : o * 4 + ' %'}</td></tr>`;
    $('d-odds').innerHTML = `
      <div class="card2"><h3>Kalkulačka pot odds</h3>
        <div class="calc"><label>Pot před sázkou soupeře<input type="number" id="po-pot" value="100" min="0"></label><label>Sázka soupeře<input type="number" id="po-bet" value="50" min="0"></label></div>
        <div id="po-out" style="margin-top:10px"></div></div>
      <div class="card2"><h3>Časté drawy (outy)</h3><table><tbody>
        <tr><td>Flush draw</td><td>9</td></tr><tr><td>Oboustranný straight draw (OESD)</td><td>8</td></tr><tr><td>Gutshot</td><td>4</td></tr>
        <tr><td>Flush draw + OESD</td><td>15</td></tr><tr><td>Flush draw + gutshot</td><td>12</td></tr><tr><td>Dvě overcards (na pár)</td><td>6</td></tr>
        <tr><td>Pár → trojice (set)</td><td>2</td></tr><tr><td>Dva páry → full house</td><td>4</td></tr><tr><td>Set → full house/poker na turnu</td><td>7</td></tr></tbody></table>
        <p class="muted" style="font-size:13px">Pocket pár trefí set na flopu v 11,8 % případů (~1 : 7,5). Dva suited karty dotáhnou barvu do riveru v ~6,4 %.</p></div>
      <div class="card2"><h3>Outy → pravděpodobnost</h3><div class="scroll"><table><thead><tr><th>Outy</th><th>Flop → turn</th><th>Turn → river</th><th>Flop → river</th><th>Pravidlo ×4</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
    const upd = () => {
      const P = +$('po-pot').value || 0, B = +$('po-bet').value || 0;
      const need = B / (P + 2 * B || 1), mdf = P / (P + B || 1), bluff = B / (P + B || 1);
      $('po-out').innerHTML = `<div class="calc"><div><div class="big">${nf(need * 100)} %</div><span class="muted">equity potřebná na call</span></div><div><div class="big">${nf(mdf * 100)} %</div><span class="muted">MDF – jak často musíš bránit, aby blaf soupeře nebyl automaticky ziskový</span></div><div><div class="big">${nf(bluff * 100)} %</div><span class="muted">jak často musí soupeř složit, aby tvůj blaf této velikosti byl ziskový</span></div></div>`;
    };
    $('po-pot').addEventListener('input', upd); $('po-bet').addEventListener('input', upd); upd();
  }

  // preflop charts
  function chartOptions() {
    const o = [];
    ['UTG', 'UTG1', 'MP', 'LJ', 'HJ', 'CO', 'BTN', 'SB'].forEach(p => o.push(['rfi:' + p, 'Otevření z ' + PK.POS_CS[p]]));
    o.push(['rfi:HU', 'Otevření heads-up (BTN/SB)']);
    ['raná pozice', 'střední pozice (HJ/CO)', 'pozdní pozice (BTN/SB)'].forEach((l, i) => { o.push(['vs:' + i + ':ip', 'Proti raisu z: ' + l + ' (v pozici)']); o.push(['vs:' + i + ':bb', 'Proti raisu z: ' + l + ' (na BB)']); });
    return o;
  }
  let chartSel = null;
  function renderCharts() {
    const el = $('d-charts');
    if (!chartSel) { const p = game && game.pos ? game.pos[0] : 'BTN'; chartSel = 'rfi:' + (p === 'BB' ? 'BTN' : p); }
    let set = new Set(), call = new Set(), title = '';
    const [kind, a, b] = chartSel.split(':');
    if (kind === 'rfi') { set = PK.RFI[a] || PK.RFI.BTN; title = `Raise ${pc(PK.rangePercent(set))} handů, zbytek fold.`; }
    else { const t = PK.VS[+a]; set = new Set([...t.v3, ...t.b3]); call = new Set([...t.call, ...(b === 'bb' ? t.bb : [])]); title = `3-bet ${pc(PK.rangePercent(set))}, call ${pc(PK.rangePercent(call))}, zbytek fold.`; }
    const me = game && game.players[0].cards ? PK.handClass(game.players[0].cards[0], game.players[0].cards[1]) : null;
    let m = '';
    for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) { const c = PK.matrixClass(i, j); const k = set.has(c) ? 'r' : call.has(c) ? 'c' : ''; m += `<div class="${k}${c === me ? ' me' : ''}" title="${c}: top ${pc(PK.PF_PCT[c])}, equity vs. náhodná ruka ${pc(PK.PF_EQ[c][0])}">${c}</div>`; }
    el.innerHTML = `<label class="muted" style="display:flex;flex-direction:column;gap:6px">Chart<select id="ch-sel">${chartOptions().map(([v, l]) => `<option value="${v}"${v === chartSel ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
      <div class="legend"><span><i style="background:var(--accent)"></i>${kind === 'rfi' ? 'raise' : '3-bet'}</span>${kind === 'vs' ? '<span><i style="background:#2f8f5f"></i>call</span>' : ''}<span><i style="background:#24332c"></i>fold</span>${me ? '<span><i style="background:transparent;outline:2px solid var(--gold)"></i>tvoje ruka ' + esc(me) + '</span>' : ''}</div>
      <p style="margin:0">${esc(title)}</p><div class="matrix">${m}</div>
      <p class="muted" style="font-size:13px">Nad diagonálou suited (s), pod ní offsuit (o), na diagonále páry. Charty jsou zjednodušené z běžných GTO řešení pro 100 bb cash game; při krátkém stacku (pod ~20 bb) se hraje push/fold, což trenér zohledňuje.</p>`;
    $('ch-sel').addEventListener('change', e => { chartSel = e.target.value; renderCharts(); });
  }

  // current spot detail with opponent range heatmaps
  function renderSpot() {
    const el = $('d-spot');
    const A = curA;
    if (!A) { el.innerHTML = '<p class="muted">Až budeš na tahu, uvidíš tady rozbor spotu: odhad rozsahů soupeřů jako matici, složení jejich rozsahu, equity a EV všech možností.</p>'; return; }
    const bb = A.bb;
    let h = `<p><b>${esc(PK.STREET_CS[A.street])}</b> · ${esc(A.pos)} · ${A.cards.map(C.cardTxt).join(' ')} ${A.board.length ? '· board ' + A.board.map(C.cardTxt).join(' ') : ''}</p>
      <div class="nums"><span>Equity <b>${pc(A.eq)}</b></span><span>Pot <b>${C.fbb(A.pot, bb)}</b></span>${A.toCall ? `<span>K dorovnání <b>${C.fbb(A.toCall, bb)}</b></span><span>Pot odds <b>${nf(A.potOdds * 100)} %</b></span>` : ''}</div>
      <details><summary>Ukázat doporučení</summary><p><b>${esc(A.best.label)}</b></p></details>`;
    for (const o of A.opp) {
      const w = {}, cnt = {};
      for (const c of o.range.combos) { const k = PK.handClass(c[0], c[1]); w[k] = (w[k] || 0) + c[2]; cnt[k] = (cnt[k] || 0) + 1; }
      const mx = Math.max(...Object.keys(w).map(k => w[k] / cnt[k]), 0.0001);
      let m = '';
      for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) { const c = PK.matrixClass(i, j); const v = w[c] ? w[c] / cnt[c] / mx : 0; m += `<div style="background:rgba(232,69,60,${(v * 0.95).toFixed(2)});color:${v > .45 ? '#fff' : '#c6d3cc'}" title="${c}: váha ${pc(v)}">${c}</div>`; }
      const mix = o.range.mix;
      h += `<div class="card2"><h3>${esc(o.name)} – ${esc(o.label)}</h3><p class="muted" style="font-size:13px">Preflop: ${esc(o.range.desc)}</p>
        ${A.street !== 'preflop' ? '<div class="bars">' + ['strong', 'top', 'mid', 'draw', 'air'].map(k => `<div class="brow"><span>${esc(C.CLS_CS[k])}</span><div class="bar"><i style="width:${Math.round(mix[k] * 100)}%;background:var(--accent)"></i></div><span class="v">${pc(mix[k])}</span></div>`).join('') + '</div>' : ''}
        <div class="matrix" style="margin-top:8px">${m}</div></div>`;
    }
    h += '<p class="muted" style="font-size:13px">Rozsahy jsou odhad: vychází z typu hráče (nebo jeho HUD statistik, když jsou typy skryté) a z jeho akcí v tomto handu. Equity se počítá simulací Monte Carlo proti těmto rozsahům.</p>';
    el.innerHTML = h;
  }

  PK.ui = { $, esc, nf, pc, cardHTML, showView, toast, chips, matrixHTML: null, getS: () => S, saveS };

  // ---------- boot ----------
  renderEq();
  const boot = () => {
    if (PK.guest) { S = Object.assign({}, DEF); localHadPrefs = true; }
    PK.store.init();
    const hv = location.hash.slice(1);
    if (['stats', 'rules', 'drill', 'review'].includes(hv)) showView(hv);
    if (S.seats && S.seats.length) newGame(); else openSetup();
  };
  if (PK.authReady) PK.authReady.then(boot); else boot();
}
