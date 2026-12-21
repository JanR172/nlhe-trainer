/* Preflop drill (fast chart training) and spaced-repetition review of past mistakes. */
{
  const PK = window.PK, C = PK.coach, U = PK.ui;
  const { $, esc, nf, pc, cardHTML } = U;
  const GC = { good: 'Správně', ok: 'Přijatelné', bad: 'Chyba' };

  // ================= PREFLOP DRILL =================
  const D = { spot: null, answered: false, streak: 0, best: 0, n: 0, good: 0, buf: [], sid: null };
  const SIT_CS = { unopened: 'Nikdo před tebou nevstoupil', limped: 'Před tebou limpovali', open: 'Čelíš raisu', '3bet': 'Tvůj raise dostal 3-bet' };
  function randHand() {
    // prefer hands that are interesting (not pure trash): reject most bottom-40 % hands
    for (; ;) {
      const d = PK.shuffledDeck(); const a = d[0], b = d[1];
      const pct = PK.PF_PCT[PK.handClass(a, b)];
      if (pct < 0.6 || PK.rand() < 0.25) return [a, b];
    }
  }
  const pick = arr => arr[Math.floor(PK.rand() * arr.length)];
  function genSpot(cfg) {
    const n = cfg.n, order = PK.positions(n);
    const sits = cfg.sits.length ? cfg.sits : ['unopened', 'open', '3bet', 'limped'];
    for (let tries = 0; tries < 50; tries++) {
      const sit = pick(sits);
      const cards = randHand();
      const cls = PK.handClass(cards[0], cards[1]);
      const eff = cfg.stack;
      let ctx = null, desc = '', acts = {};
      if (sit === 'unopened') {
        const pos = pick(order.filter(p => p !== 'BB'));
        ctx = { cls, pos, n, eff, situation: 'unopened', limpers: 0, toCall: pos === 'SB' ? 0.5 : 1 };
        desc = `Všichni před tebou složili. Jsi na pozici ${PK.POS_CS[pos]}.`;
        order.slice(0, order.indexOf(pos)).forEach(p => acts[p] = 'fold');
      } else if (sit === 'limped') {
        const hi = order.indexOf(pick(order.slice(1)));
        const pos = order[hi];
        const before = order.slice(0, hi).filter(p => p !== 'SB' && p !== 'BB');
        if (!before.length) continue;
        const k = Math.min(before.length, 1 + Math.floor(PK.rand() * 2));
        const limpers = before.slice(-k);
        before.forEach(p => acts[p] = limpers.includes(p) ? 'limp' : 'fold');
        ctx = { cls, pos, n, eff, situation: 'limped', limpers: k, toCall: pos === 'BB' ? 0 : pos === 'SB' ? 0.5 : 1 };
        desc = `${limpers.join(' a ')} ${k > 1 ? 'limpli' : 'limpnul'} (dorovnal${k > 1 ? 'i' : ''} 1 bb). Jsi na ${PK.POS_CS[pos]}.`;
      } else if (sit === 'open') {
        const hi = 1 + Math.floor(PK.rand() * (order.length - 1));
        const pos = order[hi];
        const openers = order.slice(0, hi).filter(p => p !== 'BB' && (n > 2 || p === 'BTN'));
        if (!openers.length) continue;
        const op = pick(openers);
        const openBB = op === 'SB' ? 3 : 2.5;
        order.slice(0, hi).forEach(p => acts[p] = p === op ? 'raise ' + openBB : 'fold');
        ctx = { cls, pos, n, eff, situation: 'open', openerPos: op, openBB, raiseToBB: openBB, callers: 0, ip: PK.lateness(pos) > PK.lateness(op) && pos !== 'SB' && pos !== 'BB', toCall: openBB - (pos === 'BB' ? 1 : pos === 'SB' ? 0.5 : 0) };
        desc = `${PK.POS_CS[op]} otevřel na ${nf(openBB)} bb, ostatní složili. Jsi na ${PK.POS_CS[pos]}.`;
      } else {
        const opens = order.slice(0, -1).filter(p => p !== 'BB');
        const pos = pick(opens);
        const later = order.slice(order.indexOf(pos) + 1);
        if (!later.length) continue;
        const tb = pick(later);
        const open = pos === 'SB' ? 3 : 2.5;
        const ip3 = tb === 'SB' || tb === 'BB';
        const to = Math.round(open * (ip3 ? 4 : 3) * 2) / 2;
        acts[pos] = 'raise ' + open; acts[tb] = '3-bet ' + to;
        ctx = { cls, pos, n, eff, situation: '3bet', openerPos: tb, raiseToBB: to, ip: PK.lateness(pos) > PK.lateness(tb) || ip3, toCall: to - open };
        desc = `Otevřel jsi z ${PK.POS_CS[pos]} na ${nf(open)} bb a ${PK.POS_CS[tb]} dal 3-bet na ${nf(to)} bb.`;
      }
      ctx.potOdds = ctx.toCall / (ctx.toCall + 1.5 + (ctx.openBB || 0) + (ctx.raiseToBB || 0));
      const adv = PK.preflopAdvise(ctx);
      return { ctx, adv, cards, cls, desc, acts, order };
    }
    return null;
  }
  function gradeDrill(spot, type) {
    const adv = spot.adv, ctx = spot.ctx;
    const canCheck = ctx.toCall === 0;
    let bestType = adv.best === 'check' && !canCheck ? 'fold' : adv.best === 'fold' && canCheck ? 'check' : adv.best;
    if (adv.best === 'raise' && ctx.eff <= 25 && ctx.situation !== 'unopened') bestType = 'allin';
    const A = { street: 'preflop', best: { type: bestType, to: adv.size || 0 }, pre: adv, eff: ctx.eff, bb: 1, legal: { maxTo: ctx.eff }, toCall: 0 };
    return Object.assign(C.grade(A, { type, to: type === 'raise' ? (adv.size || 3) : type === 'allin' ? ctx.eff : 0 }), { bestType });
  }
  const LBL = (t, spot) => ({ fold: 'Fold', check: 'Check', call: 'Call', raise: spot && spot.adv.size ? 'Raise na ' + nf(spot.adv.size) + ' bb' : 'Raise', allin: 'All-in' }[t]);

  function cfgFromUI() {
    const S = U.getS();
    S.drill = S.drill || { n: 6, stack: 100, sits: ['unopened', 'open', '3bet', 'limped'] };
    return S.drill;
  }
  function renderDrill() {
    const cfg = cfgFromUI();
    const el = $('drill');
    const sp = D.spot;
    const acc = D.n ? D.good / D.n : 0;
    el.innerHTML = `
      <div class="drill-head"><h2>Preflop drill</h2><p class="muted">Rychlý trénink rozhodnutí před flopem podle chartů. Každá odpověď se uloží do statistik (zdroj „drill“) a chyby se ti vrátí v Opakování.</p></div>
      <div class="row filt">
        <label>Hráčů <select id="dr-n">${[2, 3, 4, 5, 6, 7, 8, 9].map(k => `<option${k === cfg.n ? ' selected' : ''}>${k}</option>`).join('')}</select></label>
        <label>Stack <select id="dr-stack">${[10, 15, 20, 30, 50, 100, 200].map(k => `<option value="${k}"${k === cfg.stack ? ' selected' : ''}>${k} bb</option>`).join('')}</select></label>
        ${['unopened', 'open', '3bet', 'limped'].map(k => `<label class="chk"><input type="checkbox" data-sit="${k}"${cfg.sits.includes(k) ? ' checked' : ''}> ${{ unopened: 'otevření', open: 'proti raisu', '3bet': 'proti 3-betu', limped: 'proti limpům' }[k]}</label>`).join('')}
      </div>
      <div class="drill-score"><span>Odpovědí <b>${D.n}</b></span><span>Úspěšnost <b style="color:${D.n ? (acc >= .8 ? 'var(--good)' : acc >= .6 ? 'var(--ok)' : 'var(--bad)') : 'inherit'}">${D.n ? pc(acc) : '–'}</b></span><span>Série <b>${D.streak}</b></span><span>Nejdelší série <b>${D.best}</b></span></div>
      ${sp ? `<div class="drill-card">
        <div class="ring">${sp.order.map(p => `<div class="rp${p === sp.ctx.pos ? ' me' : ''}"><b>${esc(PK.POS_SHORT[p] || p)}</b><span>${p === sp.ctx.pos ? 'ty' : esc(sp.acts[p] || (PK.lateness(p) >= 0 && sp.order.indexOf(p) > sp.order.indexOf(sp.ctx.pos) ? 'čeká' : ''))}</span></div>`).join('')}</div>
        <div class="drill-main"><div class="hand">${sp.cards.map(c => cardHTML(c)).join('')}</div>
          <div><p class="sit">${esc(SIT_CS[sp.ctx.situation])}</p><p>${esc(sp.desc)}</p><p class="muted">Efektivní stack ${sp.ctx.eff} bb · ${sp.ctx.n} hráčů</p></div></div>
        <div class="row" id="dr-btns">${(sp.ctx.toCall === 0 ? ['check', 'raise', 'allin'] : ['fold', 'call', 'raise', 'allin']).map(t => `<button class="act ${t === 'fold' ? 'fold' : t === 'raise' || t === 'allin' ? 'raise' : 'call'}" data-a="${t}" ${D.answered ? 'disabled' : ''}>${LBL(t, sp)}</button>`).join('')}</div>
        <div id="dr-fb"></div>
      </div>` : ''}
      <p class="muted" style="font-size:13px">Klávesy: F fold, C call/check, R raise, A all-in, mezerník další.</p>`;
    el.querySelector('#dr-n').addEventListener('change', e => { cfg.n = +e.target.value; U.saveS(); next(); });
    el.querySelector('#dr-stack').addEventListener('change', e => { cfg.stack = +e.target.value; U.saveS(); next(); });
    el.querySelectorAll('[data-sit]').forEach(c => c.addEventListener('change', () => { cfg.sits = [...el.querySelectorAll('[data-sit]:checked')].map(x => x.dataset.sit); U.saveS(); next(); }));
    el.querySelectorAll('#dr-btns [data-a]').forEach(b => b.addEventListener('click', () => answer(b.dataset.a)));
  }
  function next() { D.spot = genSpot(cfgFromUI()); D.answered = false; renderDrill(); }
  function answer(type) {
    if (D.answered || !D.spot) return;
    D.answered = true;
    const sp = D.spot, g = gradeDrill(sp, type);
    D.n++; if (g.grade !== 'bad') { D.good += g.grade === 'good' ? 1 : 0.5; D.streak++; D.best = Math.max(D.best, D.streak); } else D.streak = 0;
    const key = { unopened: 'Preflop: otevření', limped: 'Preflop: proti limperům', open: 'Preflop: proti raisu', '3bet': 'Preflop: proti 3-betu' }[sp.ctx.situation];
    const rec = { s: 'preflop', k: key, pos: sp.ctx.pos, a: type, b: g.bestType, g: g.grade, l: null, cls: sp.cls, cards: sp.cards, board: [], al: LBL(type, sp), bl: LBL(g.bestType, sp), src: 'drill', lines: sp.adv.lines,
      spot: { pot: 1.5, call: sp.ctx.toCall, eff: sp.ctx.eff, hist: [sp.desc], n: sp.ctx.n, best: LBL(g.bestType, sp), opts: (sp.ctx.toCall === 0 ? ['check', 'raise', 'allin'] : ['fold', 'call', 'raise', 'allin']).map(t => ({ l: LBL(t, sp), t, g: gradeDrill(sp, t).grade })) } };
    D.buf.push(rec);
    if (g.grade === 'bad') PK.store.saveReview({ id: 'd' + Date.now().toString(36) + Math.floor(PK.rand() * 1e4), t: Date.now(), due: Date.now(), box: 0, hits: 0, misses: 0, rec });
    if (D.buf.length >= 10) flush();
    renderDrill();
    const set = sp.adv.chart ? sp.adv.chart.set : null, call = sp.adv.chart && sp.adv.chart.call ? sp.adv.chart.call : new Set();
    let m = '';
    if (set) { for (let i = 0; i < 13; i++) for (let j = 0; j < 13; j++) { const c = PK.matrixClass(i, j); m += `<div class="${set.has(c) ? 'r' : call.has(c) ? 'c' : ''}${c === sp.cls ? ' me' : ''}">${c}</div>`; } }
    $('dr-fb').innerHTML = `<div class="dec"><div class="hd"><span class="badge ${g.grade}">${GC[g.grade]}</span><span>Tvůj tah: <b>${esc(LBL(type, sp))}</b> · Optimální: <b>${esc(LBL(g.bestType, sp))}</b></span></div>
      ${g.note ? `<div class="muted">${esc(g.note)}</div>` : ''}<ul>${sp.adv.lines.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
      ${set ? `<details${g.grade === 'bad' ? ' open' : ''}><summary>${esc(sp.adv.chart.name)}</summary><div class="legend"><span><i style="background:var(--accent)"></i>raise / 3-bet</span><span><i style="background:#2f8f5f"></i>call</span><span><i style="background:transparent;outline:2px solid var(--gold)"></i>tvoje ruka</span></div><div class="matrix" style="max-width:520px">${m}</div></details>` : ''}
      <button class="act call" id="dr-next" style="max-width:260px">Další spot</button></div>`;
    $('dr-next').addEventListener('click', next);
    $('dr-next').focus({ preventScroll: true });
  }
  function flush() {
    if (!D.buf.length) return;
    const recs = D.buf.splice(0);
    PK.store.add({ kind: 'drill', id: 'drill-' + Date.now().toString(36) + Math.floor(PK.rand() * 1e4).toString(36), t: Date.now(), decisions: recs });
  }
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
  document.addEventListener('keydown', e => {
    if ($('v-drill').hidden || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    const m = { f: 'fold', c: D.spot && D.spot.ctx.toCall === 0 ? 'check' : 'call', r: 'raise', a: 'allin' }[e.key];
    if (m && !D.answered) { const b = document.querySelector(`#dr-btns [data-a="${m}"]`); if (b) b.click(); }
    if (e.key === ' ' && D.answered) { e.preventDefault(); next(); }
  });
  PK.drill = { show() { if (!D.spot) next(); else renderDrill(); }, flush };

  // ================= SPACED REPETITION =================
  const DAYS = [0, 1, 3, 7, 16, 35];
  const R = { cur: null, answered: false, session: { n: 0, good: 0 } };
  const due = () => Object.values(PK.store.reviews).filter(r => !r.done && r.due <= Date.now()).sort((a, b) => a.due - b.due);
  function renderReview() {
    const el = $('review');
    const list = due();
    const all = Object.values(PK.store.reviews);
    const done = all.filter(r => r.done).length;
    const upcoming = all.filter(r => !r.done && r.due > Date.now()).length;
    if (!R.cur || R.answered === 'next') { R.cur = list[0] || null; R.answered = false; }
    const head = `<div class="drill-head"><h2>${list.length ? `Dnes k zopakování: ${list.length}` : 'Na dnešek máš hotovo'}</h2><p class="muted">Každá tvoje chyba (ze hry i z drillu) se sem uloží. Když ji vyřešíš správně, vrátí se za 1, 3, 7, 16 a 35 dní; když ne, uvidíš ji znovu hned. Po pěti správných odpovědích za sebou je zvládnutá.</p>
      <div class="drill-score"><span>V tomto sezení <b>${R.session.n}</b></span><span>Správně <b>${R.session.good}</b></span><span>Čeká později <b>${upcoming}</b></span><span>Zvládnuto <b>${done}</b></span></div></div>`;
    if (!R.cur) { el.innerHTML = head + `<p class="muted">${all.length ? 'Další spoty se ti ukážou, až přijde jejich čas.' : 'Zatím tu nic není. Hraj u stolu nebo v drillu, chyby se sem doplní samy.'}</p>`; return; }
    const r = R.cur.rec, sp = r.spot || {};
    const opts = sp.opts || [];
    el.innerHTML = head + `<div class="drill-card">
      <div class="drill-main"><div class="hand">${(r.cards || []).map(c => cardHTML(c)).join('')}</div>
        <div><p class="sit">${esc(PK.STREET_CS[r.s] || '')} · ${esc(r.pos || '')} · ${sp.n || ''} hráčů</p>
        ${r.board && r.board.length ? `<div class="hand board-s">${r.board.map(c => cardHTML(c, 'sm')).join('')}</div>` : ''}
        <p class="muted">Pot ${nf(sp.pot || 0)} bb${sp.call ? ` · k dorovnání ${nf(sp.call)} bb` : ''} · efektivní stack ${nf(sp.eff || 0)} bb</p></div></div>
      ${sp.hist ? `<details><summary>Průběh handu</summary><div class="muted" style="font-size:13.5px">${sp.hist.map(esc).join('<br>')}</div></details>` : ''}
      <p><b>Co uděláš?</b></p>
      <div class="optgrid" id="rv-opts">${opts.map((o, i) => `<button class="act ${o.t === 'fold' ? 'fold' : /bet|raise|allin/.test(o.t) ? 'raise' : 'call'}" data-i="${i}" ${R.answered ? 'disabled' : ''}>${esc(o.l)}</button>`).join('')}</div>
      <div id="rv-fb"></div></div>`;
    el.querySelectorAll('#rv-opts [data-i]').forEach(b => b.addEventListener('click', () => answerReview(+b.dataset.i)));
  }
  function answerReview(i) {
    if (R.answered) return;
    R.answered = true;
    const card = R.cur, r = card.rec, sp = r.spot, o = sp.opts[i];
    let ok;
    if (o.g) ok = o.g !== 'bad';
    else { const best = Math.max(...sp.opts.map(x => x.ev)); const loss = best - o.ev; ok = loss <= Math.max(0.35, (sp.pot || 0) * 0.025); }
    R.session.n++; if (ok) R.session.good++;
    const upd = Object.assign({}, card, { last: Date.now() });
    if (ok) { upd.hits = (card.hits || 0) + 1; upd.box = (card.box || 0) + 1; if (upd.box >= DAYS.length) upd.done = true; else upd.due = Date.now() + DAYS[upd.box] * 864e5 - 3600e3; }
    else { upd.misses = (card.misses || 0) + 1; upd.box = 0; upd.due = Date.now() + 10 * 60e3; }
    PK.store.saveReview(upd);
    renderReview();
    const evs = sp.opts.some(x => x.ev != null) ? `<div class="evbars">${sp.opts.map(x => `<div class="evbar ${x.l === sp.best ? 'best' : ''}"><span>${esc(x.l)}</span><span class="muted">${x === o ? '← tvoje volba' : ''}</span><span class="v">${nf(x.ev)} bb</span></div>`).join('')}</div>` : '';
    $('rv-fb').innerHTML = `<div class="dec"><div class="hd"><span class="badge ${ok ? 'good' : 'bad'}">${ok ? 'Správně' : 'Ještě ne'}</span><span>Optimální: <b>${esc(sp.best)}</b>${r.a ? ` · minule jsi hrál <b>${esc(r.al || r.a)}</b>` : ''}</span></div>
      <ul>${(r.lines || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul>${evs}
      <p class="muted" style="font-size:13px">${upd.done ? 'Tenhle spot máš zvládnutý.' : ok ? `Znovu za ${DAYS[upd.box]} ${DAYS[upd.box] === 1 ? 'den' : DAYS[upd.box] < 5 ? 'dny' : 'dní'}.` : 'Vrátí se za pár minut.'}</p>
      <button class="act call" id="rv-next" style="max-width:260px">Další</button></div>`;
    $('rv-next').addEventListener('click', () => { R.answered = 'next'; renderReview(); });
  }
  PK.review = { show: renderReview, dueCount: () => due().length };
}
