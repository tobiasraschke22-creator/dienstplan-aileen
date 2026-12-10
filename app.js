/* Dienstplan – App (ohne Server: alle Daten bleiben auf dem Gerät) */
'use strict';
(function () {
  const APP_VERSION = '1.3.0';

  /* ---------- Helfer ---------- */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const pad = (n) => String(n).padStart(2, '0');
  const DAY = 24 * 3600000;
  const WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const fmtTime = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });
  const fmtDM = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'numeric' });
  const fmtLong = new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  const noMQ = { matches: false, addEventListener() {} };
  const darkMQ = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : noMQ;
  const calmMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : noMQ;
  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});

  const ICONS = {
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    camera: '<path d="M4.5 8.5h3l1.6-2.5h5.8l1.6 2.5h3a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18V10a1.5 1.5 0 0 1 1.5-1.5z"/><circle cx="12" cy="13.5" r="3.4"/>',
    pencil: '<path d="M4.5 19.5l1-4.2L16 4.8a2.1 2.1 0 0 1 3 3L8.6 18.3z"/><path d="M14.2 6.6l3 3"/>',
    cog: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6"/>',
    xmark: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    share: '<path d="M8.5 9.5H7a1.5 1.5 0 0 0-1.5 1.5v8A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 17 9.5h-1.5"/><path d="M12 14.5V3.5M8.5 7L12 3.5 15.5 7"/>',
  };
  function h(tag, attrs) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const k of Object.keys(attrs)) {
        const v = attrs[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    for (let i = 2; i < arguments.length; i++) {
      const kids = [].concat(arguments[i]);
      for (const kid of kids) {
        if (kid === null || kid === undefined || kid === false) continue;
        el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
      }
    }
    return el;
  }
  function icon(name, cls) {
    const el = h('span', { class: 'ico' + (cls ? ' ' + cls : ''), 'aria-hidden': 'true' });
    el.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || '') + '</svg>';
    return el;
  }
  const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const mondayOf = (d) => { const x = dayStart(d); return addDays(x, -((x.getDay() + 6) % 7)); };
  const isoDate = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const hhmm = (d) => pad(d.getHours()) + ':' + pad(d.getMinutes());
  function parseDate(s) { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  const isMidnight = (d) => d.getHours() === 0 && d.getMinutes() === 0;
  /** „18:00–22:00“, „17:15–07:35 (+1)“ – bei mehreren Tagen „07:35 – So 11.10. 07:35“ */
  function range(sMs, eMs) {
    const s = new Date(sMs), e = new Date(eMs);
    let end = fmtTime.format(e);
    const days = Math.round((dayStart(e) - dayStart(s)) / DAY);
    if (days === 1 && isMidnight(e)) end = '24:00';
    else if (days === 1 && hhmm(e) <= hhmm(s)) end += ' (+1)';
    else if (days >= 1) return fmtTime.format(s) + ' – ' + WD[(e.getDay() + 6) % 7] + ' ' + fmtDM.format(e) + ' ' + end;
    return fmtTime.format(s) + '–' + end;
  }

  /* ---------- Erscheinungsbild (pro Gerät) ---------- */
  const readPref = (key, def) => { try { return localStorage.getItem('dienstplan-' + key) || def; } catch (e) { return def; } };
  const writePref = (key, v) => { try { localStorage.setItem('dienstplan-' + key, v); } catch (e) { /* egal */ } };
  const ND_BG = { light: '#f2f2f2', dark: '#000000' };
  function applyTheme() {
    const root = document.documentElement;
    const t = readPref('theme', 'auto');
    if (t === 'auto') delete root.dataset.theme; else root.dataset.theme = t;
    const nd = readPref('design', 'standard') === 'nothing';
    if (nd) root.dataset.design = 'nothing'; else delete root.dataset.design;
    if (readPref('size', 'normal') === 'large') root.dataset.size = 'large'; else delete root.dataset.size;
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
      if (!m.dataset.orig) m.dataset.orig = m.getAttribute('content');
      const dunkel = t === 'dark' || (t === 'auto' && /dark/.test(m.getAttribute('media') || ''));
      m.setAttribute('content', nd ? ND_BG[dunkel ? 'dark' : 'light'] : (t === 'auto' ? m.dataset.orig : (t === 'dark' ? '#10131c' : '#edeff4')));
    });
  }
  applyTheme();
  if (darkMQ.addEventListener) darkMQ.addEventListener('change', applyTheme);

  /* ---------- Zustand und Server ---------- */
  const S = { dienst: null, dpMonat: null, dpTag: null, dpf: null, dpAnsicht: 'monat', dpJahr: null, dpMulti: null, warn: [] };
  class AppError extends Error { constructor(code, msg, status) { super(msg); this.code = code; this.status = status || 0; } }

  /* ---------- Meldungen, Fenster, Knöpfe ---------- */
  let toastTimer = null;
  function toast(msg, isError) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.toggle('error', !!isError);
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), isError ? 5000 : 2600);
  }
  function openSheet(sel) {
    const d = $(sel);
    d.style.transform = '';
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  }
  function closeSheet(d) {
    const done = () => { d.classList.remove('closing'); if (typeof d.close === 'function') d.close(); else d.removeAttribute('open'); };
    if (calmMQ.matches || !d.open) { done(); return; }
    d.classList.add('closing');
    setTimeout(done, 230);
  }
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest && ev.target.closest('[data-close]');
    if (b) closeSheet(b.closest('dialog'));
  });
  document.addEventListener('cancel', (ev) => { if (ev.target.matches && ev.target.matches('dialog.sheet')) { ev.preventDefault(); closeSheet(ev.target); } }, true);
  document.addEventListener('click', (ev) => { if (ev.target.matches && ev.target.matches('dialog.sheet')) closeSheet(ev.target); });

  /** Knopf, der erst nach einem zweiten Tippen auslöst */
  function armed(label, armedLabel, fn) {
    const b = h('button', { class: 'btn small danger', type: 'button' }, label);
    let timer = null;
    b.addEventListener('click', () => {
      if (b.classList.contains('armed')) { clearTimeout(timer); b.classList.remove('armed'); b.textContent = label; fn(); return; }
      b.classList.add('armed'); b.textContent = armedLabel;
      timer = setTimeout(() => { b.classList.remove('armed'); b.textContent = label; }, 4000);
    });
    return b;
  }
  function copyRow(value, label) {
    const input = h('input', { type: 'text', readonly: true, value, 'aria-label': label });
    const btn = h('button', { class: 'btn small', type: 'button' }, 'Kopieren');
    btn.addEventListener('click', async () => {
      let ok = false;
      try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(value); ok = true; } } catch (e) { ok = false; }
      if (!ok) { input.focus(); input.select(); try { ok = document.execCommand('copy'); } catch (e) { ok = false; } }
      toast(ok ? 'Kopiert' : 'Bitte markieren und von Hand kopieren');
    });
    return h('div', { class: 'copyrow' }, input, btn);
  }
  const seite = () => $('#dp-app');
  const nachOben = () => window.scrollTo(0, 0);

  /** Feiertage in Berlin (wie auf dem Server): Name oder '' – dazu Heiligabend und Silvester */
  const feiCache = {};
  function feiertageBerlin(y) {
    if (feiCache[y]) return feiCache[y];
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const hh = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - hh - k) % 7, m = Math.floor((a + 11 * hh + 22 * l) / 451);
    const mon = Math.floor((hh + l - 7 * m + 114) / 31), tag = ((hh + l - 7 * m + 114) % 31) + 1;
    const ost = new Date(y, mon - 1, tag);
    const t = {};
    t[isoDate(new Date(y, 0, 1))] = 'Neujahr'; t[isoDate(new Date(y, 2, 8))] = 'Frauentag'; t[isoDate(addDays(ost, -2))] = 'Karfreitag';
    t[isoDate(addDays(ost, 1))] = 'Ostermontag'; t[isoDate(new Date(y, 4, 1))] = 'Tag der Arbeit'; t[isoDate(addDays(ost, 39))] = 'Christi Himmelfahrt';
    t[isoDate(addDays(ost, 50))] = 'Pfingstmontag'; t[isoDate(new Date(y, 9, 3))] = 'Tag der Deutschen Einheit';
    t[isoDate(new Date(y, 11, 25))] = '1. Weihnachtstag'; t[isoDate(new Date(y, 11, 26))] = '2. Weihnachtstag';
    return (feiCache[y] = t);
  }

  /* ---------- Daten auf dem Gerät ----------
     Ersetzt den Server: api(body) macht dasselbe wie die frühere api.php (gleiche Aufgaben, gleiche Regeln),
     speichert aber im Gerätespeicher (localStorage). Dienste: je Tag einer – ruf, f1, spaet (= F2), frei. */
  const DB_KEY = 'dienstplan-daten';
  const TYPEN = { ruf: 'Rufdienst', f1: 'F1', spaet: 'F2', frei: 'Frei', urlaub: 'Urlaub' };
  const regelnStart = () => ({ ruf: ['17:15', '07:35'], ruf_frei: ['07:35', '07:35'], f1: ['08:30', '16:42'], spaet: ['09:06', '17:18'], frei: ['07:35', '15:36'], urlaub: ['00:00', '00:00'] });
  const zeitOk = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  const nowSek = () => Math.floor(Date.now() / 1000);
  const tsAt = (datum, hm) => { const p = datum.split('-').map(Number), t = hm.split(':').map(Number); return Math.round(new Date(p[0], p[1] - 1, p[2], t[0], t[1], 0).getTime() / 1000); };
  const intOrNull = (v) => (typeof v === 'number' && isFinite(v) ? Math.round(v) : (typeof v === 'string' && /^\d{1,11}$/.test(v) ? Number(v) : null));
  const bad = (msg) => new AppError('invalid', msg, 400);

  /** Einstellungen der App (Erinnerungen, Ruhezeit, Urlaub, Sicherung) – streng = Fehler bei ungültigen Werten, sonst still ignoriert */
  const einstStart = () => ({ erinnerung: true, uhr: '19:30', weck: 120, ruhe: 11, urlaub: 30, sichTage: 30, sichIcs: false, sicherung: 0, start: nowSek() });
  function einstPruefen(src, basis, streng) {
    const e = Object.assign({}, basis), s = obj(src);
    const fehler = (m) => { if (streng) throw bad(m); };
    if ('erinnerung' in s) { if (typeof s.erinnerung === 'boolean') e.erinnerung = s.erinnerung; else fehler('Erinnerung: ja oder nein.'); }
    if ('sichIcs' in s) { if (typeof s.sichIcs === 'boolean') e.sichIcs = s.sichIcs; else fehler('Sicherung mit ICS: ja oder nein.'); }
    if ('uhr' in s) { if (zeitOk(s.uhr)) e.uhr = s.uhr; else fehler('Bitte die Uhrzeit als hh:mm angeben.'); }
    [['weck', 0, 300, 'Wecker-Vorschlag: 0 bis 300 Minuten.'], ['ruhe', 6, 16, 'Ruhezeit: 6 bis 16 Stunden.'], ['urlaub', 0, 60, 'Urlaubstage: 0 bis 60.'], ['sichTage', 0, 365, 'Sicherungs-Erinnerung: 0 bis 365 Tage.']].forEach((r) => {
      if (!(r[0] in s)) return;
      const v = s[r[0]];
      if (typeof v === 'number' && isFinite(v) && v >= r[1] && v <= r[2]) e[r[0]] = Math.round(v); else fehler(r[3]);
    });
    ['sicherung', 'start'].forEach((k) => { if (k in s && intOrNull(s[k]) !== null && !streng) e[k] = intOrNull(s[k]); });
    return e;
  }
  const datumForm = (t) => typeof t === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t);
  const tauschOk = (x) => x && typeof x === 'object' && typeof x.id === 'string' && datumForm(x.tag) && typeof x.mit === 'string' && x.mit && (x.art === 'uebernommen' || x.art === 'abgegeben');

  function dbLoad() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(DB_KEY) || 'null'); } catch (e) { d = null; }
    d = obj(d);
    const regeln = regelnStart();
    Object.keys(regeln).forEach((k) => { const r = obj(d.regeln)[k]; if (Array.isArray(r) && r.length === 2) regeln[k] = [String(r[0]), String(r[1])]; });
    const muster = {};
    ['ruf', 'f1', 'spaet'].forEach((t) => { if (Array.isArray(obj(d.muster)[t])) muster[t] = d.muster[t]; });
    const wunsch = {};
    Object.keys(obj(d.wunsch)).forEach((k) => { if (datumForm(k) && d.wunsch[k]) wunsch[k] = true; });
    const tausch = (Array.isArray(d.tausch) ? d.tausch : []).filter(tauschOk).map((x) => ({ id: x.id, tag: x.tag, mit: String(x.mit).slice(0, 40), art: x.art, notiz: String(x.notiz || '').slice(0, 120), offen: x.offen !== false })).slice(-300);
    const neuStart = !(d.einst && intOrNull(d.einst.start));
    const einst = einstPruefen(d.einst, einstStart(), false);
    return { regeln, tage: obj(d.tage), gerufen: Array.isArray(d.gerufen) ? d.gerufen : [], muster, wunsch, tausch, einst, _neu: neuStart };
  }
  function isoWoche(d) {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dn = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - dn + 3);
    const first = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
    return t.getUTCFullYear() + '-W' + pad(1 + Math.round(((t - first) / DAY - 3 + ((first.getUTCDay() + 6) % 7)) / 7));
  }
  function dbSave(d) {
    const alt = isoDate(new Date(Date.now() - 730 * DAY));
    Object.keys(d.tage).forEach((t) => { if (t < alt) delete d.tage[t]; });
    d.gerufen = d.gerufen.filter((g) => g && g.tag >= alt);
    Object.keys(d.wunsch).forEach((t) => { if (t < alt) delete d.wunsch[t]; });
    d.tausch = d.tausch.filter((x) => x.offen || x.tag >= alt);
    delete d._neu;
    try {
      // vor dem ersten Speichern einer Woche: Kopie des bisherigen Standes (die letzten 4 Wochen bleiben)
      const kw = isoWoche(new Date()), kwKey = DB_KEY + '-kopie-' + kw;
      if (!localStorage.getItem(kwKey) && localStorage.getItem(DB_KEY)) {
        localStorage.setItem(kwKey, localStorage.getItem(DB_KEY));
        Object.keys(localStorage).filter((k) => k.indexOf(DB_KEY + '-kopie-') === 0).sort().slice(0, -4).forEach((k) => localStorage.removeItem(k));
      }
      localStorage.setItem(DB_KEY, JSON.stringify(d));
    } catch (e) { throw new AppError('speicher', 'Speichern hat nicht geklappt (Speicher voll oder gesperrt).'); }
  }
  function zeitenVon(datum, typ, regeln) {
    const r = typ === 'ruf' && dienstGelb(datum) ? regeln.ruf_frei : regeln[typ];
    const s = tsAt(datum, r[0]);
    let e = tsAt(datum, r[1]);
    if (e <= s) { const p = datum.split('-').map(Number); e = tsAt(isoDate(new Date(p[0], p[1] - 1, p[2] + 1)), r[1]); }
    return [s, e];
  }
  function umrechnen(d) {
    const heute = isoDate(new Date());
    Object.keys(d.tage).forEach((t) => {
      const x = d.tage[t];
      if (t >= heute && x && d.regeln[x.typ]) { const z = zeitenVon(t, x.typ, d.regeln); x.s = z[0]; x.e = z[1]; }
    });
  }
  function datumOk(t) {
    if (typeof t !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(t)) return false;
    const p = t.split('-').map(Number), dd = new Date(p[0], p[1] - 1, p[2]);
    if (dd.getFullYear() !== p[0] || dd.getMonth() !== p[1] - 1 || dd.getDate() !== p[2]) return false;
    const ms = dd.getTime() + 12 * 3600000;
    return ms > Date.now() - 800 * DAY && ms < Date.now() + 800 * DAY;
  }
  const laeuftSeit = (d) => { const g = d.gerufen.find((x) => !x.e); return g ? Number(g.s) : null; };
  const dbOut = (d) => ({ regeln: d.regeln, tage: d.tage, gerufen: d.gerufen, laeuft: laeuftSeit(d), muster: d.muster, wunsch: d.wunsch, tausch: d.tausch, einst: d.einst, version: APP_VERSION });
  const kopie = (x) => JSON.parse(JSON.stringify(x));

  /* ICS (Kalenderdatei für Google Kalender) */
  const icsText = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\r\n|\n|\r/g, '\\n');
  const icsDt = (ts) => new Date(ts * 1000).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  function icsFalten(line) {
    const enc = new TextEncoder();
    if (enc.encode(line).length <= 75) return line;
    let out = '', cur = '', len = 0;
    for (const ch of line.match(/\\.|[\s\S]/gu)) {
      const b = enc.encode(ch).length;
      if (len + b > 75) { out += cur + '\r\n '; cur = ''; len = 1; }
      cur += ch; len += b;
    }
    return out + cur;
  }
  function icsBauen(d, von, bis, wahl, mitGerufen) {
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Dienstplan//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Dienstplan', 'X-WR-TIMEZONE:Europe/Berlin'];
    const stamp = icsDt(nowSek());
    let n = 0;
    Object.keys(d.tage).sort().forEach((tag) => {
      const x = d.tage[tag];
      if (tag < von || tag > bis || !x || !TYPEN[x.typ] || wahl.indexOf(x.typ) < 0) return;
      if (x.typ === 'urlaub') {
        const ganz = (k) => k.replace(/-/g, '');
        L.push('BEGIN:VEVENT', 'UID:dienst-' + tag + '@dienstplan.app', 'DTSTAMP:' + stamp, 'DTSTART;VALUE=DATE:' + ganz(tag), 'DTEND;VALUE=DATE:' + ganz(isoDate(addDays(parseDate(tag), 1))), 'SUMMARY:Urlaub', 'TRANSP:TRANSPARENT', 'END:VEVENT'); n++;
        return;
      }
      L.push('BEGIN:VEVENT', 'UID:dienst-' + tag + '@dienstplan.app', 'DTSTAMP:' + stamp, 'DTSTART:' + icsDt(x.s), 'DTEND:' + icsDt(x.e), 'SUMMARY:' + icsText(TYPEN[x.typ]));
      if (x.typ === 'frei') L.push('TRANSP:TRANSPARENT');
      L.push('END:VEVENT'); n++;
    });
    if (mitGerufen) {
      d.gerufen.forEach((g) => {
        if (!g.e || !g.s || g.tag < von || g.tag > bis) return;
        const min = Math.round((g.e - g.s) / 60);
        L.push('BEGIN:VEVENT', 'UID:gerufen-' + String(g.id).replace(/[^a-z0-9]/g, '') + '@dienstplan.app', 'DTSTAMP:' + stamp, 'DTSTART:' + icsDt(g.s), 'DTEND:' + icsDt(g.e),
          'SUMMARY:Gerufen', 'DESCRIPTION:' + icsText('Einsatz: ' + Math.floor(min / 60) + ' Std ' + (min % 60) + ' Min'), 'END:VEVENT'); n++;
      });
    }
    L.push('END:VCALENDAR');
    return [L.map(icsFalten).join('\r\n') + '\r\n', n];
  }
  /** Abo-Kalender von NununuMe einlesen: Dienste (UID dienst-DATUM@…) und Einsätze (UID gerufen-…) */
  function icsLesen(text) {
    text = String(text).replace(/\r?\n[ \t]/g, '');
    const zeit = (v) => {
      const md = /^(\d{4})(\d{2})(\d{2})$/.exec(String(v || '').trim());
      if (md) return Math.round(new Date(Number(md[1]), Number(md[2]) - 1, Number(md[3])).getTime() / 1000);
      const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(String(v || '').trim());
      if (!m) return null;
      const a = m.slice(1, 7).map(Number);
      return Math.round((m[7] === 'Z' ? Date.UTC(a[0], a[1] - 1, a[2], a[3], a[4], a[5]) : new Date(a[0], a[1] - 1, a[2], a[3], a[4], a[5]).getTime()) / 1000);
    };
    const tage = {}, gerufen = [];
    let skip = 0;
    text.split('BEGIN:VEVENT').slice(1).forEach((blk) => {
      if (blk.indexOf('END:VEVENT') < 0) return;
      const f = {};
      blk.split(/\r?\n/).forEach((line) => { const m = /^(UID|DTSTART|DTEND|SUMMARY)[^:]*:(.*)$/.exec(line); if (m) f[m[1]] = m[2].trim(); });
      const s = zeit(f.DTSTART), e = zeit(f.DTEND), uid = f.UID || '', sum = String(f.SUMMARY || '').replace(/\\,/g, ',').toLowerCase();
      if (s === null || e === null || e <= s) { skip++; return; }
      let m = /^dienst-(\d{4}-\d{2}-\d{2})@/.exec(uid);
      if (m) {
        const typ = sum === 'rufdienst' ? 'ruf' : (sum === 'f1' ? 'f1' : (sum === 'f2' || sum === 'spätdienst' || sum === 'spaetdienst' ? 'spaet' : (sum === 'frei' ? 'frei' : (sum === 'urlaub' ? 'urlaub' : null))));
        const p = m[1].split('-').map(Number), dd = new Date(p[0], p[1] - 1, p[2]);
        if (!typ || dd.getMonth() !== p[1] - 1) { skip++; return; }
        tage[m[1]] = { typ, s, e };
        return;
      }
      m = /^gerufen-([a-z0-9]+)@/.exec(uid);
      if (m) gerufen.push({ id: m[1], tag: isoDate(new Date(s * 1000)), s, e }); else skip++;
    });
    return [tage, gerufen, skip];
  }
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(6))).map((b) => pad(b.toString(16))).join('');

  /** Wie früher die Server-Aufgaben: api({ action, … }) → { dienstplan, … } oder Fehler */
  async function api(body) {
    const a = body && body.action ? body.action : 'get';
    const d = dbLoad();
    const neu = !!d._neu;
    delete d._neu;
    const now = nowSek();
    let extra = {}, aendern = true;
    if (a === 'get') aendern = false;
    else if (a === 'dienst_set') {
      const tag = body.datum, typ = typeof body.typ === 'string' ? body.typ : '';
      if (!datumOk(tag)) throw bad('Ungültiger Tag.');
      if (typ === '') delete d.tage[tag];
      else if (!TYPEN[typ]) throw bad('Unbekannte Dienstart.');
      else if (typ !== 'ruf' && dienstGelb(tag)) throw bad('An Wochenenden und Feiertagen gibt es nur den Rufdienst (24 Stunden).');
      else { const z = zeitenVon(tag, typ, d.regeln); d.tage[tag] = { typ, s: z[0], e: z[1] }; }
    } else if (a === 'dienst_set_mehrere') {
      const typ = typeof body.typ === 'string' ? body.typ : '', liste = Array.isArray(body.tage) ? body.tage : [];
      if (typ !== '' && !TYPEN[typ]) throw bad('Unbekannte Dienstart.');
      if (!liste.length || liste.length > 62) throw bad('Bitte 1 bis 62 Tage auswählen.');
      let gesetzt = 0, uebersprungen = 0;
      liste.forEach((tag) => {
        if (!datumOk(tag)) { uebersprungen++; return; }
        if (typ === '') { if (d.tage[tag]) { delete d.tage[tag]; gesetzt++; } return; }
        if (typ !== 'ruf' && dienstGelb(tag)) { uebersprungen++; return; }
        const z = zeitenVon(tag, typ, d.regeln); d.tage[tag] = { typ, s: z[0], e: z[1] }; gesetzt++;
      });
      extra = { gesetzt, uebersprungen };
    } else if (a === 'dienst_set_viele') {
      const typ = typeof body.typ === 'string' ? body.typ : '', liste = Array.isArray(body.tage) ? body.tage : [], muster = Array.isArray(body.muster) ? body.muster : [];
      if (!TYPEN[typ] || typ === 'frei' || typ === 'urlaub') throw bad('Unbekannte Liste.');
      if (!liste.length || liste.length > 31 || muster.length > 31) throw bad('Bitte 1 bis 31 Tage auswählen.');
      if (muster.some((m) => typeof m !== 'string' || m.length > 3200 || !/^[A-Za-z0-9+/]+=*$/.test(m))) throw bad('Ungültiges Namensmuster.');
      let ok = 0; const skip = [];
      liste.forEach((tag) => {
        if (!datumOk(tag) || (typ !== 'ruf' && dienstGelb(tag))) { skip.push(typeof tag === 'string' ? tag : ''); return; }
        const z = zeitenVon(tag, typ, d.regeln); d.tage[tag] = { typ, s: z[0], e: z[1] }; ok++;
      });
      if (muster.length) d.muster[typ] = (d.muster[typ] || []).concat(muster).slice(-12);
      extra = { uebernommen: ok, uebersprungen: skip };
    } else if (a === 'dienst_gerufen') {
      if (body.an) {
        if (laeuftSeit(d) !== null) throw bad('Die Stoppuhr läuft schon.');
        let tag = isoDate(new Date());
        Object.keys(d.tage).forEach((t) => { const x = d.tage[t]; if (x && x.typ === 'ruf' && x.s <= now && now < x.e) tag = t; });
        const vor = intOrNull(body.vor) || 0;
        if (vor < 0 || vor > 720) throw bad('„Vor wie vielen Minuten“: 0 bis 720.');
        d.gerufen.push({ id: newId(), tag, s: now - vor * 60, e: null });
      } else d.gerufen.forEach((g) => { if (!g.e) g.e = Math.max(now, Number(g.s) + 60); });
    } else if (a === 'dienst_gerufen_beginn') {
      const g = d.gerufen.find((x) => !x.e), s = intOrNull(body.s);
      if (!g) throw bad('Es läuft gerade kein Einsatz.');
      if (s === null || s > now || s < now - 12 * 3600) throw bad('Der Beginn muss in den letzten 12 Stunden liegen.');
      g.s = s; g.tag = isoDate(new Date(s * 1000));
    } else if (a === 'dienst_gerufen_neu') {
      const s = intOrNull(body.s), e = intOrNull(body.e);
      if (s === null || e === null || e <= s || e - s > 24 * 3600) throw bad('Bitte Anfang und Ende prüfen (höchstens 24 Stunden).');
      if (e > now + 300) throw bad('Ein Einsatz kann nicht in der Zukunft liegen.');
      if (s < now - 400 * 86400) throw bad('Der Einsatz liegt zu weit zurück.');
      d.gerufen.push({ id: newId(), tag: isoDate(new Date(s * 1000)), s, e });
    } else if (a === 'dienst_gerufen_set' || a === 'dienst_gerufen_weg') {
      const i = d.gerufen.findIndex((g) => g.id === body.id);
      if (i < 0) throw bad('Diesen Einsatz gibt es nicht mehr.');
      if (a === 'dienst_gerufen_weg') d.gerufen.splice(i, 1);
      else {
        const s = intOrNull(body.s), e = intOrNull(body.e);
        if (s === null || e === null || e <= s || e - s > 24 * 3600 || s < now - 400 * 86400 || e > now + 86400) throw bad('Bitte Anfang und Ende prüfen (höchstens 24 Stunden).');
        d.gerufen[i].s = s; d.gerufen[i].e = e; d.gerufen[i].tag = isoDate(new Date(s * 1000));
      }
    } else if (a === 'dienst_einstellen') {
      if (!body.regeln || typeof body.regeln !== 'object') throw bad('Ungültige Zeiten.');
      Object.keys(body.regeln).forEach((k) => {
        const v = body.regeln[k];
        if (!d.regeln[k] || !Array.isArray(v) || v.length !== 2 || !zeitOk(v[0]) || !zeitOk(v[1])) throw bad('Bitte die Zeiten als hh:mm angeben.');
        d.regeln[k] = [v[0], v[1]];
      });
      umrechnen(d);
    } else if (a === 'urlaub_zeitraum') {
      const von = body.von, bis = body.bis;
      if (!datumOk(von) || !datumOk(bis) || bis < von) throw bad('Bitte von und bis wählen (von ≤ bis).');
      if ((parseDate(bis) - parseDate(von)) > 62 * DAY) throw bad('Höchstens 63 Tage auf einmal.');
      let gesetzt = 0, ersetzt = 0, entfernt = 0;
      for (let t = parseDate(von); isoDate(t) <= bis; t = addDays(t, 1)) {
        const k = isoDate(t), x = d.tage[k];
        if (body.an) {
          if (dienstGelb(k)) continue;
          if (x && x.typ !== 'urlaub') ersetzt++;
          const z = zeitenVon(k, 'urlaub', d.regeln); d.tage[k] = { typ: 'urlaub', s: z[0], e: z[1] }; gesetzt++;
        } else if (x && x.typ === 'urlaub') { delete d.tage[k]; entfernt++; }
      }
      extra = { gesetzt, ersetzt, entfernt };
    } else if (a === 'einstellungen') {
      d.einst = einstPruefen(body.einst, d.einst, true);
    } else if (a === 'sicherung_ok') {
      d.einst.sicherung = now;
    } else if (a === 'wunsch_set') {
      if (!datumOk(body.datum)) throw bad('Ungültiger Tag.');
      if (body.an) d.wunsch[body.datum] = true; else delete d.wunsch[body.datum];
    } else if (a === 'tausch_neu') {
      const mit = typeof body.mit === 'string' ? body.mit.trim() : '', notiz = typeof body.notiz === 'string' ? body.notiz.trim() : '';
      if (!datumOk(body.tag)) throw bad('Ungültiger Tag.');
      if (!mit || mit.length > 40) throw bad('Bitte einen Namen eintragen (höchstens 40 Zeichen).');
      if (body.art !== 'uebernommen' && body.art !== 'abgegeben') throw bad('Bitte wählen: übernommen oder abgegeben.');
      if (notiz.length > 120) throw bad('Die Notiz ist zu lang (höchstens 120 Zeichen).');
      if (d.tausch.length >= 300) throw bad('Das Tausch-Buch ist voll (300 Einträge) – bitte alte löschen.');
      d.tausch.push({ id: newId(), tag: body.tag, mit, art: body.art, notiz, offen: true });
    } else if (a === 'tausch_offen' || a === 'tausch_weg') {
      const i = d.tausch.findIndex((x) => x.id === body.id);
      if (i < 0) throw bad('Diesen Tausch gibt es nicht mehr.');
      if (a === 'tausch_weg') d.tausch.splice(i, 1); else d.tausch[i].offen = !!body.offen;
    } else if (a === 'ics') {
      aendern = false;
      const von = body.von, bis = body.bis, typen = (Array.isArray(body.typen) ? body.typen : []).filter((t) => TYPEN[t]);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(von || '') || !/^\d{4}-\d{2}-\d{2}$/.test(bis || '') || bis < von) throw bad('Bitte einen Zeitraum wählen (von ≤ bis).');
      if ((parseDate(bis) - parseDate(von)) > 400 * DAY) throw bad('Der Zeitraum darf höchstens ein Jahr lang sein.');
      if (!typen.length && !body.gerufen) throw bad('Bitte mindestens eine Art auswählen.');
      const r = icsBauen(d, von, bis, typen, !!body.gerufen);
      extra = { ics: r[0], anzahl: r[1], name: 'dienstplan-' + von + (bis !== von ? '_bis_' + bis : '') + '.ics' };
    } else if (a === 'uebernehmen') {
      let text = typeof body.text === 'string' ? body.text : '';
      const url = typeof body.url === 'string' ? body.url.trim().replace(/^webcal:/i, 'https:') : '';
      if (!text && url) {
        if (!/^https?:\/\/\S+$/i.test(url)) throw bad('Das ist keine gültige Adresse.');
        try { const r = await fetch(url, { cache: 'no-store' }); text = await r.text(); } catch (e) { text = ''; }
        if (!text) throw bad('Die Adresse ließ sich nicht abrufen. Tipp: die .ics-Datei wählen.');
      }
      if (text.indexOf('BEGIN:VCALENDAR') < 0) throw bad('Das sieht nicht nach einem Kalender aus (BEGIN:VCALENDAR fehlt).');
      const r = icsLesen(text), tage = r[0], ger = r[1];
      if (!Object.keys(tage).length && !ger.length) throw bad('Im Kalender wurden keine Dienste gefunden.');
      const vorhanden = new Set(d.gerufen.map((g) => g.id));
      let neuG = 0;
      ger.forEach((g) => { if (!vorhanden.has(g.id)) { d.gerufen.push(g); neuG++; } });
      Object.keys(tage).forEach((t) => { d.tage[t] = tage[t]; });
      extra = { dienste: Object.keys(tage).length, einsaetze: neuG, uebersprungen: r[2] };
    } else if (a === 'export') {
      aendern = false; extra = { daten: kopie(d) };
    } else if (a === 'import') {
      const x = body.daten;
      if (!x || typeof x !== 'object' || !x.tage || typeof x.tage !== 'object') throw bad('Das ist keine Sicherungsdatei dieser App.');
      d.tage = {};
      Object.keys(x.tage).forEach((k) => { const v = x.tage[k]; if (/^\d{4}-\d{2}-\d{2}$/.test(k) && v && TYPEN[v.typ] && 's' in v && 'e' in v) d.tage[k] = v; });
      d.gerufen = (Array.isArray(x.gerufen) ? x.gerufen : []).filter((g) => g && typeof g.id === 'string' && g.tag && g.s);
      Object.keys(d.regeln).forEach((k) => { const r = obj(x.regeln)[k]; if (Array.isArray(r) && r.length === 2 && zeitOk(r[0]) && zeitOk(r[1])) d.regeln[k] = [r[0], r[1]]; });
      d.wunsch = {};
      Object.keys(obj(x.wunsch)).forEach((k) => { if (datumForm(k) && x.wunsch[k]) d.wunsch[k] = true; });
      d.tausch = (Array.isArray(x.tausch) ? x.tausch : []).filter(tauschOk).map((v) => ({ id: v.id, tag: v.tag, mit: String(v.mit).slice(0, 40), art: v.art, notiz: String(v.notiz || '').slice(0, 120), offen: v.offen !== false })).slice(-300);
      const sich = d.einst.sicherung, start = d.einst.start;
      d.einst = einstPruefen(x.einst, d.einst, false);
      d.einst.sicherung = Math.max(sich || 0, d.einst.sicherung || 0); d.einst.start = Math.min(start || now, d.einst.start || now);
    } else throw bad('Unbekannte Aktion.');
    if (aendern || neu) dbSave(d);
    return Object.assign({ dienstplan: dbOut(d) }, extra);
  }
  window.DP_API = api; // für die Tests

