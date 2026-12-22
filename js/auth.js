/* Trenažér 2.1: přihlášení (Supabase Auth – e-mail a heslo, odkaz e-mailem, obnova hesla). */
(function () {
  const PK = window.PK;
  const cfg = window.NLHE_CONFIG || {};
  const $ = id => document.getElementById(id);
  let resolveReady;
  PK.authReady = new Promise(r => resolveReady = r);
  const msg = (t, bad) => { const m = $('au-msg'); m.textContent = t; m.className = 'au-msg' + (bad ? ' bad' : ''); };
  const CZ = e => {
    const s = (e && e.message) || String(e);
    if (/Invalid login/i.test(s)) return 'Špatný e-mail nebo heslo.';
    if (/Email not confirmed/i.test(s)) return 'E-mail ještě není potvrzený – klikni na odkaz v e-mailu od Supabase.';
    if (/already registered|already exists/i.test(s)) return 'Tenhle e-mail už má účet – přihlas se.';
    if (/Password should be/i.test(s)) return 'Heslo musí mít aspoň 6 znaků.';
    if (/rate limit|too many/i.test(s)) return 'Moc pokusů za sebou, zkus to za chvíli.';
    return 'Chyba: ' + s;
  };

  function overlay() {
    const d = document.createElement('div');
    d.className = 'modal auth'; d.id = 'auth';
    d.innerHTML = `<form class="sheet small" id="au-form" novalidate>
      <div class="brand"><span class="logo" aria-hidden="true">♠</span><h2>Trenažér No-Limit Hold'em</h2></div>
      <p class="muted" id="au-lead">Přihlas se, ať se tvoje rozhodnutí a statistiky ukládají a máš je na každém zařízení.</p>
      <div class="dtabs" role="tablist"><button type="button" class="dtab on" data-m="in">Přihlásit</button><button type="button" class="dtab" data-m="up">Nový účet</button></div>
      <label class="fld">E-mail<input type="email" id="au-email" autocomplete="email" required></label>
      <label class="fld" id="au-pass-wrap">Heslo<input type="password" id="au-pass" autocomplete="current-password" minlength="6"></label>
      <button class="btn primary" type="submit" id="au-go">Přihlásit</button>
      <div class="row"><button type="button" class="linkbtn" id="au-magic">Poslat přihlašovací odkaz e-mailem</button><button type="button" class="linkbtn" id="au-forgot">Zapomenuté heslo</button></div>
      <p class="au-msg" id="au-msg" aria-live="polite"></p>
      <div class="au-guest"><button type="button" class="btn ghost" id="au-guest">Hrát jako host</button><p class="muted">Bez účtu a bez ukládání. Nic se neposílá na server ani neukládá do prohlížeče, statistiky platí jen do zavření nebo obnovení stránky.</p></div>
    </form>`;
    document.body.appendChild(d);
    let mode = 'in';
    d.querySelectorAll('[data-m]').forEach(b => b.addEventListener('click', () => {
      mode = b.dataset.m; d.querySelectorAll('[data-m]').forEach(x => x.classList.toggle('on', x === b));
      $('au-go').textContent = mode === 'in' ? 'Přihlásit' : 'Vytvořit účet';
      $('au-pass').autocomplete = mode === 'in' ? 'current-password' : 'new-password'; msg('');
    }));
    $('au-form').addEventListener('submit', async e => {
      e.preventDefault();
      if (mode === 'reset') {
        const { error } = await PK.sb.auth.updateUser({ password: $('au-pass').value });
        return error ? msg(CZ(error), true) : (msg('Heslo změněno.'), setTimeout(() => location.hash = '', 400));
      }
      const email = $('au-email').value.trim(), password = $('au-pass').value;
      if (!email || password.length < 6) return msg('Vyplň e-mail a heslo (aspoň 6 znaků).', true);
      $('au-go').disabled = true; msg('Moment…');
      const res = mode === 'in' ? await PK.sb.auth.signInWithPassword({ email, password })
        : await PK.sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
      $('au-go').disabled = false;
      if (res.error) return msg(CZ(res.error), true);
      if (mode === 'up' && !res.data.session) msg('Účet je vytvořený. Potvrď ho kliknutím na odkaz v e-mailu, pak se přihlas.');
    });
    $('au-magic').addEventListener('click', async () => {
      const email = $('au-email').value.trim(); if (!email) return msg('Napiš nejdřív e-mail.', true);
      const { error } = await PK.sb.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin + location.pathname } });
      msg(error ? CZ(error) : 'Poslal jsem ti e-mail s odkazem. Otevři ho na tomhle zařízení.', !!error);
    });
    $('au-forgot').addEventListener('click', async () => {
      const email = $('au-email').value.trim(); if (!email) return msg('Napiš nejdřív e-mail.', true);
      const { error } = await PK.sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
      msg(error ? CZ(error) : 'Poslal jsem ti e-mail s odkazem na nastavení nového hesla.', !!error);
    });
    $('au-guest').addEventListener('click', () => {
      PK.guest = true;
      $('btn-logout').textContent = 'Ukončit hosta';
      signedIn(null);
    });
    d.setMode = m => {
      mode = m;
      if (m === 'reset') { $('au-lead').textContent = 'Nastav si nové heslo.'; $('au-email').closest('label').hidden = true; d.querySelector('.dtabs').hidden = true; $('au-go').textContent = 'Uložit nové heslo'; $('au-pass').autocomplete = 'new-password'; d.querySelector('.row').hidden = true; }
    };
    return d;
  }

  let started = false;
  function signedIn(user) {
    if (started) return; started = true;
    PK.authUser = user;
    const a = $('auth'); if (a) a.hidden = true;
    $('btn-logout').hidden = false;
    resolveReady();
  }

  document.addEventListener('DOMContentLoaded', () => {
    const out = document.createElement('button');
    out.className = 'btn ghost'; out.id = 'btn-logout'; out.hidden = true; out.textContent = 'Odhlásit';
    out.addEventListener('click', async () => { if (PK.guest) return location.reload(); await PK.sb.auth.signOut(); location.reload(); });
    document.querySelector('.topbtns').prepend(out);
    const ov = overlay();
    if (!window.supabase || !cfg.supabaseUrl || /DOPLNIT/.test(cfg.supabaseKey)) { msg('Web ještě není propojený s databází (chybí klíč v js/config.js).', true); return; }
    PK.sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    PK.sb.auth.onAuthStateChange((ev, session) => {
      if (ev === 'PASSWORD_RECOVERY') { ov.hidden = false; ov.setMode('reset'); return; }
      if (session && session.user && !PK.authUser && !PK.guest) signedIn(session.user);
      if (ev === 'SIGNED_OUT') location.reload();
    });
    PK.sb.auth.getSession().then(({ data }) => { if (data.session && !PK.guest) signedIn(data.session.user); });
  });
})();
