/* Stævneplan – "Opsamling / PDF": udskriftsvenlig rapport over trænerens raceplaner (et stævne, eller én svømmer på tværs af stævner),
   med valg af svømmere og tider, "Gem som PDF / Udskriv" (window.print) og "Del" (tekstudgave).  Logik og tekstudgave: summary.js.
   Rapporten bygges af appens egne data i en overlay (#smRoot), så den virker offline og på mobil; @media print i plan.css viser kun den. */
(function () {
'use strict';
var SP = window.SP, esc = SP.esc, ui = SP.ui, docs = SP.docs, RP = window.SPRaceplan, SM = window.SPSummary, PDF = window.SPSummaryPdf, SL = window.SSStartlist, U = window.SSUtil;
var t = window.SSI18n.t;

ui.sum = null;
var prevInert = false, lockedHere = false;

function sk(o) { return SL.swimmerKey(o); }
function baseOpts() { return { swimmerKey: sk, fmtDate: function (d) { return U.fmtIso(d); } }; }
function buildOpts(s) {
  var o = baseOpts(); o.times = s.times;
  if (s.single) o.single = s.single;
  else o.keys = Object.keys(s.keys).filter(function (k) { return s.keys[k]; });
  return o;
}

/* ---------- data ---------- */
function meetItems() {
  var m = SP.curMeet(); if (!m) return [];
  var idx = RP.startIndex(m, sk), meta = { id: m.id, name: m.name, startDate: m.startDate || '', endDate: m.endDate || '' };
  var notes = window.SPNotes.byKey(docs.list(m.id, 'sn'), sk);
  return docs.list(m.id, 'rp').filter(function (p) { return RP.hasContent(p.v); }).map(function (p) {
    var st = idx[p.id], nt = notes[sk({ name: p.v.swimmerName || '', club: p.v.club || '' })];
    return { meet: meta, id: p.id, v: p.v, note: nt ? nt.text : '', heat: st ? st.heat : null, lane: st && st.entry && st.entry.lane != null ? st.entry.lane : null, dateIso: st && st.session ? st.session.dateIso : null };
  });
}

/* ---------- visning ---------- */
function ovl() {
  var o = document.getElementById('smRoot');
  if (!o) {
    o = document.createElement('div'); o.id = 'smRoot'; o.className = 'rp-ov sm-ov'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true');
    document.body.appendChild(o);
  }
  return o;
}
function reportHtml(sum) {
  var head = SM.heading(sum), h = '<div class="sm-report"><header class="sm-head"><h1>' + esc(t('sp.sum.title')) + '</h1>' + (head ? '<p class="sm-h2">' + esc(head) + '</p>' : '') +
    (!sum.multi && sum.meets[0] && sum.meets[0].dates ? '<p>' + esc(sum.meets[0].dates) + '</p>' : '') + (sum.clubs.length ? '<p>' + esc(sum.clubs.join(', ')) + '</p>' : '') + '</header>';
  sum.swimmers.forEach(function (s) {
    var st = SM.swimmerTitle(s);
    h += '<section class="sm-sw"><h2>' + esc(st.name) + '</h2>' + (st.meta ? '<p class="sm-meta">' + esc(st.meta) + '</p>' : '');
    SM.noteLines(s, sum.multi).forEach(function (l) { h += '<p class="sm-note"><b>' + esc(t('sp.note.head')) + (l.meetName ? ' (' + esc(l.meetName) + ')' : '') + ':</b> ' + esc(l.text) + '</p>'; });
    s.races.forEach(function (r) {
      var m = SM.raceMeta(r, sum.multi);
      h += '<article class="sm-race"><h3>' + esc(SM.raceTitle(r)) + '</h3>' + (m.length ? '<p class="sm-meta">' + esc(m.join(' · ')) + '</p>' : '');
      r.rows.forEach(function (row) {
        h += '<div class="sm-row"><b>' + esc(row.label) + '</b>' + (row.points.length ? '<ul class="sm-pts">' + row.points.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul>' : '') +
          (row.text ? '<p>' + esc(row.text) + '</p>' : '') + '</div>';
      });
      h += '</article>';
    });
    h += '<div class="sm-sumbox"><b>' + esc(t('sp.sum.summary')) + '</b><p>' + esc(SM.improveLine(s)) + '</p></div></section>';
  });
  return h + '</div>';
}
function html() {
  var s = ui.sum, all = SM.swimmersOf(s.items, s.single ? { single: s.single, swimmerKey: sk } : { swimmerKey: sk });
  var sum = SM.build(s.items, buildOpts(s));
  var h = '<div class="rp-top sm-noprint"><button class="btn" id="smBack" data-act="smClose" aria-label="' + esc(t('sp.plans.backAria')) + '">' + esc(t('sp.plans.back')) + '</button>' +
    '<div class="rp-ttl"><b>' + esc(t('sp.sum.title')) + '</b></div></div><div class="rp-body">';
  var dis = sum.swimmers.length ? '' : ' disabled';
  h += '<div class="sm-noprint sm-opts"><div class="row sm-btns"><button class="btn primary" id="smPdf" data-act="smPdf"' + (s.busy ? ' disabled aria-busy="true"' : dis) + '>' + esc(t(s.busy ? 'sp.sum.busy' : 'sp.sum.pdf')) + '</button>' +
    '<button class="btn" id="smShare" data-act="smShare"' + dis + '>' + esc(t('sp.sum.share')) + '</button>' +
    '<button class="btn" id="smPrint" data-act="smPrint"' + dis + '>' + esc(t('sp.sum.print')) + '</button></div>' +
    '<p class="small muted">' + esc(t('sp.sum.hint')) + '</p>' +
    '<label class="sm-chk"><input type="checkbox" id="smTimes" data-chg="smTimes"' + (s.times ? ' checked' : '') + '> ' + esc(t('sp.sum.optTimes')) + '</label>';
  if (!s.single && all.length > 1) {
    h += '<div class="sm-sel" role="group" aria-label="' + esc(t('sp.sum.optSwimmers')) + '"><div class="row between"><b>' + esc(t('sp.sum.optSwimmers')) + '</b><span>' +
      '<button class="btn sm ghost" data-act="smAll">' + esc(t('sp.sum.all')) + '</button> <button class="btn sm ghost" data-act="smNone">' + esc(t('sp.sum.none')) + '</button></span></div>' +
      all.map(function (a, i) {
        return '<label class="sm-chk"><input type="checkbox" id="smSw' + i + '" data-chg="smTog" data-k="' + esc(a.key) + '"' + (s.keys[a.key] ? ' checked' : '') + '> ' + esc(a.name) + ' <small class="muted">' + esc(a.club) + '</small></label>';
      }).join('') + '</div>';
  }
  h += '</div>';
  if (!all.length) return h + '<p class="muted sm-noprint" id="smEmpty">' + esc(t('sp.sum.empty')) + '</p></div>';
  if (!sum.swimmers.length) return h + '<p class="muted sm-noprint" id="smNone">' + esc(t('sp.sum.noneSel')) + '</p></div>';
  return h + reportHtml(sum) + '</div>';
}
function paint(focusSel) {
  var root = document.getElementById('smRoot'); if (!root || !ui.sum) return;
  var y = root.scrollTop;
  root.innerHTML = html(); root.scrollTop = y;
  if (focusSel) { var b = root.querySelector(focusSel); if (b) { try { b.focus({ preventScroll: true }); } catch (e) { /* ignore */ } } }
}

/* o: { items, single: { name, club, birthYear } (én svømmer på tværs af stævner), keys: [forvalgte svømmernøgler] } */
SP.openSummary = function (o) {
  if (!SP.isCoach() || !o || !o.items) return;
  var s = ui.sum = { items: o.items, single: o.single || null, keys: {}, times: true };
  var all = SM.swimmersOf(o.items, o.single ? { single: o.single, swimmerKey: sk } : { swimmerKey: sk });
  all.forEach(function (a) { s.keys[a.key] = o.keys ? o.keys.indexOf(a.key) !== -1 : true; });
  var app = document.getElementById('app');
  if (!document.body.classList.contains('rp-lock')) { lockedHere = true; if (app) { prevInert = !!app.inert; app.inert = true; } document.body.classList.add('rp-lock'); } else lockedHere = false;
  document.body.classList.add('sm-printing');
  var root = ovl(); root.setAttribute('aria-label', t('sp.sum.aria')); root.hidden = false; root.scrollTop = 0; paint();
  var b = document.getElementById('smBack'); if (b) b.focus({ preventScroll: true });
  /* hent jsPDF allerede nu: iOS tillader kun deling kort efter et tryk, så biblioteket skal være klar når der trykkes på "Gem som PDF" */
  loadJsPdf().catch(function () {});
};
function closeSummary() {
  var root = document.getElementById('smRoot');
  ui.sum = null;
  if (root) { root.hidden = true; root.innerHTML = ''; }
  document.body.classList.remove('sm-printing');
  if (lockedHere) { var app = document.getElementById('app'); if (app) app.inert = prevInert; document.body.classList.remove('rp-lock'); lockedHere = false; }
}
SP.act.smClose = closeSummary;
SP.act.sumOpen = function () { SP.openSummary({ items: meetItems() }); };
SP.act.sumOpenSwimmer = function (el) { SP.openSummary({ items: meetItems(), keys: [el.dataset.k] }); };
SP.chg.smTimes = function (el) { if (!ui.sum) return; ui.sum.times = el.checked; paint('#smTimes'); };
SP.chg.smTog = function (el) { if (!ui.sum) return; ui.sum.keys[el.dataset.k] = el.checked; paint('#' + el.id); };
function setAll(on) { if (!ui.sum) return; Object.keys(ui.sum.keys).forEach(function (k) { ui.sum.keys[k] = on; }); }
SP.act.smAll = function () { setAll(true); paint('button[data-act="smAll"]'); };
SP.act.smNone = function () { setAll(false); paint('button[data-act="smNone"]'); };
SP.act.smPrint = function () { if (ui.sum) window.print(); };
/* ---- ægte PDF-fil (jsPDF, hentes først når der trykkes) ---- */
var JSPDF_URL = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', jsPdfLoad = null;
function loadJsPdf() {
  if (window.jspdf && window.jspdf.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
  if (jsPdfLoad) return jsPdfLoad;
  jsPdfLoad = new Promise(function (resolve, reject) {
    var s = document.createElement('script'); s.src = JSPDF_URL; s.async = true;
    s.onload = function () { if (window.jspdf && window.jspdf.jsPDF) resolve(window.jspdf.jsPDF); else reject(new Error('jsPDF')); };
    s.onerror = function () { reject(new Error('jsPDF load')); };
    document.head.appendChild(s);
  }).catch(function (e) { jsPdfLoad = null; throw e; });
  return jsPdfLoad;
}
function download(blob, name) {
  var a = document.createElement('a'), url = URL.createObjectURL(blob);
  a.href = url; a.download = name; a.style.display = 'none'; document.body.appendChild(a); a.click();
  setTimeout(function () { if (a.parentNode) a.parentNode.removeChild(a); URL.revokeObjectURL(url); }, 60000);
}
/* deler filen (iOS: "Arkivér i Filer", Mail m.m.) når det kan lade sig gøre, ellers hentes den; afbrudt deling er ikke en fejl */
function deliver(blob, name, title) {
  var file = null;
  try { file = new File([blob], name, { type: 'application/pdf' }); } catch (e) { file = null; }
  if (file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
    return navigator.share({ files: [file], title: title }).then(function () { return true; }, function (e) {
      if (e && e.name === 'AbortError') return false;
      download(blob, name); return true;
    });
  }
  download(blob, name); return Promise.resolve(true);
}
SP.act.smPdf = function () {
  var s = ui.sum; if (!s || s.busy) return;
  s.busy = true; paint('#smPdf');
  var sum = SM.build(s.items, buildOpts(s)), name = PDF.fileName(sum), title = t('sp.sum.title') + (SM.heading(sum) ? ' – ' + SM.heading(sum) : '');
  loadJsPdf().then(function (JsPDF) { return deliver(PDF.render(sum, JsPDF).output('blob'), name, title); })
    .then(function (ok) { if (ok) SP.toast(t('sp.sum.pdfDone')); }, function () { SP.toast(t('sp.sum.pdfFail')); })
    .then(function () { if (ui.sum === s) { s.busy = false; paint('#smPdf'); } });
};
SP.act.smShare = function () {
  if (!ui.sum) return;
  var sum = SM.build(ui.sum.items, buildOpts(ui.sum)), text = SM.toText(sum), title = t('sp.sum.title') + (SM.heading(sum) ? ' – ' + SM.heading(sum) : '');
  function copy() {
    var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('aria-hidden', 'true'); ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0'; document.body.appendChild(ta);
    U.copyText(text, { input: ta, done: function (ok) { if (ta.parentNode) ta.parentNode.removeChild(ta); SP.toast(t(ok ? 'sp.sum.copied' : 'sp.sum.copyFail')); } });
  }
  if (navigator.share) navigator.share({ title: title, text: text }).catch(function (e) { if (!e || e.name !== 'AbortError') copy(); });
  else copy();
};
window.SSI18n.onChange(function () { if (ui.sum) paint(); });
/* Esc lukker opsamlingen først (capture, så den går forud for historikkens og editorens egne lyttere) */
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && ui.sum) { e.stopImmediatePropagation(); closeSummary(); } }, true);
})();
