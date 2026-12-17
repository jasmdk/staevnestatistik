/* SSEntryList: deltagerliste ("Deltagerliste") og tidsplan ("Tidsplan") fra svømmetider.dk (Swimify-PDF-tekst) -> løb og tilmeldte, samt
 * afsnit af slagsen "entries" (ingen heat, baner eller starttider pr. svømmer). Rene funktioner, ingen DOM. Delt mellem apps.
 *
 * - parseEntryList(text) -> { meetName, venue, poolLength, dates:{text,start,end}, events:[{number,distance,legs,stroke,gender,relay,label,entries}] }
 * - parseSchedule(text)  -> { meetName, dates, sessions:[{name,dayName,dateIso,end,events:[{number,label,start,heats,round}]}], pauses:[{start,minutes,session}] }
 * - importEntries / applySchedule: opretter/opdaterer afsnit { kind:'entries' } i et stævne (ét pr. tidsplan-afsnit + evt. "Deltagerliste" til resten)
 * - reconcile(meet): fjerner løb fra entries-afsnit, når en rigtig startliste har samme løbsnummer (opgraderingen)
 * Et entries-afsnit har samme form som andre afsnit, men entries har heat:null og lane:null; et løb kan have ev.start ("HH:MM"). */
(function () {
'use strict';

var ENTRY_NAME = 'Deltagerliste';
var TIME_RE = /^(?:\d{1,2}:\d\d\.\d\d|\d{1,2}\.\d\d)$/;
var DAYS = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];

function P() { return window.SSParser; }
function SL() { return window.SSStartlist; }
function uid() { return window.SSUtil && window.SSUtil.uid ? window.SSUtil.uid() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function clone(o) { return JSON.parse(JSON.stringify(o)); }
function clean(line) { return String(line).replace(/\s+/g, ' ').trim(); }
function isNoise(line) { return !line || /^=+\s*PAGE\s*=+$/i.test(line) || /Datahandling\s*:/i.test(line) || /Licens til\s*:/i.test(line); }
function evLabel(e) {
  var d = e.legs > 1 ? e.legs + 'x' + Math.round(e.distance / e.legs) + 'm' : (e.distance || 0) + 'm';
  return d + ' ' + e.stroke + ' ' + e.gender;
}
function headerInfo(res, line) {
  var pm = line.match(/Placering\s*:\s*(.*)$/i);
  if (pm) res.venue = pm[1].trim();
  var dm = line.match(/St[æa]vne\s*dato\s*:\s*(.*)$/i);
  if (dm) {
    var txt = dm[1].trim(), parts = txt.split(/\s+to\s+/i);
    res.dates = { text: txt, start: P().isoFromText(parts[0]), end: P().isoFromText(parts[1] || parts[0]) };
  }
  if (!res.poolLength) { var pl = line.match(/(?:^|\s)(25|50)\s?m(?:\s|$)/i); if (pl) res.poolLength = parseInt(pl[1], 10); }
  if (!res.meetName && !pm && !dm && !/^Svømmeh/i.test(line)) res.meetName = line;
}

/* "<placering> <navn> <født> <klub> <NAT> [tid] [status]" -> række eller null.  NAT er tre store bogstaver; hvis flere kan være det (klubnavn som "Team ABC"), vinder det
   der efterfølges af en tid, ellers det sidste ord. */
function parseRow(line) {
  var m = /^(\d+)\s+(.+?)\s+((?:19|20)\d\d)\s+(.+)$/.exec(line);
  if (!m) return null;
  var tk = m[4].split(' '), cand = [], i;
  for (i = 1; i < tk.length; i++) if (/^[A-Z]{3}$/.test(tk[i])) cand.push(i);
  if (!cand.length) return null;
  var at = -1;
  for (i = cand.length - 1; i >= 0; i--) if (TIME_RE.test(tk[cand[i] + 1] || '')) { at = cand[i]; break; }
  if (at < 0 && cand[cand.length - 1] === tk.length - 1) {
    at = cand[cand.length - 1];
    if (cand.length > 1 && cand[cand.length - 2] === at - 1) at = cand[cand.length - 2];   /* "NAT STATUS" uden tid */
  }
  if (at < 0) at = cand[0];
  var rest = tk.slice(at + 1), time = '';
  if (rest.length && TIME_RE.test(rest[0])) time = rest.shift();
  return { rank: parseInt(m[1], 10), name: m[2], birthYear: parseInt(m[3], 10), club: tk.slice(0, at).join(' '), nat: tk[at], entryTime: time, status: rest.join(' ') };
}

function parseEntryList(text) {
  var lines = String(text || '').replace(/\r/g, '').split('\n');
  var res = { meetName: '', venue: '', poolLength: null, dates: { text: '', start: '', end: '' }, events: [] };
  var byNum = {}, cur = null, last = null, inTable = false, seen = false;
  for (var i = 0; i < lines.length; i++) {
    var line = clean(lines[i]);
    if (isNoise(line) || /^Deltagerliste$/i.test(line)) continue;
    var hm = /^(\d+)\s+(.+)$/.exec(line), lab = hm ? P().parseEventLabel(hm[2]) : null;
    if (lab) {
      seen = true; inTable = false; last = null;
      var num = parseInt(hm[1], 10), ev = byNum[num];
      if (!ev) {
        ev = byNum[num] = { number: num, distance: lab.distance, legs: lab.legs, stroke: lab.stroke, gender: lab.gender, relay: lab.relay, label: '', entries: [] };
        ev.label = evLabel(ev);
        res.events.push(ev);
      }
      cur = ev;
      continue;
    }
    if (!seen) { headerInfo(res, line); continue; }
    if (/^#\s*Navn\b/i.test(line)) { inTable = !!cur; last = null; continue; }
    if (!inTable && /^(?:[A-ZÆØÅ]{1,4})\s+\d/.test(line)) continue;           /* rekordlinjer: "DR 51.73 ..." – kommer før kolonneoverskriften */
    if (!cur) continue;
    var row = parseRow(line);
    if (row) { inTable = true; cur.entries.push(row); last = row; continue; }
    /* ombrudt navn: en enkelt linje uden tal lige efter en række hører til rækken */
    if (inTable && last && !/\d/.test(line) && line.length <= 60) { (last._cont = last._cont || []).push(line); }
  }
  /* ombrud: er "klub + linjen" en klub, der ses andre steder, er det klubnavnet der er brudt; ellers navnet */
  var clubs = {};
  res.events.forEach(function (e) { e.entries.forEach(function (x) { if (!x._cont && x.club) clubs[x.club] = 1; }); });
  res.events.forEach(function (e) {
    e.entries.forEach(function (x) {
      if (x._cont) {
        x._cont.forEach(function (c) {
          if (clubs[x.club + ' ' + c]) x.club = x.club + ' ' + c; else x.name = x.name + ' ' + c;
        });
        delete x._cont;
      }
    });
  });
  res.events.sort(function (a, b) { return a.number - b.number; });
  res.date = res.dates.start;
  return res;
}

/* ---------------- tidsplan ---------------- */
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function weekdayDate(dayName, startIso, endIso) {
  var wd = DAYS.indexOf(String(dayName || '').toLowerCase());
  if (wd < 0 || !/^\d{4}-\d\d-\d\d$/.test(startIso || '')) return '';
  var p = startIso.split('-'), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])), end = /^\d{4}-\d\d-\d\d$/.test(endIso || '') ? endIso : startIso;
  for (var n = 0; n < 14; n++) {
    var iso = d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
    if (iso > end) break;
    if (d.getUTCDay() === wd) return iso;
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return '';
}
function parseSchedule(text) {
  var lines = String(text || '').replace(/\r/g, '').split('\n').map(clean).filter(function (l) { return l; });
  var res = { meetName: '', venue: '', poolLength: null, dates: { text: '', start: '', end: '' }, sessions: [], pauses: [] };
  var cur = null;
  function colHead(l) { return /^Start\s+Varighed\b/i.test(l || ''); }
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    if (isNoise(line) || /^(?:Vejledende\s+)?Tidsplan$/i.test(line)) continue;
    if (colHead(line)) continue;
    if (colHead(lines[i + 1]) && !/^\d/.test(line)) {
      var dn = /^(mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag)\b/i.exec(line);
      cur = { name: line, dayName: dn ? dn[1].toLowerCase() : '', dateIso: '', end: '', events: [] };
      res.sessions.push(cur);
      continue;
    }
    var end = /^Afsnit\s+færdig\s*:\s*(\d{1,2})[:.](\d\d)/i.exec(line);
    if (end) { if (cur) cur.end = pad2(+end[1]) + ':' + end[2]; continue; }
    var pm = /^(\d{1,2}):(\d\d)\s+(\d+)\s*min\b.*\bPause\b/i.exec(line);
    if (pm) { res.pauses.push({ start: pad2(+pm[1]) + ':' + pm[2], minutes: +pm[3], session: cur ? res.sessions.indexOf(cur) : -1 }); continue; }
    var rm = /^(\d{1,2}):(\d\d)\s+(\d+)\s+(.+)$/.exec(line), lab = rm ? P().parseEventLabel(rm[4]) : null;
    if (lab) {
      if (!cur) { cur = { name: '', dayName: '', dateIso: '', end: '', events: [] }; res.sessions.push(cur); }
      var tm = /^(.*?)\s*(\d+)\s*$/.exec(lab.tail);
      var ev = { number: parseInt(rm[3], 10), distance: lab.distance, legs: lab.legs, stroke: lab.stroke, gender: lab.gender, relay: lab.relay,
                 start: pad2(+rm[1]) + ':' + rm[2], heats: tm ? parseInt(tm[2], 10) : 1, round: tm ? tm[1].trim() : lab.tail.trim() };
      ev.label = evLabel(ev);
      cur.events.push(ev);
      continue;
    }
    if (!res.sessions.length) headerInfo(res, line);
  }
  res.sessions = res.sessions.filter(function (s) { return s.events.length; });
  res.sessions.forEach(function (s, i) { if (!s.name) s.name = 'Session ' + (i + 1); });
  return res;
}
function scheduleOk(sc) { return !!(sc && sc.sessions && sc.sessions.length); }
/* datoer på tidsplan-afsnit: ugedag -> dato i stævnets periode, ellers stævnets første dag */
function resolveDates(sc, startIso, endIso) {
  sc.sessions.forEach(function (s) { s.dateIso = s.dateIso || weekdayDate(s.dayName, startIso, endIso) || startIso || ''; });
  return sc;
}

