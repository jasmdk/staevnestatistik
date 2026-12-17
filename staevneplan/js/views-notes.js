/* Stævneplan – trænerens note pr. svømmer for stævnet: lille editor (fuldskærm som raceplanen), knapper på Svømmere/Raceplaner og SP.saveNote.
   Data: bruger-dokumenter 'sn' (se notes.js). Alt er bag SP.isCoach().  Noten i raceplan-editoren bruger samme SP.saveNote. */
(function () {
'use strict';
var SP = window.SP, esc = SP.esc, ui = SP.ui, docs = SP.docs, SN = window.SPNotes, SL = window.SSStartlist, t = window.SSI18n.t;

ui.sn = null;
var prevInert = false, saveTimer = null;

function mid() { var m = SP.curMeet(); return m ? m.id : null; }
function noteId(ctx) { return SN.docId(SL.swimmerKey({ name: ctx.swimmerName, club: ctx.club })); }
SP.noteDocId = noteId;
SP.noteText = function (ctx) { var m = mid(); return m ? SN.text(docs.get(m, noteId(ctx))) : ''; };
/* gem noten (tomt = ryd) + kontekst; ctx: { swimmerName, club, birthYear } */
SP.saveNote = function (ctx, input) {
  var m = mid(); if (!m || !SP.isCoach()) return false;
  var id = noteId(ctx), val = SN.norm(input), cur = docs.val(m, id, 'note', null);
  if (cur === val || (val == null && cur == null)) return false;
  var o = { note: val };
  SN.CONTEXT.forEach(function (k) { if (ctx[k] != null && ctx[k] !== '' && docs.val(m, id, k, null) !== ctx[k]) o[k] = ctx[k]; });
  docs.setMany(m, id, o);
  return true;
};

/* knap i en række: åbner noteeditoren for svømmeren (kun trænere) */
SP.noteBtn = function (ctx, cls) {
  if (!SP.isCoach() || !ctx || !ctx.swimmerName) return '';
  var has = !!SP.noteText(ctx);
  return '<button class="btn sm rp-b rp-nb' + (cls ? ' ' + cls : '') + (has ? ' has' : '') + '" data-act="snOpen" data-n="' + esc(ctx.swimmerName) + '" data-c="' + esc(ctx.club || '') + '" data-b="' + esc(ctx.birthYear || '') + '" aria-label="' +
    esc(t(has ? 'sp.note.btnAriaHas' : 'sp.note.btnAria', { name: ctx.swimmerName })) + '">' + esc(t(has ? 'sp.note.btnHas' : 'sp.note.btn')) + '</button>';
};
SP.swimmerNoteBtn = function (entry, on) {
  if (!SP.isCoach() || !entry) return '';
  var ctx = SN.context(entry);
  return on || SP.noteText(ctx) ? SP.noteBtn(ctx, 'rp-sw') : '';
};

function ovl() {
  var o = document.getElementById('snRoot');
  if (!o) {
    o = document.createElement('div'); o.id = 'snRoot'; o.className = 'rp-ov sn-ov'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true');
    document.body.appendChild(o);
  }
  return o;
}
function html() {
  var s = ui.sn, c = s.ctx, v = SP.noteText(c);
  var meta = [c.club, c.birthYear ? t('sp.sum.born', { year: c.birthYear }) : ''].filter(Boolean).join(' · ');
  return '<div class="rp-top"><button class="btn" id="snBack" data-act="snClose" aria-label="' + esc(t('sp.plans.backAria')) + '">' + esc(t('sp.plans.back')) + '</button>' +
    '<div class="rp-ttl"><b>' + esc(c.swimmerName) + '</b><small>' + esc(meta) + '</small></div><span class="rp-save" id="snSave" role="status" aria-live="polite"></span></div>' +
    '<div class="rp-body"><div class="field"><label for="sn-note">' + esc(t('sp.note.head')) + '</label><p class="small muted">' + esc(t('sp.note.help')) + '</p>' +
    '<textarea id="sn-note" rows="6" maxlength="' + SN.MAX_LEN + '" placeholder="' + esc(t('sp.note.ph')) + '" data-chg="snf2">\n' + esc(v) + '</textarea></div></div>';
}
function updateSave() {
  var e = document.getElementById('snSave'), s = ui.sn; if (!e || !s) return;
  var pend = docs.hasPending(s.mid);
  e.textContent = pend ? t('sp.plans.savedLocal') : (s.saved ? t('sp.plans.saved') : '');
  e.className = 'rp-save' + (pend ? ' pend' : '');
}
SP.act.snOpen = function (el) {
  var m = mid(); if (!m || !SP.isCoach()) return;
  var b = parseInt(el.dataset.b, 10);
  ui.sn = { mid: m, saved: false, ctx: { swimmerName: el.dataset.n, club: el.dataset.c || '', birthYear: b > 0 ? b : null } };
  var app = document.getElementById('app');
  if (app) { prevInert = !!app.inert; app.inert = true; }
  document.body.classList.add('rp-lock');
  var root = ovl(); root.setAttribute('aria-label', t('sp.note.dialogAria')); root.hidden = false; root.innerHTML = html(); root.scrollTop = 0;
  clearInterval(saveTimer); saveTimer = setInterval(updateSave, 1000); updateSave();
  var ta = document.getElementById('sn-note'); if (ta) ta.focus({ preventScroll: true });
};
function close() {
  var root = document.getElementById('snRoot');
  var ae = document.activeElement; if (ae && ae.blur && root && root.contains(ae)) ae.blur();   /* udløser evt. ventende change = gem */
  clearInterval(saveTimer); saveTimer = null;
  ui.sn = null;
  if (root) { root.hidden = true; root.innerHTML = ''; }
  var app = document.getElementById('app'); if (app) app.inert = prevInert;
  document.body.classList.remove('rp-lock');
  SP.renderView();
}
SP.act.snClose = close;
SP.chg.snf2 = function (el) { var s = ui.sn; if (!s) return; if (SP.saveNote(s.ctx, el.value)) { s.saved = true; updateSave(); } };
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && ui.sn) { e.stopImmediatePropagation(); close(); } }, true);
window.SSI18n.onChange(function () { var s = ui.sn, root = document.getElementById('snRoot'); if (s && root) { root.innerHTML = html(); updateSave(); } });
/* rolleskift væk fra træner lukker editoren */
setInterval(function () { if (ui.sn && !SP.isCoach()) close(); }, 2000);
})();
