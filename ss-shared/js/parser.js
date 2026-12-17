/* SSParser: Swimify/svømmetider startliste-tekst -> løb, heats og baner (ren funktion, ingen DOM). Delt mellem apps. */
(function () {
'use strict';

var MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, maj: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, nov: 11, dec: 12 };
/* Første dato i fx "6. dec  2026 to 6. dec  2026" eller "06-12-2026" -> "2026-12-06" ('' hvis ikke aflæselig) */
function isoFromText(t) {
  t = String(t || '');
  function iso(y, m, d) { return m >= 1 && m <= 12 && d >= 1 && d <= 31 ? y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d : ''; }
  var a = t.match(/(\d{1,2})\.?\s+([a-zæøå]{3,})\.?,?\s+(\d{4})/i);
  if (a && MONTHS[a[2].slice(0, 3).toLowerCase()]) return iso(a[3], MONTHS[a[2].slice(0, 3).toLowerCase()], +a[1]);
  var b = t.match(/(\d{1,2})[-./](\d{1,2})[-./](\d{4})/);
  if (b) return iso(b[3], +b[2], +b[1]);
  var c = t.match(/(\d{4})-(\d\d)-(\d\d)/);
  return c ? iso(c[1], +c[2], +c[3]) : '';
}

/* Alle datoer i teksten (fx "17. dec 2026 to 20. dec 2026") -> ["2026-12-17", "2026-12-20"] */
function isoDatesFromText(t) {
  var out = [], re = /(\d{1,2})\.?\s+([a-zæøå]{3,})\.?,?\s+(\d{4})|(\d{1,2})[-.\/](\d{1,2})[-.\/](\d{4})/gi, m;
  while ((m = re.exec(String(t || '')))) { var iso = isoFromText(m[0]); if (iso) out.push(iso); }
  return out;
}
var WEEKDAYS = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
/* Første dato i [startIso, endIso] der falder på ugedagen wd (0 = søndag), '' hvis ingen */
function weekdayIso(wd, startIso, endIso) {
  if (wd < 0 || !/^\d{4}-\d\d-\d\d$/.test(startIso || '')) return '';
  var p = startIso.split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])), end = endIso || startIso;
  for (var n = 0; n < 31; n++) {
    var iso = d.toISOString().slice(0, 10);
    if (iso > end) break;
    if (d.getUTCDay() === wd) return iso;
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return '';
}
/* Ugedag nævnt i en tekst (fx filnavnet "Startliste afsnit 4 - fredag morgen") -> 0..6, ellers -1 */
function weekdayIn(label) {
  var s = String(label || '').toLowerCase().replace(/lordag/g, 'lørdag').replace(/sondag/g, 'søndag');
  for (var i = 0; i < WEEKDAYS.length; i++) if (new RegExp('(^|[^a-zæøå])' + WEEKDAYS[i] + '(?![a-zæøå])').test(s)) return i;
  return -1;
}
/* Flerdagsstævne: startlistens hoved viser kun stævnets datoer, så afsnittets dag læses af ugedagen i navnet.
   Sætter parsed.date til den dag (og parsed.dateFromLabel = true). Uændret hvis stævnet er én dag eller navnet ingen ugedag har. */
function dateFromLabel(parsed, label) {
  if (!parsed) return parsed;
  var ds = isoDatesFromText(parsed.dateText), start = ds[0] || parsed.date, end = ds[ds.length - 1] || start;
  if (!start || !end || end <= start) return parsed;
  var iso = weekdayIso(weekdayIn(label), start, end);
  if (iso) { parsed.date = iso; parsed.dateFromLabel = true; }
  return parsed;
}

function normGender(w) {
  w = String(w || '').toLowerCase();
  if (w === 'damer' || w === 'piger') return 'Damer';
  if (w === 'herrer' || w === 'drenge') return 'Herrer';
  return 'Mix';
}
/* "100m Medley Herrer ..." / "4x50m Frisvømning Damer Final 1 (2)" -> { legs, leg, distance, stroke, gender, relay, tail } (null hvis det ikke ligner).
   Samme læsning som startlisternes "Løb n, ..."-overskrifter, så et løb får samme disciplin/køn/stafet uanset kilde. */