/* ---------------- afsnit ---------------- */
function isEntries(s) { return !!s && s.kind === 'entries'; }
function entriesSessions(meet) { return ((meet && meet.sessions) || []).filter(isEntries); }
function eventOf(e, id, extra) {
  var o = { id: id || uid(), number: e.number, distance: e.distance, legs: e.legs, stroke: e.stroke, gender: e.gender, relay: e.relay,
            heats: e.heats || 0, lanes: [], heatTimes: {},
            entries: (e.entries || []).map(function (x) { return { heat: null, lane: null, name: x.name, birthYear: x.birthYear == null ? null : x.birthYear, club: x.club || '', entryTime: x.entryTime || '' }; }) };
  if (extra) { if (extra.start) o.start = extra.start; if (extra.round) { var nr = P().normRound(extra.round); if (nr) o.round = nr; o.roundLabel = extra.round; } if (extra.heats) o.heats = extra.heats; }
  return o;
}
/* pool -> grupper efter tidsplanen; løb uden for tidsplanen havner i "Deltagerliste" */
function distribute(pool, sc, startIso, endIso) {
  var by = {}, used = {}, groups = [];
  pool.forEach(function (e) { by[e.number] = e; });
  if (scheduleOk(sc)) {
    resolveDates(sc, startIso, endIso);
    sc.sessions.forEach(function (s) {
      var evs = [];
      s.events.forEach(function (se) {
        var e = by[se.number];
        if (!e || used[se.number]) return;
        used[se.number] = 1;
        evs.push({ e: e, extra: { start: se.start, heats: se.heats, round: se.round } });
      });
      if (evs.length) groups.push({ name: s.name, dayName: s.dayName, dateIso: s.dateIso, end: s.end, scheduled: true, events: evs });
    });
  }
  var rest = pool.filter(function (e) { return !used[e.number]; }).map(function (e) { return { e: e, extra: null }; });
  if (rest.length) groups.push({ name: ENTRY_NAME, dayName: '', dateIso: startIso || '', end: '', scheduled: false, events: rest });
  return groups;
}
function poolOf(sessions) {
  var out = [];
  sessions.forEach(function (s) { (s.events || []).forEach(function (e) { out.push(e); }); });
  return out;
}
/* det nuværende layout som en tidsplan (til opdatering af deltagerlisten uden ny tidsplan) */
function storedSchedule(meet) {
  var sc = { sessions: [] };
  entriesSessions(meet).forEach(function (s) {
    if (!s.schedFile) return;
    sc.sessions.push({ name: s.name, dayName: s.dayName || '', dateIso: s.dateIso || '', end: s.end || '',
                       events: (s.events || []).map(function (e) { return { number: e.number, start: e.start || '', heats: e.heats || 1, round: e.round || '' }; }) });
  });
  return sc;
}
/* Erstatter meetets entries-afsnit med nye ud fra pool (løb med entries) og tidsplan. o: { sourceFile, scheduleFile, dateText, startIso, endIso }.
   Genbruger afsnits-id (efter navn) og løbs-id (efter nummer). Fjernede afsnit lægges i meet._purge. Kører til sidst reconcile. */
