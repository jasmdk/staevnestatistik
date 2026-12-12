/* SPDocs: brugerens egne dokumenter pr. stævne (fokus, præferencer, løbsplaner) med offline-sikker synkronisering.
   Dokument = { fields: { navn: { v: værdi, t: klient-ms } } }. Flet felt for felt: størst t vinder, ved lighed vinder det indkomne
   (præcis som serverens ud_merge i staevneplan/lib/userdocs.php). Sletning = feltet "_deleted" (v:true).
   Ingen DOM; API-klient, lager og ur injiceres, så modulet kan testes i node.

   var docs = SPDocs.create({ api, storage, key, online, onChange(mid), onStatus(), onError(text), now });
   docs.load(); docs.set(mid, id, 'color', 'pink'); docs.get(mid, id) -> { color:'pink' }; docs.flush(); docs.pull(mid) */
(function (root) {
'use strict';

/* t(): ordbog i js/lang.js via SSI18n; uden SSI18n (node-test) dansk reserve */
var FB = { 'sp.docs.badId': 'Ugyldigt dokument-id', 'sp.docs.saveFail': 'Kunne ikke gemme dine valg: {msg}', 'sp.docs.errFallback': 'fejl' };
function t(k, v) {
  var i = root.SSI18n;
  if (i) return i.t(k, v);
  return String(Object.prototype.hasOwnProperty.call(FB, k) ? FB[k] : k).replace(/\{(\w+)\}/g, function (m, x) { return v && v[x] != null ? String(v[x]) : m; });
}
var ID_RE = /^[A-Za-z0-9:_\-.]{1,120}$/;
var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function utf8Bytes(s) {
  var out = [], i, c, d;
  s = String(s == null ? '' : s);
  for (i = 0; i < s.length; i++) {
    c = s.charCodeAt(i);
    if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length && (d = s.charCodeAt(i + 1)) >= 0xDC00 && d <= 0xDFFF) { c = 0x10000 + ((c - 0xD800) << 10) + (d - 0xDC00); i++; }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}
function b64url(bytes) {
  var o = '', i, n;
  for (i = 0; i < bytes.length; i += 3) {
    n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
    o += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    if (i + 1 < bytes.length) o += B64[(n >> 6) & 63];
    if (i + 2 < bytes.length) o += B64[n & 63];
  }
  return o;
}
/* FNV-1a 32 bit over bytes -> 8 hex tegn */
function fnv1a(bytes, seed) {
  var h = seed == null ? 0x811c9dc5 : seed, i;
  for (i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193) >>> 0; }
  return ('00000000' + (h >>> 0).toString(16)).slice(-8);
}
/* kind + ':' + base64url(utf8(key)); for lange nøgler: kind + ':.' + to FNV-hashes (16 hex). '.' findes ikke i base64url, så de to former kolliderer ikke. */
function docId(kind, key) {
  var bytes = utf8Bytes(key), enc = b64url(bytes), id = kind + ':' + enc;
  if (id.length <= 120) return id;
  return kind + ':.' + fnv1a(bytes) + fnv1a(bytes, 0x9747b28c);
}
function validId(id) { return ID_RE.test(id); }

/* Flet to feltmapper: { navn: {v,t} }. Rent; rører ikke argumenterne. */
function merge(existing, incoming) {
  var out = {}, k;
  existing = existing || {};
  for (k in existing) if (Object.prototype.hasOwnProperty.call(existing, k)) out[k] = existing[k];
  incoming = incoming || {};
  for (k in incoming) {
    if (!Object.prototype.hasOwnProperty.call(incoming, k)) continue;
    var f = incoming[k];
    if (!f || typeof f.t !== 'number') continue;
    if (!out[k] || f.t >= out[k].t) out[k] = { v: f.v === undefined ? null : f.v, t: f.t };
  }
  return out;
}
function isDeleted(fields) { return !!(fields && fields._deleted && fields._deleted.v === true); }
function values(fields) {
  var o = {};
  if (!fields || isDeleted(fields)) return o;
  Object.keys(fields).forEach(function (k) { if (k !== '_deleted' && fields[k].v !== null && fields[k].v !== undefined) o[k] = fields[k].v; });
  return o;
}
function kindOf(id) { var p = String(id).indexOf(':'); return p < 0 ? id : id.slice(0, p); }
function clone(o) { return JSON.parse(JSON.stringify(o)); }

function create(opts) {
  var api = opts.api, storage = opts.storage, keyFn = opts.key || function (n) { return n; };
  var online = opts.online || function () { return true; };
  var now = opts.now || function () { return Date.now(); };
  function noop() {}
  var onChange = opts.onChange || noop, onStatus = opts.onStatus || noop, onError = opts.onError || noop;

  var D = {};            /* mid -> { seq: number|null, docs: { id: {fields} } } */
  var P = {};            /* mid -> { id: { felt: {v,t} } }  (venter på at blive sendt) */
  var F = { flushing: false, err: false };
  var retry = null, pulling = {};
  var d = { F: F };

  function meet(mid) { return D[mid] || (D[mid] = { seq: null, docs: {} }); }
  function saveMeet(mid) { storage.set(keyFn('ud.' + mid), JSON.stringify(meet(mid))); }
  function saveQ() { storage.set(keyFn('udq'), JSON.stringify(P)); }
  function pend(mid, id) { return P[mid] && P[mid][id]; }
  function pendingCount() {
    var n = 0;
    Object.keys(P).forEach(function (m) { n += Object.keys(P[m]).length; });
    return n;
  }
  function queue(mid, id, fields) {
    if (!P[mid]) P[mid] = {};
    P[mid][id] = merge(P[mid][id] || {}, fields);
    saveQ();
  }

  /* læs fra lager for den aktuelle bruger (kald efter login) */
  d.load = function () {
    D = {}; P = {};
    var q = storage.get(keyFn('udq'));
    if (q) { try { P = JSON.parse(q) || {}; } catch (e) { P = {}; } }
    var pre = keyFn('ud.');
    storage.keys(pre).forEach(function (k) {
      try { var o = JSON.parse(storage.get(k)); if (o && o.docs) D[k.slice(pre.length)] = { seq: o.seq == null ? null : o.seq, docs: o.docs }; } catch (e) { /* ignore */ }
    });
    onStatus();
  };
  d.reset = function () { D = {}; P = {}; F.err = false; clearTimeout(retry); };
  d.clearStorage = function () {
    storage.keys(keyFn('ud.')).forEach(function (k) { storage.del(k); });
    storage.del(keyFn('udq'));
  };
  d.drop = function (mid) {
    delete D[mid]; delete P[mid];
    storage.del(keyFn('ud.' + mid)); saveQ(); onStatus();
  };
  d.mids = function () { return Object.keys(D); };
  d.pending = pendingCount;
  d.hasPending = function (mid) { return !!(P[mid] && Object.keys(P[mid]).length); };
  d.seq = function (mid) { return D[mid] ? D[mid].seq : null; };

  /* ---- læsning ---- */
  d.fields = function (mid, id) { var x = D[mid] && D[mid].docs[id]; return x ? x.fields : null; };
  d.get = function (mid, id) { return values(d.fields(mid, id)); };
  d.has = function (mid, id) { var f = d.fields(mid, id); return !!f && !isDeleted(f); };
  d.val = function (mid, id, field, dflt) { var v = d.get(mid, id)[field]; return v === undefined ? dflt : v; };
  d.list = function (mid, kind) {
    var out = [], docs = D[mid] ? D[mid].docs : {};
    Object.keys(docs).forEach(function (id) {
      if (kindOf(id) === kind && !isDeleted(docs[id].fields)) out.push({ id: id, v: values(docs[id].fields) });
    });
    return out;
  };

  /* ---- skrivning: lokalt med det samme, derefter kø ---- */
  function apply(mid, id, incoming) {
    var m = meet(mid), cur = m.docs[id] ? m.docs[id].fields : {}, f = {}, k, t;
    for (k in incoming) {
      t = incoming[k].t;
      if (cur[k] && cur[k].t >= t) t = cur[k].t + 1;   /* aldrig bagud i forhold til egen tidligere værdi (ur der er stillet tilbage) */
      f[k] = { v: incoming[k].v, t: t };
    }
    if (isDeleted(cur) && !f._deleted) {
      var maxT = 0; for (k in f) maxT = Math.max(maxT, f[k].t);
      f._deleted = { v: false, t: Math.max(maxT, cur._deleted.t + 1) };   /* at skrive i et slettet dokument genopretter det */
    }
    m.docs[id] = { fields: merge(cur, f) };
    saveMeet(mid);
    queue(mid, id, f);
    onChange(mid); onStatus();
    d.flush();
  }
  d.setMany = function (mid, id, vals) {
    if (!validId(id)) throw new Error(t('sp.docs.badId'));
    var ts = now(), f = {};
    Object.keys(vals).forEach(function (k) { f[k] = { v: vals[k], t: ts }; });
    apply(mid, id, f);
  };
  d.set = function (mid, id, field, value) { var o = {}; o[field] = value; d.setMany(mid, id, o); };
  d.remove = function (mid, id) {
    if (!validId(id)) throw new Error(t('sp.docs.badId'));
    apply(mid, id, { _deleted: { v: true, t: now() } });
  };

  /* ---- send til serveren ---- */
  d.flush = async function () {
    if (F.flushing || !online()) return;
    F.flushing = true; F.err = false; onStatus();
    try {
      var again = true;
      while (again) {
      again = false;
      var mids = Object.keys(P);
      for (var a = 0; a < mids.length; a++) {
        var mid = mids[a], ids = Object.keys(P[mid] || {});
        for (var b = 0; b < ids.length; b++) {
          var id = ids[b], snap = P[mid] && P[mid][id];
          if (!snap) continue;
          if (!online()) return;
          var res;
          try { res = await api('PUT', 'meets/' + mid + '/mine/' + id, { fields: clone(snap) }); }
          catch (e) {
            if (e && e.status === 401) return;
            if (e && (e.net || e.status >= 500 || e.status === 429 || e.status === undefined)) {
              clearTimeout(retry); retry = setTimeout(d.flush, 15000); return;
            }
            /* 400/403/404/413: serveren afviser det for altid (fx stævnet er slettet) -> drop og meld */
            F.err = true; onError(t('sp.docs.saveFail', { msg: (e && e.message) || t('sp.docs.errFallback') }));
            delete P[mid][id];
            if (!Object.keys(P[mid]).length) delete P[mid];
            saveQ();
            continue;
          }
          /* fjern kun de felter, der ikke er ændret siden vi sendte dem */
          var cur = P[mid] && P[mid][id];
          if (cur) {
            Object.keys(snap).forEach(function (k) { if (cur[k] && cur[k].t === snap[k].t) delete cur[k]; });
            if (!Object.keys(cur).length) delete P[mid][id];
            if (!Object.keys(P[mid]).length) delete P[mid];
          }
          saveQ();
          if (res && res.doc && res.doc.fields && D[mid]) {
            var before = JSON.stringify(D[mid].docs[id] || null);
            D[mid].docs[id] = { fields: merge(D[mid].docs[id] ? D[mid].docs[id].fields : {}, res.doc.fields) };
            if (JSON.stringify(D[mid].docs[id]) !== before) { saveMeet(mid); onChange(mid); }
          }
          onStatus();
          again = true;   /* noget kan være lagt i køen mens vi sendte */
        }
      }
      }
    } finally { F.flushing = false; onStatus(); }
  };

  /* ---- hent fra serveren ---- */
  function mergeDocs(mid, arr, full) {
    var m = meet(mid), changed = false, seen = {};
    (arr || []).forEach(function (x) {
      if (!x || !x.id || !x.fields) return;
      seen[x.id] = true;
      var loc = m.docs[x.id], before = JSON.stringify(loc || null);
      m.docs[x.id] = { fields: merge(loc ? loc.fields : {}, x.fields) };
      if (JSON.stringify(m.docs[x.id]) !== before) changed = true;
    });
    if (full) {
      Object.keys(m.docs).forEach(function (id) {
        if (!seen[id] && !pend(mid, id)) { delete m.docs[id]; changed = true; }
      });
    }
    return changed;
  }
  d.pull = async function (mid) {
    if (!online() || pulling[mid]) return false;
    pulling[mid] = true;
    try {
      var m = meet(mid), changed, r;
      if (m.seq == null) {
        r = await api('GET', 'meets/' + mid + '/mine');
        changed = mergeDocs(mid, r.docs, true);
      } else {
        r = await api('GET', 'meets/' + mid + '/mine/changes?since=' + encodeURIComponent(m.seq));
        changed = mergeDocs(mid, r.docs, false);
      }
      if (r.seq != null) m.seq = Math.max(m.seq == null ? 0 : m.seq, r.seq);
      saveMeet(mid);
      if (changed) onChange(mid);
      return changed;
    } catch (e) { return false; }
    finally { pulling[mid] = false; }
  };
  return d;
}

root.SPDocs = { create: create, merge: merge, docId: docId, validId: validId, fnv1a: fnv1a, utf8Bytes: utf8Bytes, b64url: b64url, values: values, isDeleted: isDeleted, kindOf: kindOf };
})(typeof window !== 'undefined' ? window : this);