function parseEventLabel(rest) {
  var dm = String(rest || '').match(/^(?:(\d+)\s*[xX]\s*)?(\d+)\s*m\s+(.+?)\s+(Damer|Herrer|Mixed|Mix|Drenge|Piger)\b\s*(.*)$/i);
  if (!dm) return null;
  var legs = dm[1] ? parseInt(dm[1], 10) : 1, leg = parseInt(dm[2], 10);
  return { legs: legs, leg: leg, distance: leg * legs, stroke: dm[3].trim(), gender: normGender(dm[4]), relay: legs > 1, tail: dm[5] || '' };
}

/* ---- runder (indledende / semifinale / finale ...) ----
   normRound(tekst eller kode) -> 'prelim' | 'semi' | 'finalA' | 'finalB' | 'final' | 'swimoff' | '' (ukendt).
   Tekst som den står i heat-overskriften ("Indledende heat", "Finale A", "A-finale", "Final", "Langsomste heat" ...) eller en allerede normaliseret kode. */
var ROUND_CODES = { prelim: 1, semi: 1, finalA: 1, finalB: 1, final: 1, swimoff: 1 };
function normRound(text) {
  var s = String(text == null ? '' : text).trim();
  if (!s) return '';
  if (ROUND_CODES[s]) return s;
  s = s.toLowerCase();
  if (/omsv[øo]mning|swim-?off/.test(s)) return 'swimoff';
  if (/semi/.test(s)) return 'semi';
  if (/indledende|forsøg|prelim|kvalifik/.test(s) && !/fin/.test(s)) return 'prelim';
  if (/\bb[-\s]?fin|fin\w*[-\s]+b\b/.test(s)) return 'finalB';
  if (/\ba[-\s]?fin|fin\w*[-\s]+a\b/.test(s)) return 'finalA';
  if (/fin/.test(s) || /langsomste|hurtigste|slowest|fastest/.test(s)) return 'final';
  return '';
}
/* "Indledende heat 2 (6)" -> { text:'Indledende heat', heat:2, declared:6 };  "Finale A 1 (1)" -> text 'Finale A' */
function splitRoundText(tail) {
  var t = String(tail || '').replace(/\s+/g, ' ').trim(), heat = null, declared = null;
  var m = t.match(/(\d+)\s*\(\s*(\d+)\s*\)/);
  if (m) { heat = parseInt(m[1], 10); declared = parseInt(m[2], 10); t = t.replace(m[0], ' '); }
  else { var h = t.match(/\s(\d+)\s*$/); if (h) { heat = parseInt(h[1], 10); t = t.slice(0, h.index); } }
  t = t.replace(/^[\s,.:\-–]+|[\s,.:\-–]+$/g, '').replace(/\s+/g, ' ');
  return { text: t, heat: heat, declared: declared };
}
/* findes samme løbsnummer i en tidligere runde (indledende/semifinale) et sted i stævnet (startlister, deltagerliste/tidsplan)? */
function hasEarlierRound(meet, number) {
  return ((meet && meet.sessions) || []).some(function (s) {
    return (s.events || []).some(function (e) { var r = normRound(e.round); return e.number === number && (r === 'prelim' || r === 'semi'); });
  });
}
/* Runde-del af en raceplans-nøgle: '' = grundnøglen (indledende, ukendt og tidsfinale = samme runde som i dag), ellers 'semi' | 'final' | 'finalB' | 'swimoff'.
   Almindelig "Finale" får egen nøgle kun når stævnet har en indledende runde/semifinale for samme løbsnummer; ellers er det en tidsfinale (fx 800/1500 m
   formiddag + aften), som deler plan. */
function roundKey(ev, meet) {
  var r = normRound(ev && ev.round);
  if (r === 'semi' || r === 'swimoff' || r === 'finalB') return r;
  if (r === 'finalA') return 'final';
  if (r === 'final') return hasEarlierRound(meet, ev.number) ? 'final' : '';
  return '';
}

