/* Trenažér 2.1: ukládání k vlastnímu účtu (Supabase). Stejné rozhraní jako verze 2.0 (PK.store). */
(function (G) {
  const PK = G.PK;
  const LS_HANDS = 'nlhe-web-hands', LS_REV = 'nlhe-web-reviews', LS_PREFS = 'nlhe-trainer-settings-v1';
  const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };

  const store = {
    hands: [], reviews: {}, prefs: null, sb: null, uid: null, name: '', mode: 'local', status: 'Načítám…', listeners: [], queue: [],
    on(fn) { this.listeners.push(fn); },
    emit() { this.listeners.forEach(f => { try { f(); } catch (e) { console.warn(e); } }); },
    setStatus(s) { this.status = s; this.emit(); },
    cacheKey(k) { return k + ':' + (this.uid || 'anon'); },
    async init() {
      if (PK.guest) { this.mode = 'guest'; this.setStatus('Host – nic se neukládá'); return; }
      this.sb = PK.sb; const u = PK.authUser;
      if (!this.sb || !u) { this.setStatus('Nepřihlášeno'); return; }
      this.uid = u.id; this.name = u.email || ''; this.mode = 'cloud';
      // instant start from this device's cache, then sync with the server
      this.hands = lsGet(this.cacheKey(LS_HANDS), []);
      this.reviews = lsGet(this.cacheKey(LS_REV), {});
      this.queue = lsGet(this.cacheKey('nlhe-web-queue'), []);
      this.emit();
      this.setStatus('Načítám tvoje data…');
      try {
        const rows = [];
        for (let from = 0; ; from += 1000) {
          const { data, error } = await this.sb.from('hands').select('data').order('t', { ascending: true }).range(from, from + 999);
          if (error) throw error;
          rows.push(...data.map(r => r.data));
          if (data.length < 1000) break;
        }
        this.hands = rows;
        const rv = await this.sb.from('reviews').select('id,data');
        if (rv.error) throw rv.error;
        this.reviews = {}; rv.data.forEach(r => this.reviews[r.id] = r.data);
        const pf = await this.sb.from('prefs').select('data').maybeSingle();
        if (!pf.error && pf.data) this.prefs = pf.data.data;
        await this.flushQueue();
        this.cache();
        this.setStatus(`Přihlášen: ${this.name}`);
      } catch (e) {
        console.warn(e);
        this.setStatus('Server teď nedostupný – hraješ offline, uložím později');
      }
    },
    cache() {
      if (this.mode === 'guest') return; lsSet(this.cacheKey(LS_HANDS), this.hands.slice(-4000)); lsSet(this.cacheKey(LS_REV), this.reviews); lsSet(this.cacheKey('nlhe-web-queue'), this.queue); },
    async flushQueue() {
      while (this.queue.length) {
        const job = this.queue[0];
        const { error } = await this.run(job);
        if (error) throw error;
        this.queue.shift(); this.cache();
      }
    },
    run(job) {
      if (job.op === 'hand') return this.sb.from('hands').upsert({ id: job.d.id, t: job.d.t, kind: job.d.kind || 'hand', data: job.d });
      if (job.op === 'review') return this.sb.from('reviews').upsert({ id: job.d.id, data: job.d, updated_at: new Date().toISOString() });
      if (job.op === 'prefs') return this.sb.from('prefs').upsert({ user_id: this.uid, data: job.d, updated_at: new Date().toISOString() });
      return Promise.resolve({});
    },
    async push(job) {
      if (this.mode === 'guest' || !this.sb) return;
      this.queue.push(job); this.cache();
      try { await this.flushQueue(); if (/offline|selhalo/.test(this.status)) this.setStatus(`Přihlášen: ${this.name}`); }
      catch (e) { console.warn(e); this.setStatus('Uložení selhalo – zkusím znovu (data máš v zařízení)'); }
    },
    async add(h) { h.kind = h.kind || 'hand'; this.hands.push(h); this.cache(); this.emit(); await this.push({ op: 'hand', d: h }); },
    async saveReview(r) { this.reviews[r.id] = r; this.cache(); this.emit(); await this.push({ op: 'review', d: r }); },
    async savePrefs(p) { this.prefs = p; if (this.mode === 'guest') return; lsSet(LS_PREFS, p); await this.push({ op: 'prefs', d: p }); },
    async clear() {
      this.hands = []; this.reviews = {}; this.queue = []; this.cache(); this.emit();
      if (this.mode === 'guest' || !this.sb) return;
      await this.sb.from('hands').delete().eq('user_id', this.uid);
      await this.sb.from('reviews').delete().eq('user_id', this.uid);
    }
  };
  setInterval(() => { if (store.queue.length && navigator.onLine) store.push({ op: 'noop' }); }, 60000);
  PK.store = store;
})(window);