function commit(meet, pool, sc, o) {
  var old = entriesSessions(meet), oldEv = {}, oldSess = {};
  old.forEach(function (s) { oldSess[s.name] = s; (s.events || []).forEach(function (e) { oldEv[e.number] = e; }); });
  var groups = distribute(pool, sc, o.startIso, o.endIso), fresh = [];
  var others = (meet.sessions || []).filter(function (s) { return !isEntries(s); });
  var order = others.reduce(function (m, s) { return Math.max(m, s.order || 0); }, 0);
  groups.forEach(function (g) {
    var os = oldSess[g.name], evs = g.events.map(function (x) { return eventOf(x.e, oldEv[x.e.number] && oldEv[x.e.number].id, x.extra); });
    var s = { id: os ? os.id : uid(), name: g.name, kind: 'entries', date: o.dateText || '', order: ++order, currentEventId: evs.length ? evs[0].id : null,
              importedFrom: 'pdf', laneNumbers: [], events: evs };
    if (g.dateIso) s.dateIso = g.dateIso;
    if (g.dayName) s.dayName = g.dayName;
    if (g.end) s.end = g.end;
    if (o.sourceFile) s.sourceFile = o.sourceFile;
    if (g.scheduled && o.scheduleFile) s.schedFile = o.scheduleFile;
    fresh.push(s);
  });
  var keep = {}; fresh.forEach(function (s) { keep[s.id] = 1; });
  old.forEach(function (s) { if (!keep[s.id]) purge(meet, s.id); });
  meet.sessions = others.concat(fresh);
  var rec = reconcile(meet);
  return { sessions: fresh, removedByStartlist: rec };
}
function purge(meet, sid) {
  meet._purge = meet._purge || { sessions: [], records: [] };
  if (!meet._purge.sessions) meet._purge.sessions = [];
  if (meet._purge.sessions.indexOf(sid) === -1) meet._purge.sessions.push(sid);
}
/* Deltagerliste (parseEntryList) ind i stævnet. sc: tidsplan (parseSchedule) eller null (så bruges den eksisterende opdeling).
   Returnerer { changes (diffSession-resultat gammelt->nyt), sessions, removedByStartlist } */
