/* ============================================================
   ملعب المليجي — طبقة العمل أوفلاين (المراحل ١–٣)
   ------------------------------------------------------------
   • كاش للقراءات في IndexedDB (آخر نسخة تفضل على الجهاز).
   • شريط «أوفلاين — آخر تحديث الساعة …» + عدّاد العمليات المستنية.
   • طابور عمليات (حجز/تعديل/إلغاء/دفعة) بيتزامن أوتوماتيك لما النت يرجع.
   • حل التعارض: اللي يوصل الشيت الأول يكسب، والتاني يروح «محتاج مراجعة».
   • نسخة احتياطية بضغطة.
   لا بيغيّر أي قاعدة من قواعد الحجز: الخادم هو اللي بيحسب السعر ويتأكد من التعارض.
   ============================================================ */
(function (global) {
  'use strict';

  var VERSION = 1;
  var DB_NAME = (global.MALEGY_OFFLINE_DB || 'malegy_offline_v1');
  var SIM_KEY = 'malegy_sim_offline';
  var BAR_ID = 'mo-bar';

  /* القراءات اللي بنحفظ نسخة منها على الجهاز */
  var READ_ACTIONS = {
    me: 1, getSettings: 1, dashboard: 1, daySchedule: 1, listBookings: 1,
    getBooking: 1, listCustomers: 1, listExpenses: 1, report: 1, listClosures: 1
  };
  /* العمليات اللي بتتصفّ في الطابور لو مفيش نت */
  var WRITE_ACTIONS = {
    createBooking: 1, updateBooking: 1, cancelBooking: 1, setBookingStatus: 1, addPayment: 1
  };

  var ST = { TENTATIVE: 'مبدئي', CONFIRMED: 'مؤكد', COMPLETED: 'مكتمل', CANCELLED: 'ملغي', NOSHOW: 'لم يحضر', APOLOGY: 'اعتذار' };
  var PAY_STATE = { UNPAID: 'غير مدفوع', PARTIAL: 'مدفوع جزئيًا', PAID: 'مدفوع بالكامل' };
  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  var ctx = null;              /* {raw, getS, toast, render, busy, go} */
  var state = { queue: [], offline: false, lastTs: 0, syncing: false, lastSyncAt: 0, fresh: { ts: 0, refreshing: false }, recent: {}, rerenderDone: false };
  var ready = null;

  /* ---------------- أدوات صغيرة ---------------- */
  function num(v, d) { var n = Number(v); return isNaN(n) ? (d || 0) : n; }
  function round2(v) { return Math.round(num(v) * 100) / 100; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function t2m(s) {
    var p = String(s || '').split(':');
    if (p.length < 2) return NaN;
    return Number(p[0]) * 60 + Number(p[1]);
  }
  function m2t(m) {
    m = ((Math.round(m) % 1440) + 1440) % 1440;
    return pad(Math.floor(m / 60)) + ':' + pad(m % 60);
  }
  function dayNumOf(dateStr) {
    var p = String(dateStr).split('-');
    return Math.floor(Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2])) / 86400000);
  }
  function dateOfDayNum(n) {
    var d = new Date(n * 86400000);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  function weekdayOfDayNum(n) { return ((n % 7) + 7 + 4) % 7; } /* 1970-01-01 = الخميس (4) */
  function weekdayOf(dateStr) { return weekdayOfDayNum(dayNumOf(dateStr)); }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function addDays(dateStr, n) { return dateOfDayNum(dayNumOf(dateStr) + n); }
  function clone(o) { return o === undefined ? o : JSON.parse(JSON.stringify(o)); }
  function stableKey(action, payload) {
    var p = payload || {};
    var keys = Object.keys(p).sort();
    var parts = [];
    for (var i = 0; i < keys.length; i++) {
      if (keys[i] === 'requestId') continue;
      parts.push(keys[i] + '=' + JSON.stringify(p[keys[i]]));
    }
    return action + '|' + parts.join('&');
  }
  function clockText(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    var h = d.getHours();
    var ap = h < 12 ? 'ص' : 'م';
    var h12 = h % 12; if (h12 === 0) h12 = 12;
    var t = h12 + ':' + pad(d.getMinutes()) + ' ' + ap;
    var ds = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    if (ds === todayStr()) return 'الساعة ' + t;
    return t + ' — ' + d.getDate() + ' ' + MONTHS[d.getMonth()];
  }
  function esc(v) {
    return String(v === undefined || v === null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function uuid() {
    if (global.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'op-' + Date.now() + '-' + Math.floor(Math.random() * 1e9);
  }
  function netErr(msg) { var e = new Error(msg || 'تعذر الاتصال بالخادم'); e.network = true; return e; }
  function isNetworkErr(err) {
    if (!err) return false;
    if (err.network) return true;
    if (err.code) return false; /* الخادم ردّ بخطأ معروف — مش مشكلة اتصال */
    return /fetch|network|Failed|اتصال|الإنترنت|الخادم/i.test(String(err.message || ''));
  }
  function simOffline() {
    try { return global.localStorage.getItem(SIM_KEY) === '1'; } catch (e) { return false; }
  }
  /* حالة «مقدرناش نوصل للخادم» — بنعتبرها أوفلاين لحد ما أي نداء ينجح */
  var reachable = true;
  function markReachable() { reachable = true; if (state.offline) { state.offline = false; refreshBar(); } }
  function markUnreachable() { reachable = false; state.offline = true; refreshBar(); }
  function probeDue() {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    if (simOffline()) return false;
    return (Date.now() - num(state.lastProbe, 0)) > 30000;
  }
  function offlineNow() { return simOffline() || (typeof navigator !== 'undefined' && navigator.onLine === false) || !reachable; }

  /* ---------------- التخزين: IndexedDB مع بديل localStorage ---------------- */
  var Store = (function () {
    var dbPromise = null;
    var useIDB = typeof global.indexedDB !== 'undefined';
    var mem = { resp: {}, queue: {}, meta: {} };

    function openDB() {
      if (dbPromise) return dbPromise;
      dbPromise = new Promise(function (resolve, reject) {
        var req;
        try { req = global.indexedDB.open(DB_NAME, VERSION); } catch (e) { reject(e); return; }
        req.onupgradeneeded = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains('resp')) db.createObjectStore('resp', { keyPath: 'key' });
          if (!db.objectStoreNames.contains('queue')) db.createObjectStore('queue', { keyPath: 'opId' });
          if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'k' });
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error || new Error('idb')); };
        req.onblocked = function () { reject(new Error('idb blocked')); };
      });
      dbPromise.catch(function () { useIDB = false; dbPromise = null; });
      return dbPromise;
    }

    function lsKey(s, k) { return 'malegy_off_' + s + '_' + k; }
    function lsAll(s) {
      var out = [];
      try {
        for (var i = 0; i < localStorage.length; i++) {
          var k = localStorage.key(i);
          if (k && k.indexOf('malegy_off_' + s + '_') === 0) {
            try { out.push(JSON.parse(localStorage.getItem(k))); } catch (e) {}
          }
        }
      } catch (e) {}
      return out;
    }

    function tx(store, mode, fn) {
      return openDB().then(function (db) {
        return new Promise(function (resolve, reject) {
          var t = db.transaction(store, mode);
          var os = t.objectStore(store);
          var out;
          try { out = fn(os); } catch (e) { reject(e); return; }
          t.oncomplete = function () { resolve(out && out.__req ? out.__req.result : out); };
          t.onerror = function () { reject(t.error); };
          t.onabort = function () { reject(t.error); };
        });
      });
    }

    function get(store, key) {
      if (!useIDB) return Promise.resolve(mem[store][key] || null);
      return tx(store, 'readonly', function (os) {
        var r = os.get(key);
        return { __req: r };
      }).catch(function () { return mem[store][key] || null; });
    }
    function put(store, val) {
      var k = store === 'resp' ? val.key : (store === 'queue' ? val.opId : val.k);
      mem[store][k] = val;
      if (!useIDB) { try { localStorage.setItem(lsKey(store, k), JSON.stringify(val)); } catch (e) {} return Promise.resolve(val); }
      return tx(store, 'readwrite', function (os) { os.put(val); return val; }).catch(function () { return val; });
    }
    function del(store, key) {
      delete mem[store][key];
      if (!useIDB) { try { localStorage.removeItem(lsKey(store, key)); } catch (e) {} return Promise.resolve(true); }
      return tx(store, 'readwrite', function (os) { os.delete(key); return true; }).catch(function () { return true; });
    }
    function all(store) {
      if (!useIDB) return Promise.resolve(Object.keys(mem[store]).map(function (k) { return mem[store][k]; }));
      return new Promise(function (resolve) {
        openDB().then(function (db) {
          var t = db.transaction(store, 'readonly');
          var req = t.objectStore(store).getAll();
          req.onsuccess = function () { resolve(req.result || []); };
          req.onerror = function () { resolve([]); };
        }).catch(function () { resolve([]); });
      });
    }
    function clear(store) {
      mem[store] = {};
      if (!useIDB) {
        try {
          var keys = [];
          for (var i = 0; i < localStorage.length; i++) {
            var k = localStorage.key(i);
            if (k && k.indexOf('malegy_off_' + store + '_') === 0) keys.push(k);
          }
          keys.forEach(function (k) { localStorage.removeItem(k); });
        } catch (e) {}
        return Promise.resolve(true);
      }
      return tx(store, 'readwrite', function (os) { os.clear(); return true; }).catch(function () { return true; });
    }

    return { get: get, put: put, del: del, all: all, clear: clear, ready: function () { return useIDB ? openDB().catch(function () {}) : Promise.resolve(); } };
  })();

  /* ---------------- كاش القراءات ---------------- */
  function cachePut(action, payload, data) {
    if (action === 'me' && data && data.user) state.userCache = data.user;
    var rec = { key: stableKey(action, payload), action: action, payload: clone(payload), data: clone(data), ts: Date.now() };
    state.lastTs = rec.ts;
    persistLast();
    return Store.put('resp', rec);
  }
  function cacheGet(action, payload) {
    return Store.get('resp', stableKey(action, payload));
  }

  /* ---------------- حساب السعر محليًا (نسخة من نفس منطق الخادم) ---------------- */
  var SCOPE = { ALL: 'الكل', WEEKDAY: 'يوم أسبوع', DATE: 'تاريخ محدد' };

  function settingNum(map, k, d) { var v = map ? map[k] : undefined; var n = Number(v); return (v === '' || v === undefined || v === null || isNaN(n)) ? d : n; }
  function settingBool(map, k, d) {
    var v = map ? map[k] : undefined;
    if (v === undefined || v === null || v === '') return !!d;
    return v === true || v === 'true' || v === 'TRUE' || v === '1' || v === 1 || v === 'نعم' || v === 'نعم ' || String(v).toLowerCase() === 'yes';
  }
  function scopeWeight(scope) { if (scope === SCOPE.DATE) return 2000; if (scope === SCOPE.WEEKDAY) return 1000; return 0; }

  function rateAt(absMin, rules, defaultRate) {
    var dn = Math.floor(absMin / 1440);
    var minuteOfDay = absMin - dn * 1440;
    var best = null, bestScore = -1;
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      var s = t2m(r.from), e = t2m(r.to);
      if (isNaN(s) || isNaN(e)) continue;
      var matchesTime = (e <= s) ? (minuteOfDay >= s || minuteOfDay < e) : (minuteOfDay >= s && minuteOfDay < e);
      if (!matchesTime) continue;
      var okDate = false;
      if (r.scope === SCOPE.ALL) okDate = true;
      else if (r.scope === SCOPE.WEEKDAY) okDate = (num(r.day, -1) === weekdayOfDayNum(dn));
      else if (r.scope === SCOPE.DATE) okDate = (String(r.date || '').slice(0, 10) === dateOfDayNum(dn));
      if (!okDate) continue;
      var score = scopeWeight(r.scope) + num(r.priority, 0);
      if (score > bestScore) { bestScore = score; best = r; }
    }
    return best ? num(best.rate, defaultRate) : defaultRate;
  }

  function computePrice(dateStr, startAbs, endAbs, sd) {
    var map = (sd && sd.settings) || {};
    var defaultRate = settingNum(map, 'default_rate', 200);
    var rules = ((sd && sd.pricing) || []).filter(function (r) { return r && r.active; });
    var base = dayNumOf(dateStr) * 1440;
    var bounds = [startAbs, endAbs];
    rules.forEach(function (r) {
      var s = t2m(r.from), e = t2m(r.to);
      if (isNaN(s) || isNaN(e)) return;
      [0, -1, 1].forEach(function (off) {
        var b0 = base + off * 1440, bStart = b0 + s, bEnd = b0 + e;
        if (e <= s) bEnd += 1440;
        if (bStart > startAbs && bStart < endAbs) bounds.push(bStart);
        if (bEnd > startAbs && bEnd < endAbs) bounds.push(bEnd);
      });
    });
    bounds = bounds.filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
    var subtotal = 0, breakdown = [];
    for (var i = 0; i < bounds.length - 1; i++) {
      var s = bounds[i], e = bounds[i + 1];
      if (e <= s) continue;
      var rate = rateAt(s, rules, defaultRate);
      var amount = round2((e - s) / 60 * rate);
      subtotal = round2(subtotal + amount);
      breakdown.push({ from: s, to: e, minutes: e - s, rate: rate, amount: amount });
    }
    return { subtotal: subtotal, breakdown: breakdown, defaultRate: defaultRate };
  }

  function localQuote(dateStr, from, to, discount, sd) {
    var map = (sd && sd.settings) || {};
    var base = dayNumOf(dateStr) * 1440;
    var sMin = t2m(from), eMin = t2m(to);
    if (isNaN(sMin) || isNaN(eMin) || sMin === eMin) return null;
    var startAbs = base + sMin;
    var endAbs = base + eMin;
    if (eMin <= sMin) endAbs += 1440;
    var p = computePrice(dateStr, startAbs, endAbs, sd);
    var disc = Math.max(0, num(discount, 0));
    if (disc > p.subtotal) disc = p.subtotal;
    return {
      durationMinutes: endAbs - startAbs,
      durationHours: round2((endAbs - startAbs) / 60),
      subtotal: p.subtotal,
      discount: round2(disc),
      total: round2(p.subtotal - disc),
      breakdown: p.breakdown,
      rate: p.breakdown.length ? p.breakdown[0].rate : p.defaultRate,
      defaultDeposit: settingNum(map, 'default_deposit', 0),
      currency: map.currency || 'جنيه'
    };
  }

  function workingRanges(dateStr, sd) {
    var day = weekdayOf(dateStr);
    var base = dayNumOf(dateStr) * 1440;
    var out = [];
    ((sd && sd.hours) || []).forEach(function (h) {
      if (num(h.day, -1) !== day || !h.open) return;
      var s = t2m(h.from), e = t2m(h.to);
      if (isNaN(s) || isNaN(e) || s === e) return;
      var end = base + e;
      if (e <= s) end += 1440;
      out.push({ start: base + s, end: end });
    });
    out.sort(function (a, b) { return a.start - b.start; });
    return out;
  }

  function insideWorkingHours(dateStr, startAbs, endAbs, sd) {
    var ranges = workingRanges(dateStr, sd)
      .concat(workingRanges(addDays(dateStr, 1), sd))
      .concat(workingRanges(addDays(dateStr, -1), sd));
    ranges.sort(function (a, b) { return a.start - b.start; });
    var cursor = startAbs, guard = 0;
    while (cursor < endAbs && guard++ < 30) {
      var covering = null;
      for (var i = 0; i < ranges.length; i++) {
        if (ranges[i].start <= cursor && ranges[i].end > cursor) { covering = ranges[i]; break; }
      }
      if (!covering) return false;
      cursor = covering.end;
    }
    return cursor >= endAbs;
  }

  /* حجز → فترة مطلقة (للفحص المحلي) */
  function intervalOf(b) {
    var base = dayNumOf(b.date) * 1440;
    var s = t2m(b.from), e = t2m(b.to);
    var start = base + s, end = base + e;
    if (e <= s) end += 1440;
    return { start: start, end: end };
  }
  function overlaps(a1, a2, b1, b2) { return a1 < b2 && b1 < a2; }
  var ACTIVE = [ST.TENTATIVE, ST.CONFIRMED, ST.COMPLETED, ST.NOSHOW];
  function isActive(b) { return ACTIVE.indexOf(String(b && b.status)) !== -1; }

  /* ---------------- الطابور ---------------- */
  function pendingOps() { return state.queue.filter(function (o) { return o.status === 'pending'; }); }
  function reviewOps() { return state.queue.filter(function (o) { return o.status === 'conflict' || o.status === 'failed'; }); }
  function loadQueue() {
    return Store.all('queue').then(function (items) {
      state.queue = (items || []).sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
      refreshBar();
      return state.queue;
    });
  }
  function queueAdd(op) {
    state.queue.push(op);
    state.queue.sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
    refreshBar();
    return Store.put('queue', op);
  }
  function queueSave(op) { return Store.put('queue', op).then(refreshBar); }
  function queueRemove(opId) {
    state.queue = state.queue.filter(function (o) { return o.opId !== opId; });
    refreshBar();
    return Store.del('queue', opId);
  }
  function payStateOf(total, paid) {
    total = round2(total); paid = round2(paid);
    if (paid <= 0.004) return PAY_STATE.UNPAID;
    if (paid >= total - 0.004) return PAY_STATE.PAID;
    return PAY_STATE.PARTIAL;
  }

  function tempBookingView(op) {
    var p = op.payload || {};
    var q = state.settingsData ? localQuote(p.date, p.from, p.to, p.discount, state.settingsData) : null;
    var total = q ? q.total : num(p.total, 0);
    var deposit = num(p.deposit, 0);
    var paid = round2(deposit);
    var user = null;
    try { user = ctx && ctx.getS() ? ctx.getS().user : null; } catch (e) {}
    return {
      id: 'tmp-' + op.opId, no: 'أوفلاين', customerId: '', customerName: p.customerName || '',
      phone: p.phone || '', team: p.team || '', date: p.date, from: p.from, to: p.to,
      fromRaw: p.from, toRaw: p.to,
      duration: q ? q.durationMinutes : 60, rate: q ? q.rate : 0,
      subtotal: q ? q.subtotal : total, discount: q ? q.discount : num(p.discount, 0),
      total: total, deposit: deposit, paid: paid, remaining: round2(total - paid),
      payMethod: p.payMethod || '', status: p.status || ST.CONFIRMED,
      payState: payStateOf(total, paid), notes: p.notes || '', cancelReason: '',
      createdAt: new Date(op.ts || Date.now()).toISOString(), createdBy: user ? user.username : '',
      updatedAt: '', seriesId: '', seriesWeek: 0, seriesCount: 0,
      apologyAt: '', apologyBy: '', apologyNote: '', pending: true, opId: op.opId
    };
  }

  function applyOpsToBooking(b, ops) {
    var out = clone(b);
    ops.forEach(function (op) {
      var p = op.payload || {};
      if (op.action === 'updateBooking' && String(p.id) === String(out.id)) {
        if (p.date !== undefined) out.date = p.date;
        if (p.from !== undefined) { out.from = p.from; out.fromRaw = p.from; }
        if (p.to !== undefined) { out.to = p.to; out.toRaw = p.to; }
        if (p.customerName !== undefined) out.customerName = p.customerName;
        if (p.phone !== undefined) out.phone = p.phone;
        if (p.team !== undefined) out.team = p.team;
        if (p.discount !== undefined) out.discount = num(p.discount, 0);
        if (p.notes !== undefined) out.notes = p.notes;
        var q = state.settingsData ? localQuote(out.date, out.from, out.to, out.discount, state.settingsData) : null;
        if (q) {
          out.total = q.total; out.subtotal = q.subtotal; out.duration = q.durationMinutes; out.rate = q.rate;
          out.remaining = round2(out.total - num(out.paid));
          out.payState = payStateOf(out.total, out.paid);
        }
        out.pending = true;
      }
      if (op.action === 'cancelBooking' && String(p.id) === String(out.id)) {
        out.status = ST.CANCELLED; out.cancelReason = p.reason || ''; out.pending = true;
      }
      if (op.action === 'setBookingStatus' && String(p.id) === String(out.id)) {
        out.status = p.status; out.pending = true;
      }
      if (op.action === 'addPayment' && String(p.bookingId) === String(out.id)) {
        var amt = round2(num(p.amount, 0));
        if (p.kind === 'استرداد') amt = -amt;
        out.paid = round2(num(out.paid) + amt);
        out.remaining = round2(num(out.total) - out.paid);
        out.payState = payStateOf(out.total, out.paid);
        out.pending = true;
      }
    });
    return out;
  }

  function tempForDate(ops, date) {
    var out = [];
    ops.forEach(function (op) {
      if (op.action === 'createBooking' && String(op.payload.date) === String(date)) out.push(tempBookingView(op));
    });
    return out;
  }

  /* ---------------- دمج العمليات المستنية على البيانات المعروضة ---------------- */
  function overlayDaySchedule(payload, data) {
    if (!data) return data;
    var ops = pendingOps();
    if (!ops.length) return data;
    var date = String(payload.date || data.date || '');
    var bookings = (data.bookings || []).map(clone);
    tempForDate(ops, date).forEach(function (t) { bookings.push(t); });
    bookings = bookings.map(function (b) { return applyOpsToBooking(b, ops); })
      .filter(function (b) { return String(b.date) === date; });
    bookings.sort(function (a, b) { return String(a.from).localeCompare(String(b.from)); });

    var out = clone(data);
    out.bookings = bookings;

    var bookedMin = 0, gross = 0, collected = 0, due = 0, cancelled = 0;
    bookings.forEach(function (b) {
      if (String(b.status) === ST.CANCELLED) { cancelled++; return; }
      bookedMin += num(b.duration);
      gross = round2(gross + num(b.total));
      collected = round2(collected + num(b.paid));
      due = round2(due + num(b.remaining));
    });
    var ha = num(data.summary && data.summary.hoursAvailable, 0);
    out.summary = {
      bookings: bookings.length - cancelled,
      cancelled: cancelled,
      hoursBooked: round2(bookedMin / 60),
      hoursAvailable: ha,
      occupancy: ha > 0 ? Math.round(bookedMin / 60 / ha * 100) : 0,
      gross: gross, collected: collected, due: due,
      currency: (data.summary && data.summary.currency) || 'جنيه'
    };

    if (out.slots && out.slots.length) {
      var active = bookings.filter(isActive);
      out.slots = out.slots.map(function (s) {
        var hit = null;
        for (var i = 0; i < active.length; i++) {
          var iv = intervalOf(active[i]);
          if (overlaps(num(s.startAbs), num(s.endAbs), iv.start, iv.end)) { hit = active[i]; break; }
        }
        if (!hit) return s;
        var s2 = clone(s);
        s2.booking = hit;
        s2.status = String(hit.status) === ST.TENTATIVE ? 'مبدئي' : (String(hit.status) === ST.NOSHOW ? 'لم يحضر' : 'محجوز');
        s2.payState = hit.payState;
        return s2;
      });
    }
    return out;
  }

  function overlayListBookings(payload, data) {
    if (!data) return data;
    var ops = pendingOps();
    if (!ops.length) return data;
    var from = String(payload.from || ''), to = String(payload.to || '');
    var status = String(payload.status || ''), q = String(payload.query || '').trim().toLowerCase();
    var limit = num(payload.limit, 200);
    var rows = (data.bookings || []).map(clone);
    ops.forEach(function (op) {
      if (op.action !== 'createBooking') return;
      var d = String(op.payload.date || '');
      if (from && d < from) return;
      if (to && d > to) return;
      rows.push(tempBookingView(op));
    });
    rows = rows.map(function (b) { return applyOpsToBooking(b, ops); }).filter(function (b) {
      if (from && String(b.date) < from) return false;
      if (to && String(b.date) > to) return false;
      if (status && String(b.status) !== status) return false;
      if (q) {
        var hay = [b.no, b.customerName, b.phone, b.team, b.id].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    }).sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return String(a.fromRaw) < String(b.fromRaw) ? 1 : -1;
    });
    var out = clone(data);
    out.bookings = rows.slice(0, limit);
    out.total = rows.length;
    return out;
  }

  function overlayGetBooking(payload, data) {
    var id = String(payload.id || '');
    var ops = pendingOps();
    if (id.indexOf('tmp-') === 0) {
      var opId = id.slice(4);
      var op = state.queue.filter(function (o) { return o.opId === opId; })[0];
      if (!op) return data;
      var b = applyOpsToBooking(tempBookingView(op), ops);
      var pays = [];
      ops.forEach(function (o) {
        if (o.action === 'addPayment' && String(o.payload.bookingId) === id) {
          pays.push({ id: 'tmp', kind: o.payload.kind, amount: num(o.payload.amount), method: o.payload.method, paidAt: new Date(o.ts).toISOString(), note: o.payload.note || '', by: '', pending: true });
        }
      });
      return { booking: b, payments: pays, series: null, offlineNew: true };
    }
    if (!data || !ops.length) return data;
    var out = clone(data);
    out.booking = applyOpsToBooking(data.booking, ops);
    var extra = [];
    ops.forEach(function (o) {
      if (o.action === 'addPayment' && String(o.payload.bookingId) === id) {
        extra.push({ id: 'tmp', kind: o.payload.kind, amount: num(o.payload.amount), method: o.payload.method, paidAt: new Date(o.ts).toISOString(), note: o.payload.note || '', by: '', pending: true });
      }
    });
    if (extra.length) out.payments = extra.concat(out.payments || []);
    return out;
  }

  function overlayDashboard(payload, data) {
    if (!data) return data;
    var ops = pendingOps();
    if (!ops.length) return data;
    var out = clone(data);
    var today = todayStr();
    var news = [];
    ops.forEach(function (op) {
      if (op.action !== 'createBooking') return;
      var t = applyOpsToBooking(tempBookingView(op), ops);
      if (String(t.status) === ST.CANCELLED) return;
      if (String(t.date) >= today) news.push(t);
    });
    if (news.length) {
      out.upcoming = (out.upcoming || []).concat(news).sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? -1 : 1;
        return String(a.from) < String(b.from) ? -1 : 1;
      });
      if (out.today) {
        news.forEach(function (b) {
          if (String(b.date) !== today) return;
          out.today.bookings = num(out.today.bookings) + 1;
          out.today.gross = round2(num(out.today.gross) + num(b.total));
          out.today.due = round2(num(out.today.due) + num(b.remaining));
          out.today.collected = round2(num(out.today.collected) + num(b.paid));
          out.today.hoursBooked = round2(num(out.today.hoursBooked) + num(b.duration) / 60);
        });
      }
    }
    return out;
  }

  function applyOverlay(action, payload, data) {
    try {
      if (action === 'daySchedule') return overlayDaySchedule(payload, data);
      if (action === 'listBookings') return overlayListBookings(payload, data);
      if (action === 'getBooking') return overlayGetBooking(payload, data);
      if (action === 'dashboard') return overlayDashboard(payload, data);
      return data;
    } catch (e) { return data; }
  }

  /* ---------------- فحص التوفر محليًا (بديل checkSlot أوفلاين) ---------------- */
  function localCheckSlot(p) {
    var date = String(p.date || '');
    return Promise.all([cacheGet('getSettings', {}), cacheGet('daySchedule', { date: date })]).then(function (res) {
      var sd = res[0] ? res[0].data : (state.settingsData || null);
      var day = res[1] ? res[1].data : null;
      var out = { available: true, message: '', quote: null, insideHours: true, offline: true };
      if (sd) {
        var map = sd.settings || {};
        out.quote = localQuote(date, p.from, p.to, p.discount, sd);
        if (!settingBool(map, 'allow_outside_hours', false)) {
          var base = dayNumOf(date) * 1440;
          var s = base + t2m(p.from), e = base + t2m(p.to);
          if (t2m(p.to) <= t2m(p.from)) e += 1440;
          out.insideHours = insideWorkingHours(date, s, e, sd);
          if (!out.insideHours) { out.available = false; out.message = 'الفترة دي خارج ساعات العمل المحددة'; }
        }
      }
      var s2 = dayNumOf(date) * 1440 + t2m(p.from);
      var e2 = dayNumOf(date) * 1440 + t2m(p.to);
      if (t2m(p.to) <= t2m(p.from)) e2 += 1440;
      var list = (day && day.bookings ? day.bookings : []).slice();
      list = list.map(function (b) { return applyOpsToBooking(b, pendingOps()); });
      tempForDate(pendingOps(), date).forEach(function (t) { list.push(t); });
      var clash = null;
      for (var i = 0; i < list.length; i++) {
        var b = list[i];
        if (!isActive(b)) continue;
        if (p.excludeId && String(b.id) === String(p.excludeId)) continue;
        var iv = intervalOf(b);
        if (overlaps(s2, e2, iv.start, iv.end)) { clash = b; break; }
      }
      if (clash) {
        out.available = false;
        out.message = 'الفترة دي متعارضة مع حجز قائم: ' + (clash.no || '') + ' (' + clash.date + ' ' + clash.from + '-' + clash.to + ')';
      }
      if (!day) {
        out.message = (out.message ? out.message + ' — ' : '') + 'مش قادر أتأكد من التوفر أوفلاين. هيتأكد نهائي وقت المزامنة.';
      }
      return out;
    });
  }

  /* ---------------- فتح فوري من النسخة المحفوظة ---------------- */
  function warmStart() {
    state.warmFirst = true;
    return { user: state.userCache || null, settings: state.settingsData || null };
  }

  function paintFresh() {
    var el = document.getElementById('mo-fresh');
    if (!el) return;
    var ts = state.fresh.ts;
    if (!ts) { el.className = ''; return; }
    var age = Date.now() - ts;
    var stale = age > 5 * 60 * 1000;
    var txt = state.fresh.refreshing ? 'جارٍ التحديث… آخر تحديث ' + clockText(ts) : 'آخر تحديث ' + clockText(ts);
    if (stale) txt = 'ممكن تكون قديمة — آخر تحديث ' + clockText(ts);
    el.textContent = txt;
    el.className = 'on' + (stale ? ' stale' : '');
  }

  function noteServed(ts, refreshing) {
    if (ts && ts > state.fresh.ts) state.fresh.ts = ts;
    state.fresh.refreshing = !!refreshing;
    paintFresh();
  }

  function scheduleRerender() {
    if (state.rerenderDone) return;
    state.rerenderDone = true;
    var y = window.scrollY;
    setTimeout(function () {
      try { if (ctx && ctx.render) { ctx.render(); window.scrollTo(0, y); } } catch (e) {}
    }, 120);
  }

  function refreshInBackground(action, p) {
    var key = stableKey(action, p);
    state.recent[key] = Date.now();
    return ctx.raw(action, p).then(function (d) {
      markReachable();
      cachePut(action, p, d);
      state.warmFirst = false;
      state.fresh.ts = Date.now();
      state.fresh.refreshing = false;
      paintFresh();
      scheduleRerender();
    }).catch(function (err) {
      if (isNetworkErr(err)) { markUnreachable(); refreshBar(); }
      state.warmFirst = false;
      state.fresh.refreshing = false;
      paintFresh();
    });
  }

  function statusText() {
    var parts = [];
    parts.push(offlineNow() ? 'أوفلاين' : 'متصل');
    parts.push('آخر تحديث: ' + (state.lastTs ? clockText(state.lastTs) : 'مفيش'));
    if (pendingOps().length) parts.push(pendingOps().length + ' عملية مستنية');
    if (reviewOps().length) parts.push(reviewOps().length + ' محتاج مراجعة');
    try {
      parts.push(navigator.serviceWorker && navigator.serviceWorker.controller ? 'التخزين شغال' : 'التخزين لسه بيتجهز');
    } catch (e) {}
    return parts.join(' · ');
  }

  /* ---------------- تحميل مسبق للشاشات المهمة ---------------- */
  function prefetch(force) {
    if (offlineNow()) return Promise.resolve(false);
    /* من غير توكن مفيش فايدة من التحميل المسبق — ونداءاته بترجع «الجلسة منتهية» وبتلخبط الدخول */
    try { if (!ctx || !ctx.getS || !ctx.getS() || !ctx.getS().token) return Promise.resolve(false); } catch (e) { return Promise.resolve(false); }
    var last = num(state.lastPrefetch, 0);
    if (!force && Date.now() - last < 30 * 60 * 1000) return Promise.resolve(false);
    state.lastPrefetch = Date.now();
    Store.put('meta', { k: 'prefetch', ts: state.lastPrefetch });
    var t = todayStr();
    var jobs = [
      ['dashboard', { date: t }],
      ['daySchedule', { date: t }],
      ['daySchedule', { date: addDays(t, 1) }],
      ['daySchedule', { date: addDays(t, 2) }],
      ['listBookings', { from: addDays(t, -14), to: addDays(t, 45), limit: 300 }]
    ];
    var chain = Promise.resolve();
    jobs.forEach(function (j) {
      chain = chain.then(function () {
        return ctx.raw(j[0], j[1]).then(function (d) { cachePut(j[0], j[1], d); }).catch(function () {});
      });
    });
    return chain.then(function () { return true; });
  }

  /* ---------------- التقاط النداءات ---------------- */
  function intercept(action, payload, raw) {
    var p = payload || {};
    if (action === 'getBooking' && String(p.id || '').indexOf('tmp-') === 0) {
      return Store.ready().then(function () { return overlayGetBooking(p, null); });
    }
    var tryNet = !offlineNow() || probeDue();
    if (action === 'checkSlot') {
      if (tryNet) {
        state.lastProbe = Date.now();
        return raw(action, p).then(function (d) { markReachable(); return d; })
          .catch(function (err) { if (isNetworkErr(err)) { markUnreachable(); return localCheckSlot(p); } throw err; });
      }
      return localCheckSlot(p);
    }
    if (action === 'login') {
      return raw(action, p).then(function (d) { markReachable(); setTimeout(function () { prefetch(true); }, 800); return d; });
    }
    if (WRITE_ACTIONS[action]) return writeCall(action, p, raw);
    if (!READ_ACTIONS[action]) return raw(action, p);
    if (!tryNet) {
      return cacheGet(action, p).then(function (hit) {
        if (!hit) { var e0 = new Error('مفيش نت ومفيش نسخة محفوظة على الجهاز للشاشة دي. افتحها مرة واحدة والنت شغال عشان تتخزن.'); e0.network = true; throw e0; }
        setOfflineTs(hit.ts);
        return applyOverlay(action, p, hit.data);
      });
    }
    return cacheGet(action, p).then(function (hit) {
      if (!hit || !hit.data) return normalRead();
      noteServed(hit.ts, true);
      var recent = state.recent[stableKey(action, p)] || 0;
      if (!offlineNow() && (Date.now() - recent > 30000)) refreshInBackground(action, p);
      else { state.fresh.refreshing = false; paintFresh(); }
      return applyOverlay(action, p, hit.data);
    });

    function normalRead() {
      state.lastProbe = Date.now();
      return raw(action, p).then(function (data) {
      markReachable();
      cachePut(action, p, data);
      state.fresh.ts = Date.now(); state.fresh.refreshing = false; paintFresh();
      return applyOverlay(action, p, data);
    }).catch(function (err) {
      if (!isNetworkErr(err)) throw err;
      markUnreachable();
      return cacheGet(action, p).then(function (hit) {
        if (!hit) {
          var e = new Error('مفيش نت ومفيش نسخة محفوظة على الجهاز للشاشة دي. افتحها مرة واحدة والنت شغال عشان تتخزن.');
          e.network = true;
          throw e;
        }
        setOfflineTs(hit.ts);
        return applyOverlay(action, p, hit.data);
      });
      });
    }
  }

  function writeCall(action, p, raw) {
    /* مفتاح العملية بيتولّد قبل أول إرسال (مش بعده) عشان أي إعادة إرسال تبقى بنفس المفتاح */
    if ((action === 'createBooking' || action === 'addPayment') && !p.requestId) {
      p.requestId = 'cli-' + uuid();
    }
    if (!offlineNow()) {
      return raw(action, p).then(function (d) {
        markReachable();
        invalidateAfterWrite(action, p, d).then(function () { refreshCacheAfterWrite(action, p, d); });
        return d;
      }).catch(function (err) {
        if (!isNetworkErr(err)) throw err;
        markUnreachable();
        return enqueue(action, p);
      });
    }
    return enqueue(action, p);
  }

  function invalidateAfterWrite(action, p, data) {
    var kill = ['dashboard', 'daySchedule', 'listBookings', 'getBooking', 'listCustomers', 'listExpenses', 'report'];
    return Store.all('resp').then(function (rows) {
      return Promise.all((rows || []).map(function (r) {
        if (kill.indexOf(r.action) === -1) return null;
        return Store.del('resp', r.key);
      }));
    }).catch(function () {});
  }

  function refreshCacheAfterWrite(action, p, data) {
    var dates = [];
    if (p.date) dates.push(p.date);
    if (data && data.booking && data.booking.date) dates.push(data.booking.date);
    dates.forEach(function (d) {
      ctx.raw('daySchedule', { date: d }).then(function (day) { cachePut('daySchedule', { date: d }, day); }).catch(function () {});
    });
    var t = todayStr();
    ctx.raw('dashboard', { date: t }).then(function (dd) { cachePut('dashboard', { date: t }, dd); }).catch(function () {});
  }

  function enqueue(action, p) {
    var op = { opId: uuid(), action: action, payload: clone(p), ts: Date.now(), status: 'pending', attempts: 0, error: '' };
    if ((action === 'createBooking' || action === 'addPayment') && !op.payload.requestId) op.payload.requestId = op.opId;
    return queueAdd(op).then(function () {
      setOfflineTs(Date.now());
      if (ctx && ctx.toast) ctx.toast('اتسجلت على الجهاز — هتتزامن أول ما النت يرجع', 'warn');
      if (action === 'createBooking') return { booking: tempBookingView(op), duplicate: false, offline: true };
      return { ok: true, offline: true };
    });
  }

  /* ---------------- حالة الأوفلاين والشريط ---------------- */
  function setOfflineTs(ts) {
    if (ts && ts > state.lastTs) { state.lastTs = ts; persistLast(); }
    state.offline = true;
    refreshBar();
  }

  /* ---------------- المزامنة ---------------- */
  function sync(opts) {
    opts = opts || {};
    if (state.syncing) return Promise.resolve({ already: true });
    try { if (!ctx || !ctx.getS || !ctx.getS() || !ctx.getS().token) return Promise.resolve({ noAuth: true }); } catch (e) { return Promise.resolve({ noAuth: true }); }
    if (offlineNow() && !opts.force) {
      if (ctx && ctx.toast) ctx.toast('مفيش نت لسه — هيتزامن أوتوماتيك أول ما يرجع', 'warn');
      return Promise.resolve({ offline: true });
    }
    var ops = state.queue.filter(function (o) { return o.status === 'pending' || o.status === 'failed'; });
    if (!ops.length) { refreshBar(); return Promise.resolve({ done: 0, conflicts: 0, failed: 0 }); }
    state.syncing = true;
    refreshBar();
    var results = { done: 0, conflicts: 0, failed: 0, stopped: false };
    var chain = Promise.resolve();
    ops.forEach(function (op) {
      chain = chain.then(function () {
        if (results.stopped) return null;
        return syncOne(op, results);
      });
    });
    return chain.then(function () {
      state.syncing = false;
      state.lastSyncAt = Date.now();
      refreshBar();
      if (ctx && ctx.render) { try { ctx.render(); } catch (e) {} }
      if (results.conflicts) setTimeout(openReview, 400);
      else if (results.done && !results.failed) { if (ctx && ctx.toast) ctx.toast('تمت مزامنة ' + results.done + ' عملية مع الشيت', 'ok'); }
      else if (results.failed) setTimeout(openReview, 400);
      return results;
    }).catch(function (err) {
      state.syncing = false;
      refreshBar();
      return { error: err && err.message };
    });
  }

  function syncOne(op, results) {
    var pl0 = op.payload || {};
    var ref = String(pl0.bookingId || pl0.id || '');
    if (ref.indexOf('tmp-') === 0) {
      var parentOp = state.queue.filter(function (o) { return o.opId === ref.slice(4); })[0];
      if (parentOp) {
        if (parentOp.status === 'pending') { results.stopped = true; return Promise.resolve(); }
        op.status = 'failed';
        op.error = 'الحجز المرتبط لسه محتاج مراجعة — راجعه الأول';
        results.failed++;
        return queueSave(op);
      }
    }
    op.attempts = num(op.attempts, 0) + 1;
    op.lastTryAt = Date.now();
    return ctx.raw(op.action, op.payload).then(function (data) {
      markReachable();
      results.done++;
      var tmpId = 'tmp-' + op.opId;
      if (op.action === 'createBooking' && data && data.booking && data.booking.id) {
        var realId = data.booking.id;
        state.queue.forEach(function (o2) {
          if (o2 === op) return;
          var pl = o2.payload || {};
          if (String(pl.id) === tmpId) { pl.id = realId; Store.put('queue', o2); }
          if (String(pl.bookingId) === tmpId) { pl.bookingId = realId; Store.put('queue', o2); }
        });
      }
      return queueRemove(op.opId).then(function () { refreshCacheAfterWrite(op.action, op.payload, data); });
    }).catch(function (err) {
      if (isNetworkErr(err)) {
        results.stopped = true;
        markUnreachable();
        return queueSave(op);
      }
      if (err.code === 'CONFLICT') return markConflict(op, err).then(function () { results.conflicts++; });
      if (err.code === 'UNAUTHENTICATED' || err.code === 'NOT_SETUP') {
        results.stopped = true;
        op.status = 'failed';
        op.error = err.message || 'مشكلة في الحساب';
        return queueSave(op);
      }
      op.status = 'failed';
      op.error = (err && err.message) || 'خطأ غير معروف';
      op.failedAt = Date.now();
      results.failed++;
      return queueSave(op);
    });
  }

  function markConflict(op, err) {
    op.status = 'conflict';
    op.error = (err && err.message) || 'تعارض';
    op.conflict = { message: op.error, at: Date.now(), other: null };
    var p = op.payload || {};
    var date = p.date || null;
    if (!date && op.action === 'updateBooking') date = null;
    if (!date) return queueSave(op);
    return ctx.raw('daySchedule', { date: date }).then(function (day) {
      var base = dayNumOf(date) * 1440;
      var s = base + t2m(p.from), e = base + t2m(p.to);
      if (t2m(p.to) <= t2m(p.from)) e += 1440;
      var other = null;
      (day.bookings || []).forEach(function (b) {
        if (other || !isActive(b)) return;
        if (String(b.id) === String(p.id)) return;
        var iv = intervalOf(b);
        if (overlaps(s, e, iv.start, iv.end)) other = b;
      });
      if (other) {
        op.conflict.other = { id: other.id, no: other.no, name: other.customerName, team: other.team, from: other.from, to: other.to, date: other.date };
      }
      return queueSave(op);
    }).catch(function () { return queueSave(op); });
  }

  /* ---------------- واجهة: الأنماط ---------------- */
  function injectStyles() {
    if (document.getElementById('mo-styles')) return;
    var css = ''
      + '#mo-bar{position:fixed;left:10px;right:10px;bottom:calc(var(--nav-h,64px) + 8px);z-index:70;'
      + 'display:none;align-items:center;gap:8px;padding:9px 12px;border-radius:14px;'
      + 'font-size:12.5px;line-height:1.35;box-shadow:0 6px 22px rgba(15,23,42,.22);'
      + 'font-family:"Segoe UI","Noto Kufi Arabic",Tahoma,system-ui,sans-serif;direction:rtl}'
      + '#mo-bar.on{display:flex}'
      + '#mo-bar.off{background:#7c2d12;color:#fff;border:1px solid #9a3412}'
      + '#mo-bar.sync{background:#14532d;color:#fff;border:1px solid #166534}'
      + '#mo-bar.warn{background:#92400e;color:#fff;border:1px solid #b45309}'
      + '#mo-bar .mo-dot{width:9px;height:9px;border-radius:50%;background:#fbbf24;flex:0 0 auto;'
      + 'box-shadow:0 0 0 3px rgba(251,191,36,.25)}'
      + '#mo-bar.sync .mo-dot{background:#4ade80;box-shadow:0 0 0 3px rgba(74,222,128,.25)}'
      + '#mo-bar .mo-txt{flex:1;min-width:0}'
      + '#mo-bar .mo-txt b{font-weight:800}'
      + '#mo-bar .mo-txt span{opacity:.9}'
      + '#mo-bar button{font-family:inherit;font-size:12px;font-weight:700;border-radius:10px;padding:6px 10px;'
      + 'border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.16);color:#fff;cursor:pointer;white-space:nowrap}'
      + '#mo-bar button.solid{background:#fff;color:#14532d;border-color:#fff}'
      + '#mo-fresh{position:fixed;left:10px;bottom:calc(var(--nav-h,64px) + 62px);z-index:65;display:none;'
      + 'padding:4px 9px;border-radius:999px;font-size:11px;font-weight:700;font-family:inherit;direction:rtl;'
      + 'background:rgba(15,23,42,.78);color:#fff;box-shadow:0 3px 12px rgba(15,23,42,.2)}'
      + '#mo-fresh.on{display:block}'
      + '#mo-fresh.stale{background:#b45309}'
      + '.mo-modal-back{position:fixed;inset:0;background:rgba(15,23,42,.55);z-index:300;display:flex;align-items:flex-end;justify-content:center;padding:0}'
      + '.mo-modal{background:#fff;width:100%;max-width:560px;max-height:86vh;overflow:auto;border-radius:18px 18px 0 0;padding:16px 16px 26px;direction:rtl;box-shadow:0 -8px 30px rgba(15,23,42,.25)}'
      + '.mo-modal h3{margin:0 0 10px;font-size:16px;color:#0f172a}'
      + '.mo-item{border:1px solid #e2e8f0;border-radius:12px;padding:10px;margin-bottom:9px}'
      + '.mo-item .t{font-weight:800;font-size:13.5px;color:#0f172a}'
      + '.mo-item .m{font-size:12px;color:#475569;margin-top:3px}'
      + '.mo-item .c{font-size:12px;color:#b91c1c;margin-top:5px;font-weight:700}'
      + '.mo-item .row{display:flex;gap:7px;margin-top:8px;flex-wrap:wrap}'
      + '.mo-item button{font-family:inherit;font-size:12px;font-weight:700;border-radius:9px;padding:6px 10px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;cursor:pointer}'
      + '.mo-item button.primary{background:#14532d;color:#fff;border-color:#14532d}'
      + '.mo-item button.danger{background:#fef2f2;color:#b91c1c;border-color:#fecaca}'
      + '.mo-foot{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}'
      + '.mo-foot button{font-family:inherit;font-size:13px;font-weight:700;border-radius:11px;padding:9px 13px;border:1px solid #cbd5e1;background:#fff;color:#0f172a;cursor:pointer}'
      + '.mo-foot button.primary{background:#14532d;color:#fff;border-color:#14532d}'
      + '.mo-field{margin-bottom:9px}'
      + '.mo-field label{display:block;font-size:12px;font-weight:700;color:#334155;margin-bottom:4px}'
      + '.mo-field input{width:100%;padding:9px;border:1.5px solid #e2e8f0;border-radius:10px;font-size:15px}'
      + '.mo-note{background:#f1f5f9;border-radius:10px;padding:9px;font-size:12px;color:#334155;margin-bottom:10px}';
    var st = document.createElement('style');
    st.id = 'mo-styles';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function buildBar() {
    if (document.getElementById(BAR_ID)) return;
    var bar = document.createElement('div');
    bar.id = BAR_ID;
    bar.setAttribute('role', 'status');
    bar.innerHTML = '<span class="mo-dot"></span><div class="mo-txt"><b id="mo-title"></b> <span id="mo-sub"></span></div>' +
      '<button id="mo-sync" class="solid" style="display:none">زامن دلوقتي</button>' +
      '<button id="mo-more">تفاصيل</button>';
    document.body.appendChild(bar);
    if (!document.getElementById('mo-fresh')) {
      var pill = document.createElement('div');
      pill.id = 'mo-fresh';
      document.body.appendChild(pill);
    }
    bar.querySelector('#mo-more').addEventListener('click', openSyncPanel);
    bar.querySelector('#mo-sync').addEventListener('click', function () { sync(); });
  }

  function refreshBar() {
    var bar = document.getElementById(BAR_ID);
    if (!bar) return;
    var pending = pendingOps().length;
    var review = reviewOps().length;
    var off = offlineNow();
    var title = document.getElementById('mo-title');
    var sub = document.getElementById('mo-sub');
    var syncBtn = bar.querySelector('#mo-sync');
    bar.className = '';
    if (state.syncing) {
      bar.className = 'on sync';
      title.textContent = 'بيزامن مع الشيت…';
      sub.textContent = '';
      syncBtn.style.display = 'none';
      return;
    }
    if (off) {
      bar.className = 'on off';
      title.textContent = 'أوفلاين';
      sub.textContent = '— آخر تحديث ' + (state.lastTs ? clockText(state.lastTs) : 'غير معروف') + (pending ? ' · ' + pending + ' عملية مستنية' : '');
      syncBtn.style.display = 'none';
      return;
    }
    if (pending) {
      bar.className = 'on sync';
      title.textContent = 'فيه ' + pending + ' عملية مستنية للمزامنة';
      sub.textContent = '';
      syncBtn.style.display = '';
      return;
    }
    if (review) {
      bar.className = 'on warn';
      title.textContent = 'فيه ' + review + ' عملية محتاجة مراجعة';
      sub.textContent = '';
      syncBtn.style.display = 'none';
      return;
    }
    bar.className = '';
  }

  /* ---------------- واجهة: نوافذ ---------------- */
  function moModal(title, bodyHTML, footHTML) {
    closeMoModal();
    var back = document.createElement('div');
    back.className = 'mo-modal-back';
    back.id = 'mo-modal';
    back.innerHTML = '<div class="mo-modal"><h3>' + title + '</h3>' + bodyHTML +
      (footHTML ? '<div class="mo-foot">' + footHTML + '</div>' : '') + '</div>';
    document.body.appendChild(back);
    back.addEventListener('click', function (e) { if (e.target === back) closeMoModal(); });
    return back;
  }
  function closeMoModal() {
    var el = document.getElementById('mo-modal');
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  function opLabel(op) {
    var p = op.payload || {};
    if (op.action === 'createBooking') {
      return 'حجز جديد — ' + (p.customerName || p.team || '') + ' — ' + (p.date || '') + ' ' + (p.from || '') + '–' + (p.to || '');
    }
    if (op.action === 'updateBooking') {
      return 'تعديل حجز — ' + (p.customerName || p.id) + ' — ' + (p.date || '') + ' ' + (p.from || '') + '–' + (p.to || '');
    }
    if (op.action === 'cancelBooking') return 'إلغاء حجز — ' + (p.reason || '');
    if (op.action === 'setBookingStatus') return 'تغيير حالة حجز إلى «' + (p.status || '') + '»';
    if (op.action === 'addPayment') return 'تسجيل ' + (p.kind || 'دفعة') + ' ' + num(p.amount, 0) + ' — ' + (p.method || '');
    return op.action;
  }

  function openSyncPanel() {
    var pending = state.queue.filter(function (o) { return o.status === 'pending' || o.status === 'failed'; });
    var review = reviewOps();
    var html = '';
    html += '<div class="mo-note">' + (offlineNow()
      ? 'الجهاز أوفلاين دلوقتي. أي حجز أو تحصيل بتسجله بيتحفظ هنا وهيتزامن أوتوماتيك أول ما النت يرجع.'
      : 'النت شغال. اضغط «زامن دلوقتي» عشان العمليات المستنية تتنفذ على الشيت.') + '</div>';
    if (!pending.length) {
      html += '<div class="mo-item"><div class="t">مفيش عمليات مستنية</div><div class="m">كل حاجة اتزامنت مع الشيت.</div></div>';
    } else {
      pending.forEach(function (op) {
        html += '<div class="mo-item"><div class="t">' + esc(opLabel(op)) + '</div>' +
          '<div class="m">اتسجلت ' + clockText(op.ts) + (op.error ? ' — ' + esc(op.error) : '') + '</div></div>';
      });
    }
    if (review.length) {
      html += '<div class="mo-item"><div class="t">محتاج مراجعة: ' + review.length + '</div>' +
        '<div class="row"><button class="primary" id="mo-go-review">افتح قائمة المراجعة</button></div></div>';
    }
    var foot = '';
    if (pending.length) foot += '<button class="primary" id="mo-do-sync">زامن دلوقتي</button>';
    foot += '<button id="mo-backup">نسخة احتياطية</button>';
    foot += '<button id="mo-close">إغلاق</button>';
    var el = moModal('العمليات المستنية', html, foot);
    el.querySelector('#mo-close').addEventListener('click', closeMoModal);
    el.querySelector('#mo-backup').addEventListener('click', backup);
    var gs = el.querySelector('#mo-go-review');
    if (gs) gs.addEventListener('click', function () { closeMoModal(); openReview(); });
    var ds = el.querySelector('#mo-do-sync');
    if (ds) ds.addEventListener('click', function () { closeMoModal(); sync({ force: true }); });
  }

  function openReview() {
    var list = reviewOps();
    if (!list.length) { if (ctx && ctx.toast) ctx.toast('مفيش حاجة محتاجة مراجعة', 'ok'); return; }
    var html = '<div class="mo-note">العمليات دي ما اتنفذتش على الشيت. لو الساعة اتحجزت من جهاز تاني، انقل الحجز لموعد تاني أو الغيه.</div>';
    list.forEach(function (op, idx) {
      var other = op.conflict && op.conflict.other;
      html += '<div class="mo-item" data-op="' + idx + '">' +
        '<div class="t">' + esc(opLabel(op)) + '</div>' +
        '<div class="m">اتسجلت ' + clockText(op.ts) + '</div>';
      if (other) {
        html += '<div class="c">الساعة دي اتحجزت من جهاز تاني: ' +
          esc(other.name || other.team || other.no || '') + ' — ' +
          esc((other.from || '') + ' إلى ' + (other.to || '')) + '</div>';
      } else if (op.error) {
        html += '<div class="c">' + esc(op.error) + '</div>';
      }
      html += '<div class="row">';
      if (op.action === 'createBooking' || op.action === 'updateBooking') {
        html += '<button class="primary" data-move="' + idx + '">انقلها لموعد تاني</button>';
      } else if (op.status === 'failed') {
        html += '<button class="primary" data-retry="' + idx + '">جرّب تاني</button>';
      }
      html += '<button class="danger" data-drop="' + idx + '">ألغيها</button>' +
        '</div></div>';
    });
    var el = moModal('محتاج مراجعة', html, '<button class="primary" id="mo-rv-sync">زامن الباقي</button><button id="mo-rv-close">إغلاق</button>');
    el.querySelector('#mo-rv-close').addEventListener('click', closeMoModal);
    el.querySelector('#mo-rv-sync').addEventListener('click', function () { closeMoModal(); sync({ force: true }); });
    el.addEventListener('click', function (e) {
      var mv = e.target.closest('[data-move]');
      if (mv) { var i1 = Number(mv.getAttribute('data-move')); moveOp(list[i1]); return; }
      var rt = e.target.closest('[data-retry]');
      if (rt) {
        var op = list[Number(rt.getAttribute('data-retry'))];
        op.status = 'pending'; op.error = '';
        queueSave(op).then(function () { closeMoModal(); sync({ force: true }); });
        return;
      }
      var dp = e.target.closest('[data-drop]');
      if (dp) {
        var o2 = list[Number(dp.getAttribute('data-drop'))];
        queueRemove(o2.opId).then(function () {
          closeMoModal();
          if (ctx && ctx.toast) ctx.toast('اتلغت العملية المستنية', 'warn');
          if (ctx && ctx.render) ctx.render();
        });
      }
    });
  }

  function moveOp(op) {
    var p = op.payload || {};
    var html = '<div class="mo-note">' + esc(opLabel(op)) + '</div>' +
      '<div class="mo-field"><label>التاريخ</label><input type="date" id="mo-mv-date" value="' + esc(p.date || todayStr()) + '"></div>' +
      '<div class="mo-field"><label>من</label><input type="time" id="mo-mv-from" value="' + esc(p.from || '') + '"></div>' +
      '<div class="mo-field"><label>إلى</label><input type="time" id="mo-mv-to" value="' + esc(p.to || '') + '"></div>' +
      '<div class="mo-note">هيتراجع التوفر من جديد وقت المزامنة — لو الموعد الجديد متاح هيتحفظ على طول.</div>';
    var el = moModal('نقل الحجز لموعد تاني', html,
      '<button class="primary" id="mo-mv-save">حفظ ونقل</button><button id="mo-mv-cancel">رجوع</button>');
    el.querySelector('#mo-mv-cancel').addEventListener('click', function () { closeMoModal(); openReview(); });
    el.querySelector('#mo-mv-save').addEventListener('click', function () {
      var d = el.querySelector('#mo-mv-date').value;
      var f = el.querySelector('#mo-mv-from').value;
      var t = el.querySelector('#mo-mv-to').value;
      if (!d || !f || !t) { if (ctx && ctx.toast) ctx.toast('كمّل التاريخ والوقت', 'warn'); return; }
      op.payload.date = d;
      op.payload.from = f;
      op.payload.to = t;
      op.status = 'pending';
      op.error = '';
      op.conflict = null;
      queueSave(op).then(function () {
        closeMoModal();
        if (ctx && ctx.toast) ctx.toast('اتعدل الموعد — جاري المزامنة', 'ok');
        sync({ force: true });
      });
    });
  }

  /* ---------------- نسخة احتياطية ---------------- */
  function backup() {
    return Promise.all([Store.all('resp'), Store.all('queue')]).then(function (res) {
      var payload = {
        app: 'malegy-stadium', exportedAt: new Date().toISOString(), version: VERSION,
        cache: (res[0] || []).map(function (r) { return { action: r.action, payload: r.payload, ts: r.ts, data: r.data }; }),
        queue: res[1] || []
      };
      var txt = JSON.stringify(payload);
      var blob = new Blob([txt], { type: 'application/json;charset=utf-8' });
      var d = new Date();
      var name = 'malegy-backup-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + '.json';
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
      if (ctx && ctx.toast) ctx.toast('اتعملت نسخة احتياطية: ' + name, 'ok');
      return name;
    });
  }
  /* ---------------- التشغيل ---------------- */
  function persistLast() { return Store.put('meta', { k: 'last', ts: state.lastTs }); }

  function bindNet() {
    global.addEventListener('online', function () {
      markReachable();
      refreshBar();
      setTimeout(function () { if (pendingOps().length) sync(); }, 600);
      setTimeout(function () { prefetch(false); }, 1500);
    });
    global.addEventListener('offline', function () {
      state.offline = true;
      refreshBar();
    });
    global.addEventListener('hashchange', function () { state.rerenderDone = false; });
    setInterval(function () {
      if (pendingOps().length && !state.syncing && !offlineNow()) sync();
    }, 60000);
  }

  function init(o) {
    if (ready) return ready;
    ctx = o || ctx;
    injectStyles();
    ready = Store.ready().then(loadQueue).then(function () {
      return Store.get('meta', 'last').then(function (m) { if (m && m.ts) state.lastTs = m.ts; })
        .then(function () { return Store.get('meta', 'prefetch').then(function (m2) { if (m2 && m2.ts) state.lastPrefetch = m2.ts; }); });
    }).then(function () {
      return cacheGet('getSettings', {}).then(function (hit) { if (hit && hit.data) state.settingsData = hit.data; })
        .then(function () { return cacheGet('me', {}).then(function (m) { if (m && m.data && m.data.user) state.userCache = m.data.user; }); });
    }).then(function () {
      buildBar();
      bindNet();
      refreshBar();
      if (pendingOps().length && !offlineNow()) setTimeout(function () { sync(); }, 1500);
      setTimeout(function () { prefetch(false); }, 3000);
      return true;
    }).catch(function () {
      try { buildBar(); refreshBar(); } catch (e2) {}
      return false;
    });
    return ready;
  }

  function clearAll() {
    state.queue = [];
    state.lastTs = 0;
    state.settingsData = null;
    refreshBar();
    return Promise.all([Store.clear('resp'), Store.clear('queue'), Store.clear('meta')]).catch(function () {});
  }

  global.MalegyOffline = {
    init: init,
    intercept: intercept,
    sync: sync,
    backup: backup,
    clear: clearAll,
    openPanel: openSyncPanel,
    openReview: openReview,
    warmStart: warmStart,
    statusText: statusText,
    pending: function () { return pendingOps().length; },
    review: function () { return reviewOps().length; },
    isOffline: offlineNow,
    state: state
  };
})(window);
