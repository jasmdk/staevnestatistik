/* Stævneplan – fanen "Svømmere": alle deltagere i det valgte afsnit grupperet efter klub (A–Å), med afkrydsning og farve pr. klub og svømmer.
   Fokus gemmes som bruger-dokumenter (se focus.js). Andre faner bruger SP.focusOf(entry) og SP.hl(entry). */
(function () {
'use strict';
var SP = window.SP, esc = SP.esc, ui = SP.ui, F = SP.focus, SL = window.SSStartlist, D = window.SPDocs;
var t = SP.t, tn = SP.tn;   /* ordbog: js/lang.js (nøgler sp.swimmers.) */

ui.swQ = ''; ui.swOpen = {}; ui.pal = null;

function hid(prefix, key) { return prefix + D.fnv1a(D.utf8Bytes(key)); }

/* [{ key, name, swimmers:[{e,name,team,evs}], } ...] – klubber A–Å, svømmere A–Å, hold til sidst. */
function collect(session) {
  var clubs = {}, byKey = {};
  ((session && session.events) || []).forEach(function (ev) {
    (ev.entries || []).forEach(function (e) {
      var sk = SL.swimmerKey(e), ck = F.clubKey(e.club), team = !!ev.relay || e.birthYear == null;
      var c = clubs[ck] || (clubs[ck] = { key: ck, name: e.club || t('sp.swimmers.noClub'), raw: e.club || '', swimmers: [] });
      var s = byKey[sk];
      if (!s) { s = byKey[sk] = { e: e, name: e.name || '', year: e.birthYear, team: team, evs: [], sk: sk }; c.swimmers.push(s); }
      if (team) s.team = true;
      if (s.evs.indexOf(ev.number) === -1) s.evs.push(ev.number);
    });
  });
  var out = Object.keys(clubs).map(function (k) { return clubs[k]; });
  out.sort(function (a, b) { return a.name.localeCompare(b.name, 'da'); });
  out.forEach(function (c) {
    c.swimmers.sort(function (a, b) { return (a.team === b.team ? 0 : a.team ? 1 : -1) || a.name.localeCompare(b.name, 'da'); });
    c.swimmers.forEach(function (s) { s.evs.sort(function (x, y) { return x - y; }); });
  });
  return out;
}
SP.collectSwimmers = collect;   /* også til de andre faner */

function dot(id, color, own, label, on, act, k) {
  return '<button class="dot-b" id="' + id + '" data-act="' + act + '" data-k="' + esc(k) + '" aria-label="' + esc(label) + '" aria-expanded="' + (ui.pal === k) + '">' +
    '<i class="dot' + (own ? ' own' : '') + (on ? '' : ' dim') + '" style="background:var(--hl-' + color + ')"></i></button>';
}
var COLOR_KEYS = { yellow: 'sp.swimmers.color.yellow', pink: 'sp.swimmers.color.pink', green: 'sp.swimmers.color.green', orange: 'sp.swimmers.color.orange', blue: 'sp.swimmers.color.blue', violet: 'sp.swimmers.color.violet' };
function palette(k, cur, withAuto) {
  var h = '<div class="pal" role="group" aria-label="' + esc(t('sp.swimmers.pickColor')) + '">';
  F.COLORS.forEach(function (c) {
    h += '<button class="pal-c" data-act="setColor" data-k="' + esc(k) + '" data-c="' + c + '" aria-label="' + esc(t(COLOR_KEYS[c] || 'sp.swimmers.color.yellow')) + '" aria-pressed="' + (cur === c) + '"><i style="background:var(--hl-' + c + ')"></i></button>';
  });
  if (withAuto) h += '<button class="btn sm pal-auto" data-act="setColor" data-k="' + esc(k) + '" data-c="" aria-pressed="' + (!cur) + '">' + esc(t('sp.swimmers.asClub')) + '</button>';
  return h + '</div>';
}
function matches(c, s, q) { return !q || c.name.toLowerCase().indexOf(q) !== -1 || s.name.toLowerCase().indexOf(q) !== -1; }

function listHtml(session) {
  var clubs = collect(session), q = (ui.swQ || '').trim().toLowerCase(), h = '', shown = 0;
  clubs.forEach(function (c) {
    var clubMatch = !q || c.name.toLowerCase().indexOf(q) !== -1;
    var sw = c.swimmers.filter(function (s) { return clubMatch || s.name.toLowerCase().indexOf(q) !== -1; });
    if (!sw.length) return;
    shown++;
    var cs = F.clubState(c.raw), open = !!q || !!ui.swOpen[c.key];
    var nSel = c.swimmers.filter(function (s) { return F.focusOf(s.e).on; }).length;
    var ckId = hid('cc-', c.key), ck = 'c:' + c.key;
    h += '<section class="club' + (open ? ' open' : '') + '"><div class="club-h">' +
      '<label class="chk" for="' + ckId + '"><input type="checkbox" id="' + ckId + '" data-chg="clubOn" data-club="' + esc(c.key) + '"' + (cs.on ? ' checked' : '') + ' aria-label="' + esc(t('sp.swimmers.markClub', { name: c.name })) + '"><i></i></label>' +
      '<button class="club-t" id="' + hid('co-', c.key) + '" data-act="clubOpen" data-club="' + esc(c.key) + '" aria-expanded="' + open + '"><span class="club-n">' + esc(c.name) + '</span>' +
      '<small>' + esc(tn('sp.swimmers.inSession', c.swimmers.length)) + (nSel ? ' · <b>' + esc(tn('sp.swimmers.nSelected', nSel)) + '</b>' : '') + '</small></button>' +
      dot(hid('cd-', c.key), cs.color || F.DEFAULT_COLOR, !!cs.color, t('sp.swimmers.clubColor', { name: c.name }), cs.on, 'pal', ck) + '</div>';
    if (ui.pal === ck) h += palette(ck, cs.color || F.DEFAULT_COLOR, false);
    if (open) {
      h += '<div class="sws">';
      sw.forEach(function (s) {
        var f = F.focusOf(s.e), sk = 's:' + s.sk, id = hid('sc-', s.sk);
        h += '<div class="sw"><label class="chk" for="' + id + '"><input type="checkbox" id="' + id + '" data-chg="swOn" data-sk="' + esc(s.sk) + '"' + (f.on ? ' checked' : '') + ' aria-label="' + esc(t('sp.swimmers.mark', { name: s.name })) + '"><i></i></label>' +
          '<div class="sw-n"><span class="' + (f.on ? 'hl hl-' + f.color : '') + '">' + esc(s.name) + '</span>' +
          '<small>' + (s.team ? '<span class="pill">' + esc(t('sp.swimmers.team')) + '</span> ' : (s.year ? s.year + ' · ' : '')) + esc(t('sp.swimmers.events', { list: s.evs.join(', ') })) + '</small></div>' +
          (SP.swimmerPlansBtn ? SP.swimmerPlansBtn(s.sk, s.name, f.on) : '') + (SP.swimmerNoteBtn && !s.team ? SP.swimmerNoteBtn(s.e, f.on) : '') + (SP.swimmerHistBtn ? SP.swimmerHistBtn(s.e, f.on) : '') + dot(hid('sd-', s.sk), f.color, f.own, t('sp.swimmers.swimmerColor', { name: s.name }), f.on, 'pal', sk) + '</div>';
        if (SP.swimmerPlansList) h += SP.swimmerPlansList(s.sk, s.e);
        if (ui.pal === sk) h += palette(sk, f.own ? f.color : null, true);
      });
      h += '</div>';
    }
    h += '</section>';
  });
  if (!shown) h = '<div class="empty">' + (q ? esc(t('sp.swimmers.noMatch', { q: ui.swQ })) : esc(t('sp.swimmers.none'))) + '</div>';
  return h;
}
function summary(session) {
  var n = 0, tm = 0;
  collect(session).forEach(function (c) { c.swimmers.forEach(function (s) { if (F.focusOf(s.e).on) { n++; if (s.team) tm++; } }); });
  return n ? t('sp.swimmers.summary', { n: '<b>' + n + '</b>' }) + (tm ? ' ' + t('sp.swimmers.ofTeams', { n: tm }) : '') : esc(t('sp.swimmers.noneSelected'));
}
function viewSwimmers() {
  var s = SP.curSession();
  if (!s) return '';
  return '<section class="card"><div class="row between"><h2>' + esc(t('sp.swimmers.title')) + '</h2><span class="small muted" id="swSum">' + summary(s) + '</span></div>' +
    '<div class="field" style="margin:8px 0 6px"><label for="swQ">' + esc(t('sp.swimmers.search')) + '</label><input type="search" id="swQ" data-input="swQ" autocomplete="off" value="' + esc(ui.swQ) + '"></div>' +
    '<div id="swList">' + listHtml(s) + '</div></section>';
}

SP.registerTab({ id: 'swimmers', label: function () { return t('sp.swimmers.title'); }, order: 10, needsMeet: true, render: viewSwimmers });

SP.inp.swQ = function (v) {
  ui.swQ = v;
  var s = SP.curSession(), box = SP.$('#swList'); if (s && box) box.innerHTML = listHtml(s);
};
SP.act.clubOpen = function (el) { var k = el.dataset.club; ui.swOpen[k] = !ui.swOpen[k]; SP.renderView(); };
SP.act.pal = function (el) { ui.pal = ui.pal === el.dataset.k ? null : el.dataset.k; SP.renderView(); };
function findClub(key) { return collect(SP.curSession()).filter(function (c) { return c.key === key; })[0] || null; }
function findSwimmer(sk) {
  var cs = collect(SP.curSession());
  for (var i = 0; i < cs.length; i++) for (var j = 0; j < cs[i].swimmers.length; j++) if (cs[i].swimmers[j].sk === sk) return cs[i].swimmers[j];
  return null;
}
SP.act.setColor = function (el) {
  var k = el.dataset.k, c = el.dataset.c || null;
  if (k.indexOf('c:') === 0) { var cl = findClub(k.slice(2)); if (cl) F.setClubColor(cl.raw, c); }
  else { var s = findSwimmer(k.slice(2)); if (s) F.setSwimmerColor(s.e, c); }
  ui.pal = null; SP.renderView();
};
SP.chg.clubOn = function (t) {
  var c = findClub(t.dataset.club); if (!c) return;
  /* også svømmere i klubbens andre afsnit (samme klub) nulstilles, så hele klubben følger afkrydsningen */
  var all = [], m = SP.curMeet();
  m.sessions.forEach(function (ss) { ss.events.forEach(function (ev) { ev.entries.forEach(function (e) { if (F.clubKey(e.club) === c.key) all.push(e); }); }); });
  F.setClub(c.raw, t.checked, all);
  SP.renderView();
};
SP.chg.swOn = function (t) {
  var s = findSwimmer(t.dataset.sk); if (!s) return;
  F.setSwimmer(s.e, t.checked);
  SP.renderView();
};
})();
