/* =========================================================
   LACI TUGAS — ICT & AI in ELT
   Logika frontend (vanilla JS, tanpa framework)
   ========================================================= */
(() => {
  'use strict';

  const API_URL = String((window.APP_CONFIG && window.APP_CONFIG.API_URL) || '').trim();
  const DEMO = !API_URL;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
  const CAT = {
    book: { label: 'Book Chapter', icon: '#i-book' },
    digital: { label: 'Digital Product', icon: '#i-spark' }
  };

  /* ---------------------------------------------------------------
   * UTILITAS
   * ------------------------------------------------------------- */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (id, cls = '') => `<svg class="ico ${cls}"><use href="#i-${id}"/></svg>`;
  function fmtBytes(b) {
    b = Number(b) || 0;
    if (b < 1024) return b + ' B';
    if (b < 1024 * 1024) return (b / 1024).toFixed(0) + ' KB';
    if (b < 1024 * 1024 * 1024) return (b / 1024 / 1024).toFixed(b < 10 * 1024 * 1024 ? 1 : 0).replace('.', ',') + ' MB';
    return (b / 1024 / 1024 / 1024).toFixed(2).replace('.', ',') + ' GB';
  }
  const dtf = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const dtfShort = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  function fmtDate(iso, short) {
    const d = new Date(iso);
    if (isNaN(d)) return '-';
    return (short ? dtfShort : dtf).format(d);
  }
  function extOf(name) { const p = String(name).split('.'); return p.length > 1 ? p.pop().toLowerCase() : ''; }
  function cleanNim(v) { return String(v || '').replace(/\s+/g, '').toUpperCase(); }
  const nimOk = (v) => /^[0-9A-Z.\-]{4,20}$/.test(cleanNim(v));
  const nameOk = (v) => { const t = String(v || '').trim(); return t.length >= 3 && t.length <= 80 && !/[<>{}\\/]/.test(t); };
  function toLocalInput(iso) {
    if (!iso) return '';
    const d = new Date(iso); if (isNaN(d)) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1] || '');
      r.onerror = () => reject(new Error('Gagal membaca file dari perangkat.'));
      r.readAsDataURL(blob);
    });
  }

  function toast(msg, type = 'info', ms = 4200) {
    const el = document.createElement('div');
    el.className = 'toast ' + (type === 'ok' ? 'ok' : type === 'err' ? 'err' : '');
    el.innerHTML = icon(type === 'ok' ? 'check' : type === 'err' ? 'alert' : 'clock') + `<div>${esc(msg)}</div>`;
    $('#toasts').appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, ms);
  }

  function trapFocus(container, e) {
    if (e.key !== 'Tab') return;
    const f = $$('a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select,textarea,[tabindex]:not([tabindex="-1"])', container)
      .filter((el) => el.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  /* ---------------------------------------------------------------
   * API (Apps Script) + MODE DEMO
   * ------------------------------------------------------------- */
  async function api(action, payload = {}) {
    if (DEMO) return Mock.call(action, payload);
    let res;
    try {
      res = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign({ action }, payload)),
        redirect: 'follow'
      });
    } catch (e) {
      const err = new Error('Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi.');
      err.network = true; throw err;
    }
    let j;
    try { j = await res.json(); } catch (e) {
      const err = new Error('Server memberi respons tak terduga (HTTP ' + res.status + '). Periksa URL Apps Script di config.js.');
      err.network = true; throw err;
    }
    if (!j.ok) { const err = new Error(j.error || 'Terjadi kesalahan.'); err.code = j.code; throw err; }
    return j.data;
  }

  async function uploadFile(file, meta, onProgress) {
    const init = await api('initUpload', Object.assign({}, meta, {
      fileName: file.name, mimeType: file.type || 'application/octet-stream', size: file.size
    }));
    const cs = init.chunkSize || 8 * 1024 * 1024;
    let offset = 0, tries = 0;
    for (;;) {
      const end = Math.min(offset + cs, file.size);
      onProgress(offset / file.size, end / file.size, end - offset);
      try {
        const data = DEMO ? '' : await blobToBase64(file.slice(offset, end));
        const r = await api('uploadChunk', { uploadId: init.uploadId, start: offset, data, _len: end - offset });
        tries = 0;
        if (r.done) { onProgress(1, 1, 0); return r.submission; }
        offset = Number(r.next) || 0;
      } catch (e) {
        if (!(e.network || e.code === 'RETRY') || ++tries > 4) throw e;
        await sleep(1200 * tries);
        try {
          const st = await api('uploadOffset', { uploadId: init.uploadId });
          if (st.done) { onProgress(1, 1, 0); return st.submission; }
          offset = Number(st.next) || 0;
        } catch (e2) { if (e2.code === 'EXPIRED') throw e2; }
      }
    }
  }

  /* Backend tiruan untuk pratinjau tanpa Apps Script (tersimpan di localStorage). */
  const Mock = (() => {
    const KEY = 'laci_demo_v1';
    const ups = {};
    function seed() {
      const now = Date.now();
      const students = [
        ['2201010001', 'Aulia Rahmawati', 'PBI-5A'], ['2201010002', 'Bima Prasetyo', 'PBI-5A'],
        ['2201010003', 'Citra Ayu Lestari', 'PBI-5A'], ['2201010004', 'Dimas Arya Saputra', 'PBI-5B'],
        ['2201010005', 'Eka Putri Maharani', 'PBI-5B'], ['2201010006', 'Fajar Nugroho', 'PBI-5B']
      ].map(([nim, name, kelas]) => ({ nim, name, kelas, added: new Date(now - 864e5 * 9).toISOString() }));
      const mk = (i, nim, name, category, fileName, size, hrs) => ({
        id: 'TG-DEMO-' + i, time: new Date(now - hrs * 36e5).toISOString(), nim, name, category, fileName, size,
        mime: '', fileId: '', url: '', reviewed: i === 1, note: ''
      });
      const openAt = new Date(now + 864e5 * 2); openAt.setHours(8, 0, 0, 0);
      return {
        password: 'admin',
        settings: {
          drawers: {
            book: { open: true, openAt: '', deadline: new Date(now + 864e5 * 6).toISOString(), maxFiles: 2, maxMB: 5, extensions: 'pdf,doc,docx,odt' },
            digital: { open: false, openAt: openAt.toISOString(), deadline: '', maxFiles: 2, maxMB: 50, extensions: '' }
          },
          rosterRequired: false,
          announcement: 'Book Chapter: kirim versi PDF.\nDigital Product boleh berupa video, slide, atau tautan dalam PDF.'
        },
        subs: [
          mk(1, '2201010001', 'Aulia Rahmawati', 'book', 'Chapter 3 - AI Tools for Speaking.pdf', 1843200, 30),
          mk(2, '2201010003', 'Citra Ayu Lestari', 'book', 'Book chapter Citra (final).docx', 912000, 12),
          mk(3, '2201010003', 'Citra Ayu Lestari', 'digital', 'Vocab quiz app demo.mp4', 31457280, 5),
          mk(4, '2201010009', 'Gilang Ramadhan', 'digital', 'Interactive storybook.pptx', 8650000, 2)
        ],
        students
      };
    }
    const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || seed(); } catch (e) { return seed(); } };
    const save = (db) => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* penuh */ } };
    const fail = (m, code) => { const e = new Error(m); e.code = code || ''; return e; };
    const extList = (s) => String(s || '').split(/[\s,;]+/).map((x) => x.replace(/^\./, '').toLowerCase()).filter(Boolean);
    const isLocked = (d) => !d.open && !(d.openAt && Date.now() >= new Date(d.openAt).getTime());
    const isOpen = (d) => !isLocked(d) && !(d.deadline && Date.now() > new Date(d.deadline).getTime());
    function pub(db) {
      const drawers = {};
      Object.keys(CAT).forEach((k) => {
        const d = db.settings.drawers[k];
        drawers[k] = { key: k, label: CAT[k].label, open: d.open, openAt: d.openAt || '', locked: isLocked(d), isOpen: isOpen(d), deadline: d.deadline, maxFiles: d.maxFiles, maxMB: d.maxMB, extensions: extList(d.extensions) };
      });
      return { course: 'ICT & AI in ELT', lecturer: 'Bahruddin', drawers, rosterRequired: db.settings.rosterRequired, announcement: db.settings.announcement, serverTime: Date.now() };
    }
    async function call(action, b) {
      await sleep(action === 'uploadChunk' ? 300 + Math.min(2500, (b._len || 0) / 2500) : 260);
      const db = load();
      const needAdmin = () => { if (b.token !== 'demo-token') throw fail('Sesi admin berakhir. Silakan masuk lagi.', 'AUTH'); };
      switch (action) {
        case 'config': return pub(db);
        case 'status': {
          const nim = cleanNim(b.nim);
          const files = { book: [], digital: [] };
          db.subs.filter((s) => s.nim === nim).forEach((s) => files[s.category].push({ id: s.id, fileName: s.fileName, size: s.size, time: s.time }));
          return { nim, registered: !db.settings.rosterRequired || db.students.some((s) => s.nim === nim), files };
        }
        case 'initUpload': {
          const d = db.settings.drawers[b.category];
          if (!d) throw fail('Kategori tugas tidak dikenal.');
          if (isLocked(d)) throw fail('Laci ' + CAT[b.category].label + ' masih dikunci.', 'CLOSED');
          if (!isOpen(d)) throw fail('Batas waktu laci ' + CAT[b.category].label + ' sudah lewat.', 'CLOSED');
          const nim = cleanNim(b.nim);
          if (db.settings.rosterRequired && !db.students.some((s) => s.nim === nim)) throw fail('NIM ' + nim + ' belum terdaftar. Hubungi dosen.');
          if (b.size > d.maxMB * 1048576) throw fail('Ukuran file melebihi ' + d.maxMB + ' MB.');
          const used = db.subs.filter((s) => s.nim === nim && s.category === b.category).length;
          if (used >= d.maxFiles) throw fail('Kuota laci penuh: kamu sudah mengumpulkan ' + used + ' dari ' + d.maxFiles + ' file.', 'QUOTA');
          const id = 'u' + Math.random().toString(36).slice(2);
          ups[id] = { nim, name: String(b.name).trim(), category: b.category, fileName: b.fileName, size: b.size, mime: b.mimeType, got: 0 };
          return { uploadId: id, chunkSize: 4 * 1048576 };
        }
        case 'uploadChunk': {
          const u = ups[b.uploadId]; if (!u) throw fail('Sesi unggah kedaluwarsa.', 'EXPIRED');
          u.got = b.start + b._len;
          if (u.got < u.size) return { done: false, next: u.got };
          const sub = { id: 'TG-DEMO-' + Math.random().toString(36).slice(2, 6).toUpperCase(), time: new Date().toISOString(), nim: u.nim, name: u.name, category: u.category, fileName: u.fileName, size: u.size, mime: u.mime, fileId: '', url: '', reviewed: false, note: '' };
          db.subs.push(sub); save(db); delete ups[b.uploadId];
          return { done: true, submission: { id: sub.id, time: sub.time, fileName: sub.fileName, size: sub.size, category: sub.category } };
        }
        case 'uploadOffset': { const u = ups[b.uploadId]; if (!u) throw fail('Sesi unggah kedaluwarsa.', 'EXPIRED'); return { done: false, next: u.got }; }
        case 'adminLogin': if (b.password !== db.password) throw fail('Kata sandi salah.'); return { token: 'demo-token' };
        case 'adminLogout': return { ok: true };
        case 'adminData': needAdmin(); return { config: pub(db), settings: db.settings, submissions: db.subs.map((s, i) => Object.assign({ row: i + 2 }, s)), students: db.students, links: { spreadsheet: '', folder: '' } };
        case 'adminSaveSettings': {
          needAdmin();
          const inc = b.settings || {};
          Object.keys(CAT).forEach((k) => {
            const src = (inc.drawers || {})[k]; if (!src) return;
            const d = db.settings.drawers[k];
            d.open = !!src.open;
            d.openAt = src.openAt ? new Date(src.openAt).toISOString() : '';
            d.deadline = src.deadline ? new Date(src.deadline).toISOString() : '';
            d.maxFiles = Math.max(1, Math.min(10, parseInt(src.maxFiles, 10) || 1));
            d.maxMB = Math.max(1, Math.min(50, Number(src.maxMB) || 1));
            d.extensions = extList(src.extensions).join(',');
          });
          db.settings.rosterRequired = !!inc.rosterRequired;
          db.settings.announcement = String(inc.announcement || '').slice(0, 500);
          save(db); return { settings: db.settings, config: pub(db) };
        }
        case 'adminUpdateSubmission': {
          needAdmin(); const s = db.subs.find((x) => x.id === b.id); if (!s) throw fail('Data tidak ditemukan.');
          if (b.reviewed !== undefined) s.reviewed = !!b.reviewed; if (b.note !== undefined) s.note = String(b.note);
          save(db); return { id: s.id };
        }
        case 'adminDeleteSubmission': needAdmin(); db.subs = db.subs.filter((x) => x.id !== b.id); save(db); return { id: b.id };
        case 'adminSaveStudent': {
          needAdmin();
          const nim = cleanNim(b.nim); if (!nimOk(nim)) throw fail('NIM tidak valid.'); if (!nameOk(b.name)) throw fail('Nama tidak valid.');
          const ex = db.students.find((s) => s.nim === nim);
          if (ex) { ex.name = b.name.trim(); ex.kelas = b.kelas || ''; } else db.students.push({ nim, name: b.name.trim(), kelas: b.kelas || '', added: new Date().toISOString() });
          save(db); return { nim };
        }
        case 'adminDeleteStudent': needAdmin(); db.students = db.students.filter((s) => s.nim !== cleanNim(b.nim)); save(db); return { nim: b.nim };
        case 'adminImportStudents': {
          needAdmin(); if (b.mode === 'replace') db.students = [];
          let added = 0, updated = 0, skipped = 0;
          (b.rows || []).forEach((r) => {
            const nim = cleanNim(r.nim); if (!nimOk(nim) || !nameOk(r.name)) { skipped++; return; }
            const ex = db.students.find((s) => s.nim === nim);
            if (ex) { ex.name = r.name.trim(); ex.kelas = r.kelas || ''; updated++; } else { db.students.push({ nim, name: r.name.trim(), kelas: r.kelas || '', added: new Date().toISOString() }); added++; }
          });
          save(db); return { added, updated, skipped };
        }
        case 'adminChangePassword':
          needAdmin(); if (b.oldPassword !== db.password) throw fail('Kata sandi lama salah.');
          if (String(b.newPassword || '').length < 6) throw fail('Kata sandi baru minimal 6 karakter.');
          db.password = b.newPassword; save(db); return { ok: true };
        default: throw fail('Aksi tidak dikenal.');
      }
    }
    return { call };
  })();

  /* ---------------------------------------------------------------
   * EFEK SUARA (Web Audio, dimuat di awal agar tanpa jeda)
   * ------------------------------------------------------------- */
  const Sound = (() => {
    const FILES = { open: 'laci-buka.mp3', close: 'laci-tutup.mp3', lock: 'gembok.mp3' };
    const VER = '?v=20261206-1';
    const buffers = {};
    let ctx = null;
    let enabled = true;
    try { enabled = localStorage.getItem('laci_sound') !== 'off'; } catch (e) { /* abaikan */ }

    function context() {
      if (ctx) return ctx;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { ctx = null; }
      return ctx;
    }
    function decode(c, ab) {
      return new Promise((res, rej) => {
        const p = c.decodeAudioData(ab, res, rej);
        if (p && p.then) p.then(res, rej);
      });
    }
    function preload() {
      const c = context();
      if (!c || location.protocol === 'file:') return;
      Object.keys(FILES).forEach((k) => {
        fetch(FILES[k] + VER)
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
          .then((ab) => decode(c, ab))
          .then((buf) => { buffers[k] = buf; })
          .catch(() => { /* suara bersifat tambahan; abaikan bila gagal */ });
      });
    }
    function unlock() {
      const c = context();
      if (c && c.state === 'suspended') c.resume().catch(() => {});
    }
    function play(name, opt = {}) {
      if (!enabled) return;
      const c = context();
      const buf = buffers[name];
      if (!c || !buf) return;
      unlock();
      const src = c.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = (opt.rate || 1) * (0.96 + Math.random() * 0.08); // variasi alami
      const g = c.createGain();
      g.gain.value = (opt.gain == null ? 0.9 : opt.gain) * (0.9 + Math.random() * 0.15);
      src.connect(g);
      g.connect(c.destination);
      src.start(c.currentTime + (opt.delay || 0));
    }
    function sync() {
      $$('[data-sound-toggle]').forEach((b) => {
        const label = 'Efek suara laci: ' + (enabled ? 'nyala' : 'mati');
        b.setAttribute('aria-pressed', String(enabled));
        b.setAttribute('aria-label', label);
        b.title = label;
      });
    }
    function toggle(e) {
      enabled = !enabled;
      try { localStorage.setItem('laci_sound', enabled ? 'on' : 'off'); } catch (err) { /* abaikan */ }
      sync();
      const btn = e && e.currentTarget;
      if (btn) { btn.classList.remove('sway'); void btn.offsetWidth; btn.classList.add('sway'); }
      if (enabled) { unlock(); play('open', { gain: 0.35 }); }
      toast(enabled
        ? 'Efek suara laci nyala. Daun tengah kembali hijau.'
        : 'Efek suara laci mati. Ketuk pot tanaman lagi untuk menyalakannya.', 'ok', 2600);
    }
    function init() {
      sync();
      preload();
      $$('[data-sound-toggle]').forEach((b) => b.addEventListener('click', toggle));
      // Browser seluler hanya mengizinkan audio setelah sentuhan pertama
      ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, unlock, { passive: true }));
    }
    return { init, play };
  })();

  /* ---------------------------------------------------------------
   * KONFIGURASI & ADEGAN
   * ------------------------------------------------------------- */
  let cfg = {
    course: 'ICT & AI in ELT', lecturer: 'Bahruddin', rosterRequired: false, announcement: '',
    drawers: {
      book: { key: 'book', label: 'Book Chapter', open: true, openAt: '', isOpen: true, deadline: '', maxFiles: 2, maxMB: 5, extensions: ['pdf', 'doc', 'docx', 'odt'] },
      digital: { key: 'digital', label: 'Digital Product', open: true, openAt: '', isOpen: true, deadline: '', maxFiles: 2, maxMB: 50, extensions: [] }
    }
  };
  let timeOffset = 0;
  const now = () => Date.now() + timeOffset;

  function drawerLockedNow(d, t = now()) {
    if (d.open) return false;
    return !(d.openAt && t >= new Date(d.openAt).getTime());
  }
  function drawerPastDeadline(d, t = now()) {
    return !!(d.deadline && t > new Date(d.deadline).getTime());
  }
  function drawerOpenNow(d) {
    return !drawerLockedNow(d) && !drawerPastDeadline(d);
  }
  function closedReason(d, t) {
    if (drawerLockedNow(d, t)) return 'Dikunci';
    if (drawerPastDeadline(d, t)) return 'Lewat batas';
    return '';
  }
  const dateLong = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const timeZoned = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });

  function applyConfig(c) {
    if (c) {
      cfg = c;
      if (c.serverTime) timeOffset = c.serverTime - Date.now();
    }
    Object.keys(CAT).forEach((k) => {
      const d = cfg.drawers[k];
      d.isOpen = drawerOpenNow(d);
      $(`[data-meta="${k}"]`).textContent = `${d.maxFiles} file, maks ${d.maxMB} MB`;
      const st = $(`[data-stamp="${k}"]`);
      const reason = closedReason(d);
      st.hidden = !reason;
      st.textContent = reason;
      $(`.drawer[data-cat="${k}"]`).classList.toggle('is-locked', !!reason);
      $(`.drawer[data-cat="${k}"]`).setAttribute('aria-label', `Laci ${CAT[k].label}${reason ? ' (' + reason.toLowerCase() + ')' : ''}, buka untuk mengumpulkan`);
    });
    const note = $('#note');
    if (cfg.announcement && cfg.announcement.trim()) {
      $('#noteText').textContent = cfg.announcement.trim();
      note.hidden = false;
    } else note.hidden = true;
  }

  function decoratePapers() {
    $$('.papers').forEach((wrap) => {
      const cat = wrap.dataset.papers;
      wrap.innerHTML = ['tilt-l', '', 'tilt-r'].map((t) => `<span class="paper ${t} ${cat === 'digital' ? 'digital' : ''}"></span>`).join('');
    });
  }
  function dropPaper(cat) {
    const wrap = $(`[data-papers="${cat}"]`);
    const p = document.createElement('span');
    p.className = `paper new ${cat === 'digital' ? 'digital' : ''}`;
    wrap.insertBefore(p, wrap.children[1] || null);
    if (wrap.children.length > 5) wrap.lastElementChild.remove();
  }

  function startClock() {
    const hh = $('#hh'), mh = $('#mh'), sh = $('#sh');
    const dcH = $('#dcH'), dcM = $('#dcM'), dcS = $('#dcS'), dcDate = $('#dcDate');
    const pad = (n) => String(n).padStart(2, '0');
    const tick = () => {
      const d = new Date(now());
      dcH.textContent = pad(d.getHours());
      dcM.textContent = pad(d.getMinutes());
      dcS.textContent = pad(d.getSeconds());
      const ds = dateLong.format(d);
      if (dcDate.textContent !== ds) { dcDate.textContent = ds; dcDate.setAttribute('datetime', d.toISOString().slice(0, 10)); }
      const s = d.getSeconds(), m = d.getMinutes() + s / 60, h = (d.getHours() % 12) + m / 60;
      hh.style.transform = `rotate(${h * 30}deg)`;
      mh.style.transform = `rotate(${m * 6}deg)`;
      sh.style.transform = `rotate(${s * 6}deg)`;
    };
    tick();
    setInterval(tick, 1000);
  }

  /* ---------------------------------------------------------------
   * MAP PENGUMPULAN (panel laci)
   * ------------------------------------------------------------- */
  const folder = $('#folder');
  const backdrop = $('#folderBackdrop');
  const form = $('#submitForm');
  const fName = $('#fName'), fNim = $('#fNim');
  const fileInput = $('#fileInput');
  const drop = $('#drop');
  let active = null;         // kategori laci yang sedang terbuka
  let panel = null;          // elemen yang sedang tampil: map pengumpulan atau kartu kunci
  const lockNote = $('#lockNote');
  let animating = false;
  let uploading = false;
  let lastFocus = null;
  let queue = [];            // { id, file, state, msg }
  const statusCache = {};    // nim → status
  let statusTimer = null;

  const slotEl = (cat) => $(`.slot[data-cat="${cat}"]`);
  const drawerEl = (cat) => $(`.drawer[data-cat="${cat}"]`);

  function loadIdentity() {
    try { return JSON.parse(localStorage.getItem('laci_identity') || '{}'); } catch (e) { return {}; }
  }
  function saveIdentity() {
    try { localStorage.setItem('laci_identity', JSON.stringify({ name: fName.value.trim(), nim: cleanNim(fNim.value) })); } catch (e) { /* abaikan */ }
  }

  function folderBaseTransform(el = folder) {
    const t = getComputedStyle(el).transform;
    return t && t !== 'none' ? t : '';
  }

  async function openDrawer(cat) {
    if (active || animating) return;
    animating = true;
    active = cat;
    lastFocus = document.activeElement;
    const slot = slotEl(cat);
    slot.classList.remove('is-closing');
    slot.classList.add('is-open');
    Sound.play('open');
    await sleep(reduceMotion ? 0 : 400);
    const d = cfg.drawers[cat];
    d.isOpen = drawerOpenNow(d);
    panel = d.isOpen ? folder : lockNote;
    if (d.isOpen) prepareFolder(cat); else prepareLockNote(cat);
    backdrop.hidden = false;
    backdrop.classList.remove('leaving');
    panel.hidden = false;
    if (panel === lockNote) Sound.play('lock', { delay: reduceMotion ? 0 : 0.42, gain: 0.8 });
    const base = folderBaseTransform(panel);
    if (!reduceMotion) {
      const fr = panel.getBoundingClientRect();
      const dr = drawerEl(cat).getBoundingClientRect();
      const dx = (dr.left + dr.width / 2) - (fr.left + fr.width / 2);
      const dy = (dr.top + dr.height * 0.35) - (fr.top + fr.height / 2);
      const s = Math.max(0.2, Math.min(0.55, dr.width / fr.width * 0.7));
      panel.animate([
        { transform: `${base} translate(${dx}px, ${dy}px) scale(${s}) rotate(-2deg)`, opacity: 0 },
        { opacity: 1, offset: 0.35 },
        { transform: base || 'none', opacity: 1 }
      ], { duration: 560, easing: 'cubic-bezier(.2,.9,.25,1.04)' });
    }
    if (panel === lockNote) setTimeout(() => $('#lockClose').focus({ preventScroll: true }), reduceMotion ? 0 : 420);
    else setTimeout(() => {
      (fName.value ? (fNim.value ? (cfg.drawers[cat].isOpen ? drop : $('#folderClose')) : fNim) : fName).focus({ preventScroll: true });
    }, reduceMotion ? 0 : 420);
    animating = false;
  }

  async function closeDrawer(withPaper) {
    if (!active || animating) return;
    if (uploading) { toast('Tunggu sampai pengunggahan selesai.', 'info'); return; }
    animating = true;
    const cat = active;
    const el = panel || folder;
    const base = folderBaseTransform(el);
    backdrop.classList.add('leaving');
    if (!reduceMotion) {
      const fr = el.getBoundingClientRect();
      const dr = drawerEl(cat).getBoundingClientRect();
      const dx = (dr.left + dr.width / 2) - (fr.left + fr.width / 2);
      const dy = (dr.top + dr.height * 0.1) - (fr.top + fr.height / 2);
      const s = Math.max(0.15, Math.min(0.5, dr.width / fr.width * 0.6));
      await el.animate([
        { transform: base || 'none', opacity: 1 },
        { opacity: 1, offset: 0.7 },
        { transform: `${base} translate(${dx}px, ${dy}px) scale(${s})`, opacity: 0 }
      ], { duration: 420, easing: 'cubic-bezier(.5,0,.75,.2)' }).finished.catch(() => {});
    }
    el.hidden = true;
    panel = null;
    backdrop.hidden = true;
    if (withPaper) dropPaper(cat);
    await sleep(withPaper && !reduceMotion ? 380 : 60);
    const slot = slotEl(cat);
    slot.classList.add('is-closing');
    Sound.play('close');
    slot.classList.remove('is-open');
    await sleep(reduceMotion ? 0 : 380);
    slot.classList.remove('is-closing');
    const cab = $('#cabinet');
    cab.classList.remove('thud'); void cab.offsetWidth; cab.classList.add('thud');
    active = null;
    animating = false;
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }

  function countdownText(iso) {
    const ms = new Date(iso).getTime() - now();
    if (ms <= 0) return 'batas waktu sudah lewat';
    const min = Math.floor(ms / 60000), h = Math.floor(min / 60), d = Math.floor(h / 24);
    if (d >= 1) return `${d} hari ${h % 24} jam lagi`;
    if (h >= 1) return `${h} jam ${min % 60} menit lagi`;
    return `${Math.max(1, min)} menit lagi`;
  }

  function prepareFolder(cat) {
    const d = cfg.drawers[cat];
    d.isOpen = drawerOpenNow(d);
    $('#folderTitle').textContent = CAT[cat].label;
    $('#folderIcon').setAttribute('href', CAT[cat].icon);
    folder.setAttribute('aria-label', 'Laci ' + CAT[cat].label);
    const exts = d.extensions && d.extensions.length ? d.extensions.map((x) => x.toUpperCase()).join(', ') : 'semua format';
    const chips = [
      `<span class="chip">${icon('file')}Maks <strong>${d.maxFiles} file</strong></span>`,
      `<span class="chip"><strong>${d.maxMB} MB</strong> per file</span>`,
      `<span class="chip">${esc(exts)}</span>`
    ];
    if (d.deadline) {
      const soon = new Date(d.deadline).getTime() - now() < 864e5;
      chips.push(`<span class="chip ${soon ? 'warn' : ''}" title="${esc(fmtDate(d.deadline))}">${icon('clock')}Batas ${esc(fmtDate(d.deadline, true))}, ${esc(countdownText(d.deadline))}</span>`);
    }
    if (cfg.rosterRequired) chips.push(`<span class="chip">${icon('id')}Khusus NIM terdaftar</span>`);
    $('#folderRules').innerHTML = chips.join('');

    const closed = $('#closedMsg');
    if (!d.isOpen) {
      closed.hidden = false;
      closed.querySelector('p').textContent = !d.open
        ? 'Laci ini sedang dikunci, jadi belum bisa menerima tugas. Kamu tetap bisa mengecek berkas yang sudah tersimpan dengan mengisi NIM.'
        : `Batas waktu pengumpulan sudah lewat (${fmtDate(d.deadline)}). Hubungi dosen jika perlu pengumpulan susulan.`;
    } else closed.hidden = true;

    const id = loadIdentity();
    if (!fName.value && id.name) fName.value = id.name;
    if (!fNim.value && id.nim) fNim.value = id.nim;
    fName.classList.remove('invalid'); fNim.classList.remove('invalid');
    queue = [];
    renderQueue();
    setMsg('');
    form.hidden = false;
    $('#receipt').hidden = true;
    drop.classList.toggle('disabled', !d.isOpen);
    drop.setAttribute('aria-disabled', String(!d.isOpen));
    $('#submitBtn').disabled = !d.isOpen;
    fileInput.accept = d.extensions && d.extensions.length ? d.extensions.map((x) => '.' + x).join(',') : '';
    $('#dropHelp').textContent = d.extensions && d.extensions.length
      ? `${exts}, maksimal ${d.maxMB} MB per file`
      : `Format apa pun, maksimal ${d.maxMB} MB per file`;
    renderSlots();
    if (nimOk(fNim.value)) fetchStatus(cleanNim(fNim.value));
  }

  function prepareLockNote(cat) {
    const d = cfg.drawers[cat];
    const box = $('#lockBody');
    $('#lockDrawer').textContent = 'Laci ' + CAT[cat].label;
    const when = (iso) => {
      const t = new Date(iso);
      return `tanggal <b>${esc(dateLong.format(t))}</b> pukul <b>${esc(timeZoned.format(t))}</b>`;
    };
    if (drawerLockedNow(d)) {
      $('#lockTitle').textContent = 'Laci masih dikunci.';
      box.innerHTML = d.openAt
        ? `<p>Dibuka ${when(d.openAt)}.</p><p class="lock-count">${icon('clock')}${esc(countdownText(d.openAt).replace('batas waktu sudah lewat', 'sebentar lagi'))}</p>`
        : '<p>Jadwal pembukaan belum ditentukan. Pantau pengumuman dari dosen.</p>';
    } else {
      $('#lockTitle').textContent = 'Batas waktu pengumpulan sudah lewat.';
      box.innerHTML = `<p>Laci ditutup ${when(d.deadline)}.</p><p>Hubungi dosen jika perlu pengumpulan susulan.</p>`;
    }
  }

  function setMsg(t) { $('#formMsg').textContent = t || ''; }

  function filedFor(cat) {
    const nim = cleanNim(fNim.value);
    const st = statusCache[nim];
    return st ? st.files[cat] || [] : null;
  }

  function renderSlots() {
    if (!active) return;
    const d = cfg.drawers[active];
    const nim = cleanNim(fNim.value);
    const ul = $('#slots');
    const files = filedFor(active);
    const html = [];
    if (!nimOk(nim)) {
      for (let i = 0; i < d.maxFiles; i++) html.push(`<li class="slot-card empty">${icon('file')}<span>Isi NIM untuk melihat slot ${i + 1}</span></li>`);
      $('#slotsCount').textContent = '';
    } else if (!files) {
      for (let i = 0; i < d.maxFiles; i++) html.push(`<li class="slot-card loading">${icon('clock')}<span>Memeriksa laci…</span></li>`);
      $('#slotsCount').textContent = '';
    } else {
      files.forEach((f) => html.push(`<li class="slot-card filled">${icon('check', 'ok')}<span><span class="fname">${esc(f.fileName)}</span><span class="meta">${fmtBytes(f.size)}, ${esc(fmtDate(f.time))}</span></span></li>`));
      for (let i = files.length; i < d.maxFiles; i++) html.push(`<li class="slot-card empty">${icon('file')}<span>Slot ${i + 1} masih kosong</span></li>`);
      $('#slotsCount').textContent = `${Math.min(files.length, d.maxFiles)} dari ${d.maxFiles} terisi`;
      const st = statusCache[nim];
      if (st && st.registered === false) setMsg('NIM ini belum terdaftar di daftar mahasiswa. Periksa kembali atau hubungi dosen.');
    }
    ul.innerHTML = html.join('');
  }

  async function fetchStatus(nim, force) {
    if (!force && statusCache[nim]) { renderSlots(); return; }
    renderSlots();
    try {
      const st = await api('status', { nim });
      statusCache[nim] = st;
    } catch (e) {
      statusCache[nim] = { nim, registered: true, files: { book: [], digital: [] }, failed: true };
      if (!e.code) toast(e.message, 'err');
    }
    if (cleanNim(fNim.value) === nim) { renderSlots(); renderQueue(); }
  }

  function remainingSlots() {
    const d = cfg.drawers[active];
    const files = filedFor(active);
    return d.maxFiles - (files ? files.length : 0);
  }

  function addFiles(list) {
    if (!active || uploading) return;
    const d = cfg.drawers[active];
    if (!d.isOpen) return;
    setMsg('');
    let rejected = 0;
    Array.from(list).forEach((file) => {
      const ext = extOf(file.name);
      let state = 'ready', msg = '';
      if (d.extensions.length && !d.extensions.includes(ext)) { state = 'error'; msg = `Format .${ext || '?'} tidak diterima di laci ini.`; }
      else if (file.size > d.maxMB * 1048576) { state = 'error'; msg = `Ukuran ${fmtBytes(file.size)} melebihi batas ${d.maxMB} MB.`; }
      else if (file.size === 0) { state = 'error'; msg = 'File kosong.'; }
      else if (queue.some((q) => q.state === 'ready' && q.file.name === file.name && q.file.size === file.size)) { rejected++; return; }
      const readyCount = queue.filter((q) => q.state === 'ready').length;
      if (state === 'ready' && readyCount >= remainingSlots()) { rejected++; return; }
      queue.push({ id: Math.random().toString(36).slice(2), file, state, msg, progress: 0 });
    });
    if (rejected) setMsg(remainingSlots() <= 0
      ? 'Slot laci kamu sudah penuh. Hubungi dosen jika perlu mengganti file.'
      : `Hanya ${remainingSlots()} file lagi yang bisa dimasukkan ke laci ini.`);
    renderQueue();
  }

  function renderQueue() {
    $('#queue').innerHTML = queue.map((q) => {
      const ico = q.state === 'done' ? 'check' : q.state === 'error' ? 'alert' : 'file';
      const meta = q.state === 'error' ? q.msg
        : q.state === 'done' ? `${fmtBytes(q.file.size)}, tersimpan di laci`
        : q.state === 'working' ? `${fmtBytes(q.file.size)}, sedang dimasukkan…`
        : `${fmtBytes(q.file.size)}, siap dimasukkan`;
      const removable = !uploading && q.state !== 'done';
      return `<li class="q-item ${q.state}" data-id="${q.id}">
        ${icon(ico, 'main')}
        <span class="q-name">${esc(q.file.name)}</span>
        ${removable ? `<button type="button" class="icon-btn q-remove" data-remove="${q.id}" aria-label="Hapus ${esc(q.file.name)} dari antrean">${icon('x')}</button>` : '<span></span>'}
        <span class="q-meta">${esc(meta)}</span>
        ${q.state === 'working' || q.state === 'done' ? `<span class="q-bar"><span style="width:${(q.progress * 100).toFixed(1)}%"></span></span>` : ''}
      </li>`;
    }).join('');
  }

  function setProgress(q, from, to, bytes) {
    const li = $(`.q-item[data-id="${q.id}"] .q-bar span`);
    q.progress = to;
    if (!li) return;
    li.style.transition = 'none';
    li.style.width = (from * 100).toFixed(1) + '%';
    void li.offsetWidth;
    const secs = to >= 1 && bytes === 0 ? 0.3 : Math.max(0.6, bytes / (700 * 1024)); // perkiraan ~0,7 MB/dtk
    li.style.transition = `width ${secs}s cubic-bezier(.3,.6,.4,1)`;
    li.style.width = (to >= 1 && bytes === 0 ? 100 : to * 96).toFixed(1) + '%';
  }

  async function submitForm(e) {
    e.preventDefault();
    if (uploading || !active) return;
    const d = cfg.drawers[active];
    setMsg('');
    const name = fName.value.replace(/\s+/g, ' ').trim();
    const nim = cleanNim(fNim.value);
    fName.classList.toggle('invalid', !nameOk(name));
    fNim.classList.toggle('invalid', !nimOk(nim));
    if (!nameOk(name)) { setMsg('Tulis nama lengkap kamu (minimal 3 huruf).'); fName.focus(); return; }
    if (!nimOk(nim)) { setMsg('NIM tidak valid. Gunakan angka tanpa spasi (4–20 karakter).'); fNim.focus(); return; }
    if (!d.isOpen) { setMsg('Laci ini sedang ditutup.'); return; }
    const ready = queue.filter((q) => q.state === 'ready');
    if (!ready.length) { setMsg('Pilih minimal satu file untuk dimasukkan ke laci.'); drop.focus(); return; }
    fName.value = name; fNim.value = nim;
    saveIdentity();

    uploading = true;
    const btn = $('#submitBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spin"></span><span>Memasukkan…</span>';
    $('#cancelBtn').disabled = true;
    drop.classList.add('disabled');
    fName.disabled = fNim.disabled = true;

    const done = [];
    for (const q of ready) {
      q.state = 'working'; q.progress = 0; renderQueue();
      try {
        const sub = await uploadFile(q.file, { nim, name, category: active }, (from, to, bytes) => setProgress(q, from, to, bytes));
        q.state = 'done'; q.progress = 1; done.push(sub);
        if (statusCache[nim]) statusCache[nim].files[active].push({ id: sub.id, fileName: sub.fileName, size: sub.size, time: sub.time });
      } catch (err) {
        q.state = 'error'; q.msg = err.message || 'Gagal mengunggah.';
        if (err.code === 'QUOTA' || err.code === 'CLOSED' || err.code === 'ROSTER') { renderQueue(); break; }
      }
      renderQueue();
    }

    uploading = false;
    btn.innerHTML = `${icon('upload')}<span>Masukkan ke laci</span>`;
    btn.disabled = false;
    $('#cancelBtn').disabled = false;
    drop.classList.remove('disabled');
    fName.disabled = fNim.disabled = false;

    const failed = queue.filter((q) => q.state === 'error' && ready.includes(q));
    if (done.length) {
      statusCache[nim] = undefined;
      fetchStatus(nim, true);
      showReceipt({ name, nim, cat: active, items: done, failed });
      toast(`${done.length} file tersimpan di laci ${CAT[active].label}.`, 'ok');
    } else if (failed.length) {
      setMsg(failed[0].msg);
      renderSlots();
    }
  }

  function showReceipt({ name, nim, cat, items, failed }) {
    form.hidden = true;
    const r = $('#receipt');
    $('#receiptBody').innerHTML = `
      <dt>Nama</dt><dd>${esc(name)}</dd>
      <dt>NIM</dt><dd>${esc(nim)}</dd>
      <dt>Laci</dt><dd>${esc(CAT[cat].label)}</dd>
      <dt>Waktu</dt><dd>${esc(fmtDate(items[items.length - 1].time))}</dd>
      <dt>Berkas</dt><dd class="files">${items.map((s) => `<div>${esc(s.fileName)} <span style="color:var(--ink-faint)">(${fmtBytes(s.size)})</span><br><small>Kode: ${esc(s.id)}</small></div>`).join('')}</dd>
      ${failed.length ? `<dt>Gagal</dt><dd style="color:var(--stamp-red)">${failed.map((f) => esc(f.file.name) + ': ' + esc(f.msg)).join('<br>')}</dd>` : ''}`;
    r.hidden = false;
    $('.folder-paper').scrollTop = 0;
    $('#receiptDone').focus({ preventScroll: true });
  }

  function bindFolder() {
    $$('.drawer').forEach((btn) => btn.addEventListener('click', () => openDrawer(btn.dataset.cat)));
    $('#folderClose').addEventListener('click', () => closeDrawer(false));
    $('#lockClose').addEventListener('click', () => closeDrawer(false));
    lockNote.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); closeDrawer(false); }
      trapFocus(lockNote, e);
    });
    $('#cancelBtn').addEventListener('click', () => closeDrawer(false));
    $('#receiptDone').addEventListener('click', () => closeDrawer(true));
    backdrop.addEventListener('click', () => closeDrawer(!$('#receipt').hidden));
    form.addEventListener('submit', submitForm);
    folder.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); closeDrawer(!$('#receipt').hidden); }
      trapFocus(folder, e);
    });

    fNim.addEventListener('input', () => {
      fNim.classList.remove('invalid');
      clearTimeout(statusTimer);
      const nim = cleanNim(fNim.value);
      setMsg('');
      renderSlots();
      if (nimOk(nim)) statusTimer = setTimeout(() => fetchStatus(nim), 550);
    });
    fName.addEventListener('input', () => fName.classList.remove('invalid'));

    drop.addEventListener('click', () => { if (!drop.classList.contains('disabled')) fileInput.click(); });
    drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); drop.click(); } });
    fileInput.addEventListener('change', () => { addFiles(fileInput.files); fileInput.value = ''; });
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); if (!drop.classList.contains('disabled')) drop.classList.add('over'); }));
    ['dragleave', 'dragend'].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove('over')));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer && e.dataTransfer.files) addFiles(e.dataTransfer.files); });
    // Mencegah browser membuka file bila dijatuhkan di luar area
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => e.preventDefault());

    $('#queue').addEventListener('click', (e) => {
      const b = e.target.closest('[data-remove]');
      if (!b) return;
      queue = queue.filter((q) => q.id !== b.dataset.remove);
      setMsg('');
      renderQueue();
    });

    window.addEventListener('beforeunload', (e) => { if (uploading) { e.preventDefault(); e.returnValue = ''; } });
  }

  /* ---------------------------------------------------------------
   * GERBANG ADMIN: klik buku 5x
   * ------------------------------------------------------------- */
  const books = $('#secretBooks');
  const adminBackdrop = $('#adminBackdrop');
  const loginBox = $('#adminLogin');
  const adminBox = $('#admin');
  let bookClicks = 0, bookTimer = null;
  let adm = { token: sessionStorage.getItem('laci_admin_token') || '', data: null, tab: 'overview', f: { q: '', cat: '', st: '' }, sq: '' };

  function bindBooks() {
    books.addEventListener('click', () => {
      bookClicks++;
      books.classList.remove('nudge'); void books.offsetWidth; books.classList.add('nudge');
      clearTimeout(bookTimer);
      bookTimer = setTimeout(() => { bookClicks = 0; }, 2000);
      if (bookClicks >= 5) {
        bookClicks = 0;
        books.classList.add('open');
        setTimeout(openAdminGate, reduceMotion ? 0 : 380);
      }
    });
  }

  function animateFromBooks(el) {
    if (reduceMotion) return;
    const br = books.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    const dx = (br.left + br.width / 2) - (er.left + er.width / 2);
    const dy = (br.top + br.height / 2) - (er.top + er.height / 2);
    const base = getComputedStyle(el).transform;
    const b = base && base !== 'none' ? base : '';
    el.animate([
      { transform: `${b} translate(${dx}px, ${dy}px) scale(.15) rotate(-12deg)`, opacity: 0 },
      { transform: b || 'none', opacity: 1 }
    ], { duration: 520, easing: 'cubic-bezier(.2,.9,.25,1.05)' });
  }

  async function openAdminGate() {
    lastFocus = books;
    adminBackdrop.hidden = false;
    if (adm.token) {
      try { await loadAdminData(); showAdmin(); return; } catch (e) { adm.token = ''; sessionStorage.removeItem('laci_admin_token'); }
    }
    loginBox.hidden = false;
    $('#loginMsg').textContent = DEMO ? 'Mode demo: kata sandi admin adalah "admin".' : '';
    $('#adminPass').value = '';
    animateFromBooks(loginBox);
    setTimeout(() => $('#adminPass').focus(), 80);
  }

  function closeAdmin() {
    loginBox.hidden = true;
    adminBox.hidden = true;
    adminBackdrop.hidden = true;
    books.classList.remove('open');
    books.focus({ preventScroll: true });
  }

  async function doLogin(e) {
    e.preventDefault();
    const btn = $('#loginBtn');
    const msg = $('#loginMsg');
    msg.textContent = '';
    btn.disabled = true;
    btn.innerHTML = '<span class="spin"></span><span>Memeriksa…</span>';
    try {
      const r = await api('adminLogin', { password: $('#adminPass').value });
      adm.token = r.token;
      sessionStorage.setItem('laci_admin_token', r.token);
      await loadAdminData();
      loginBox.hidden = true;
      showAdmin();
    } catch (err) {
      msg.textContent = err.message;
      loginBox.classList.remove('shake'); void loginBox.offsetWidth; loginBox.classList.add('shake');
      $('#adminPass').select();
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<span>Buka buku</span>';
    }
  }

  async function loadAdminData() {
    const data = await api('adminData', { token: adm.token });
    adm.data = data;
    if (data.config) applyConfig(data.config);
    return data;
  }

  function showAdmin() {
    adminBox.hidden = false;
    animateFromBooks(adminBox);
    renderAdmin();
    setTimeout(() => $('.ribbon[aria-selected="true"]').focus({ preventScroll: true }), 100);
  }

  async function adminCall(action, payload) {
    try {
      return await api(action, Object.assign({ token: adm.token }, payload));
    } catch (e) {
      if (e.code === 'AUTH') {
        adm.token = ''; sessionStorage.removeItem('laci_admin_token');
        adminBox.hidden = true; loginBox.hidden = false;
        $('#loginMsg').textContent = e.message;
        $('#adminPass').focus();
      }
      throw e;
    }
  }

  async function refreshAdmin(silent) {
    try {
      await loadAdminData();
      renderAdmin();
      if (!silent) toast('Data diperbarui.', 'ok', 2000);
    } catch (e) { if (e.code !== 'AUTH') toast(e.message, 'err'); }
  }

  /* ---------- Perhitungan ---------- */
  function adminStats() {
    const { submissions: subs, students } = adm.data;
    const roster = new Map(students.map((s) => [s.nim, s]));
    const by = { book: new Set(), digital: new Set() };
    let bytes = 0, unreviewed = 0;
    subs.forEach((s) => { if (by[s.category]) by[s.category].add(s.nim); bytes += s.size; if (!s.reviewed) unreviewed++; });
    const submitters = new Set(subs.map((s) => s.nim));
    const unregistered = [...submitters].filter((n) => !roster.has(n));
    return { roster, by, bytes, unreviewed, unregistered, total: subs.length };
  }

  function renderAdmin() {
    if (!adm.data) return;
    $$('.ribbon').forEach((r) => r.setAttribute('aria-selected', String(r.dataset.tab === adm.tab)));
    const body = $('#adminBody');
    const views = { overview: viewOverview, subs: viewSubs, students: viewStudents, settings: viewSettings };
    body.innerHTML = views[adm.tab]();
    if (adm.tab === 'subs') renderSubsTable();
    if (adm.tab === 'students') renderStudentsTable();
  }

  function viewOverview() {
    const st = adminStats();
    const n = st.roster.size;
    const subs = adm.data.submissions.slice().sort((a, b) => new Date(b.time) - new Date(a.time));
    const tile = (cat) => {
      const c = st.by[cat].size;
      const files = adm.data.submissions.filter((s) => s.category === cat).length;
      const pct = n ? Math.min(100, Math.round(c / n * 100)) : 0;
      return `<div class="tile ${cat}">
        <div class="tile-label">${icon(cat === 'book' ? 'book' : 'spark')}${CAT[cat].label}</div>
        <div class="tile-value">${c}<small>mahasiswa</small></div>
        ${n ? `<div class="meter" role="img" aria-label="${pct}% mahasiswa terdaftar sudah mengumpulkan"><span style="width:${pct}%"></span></div>
        <div class="tile-foot">${pct}% dari ${n} terdaftar, ${files} file</div>` : `<div class="tile-foot">${files} file</div>`}
      </div>`;
    };
    const ds = (cat) => {
      const d = adm.data.config.drawers[cat];
      const reason = closedReason(d, Date.now());
      const sched = reason === 'Dikunci' ? (d.openAt ? 'Dibuka otomatis ' + esc(fmtDate(d.openAt)) : 'Belum ada jadwal buka') + ', ' : '';
      return `<div class="ds-row">${icon(cat === 'book' ? 'book' : 'spark')}
        <div><b>${CAT[cat].label}</b><small>${sched}${d.deadline ? 'batas ' + esc(fmtDate(d.deadline)) : 'tanpa batas waktu'}, maks ${d.maxFiles} file, ${d.maxMB} MB</small></div>
        <span class="badge ${reason ? 'no' : 'ok'} ml-auto">${icon(reason ? 'lock' : 'check')}${reason || 'Dibuka'}</span></div>`;
    };
    const links = adm.data.links || {};
    return `
      <section class="adm-section">
        <div class="tiles">
          <div class="tile">
            <div class="tile-label">${icon('users')}Mahasiswa terdaftar</div>
            <div class="tile-value">${n}</div>
            <div class="tile-foot">${st.unregistered.length ? `${st.unregistered.length} pengumpul belum ada di daftar` : 'Semua pengumpul ada di daftar'}</div>
          </div>
          ${tile('book')}
          ${tile('digital')}
          <div class="tile">
            <div class="tile-label">${icon('file')}Belum diperiksa</div>
            <div class="tile-value">${st.unreviewed}<small>dari ${st.total} file</small></div>
            <div class="tile-foot">Total ukuran ${fmtBytes(st.bytes)}</div>
          </div>
        </div>
      </section>
      <section class="adm-section two-col">
        <div>
          <h3 class="adm-h">Pengumpulan terbaru</h3>
          ${subs.length ? `<ul class="recent">${subs.slice(0, 8).map((s) => `
            <li><span class="badge ${s.category}">${CAT[s.category] ? CAT[s.category].label : esc(s.category)}</span>
            <span><span class="who">${esc(s.name)}</span> <span style="color:var(--ink-faint)">${esc(s.nim)}</span><br><small>${esc(s.fileName)}</small></span>
            <time datetime="${esc(s.time)}">${esc(fmtDate(s.time, true))}</time></li>`).join('')}</ul>`
            : '<p class="adm-p">Belum ada tugas yang masuk. Bagikan tautan situs ini kepada mahasiswa.</p>'}
        </div>
        <div>
          <h3 class="adm-h">Status laci</h3>
          <div class="drawer-state">${ds('book')}${ds('digital')}</div>
          <p class="adm-p" style="margin-top:12px">Ubah jadwal dan kuota di tab Pengaturan.</p>
          ${links.folder || links.spreadsheet ? `<div class="links-row">
            ${links.folder ? `<a class="btn small ghost" href="${esc(links.folder)}" target="_blank" rel="noopener">${icon('folder')}<span>Folder Drive</span></a>` : ''}
            ${links.spreadsheet ? `<a class="btn small ghost" href="${esc(links.spreadsheet)}" target="_blank" rel="noopener">${icon('sheet')}<span>Spreadsheet</span></a>` : ''}
          </div>` : ''}
        </div>
      </section>`;
  }

  /* ---------- Pengumpulan ---------- */
  function viewSubs() {
    const f = adm.f;
    return `
      <div class="toolbar">
        <label class="search">${icon('search')}<input type="search" id="subQ" placeholder="Cari nama, NIM, atau file" value="${esc(f.q)}" aria-label="Cari pengumpulan"></label>
        <select id="subCat" aria-label="Saring laci">
          <option value="">Semua laci</option>
          <option value="book" ${f.cat === 'book' ? 'selected' : ''}>Book Chapter</option>
          <option value="digital" ${f.cat === 'digital' ? 'selected' : ''}>Digital Product</option>
        </select>
        <select id="subSt" aria-label="Saring status">
          <option value="">Semua status</option>
          <option value="new" ${f.st === 'new' ? 'selected' : ''}>Belum diperiksa</option>
          <option value="rev" ${f.st === 'rev' ? 'selected' : ''}>Sudah diperiksa</option>
        </select>
        <button class="btn small ghost" type="button" id="csvBtn">${icon('download')}<span>Unduh CSV</span></button>
      </div>
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>Waktu</th><th>Mahasiswa</th><th>Laci</th><th>Berkas</th><th>Diperiksa</th><th>Catatan</th><th><span class="sr">Aksi</span></th></tr></thead>
        <tbody id="subBody"></tbody>
      </table></div>
      <p class="count-note" id="subCount"></p>`;
  }

  function filteredSubs() {
    const f = adm.f;
    const q = f.q.trim().toLowerCase();
    return adm.data.submissions
      .filter((s) => (!f.cat || s.category === f.cat) && (!f.st || (f.st === 'rev' ? s.reviewed : !s.reviewed)) &&
        (!q || (s.name + ' ' + s.nim + ' ' + s.fileName).toLowerCase().includes(q)))
      .sort((a, b) => new Date(b.time) - new Date(a.time));
  }

  function renderSubsTable() {
    const rows = filteredSubs();
    $('#subBody').innerHTML = rows.length ? rows.map((s) => `
      <tr data-id="${esc(s.id)}">
        <td style="white-space:nowrap">${esc(fmtDate(s.time, true))}</td>
        <td><b>${esc(s.name)}</b><span class="sub">${esc(s.nim)}</span></td>
        <td><span class="badge ${s.category}">${CAT[s.category] ? CAT[s.category].label : esc(s.category)}</span></td>
        <td class="fname">${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.fileName)}</a>` : `<b>${esc(s.fileName)}</b>`}<span class="sub">${fmtBytes(s.size)}</span></td>
        <td><label class="check"><input type="checkbox" data-rev ${s.reviewed ? 'checked' : ''}>${s.reviewed ? 'Sudah' : 'Belum'}</label></td>
        <td><input class="note-in" data-note value="${esc(s.note)}" placeholder="Tambah catatan" aria-label="Catatan untuk ${esc(s.fileName)}"></td>
        <td><div class="acts">
          ${s.url ? `<a class="icon-btn" href="${esc(s.url)}" target="_blank" rel="noopener" aria-label="Buka file di Drive" title="Buka di Drive">${icon('external')}</a>` : ''}
          <button class="icon-btn del" type="button" data-del aria-label="Hapus pengumpulan ${esc(s.fileName)}" title="Hapus">${icon('trash')}</button>
        </div></td>
      </tr>`).join('')
      : `<tr class="empty-row"><td colspan="7">${adm.data.submissions.length ? 'Tidak ada data yang cocok dengan filter.' : 'Belum ada tugas yang masuk.'}</td></tr>`;
    $('#subCount').textContent = `Menampilkan ${rows.length} dari ${adm.data.submissions.length} file.`;
  }

  function exportCsv() {
    const rows = filteredSubs();
    const head = ['ID', 'Waktu', 'NIM', 'Nama', 'Laci', 'Nama File', 'Ukuran (byte)', 'URL', 'Diperiksa', 'Catatan'];
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const lines = [head.map(q).join(',')].concat(rows.map((s) => [s.id, fmtDate(s.time), "'" + s.nim, s.name, CAT[s.category] ? CAT[s.category].label : s.category, s.fileName, s.size, s.url, s.reviewed ? 'Ya' : 'Belum', s.note].map(q).join(',')));
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `pengumpulan-ict-ai-elt-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /* ---------- Mahasiswa ---------- */
  function viewStudents() {
    return `
      <p class="adm-p">Daftar mahasiswa membantu memantau siapa yang belum mengumpulkan. Aktifkan "Hanya NIM terdaftar" di Pengaturan jika laci hanya boleh diisi mahasiswa dalam daftar ini.</p>
      <form class="inline-form" id="stuForm" autocomplete="off">
        <input id="stuNim" placeholder="NIM" aria-label="NIM" required>
        <input id="stuName" placeholder="Nama lengkap" aria-label="Nama lengkap" required>
        <input id="stuKelas" placeholder="Kelas (opsional)" aria-label="Kelas">
        <button class="btn small brass" type="submit">${icon('plus')}<span>Simpan</span></button>
      </form>
      <details class="import">
        <summary>Impor banyak sekaligus</summary>
        <p class="adm-p" style="margin:8px 0 0">Satu mahasiswa per baris: <code>NIM, Nama, Kelas</code>. Bisa juga langsung tempel dari Excel atau Google Sheets (kolom NIM, Nama, Kelas).</p>
        <textarea id="impText" placeholder="2201010001, Aulia Rahmawati, PBI-5A&#10;2201010002, Bima Prasetyo, PBI-5A"></textarea>
        <div class="row">
          <select id="impMode" aria-label="Mode impor" style="height:36px;border-radius:8px;border:1px solid rgba(90,60,25,.28);background:#fffdf6;padding:0 8px">
            <option value="append">Tambahkan ke daftar</option>
            <option value="replace">Ganti seluruh daftar</option>
          </select>
          <button class="btn small brass" type="button" id="impBtn">${icon('upload')}<span>Impor</span></button>
        </div>
      </details>
      <div class="toolbar">
        <label class="search">${icon('search')}<input type="search" id="stuQ" placeholder="Cari nama atau NIM" value="${esc(adm.sq)}" aria-label="Cari mahasiswa"></label>
      </div>
      <div class="tbl-wrap"><table class="tbl">
        <thead><tr><th>NIM</th><th>Nama</th><th>Kelas</th><th>Book Chapter</th><th>Digital Product</th><th><span class="sr">Aksi</span></th></tr></thead>
        <tbody id="stuBody"></tbody>
      </table></div>
      <p class="count-note" id="stuCount"></p>`;
  }

  function renderStudentsTable() {
    const { submissions: subs, students, config } = adm.data;
    const counts = {};
    const names = {};
    subs.forEach((s) => {
      counts[s.nim] = counts[s.nim] || { book: 0, digital: 0 };
      if (counts[s.nim][s.category] !== undefined) counts[s.nim][s.category]++;
      names[s.nim] = names[s.nim] || s.name;
    });
    const list = students.map((s) => Object.assign({ registered: true }, s));
    Object.keys(names).forEach((nim) => { if (!students.some((s) => s.nim === nim)) list.push({ nim, name: names[nim], kelas: '', registered: false }); });
    const q = adm.sq.trim().toLowerCase();
    const rows = list.filter((s) => !q || (s.nim + ' ' + s.name).toLowerCase().includes(q))
      .sort((a, b) => (a.registered === b.registered ? a.nim.localeCompare(b.nim) : a.registered ? -1 : 1));
    const cell = (s, cat) => {
      const c = (counts[s.nim] || {})[cat] || 0;
      const max = config.drawers[cat].maxFiles;
      return c ? `<span class="badge ok">${icon('check')}${c}/${max} file</span>` : `<span class="badge no">${icon('x')}Belum</span>`;
    };
    $('#stuBody').innerHTML = rows.length ? rows.map((s) => `
      <tr data-nim="${esc(s.nim)}">
        <td style="white-space:nowrap">${esc(s.nim)}</td>
        <td><b>${esc(s.name)}</b>${s.registered ? '' : '<span class="sub" style="color:var(--stamp-red)">Belum terdaftar, terdeteksi dari pengumpulan</span>'}</td>
        <td>${esc(s.kelas || '-')}</td>
        <td>${cell(s, 'book')}</td>
        <td>${cell(s, 'digital')}</td>
        <td><div class="acts">
          ${s.registered
            ? `<button class="icon-btn" type="button" data-edit title="Ubah" aria-label="Ubah ${esc(s.name)}">${icon('id')}</button>
               <button class="icon-btn del" type="button" data-sdel title="Hapus dari daftar" aria-label="Hapus ${esc(s.name)} dari daftar">${icon('trash')}</button>`
            : `<button class="btn small ghost" type="button" data-reg data-name="${esc(s.name)}">${icon('plus')}<span>Daftarkan</span></button>`}
        </div></td>
      </tr>`).join('')
      : `<tr class="empty-row"><td colspan="6">${list.length ? 'Tidak ada yang cocok.' : 'Daftar mahasiswa masih kosong. Tambahkan satu per satu atau impor sekaligus.'}</td></tr>`;
    const notYet = (cat) => students.filter((s) => !((counts[s.nim] || {})[cat])).length;
    $('#stuCount').textContent = students.length
      ? `${students.length} terdaftar. Belum mengumpulkan: Book Chapter ${notYet('book')}, Digital Product ${notYet('digital')}.`
      : '';
  }

  function parseImport(text) {
    return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
      const parts = l.split(/\t|;|,/).map((x) => x.trim());
      return { nim: parts[0], name: parts[1] || '', kelas: parts[2] || '' };
    }).filter((r) => /\d/.test(r.nim));
  }

  /* ---------- Pengaturan ---------- */
  function viewSettings() {
    const s = adm.data.settings;
    const card = (cat) => {
      const d = s.drawers[cat];
      return `<div class="set-card" data-set="${cat}">
        <h4>${icon(cat === 'book' ? 'book' : 'spark')}Laci ${CAT[cat].label}</h4>
        <label class="switch"><span>Laci dibuka untuk pengumpulan</span><input type="checkbox" data-k="open" ${d.open ? 'checked' : ''}><span class="track"></span></label>
        <label class="field"><span>Jadwal buka otomatis (dipakai saat laci dikunci)</span><input type="datetime-local" data-k="openAt" value="${esc(toLocalInput(d.openAt))}"></label>
        <label class="field"><span>Batas waktu (kosongkan bila tanpa batas)</span><input type="datetime-local" data-k="deadline" value="${esc(toLocalInput(d.deadline))}"></label>
        <div class="pair">
          <label class="field"><span>Jumlah file maks</span><input type="number" min="1" max="10" data-k="maxFiles" value="${d.maxFiles}"></label>
          <label class="field"><span>Ukuran maks (MB)</span><input type="number" min="1" max="50" data-k="maxMB" value="${d.maxMB}"></label>
        </div>
        <label class="field"><span>Format yang diterima</span><input type="text" data-k="extensions" value="${esc(d.extensions)}" placeholder="kosong = semua format"></label>
        <span class="hint-s">Pisahkan dengan koma, contoh: pdf, docx, mp4. Batas ukuran tertinggi 50 MB.</span>
      </div>`;
    };
    const links = adm.data.links || {};
    return `
      <form id="setForm">
        <div class="set-grid">
          ${card('book')}
          ${card('digital')}
          <div class="set-card">
            <h4>${icon('users')}Umum</h4>
            <label class="switch"><span>Hanya NIM terdaftar yang boleh mengumpulkan</span><input type="checkbox" id="setRoster" ${s.rosterRequired ? 'checked' : ''}><span class="track"></span></label>
            <label class="field"><span>Pengumuman di dinding (opsional)</span><textarea id="setAnn" rows="4" maxlength="500" placeholder="Misal: Book chapter wajib PDF, format nama file bebas.">${esc(s.announcement)}</textarea></label>
          </div>
        </div>
        <div class="actions" style="justify-content:flex-start;margin-top:16px">
          <button class="btn brass" type="submit" id="setSave">${icon('check')}<span>Simpan pengaturan</span></button>
        </div>
      </form>
      <div class="set-grid" style="margin-top:28px">
        <form class="set-card" id="pwForm" autocomplete="off">
          <h4>${icon('lock')}Ganti kata sandi admin</h4>
          <label class="field"><span>Kata sandi lama</span><input type="password" id="pwOld" required autocomplete="current-password"></label>
          <label class="field"><span>Kata sandi baru (min. 6 karakter)</span><input type="password" id="pwNew" required minlength="6" autocomplete="new-password"></label>
          <div><button class="btn small brass" type="submit">${icon('lock')}<span>Ganti kata sandi</span></button></div>
        </form>
        <div class="set-card">
          <h4>${icon('folder')}Penyimpanan</h4>
          ${DEMO ? '<p class="adm-p" style="margin:0">Mode demo tidak terhubung ke Google Drive. Isi <code>API_URL</code> di config.js untuk menyimpan file sungguhan.</p>'
            : `<p class="adm-p" style="margin:0">File tersimpan di Google Drive per laci dan per mahasiswa. Data tercatat di Google Sheets.</p>
               <div class="links-row">
                 ${links.folder ? `<a class="btn small ghost" href="${esc(links.folder)}" target="_blank" rel="noopener">${icon('folder')}<span>Buka folder Drive</span></a>` : ''}
                 ${links.spreadsheet ? `<a class="btn small ghost" href="${esc(links.spreadsheet)}" target="_blank" rel="noopener">${icon('sheet')}<span>Buka spreadsheet</span></a>` : ''}
               </div>`}
        </div>
      </div>`;
  }

  function bindAdmin() {
    $('#loginForm').addEventListener('submit', doLogin);
    $('#loginCancel').addEventListener('click', closeAdmin);
    $('#admClose').addEventListener('click', closeAdmin);
    $('#admRefresh').addEventListener('click', () => refreshAdmin());
    $('#admLogout').addEventListener('click', async () => {
      try { await api('adminLogout', { token: adm.token }); } catch (e) { /* abaikan */ }
      adm.token = ''; adm.data = null; sessionStorage.removeItem('laci_admin_token');
      closeAdmin();
      toast('Kamu sudah keluar dari panel admin.', 'ok');
    });
    [loginBox, adminBox].forEach((box) => box.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); closeAdmin(); }
      trapFocus(box, e);
    }));
    adminBackdrop.addEventListener('click', () => { if (!loginBox.hidden) closeAdmin(); });

    $('.ribbons').addEventListener('click', (e) => {
      const r = e.target.closest('.ribbon'); if (!r) return;
      adm.tab = r.dataset.tab; renderAdmin(); $('#adminBody').scrollTop = 0;
    });
    $('.ribbons').addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const tabs = $$('.ribbon'); const i = tabs.indexOf(document.activeElement); if (i < 0) return;
      const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      n.focus(); n.click();
    });

    const body = $('#adminBody');
    body.addEventListener('input', (e) => {
      const t = e.target;
      if (t.id === 'subQ') { adm.f.q = t.value; renderSubsTable(); }
      if (t.id === 'stuQ') { adm.sq = t.value; renderStudentsTable(); }
    });
    body.addEventListener('change', async (e) => {
      const t = e.target;
      if (t.id === 'subCat') { adm.f.cat = t.value; renderSubsTable(); return; }
      if (t.id === 'subSt') { adm.f.st = t.value; renderSubsTable(); return; }
      const tr = t.closest('tr[data-id]');
      if (!tr) return;
      const sub = adm.data.submissions.find((s) => s.id === tr.dataset.id);
      if (!sub) return;
      if (t.matches('[data-rev]')) {
        const v = t.checked;
        t.disabled = true;
        try {
          await adminCall('adminUpdateSubmission', { id: sub.id, reviewed: v });
          sub.reviewed = v;
          t.parentElement.lastChild.textContent = v ? 'Sudah' : 'Belum';
        } catch (err) { t.checked = !v; toast(err.message, 'err'); }
        t.disabled = false;
      }
      if (t.matches('[data-note]')) {
        try { await adminCall('adminUpdateSubmission', { id: sub.id, note: t.value }); sub.note = t.value; toast('Catatan disimpan.', 'ok', 1800); }
        catch (err) { toast(err.message, 'err'); }
      }
    });
    body.addEventListener('click', async (e) => {
      const t = e.target;
      if (t.closest('#csvBtn')) { exportCsv(); return; }
      const del = t.closest('[data-del]');
      if (del) {
        const sub = adm.data.submissions.find((s) => s.id === del.closest('tr').dataset.id);
        if (!sub || !window.confirm(`Hapus "${sub.fileName}" milik ${sub.name}?\nFile di Drive akan dipindahkan ke Sampah dan slot mahasiswa kembali kosong.`)) return;
        del.disabled = true;
        try {
          await adminCall('adminDeleteSubmission', { id: sub.id });
          adm.data.submissions = adm.data.submissions.filter((s) => s.id !== sub.id);
          Object.keys(statusCache).forEach((k) => delete statusCache[k]);
          renderSubsTable(); toast('Pengumpulan dihapus.', 'ok');
        } catch (err) { del.disabled = false; toast(err.message, 'err'); }
        return;
      }
      const tr = t.closest('tr[data-nim]');
      if (tr && t.closest('[data-edit]')) {
        const s = adm.data.students.find((x) => x.nim === tr.dataset.nim);
        $('#stuNim').value = s.nim; $('#stuName').value = s.name; $('#stuKelas').value = s.kelas || '';
        $('#stuName').focus();
        return;
      }
      if (tr && t.closest('[data-sdel]')) {
        const s = adm.data.students.find((x) => x.nim === tr.dataset.nim);
        if (!window.confirm(`Hapus ${s.name} (${s.nim}) dari daftar mahasiswa?\nBerkas yang sudah dikumpulkan tidak ikut terhapus.`)) return;
        try {
          await adminCall('adminDeleteStudent', { nim: s.nim });
          adm.data.students = adm.data.students.filter((x) => x.nim !== s.nim);
          renderStudentsTable(); toast('Mahasiswa dihapus dari daftar.', 'ok');
        } catch (err) { toast(err.message, 'err'); }
        return;
      }
      const reg = t.closest('[data-reg]');
      if (tr && reg) {
        reg.disabled = true;
        try {
          await adminCall('adminSaveStudent', { nim: tr.dataset.nim, name: reg.dataset.name, kelas: '' });
          adm.data.students.push({ nim: tr.dataset.nim, name: reg.dataset.name, kelas: '' });
          renderStudentsTable(); toast('Mahasiswa didaftarkan.', 'ok');
        } catch (err) { reg.disabled = false; toast(err.message, 'err'); }
        return;
      }
      if (t.closest('#impBtn')) {
        const rows = parseImport($('#impText').value);
        if (!rows.length) { toast('Tidak ada baris yang bisa dibaca. Gunakan format: NIM, Nama, Kelas.', 'err'); return; }
        const mode = $('#impMode').value;
        if (mode === 'replace' && !window.confirm(`Ganti seluruh daftar dengan ${rows.length} mahasiswa ini?`)) return;
        const btn = t.closest('#impBtn'); btn.disabled = true;
        try {
          const r = await adminCall('adminImportStudents', { rows, mode });
          toast(`${r.added} ditambahkan, ${r.updated} diperbarui${r.skipped ? `, ${r.skipped} dilewati karena tidak valid` : ''}.`, 'ok', 5000);
          await refreshAdmin(true);
        } catch (err) { toast(err.message, 'err'); }
        btn.disabled = false;
      }
    });
    body.addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const btn = f.querySelector('button[type="submit"]');
      if (f.id === 'stuForm') {
        const nim = cleanNim($('#stuNim').value), name = $('#stuName').value.trim(), kelas = $('#stuKelas').value.trim();
        if (!nimOk(nim)) { toast('NIM tidak valid.', 'err'); return; }
        if (!nameOk(name)) { toast('Nama minimal 3 huruf.', 'err'); return; }
        btn.disabled = true;
        try {
          await adminCall('adminSaveStudent', { nim, name, kelas });
          const ex = adm.data.students.find((s) => s.nim === nim);
          if (ex) Object.assign(ex, { name, kelas }); else adm.data.students.push({ nim, name, kelas });
          f.reset(); renderStudentsTable(); $('#stuNim').focus();
          toast(ex ? 'Data mahasiswa diperbarui.' : 'Mahasiswa ditambahkan.', 'ok');
        } catch (err) { toast(err.message, 'err'); }
        btn.disabled = false;
      }
      if (f.id === 'setForm') {
        const drawers = {};
        $$('[data-set]', f).forEach((card) => {
          const get = (k) => card.querySelector(`[data-k="${k}"]`);
          const dl = get('deadline').value;
          const oa = get('openAt').value;
          drawers[card.dataset.set] = {
            open: get('open').checked,
            openAt: oa ? new Date(oa).toISOString() : '',
            deadline: dl ? new Date(dl).toISOString() : '',
            maxFiles: get('maxFiles').value,
            maxMB: get('maxMB').value,
            extensions: get('extensions').value
          };
        });
        btn.disabled = true;
        try {
          const r = await adminCall('adminSaveSettings', { settings: { drawers, rosterRequired: $('#setRoster').checked, announcement: $('#setAnn').value } });
          adm.data.settings = r.settings; adm.data.config = r.config;
          applyConfig(r.config);
          Object.keys(statusCache).forEach((k) => delete statusCache[k]);
          renderAdmin();
          toast('Pengaturan disimpan.', 'ok');
        } catch (err) { toast(err.message, 'err'); }
        btn.disabled = false;
      }
      if (f.id === 'pwForm') {
        btn.disabled = true;
        try {
          await adminCall('adminChangePassword', { oldPassword: $('#pwOld').value, newPassword: $('#pwNew').value });
          f.reset(); toast('Kata sandi admin diganti.', 'ok');
        } catch (err) { toast(err.message, 'err'); }
        btn.disabled = false;
      }
    });
  }

  /* ---------------------------------------------------------------
   * MULAI
   * ------------------------------------------------------------- */
  function init() {
    Sound.init();
    decoratePapers();
    applyConfig();
    startClock();
    bindFolder();
    bindBooks();
    bindAdmin();
    if (DEMO && !sessionStorage.getItem('laci_demo_hide')) {
      $('#demoRibbon').hidden = false;
      $('#demoClose').addEventListener('click', () => { $('#demoRibbon').hidden = true; sessionStorage.setItem('laci_demo_hide', '1'); });
    }
    api('config').then((c) => applyConfig(c)).catch((e) => toast('Pengaturan laci belum termuat: ' + e.message, 'err', 7000));
    // Perbarui status kunci laci bila batas waktu lewat saat halaman terbuka
    setInterval(() => applyConfig(), 30000);
  }
  init();
})();