function importEntries(meet, parsed, sc, o) {
  o = o || {};
  var oldPool = clone(poolOf(entriesSessions(meet)));
  var useSc = scheduleOk(sc) ? sc : storedSchedule(meet);
  var start = parsed.dates.start || (sc && sc.dates && sc.dates.start) || '', end = parsed.dates.end || (sc && sc.dates && sc.dates.end) || start;
  var res = commit(meet, parsed.events, useSc, { sourceFile: o.sourceFile, scheduleFile: scheduleOk(sc) ? o.scheduleFile : keepSchedFile(meet), dateText: parsed.dates.text, startIso: start, endIso: end });
  res.changes = SL().diffSession({ events: oldPool }, { events: toParsed(parsed).events }, o.focusKeys);
  res.hadOld = oldPool.length > 0;
  return res;
}
function keepSchedFile(meet) { var s = entriesSessions(meet).filter(function (x) { return x.schedFile; })[0]; return s ? s.schedFile : null; }
/* Ny tidsplan på stævnets eksisterende entries-afsnit (null hvis der ingen er: en tidsplan alene importeres ikke) */
function applySchedule(meet, sc, o) {
  o = o || {};
  var old = entriesSessions(meet);
  if (!old.length || !scheduleOk(sc)) return null;
  var pool = clone(poolOf(old)), first = old[0];
  var start = (sc.dates && sc.dates.start) || first.dateIso || '', end = (sc.dates && sc.dates.end) || start;
  var res = commit(meet, pool, sc, { sourceFile: first.sourceFile, scheduleFile: o.scheduleFile, dateText: first.date, startIso: start, endIso: end });
  return res;
}
/* Løb i entries-afsnit, der nu findes i en startliste, fjernes (efter løbsnummer); tomme afsnit fjernes. Returnerer { events, sessions } = antal fjernet. */
function reconcile(meet) {
  var nums = {}, removedEv = 0, removedSess = 0;
  /* nøgle = løbsnummer + runde: en finale i aftenens deltagerliste forsvinder ikke, fordi formiddagens indledende heats er læst ind */
  function rk(e) { return e.number + '|' + P().roundKey(e, meet); }
  (meet.sessions || []).forEach(function (s) { if (!isEntries(s)) (s.events || []).forEach(function (e) { nums[rk(e)] = 1; }); });
  var keep = [];
  (meet.sessions || []).forEach(function (s) {
    if (!isEntries(s)) { keep.push(s); return; }
    var before = (s.events || []).length;
    s.events = (s.events || []).filter(function (e) { return !nums[rk(e)]; });
    removedEv += before - s.events.length;
    if (!s.events.length) { removedSess++; purge(meet, s.id); return; }
    var ids = {}; s.events.forEach(function (e) { ids[e.id] = 1; });
    if (!s.currentEventId || !ids[s.currentEventId]) s.currentEventId = s.events[0].id;
    keep.push(s);
  });
  meet.sessions = keep;
  return { events: removedEv, sessions: removedSess };
}
/* diffSession-agtigt "parsed" til rapportvisning */
function toParsed(parsed) {
  return { meetName: parsed.meetName, venue: parsed.venue, poolLength: parsed.poolLength, dateText: parsed.dates.text, date: parsed.dates.start, laneNumbers: [],
           events: parsed.events.map(function (e) { return eventOf(e, null, null); }) };
}
/* Forventet starttid (minutter siden midnat) for et løb i et entries-afsnit, eller null */
function eventStart(ev) {
  var m = /^(\d{1,2}):(\d\d)$/.exec(ev && ev.start || '');
  return m ? +m[1] * 60 + +m[2] : null;
}

window.SSEntryList = { ENTRY_NAME: ENTRY_NAME, parseEntryList: parseEntryList, parseSchedule: parseSchedule, scheduleOk: scheduleOk, weekdayDate: weekdayDate,
  isEntries: isEntries, entriesSessions: entriesSessions, importEntries: importEntries, applySchedule: applySchedule, reconcile: reconcile,
  storedSchedule: storedSchedule, toParsed: toParsed, eventStart: eventStart, evLabel: evLabel };
})();