function parseSwimifyText(text) {
  var lines = String(text || '').replace(/\r/g, '').split('\n');
  var res = { meetName: '', venue: '', poolLength: null, dateText: '', date: '', laneNumbers: [], events: [] };
  var byNum = {};
  var cur = null, curHeat = 1, inTable = false, maxLane = 0, seenEvent = false, allLanes = {}, pendingRound = null;

  function normGender(w) {
    w = String(w || '').toLowerCase();
    if (w === 'damer' || w === 'piger') return 'Damer';
    if (w === 'herrer' || w === 'drenge') return 'Herrer';
    return 'Mix';
  }

  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].replace(/\s+/g, ' ').trim();
    if (!line) continue;
    if (/^=+\s*PAGE\s*=+$/i.test(line)) continue;

    /* runde-linjen kan stå FØR "Løb n"-linjen (pdf-rækkefølge): "Indledende heat 1 (6)" */
    var rl = line.match(/^([A-Za-zÆØÅæøå][A-Za-zÆØÅæøå\- ]*?)\s+(\d+)\s*\(\s*(\d+)\s*\)$/);
    if (rl && normRound(rl[1])) { pendingRound = { text: rl[1].trim(), heat: parseInt(rl[2], 10), declared: parseInt(rl[3], 10) }; continue; }

    // ---- event / heat header ----
    var hm = line.match(/^L[øo]b\s+(\d+)\s*[,.:]?\s*(.*)$/i);
    if (hm) {
      seenEvent = true;
      var num = parseInt(hm[1], 10);
      var rest = hm[2];
      var dm = rest.match(/^(?:(\d+)\s*[xX]\s*)?(\d+)\s*m\s+(.+?)\s+(Damer|Herrer|Mixed|Mix|Drenge|Piger)\b\s*(.*)$/i);
      var legs = 1, leg = 0, stroke = '', gender = 'Mix', tail = '';
      if (dm) {
        legs = dm[1] ? parseInt(dm[1], 10) : 1;
        leg = parseInt(dm[2], 10);
        stroke = dm[3].trim();
        gender = normGender(dm[4]);
        tail = dm[5] || '';
      } else {
        var dm2 = rest.match(/^(?:(\d+)\s*[xX]\s*)?(\d+)\s*m\s+(.+?)(?:\s+(?:Final|Heat|Afd)\b.*)?$/i);
        if (!dm2) { cur = null; inTable = false; continue; }
        legs = dm2[1] ? parseInt(dm2[1], 10) : 1;
        leg = parseInt(dm2[2], 10);
        stroke = dm2[3].trim();
        tail = rest.slice(rest.indexOf(dm2[3]) + dm2[3].length);
      }
      var rs = splitRoundText(tail);
      if (!rs.text && pendingRound) { rs = pendingRound; }
      pendingRound = null;
      var hh = tail.match(/(\d+)\s*\(\s*(\d+)\s*\)/) || (rs.heat != null && rs.declared != null ? [0, rs.heat, rs.declared] : null);
      var declared = 1;
      curHeat = 1;
      if (hh) { curHeat = parseInt(hh[1], 10); declared = parseInt(hh[2], 10); }
      else {
        var h1 = tail.match(/(?:Final|Heat|Afd\.?)\s+(\d+)/i);
        if (h1) { curHeat = parseInt(h1[1], 10); declared = curHeat; }
      }
      var ev = byNum[num];
      if (!ev) {
        ev = { number: num, distance: leg * legs, legs: legs, stroke: stroke, gender: gender,
               relay: legs > 1, heats: 1, entries: [], lanes: [], heatTimes: {} };
        if (normRound(rs.text)) { ev.round = normRound(rs.text); ev.roundLabel = rs.text; }
        byNum[num] = ev;
        res.events.push(ev);
      }
      if (!ev.round && normRound(rs.text)) { ev.round = normRound(rs.text); ev.roundLabel = rs.text; }
      ev.heats = Math.max(ev.heats, declared, curHeat);
      cur = ev;
      inTable = true;
      continue;
    }

    // ---- header block before the first event ----
    if (!seenEvent) {
      var pm = line.match(/Placering\s*:\s*(.*)$/i);
      if (pm) res.venue = pm[1].trim();
      var dmm = line.match(/St[æa]vne\s*dato\s*:\s*(.*)$/i);
      if (dmm) { res.dateText = dmm[1].trim(); res.date = isoFromText(res.dateText); }
      if (!res.poolLength) {
        var pl = line.match(/(?:^|\s)(25|50)\s?m(?:\s|$)/i);
        if (pl) res.poolLength = parseInt(pl[1], 10);
      }
      if (!res.meetName && !/^Startliste$/i.test(line) && !/Placering\s*:/i.test(line) &&
          !/St[æa]vne\s*dato/i.test(line) && !/^Svømmeh/i.test(line)) {
        res.meetName = line;
      }
      continue;
    }

    // ---- table header line ----
    if (/^Bane\b.*\bNavn\b/i.test(line)) {
      pendingRound = null;
      inTable = !!cur;
      /* planlagt starttid for heatet: "… Klub 14:47Start:Tilm" (også "14.47 Start", "9:05Start") */
      /* begge rækkefølger: "14:47Start:Tilm" og "Tilm Start: 10:00" */
      var tmh = line.match(/Start\s*:?\s*(\d{1,2})\s*[:.]\s*(\d\d)(?!\d)/i) || line.match(/(\d{1,2})\s*[:.]\s*(\d\d)\s*Start/i);
      if (cur && tmh && +tmh[1] < 24 && +tmh[2] < 60) cur.heatTimes[curHeat] = (+tmh[1] < 10 ? '0' : '') + (+tmh[1]) + ':' + tmh[2];
      continue;
    }
    if (/^Startliste$/i.test(line)) continue;

    // ---- lane lines ----
    var lm = line.match(/^(\d{1,2})(?:\s+(.*))?$/);
    if (lm) pendingRound = null;
    if (lm && inTable && cur) {
      var lane = parseInt(lm[1], 10);
      if (lane < 1 || lane > 16) continue;
      if (lane > maxLane) maxLane = lane;
      if (cur.lanes.indexOf(lane) === -1) cur.lanes.push(lane);   /* trykte baner, også tomme */
      allLanes[lane] = 1;
      var rem = (lm[2] || '').trim();
      if (!rem) continue; // empty lane
      var time = '';
      var tm = rem.match(/(?:^|\s)(\d+:\d\d\.\d\d|\d{1,2}\.\d\d)$/);
      if (tm) { time = tm[1]; rem = rem.slice(0, rem.length - tm[0].length).trim(); }
      var em = rem.match(/^(.*?)\s+((?:19|20)\d\d)(?:\s+(.*))?$/);
      if (em) {
        cur.entries.push({ heat: curHeat, lane: lane, name: em[1].trim(), birthYear: parseInt(em[2], 10), club: (em[3] || '').trim(), entryTime: time });
      } else if (rem) {
        /* Uden årgang (typisk holdkap): navn og klub skilles bagefter ud fra klubber set andre steder i listen */
        cur.entries.push({ heat: curHeat, lane: lane, name: rem, birthYear: null, club: '', entryTime: time, _raw: true });
      }
      continue;
    }

    // any other text line (e.g. "Medalje overrækkelse ...") ends the table; footers start with a digit and are ignored
    if (/^[^\d]/.test(line)) inTable = false;
  }

  /* Starter uden årgang: find klubben som længste kendte klubnavn i slutningen af linjen */
  var clubs = {};
  res.events.forEach(function (e) { e.entries.forEach(function (x) { if (!x._raw && x.club) clubs[x.club] = 1; }); });
  var clubList = Object.keys(clubs).sort(function (a, b) { return b.length - a.length; });
  res.events.forEach(function (e) {
    e.entries.forEach(function (x) {
      if (!x._raw) return;
      delete x._raw;
      for (var c = 0; c < clubList.length; c++) {
        var cl = clubList[c];
        if (x.name.length > cl.length + 1 && x.name.slice(-cl.length - 1) === ' ' + cl) {
          x.club = cl;
          x.name = x.name.slice(0, -cl.length - 1).trim();
          break;
        }
      }
    });
  });

  res.events.sort(function (a, b) { return a.number - b.number; });
  res.events.forEach(function (e) {
    e.entries.sort(function (a, b) { return a.heat - b.heat || a.lane - b.lane; });
  });
  /* Kun de baner, startlisten faktisk viser (fx 2–7 når bane 1 ikke bruges) */
  res.events.forEach(function (e) { e.lanes.sort(function (a, b) { return a - b; }); });
  res.laneNumbers = Object.keys(allLanes).map(Number).sort(function (a, b) { return a - b; });
  return res;
}

window.SSParser = { parseSwimifyText: parseSwimifyText, parseEventLabel: parseEventLabel, normRound: normRound, splitRoundText: splitRoundText, roundKey: roundKey, hasEarlierRound: hasEarlierRound, isoFromText: isoFromText, normGender: normGender, dateFromLabel: dateFromLabel, weekdayIn: weekdayIn, weekdayIso: weekdayIso, isoDatesFromText: isoDatesFromText };
})();
