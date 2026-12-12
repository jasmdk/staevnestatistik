/* SPFocus: fokus på klubber og svømmere ("highlighter"). Gemmes som bruger-dokumenter pr. stævne:
     fc:<klub>  felter color, on        (hele klubben)
     fs:<navn|klub> felter color, on, off  (enkelt svømmer; off=true fravælger selv om klubben er valgt, on=true vælger selv om klubben ikke er)
   Svømmer-identitet = SSStartlist.swimmerKey(entry) = "navn|klub" (små bogstaver). Farven på svømmeren slår klubbens farve.
   Andre faner bruger focusOf(entry) -> {on,color} og hl(entry) -> CSS-klasse(r) til at markere en svømmer med highlighter. */
(function (root) {
'use strict';

var COLORS = ['yellow', 'pink', 'green', 'orange', 'blue', 'violet'];
/* farvenavne slås op i ordbogen (lang-views.js) ved brug */
function t(key) { var I = root.SSI18n; return I ? I.t(key) : key; }
var COLOR_NAMES = {
  get yellow() { return t('sp.focus.color.yellow'); }, get pink() { return t('sp.focus.color.pink'); }, get green() { return t('sp.focus.color.green'); },
  get orange() { return t('sp.focus.color.orange'); }, get blue() { return t('sp.focus.color.blue'); }, get violet() { return t('sp.focus.color.violet'); }
};
var DEFAULT_COLOR = 'yellow';

function norm(s) { return String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim(); }
function validColor(c) { return COLORS.indexOf(c) !== -1 ? c : null; }

function create(opts) {
  var docs = opts.docs, meetId = opts.meetId, D = root.SPDocs;
  var SL = root.SSStartlist;

  function clubKey(club) { return norm(club); }
  function swimKey(e) { return SL.swimmerKey(e); }
  function cid(club) { return D.docId('fc', clubKey(club)); }
  function sid(e) { return D.docId('fs', swimKey(e)); }

  function clubState(club) {
    var mid = meetId(); if (!mid) return { on: false, color: null };
    var v = docs.get(mid, cid(club));
    return { on: v.on === true, color: validColor(v.color) };
  }
  function swimState(e) {
    var mid = meetId(); if (!mid) return { on: false, off: false, color: null };
    var v = docs.get(mid, sid(e));
    return { on: v.on === true, off: v.off === true, color: validColor(v.color) };
  }
  /* {on, color} for en deltager (eller et hold). color er altid en gyldig farve, også når on=false. */
  function focusOf(e) {
    var c = clubState(e && e.club), s = swimState(e);
    var on = s.off ? false : (s.on ? true : c.on);
    return { on: on, color: s.color || c.color || DEFAULT_COLOR, own: !!s.color };
  }
  function isFocused(e) { return focusOf(e).on; }
  /* CSS-klasse(r) til highlighter-markering ('' når svømmeren ikke er valgt) */
  function hl(e) { var f = focusOf(e); return f.on ? 'hl hl-' + f.color : ''; }
  /* inline-stil-alternativ (bruger CSS-variablerne --hl-<farve>) */
  function hlStyle(e) { var f = focusOf(e); return f.on ? 'background:var(--hl-' + f.color + ');color:var(--hl-ink)' : ''; }

  function setClub(club, on, swimmers) {
    var mid = meetId(); if (!mid) return;
    docs.set(mid, cid(club), 'on', !!on);
    /* individuelle fravalg/tilvalg i klubben nulstilles, så hele klubben følger afkrydsningen */
    (swimmers || []).forEach(function (e) {
      var s = swimState(e), id = sid(e);
      if (s.on || s.off) docs.setMany(mid, id, { on: null, off: null });
    });
  }
  function setClubColor(club, color) { var mid = meetId(); if (mid) docs.set(mid, cid(club), 'color', validColor(color)); }
  function setSwimmer(e, on) {
    var mid = meetId(); if (!mid) return;
    var c = clubState(e.club).on;
    /* hvis valget allerede svarer til klubbens, fjernes den individuelle markering */
    if (!!on === c) docs.setMany(mid, sid(e), { on: null, off: null });
    else docs.setMany(mid, sid(e), on ? { on: true, off: false } : { on: false, off: true });
  }
  function setSwimmerColor(e, color) { var mid = meetId(); if (mid) docs.set(mid, sid(e), 'color', validColor(color)); }

  return { COLORS: COLORS, COLOR_NAMES: COLOR_NAMES, DEFAULT_COLOR: DEFAULT_COLOR, clubKey: clubKey, swimKey: swimKey, clubDocId: cid, swimDocId: sid,
           clubState: clubState, swimState: swimState, focusOf: focusOf, isFocused: isFocused, hl: hl, hlStyle: hlStyle,
           setClub: setClub, setClubColor: setClubColor, setSwimmer: setSwimmer, setSwimmerColor: setSwimmerColor };
}

root.SPFocus = { create: create, COLORS: COLORS, COLOR_NAMES: COLOR_NAMES };
})(typeof window !== 'undefined' ? window : this);