/* ---------- Dienstplan ----------
   Monat, Tag antippen → Rufdienst / F1 / F2 / Frei, „Gerufen“ mit Stoppuhr, Monatssumme, Zeiten,
   Liste fotografieren (Teil 030), ICS-Datei für Google Kalender (Teil 040). */
  const DTYPEN = [['ruf', 'Rufdienst', 'R'], ['f1', 'F1', 'F1'], ['spaet', 'F2', 'F2'], ['frei', 'Frei', 'Fr'], ['urlaub', 'Urlaub', 'U']];
  const dTitel = (typ) => (DTYPEN.find((x) => x[0] === typ) || [typ, typ])[1];
  const dKurz = (typ) => (DTYPEN.find((x) => x[0] === typ) || [typ, typ, '?'])[2];
  /** Feiertag in Berlin? (Name oder '') – dazu Heiligabend und Silvester (gelb auf der Liste) */
  function feiertagBerlin(key) {
    const n = feiertageBerlin(Number(key.slice(0, 4)))[key];
    if (n) return n;
    return key.slice(5) === '12-24' ? 'Heiligabend' : (key.slice(5) === '12-31' ? 'Silvester' : '');
  }
  /** „gelber Tag“ (wie auf der Dienstliste): Wochenende oder Feiertag – nur Rufdienst (24 Stunden), kein F1, kein F2, kein Frei */
  const dienstGelb = (key) => { const wd = parseDate(key).getDay(); return wd === 0 || wd === 6 || !!feiertagBerlin(key); };
  /** Zeiten eines Dienstes: eingetragen, sonst nach den Regeln (Rufdienst am Wochenende/Feiertag anders) */
  function dienstZeit(typ, key) {
    if (typ === 'urlaub') return 'ganztägig';
    const x = obj(obj(S.dienst && S.dienst.tage)[key]);
    if (x.typ === typ && x.s) return range(x.s * 1000, x.e * 1000);
    const r = obj(S.dienst && S.dienst.regeln);
    const rr = typ === 'ruf' && dienstGelb(key) ? r.ruf_frei : r[typ];
    return rr ? rr[0] + '–' + rr[1] : '';
  }
  /** Rufdienst-Balken in einer Tageszelle: welcher Teil des Tages belegt ist – läuft in den nächsten Tag über */
  function rufBalken(d0) {
    const t0 = d0.getTime() / 1000, t1 = addDays(d0, 1).getTime() / 1000;
    const tage = obj(S.dienst.tage);
    return Object.keys(tage).map((k) => tage[k]).filter((x) => x && x.typ === 'ruf' && x.s < t1 && x.e > t0).map((x) => {
      const a = Math.max(x.s, t0), b = Math.min(x.e, t1);
      return { l: (a - t0) / (t1 - t0), r: (t1 - b) / (t1 - t0), anfang: x.s >= t0, ende: x.e <= t1, bis: x.e };
    });
  }
  function balkenEl(seg) {
    const pct = (v) => (Math.round(v * 1000) / 10) + '%';
    // läuft über den Rand: 2 px in die Lücke zur Nachbarzelle, damit der Balken durchgeht
    const left = seg.anfang ? pct(seg.l) : 'calc(' + pct(seg.l) + ' - 2px)';
    const right = seg.ende ? pct(seg.r) : 'calc(' + pct(seg.r) + ' - 2px)';
    return h('span', { class: 'dp-bar' + (seg.anfang ? ' a' : '') + (seg.ende ? ' e' : ''), 'aria-hidden': 'true', style: 'left:' + left + ';right:' + right });
  }
  const dauerText = (min) => (min >= 60 ? Math.floor(min / 60) + ' Std ' + (min % 60 ? (min % 60) + ' Min' : '') : min + ' Min').trim();
  const uhrLaeuft = (s) => { const sek = Math.max(0, Math.floor(Date.now() / 1000 - s)); return Math.floor(sek / 3600) + ':' + pad(Math.floor(sek / 60) % 60) + ':' + pad(sek % 60); };

  /** Rufdienst, der gerade läuft (auch der von gestern Abend bis heute früh) */
  function rufJetzt() {
    const now = Date.now() / 1000, tage = obj(S.dienst.tage);
    const k = Object.keys(tage).find((t) => tage[t] && tage[t].typ === 'ruf' && tage[t].s <= now && now < tage[t].e);
    return k ? tage[k] : null;
  }
  /** oben: Stoppuhr, solange ein Einsatz läuft – sonst der Knopf „Gerufen“ (im Rufdienst mit Hinweis, sonst klein) */
  function dienstLaeuft() {
    const s = S.dienst.laeuft;
    if (!s) {
      const r = rufJetzt();
      return h('section', { class: 'dp-ruf-jetzt' },
        r ? h('p', null, h('span', { class: 'dp-typ ruf', text: 'R' }), ' Rufdienst bis ', h('strong', { text: fmtTime.format(new Date(r.e * 1000)) })) : null,
        h('button', { class: 'btn primary dp-gerufen', type: 'button', onclick: () => dienstTun({ action: 'dienst_gerufen', an: true }, 'Stoppuhr läuft – „Einsatz beendet“, wenn du fertig bist') },
          icon('clock'), 'Gerufen – Stoppuhr starten'));
    }
    const lokal = h('input', { type: 'time', value: hhmm(new Date(s * 1000)), 'aria-label': 'Beginn des Einsatzes' });
    return h('section', { class: 'dp-einsatz', role: 'status' },
      h('div', { class: 'dp-einsatz-kopf' }, icon('clock'), h('span', null, 'Im Einsatz seit ', h('strong', { text: fmtTime.format(new Date(s * 1000)) }))),
      h('p', { class: 'dp-uhr', id: 'dp-uhr', text: uhrLaeuft(s) }),
      h('button', { class: 'btn primary', type: 'button', onclick: () => dienstTun({ action: 'dienst_gerufen', an: false }, 'Einsatz gespeichert – steht im Kalender „Dienstplan“') }, 'Einsatz beendet'),
      h('details', { class: 'howto', 'data-k': 'beginn' }, h('summary', null, 'Beginn war früher'),
        h('div', { class: 'dp-zeiten' }, lokal),
        h('div', { class: 'row-actions' }, h('button', { class: 'btn small', type: 'button', onclick: () => {
          const p = (lokal.value || '').split(':').map(Number);
          if (p.length !== 2 || isNaN(p[0])) { toast('Bitte eine Uhrzeit wählen.', true); return; }
          const jetzt = new Date(); let b = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate(), p[0], p[1], 0);
          if (b > jetzt) b = new Date(b.getTime() - DAY);
          dienstTun({ action: 'dienst_gerufen_beginn', s: Math.round(b.getTime() / 1000) }, 'Beginn geändert');
        } }, 'Speichern'))));
  }

  function dienstMonat() {
    const m0 = S.dpMonat;
    const tage = obj(S.dienst.tage);
    const gerufenTage = new Set(S.dienst.gerufen.map((g) => g.tag));
    const heute = isoDate(new Date());
    const start = mondayOf(m0);
    const ende = new Date(m0.getFullYear(), m0.getMonth() + 1, 0);
    const zellen = [];
    for (let d = start; d <= ende || d.getDay() !== 1; d = addDays(d, 1)) {
      const key = isoDate(d);
      const x = obj(tage[key]);
      const fei = feiertagBerlin(key);
      const balken = rufBalken(d);
      const vomVortag = balken.find((b) => !b.anfang);
      const wunsch = !!obj(S.dienst.wunsch)[key], hinweis = (S.warn || []).some((w) => w.tag === key);
      zellen.push(h('button', {
        class: 'dp-zelle' + (d.getMonth() !== m0.getMonth() ? ' other' : '') + (key === heute ? ' today' : '') + (!S.dpMulti && key === S.dpTag ? ' sel' : '') + (S.dpMulti && S.dpMulti.indexOf(key) >= 0 ? ' multi' : '') + (dienstGelb(key) ? ' frei-tag' : ''),
        type: 'button', 'data-key': key,
        'aria-label': fmtLong.format(d) + (x.typ ? ', ' + dTitel(x.typ) : '') + (vomVortag ? ', Rufdienst bis ' + fmtTime.format(new Date(vomVortag.bis * 1000)) : '') + (fei ? ', ' + fei : '') + (gerufenTage.has(key) ? ', gerufen' : '') + (wunsch ? ', Wunschfrei' : '') + (hinweis ? ', Ruhezeit zu kurz' : ''),
        'aria-pressed': (S.dpMulti ? S.dpMulti.indexOf(key) >= 0 : key === S.dpTag) ? 'true' : 'false',
        onclick: () => {
          if (S.dpMulti) { const i = S.dpMulti.indexOf(key); if (i >= 0) S.dpMulti.splice(i, 1); else S.dpMulti.push(key); } else S.dpTag = key;
          renderDienst();
        },
      },
        h('span', { class: 'dp-num', text: String(d.getDate()) }),
        x.typ ? h('span', { class: 'dp-typ ' + x.typ, text: dKurz(x.typ) }) : h('span', { class: 'dp-typ leer' }),
        balken.map(balkenEl),
        gerufenTage.has(key) ? h('span', { class: 'dp-ger', 'aria-hidden': 'true' }) : null,
        wunsch ? h('span', { class: 'dp-wunsch', 'aria-hidden': 'true', text: '★' }) : null,
        hinweis ? h('span', { class: 'dp-warnpunkt', 'aria-hidden': 'true', text: '!' }) : null));
    }
    const nav = (k) => { S.dpMonat = new Date(m0.getFullYear(), m0.getMonth() + k, 1); dienstLaden(); };
    return h('section', { class: 'dp-monat' },
      h('div', { class: 'weeknav dp-nav' },
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Voriger Monat', onclick: () => nav(-1) }, '‹'),
        h('strong', { text: new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' }).format(m0) }),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Nächster Monat', onclick: () => nav(1) }, '›')),
      h('div', { class: 'dp-grid' }, WD.map((w) => h('span', { class: 'dp-wd', text: w })), zellen),
      h('p', { class: 'dp-legende' }, DTYPEN.map(([typ, label, k]) => h('span', null, h('span', { class: 'dp-typ ' + typ, text: k }), ' ' + label)),
        h('span', null, h('span', { class: 'dp-ger inline' }), ' gerufen'),
        h('span', null, '★ Wunschfrei'), h('span', null, '! Ruhezeit kurz')));
  }

  /** ein Einsatz: Zeiten, ändern, löschen */
  function dienstEinsatz(g) {
    const min = Math.round((g.e - g.s) / 60);
    const lokal = (sec) => { const d = new Date(sec * 1000); return isoDate(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
    const vs = h('input', { type: 'datetime-local', value: lokal(g.s), 'aria-label': 'Beginn' });
    const ve = h('input', { type: 'datetime-local', value: lokal(g.e), 'aria-label': 'Ende' });
    return h('div', { class: 'dp-einsatz-zeile' },
      h('span', null, h('strong', { text: range(g.s * 1000, g.e * 1000) }), h('small', { text: ' · ' + dauerText(min) })),
      h('details', { class: 'howto', 'data-k': 'g' + g.id }, h('summary', null, 'ändern'),
        h('div', { class: 'dp-zeiten' }, vs, ve),
        h('div', { class: 'row-actions' },
          h('button', { class: 'btn small', type: 'button', onclick: () => dienstTun({ action: 'dienst_gerufen_set', id: g.id, s: Math.round(new Date(vs.value).getTime() / 1000), e: Math.round(new Date(ve.value).getTime() / 1000) }, 'Gespeichert') }, 'Speichern'),
          armed('Löschen', 'Wirklich löschen?', () => dienstTun({ action: 'dienst_gerufen_weg', id: g.id }, 'Gelöscht')))));
  }

  async function dienstLaden() {
    const m0 = S.dpMonat;
    try {
      const d = await api({ action: 'get' });
      S.dienst = d.dienstplan;
      nativSyncSoon();
    } catch (e) {
      if (e.code === 'zugang') { zugangFehlt(); return; }
      toast(e.message || 'Laden hat nicht geklappt.', true);
      if (!S.dienst) $('#dp-body').replaceChildren(h('p', { class: 'hint', text: e.message || 'Laden hat nicht geklappt.' }), h('button', { class: 'btn', type: 'button', onclick: () => dienstLaden() }, 'Nochmal versuchen'));
      return;
    }
    renderDienst();
  }
  async function dienstTun(body, msg) {
    try {
      const d = await api(body);
      S.dienst = d.dienstplan;
      nativSyncSoon();
      if (msg) toast(msg);
      renderDienst();
      return d;
    } catch (e) { toast(e.message || 'Das hat nicht geklappt.', true); return null; }
  }

  function renderDienst() {
    const body = $('#dp-body');
    if (!S.dienst || !body) return;
    const keep = window.scrollY;
    const offen = new Set(Array.from(body.querySelectorAll('details[data-k]')).filter((x) => x.open).map((x) => x.dataset.k));
    clearInterval(S.dpUhr);
    if (S.dpf) { body.replaceChildren(dienstFoto()); return; } // Liste fotografieren (Teil 030)
    S.warn = ruhezeiten(S.dienst);
    const kern = S.dpAnsicht === 'jahr' ? [dienstJahr(), dienstRueckblick(), dienstUrlaub()]
      : (S.dpMulti ? [dienstMonat(), dienstMehrPanel(), dienstHinweise(), dienstBilanz()] : [dienstMonat(), dienstAktionen(), dienstTagPanel(S.dpTag), dienstHinweise(), dienstBilanz(), dienstTausch()]);
    body.replaceChildren(...[dienstLaeuft(), sicherungHinweis(), ansichtWahl(), kern, dienstEinstellungen()].flat().filter(Boolean));
    body.querySelectorAll('details[data-k]').forEach((x) => { if (offen.has(x.dataset.k)) x.open = true; });
    window.scrollTo(0, keep);
    if (S.dienst.laeuft) S.dpUhr = setInterval(() => { const u = $('#dp-uhr'); if (u && S.dienst && S.dienst.laeuft) u.textContent = uhrLaeuft(S.dienst.laeuft); }, 1000);
  }

  /** Knöpfe unter dem Monat: Liste fotografieren, ICS-Datei erzeugen */
  function dienstAktionen() {
    return h('div', { class: 'dp-aktionen' },
      h('button', { class: 'btn small', type: 'button', onclick: () => {
        S.dpf = { schritt: 'start', monat: new Date(S.dpMonat.getFullYear(), S.dpMonat.getMonth(), 1) };
        renderDienst(); nachOben();
      } }, icon('camera'), 'Liste fotografieren'),
      h('button', { class: 'btn small', type: 'button', onclick: () => { S.dpMulti = []; renderDienst(); } }, icon('check'), 'Mehrere Tage'),
      h('button', { class: 'btn small primary', type: 'button', onclick: () => icsOeffnen() }, icon('share'), 'ICS-Datei erzeugen'));
  }

  function dienstTagPanel(key) {
    const d0 = parseDate(key);
    const x = obj(obj(S.dienst.tage)[key]);
    const fei = feiertagBerlin(key);
    const gelb = dienstGelb(key);
    const ger = S.dienst.gerufen.filter((g) => g.tag === key && g.e);
    const warn = (S.warn || []).filter((w) => w.tag === key);
    const wunsch = !!obj(S.dienst.wunsch)[key];
    const wk = weckZeit(x), DPn = capP('Datei');
    return h('section', { class: 'dp-tag', 'aria-label': fmtLong.format(d0) },
      h('h3', null, fmtLong.format(d0), fei ? h('span', { class: 'hint', text: ' · ' + fei }) : null),
      gelb ? h('p', { class: 'hint', text: (fei ? fei : 'Wochenende') + ': nur Rufdienst (24 Stunden), kein F1, kein F2, kein Frei.' }) : null,
      h('div', { class: 'dp-wahl', role: 'group', 'aria-label': 'Dienst an diesem Tag' }, DTYPEN.filter(([typ]) => !gelb || typ === 'ruf' || x.typ === typ).map(([typ, label]) => h('button', {
        class: 'dp-opt ' + typ, type: 'button', 'aria-pressed': x.typ === typ ? 'true' : 'false',
        onclick: () => dienstTun({ action: 'dienst_set', datum: key, typ: x.typ === typ ? '' : typ }, x.typ === typ ? 'Ausgetragen' : label + ' eingetragen'),
      }, h('span', { class: 'dp-haken', 'aria-hidden': 'true' }, x.typ === typ ? icon('check') : null), h('strong', { text: label }), h('small', { text: dienstZeit(typ, key) })))),
      warn.map((w) => h('p', { class: 'dp-warn', role: 'alert' }, h('strong', { text: '! ' }), w.text)),
      wk && DPn && DPn.wecker ? h('button', { class: 'btn small', type: 'button', onclick: () => weckerStellen(wk, dTitel(x.typ)) }, icon('clock'), 'Wecker um ' + wk + ' stellen') : null,
      h('button', { class: 'dp-opt wunsch', type: 'button', 'aria-pressed': wunsch ? 'true' : 'false',
        onclick: () => dienstTun({ action: 'wunsch_set', datum: key, an: !wunsch }, wunsch ? 'Wunsch entfernt' : 'Wunschfrei markiert') },
        h('span', { class: 'dp-haken', 'aria-hidden': 'true' }, wunsch ? icon('check') : null), h('strong', { text: 'Wunschfrei' }), h('small', { text: wunschText(key) })),
      ger.length ? h('div', { class: 'dp-ger-liste' }, h('h4', { class: 'sub', text: 'Gerufen' }), ger.map((g) => dienstEinsatz(g))) : null,
      einsatzNachtragen(key));
  }

  /** Zeiten, Aussehen, Übernahme aus NununuMe, Sicherung, Zugang */
  function dienstEinstellungen() {
    const r = S.dienst.regeln;
    const zeilen = [['ruf', 'Rufdienst (Mo–Fr)'], ['ruf_frei', 'Rufdienst (Wochenende, Feiertag, 24.12., 31.12.)'], ['f1', 'F1'], ['spaet', 'F2'], ['frei', 'Frei (statt Frühdienst)']];
    const inputs = {};
    const zeit = (v, label) => h('input', { type: 'time', value: v, 'aria-label': label });
    const tabelle = h('div', { class: 'dp-regeln' }, zeilen.map(([k, label]) => {
      inputs[k] = [zeit(r[k][0], label + ' von'), zeit(r[k][1], label + ' bis')];
      return [h('span', { class: 'dp-regel-name', text: label }), inputs[k][0], h('span', { class: 'dp-bis', text: 'bis' }), inputs[k][1]];
    }).flat());
    const wahl = (key, def, liste) => h('div', { class: 'seg', role: 'group' }, liste.map(([v, label]) => h('button', {
      class: 'btn small' + (readPref(key, def) === v ? ' primary' : ''), type: 'button', 'aria-pressed': readPref(key, def) === v ? 'true' : 'false',
      onclick: () => { writePref(key, v); applyTheme(); renderDienst(); },
    }, label)));
    return [
      h('details', { class: 'howto dp-einst', 'data-k': 'zeiten' },
        h('summary', null, 'Zeiten der Dienste'),
        h('p', { class: 'hint', text: 'Gelten ab heute – schon eingetragene Dienste ab heute werden mit angepasst.' }), tabelle,
        h('div', { class: 'row-actions' }, h('button', { class: 'btn small', type: 'button', onclick: () => {
          const regeln = {};
          zeilen.forEach(([k]) => { regeln[k] = [inputs[k][0].value, inputs[k][1].value]; });
          dienstTun({ action: 'dienst_einstellen', regeln }, 'Zeiten gespeichert – Dienste ab heute angepasst');
        } }, 'Zeiten speichern'))),
      h('details', { class: 'howto dp-einst', 'data-k': 'aussehen' },
        h('summary', null, 'Aussehen'),
        h('h4', { class: 'sub', text: 'Hell oder dunkel' }), wahl('theme', 'auto', [['auto', 'Automatisch'], ['light', 'Hell'], ['dark', 'Dunkel']]),
        h('h4', { class: 'sub', text: 'Stil' }), wahl('design', 'standard', [['standard', 'Standard'], ['nothing', 'Nothing-Stil']]),
        h('h4', { class: 'sub', text: 'Schrift' }), wahl('size', 'normal', [['normal', 'Normal'], ['large', 'Groß']])),
      erinnerungenBlock(),
      sicherungBlock(),
      h('p', { class: 'hint', text: 'Dienstplan ' + (S.dienst.version || APP_VERSION) }),
    ];
  }

/* ---------- Dienstplan plus (1.1): Ruhezeit, Bilanz, Jahresansicht + Urlaub, Tausch-Buch, Wunschfrei,
   Erinnerungen, Sicherungs-Hinweis, Widget-Daten ---------- */
  const capP = (n) => (window.Capacitor && window.Capacitor.Plugins ? window.Capacitor.Plugins[n] : null);
  const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const wdZeit = (sek) => { const d = new Date(sek * 1000); return WD[(d.getDay() + 6) % 7] + ' ' + fmtTime.format(d); };
  const mZahl = (n, eins, viele) => n + ' ' + (n === 1 ? eins : viele);

  /* ----- Ruhezeit: zwischen zwei Arbeitsblöcken (F1, F2, Einsatz „Gerufen“) mindestens X Stunden ----- */
  function ruhezeiten(d) {
    const min = (obj(d.einst).ruhe || 11) * 3600;
    const bl = [];
    Object.keys(obj(d.tage)).forEach((k) => { const x = d.tage[k]; if (x && (x.typ === 'f1' || x.typ === 'spaet') && x.s && x.e) bl.push({ s: x.s, e: x.e, art: dTitel(x.typ) }); });
    (d.gerufen || []).forEach((g) => { if (g && g.s && g.e) bl.push({ s: g.s, e: g.e, art: 'Einsatz' }); });
    bl.sort((a, b) => a.s - b.s || a.e - b.e);
    const w = [];
    let vor = null;
    bl.forEach((b) => {
      if (vor && b.s >= vor.e && b.s - vor.e < min) {
        const m = Math.round((b.s - vor.e) / 60);
        w.push({ tag: isoDate(new Date(b.s * 1000)), min: m, text: 'Nur ' + dauerText(m) + ' Ruhe: ' + vor.art + ' bis ' + wdZeit(vor.e) + ', dann ' + b.art + ' ab ' + wdZeit(b.s) + '.' });
      }
      if (!vor || b.e > vor.e) vor = b;
    });
    return w;
  }
  const ymKey = (m0) => m0.getFullYear() + '-' + pad(m0.getMonth() + 1) + '-';
  function dienstHinweise() {
    const pre = ymKey(S.dpMonat);
    const w = (S.warn || []).filter((x) => x.tag.indexOf(pre) === 0);
    if (!w.length) return null;
    return h('section', { class: 'dp-hinweis warn', role: 'region', 'aria-label': 'Ruhezeit' },
      h('h3', { text: 'Ruhezeit unter ' + S.dienst.einst.ruhe + ' Stunden' }),
      w.map((x) => h('p', null, h('strong', { text: fmtDM.format(parseDate(x.tag)) + ' · ' }), x.text)));
  }

  /* ----- Wunschfrei ----- */
  function planVorhanden(pre) {
    return Object.keys(obj(S.dienst.tage)).some((k) => k.indexOf(pre) === 0 && ['ruf', 'f1', 'spaet'].indexOf(S.dienst.tage[k].typ) >= 0);
  }
  /** Wünsche eines Monats: ok = true (frei bzw. Urlaub), false (Dienst steht drin), null (Plan noch nicht eingetragen) */
  function wunschMonat(m0) {
    const pre = ymKey(m0), plan = planVorhanden(pre);
    return Object.keys(obj(S.dienst.wunsch)).filter((k) => k.indexOf(pre) === 0).sort().map((k) => {
      const x = obj(obj(S.dienst.tage)[k]);
      return { tag: k, ok: plan ? (!x.typ || x.typ === 'frei' || x.typ === 'urlaub') : null, typ: x.typ || '' };
    });
  }
  function wunschText(key) {
    if (!obj(S.dienst.wunsch)[key]) return '';
    const w = wunschMonat(parseDate(key)).find((x) => x.tag === key);
    return !w || w.ok === null ? 'Plan fehlt noch' : (w.ok ? 'erfüllt' : 'Dienst: ' + dTitel(w.typ));
  }
  function wunschZusammen(m0) {
    const w = wunschMonat(m0);
    if (!w.length || w[0].ok === null) return '';
    return 'Wunschfrei: ' + w.filter((x) => x.ok).length + ' von ' + w.length + ' erfüllt';
  }

  /* ----- Monatsbilanz ----- */
  function dienstBilanz() {
    const m0 = S.dpMonat, pre = ymKey(m0);
    const n = { ruf: 0, f1: 0, spaet: 0, frei: 0, urlaub: 0 };
    let we = 0, fei = 0;
    Object.keys(obj(S.dienst.tage)).forEach((k) => {
      const x = S.dienst.tage[k];
      if (k.indexOf(pre) !== 0 || !x || n[x.typ] === undefined) return;
      n[x.typ]++;
      if (x.typ === 'ruf') { const wd = parseDate(k).getDay(); if (wd === 0 || wd === 6) we++; else if (feiertagBerlin(k)) fei++; }
    });
    const ger = S.dienst.gerufen.filter((g) => g.tag.indexOf(pre) === 0 && g.e);
    const min = ger.reduce((a, g) => a + Math.round((g.e - g.s) / 60), 0);
    const kachel = (zahl, label) => h('div', { class: 'dp-kachel' }, h('strong', { text: String(zahl) }), h('span', { text: label }));
    const wunsch = wunschMonat(m0);
    const ruhe = (S.warn || []).filter((x) => x.tag.indexOf(pre) === 0).length;
    return h('section', { class: 'dp-bilanz', 'aria-label': 'Bilanz ' + MONATE[m0.getMonth()] },
      h('h3', { text: 'Bilanz ' + MONATE[m0.getMonth()] }),
      h('div', { class: 'dp-kacheln' },
        kachel(n.ruf, 'Rufdienst'), kachel(n.f1, 'F1'), kachel(n.spaet, 'F2'), kachel(n.frei, 'Frei'), kachel(n.urlaub, 'Urlaub'),
        kachel(we, 'Wochenende (Ruf)'), kachel(fei, 'Feiertag (Ruf)'), kachel(ger.length, ger.length === 1 ? 'Einsatz' : 'Einsätze'), kachel(min ? dauerText(min) : '–', 'Einsatzzeit')),
      ruhe ? h('p', { class: 'dp-bil-zeile warn', text: mZahl(ruhe, 'Ruhezeit-Hinweis', 'Ruhezeit-Hinweise') + ' (siehe oben)' }) : null,
      wunsch.length ? h('div', { class: 'dp-bil-zeile' },
        h('strong', { text: wunsch[0].ok === null ? 'Wunschfrei: Plan noch nicht eingetragen' : wunschZusammen(m0) }),
        wunsch.map((w) => h('span', { class: 'dp-wz ' + (w.ok === null ? 'offen' : (w.ok ? 'ja' : 'nein')) },
          (w.ok === null ? '★ ' : (w.ok ? '✓ ' : '✗ ')) + fmtDM.format(parseDate(w.tag)) + (w.ok === false ? ' (' + dTitel(w.typ) + ')' : '')))) : null);
  }

  /* ----- Ansicht Monat / Jahr ----- */
  function ansichtWahl() {
    const set = (v) => { S.dpAnsicht = v; if (v === 'jahr') S.dpJahr = S.dpMonat.getFullYear(); renderDienst(); };
    return h('div', { class: 'seg dp-ansicht', role: 'group', 'aria-label': 'Ansicht' },
      [['monat', 'Monat'], ['jahr', 'Jahr']].map(([v, l]) => h('button', {
        class: 'btn small' + ((S.dpAnsicht || 'monat') === v ? ' primary' : ''), type: 'button', 'aria-pressed': (S.dpAnsicht || 'monat') === v ? 'true' : 'false', onclick: () => set(v),
      }, l)));
  }

  /* ----- Jahresansicht: je Monat ein Farbstreifen ----- */
  function dienstJahr() {
    const y = S.dpJahr || new Date().getFullYear(), tage = obj(S.dienst.tage), heute = isoDate(new Date());
    const n = { ruf: 0, f1: 0, spaet: 0, frei: 0, urlaub: 0 };
    const zeilen = MONATE.map((name, m) => {
      const tage_m = new Date(y, m + 1, 0).getDate();
      const z = { ruf: 0, f1: 0, spaet: 0, frei: 0, urlaub: 0 };
      const zellen = [];
      for (let dd = 1; dd <= 31; dd++) {
        if (dd > tage_m) { zellen.push(h('span', { class: 'dp-jz leer', 'aria-hidden': 'true' })); continue; }
        const key = y + '-' + pad(m + 1) + '-' + pad(dd), x = tage[key];
        if (x && z[x.typ] !== undefined) { z[x.typ]++; n[x.typ]++; }
        zellen.push(h('span', { class: 'dp-jz' + (x ? ' ' + x.typ : '') + (dienstGelb(key) ? ' we' : '') + (key === heute ? ' heute' : '') + (obj(S.dienst.wunsch)[key] ? ' w' : ''), 'aria-hidden': 'true' }));
      }
      return h('button', {
        class: 'dp-jrow', type: 'button',
        'aria-label': name + ' ' + y + ': ' + z.ruf + ' Rufdienst, ' + z.f1 + ' F1, ' + z.spaet + ' F2, ' + z.urlaub + ' Urlaub. Öffnen.',
        onclick: () => { S.dpMonat = new Date(y, m, 1); S.dpTag = (heute.indexOf(y + '-' + pad(m + 1)) === 0 ? heute : y + '-' + pad(m + 1) + '-01'); S.dpAnsicht = 'monat'; renderDienst(); nachOben(); },
      }, h('span', { class: 'dp-jm', text: name.slice(0, 3) }), zellen);
    });
    const ger = S.dienst.gerufen.filter((g) => g.tag.indexOf(y + '-') === 0 && g.e);
    const gMin = ger.reduce((a, g) => a + Math.round((g.e - g.s) / 60), 0);
    const kachel = (zahl, label) => h('div', { class: 'dp-kachel' }, h('strong', { text: String(zahl) }), h('span', { text: label }));
    const nav = (k) => { S.dpJahr = y + k; renderDienst(); };
    return h('section', { class: 'dp-jahr' },
      h('div', { class: 'weeknav dp-nav' },
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Voriges Jahr', onclick: () => nav(-1) }, '‹'),
        h('strong', { text: String(y) }),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Nächstes Jahr', onclick: () => nav(1) }, '›')),
      h('div', { class: 'dp-jtage', 'aria-hidden': 'true' }, h('span', { class: 'dp-jm' }), [1, 5, 10, 15, 20, 25, 31].map((t) => h('span', { class: 'dp-jt', style: 'grid-column:' + (t + 1) + '/span 2', text: String(t) }))),
      h('div', { class: 'dp-jgrid' }, zeilen),
      h('p', { class: 'dp-legende' }, DTYPEN.map(([typ, label, k]) => h('span', null, h('span', { class: 'dp-typ ' + typ, text: k }), ' ' + label)), h('span', null, 'helle Spalten: Wochenende')),
      h('h3', { text: 'Bilanz ' + y }),
      h('div', { class: 'dp-kacheln' }, kachel(n.ruf, 'Rufdienst'), kachel(n.f1, 'F1'), kachel(n.spaet, 'F2'), kachel(n.frei, 'Frei'), kachel(n.urlaub, 'Urlaub'),
        kachel(ger.length, ger.length === 1 ? 'Einsatz' : 'Einsätze'), kachel(gMin ? dauerText(gMin) : '–', 'Einsatzzeit')));
  }

  /* ----- Urlaub ----- */
  function dienstUrlaub() {
    const y = S.dpJahr || new Date().getFullYear(), tage = obj(S.dienst.tage);
    const genommen = Object.keys(tage).filter((k) => k.indexOf(y + '-') === 0 && tage[k].typ === 'urlaub').length;
    const anspruch = S.dienst.einst.urlaub, rest = anspruch - genommen;
    const heute = isoDate(new Date());
    const von = h('input', { type: 'date', value: heute, 'aria-label': 'Urlaub von' }), bis = h('input', { type: 'date', value: heute, 'aria-label': 'Urlaub bis' });
    const tun = (an) => {
      if (!von.value || !bis.value) { toast('Bitte von und bis wählen.', true); return; }
      dienstTun({ action: 'urlaub_zeitraum', von: von.value, bis: bis.value, an }, null).then((d) => {
        if (!d) return;
        toast(an ? mZahl(d.gesetzt, 'Urlaubstag', 'Urlaubstage') + ' eingetragen' + (d.ersetzt ? ' (' + mZahl(d.ersetzt, 'Dienst', 'Dienste') + ' ersetzt)' : '') + ' – Wochenenden und Feiertage zählen nicht' : mZahl(d.entfernt, 'Urlaubstag', 'Urlaubstage') + ' entfernt');
      });
    };
    const az = h('input', { type: 'number', min: '0', max: '60', value: String(anspruch), 'aria-label': 'Urlaubsanspruch pro Jahr in Tagen', class: 'dp-zahl' });
    return h('section', { class: 'dp-urlaub' },
      h('h3', { text: 'Urlaub ' + y }),
      h('p', { class: 'dp-urlaub-zahl' }, h('strong', { text: String(genommen) }), ' von ' + anspruch + ' Tagen eingetragen · ', h('strong', { class: rest < 0 ? 'neg' : '', text: (rest < 0 ? 'zu viel: ' + (-rest) : 'Rest: ' + rest) })),
      h('div', { class: 'dp-felder' }, h('label', null, 'Von', von), h('label', null, 'Bis', bis)),
      h('div', { class: 'row-actions' },
        h('button', { class: 'btn small primary', type: 'button', onclick: () => tun(true) }, 'Urlaub eintragen'),
        h('button', { class: 'btn small', type: 'button', onclick: () => tun(false) }, 'Urlaub entfernen')),
      h('p', { class: 'hint', text: 'Es zählen nur Werktage (Mo–Fr ohne Feiertag). Schon eingetragene Dienste in dem Zeitraum werden ersetzt.' }),
      h('div', { class: 'dp-felder' }, h('label', null, 'Urlaubstage pro Jahr', az),
        h('button', { class: 'btn small', type: 'button', onclick: () => dienstTun({ action: 'einstellungen', einst: { urlaub: Number(az.value) } }, 'Gespeichert') }, 'Speichern')));
  }

  /* ----- Mehrere Tage auf einmal ----- */
  function dienstMehrPanel() {
    const auswahl = S.dpMulti || [], n = auswahl.length;
    const m0 = S.dpMonat, tageMonat = new Date(m0.getFullYear(), m0.getMonth() + 1, 0).getDate();
    const werktage = [];
    for (let i = 1; i <= tageMonat; i++) { const k = ymKey(m0) + pad(i); if (!dienstGelb(k)) werktage.push(k); }
    const setzen = async (typ) => {
      if (!n) { toast('Bitte erst Tage antippen.', true); return; }
      const d = await dienstTun({ action: 'dienst_set_mehrere', typ, tage: auswahl.slice().sort() }, null);
      if (!d) return;
      S.dpMulti = [];
      renderDienst();
      toast((typ === '' ? mZahl(d.gesetzt, 'Tag', 'Tage') + ' ausgetragen' : mZahl(d.gesetzt, 'Tag', 'Tage') + ' als ' + dTitel(typ) + ' eingetragen') + (d.uebersprungen ? ' – ' + mZahl(d.uebersprungen, 'Tag', 'Tage') + ' übersprungen (Wochenende/Feiertag: nur Rufdienst)' : ''));
    };
    return h('section', { class: 'dp-mehr', 'aria-label': 'Mehrere Tage' },
      h('h3', { text: n ? mZahl(n, 'Tag', 'Tage') + ' ausgewählt' : 'Tage antippen' }),
      h('p', { class: 'hint', text: 'Tippe im Kalender die Tage an, dann wähle unten den Dienst.' }),
      h('div', { class: 'row-actions' },
        h('button', { class: 'btn small', type: 'button', onclick: () => { S.dpMulti = werktage.slice(); renderDienst(); } }, 'Alle Mo–Fr des Monats'),
        h('button', { class: 'btn small', type: 'button', onclick: () => { S.dpMulti = []; renderDienst(); } }, 'Leeren')),
      h('div', { class: 'dp-wahl', role: 'group', 'aria-label': 'Dienst für die ausgewählten Tage' },
        DTYPEN.map(([typ, label]) => h('button', { class: 'dp-opt ' + typ, type: 'button', 'aria-pressed': 'false', onclick: () => setzen(typ) },
          h('span', { class: 'dp-haken', 'aria-hidden': 'true' }), h('strong', { text: label }), h('small', { text: dienstZeit(typ, ymKey(m0) + '01') }))),
        h('button', { class: 'dp-opt', type: 'button', 'aria-pressed': 'false', onclick: () => setzen('') }, h('span', { class: 'dp-haken', 'aria-hidden': 'true' }), h('strong', { text: 'Austragen' }), h('small', { text: 'Dienst entfernen' }))),
      h('button', { class: 'btn', type: 'button', onclick: () => { S.dpMulti = null; renderDienst(); } }, 'Fertig'));
  }

  /* ----- Mein Jahr in Zahlen ----- */
  function jahresZahlen(d, y) {
    const pre = y + '-', tage = obj(d.tage);
    const z = { ruf: 0, f1: 0, spaet: 0, frei: 0, urlaub: 0, rufWe: 0, rufFei: 0, proMonat: new Array(12).fill(0), rufWochenenden: 0 };
    const sa = new Set();
    Object.keys(tage).forEach((k) => {
      const x = tage[k];
      if (k.indexOf(pre) !== 0 || !x || z[x.typ] === undefined) return;
      z[x.typ]++;
      if (x.typ === 'ruf') {
        z.proMonat[Number(k.slice(5, 7)) - 1]++;
        const wd = parseDate(k).getDay();
        if (wd === 0 || wd === 6) { z.rufWe++; sa.add(wd === 6 ? k : isoDate(addDays(parseDate(k), -1))); } else if (feiertagBerlin(k)) z.rufFei++;
      }
    });
    z.rufWochenenden = sa.size;
    z.arbeitstage = z.f1 + z.spaet;
    const ger = (d.gerufen || []).filter((g) => g && g.e && g.tag.indexOf(pre) === 0);
    z.einsaetze = ger.length;
    z.einsatzMin = ger.reduce((a, g) => a + Math.round((g.e - g.s) / 60), 0);
    z.laengsterMin = ger.reduce((a, g) => Math.max(a, Math.round((g.e - g.s) / 60)), 0);
    z.nachts = ger.filter((g) => { const h0 = new Date(g.s * 1000).getHours(); return h0 >= 22 || h0 < 6; }).length;
    const max = Math.max.apply(null, z.proMonat);
    z.stressMonat = max > 0 ? z.proMonat.indexOf(max) : -1;
    z.ruhe = ruhezeiten(d).filter((w) => w.tag.indexOf(pre) === 0).length;
    const wu = Object.keys(obj(d.wunsch)).filter((k) => k.indexOf(pre) === 0);
    const wOk = wu.filter((k) => { const mp = k.slice(0, 8); const hat = Object.keys(tage).some((t) => t.indexOf(mp) === 0 && ['ruf', 'f1', 'spaet'].indexOf(tage[t].typ) >= 0); const x = obj(tage[k]); return hat && (!x.typ || x.typ === 'frei' || x.typ === 'urlaub'); }).length;
    z.wuensche = wu.length; z.wuenscheOk = wOk;
    z.tausch = (d.tausch || []).filter((x) => x.tag.indexOf(pre) === 0).length;
    return z;
  }
  function rueckblickZeilen(d, y) {
    const z = jahresZahlen(d, y), L = [];
    L.push(mZahl(z.arbeitstage, 'Arbeitstag', 'Arbeitstage') + ' (F1 ' + z.f1 + ', F2 ' + z.spaet + ')');
    L.push(mZahl(z.ruf, 'Rufdienst', 'Rufdienste') + ', davon ' + mZahl(z.rufWochenenden, 'Wochenende', 'Wochenenden') + ' und ' + mZahl(z.rufFei, 'Feiertag unter der Woche', 'Feiertage unter der Woche'));
    if (z.stressMonat >= 0) L.push('Meiste Rufdienste: ' + MONATE[z.stressMonat] + ' (' + z.proMonat[z.stressMonat] + ')');
    L.push(z.einsaetze ? mZahl(z.einsaetze, 'Einsatz', 'Einsätze') + ' mit zusammen ' + dauerText(z.einsatzMin) + ', längster ' + dauerText(z.laengsterMin) + (z.nachts ? ', ' + z.nachts + ' davon nachts' : '') : 'Keine Einsätze eingetragen');
    L.push(mZahl(z.urlaub, 'Urlaubstag', 'Urlaubstage') + ' von ' + obj(d.einst).urlaub + ' eingetragen');
    if (z.frei) L.push(mZahl(z.frei, 'freier Tag statt Frühdienst', 'freie Tage statt Frühdienst'));
    if (z.ruhe) L.push(mZahl(z.ruhe, 'Ruhezeit-Hinweis', 'Ruhezeit-Hinweise'));
    if (z.wuensche) L.push('Wunschfrei: ' + z.wuenscheOk + ' von ' + z.wuensche + ' erfüllt');
    if (z.tausch) L.push(mZahl(z.tausch, 'Tausch', 'Tausche') + ' notiert');
    return [z, L];
  }
  function dienstRueckblick() {
    const y = S.dpJahr || new Date().getFullYear(), r = rueckblickZeilen(S.dienst, y), z = r[0], L = r[1];
    const kachel = (zahl, label) => h('div', { class: 'dp-kachel' }, h('strong', { text: String(zahl) }), h('span', { text: label }));
    return h('section', { class: 'dp-rueck', 'aria-label': 'Mein Jahr in Zahlen' },
      h('h3', { text: 'Mein Jahr in Zahlen ' + y }),
      h('div', { class: 'dp-kacheln' }, kachel(z.arbeitstage, 'Arbeitstage'), kachel(z.ruf, 'Rufdienste'), kachel(z.rufWochenenden, 'Ruf-Wochenenden'),
        kachel(z.einsaetze, z.einsaetze === 1 ? 'Einsatz' : 'Einsätze'), kachel(z.einsatzMin ? dauerText(z.einsatzMin) : '–', 'Einsatzzeit'), kachel(z.urlaub, 'Urlaubstage')),
      h('ul', { class: 'dp-rueck-liste' }, L.map((x) => h('li', { text: x }))),
      h('button', { class: 'btn small', type: 'button', onclick: () => datei('mein-jahr-' + y + '.txt', 'Mein Dienstjahr ' + y + '\n\n' + L.map((x) => '• ' + x).join('\n') + '\n', 'text/plain', 'send') }, icon('share'), 'Als Text teilen'));
  }

  /* ----- Einsatz nachtragen (Stoppuhr vergessen) ----- */
  function einsatzNachtragen(key) {
    const von = h('input', { type: 'time', 'aria-label': 'Einsatz von' }), bis = h('input', { type: 'time', 'aria-label': 'Einsatz bis' });
    return h('details', { class: 'howto', 'data-k': 'nachtragen' }, h('summary', null, 'Einsatz nachtragen'),
      h('p', { class: 'hint', text: 'Stoppuhr vergessen? Anfang und Ende für diesen Tag eintragen (Ende nach Mitternacht geht auch).' }),
      h('div', { class: 'dp-felder' }, h('label', null, 'Von', von), h('label', null, 'Bis', bis)),
      h('div', { class: 'row-actions' }, h('button', { class: 'btn small', type: 'button', onclick: () => {
        if (!von.value || !bis.value) { toast('Bitte Anfang und Ende wählen.', true); return; }
        const s = tsAt(key, von.value);
        let e = tsAt(key, bis.value);
        if (e <= s) e += 86400;
        dienstTun({ action: 'dienst_gerufen_neu', s, e }, 'Einsatz nachgetragen');
      } }, 'Einsatz speichern')));
  }

  /* ----- Tausch-Buch ----- */
  function dienstTausch() {
    const T = S.dienst.tausch || [];
    const saldo = {};
    T.forEach((x) => { if (x.offen) saldo[x.mit] = (saldo[x.mit] || 0) + (x.art === 'abgegeben' ? 1 : -1); });
    const zeilen = Object.keys(saldo).filter((k) => saldo[k] !== 0).sort().map((k) => (saldo[k] > 0
      ? k + ' schuldet dir ' + mZahl(saldo[k], 'Dienst', 'Dienste')
      : 'Du schuldest ' + k + ' ' + mZahl(-saldo[k], 'Dienst', 'Dienste')));
    let art = 'uebernommen';
    const mit = h('input', { type: 'text', list: 'dp-namen', maxlength: '40', placeholder: 'Mit wem?', 'aria-label': 'Name der Kollegin oder des Kollegen', class: 'dp-url' });
    const namen = Array.from(new Set(T.map((x) => x.mit))).sort();
    const tag = h('input', { type: 'date', value: S.dpTag || isoDate(new Date()), 'aria-label': 'Tag des Tauschs' });
    const notiz = h('input', { type: 'text', maxlength: '120', placeholder: 'Notiz (optional)', 'aria-label': 'Notiz', class: 'dp-url' });
    const bA = h('button', { class: 'btn small primary', type: 'button', 'aria-pressed': 'true' }, 'Ich habe übernommen');
    const bB = h('button', { class: 'btn small', type: 'button', 'aria-pressed': 'false' }, 'Ich habe abgegeben');
    const wahl = (a) => { art = a; bA.className = 'btn small' + (a === 'uebernommen' ? ' primary' : ''); bB.className = 'btn small' + (a === 'abgegeben' ? ' primary' : ''); bA.setAttribute('aria-pressed', a === 'uebernommen' ? 'true' : 'false'); bB.setAttribute('aria-pressed', a === 'abgegeben' ? 'true' : 'false'); };
    bA.addEventListener('click', () => wahl('uebernommen')); bB.addEventListener('click', () => wahl('abgegeben'));
    const sortiert = T.slice().sort((a, b) => (a.tag < b.tag ? 1 : -1));
    const zeile = (x) => h('div', { class: 'dp-tausch-zeile' + (x.offen ? '' : ' fertig') },
      h('span', null, h('strong', { text: fmtDM.format(parseDate(x.tag)) + ' · ' + x.mit }), h('small', { text: ' · ' + (x.art === 'uebernommen' ? 'ich habe übernommen' : 'ich habe abgegeben') + (x.notiz ? ' · ' + x.notiz : '') + (x.offen ? '' : ' · erledigt') })),
      h('span', { class: 'row-actions' },
        h('button', { class: 'btn small', type: 'button', onclick: () => dienstTun({ action: 'tausch_offen', id: x.id, offen: !x.offen }, x.offen ? 'Als erledigt markiert' : 'Wieder offen') }, x.offen ? 'erledigt' : 'wieder offen'),
        armed('Löschen', 'Wirklich?', () => dienstTun({ action: 'tausch_weg', id: x.id }, 'Gelöscht'))));
    return h('section', { class: 'dp-tausch' },
      h('h3', { text: 'Tausch-Buch' }),
      zeilen.length ? zeilen.map((z) => h('p', { class: 'dp-tausch-saldo', text: z })) : h('p', { class: 'hint', text: T.length ? 'Alles ausgeglichen.' : 'Noch kein Tausch eingetragen.' }),
      h('details', { class: 'howto', 'data-k': 'tausch' }, h('summary', null, 'Tausch notieren'),
        h('datalist', { id: 'dp-namen' }, namen.map((n) => h('option', { value: n }))),
        mit, h('div', { class: 'seg' }, bA, bB), h('div', { class: 'dp-felder' }, h('label', null, 'Tag', tag)), notiz,
        h('div', { class: 'row-actions' }, h('button', { class: 'btn small primary', type: 'button', onclick: () => {
          if (!tag.value) { toast('Bitte einen Tag wählen.', true); return; }
          dienstTun({ action: 'tausch_neu', tag: tag.value, mit: mit.value, art, notiz: notiz.value }, 'Tausch notiert');
        } }, 'Speichern'))),
      sortiert.length ? h('div', { class: 'dp-tausch-liste' }, sortiert.slice(0, 6).map(zeile)) : null,
      sortiert.length > 6 ? h('details', { class: 'howto', 'data-k': 'tausch-alle' }, h('summary', null, 'Ältere Einträge (' + (sortiert.length - 6) + ')'), sortiert.slice(6).map(zeile)) : null);
  }

  /* ----- Sicherung: Hinweis, wenn sie länger her ist; auf Wunsch mit ICS-Datei ----- */
  const sichAlterTage = () => {
    const e = S.dienst.einst, ref = e.sicherung || e.start || nowSek();
    return Math.floor((nowSek() - ref) / 86400);
  };
  function sicherungHinweis() {
    const e = S.dienst.einst;
    if (!e.sichTage || S.dpf) return null;
    if (!Object.keys(obj(S.dienst.tage)).length && !S.dienst.gerufen.length) return null;
    const tage = sichAlterTage();
    if (tage < e.sichTage) return null;
    return h('section', { class: 'dp-hinweis', role: 'region', 'aria-label': 'Sicherung' },
      h('p', null, h('strong', { text: e.sicherung ? 'Letzte Sicherung vor ' + mZahl(tage, 'Tag', 'Tagen') + '.' : 'Noch nie gesichert.' }), ' Die Daten liegen nur auf diesem Handy.'),
      h('button', { class: 'btn small primary', type: 'button', onclick: () => sicherungMachen() }, 'Jetzt sichern' + (e.sichIcs ? ' (mit ICS-Datei)' : '')));
  }
  /** Browser (iPhone, Chrome): Teilen-Menü des Geräts mit Dateien. true = geteilt oder abgebrochen, false = nicht möglich (dann Download) */
  async function browserTeilen(liste) {
    try {
      if (!navigator.share || !navigator.canShare || typeof File !== 'function') return false;
      const dateien = liste.map((f) => new File([f.text], f.name, { type: f.mime }));
      if (!navigator.canShare({ files: dateien })) return false;
      await navigator.share({ files: dateien, title: liste[0].name });
      return true;
    } catch (e) { return !!(e && e.name === 'AbortError'); }
  }
  async function dateienSenden(liste) {
    const P = capP('Datei');
    if (P && P.senden && liste.length > 1) { await P.senden({ dateien: liste }); return; }
    if (!P && liste.length > 1 && await browserTeilen(liste)) return;
    for (const f of liste) await datei(f.name, f.text, f.mime, liste.length === 1 ? 'send' : 'view');
  }
  async function sicherungMachen() {
    const e = S.dienst.einst;
    try {
      const d = await api({ action: 'export' });
      const liste = [{ name: 'dienstplan-sicherung-' + isoDate(new Date()) + '.json', text: JSON.stringify(d.daten), mime: 'application/json' }];
      if (e.sichIcs) {
        const r = await api({ action: 'ics', von: isoDate(new Date()), bis: isoDate(addDays(new Date(), 92)), typen: ['ruf', 'f1', 'spaet', 'frei', 'urlaub'], gerufen: true });
        liste.push({ name: r.name, text: r.ics, mime: 'text/calendar' });
      }
      await dateienSenden(liste);
      await dienstTun({ action: 'sicherung_ok' }, liste.length > 1 ? 'Sicherung und ICS-Datei weitergegeben' : 'Sicherung weitergegeben');
    } catch (err) { toast(err.message || 'Das hat nicht geklappt.', true); }
  }

  /* ----- Einstellungen: Erinnerungen, Ruhezeit, Sicherung ----- */
  function auswahl(liste, wert, label) {
    const s = h('select', { 'aria-label': label, class: 'dp-select' });
    const l = liste.slice();
    if (!l.some((x) => x[0] === wert)) l.push([wert, String(wert)]);
    l.sort((a, b) => a[0] - b[0]).forEach((x) => { const o = h('option', { value: String(x[0]), text: x[1] }); if (x[0] === wert) o.selected = true; s.append(o); });
    return s;
  }
  function erinnerungenBlock() {
    const e = S.dienst.einst;
    const an = h('input', { type: 'checkbox', checked: e.erinnerung });
    const uhr = h('input', { type: 'time', value: e.uhr, 'aria-label': 'Uhrzeit der Erinnerung' });
    const weck = auswahl([[0, 'kein Vorschlag'], [60, '1 Stunde vorher'], [90, '1,5 Stunden vorher'], [120, '2 Stunden vorher'], [150, '2,5 Stunden vorher'], [180, '3 Stunden vorher']], e.weck, 'Wecker-Vorschlag');
    const ruhe = auswahl([[8, '8 Stunden'], [9, '9 Stunden'], [10, '10 Stunden'], [11, '11 Stunden'], [12, '12 Stunden']], e.ruhe, 'Mindest-Ruhezeit');
    const sich = auswahl([[0, 'nie erinnern'], [14, 'nach 14 Tagen'], [30, 'nach 30 Tagen'], [60, 'nach 60 Tagen'], [90, 'nach 90 Tagen']], e.sichTage, 'Sicherungs-Erinnerung');
    const ics = h('input', { type: 'checkbox', checked: e.sichIcs });
    const DPn = capP('Datei'), LN = capP('LocalNotifications');
    return h('details', { class: 'howto dp-einst', 'data-k': 'erinn' },
      h('summary', null, 'Erinnerungen und Hinweise'),
      h('label', { class: 'check' }, an, 'Abends vorher erinnern (Rufdienst, F1, F2)'),
      h('div', { class: 'dp-felder' }, h('label', null, 'Uhrzeit', uhr), h('label', null, 'Wecker-Vorschlag', weck)),
      h('div', { class: 'dp-felder' }, h('label', null, 'Mindest-Ruhezeit', ruhe), h('label', null, 'Sicherung erinnern', sich)),
      h('label', { class: 'check' }, ics, 'Bei der Sicherung auch die ICS-Datei der nächsten 3 Monate mitschicken'),
      h('div', { class: 'row-actions' }, h('button', { class: 'btn small primary', type: 'button', onclick: () => {
        dienstTun({ action: 'einstellungen', einst: { erinnerung: an.checked, uhr: uhr.value, weck: Number(weck.value), ruhe: Number(ruhe.value), sichTage: Number(sich.value), sichIcs: ics.checked } }, 'Gespeichert');
      } }, 'Speichern')),
      LN ? null : h('p', { class: 'hint', text: 'Erinnerungen am Vorabend, Widget und Wecker-Knopf gibt es nur in der Android-App.' }),
      DPn && DPn.widget ? h('p', { class: 'hint', text: 'Widget: Startbildschirm lange drücken → Widgets → Dienstplan (zeigt Heute und Morgen).' }) : null);
  }

  /* ----- Wecker (Uhr-App des Handys öffnet sich mit der Zeit) ----- */
  function weckZeit(x) {
    const w = S.dienst && S.dienst.einst ? S.dienst.einst.weck : 0;
    if (!x || (x.typ !== 'f1' && x.typ !== 'spaet') || !x.s || !w) return '';
    return hhmm(new Date((x.s - w * 60) * 1000));
  }
  async function weckerStellen(hm, titel) {
    const p = hm.split(':').map(Number);
    try { await capP('Datei').wecker({ stunde: p[0], minute: p[1], text: 'Dienst: ' + titel }); } catch (e) { toast('Die Uhr-App ließ sich nicht öffnen.', true); }
  }

  /* ----- Handy: Widget-Daten, Erinnerungen (Vorabend, Sicherung), laufender Einsatz in der Leiste ----- */
  function kurzText(x, key) {
    if (!x || !x.typ) return 'kein Dienst eingetragen';
    if (x.typ === 'frei') return 'Frei';
    if (x.typ === 'urlaub') return 'Urlaub';
    if (x.typ === 'ruf') return dienstGelb(key) ? 'Rufdienst · 24 Std' : 'Rufdienst · ab ' + fmtTime.format(new Date(x.s * 1000)) + ' bis ' + fmtTime.format(new Date(x.e * 1000));
    return dTitel(x.typ) + ' · ' + fmtTime.format(new Date(x.s * 1000)) + '–' + fmtTime.format(new Date(x.e * 1000));
  }
  function widgetDaten(D) {
    const z = [], t0 = dayStart(new Date());
    for (let i = 0; i < 60; i++) { const k = isoDate(addDays(t0, i)); z.push(k + '|' + kurzText(obj(D.tage)[k], k)); }
    return z.join('\n');
  }
  let nativTimer = null;
  function nativSyncSoon() { clearTimeout(nativTimer); nativTimer = setTimeout(nativSync, 900); }
  async function nativSync() {
    const D = S.dienst;
    if (!D || !D.einst) return;
    const P = capP('Datei'), LN = capP('LocalNotifications');
    if (P && P.widget) { try { await P.widget({ daten: widgetDaten(D) }); } catch (e) { /* egal */ } }
    if (LN) { try { await erinnerungenPlanen(LN, D); } catch (e) { /* egal */ } }
  }
  async function erinnerungenPlanen(LN, D) {
    const e = D.einst;
    let p = await LN.checkPermissions();
    if (p.display !== 'granted' && (e.erinnerung || e.sichTage) && !readPref('notif-gefragt', '')) { writePref('notif-gefragt', '1'); p = await LN.requestPermissions(); }
    if (p.display !== 'granted') return;
    const pend = await LN.getPending();
    const alt = ((pend && pend.notifications) || []).filter((n) => n.id !== 2).map((n) => ({ id: n.id }));
    if (alt.length) await LN.cancel({ notifications: alt });
    const neu = [], jetzt = Date.now(), t0 = dayStart(new Date());
    if (e.erinnerung) {
      const uh = e.uhr.split(':').map(Number);
      for (let i = 0; i <= 21; i++) {
        const tag = addDays(t0, i), key = isoDate(tag), x = obj(D.tage)[key];
        if (!x || ['ruf', 'f1', 'spaet'].indexOf(x.typ) < 0) continue;
        const at = new Date(tag.getFullYear(), tag.getMonth(), tag.getDate() - 1, uh[0], uh[1], 0);
        if (at.getTime() <= jetzt + 30000) continue;
        const wk = weckZeit(x);
        neu.push({
          id: Number(key.replace(/-/g, '')), title: 'Morgen: ' + dTitel(x.typ),
          body: kurzText(x, key).replace(/^[^·]*· /, '') + (wk ? ' · Wecker-Vorschlag ' + wk : ''),
          schedule: { at, allowWhileIdle: true },
        });
      }
    }
    if (e.sichTage > 0 && (Object.keys(obj(D.tage)).length || D.gerufen.length)) {
      const ref = (e.sicherung || e.start || nowSek()) * 1000;
      let at = new Date(ref + e.sichTage * 86400000);
      at = new Date(at.getFullYear(), at.getMonth(), at.getDate(), 18, 0, 0);
      if (at.getTime() <= jetzt) { at = addDays(dayStart(new Date()), 1); at = new Date(at.getFullYear(), at.getMonth(), at.getDate(), 18, 0, 0); }
      neu.push({ id: 1, title: 'Dienstplan sichern', body: 'Die letzte Sicherung ist länger her – in der App „Jetzt sichern“.', schedule: { at, allowWhileIdle: true } });
    }
    if (neu.length) await LN.schedule({ notifications: neu });
    const l = D.laeuft || 0;
    if (l && S.nativEinsatz !== l) {
      S.nativEinsatz = l;
      await LN.schedule({ notifications: [{ id: 2, title: 'Einsatz läuft seit ' + fmtTime.format(new Date(l * 1000)), body: 'In der App „Einsatz beendet“ tippen.', ongoing: true, autoCancel: false }] });
    } else if (!l && S.nativEinsatz) {
      S.nativEinsatz = 0;
      try { await LN.cancel({ notifications: [{ id: 2 }] }); } catch (x) { /* egal */ }
      try { await LN.removeDeliveredNotifications({ notifications: [{ id: 2 }] }); } catch (x) { /* egal */ }
    }
  }
  window.DP_PLUS = { jahresZahlen, ruhezeiten, wunschMonat, kurzText, widgetDaten, erinnerungenPlanen: (LN, D) => erinnerungenPlanen(LN, D) }; // für die Tests
  /* ---------- Dienstplan per Foto, Teil 1: Bildauswertung (1.2.0) ----------
     Reines Rechnen auf Pixeln, kein DOM, keine Texterkennung, kein Netz. Ablauf:
     1. dpfGitter: lange dunkle Linien im Foto suchen (waagerecht/senkrecht), das größte zusammenhängende Gitter = Tabelle.
        Text rechts neben der Tabelle (Telefonlisten, Zusatznamen) hat keine Linien und fällt dadurch heraus.
     2. dpfTabelle: Tabelle gerade ziehen, Zeilen/Spalten aus den Linien, Kopfzeile, gefüllte Datumszeilen (= Tage im Monat),
        gelbe Zeilen, „X“-Zeilen → Listenart (Rufdienst: 5–6 Spalten, eine Namensspalte; Spätdienst: 4 Spalten, F1 und F2).
     3. dpfMusterAus: Namenszelle → kleines Muster (auf die Schrift zugeschnitten, Linien/Krümel weg, 96×24, normiert);
        dpfAehnlich vergleicht es mit mitgelieferten und gelernten „Name“-Mustern. */
  const DPF_W = 720, MW = 120, MH = 20; // Breite des geraden Bildes; Größe eines Namensmusters (1.2.0: breiter, lange Namen passen ganz hinein)
  const DPF_K = 3.75; // Musterhöhe = 3,75 Streuungen der Tinte (an echten und erzeugten Fotos ausgemessen)
  const DPF_SICHER = 0.78, DPF_UNSICHER = 0.7; // ab hier angehakt / ab hier „bitte prüfen“

  const dpfGrauVon = (d, n) => { const g = new Uint8Array(n); for (let i = 0, j = 0; i < n; i++, j += 4) g[i] = (d[j] * 0.3 + d[j + 1] * 0.59 + d[j + 2] * 0.11) | 0; return g; };

  /** Projektive Abbildung, die die Punkte a[i] auf b[i] legt (je 4) – Lösung des 8×8-Gleichungssystems */
  function homographie(a, b) {
    const M = [], v = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = a[i], [u, w] = b[i];
      M.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); v.push(u);
      M.push([0, 0, 0, x, y, 1, -w * x, -w * y]); v.push(w);
    }
    for (let c = 0; c < 8; c++) {
      let p = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      [M[c], M[p]] = [M[p], M[c]]; [v[c], v[p]] = [v[p], v[c]];
      const d = M[c][c] || 1e-12;
      for (let r = 0; r < 8; r++) {
        if (r === c) continue;
        const k = M[r][c] / d;
        if (!k) continue;
        for (let j = c; j < 8; j++) M[r][j] -= k * M[c][j];
        v[r] -= k * v[c];
      }
    }
    return v.map((x, i) => x / (M[i][i] || 1e-12));
  }
  const hAbb = (m, [x, y]) => { const n = m[6] * x + m[7] * y + 1; return [(m[0] * x + m[1] * y + m[2]) / n, (m[3] * x + m[4] * y + m[5]) / n]; };

  /** Viereck P (Pixel im Foto: o.l., o.r., u.r., u.l.) auf W×H gerade ziehen → { rgba, grau } */
  function dpfEntzerren(sd, sw, sh, P, W, H) {
    const m = homographie([[0, 0], [W, 0], [W, H], [0, H]], P);
    const od = new Uint8ClampedArray(W * H * 4), grau = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const n = m[6] * x + m[7] * y + 1;
        const u = (m[0] * x + m[1] * y + m[2]) / n, v = (m[3] * x + m[4] * y + m[5]) / n;
        const o = (y * W + x) * 4;
        let r = 255, g = 255, b = 255;
        if (u >= 0 && v >= 0 && u < sw - 1 && v < sh - 1) {
          const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0;
          const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4;
          const mix = (k) => (sd[i00 + k] * (1 - fx) + sd[i10 + k] * fx) * (1 - fy) + (sd[i01 + k] * (1 - fx) + sd[i11 + k] * fx) * fy;
          r = mix(0); g = mix(1); b = mix(2);
        }
        od[o] = r; od[o + 1] = g; od[o + 2] = b; od[o + 3] = 255;
        grau[y * W + x] = (r * 0.3 + g * 0.59 + b * 0.11) | 0;
      }
    }
    return { rgba: od, grau };
  }

  /** Tabellengitter im Foto: waagerechte Linien {a,b,von,bis} (y = a·x + b, oben → unten) und senkrechte (x = a·y + b, links → rechts) */
  function dpfGitter(g, w, h) {
    const s = Math.max(w, h) / 2000, n = w * h;
    const L = Math.max(30, Math.round(90 * s)); // Mindestlänge einer Linie – Schrift ist nie so lang
    const LUECKE = Math.max(4, Math.round(7 * s)); // Kreuzungen/Aussetzer innerhalb einer Linie
    const T = [Math.max(1, Math.round(2 * s)), Math.max(2, Math.round(4 * s))], C = 14;
    const rh = new Uint8Array(n), rv = new Uint8Array(n);
    for (const t of T) {
      for (let y = t; y < h - t; y++) {
        for (let x = t; x < w - t; x++) {
          const i = y * w + x, v = g[i] + C;
          if (v < g[i - t * w] && v < g[i + t * w]) rh[i] = 1; // dunkler als darüber und darunter: waagerechter Strich
          if (v < g[i - t] && v < g[i + t]) rv[i] = 1; // dunkler als links und rechts: senkrechter Strich
        }
      }
    }
    // Schräglage schätzen (Foto leicht gedreht): Winkel, unter dem die Strich-Punkte die schärfsten Häufungen bilden
    const neigung = (R, quer) => {
      const px = [];
      for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (R[y * w + x]) px.push(quer ? y : x, quer ? x : y);
      let best = 0, bestWert = -1;
      for (let gr = -8; gr <= 8.001; gr += 0.25) {
        const t = Math.tan(gr * Math.PI / 180), bins = new Map();
        for (let k = 0; k < px.length; k += 2) { const b = Math.round((px[k + 1] - px[k] * t) / 2); bins.set(b, (bins.get(b) || 0) + 1); }
        let wert = 0;
        bins.forEach((c) => { wert += c * c; });
        if (wert > bestWert) { bestWert = wert; best = t; }
      }
      return best;
    };
    const th = neigung(rh, false), tv = neigung(rv, true);
    // nur lange Läufe entlang dieser Neigung (quer zur Linie um 1 px verbreitert) – Schrift ist nie so lang
    const HM = new Uint8Array(n), VM = new Uint8Array(n);
    const laeufe = (R, M, lang, kurz, t, quer) => { // quer: senkrechte Linien (u = y, v = x)
      const at = (u, v) => (quer ? u * w + v : v * w + u);
      const vmax = quer ? w : h, rand = Math.ceil(Math.abs(t) * lang) + 2;
      for (let v0 = -rand; v0 < vmax + rand; v0++) {
        let st = -1, la = -1;
        const zu = () => { if (st >= 0 && la - st + 1 >= L) for (let u = st; u <= la; u++) { const v = Math.round(v0 + u * t); if (v >= 0 && v < vmax) M[at(u, v)] = 1; } st = -1; };
        for (let u = 0; u < lang; u++) {
          const v = Math.round(v0 + u * t);
          const an = v >= 1 && v < vmax - 1 && (R[at(u, v - 1)] | R[at(u, v)] | R[at(u, v + 1)]);
          if (an) { if (st < 0) st = u; la = u; } else if (st >= 0 && u - la > LUECKE) zu();
        }
        zu();
      }
    };
    laeufe(rh, HM, w, h, th, false);
    laeufe(rv, VM, h, w, tv, true);
    // zusammenhängende Gebilde aus beiden Linienarten; das Gitter der Tabelle hat viele von beiden
    const lab = new Int32Array(n), stack = new Int32Array(n);
    let best = 0, bestWert = 0, nr = 0;
    for (let i0 = 0; i0 < n; i0++) {
      if (lab[i0] || !(HM[i0] | VM[i0])) continue;
      nr++;
      let sp = 0, nh = 0, nv = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
      stack[sp++] = i0; lab[i0] = nr;
      while (sp) {
        const i = stack[--sp], x = i % w, y = (i / w) | 0;
        nh += HM[i]; nv += VM[i];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx, j = yy * w + xx;
            if (xx < 0 || xx >= w || lab[j] || !(HM[j] | VM[j])) continue;
            lab[j] = nr; stack[sp++] = j;
          }
        }
      }
      const wert = Math.min(nh, nv);
      if (x1 - x0 > w * 0.15 && y1 - y0 > h * 0.1 && wert > bestWert) { bestWert = wert; best = nr; }
    }
    if (!best) return null;
    // einzelne Linien des Gitters: zusammenhängende Teile der Waagerecht- bzw. Senkrecht-Maske, je eine Gerade
    const linien = (M, quer) => {
      const seen = new Uint8Array(n), teile = [];
      for (let i0 = 0; i0 < n; i0++) {
        if (seen[i0] || !M[i0] || lab[i0] !== best) continue;
        let sp = 0;
        const t = { n: 0, su: 0, sv: 0, suu: 0, suv: 0, von: 1e9, bis: -1e9 };
        stack[sp++] = i0; seen[i0] = 1;
        while (sp) {
          const i = stack[--sp], x = i % w, y = (i / w) | 0;
          const u = quer ? y : x, v = quer ? x : y; // u = entlang der Linie, v = quer dazu
          t.n++; t.su += u; t.sv += v; t.suu += u * u; t.suv += u * v;
          if (u < t.von) t.von = u; if (u > t.bis) t.bis = u;
          for (let dy = -1; dy <= 1; dy++) {
            const yy = y + dy;
            if (yy < 0 || yy >= h) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const xx = x + dx, j = yy * w + xx;
              if (xx < 0 || xx >= w || seen[j] || !M[j] || lab[j] !== best) continue;
              seen[j] = 1; stack[sp++] = j;
            }
          }
        }
        if (t.bis - t.von >= L) teile.push(t);
      }
      const fit = (t) => { const d = t.n * t.suu - t.su * t.su; t.a = d ? (t.n * t.suv - t.su * t.sv) / d : 0; t.b = (t.sv - t.a * t.su) / t.n; return t; };
      teile.forEach(fit);
      // unterbrochene Stücke derselben Linie zusammenlegen
      const at = (t, u) => t.a * u + t.b;
      let merged = true;
      while (merged) {
        merged = false;
        for (let i = 0; i < teile.length && !merged; i++) {
          for (let j = i + 1; j < teile.length && !merged; j++) {
            const p = teile[i], q = teile[j], um = (Math.max(p.von, q.von) + Math.min(p.bis, q.bis)) / 2;
            if (Math.abs(at(p, um) - at(q, um)) < 4 * Math.max(1, s) && Math.abs(p.a - q.a) < 0.03) {
              ['n', 'su', 'sv', 'suu', 'suv'].forEach((k) => { p[k] += q[k]; });
              p.von = Math.min(p.von, q.von); p.bis = Math.max(p.bis, q.bis);
              fit(p); teile.splice(j, 1); merged = true;
            }
          }
        }
      }
      return teile;
    };
    let hl = linien(HM, false), vl = linien(VM, true);
    const breite = Math.max(...hl.map((t) => t.bis), 0) - Math.min(...hl.map((t) => t.von), 1e9);
    const hoehe = Math.max(...vl.map((t) => t.bis), 0) - Math.min(...vl.map((t) => t.von), 1e9);
    hl = hl.filter((t) => t.bis - t.von >= breite * 0.5);
    vl = vl.filter((t) => t.bis - t.von >= hoehe * 0.5);
    if (hl.length < 8 || vl.length < 2) return null;
    const xm = (Math.min(...hl.map((t) => t.von)) + Math.max(...hl.map((t) => t.bis))) / 2;
    const ym = (Math.min(...vl.map((t) => t.von)) + Math.max(...vl.map((t) => t.bis))) / 2;
    hl.sort((p, q) => (p.a * xm + p.b) - (q.a * xm + q.b));
    vl.sort((p, q) => (p.a * ym + p.b) - (q.a * ym + q.b));
    // doppelt erkannte (zu dicht) weg, fehlende Zeilenlinien (Lücke ≈ 2, 3 … Zeilen) ergänzen
    const pos = (t) => t.a * xm + t.b;
    const abst = [];
    for (let k = 1; k < hl.length; k++) abst.push(pos(hl[k]) - pos(hl[k - 1]));
    const zh = abst.slice().sort((p, q) => p - q)[abst.length >> 1];
    const hz = [hl[0]];
    for (let k = 1; k < hl.length; k++) {
      const vor = hz[hz.length - 1], d = pos(hl[k]) - pos(vor);
      if (d < zh * 0.5) { if (hl[k].bis - hl[k].von > vor.bis - vor.von) hz[hz.length - 1] = hl[k]; continue; }
      const z = Math.round(d / zh);
      if (z >= 2 && Math.abs(d - z * zh) < zh * 0.3) {
        for (let j = 1; j < z; j++) hz.push({ a: vor.a + (hl[k].a - vor.a) * j / z, b: vor.b + (hl[k].b - vor.b) * j / z, von: vor.von, bis: vor.bis, ergaenzt: true });
      }
      hz.push(hl[k]);
    }
    const vz = [vl[0]];
    for (let k = 1; k < vl.length; k++) if ((vl[k].a * ym + vl[k].b) - (vz[vz.length - 1].a * ym + vz[vz.length - 1].b) > zh * 0.6) vz.push(vl[k]);
    return { hl: hz, vl: vz, zh };
  }
  /** Schnittpunkt waagerechte Linie (y = a·x + b) × senkrechte Linie (x = c·y + d) */
  const dpfSchnitt = (hz, vt) => { const x = (vt.a * hz.b + vt.b) / (1 - vt.a * hz.a); return [x, hz.a * x + hz.b]; };

  /** Statistik einer Zelle im geraden Bild: Papierhelligkeit, Tintenanteil, Gelb (Mittelwert von min(R,G) − B) */
  function dpfZelle(rgba, grau, W, xa, xb, ya, yb) {
    const mx = Math.round((xb - xa) * 0.12), my = Math.round((yb - ya) * 0.2);
    xa = Math.round(xa) + mx; xb = Math.round(xb) - mx; ya = Math.round(ya) + my; yb = Math.round(yb) - my;
    if (xb <= xa || yb <= ya) return { tinte: 0, gelb: 0 };
    const werte = [];
    let gelb = 0;
    for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) { const i = y * W + x; werte.push(grau[i]); gelb += Math.min(rgba[i * 4], rgba[i * 4 + 1]) - rgba[i * 4 + 2]; }
    werte.sort((p, q) => p - q);
    const bg = werte[werte.length >> 1];
    let t = 0;
    for (const v of werte) if (v < bg - 40) t++;
    return { tinte: t / werte.length, gelb: gelb / werte.length, bg };
  }

  /** Die ganze Tabelle auswerten: gerades Bild, Zeilen, Spalten, gefüllte Tage, gelbe/X-Zeilen, Listenart. null = nichts gefunden */
  function dpfTabelle(sd, sw, sh) {
    const g = dpfGrauVon(sd, sw * sh);
    const git = dpfGitter(g, sw, sh);
    if (!git) return null;
    const { hl, vl } = git;
    const li = vl[0], re = vl[vl.length - 1];
    const P = [dpfSchnitt(hl[0], li), dpfSchnitt(hl[0], re), dpfSchnitt(hl[hl.length - 1], re), dpfSchnitt(hl[hl.length - 1], li)];
    const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    const br = (dist(P[0], P[1]) + dist(P[3], P[2])) / 2, ho = (dist(P[0], P[3]) + dist(P[1], P[2])) / 2;
    if (br < sw * 0.2 || ho < sh * 0.2) return null;
    const W = DPF_W, H = Math.max(240, Math.min(4000, Math.round(W * ho / br)));
    const { rgba, grau } = dpfEntzerren(sd, sw, sh, P, W, H);
    const inv = homographie(P, [[0, 0], [W, 0], [W, H], [0, H]]);
    const Y = hl.map((t) => (hAbb(inv, dpfSchnitt(t, li))[1] + hAbb(inv, dpfSchnitt(t, re))[1]) / 2);
    const X = vl.map((t) => (hAbb(inv, dpfSchnitt(hl[0], t))[0] + hAbb(inv, dpfSchnitt(hl[hl.length - 1], t))[0]) / 2);
    X[0] = 0; X[X.length - 1] = W; Y[0] = 0; Y[Y.length - 1] = H;
    const spalten = [];
    for (let k = 1; k < X.length; k++) if (X[k] - X[k - 1] > W * 0.04) spalten.push([X[k - 1] / W, X[k] / W]);
    if (spalten.length < 2) return null;
    // Zeilen: 0 = Kopfzeile, danach Tage; gefüllt = Tinte in der Datumsspalte
    const zeilen = [];
    for (let r = 0; r + 1 < Y.length; r++) {
      const d = dpfZelle(rgba, grau, W, spalten[0][0] * W, spalten[0][1] * W, Y[r], Y[r + 1]);
      zeilen.push({ y0: Y[r], y1: Y[r + 1], tinte: d.tinte, gelb: d.gelb, x: false });
    }
    const k = spalten.length;
    if (k >= 4) { // „X“ in beiden letzten Spalten (Spätdienst-Liste am Wochenende)
      const Yr = Y.map(Math.round), xs = [k - 2, k - 1].map((c) => dpfSpaltenMuster(grau, W, H, Yr, dpfBandVon(spalten[c])));
      zeilen.forEach((z, r) => { z.x = dpfIstX(xs[0][r]) && dpfIstX(xs[1][r]); });
    }
    let tage = 0;
    while (1 + tage < zeilen.length && zeilen[1 + tage].tinte > 0.02) tage++;
    const ecken = (n) => {
      const a = hl[1], z = hl[Math.min(hl.length - 1, 1 + n)];
      return [dpfSchnitt(a, li), dpfSchnitt(a, re), dpfSchnitt(z, re), dpfSchnitt(z, li)].map(([x, y]) => [x / sw, y / sh]);
    };
    return { rgba, grau, W, H, Y, spalten, zeilen, tage, ecken, zeilenZahl: zeilen.length - 1 };
  }

  /** Ausschnitt Tage 1…n aus der ausgewerteten Tabelle → Felder wie beim Gerade-Ziehen von Hand */
  function dpfAusschnitt(t, n) {
    const r1 = Math.min(t.zeilen.length - 1, n);
    const y0 = Math.round(t.Y[1]), y1 = Math.round(t.Y[Math.min(t.Y.length - 1, 1 + r1)]), H = Math.max(40, y1 - y0), W = t.W;
    const rgba = t.rgba.slice(y0 * W * 4, (y0 + H) * W * 4), grau = t.grau.slice(y0 * W, (y0 + H) * W);
    const grenzen = [];
    for (let k = 0; k <= n; k++) grenzen.push(k <= r1 ? Math.round(t.Y[1 + k]) - y0 : Math.round((t.Y[1 + r1] - t.Y[1]) / r1 * k));
    grenzen[n] = Math.min(grenzen[n], H);
    return { rgba, grau, W, H, grenzen, spalten: t.spalten.map((c) => c.slice()) };
  }

  /** Spalten im geraden Bild (ohne Gitter, z. B. nach Ecken von Hand): senkrechte Linien → Spalten [von, bis] */
  function dpfSpalten(grau, W, H) {
    // senkrechte Tabellenlinie = von oben bis unten dunkler als links und rechts daneben (Schrift reicht nie so weit)
    const y0 = Math.round(H * 0.03), y1 = Math.round(H * 0.97), ys = Math.max(1, Math.round((y1 - y0) / 400));
    const prof = new Float32Array(W);
    for (let x = 6; x < W - 6; x++) {
      let c = 0, t = 0;
      for (let y = y0; y < y1; y += ys) { t++; if ((grau[y * W + x - 6] + grau[y * W + x + 6]) / 2 - grau[y * W + x] > 15) c++; }
      prof[x] = c / t;
    }
    const linien = [0];
    for (let x = Math.round(W * 0.04); x < Math.round(W * 0.96); x++) {
      if (prof[x] < 0.45) continue;
      let bestX = x;
      while (x + 1 < W && prof[x + 1] >= 0.45) { x++; if (prof[x] > prof[bestX]) bestX = x; }
      if (bestX / W - linien[linien.length - 1] > 0.04) linien.push(bestX / W); // dicht beieinander = dieselbe Linie
    }
    linien.push(1);
    const sp = [];
    for (let k = 1; k < linien.length; k++) if (linien[k] - linien[k - 1] > 0.04) sp.push([linien[k - 1], linien[k]]);
    return sp;
  }
  /** Zeilengrenzen (ohne Gitter): gleichmäßig, dann je Grenze auf die dunkelste waagerechte Linie in der Nähe gerückt */
  function dpfGrenzen(grau, W, H, n) {
    const prof = new Float32Array(H);
    const x0 = Math.round(W * 0.02), x1 = Math.round(W * 0.98);
    for (let y = 0; y < H; y++) { let s = 0; for (let x = x0; x < x1; x++) s += 255 - grau[y * W + x]; prof[y] = s / (x1 - x0); }
    const sorted = Array.from(prof).sort((a, b) => a - b), median = sorted[sorted.length >> 1];
    const zh = H / n, b = [0];
    for (let k = 1; k < n; k++) {
      const y0 = Math.round(k * zh), win = Math.round(zh * 0.3);
      let best = y0, bv = -1;
      for (let y = Math.max(1, y0 - win); y <= Math.min(H - 2, y0 + win); y++) if (prof[y] > bv) { bv = prof[y]; best = y; }
      b.push(bv > median + 25 ? best : y0);
    }
    b.push(H);
    for (let k = 1; k < b.length; k++) if (b[k] <= b[k - 1]) b[k] = b[k - 1] + 1; // nie rückwärts
    return b;
  }

  /** Namenszelle → Muster 120×20 (Mittelwert 0, Streuung 1) + Maße der Schrift; null = leer.
      Nur das größte zusammenhängende Wort zählt (Krümel, Häkchen, Punkte daneben fallen weg), Tabellenlinien werden entfernt. */
  function dpfMusterAus(g, W, H, xa, xb, ya, yb) {
    xa = Math.max(0, Math.round(xa)); xb = Math.min(W, Math.max(xa + 8, Math.round(xb)));
    ya = Math.max(0, Math.round(ya)); yb = Math.min(H, Math.max(ya + 4, Math.round(yb)));
    const bw = xb - xa, bh = yb - ya;
    if (bw < 8 || bh < 4) return null;
    const ink = new Uint8Array(bw * bh);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) ink[y * bw + x] = 255 - g[(ya + y) * W + xa + x];
    // Papier je Spalte abziehen (Schatten, Verlauf, gelber Grund): 30-%-Wert der Spalte, Minimum in der Nachbarschaft
    const pap = new Uint8Array(bw), spalte = new Uint8Array(bh), papier = new Uint8Array(bw);
    for (let x = 0; x < bw; x++) { for (let y = 0; y < bh; y++) spalte[y] = ink[y * bw + x]; spalte.sort(); pap[x] = spalte[Math.floor(bh * 0.3)]; }
    for (let x = 0; x < bw; x++) { let m = 255; for (let k = Math.max(0, x - 6); k <= Math.min(bw - 1, x + 6); k++) if (pap[k] < m) m = pap[k]; papier[x] = m; }
    const hist = new Uint32Array(256);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const i = y * bw + x, v = Math.max(0, ink[i] - papier[x]); ink[i] = v; hist[v]++; }
    let acc = 0, bg = 0;
    while (bg < 255 && acc + hist[bg] < ink.length / 2) { acc += hist[bg]; bg++; } // Papier = Median
    let hi = 255, top = 0;
    while (hi > 0 && top + hist[hi] < ink.length * 0.01) { top += hist[hi]; hi--; } // kräftigste Tinte (99 %)
    const thr = bg + Math.max(24, (hi - bg) * 0.4); // passt sich an flaue, unscharfe Fotos an
    const an = (x, y) => ink[y * bw + x] > thr;
    // Tabellenlinien gehören nicht zum Namen: senkrecht = (fast) ganze Zellhöhe; waagerecht = langer, dünner Strich
    // (auch schräg angeschnitten, wenn das Papier gewölbt ist – Buchstaben haben über und unter sich Tinte)
    const sLin = new Uint8Array(bw), lin = new Uint8Array(bw * bh);
    for (let x = 0; x < bw; x++) {
      let c = 0;
      for (let y = 0; y < bh; y++) if (an(x, y) || (x && an(x - 1, y)) || (x < bw - 1 && an(x + 1, y))) c++;
      if (c >= bh * 0.9) { sLin[x] = 1; if (x) sLin[x - 1] = 1; if (x < bw - 1) sLin[x + 1] = 1; }
    }
    const lang = Math.max(12, bh * 1.5, bw * 0.15), duenn = Math.max(4, bh * 0.2);
    const senk = (x, y) => { let a = y, b = y; while (a > 0 && an(x, a - 1)) a--; while (b < bh - 1 && an(x, b + 1)) b++; return b - a + 1; };
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw;) {
        if (!an(x, y)) { x++; continue; }
        let e = x, dick = 0;
        while (e < bw && an(e, y)) { if (senk(e, y) > duenn) dick++; e++; } // dick = hier geht die Tinte weit nach oben/unten (Buchstabe)
        if (e - x >= lang && dick < (e - x) * 0.4) for (let k = x; k < e; k++) for (let d = -1; d <= 1; d++) if (y + d >= 0 && y + d < bh) lin[(y + d) * bw + k] = 1;
        x = e;
      }
    }
    const tinte = (x, y) => !sLin[x] && !lin[y * bw + x] && an(x, y);
    // Spaltenprofil → Wörter (Lücke größer als ~0,9 Schrifthöhe trennt)
    const prof = new Uint16Array(bw);
    let gy0 = bh, gy1 = -1, ges = 0;
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (tinte(x, y)) { prof[x]++; ges++; if (y < gy0) gy0 = y; if (y > gy1) gy1 = y; }
    if (ges < Math.max(12, bw * bh * 0.004)) return null; // leer (nur Papier, Linien, Krümel)
    const sh = Math.max(4, gy1 - gy0 + 1), luecke = Math.max(3, Math.round(sh * 0.9));
    const woerter = [];
    for (let x = 0; x < bw; x++) {
      if (!prof[x]) continue;
      const w = woerter[woerter.length - 1];
      if (w && x - w.bis <= luecke) { w.bis = x; w.n += prof[x]; } else woerter.push({ von: x, bis: x, n: prof[x] });
    }
    const wort = woerter.reduce((p, q) => (q.n > p.n ? q : p));
    let x0 = wort.von, x1 = wort.bis, y0 = bh, y1 = -1;
    for (let y = 0; y < bh; y++) for (let x = x0; x <= x1; x++) if (tinte(x, y)) { if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (wort.n < 12 || x1 - x0 < 4 || y1 < y0) return null;
    const masse = { b: x1 - x0 + 1, h: y1 - y0 + 1, woerter: woerter.filter((w) => w.n >= wort.n * 0.5).length, zellB: bw, zellH: bh };
    // Maßstab und Lage aus der Verteilung der Tinte (Schwerpunkt, Streuung): unempfindlich gegen Schwelle und Strichstärke.
    // Seitenverhältnis bleibt (links bündig) – so unterscheiden sich lange und kurze Namen
    const wert = (x, y) => (x >= 0 && y >= 0 && x < bw && y < bh && x >= x0 - 1 && x <= x1 + 1 && !sLin[x] && !lin[y * bw + x] ? Math.max(0, ink[y * bw + x] - bg - 6) : 0);
    let sw = 0, swy = 0, swyy = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const q = wert(x, y); sw += q; swy += q * y; swyy += q * y * y; }
    if (!sw) return null;
    const cy = swy / sw, sdy = Math.sqrt(Math.max(1, swyy / sw - cy * cy));
    const sc = MH / (DPF_K * sdy), oy = cy - MH / 2 / sc, ox = x0 - 1 / sc;
    const v = new Float32Array(MW * MH);
    for (let my = 0; my < MH; my++) {
      const ya2 = Math.floor(oy + my / sc), yb2 = Math.max(ya2 + 1, Math.floor(oy + (my + 1) / sc));
      for (let mx = 0; mx < MW; mx++) {
        const xa2 = Math.floor(ox + mx / sc), xb2 = Math.max(xa2 + 1, Math.floor(ox + (mx + 1) / sc));
        if (xa2 > x1 + 1) break;
        let s2 = 0, c = 0;
        for (let y = ya2; y < yb2; y++) for (let x = xa2; x < xb2; x++) { s2 += wert(x, y); c++; }
        v[my * MW + mx] = s2 / c;
      }
    }
    // weichzeichnen (5×5), damit scharfe und unscharfe Fotos, dünne und fette Schrift zueinander passen
    const w2 = new Float32Array(v.length);
    for (let my = 0; my < MH; my++) {
      for (let mx = 0; mx < MW; mx++) {
        let s3 = 0, c = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const yy = my + dy, xx = mx + dx;
          if (yy >= 0 && yy < MH && xx >= 0 && xx < MW) { s3 += v[yy * MW + xx]; c++; }
        }
        w2[my * MW + mx] = s3 / c;
      }
    }
    let mean = 0;
    for (let k = 0; k < w2.length; k++) mean += w2[k];
    mean /= w2.length;
    let sd = 0;
    for (let k = 0; k < w2.length; k++) sd += (w2[k] - mean) * (w2[k] - mean);
    sd = Math.sqrt(sd / w2.length) || 1;
    for (let k = 0; k < w2.length; k++) w2[k] = (w2[k] - mean) / sd;
    return { v: w2, masse };
  }
  /** Alle Zellen einer Namensspalte → Muster (oder null). Die Zeilengrenzen werden dafür in der Spalte selbst noch einmal
      auf die Linie gerückt – bei gewölbtem Papier liegt sie dort ein paar Pixel anders als am Tabellenrand. */
  function dpfSpaltenMuster(grau, W, H, grenzen, band) {
    const xa = Math.max(0, Math.round(band[0] * W)), xb = Math.min(W, Math.round(band[1] * W)), n = grenzen.length - 1;
    const dunkel = (y) => { let s = 0; for (let x = xa; x < xb; x++) s += 255 - grau[y * W + x]; return s / Math.max(1, xb - xa); };
    const prof = new Float32Array(H);
    for (let y = 0; y < H; y++) prof[y] = dunkel(y);
    // Linie = dünner, sehr dunkler Streifen (Schrift ist höher, daher hier nicht „spitz“); Rand oben/unten bleibt
    const spitz = (y) => prof[y] - Math.max(prof[Math.max(0, y - 5)], prof[Math.min(H - 1, y + 5)]);
    const g = grenzen.slice();
    for (let k = 1; k < n; k++) {
      const win = Math.round((grenzen[k + 1] - grenzen[k - 1]) / 2 * 0.3);
      let best = grenzen[k], bv = -1;
      for (let y = Math.max(5, grenzen[k] - win); y <= Math.min(H - 6, grenzen[k] + win); y++) if (spitz(y) > bv) { bv = spitz(y); best = y; }
      if (bv > 25) g[k] = best;
    }
    const out = [];
    for (let i = 0; i < n; i++) {
      const a = g[i], b = Math.max(a + 4, g[i + 1]), zh = b - a;
      out.push(dpfMusterAus(grau, W, H, xa, xb, a + zh * 0.15, b - zh * 0.15));
    }
    return out;
  }
  /** „X“ statt Name (Wochenende/Feiertag auf der Spätdienst-Liste): ein kleines, etwa quadratisches Zeichen */
  const dpfIstX = (m) => !!m && m.masse.woerter === 1 && m.masse.b < m.masse.zellB * 0.22 && m.masse.b / m.masse.h > 0.55 && m.masse.b / m.masse.h < 1.8;

  /** Ähnlichkeit zweier Muster (Korrelation, leicht verschiebbar) */
  function dpfAehnlich(a, b) {
    let best = -1;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        let s = 0, c = 0;
        for (let y = Math.max(0, -dy); y < Math.min(MH, MH - dy); y++) {
          for (let x = Math.max(0, -dx); x < Math.min(MW, MW - dx); x++) { s += a[y * MW + x] * b[(y + dy) * MW + x + dx]; c++; }
        }
        if (c && s / c > best) best = s / c;
      }
    }
    return best;
  }
  const musterText = (v) => { const q = new Uint8Array(v.length); for (let i = 0; i < v.length; i++) q[i] = Math.max(0, Math.min(255, Math.round(v[i] * 32 + 128))); return btoa(String.fromCharCode.apply(null, q)); };
  const musterAus = (t) => { try { const s = atob(t); if (s.length !== MW * MH) return null; const v = new Float32Array(s.length); for (let i = 0; i < s.length; i++) v[i] = (s.charCodeAt(i) - 128) / 32; return v; } catch (e) { return null; } };

  /** Listenart aus dem Aufbau: Rufdienst = 5–6 Spalten (eine Namensspalte rechts, gelbe Wochenenden),
      Spätdienst = 4 Spalten (F1 und F2 rechts, zwei breite Namensspalten, „X“ an Wochenenden). → { art, sicher } */
  function dpfArtVon(spalten, gelbZeilen, xZeilen) {
    const k = spalten.length, br = (c) => c[1] - c[0];
    const ruf = k >= 5, spaet = k === 4 && br(spalten[2]) > 0.2 && br(spalten[3]) > 0.2;
    if (ruf && !spaet) return { art: 'ruf', sicher: gelbZeilen >= xZeilen };
    if (spaet && !ruf) return { art: 'spaet', sicher: xZeilen >= gelbZeilen };
    if (gelbZeilen >= 3 && gelbZeilen > xZeilen) return { art: 'ruf', sicher: false };
    if (xZeilen >= 3) return { art: 'spaet', sicher: false };
    return null;
  }
  /** Namensspalten je Listenart: Rufdienst → letzte Spalte; Spätdienst → vorletzte = F1, letzte = F2 */
  const dpfBandVon = (sp) => [Math.min(sp[1] - 0.06, sp[0] + 0.003), sp[1] - 0.003]; // fast bis an die Linien: linksbündige Namen beginnen dicht daneben
  function dpfNamensSpalten(art, spalten) {
    const k = spalten.length;
    if (art === 'ruf') return [{ typ: 'ruf', band: k >= 2 ? dpfBandVon(spalten[k - 1]) : [0.73, 0.99] }];
    if (k >= 4) return [{ typ: 'f1', band: dpfBandVon(spalten[k - 2]) }, { typ: 'spaet', band: dpfBandVon(spalten[k - 1]) }];
    return [{ typ: 'f1', band: [0.28, 0.61] }, { typ: 'spaet', band: [0.63, 0.99] }];
  }
  /* ---------- Dienstplan per Foto, Teil 2: mitgelieferte Namensmuster (1.2.0) ----------
     „Name“, ausgeschnitten aus den echten Listen Januar 2027 (Rufdienst: Schw./Pfl.; Spätdienst: F1 und F2),
     genauso gebildet wie die gelernten Muster – so erkennt die App den Namen schon beim ersten Foto.
     Erzeugt mit werkzeug/foto_saat.py (nicht von Hand ändern). */
  const DPF_SAAT = [];
  /* ---------- Dienstplan per Foto, Teil 3: Ablauf (1.2.0, nur für die einrichtende Person) ----------
     Liste fotografieren → die App findet die Tabelle selbst (Ecken, Zeilen = Tage, Spalten), erkennt die Listenart
     (Rufdienst: eine Namensspalte „Schw./Pfl.“; Spätdienst: F1 und F2 nebeneinander) und hakt die Zeilen mit deinem Namen an
     (mitgelieferte + gelernte Muster). Unsichere Zeilen werden nur markiert, nicht angehakt. Ecken und Spalten lassen sich wie
     bisher von Hand korrigieren. Übernehmen: dienst_set_viele je Dienstart (Rufdienst bzw. F1 und F2 getrennt).
     Alles bleibt im Handy. Läuft im Blatt „Dienstplan“ (S.dpf = Zustand des Ablaufs, renderDienst zeigt dann nur diesen). */
  const DPF_ARTEN = [['ruf', 'Rufdienst-Liste', 'eine Namensspalte'], ['spaet', 'Spätdienst-Liste', 'F1 und F2']];
  const ECKEN_NAMEN = ['oben links', 'oben rechts', 'unten rechts', 'unten links'];
  const dpfMerk = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem('dienstplan-dpf-' + k) || 'null'); localStorage.setItem('dienstplan-dpf-' + k, JSON.stringify(v)); } catch (e) { /* egal */ } return null; };
  const bandKey = (typ) => (typ === 'ruf' ? 'band-' : 'band2-') + typ; // 1.15.1: F1/F2 mit neuem Schlüssel (alte Ränder umfassten beide Spalten)
  const tageImMonat = (m) => new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  const monatName = (m) => new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' }).format(m);
  const leereSets = () => ({ ruf: new Set(), f1: new Set(), spaet: new Set() });
  const spaltenName = (typ) => (typ === 'ruf' ? 'Rufdienst' : dTitel(typ));
  const dpfDatum = (i) => isoDate(new Date(S.dpf.monat.getFullYear(), S.dpf.monat.getMonth(), i + 1));
  const dpfGesperrt = (typ, i) => typ !== 'ruf' && dienstGelb(dpfDatum(i)); // gelber Tag: kein F1/F2

  function dpfEnde(msg) {
    S.dpf = null;
    renderDienst();
    if (msg) toast(msg);
  }

  /** Ansicht je Schritt */
  function dienstFoto() {
    const f = S.dpf;
    const kopf = h('div', { class: 'dpf-kopf' }, h('h3', { text: 'Liste fotografieren' }),
      h('button', { class: 'btn small ghost', type: 'button', onclick: () => dpfEnde() }, 'Abbrechen'));
    if (f.schritt === 'rechnen') return h('section', { class: 'dpf' }, kopf, h('p', { class: 'dpf-erkannt', role: 'status' }, icon('spark'), 'Foto wird ausgewertet …'));
    if (f.schritt === 'ecken') return h('section', { class: 'dpf' }, kopf, dpfEcken());
    if (f.schritt === 'zeilen') return h('section', { class: 'dpf dpf-' + f.art }, kopf, dpfZeilen());
    const datei = (label, kamera, cls) => {
      const inp = h('input', { type: 'file', accept: 'image/*', class: 'dpf-datei', capture: kamera ? 'environment' : null, 'aria-label': label });
      inp.addEventListener('change', () => { if (inp.files && inp.files[0]) dpfLaden(inp.files[0]); });
      return h('label', { class: 'btn ' + cls }, kamera ? icon('camera') : null, label, inp);
    };
    return h('section', { class: 'dpf' }, kopf,
      h('p', { class: 'hint', text: 'Fotografiere die Rufdienst- oder die Spätdienst-Liste – welche es ist, erkennt die App selbst. Am besten gerade von oben, die ganze Tabelle im Bild. Das Foto bleibt auf deinem Handy.' }),
      dpfMonatWahl(), h('div', { class: 'row-actions' }, datei('Foto aufnehmen', true, 'primary'), datei('Aus der Galerie', false, '')));
  }
  /** Monat der Liste (‹ ›) – im Ergebnis wird neu ausgewertet */
  function dpfMonatWahl() {
    const f = S.dpf;
    const blaettern = (k) => {
      f.monat = new Date(f.monat.getFullYear(), f.monat.getMonth() + k, 1);
      f.hinweis = '';
      if (f.schritt === 'zeilen' && f.tab) { // von Hand gewählt: nicht umstellen, nur warnen, wenn die Liste nicht passt
        const mo = dpfMonatPruefen(f.tab, f.monat);
        f.hinweis = mo.monat === f.monat ? mo.text : 'Achtung: Die Liste passt eher zu ' + monatName(mo.monat) + ' (Tage und Wochenenden).';
      }
      if (f.schritt === 'zeilen') dpfNeuAuswerten();
      renderDienst();
    };
    return h('div', { class: 'weeknav dp-nav dpf-monat' },
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Voriger Monat', onclick: () => blaettern(-1) }, '‹'),
      h('strong', { text: monatName(f.monat) }),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Nächster Monat', onclick: () => blaettern(1) }, '›'));
  }

  async function dpfLaden(file) {
    const f = S.dpf;
    if (!f) return;
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
      const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      f.bild = c;
    } catch (e) {
      toast('Das Foto ließ sich nicht öffnen.', true);
      return;
    } finally { URL.revokeObjectURL(url); }
    f.schritt = 'rechnen';
    renderDienst(); nachOben();
    await new Promise((ok) => setTimeout(ok, 40)); // erst den Hinweis zeigen, dann rechnen
    if (S.dpf !== f) return;
    dpfErkennen();
    renderDienst(); nachOben();
  }

  /** Tabelle im Foto suchen; gefunden → gleich das Ergebnis, sonst Ecken von Hand */
  function dpfErkennen() {
    const f = S.dpf, c = f.bild;
    let t = null;
    try { t = dpfTabelle(c.getContext('2d').getImageData(0, 0, c.width, c.height).data, c.width, c.height); } catch (e) { t = null; }
    f.tab = t; f.manuell = false; f.artVonHand = false; f.hinweis = '';
    if (t) {
      const mo = dpfMonatPruefen(t, f.monat);
      f.monat = mo.monat; f.hinweis = mo.text;
      dpfNeuAuswerten();
      f.schritt = 'zeilen';
    } else {
      f.ecken = dpfMerk('ecken') || [[0.08, 0.14], [0.92, 0.14], [0.92, 0.9], [0.08, 0.9]];
      f.hinweis = 'Die Tabelle war im Foto nicht sicher zu finden.';
      f.schritt = 'ecken';
    }
  }
  /** Passt die Liste zum Monat? Zahl der Tage + Muster der gelben bzw. „X“-Zeilen (Wochenenden/Feiertage) vergleichen;
      passt ein Nachbarmonat eindeutig, wird er genommen */
  function dpfMonatPruefen(t, m0) {
    const n = t.tage, mark = t.zeilen.slice(1, 1 + n).map((z) => z.gelb > 35 || z.x);
    if (n < 28 || n > 31) return { monat: m0, text: '' };
    const mitMuster = mark.filter(Boolean).length >= 4;
    const passt = (m) => {
      if (tageImMonat(m) !== n) return false;
      if (!mitMuster) return true;
      let falsch = 0;
      for (let i = 0; i < n; i++) if (dienstGelb(isoDate(new Date(m.getFullYear(), m.getMonth(), i + 1))) !== mark[i]) falsch++;
      return falsch <= 1;
    };
    if (passt(m0)) return { monat: m0, text: '' };
    if (mitMuster) {
      for (const k of [1, -1, 2, -2, 3, -3]) {
        const m = new Date(m0.getFullYear(), m0.getMonth() + k, 1);
        if (passt(m)) return { monat: m, text: 'Monat am Foto erkannt: ' + monatName(m) + ' (Tage und Wochenenden passen).' };
      }
    }
    return { monat: m0, text: 'Achtung: Die Liste hat ' + n + ' Tage' + (tageImMonat(m0) === n ? ' und andere Wochenenden' : '') + ' – passt sie zu ' + monatName(m0) + '? Monat oben prüfen.' };
  }
  /** Nach Monatswechsel/Erkennung: gerades Bild der Tage 1…n (aus der gefundenen Tabelle oder von den Ecken) */
  function dpfNeuAuswerten() {
    const f = S.dpf;
    f.n = tageImMonat(f.monat);
    if (f.tab && !f.manuell) {
      f.ecken = f.tab.ecken(f.n);
      const a = dpfAusschnitt(f.tab, f.n);
      dpfBildSetzen(a.rgba, a.W, a.H, a.grau);
      f.grenzen = a.grenzen; f.spalten = a.spalten;
      dpfNachBild();
    } else dpfGerade();
  }
  function dpfBildSetzen(rgba, W, H, grau) {
    const f = S.dpf, c = document.createElement('canvas');
    c.width = W; c.height = H;
    c.getContext('2d').putImageData(new ImageData(rgba, W, H), 0, 0);
    f.gerade = c; f.rgba = rgba; f.grau = grau; f.W = W; f.H = H;
  }
  /** Foto nach den (von Hand gezogenen) Ecken gerade ziehen, Zeilen an den Linien ausrichten, Spalten suchen */
  function dpfGerade() {
    const f = S.dpf, src = f.bild, sw = src.width, sh = src.height;
    f.n = tageImMonat(f.monat);
    const P = f.ecken.map(([x, y]) => [x * sw, y * sh]);
    const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    const breite = (dist(P[0], P[1]) + dist(P[3], P[2])) / 2 || 1, hoehe = (dist(P[0], P[3]) + dist(P[1], P[2])) / 2 || 1;
    const W = DPF_W, H = Math.max(240, Math.min(2600, Math.round(W * hoehe / breite)));
    const e = dpfEntzerren(src.getContext('2d').getImageData(0, 0, sw, sh).data, sw, sh, P, W, H);
    dpfBildSetzen(e.rgba, W, H, e.grau);
    f.grenzen = dpfGrenzen(e.grau, W, H, f.n);
    f.spalten = dpfSpalten(e.grau, W, H);
    dpfNachBild();
  }
  const dpfSpalteMuster = (band) => { const f = S.dpf; return dpfSpaltenMuster(f.grau, f.W, f.H, f.grenzen, band).slice(0, f.n); };
  /** Listenart am Aufbau erkennen (Spalten, gelbe Zeilen, „X“-Zeilen), Namensspalten setzen, Namen suchen */
  function dpfNachBild() {
    const f = S.dpf;
    f.wahl = leereSets(); f.auto = leereSets(); f.unsicher = leereSets();
    f.spalteWahl = -1;
    if (!f.artVonHand) {
      const sp = f.spalten, k = sp.length;
      let gelb = 0, x = 0;
      const xs = k >= 4 ? [k - 2, k - 1].map((c) => dpfSpalteMuster(dpfBandVon(sp[c]))) : null;
      for (let i = 0; i < f.n; i++) {
        if (k && dpfZelle(f.rgba, f.grau, f.W, sp[0][0] * f.W, sp[0][1] * f.W, f.grenzen[i], f.grenzen[i + 1]).gelb > 35) gelb++;
        if (xs && dpfIstX(xs[0][i]) && dpfIstX(xs[1][i])) x++;
      }
      f.erkannt = dpfArtVon(sp, gelb, x);
      f.art = f.erkannt ? f.erkannt.art : (dpfMerk('art') || 'ruf');
    }
    f.namen = dpfNamenFuer(f);
    dpfMuster();
  }
  /** Namensspalten: erkannte Spalten, wenn der Aufbau zur Listenart passt – sonst gemerkte Ränder bzw. Standard */
  function dpfNamenFuer(f) {
    const k = (f.spalten || []).length;
    if (f.art === 'ruf' ? k >= 5 : k >= 4) return dpfNamensSpalten(f.art, f.spalten);
    return dpfNamensSpalten(f.art, []).map((c) => ({ typ: c.typ, band: dpfMerk(bandKey(c.typ)) || c.band }));
  }
  /** Vergleichsmuster: mitgelieferte (DPF_SAAT) + alle gelernten (gleicher Name, gleiche Schrift – egal welche Spalte) */
  let dpfSaat = null;
  function dpfVergleich() {
    if (!dpfSaat) dpfSaat = DPF_SAAT.map(musterAus).filter(Boolean);
    const gelernt = ['ruf', 'f1', 'spaet'].flatMap((t) => (obj(S.dienst.muster)[t] || []).map(musterAus).filter(Boolean));
    return dpfSaat.concat(gelernt);
  }
  /** alle Zeilen je Namensspalte: Muster, Ähnlichkeit, angehakt (sicher) / markiert (unsicher). Eigene Haken bleiben. */
  function dpfMuster() {
    const f = S.dpf, refs = dpfVergleich();
    f.muster = {}; f.aeh = {}; f.leer = {};
    for (const c of f.namen) {
      const t = c.typ;
      f.wahl[t] = new Set([...f.wahl[t]].filter((i) => !f.auto[t].has(i)));
      f.auto[t] = new Set(); f.unsicher[t] = new Set();
      f.muster[t] = []; f.aeh[t] = []; f.leer[t] = [];
      const alle = dpfSpalteMuster(c.band);
      for (let i = 0; i < f.n; i++) {
        let m = alle[i];
        if (dpfIstX(m)) m = null; // „X“ = kein Dienst
        f.muster[t].push(m ? m.v : null); f.leer[t].push(!m);
        const a = m && refs.length ? Math.max(...refs.map((b) => dpfAehnlich(m.v, b))) : 0;
        f.aeh[t].push(a);
        if (dpfGesperrt(t, i)) continue;
        if (a >= DPF_SICHER) { f.auto[t].add(i); f.wahl[t].add(i); } else if (a >= DPF_UNSICHER) f.unsicher[t].add(i);
      }
    }
    dpfBeide();
  }
  /** Spätdienst: steht dein Name auf derselben Zeile in F1 und F2? Dann stimmt etwas nicht (ein Tag, ein Dienst) */
  function dpfBeide() {
    const f = S.dpf;
    f.beide = new Set(f.art === 'spaet' ? [...f.wahl.f1].filter((i) => f.wahl.spaet.has(i)) : []);
  }

  /* Ecken von Hand: vier Punkte auf die Tabelle */
  function dpfEcken() {
    const f = S.dpf;
    const bild = f.bild;
    const anzeige = h('canvas', { class: 'dpf-bild', width: bild.width, height: bild.height, 'aria-hidden': 'true' });
    anzeige.getContext('2d').drawImage(bild, 0, 0);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'dpf-rahmen'); svg.setAttribute('viewBox', '0 0 1000 1000'); svg.setAttribute('preserveAspectRatio', 'none');
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    svg.append(poly);
    const lupe = h('canvas', { class: 'dpf-lupe', width: 240, height: 240, hidden: true, 'aria-hidden': 'true' });
    const griffe = f.ecken.map((p, i) => h('button', { class: 'dpf-griff', type: 'button', 'data-i': String(i), 'aria-label': 'Ecke ' + ECKEN_NAMEN[i] + ' (mit den Pfeiltasten verschieben)' }));
    const buehne = h('div', { class: 'dpf-buehne no-sheet-drag' }, anzeige, svg, griffe, lupe);
    const zeichne = () => {
      poly.setAttribute('points', f.ecken.map(([x, y]) => (x * 1000).toFixed(1) + ',' + (y * 1000).toFixed(1)).join(' '));
      griffe.forEach((g, i) => { g.style.left = (f.ecken[i][0] * 100) + '%'; g.style.top = (f.ecken[i][1] * 100) + '%'; });
    };
    const lupeZeigen = (i) => {
      const [x, y] = f.ecken[i];
      const ctx = lupe.getContext('2d'), z = 3, half = 120 / z;
      ctx.imageSmoothingEnabled = true;
      ctx.clearRect(0, 0, 240, 240);
      ctx.drawImage(bild, x * bild.width - half, y * bild.height - half, half * 2, half * 2, 0, 0, 240, 240);
      ctx.strokeStyle = '#e0353b'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(120, 96); ctx.lineTo(120, 144); ctx.moveTo(96, 120); ctx.lineTo(144, 120); ctx.stroke();
      lupe.hidden = false;
      lupe.classList.toggle('rechts', x < 0.5);
    };
    griffe.forEach((g, i) => {
      g.addEventListener('pointerdown', (ev) => {
        ev.preventDefault(); ev.stopPropagation();
        g.setPointerCapture(ev.pointerId);
        const r = buehne.getBoundingClientRect();
        const versatz = [ev.clientX - (r.left + f.ecken[i][0] * r.width), ev.clientY - (r.top + f.ecken[i][1] * r.height)];
        const move = (e) => {
          const rr = buehne.getBoundingClientRect();
          f.ecken[i] = [Math.min(1, Math.max(0, (e.clientX - versatz[0] - rr.left) / rr.width)), Math.min(1, Math.max(0, (e.clientY - versatz[1] - rr.top) / rr.height))];
          zeichne(); lupeZeigen(i);
        };
        const up = () => {
          g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up);
          lupe.hidden = true;
        };
        g.addEventListener('pointermove', move); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
        lupeZeigen(i);
      });
      g.addEventListener('keydown', (ev) => {
        const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
        if (!d) return;
        ev.preventDefault();
        const st = ev.shiftKey ? 0.02 : 0.004;
        f.ecken[i] = [Math.min(1, Math.max(0, f.ecken[i][0] + d[0] * st)), Math.min(1, Math.max(0, f.ecken[i][1] + d[1] * st))];
        zeichne();
      });
    });
    zeichne();
    return [
      f.hinweis ? h('p', { class: 'dpf-erkannt dpf-warn', role: 'alert' }, icon('spark'), f.hinweis) : null,
      h('p', { class: 'hint', text: 'Zieh die vier Punkte auf die Ecken der Tabelle: oben an die Zeile mit dem 1. (ohne Kopfzeile), unten an die letzte Zeile, links an den Rand der Datumsspalte, rechts an den Rand der letzten Spalte.' }),
      buehne,
      h('div', { class: 'row-actions' },
        h('button', { class: 'btn primary', type: 'button', onclick: () => { dpfMerk('ecken', f.ecken); f.manuell = true; f.hinweis = ''; dpfGerade(); f.schritt = 'zeilen'; renderDienst(); nachOben(); } }, 'Weiter'),
        f.tab ? h('button', { class: 'btn small', type: 'button', onclick: () => { f.manuell = false; dpfNeuAuswerten(); f.schritt = 'zeilen'; renderDienst(); nachOben(); } }, 'Wie erkannt') : null,
        h('button', { class: 'btn small', type: 'button', onclick: () => { f.schritt = 'start'; f.hinweis = ''; renderDienst(); } }, 'Anderes Foto')),
    ];
  }

  /* Ergebnis: erkannte Liste, angehakte Zeilen, prüfen/ändern, übernehmen */
  function dpfZeilen() {
    const f = S.dpf;
    const H = f.H;
    const tage = obj(S.dienst.tage);
    const zwei = f.namen.length > 1;
    const mitte = zwei ? (f.namen[0].band[1] + f.namen[1].band[0]) / 2 : null;
    const zeilen = [];
    for (let i = 0; i < f.n; i++) {
      const key = dpfDatum(i), d = parseDate(key), x = obj(tage[key]);
      f.namen.forEach((c, k) => {
        const t = c.typ, gesperrt = dpfGesperrt(t, i), an = f.wahl[t].has(i);
        const unsicher = f.unsicher[t].has(i) && !an;
        const lage = !zwei ? 'left:-30px;right:0' : (k === 0 ? 'left:-30px;right:' + ((1 - mitte) * 100).toFixed(3) + '%' : 'left:' + (mitte * 100).toFixed(3) + '%;right:0');
        zeilen.push(h('button', {
          class: 'dpf-zeile typ-' + t + (an ? ' an' : '') + (f.auto[t].has(i) ? ' auto' : '') + (unsicher ? ' unsicher' : '') + (gesperrt ? ' gesperrt' : '') + (f.leer[t][i] ? ' leer' : '') + (f.beide.has(i) ? ' beide' : '') + (x.typ ? ' hat-' + x.typ : ''),
          type: 'button', 'data-i': String(i), 'data-typ': t, 'data-ae': (f.aeh[t][i] || 0).toFixed(2), 'aria-pressed': an ? 'true' : 'false', disabled: gesperrt,
          'aria-label': fmtLong.format(d) + ', ' + spaltenName(t) + (gesperrt ? ', gesperrt (gelber Tag)' : '') + (unsicher ? ', unsicher' : '') + (x.typ ? ', eingetragen: ' + dTitel(x.typ) : ''),
          style: lage + ';top:' + (f.grenzen[i] / H * 100).toFixed(3) + '%;height:' + ((f.grenzen[i + 1] - f.grenzen[i]) / H * 100).toFixed(3) + '%',
          onclick: (ev) => {
            if (f.spalteWahl >= 0) { dpfSpalteTippen(ev); return; }
            dpfUmschalten(t, i);
          },
        }, k === 0 ? h('span', { class: 'dpf-tag', text: String(d.getDate()) }) : null));
      });
    }
    const baender = f.namen.map((c) => h('div', { class: 'dpf-band typ-' + c.typ, style: 'left:' + (c.band[0] * 100) + '%;right:' + ((1 - c.band[1]) * 100) + '%', 'aria-hidden': 'true' }));
    const kanten = f.namen.flatMap((c, ci) => [0, 1].map((k) => h('button', {
      class: 'dpf-kante k' + k, type: 'button', 'data-c': String(ci),
      'aria-label': 'Spalte ' + spaltenName(c.typ) + ': ' + (k ? 'rechter Rand' : 'linker Rand'), style: 'left:' + (c.band[k] * 100) + '%',
    })));
    const flaeche = h('div', { class: 'dpf-flaeche', 'data-spalten': (f.spalten || []).map((c) => c[0].toFixed(2) + '-' + c[1].toFixed(2)).join(' ') }, f.gerade, baender, kanten, zeilen);
    const wrap = h('div', { class: 'dpf-tabelle no-sheet-drag' + (f.spalteWahl >= 0 ? ' spalte-wahl' : '') }, flaeche);
    const randFertig = (ci) => { dpfMerk(bandKey(f.namen[ci].typ), f.namen[ci].band); dpfMuster(); renderDienst(); };
    kanten.forEach((kn) => {
      const ci = Number(kn.dataset.c), k = kn.classList.contains('k1') ? 1 : 0, band = f.namen[ci].band;
      kn.addEventListener('pointerdown', (ev) => {
        ev.preventDefault(); ev.stopPropagation();
        kn.setPointerCapture(ev.pointerId);
        const move = (e) => {
          const r = flaeche.getBoundingClientRect();
          let v = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
          v = k ? Math.max(band[0] + 0.05, v) : Math.min(band[1] - 0.05, v);
          band[k] = v;
          kn.style.left = (v * 100) + '%';
          baender[ci].style.left = (band[0] * 100) + '%'; baender[ci].style.right = ((1 - band[1]) * 100) + '%';
        };
        const up = () => {
          kn.removeEventListener('pointermove', move); kn.removeEventListener('pointerup', up); kn.removeEventListener('pointercancel', up);
          randFertig(ci);
        };
        kn.addEventListener('pointermove', move); kn.addEventListener('pointerup', up); kn.addEventListener('pointercancel', up);
      });
      kn.addEventListener('keydown', (ev) => {
        const d = { ArrowLeft: -0.01, ArrowRight: 0.01 }[ev.key];
        if (!d) return;
        ev.preventDefault();
        band[k] = k ? Math.min(1, Math.max(band[0] + 0.05, band[k] + d)) : Math.max(0, Math.min(band[1] - 0.05, band[k] + d));
        randFertig(ci);
        const kk = $('.dpf-kante.k' + k + '[data-c="' + ci + '"]'); if (kk) kk.focus();
      });
    });
    const monatKurz = new Intl.DateTimeFormat('de-DE', { month: 'long' }).format(f.monat);
    const liste = (set) => [...set].sort((a, b) => a - b);
    const gesamt = f.namen.reduce((s, c) => s + f.wahl[c.typ].size, 0);
    const autoZahl = f.namen.reduce((s, c) => s + f.auto[c.typ].size, 0);
    const offen = f.namen.flatMap((c) => liste(f.unsicher[c.typ]).filter((i) => !f.wahl[c.typ].has(i)).map((i) => (zwei ? dTitel(c.typ) + ' ' : '') + (i + 1) + '.'));
    const ersetzt = f.namen.reduce((s, c) => s + liste(f.wahl[c.typ]).filter((i) => { const a = obj(tage[dpfDatum(i)]).typ; return a && a !== c.typ; }).length, 0);
    const knopf = f.art === 'ruf' ? (gesamt === 1 ? '1 Rufdienst übernehmen' : gesamt + ' Rufdienste übernehmen')
      : f.namen.filter((c) => f.wahl[c.typ].size).map((c) => f.wahl[c.typ].size + ' × ' + dTitel(c.typ)).join(' + ') + ' übernehmen';
    const chips = f.namen.map((c) => {
      const kand = liste(new Set([...f.wahl[c.typ], ...f.unsicher[c.typ]]));
      return h('div', { class: 'dpf-treffer' },
        h('strong', { text: spaltenName(c.typ) + ':' }),
        kand.length ? kand.map((i) => {
          const an = f.wahl[c.typ].has(i);
          return h('button', {
            class: 'dpf-chip typ-' + c.typ + (an ? ' an' : ' unsicher'), type: 'button', 'aria-pressed': an ? 'true' : 'false', 'data-i': String(i),
            'aria-label': fmtLong.format(parseDate(dpfDatum(i))) + ', ' + spaltenName(c.typ) + (an ? ', angehakt' : ', unsicher – antippen zum Anhaken'),
            onclick: () => dpfUmschalten(c.typ, i),
          }, an ? icon('check') : '?', (i + 1) + '.');
        }) : h('span', { class: 'hint', text: 'keine' }));
    });
    return [
      h('div', { class: 'dpf-art' },
        h('p', { class: 'dpf-art-text' }, h('strong', { text: f.erkannt ? 'Erkannt: ' + DPF_ARTEN.find((a) => a[0] === f.art)[1] : 'Welche Liste ist das?' }),
          f.erkannt ? ' – stimmt das?' + (f.erkannt.sicher ? '' : ' (nicht ganz sicher)') : ''),
        h('div', { class: 'dpf-art-wahl', role: 'group', 'aria-label': 'Listenart' }, DPF_ARTEN.map(([a, label, klein]) => h('button', {
          class: 'btn small' + (f.art === a ? ' an' : ''), type: 'button', 'aria-pressed': f.art === a ? 'true' : 'false', 'data-art': a,
          onclick: () => { if (f.art === a) return; f.art = a; f.artVonHand = true; dpfMerk('art', a); f.namen = dpfNamenFuer(f); f.wahl = leereSets(); f.auto = leereSets(); f.spalteWahl = -1; dpfMuster(); renderDienst(); },
        }, label, h('small', { text: klein }))))),
      dpfMonatWahl(),
      f.hinweis ? h('p', { class: 'dpf-erkannt' + (f.hinweis.indexOf('Achtung') === 0 ? ' dpf-warn' : ''), role: 'status' }, icon('spark'), f.hinweis) : null,
      autoZahl ? h('p', { class: 'dpf-erkannt' }, icon('spark'), (autoZahl === 1 ? '1 Zeile sieht' : autoZahl + ' Zeilen sehen') + ' aus wie dein Name – schon angehakt. Bitte im Foto prüfen.')
        : h('p', { class: 'dpf-erkannt' }, icon('spark'), 'Dein Name wurde nicht sicher gefunden. Tipp im Foto auf die Zeilen mit deinem Namen.'),
      offen.length ? h('p', { class: 'dpf-erkannt dpf-unsicher-text' }, h('strong', { text: '? ' }), 'Unsicher – bitte im Foto prüfen: ' + offen.join(', ') + ' (antippen, wenn dort dein Name steht).') : null,
      f.beide.size ? h('p', { class: 'dpf-erkannt dpf-warn', role: 'alert' }, icon('spark'), 'Auf ' + (f.beide.size === 1 ? 'einer Zeile' : f.beide.size + ' Zeilen') + ' (' + liste(f.beide).map((i) => (i + 1) + '.').join(', ') + ') sieht es aus, als stünde dein Name in F1 und F2. Ein Tag hat nur einen Dienst – bitte im Foto prüfen.') : null,
      h('div', { class: 'dpf-summe' }, chips,
        ersetzt ? h('p', { class: 'hint', text: ersetzt === 1 ? 'An einem dieser Tage ist schon ein anderer Dienst eingetragen – er wird ersetzt.' : 'An ' + ersetzt + ' dieser Tage ist schon ein anderer Dienst eingetragen – er wird ersetzt.' }) : null),
      h('p', { class: 'hint', text: f.spalteWahl >= 0 ? 'Tipp jetzt im Foto auf die Spalte mit den Namen für ' + spaltenName(f.namen[f.spalteWahl].typ) + '.'
        : 'Jede Zeile ist ein Tag im ' + monatKurz + ' (Zahl links). Tipp auf eine Zeile' + (zwei ? ' – links für F1, rechts für F2 –' : '') + ', um sie an- oder abzuhaken. Farbig markiert: ' + (zwei ? 'F1- und F2-Spalte.' : 'die Namensspalte.') }),
      wrap,
      h('div', { class: 'row-actions' },
        h('button', { class: 'btn primary', type: 'button', disabled: !gesamt, onclick: () => dpfUebernehmen() }, gesamt ? knopf : 'Übernehmen'),
        h('button', { class: 'btn small', type: 'button', 'aria-pressed': f.spalteWahl >= 0 ? 'true' : 'false', onclick: () => { f.spalteWahl = f.spalteWahl >= 0 ? -1 : 0; renderDienst(); } }, f.spalteWahl >= 0 ? 'Abbrechen' : (zwei ? 'Spalten wählen' : 'Spalte wählen')),
        h('button', { class: 'btn small', type: 'button', onclick: () => { f.schritt = 'ecken'; f.hinweis = ''; renderDienst(); } }, 'Ecken anpassen'),
        h('button', { class: 'btn small', type: 'button', onclick: () => { f.schritt = 'start'; f.hinweis = ''; renderDienst(); } }, 'Anderes Foto')),
    ];
  }
  function dpfUmschalten(t, i) {
    const f = S.dpf;
    if (dpfGesperrt(t, i)) return;
    if (f.wahl[t].has(i)) { f.wahl[t].delete(i); f.auto[t].delete(i); } else f.wahl[t].add(i);
    dpfBeide(); renderDienst();
  }

  /** Antippen im Foto: die angetippte Spalte wird zur Namensspalte (rastet zwischen den Tabellenlinien ein);
      Spätdienst: erst F1, dann F2 */
  function dpfSpalteTippen(ev) {
    const f = S.dpf, fl = $('.dpf-flaeche');
    if (!fl) return;
    const r = fl.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width;
    const c = (f.spalten || []).find((sp) => x >= sp[0] && x <= sp[1]);
    const ci = f.spalteWahl;
    if (c) {
      f.namen[ci].band = dpfBandVon(c);
      dpfMerk(bandKey(f.namen[ci].typ), f.namen[ci].band);
      f.spalteWahl = ci + 1 < f.namen.length ? ci + 1 : -1;
      dpfMuster();
    } else { f.spalteWahl = -1; toast('Dort ist keine Spalte erkannt – verschiebe die Ränder von Hand.'); }
    renderDienst();
  }

  async function dpfUebernehmen() {
    const f = S.dpf;
    const teile = [];
    for (const c of f.namen) {
      const gewaehlt = [...f.wahl[c.typ]].sort((a, b) => a - b);
      if (!gewaehlt.length) continue;
      const muster = gewaehlt.map((i) => f.muster[c.typ][i]).filter(Boolean).slice(0, 6).map(musterText);
      const d = await dienstTun({ action: 'dienst_set_viele', typ: c.typ, tage: gewaehlt.map(dpfDatum), muster }, null);
      if (!d) return; // Fehlermeldung kam schon
      const n = d.uebernommen || 0;
      teile.push(c.typ === 'ruf' ? (n === 1 ? '1 Rufdienst' : n + ' Rufdienste') : n + ' × ' + dTitel(c.typ));
    }
    if (!teile.length) return;
    S.dpMonat = new Date(f.monat.getFullYear(), f.monat.getMonth(), 1);
    const wz = wunschZusammen(f.monat);
    dpfEnde(teile.join(' und ') + ' übernommen' + (wz ? ' · ' + wz : ''));
    dienstLaden();
  }

  /* ---------- ICS-Datei für Google Kalender ----------
     Auf Anfrage: Zeitraum und Arten wählen → Datei „dienstplan-….ics“ wird heruntergeladen → in Google Kalender
     importieren (Handy: Datei öffnen und „Kalender“ wählen; Computer: calendar.google.com → Einstellungen → Importieren).
     Jeder Dienst hat eine feste Kennung, ein erneuter Import ersetzt ihn statt ihn doppelt anzulegen. */
  function icsOeffnen() {
    const m0 = S.dpMonat || dayStart(new Date());
    const heute = dayStart(new Date());
    const erster = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
    const letzter = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0);
    const zr = {
      monat: [erster(m0), letzter(m0), new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' }).format(m0)],
      naechster: [erster(new Date(m0.getFullYear(), m0.getMonth() + 1, 1)), letzter(new Date(m0.getFullYear(), m0.getMonth() + 1, 1)), 'Der Monat danach'],
      heute: [heute, letzter(new Date(heute.getFullYear(), heute.getMonth() + 2, 1)), 'Ab heute (bis Ende übernächster Monat)'],
      eigen: [heute, addDays(heute, 30), 'Eigener Zeitraum'],
    };
    const st = { zr: 'monat', arten: { ruf: true, f1: true, spaet: true, frei: false, urlaub: true }, gerufen: true, von: isoDate(zr.eigen[0]), bis: isoDate(zr.eigen[1]) };
    const body = $('#ics-body');
    const draw = () => {
      const von = st.zr === 'eigen' ? st.von : isoDate(zr[st.zr][0]);
      const bis = st.zr === 'eigen' ? st.bis : isoDate(zr[st.zr][1]);
      const zahl = (() => {
        let n = 0; const tage = obj(S.dienst.tage);
        Object.keys(tage).forEach((k) => { if (k >= von && k <= bis && st.arten[tage[k].typ]) n++; });
        if (st.gerufen) n += S.dienst.gerufen.filter((g) => g.e && g.tag >= von && g.tag <= bis).length;
        return n;
      })();
      const von1 = h('input', { type: 'date', value: st.von, 'aria-label': 'Von' }), bis1 = h('input', { type: 'date', value: st.bis, 'aria-label': 'Bis' });
      von1.addEventListener('change', () => { st.von = von1.value; draw(); });
      bis1.addEventListener('change', () => { st.bis = bis1.value; draw(); });
      body.replaceChildren(
        h('p', { class: 'hint', text: 'Welche Dienste sollen in die Datei?' }),
        h('div', { class: 'dp-zeitraum dp-wahl', role: 'group', 'aria-label': 'Zeitraum' }, Object.keys(zr).map((k) => h('button', {
          class: 'dp-opt', type: 'button', 'aria-pressed': st.zr === k ? 'true' : 'false', onclick: () => { st.zr = k; draw(); },
        }, h('strong', { text: zr[k][2] }), k === 'eigen' ? null : h('small', { text: fmtDM.format(zr[k][0]) + ' – ' + fmtDM.format(zr[k][1]) })))),
        st.zr === 'eigen' ? h('div', { class: 'dp-felder' }, h('label', null, 'Von', von1), h('label', null, 'Bis', bis1)) : null,
        h('h4', { class: 'sub', text: 'Arten' }),
        h('div', { class: 'dp-arten' }, [['ruf', 'Rufdienst'], ['f1', 'F1'], ['spaet', 'F2'], ['frei', 'Frei (zählt in Google nicht als belegt)'], ['urlaub', 'Urlaub (ganztägig, zählt nicht als belegt)']].map(([k, label]) => {
          const c = h('input', { type: 'checkbox', checked: !!st.arten[k] });
          c.addEventListener('change', () => { st.arten[k] = c.checked; draw(); });
          return h('label', { class: 'check' }, c, label);
        }), (() => {
          const c = h('input', { type: 'checkbox', checked: st.gerufen });
          c.addEventListener('change', () => { st.gerufen = c.checked; draw(); });
          return h('label', { class: 'check' }, c, 'Einsätze („Gerufen“)');
        })()),
        h('p', { class: 'hint', text: zahl + (zahl === 1 ? ' Eintrag' : ' Einträge') + ' im Zeitraum.' }),
        h('div', { class: 'sheet-foot' }, h('button', { class: 'btn primary', type: 'button', disabled: zahl ? null : true, onclick: () => icsErzeugen(st, von, bis) }, 'ICS-Datei erzeugen')),
        h('details', { class: 'howto' }, h('summary', null, 'So kommt die Datei in den Google Kalender'),
          h('ol', { class: 'steps' },
            h('li', null, 'Auf dem Handy öffnet sich die Auswahl: „Kalender“ (Android: auch „Google Kalender“) wählen, dann Speichern. Auf dem iPhone: Teilen-Menü → „Kalender“.'),
            h('li', null, 'Alternativ am Computer (Datei dorthin schicken): calendar.google.com → Zahnrad → Einstellungen → Importieren & Exportieren → Datei wählen → Kalender wählen → Importieren.'),
            h('li', null, 'Später nochmal erzeugen und importieren: geänderte Dienste werden ersetzt, nichts wird doppelt. Ein gelöschter Dienst bleibt in Google stehen und muss dort von Hand gelöscht werden.'))));
    };
    draw();
    openSheet('#sheet-ics');
  }
  /** Datei übergeben: in der Android-App öffnet das Handy die Auswahl (Kalender, Mail, Drive …), im Browser lädt es herunter */
  async function datei(name, text, typ, modus) {
    const P = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Datei;
    if (P) {
      try { await P.oeffnen({ name, text, mime: typ, modus: modus || 'view' }); return; } catch (e) {
        if ((modus || 'view') === 'view') { try { await P.oeffnen({ name, text, mime: typ, modus: 'send' }); return; } catch (e2) { toast('Die Datei ließ sich nicht öffnen.', true); return; } }
        toast('Die Datei ließ sich nicht weitergeben.', true); return;
      }
    }
    if (await browserTeilen([{ name, text, mime: typ }])) return;
    const blob = new Blob([text], { type: typ + ';charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  async function icsErzeugen(st, von, bis) {
    const typen = Object.keys(st.arten).filter((k) => st.arten[k]);
    try {
      const d = await api({ action: 'ics', von, bis, typen, gerufen: st.gerufen });
      await datei(d.name, d.ics, 'text/calendar', 'view');
      toast(d.anzahl + (d.anzahl === 1 ? ' Eintrag' : ' Einträge') + ' in „' + d.name + '“');
      closeSheet($('#sheet-ics'));
    } catch (e) { toast(e.message || 'Das hat nicht geklappt.', true); }
  }

  /* ---------- Übernahme aus NununuMe (Abo-Kalender „Dienstplan“) ---------- */
  function uebernahmeBlock() {
    const url = h('input', { type: 'url', class: 'dp-url', placeholder: 'https://…/kalender.php?d=…', 'aria-label': 'Abo-Adresse aus NununuMe', inputmode: 'url' });
    const sende = async (body) => {
      const d = await dienstTun(Object.assign({ action: 'uebernehmen' }, body), null);
      if (d) toast(d.dienste + (d.dienste === 1 ? ' Dienst und ' : ' Dienste und ') + d.einsaetze + ' neue Einsätze übernommen' + (d.uebersprungen ? ' (' + d.uebersprungen + ' übersprungen)' : ''));
    };
    const dat = h('input', { type: 'file', accept: '.ics,text/calendar', class: 'dpf-datei', 'aria-label': 'ICS-Datei wählen' });
    dat.addEventListener('change', () => {
      const f = dat.files && dat.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => sende({ text: String(r.result || '') });
      r.readAsText(f);
    });
    return h('details', { class: 'howto dp-einst', 'data-k': 'uebernahme' },
      h('summary', null, 'Dienste aus NununuMe übernehmen'),
      h('p', { class: 'hint', text: 'In NununuMe: Dienstplan → „Zeiten, Planer und Kalender-Abo“ → Abo-Adresse kopieren und hier einfügen. Vorhandene Tage werden überschrieben, Einsätze nur ergänzt.' }),
      url,
      h('div', { class: 'row-actions' }, h('button', { class: 'btn small primary', type: 'button', onclick: () => { if (url.value.trim()) sende({ url: url.value.trim() }); else toast('Bitte die Adresse einfügen.', true); } }, 'Übernehmen')),
      h('p', { class: 'hint', text: 'Geht die Adresse nicht (z. B. von außen nicht erreichbar)? Dann die .ics-Datei dieses Kalenders wählen:' }),
      h('label', { class: 'btn small' }, 'Datei wählen', dat));
  }

  /* ---------- Sicherung ---------- */
  function sicherungBlock() {
    const dat = h('input', { type: 'file', accept: '.json,application/json', class: 'dpf-datei', 'aria-label': 'Sicherung wählen' });
    const zeige = h('div', { class: 'row-actions' });
    dat.addEventListener('change', () => {
      const f = dat.files && dat.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        let daten = null;
        try { daten = JSON.parse(String(r.result || '')); } catch (e) { daten = null; }
        if (!daten || !daten.tage) { toast('Das ist keine Sicherungsdatei dieser App.', true); return; }
        zeige.replaceChildren(armed('Sicherung einspielen', 'Alles ersetzen?', () => dienstTun({ action: 'import', daten }, 'Sicherung eingespielt')));
      };
      r.readAsText(f);
    });
    return h('details', { class: 'howto dp-einst', 'data-k': 'sicherung' },
      h('summary', null, 'Sicherung'),
      h('p', { class: 'hint', text: 'Alle Dienste, Tausch-Buch, Wünsche und Einstellungen liegen nur auf diesem Handy. Mach ab und zu eine Sicherung und schick sie dir z. B. per Mail oder in Drive. Die App behält außerdem selbst die Stände der letzten vier Wochen.' + (S.dienst.einst.sicherung ? ' Letzte Sicherung: ' + fmtDM.format(new Date(S.dienst.einst.sicherung * 1000)) + '.' : '') }),
      h('div', { class: 'row-actions' },
        h('button', { class: 'btn small', type: 'button', onclick: () => sicherungMachen() }, 'Sicherung weitergeben'),
        h('label', { class: 'btn small' }, 'Sicherung wählen', dat)),
      zeige);
  }

  /* ---------- Start ---------- */
  function zugangFehlt() { /* ohne Server gibt es keinen Zugang zu prüfen */ }

  async function start() {
    const heute = dayStart(new Date());
    S.dpMonat = new Date(heute.getFullYear(), heute.getMonth(), 1);
    S.dpTag = isoDate(heute);
    await dienstLaden();
  }

  /* Zurück-Taste der Android-App: erst Fenster schließen, dann Foto-Ablauf beenden, zuletzt die App verlassen */
  const CapApp = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
  if (CapApp && CapApp.addListener) {
    CapApp.addListener('backButton', () => {
      const dlg = document.querySelector('dialog.sheet[open]');
      if (dlg) { closeSheet(dlg); return; }
      if (S.dpf) { dpfEnde(); return; }
      if (S.dpMulti) { S.dpMulti = null; renderDienst(); return; }
      CapApp.exitApp();
    });
  }
  start();
})();
/* Nur in der Web-Version (iPhone & Co.): läuft offline, Hinweis zum Installieren, Speicher schützen. */
(function () {
  'use strict';
  try {
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(function () { /* egal */ });
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () { /* egal */ });
  } catch (e) { /* egal */ }
  try {
    var ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var inApp = navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    if (!ios || inApp || localStorage.getItem('dienstplan-ios-hinweis')) return;
    var box = document.createElement('aside');
    box.className = 'dp-ios-hinweis';
    box.setAttribute('role', 'region');
    box.setAttribute('aria-label', 'Installieren');
    var p = document.createElement('p');
    p.innerHTML = '<strong>So läuft die App offline:</strong> Tippe unten in Safari auf <strong>Teilen</strong> (Quadrat mit Pfeil), dann auf <strong>„Zum Home-Bildschirm“</strong>. Danach öffnest du sie wie eine normale App – auch ohne Internet, und deine Dienste bleiben sicher gespeichert.';
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'btn small'; b.textContent = 'Verstanden';
    b.addEventListener('click', function () { try { localStorage.setItem('dienstplan-ios-hinweis', '1'); } catch (e) { /* egal */ } box.remove(); });
    box.append(p, b);
    var app = document.getElementById('dp-app');
    app.parentNode.insertBefore(box, app);
  } catch (e) { /* egal */ }
})();
