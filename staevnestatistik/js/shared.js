/* Stævnestatistik - fælles kode for index.html og stats.html (window.SS) */
(function () {
'use strict';

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

var I18N = window.SSI18n || { getLang: function () { return 'da'; }, t: function (k) { return k; }, dict: null };
function t(k, v) { return I18N.t(k, v); }

var GROUPS = ["Start", "Fri", "Ryg", "Bryst", "Butterfly", "Medley", "Svømning", "Holdkap", "Udstyr", "Stævnereglement"];
/* Kilde: 'DQ-koder WA svømmeregler.docx' (World Aquatics + DSU Supplerende Stævnereglement aug. 2026). area = 'Område' fra dokumentet. */
var DQ_CODES = [
  {"code": "4.1.1-1", "group": "Start", "area": "", "text": "Forsinkelse af starten - inden starterens kommando", "noMeters": true},
  {"code": "4.1.3-1", "group": "Start", "area": "Fly, bryst, fri, IM", "text": "Forsinkelse af starten - indtager ikke øjeblikkeligt startstillingen efter starterens kommando", "noMeters": true},
  {"code": "4.1.3-2", "group": "Start", "area": "Fly, bryst, fri, IM", "text": "Fod ej på forkant af startskammel", "noMeters": true},
  {"code": "4.1.1-2", "group": "Start", "area": "Fly, bryst, fri, IM", "text": "Ej startspring fra skammel", "noMeters": true},
  {"code": "4.2.1", "group": "Start", "area": "Ryg + HM", "text": "Forsinkelse af starten - springer ikke øjeblikkeligt i vandet ved OD 1. lange fløjt (ryg)", "noMeters": true},
  {"code": "4.2.2", "group": "Start", "area": "Ryg + HM", "text": "Forsinkelse af starten - indtager ikke startstillingen uden unødig forsinkelse ved OD 2. lange fløjt (ryg)", "noMeters": true},
  {"code": "6.1-1", "group": "Start", "area": "Ryg + HM", "text": "Tæerne på begge fødder har ikke kontakt med el-tidspladen eller væggen", "noMeters": true},
  {"code": "6.1-2", "group": "Start", "area": "Ryg + HM", "text": "Begge hænder var ikke på rygstartgrebet", "noMeters": true},
  {"code": "6.1-3", "group": "Start", "area": "Ryg + HM", "text": "Står i skvulperenden eller tæerne er bøjet over kanten", "noMeters": true},
  {"code": "4.4", "group": "Start", "area": "", "text": "Initierer en start før startsignalet", "noMeters": true, "kw": "tyvstart falsk start for tidlig start"},
  {"code": "10.2.2-1", "group": "Start", "area": "", "text": "Startede ikke på den tildelte bane", "noMeters": true, "kw": "forkert bane"},
  {"code": "5.2", "group": "Fri", "area": "Vending/mål", "text": "Berører ikke væggen ved vending eller i mål"},
  {"code": "5.3-1", "group": "Fri", "area": "Udsvømning/vending", "text": "Hovedet brød ikke vandoverfladen ved eller før 15 m-markeringen efter start og vending"},
  {"code": "5.3-2", "group": "Fri", "area": "Svømning", "text": "Fuldt neddykket under svømningen (undtagen de første 15 m efter start eller vending)"},
  {"code": "5.4", "group": "Fri", "area": "Mål", "text": "Fuldt neddykket under svømningen (undtagen de sidste 5 m inden afslutningen, hvor svømmeren må være fuldt neddykket i forbindelse med målgang)"},
  {"code": "6.2", "group": "Ryg", "area": "Svømning", "text": "Forlod rygliggende stilling undtagen for at udføre en vending."},
  {"code": "6.3-1", "group": "Ryg", "area": "Udsvømning/vending", "text": "Hovedet brød ikke vandoverfladen ved eller før 15 m-markeringen efter start og vending"},
  {"code": "6.3-2", "group": "Ryg", "area": "Svømning", "text": "Fuldt neddykket under svømningen (undtagen de første 15 m efter start eller vending)"},
  {"code": "6.4-1", "group": "Ryg", "area": "Vending", "text": "Vendingen ikke gennemført som en fortsat bevægelse", "kw": "efb ej fortsat bevægelse"},
  {"code": "6.4-2", "group": "Ryg", "area": "Vending/mål", "text": "Berører ikke væggen ved vending eller i mål"},
  {"code": "6.4-3", "group": "Ryg", "area": "Vending", "text": "Svømning på maven"},
  {"code": "6.4-4", "group": "Ryg", "area": "Vending", "text": "Ikke rygliggende efter vending"},
  {"code": "6.5-1", "group": "Ryg", "area": "Mål", "text": "Fuldt neddykket under svømningen (undtagen de sidste 5 m inden afslutningen, hvor svømmeren må være fuldt neddykket i forbindelse med målgang)"},
  {"code": "6.5-2", "group": "Ryg", "area": "Mål", "text": "Afsluttede ikke løbet rygliggende"},
  {"code": "7.1-1", "group": "Bryst", "area": "Udsvømning/vending", "text": "Mere end ét butterflybenspark før første brystsvømningsbenspark efter start eller vending", "kw": "delfinspark"},
  {"code": "7.1-2", "group": "Bryst", "area": "Udsvømning/vending", "text": "Butterflybenspark foretaget efter første brystsvømningsbenspark efter start eller vending", "kw": "delfinspark"},
  {"code": "7.1-3", "group": "Bryst", "area": "Udsvømning/vending", "text": "Hovedet brød ikke vandoverfladen, før hænderne nåede yderste punkt under andet armtag efter start eller vending"},
  {"code": "7.2", "group": "Bryst", "area": "Svømning", "text": "Svømmerens krop er ikke brystliggende under løbet – bortset fra inden begyndelsen af første armtag efter start eller vending"},
  {"code": "7.3-1", "group": "Bryst", "area": "Svømning", "text": "Forkert svømmetagrækkefølge - ikke et armtag for hvert benspark i den rækkefølge"},
  {"code": "7.3-2", "group": "Bryst", "area": "Svømning", "text": "Bevægelser med arme er ikke samtidige"},
  {"code": "7.4-1", "group": "Bryst", "area": "Svømning", "text": "Hænderne ikke ført samlet frem fra brystet"},
  {"code": "7.4-2", "group": "Bryst", "area": "Svømning", "text": "Albuerne over vandet bortset fra sidste armtag før vendingen, under vendingen eller i mål"},
  {"code": "7.4-3", "group": "Bryst", "area": "Svømning", "text": "Hænderne ført forbi hoften (bortset fra første armtag efter start eller vending)"},
  {"code": "7.5-1", "group": "Bryst", "area": "Svømning", "text": "Hovedet bryder ikke overfladen under hvert fulde svømmetag"},
  {"code": "7.5-2", "group": "Bryst", "area": "Svømning", "text": "Benbevægelser ikke samtidige (eller skiftevis bevægelse)", "kw": "saksespark flagrespark"},
  {"code": "7.6-1", "group": "Bryst", "area": "Svømning", "text": "Fødderne er ikke drejet udad i den fremdrivende del af bensparket"},
  {"code": "7.6-2", "group": "Bryst", "area": "Svømning", "text": "Udført et nedadgående butterflybenspark (undtagen efter starten og efter vendingen som beskrevet i 7.1)", "kw": "delfinspark"},
  {"code": "7.7-1", "group": "Bryst", "area": "Vending/mål", "text": "Berøring ved mål eller vending - kun med én hånd"},
  {"code": "7.7-2", "group": "Bryst", "area": "Vending/mål", "text": "Berøring ved mål eller vending - ikke rørt samtidigt med begge hænder"},
  {"code": "7.7-3", "group": "Bryst", "area": "Vending/mål", "text": "Berøring ved mål eller vending - hænderne var ikke adskilte"},
  {"code": "8.1", "group": "Butterfly", "area": "Start/vending", "text": "Svømmerens krop er ikke brystliggende under løbet – bortset fra inden begyndelsen af første armtag efter start eller vending"},
  {"code": "8.3-1", "group": "Butterfly", "area": "Svømning", "text": "Armene ikke ført frem samtidigt over vandet"},
  {"code": "8.3-2", "group": "Butterfly", "area": "Svømning", "text": "Armene ikke ført tilbage samtidigt under vandet"},
  {"code": "8.4-1", "group": "Butterfly", "area": "Svømning", "text": "Skiftende bevægelser med ben eller fødder", "kw": "flagrespark saksespark"},
  {"code": "8.4-2", "group": "Butterfly", "area": "Svømning", "text": "Brystsvømningsbenspark under svømning", "kw": "frøspark"},
  {"code": "8.5-1", "group": "Butterfly", "area": "Vending/mål", "text": "Berøring ved mål eller vending - kun med én hånd"},
  {"code": "8.5-2", "group": "Butterfly", "area": "Vending/mål", "text": "Berøring ved mål eller vending - ikke rørt samtidigt med begge hænder"},
  {"code": "8.5-3", "group": "Butterfly", "area": "Vending/mål", "text": "Berøring ved mål eller vending - hænderne var ikke adskilte"},
  {"code": "8.6-1", "group": "Butterfly", "area": "Udsvømning/vending", "text": "Hovedet brød ikke vandoverfladen ved eller før 15 m-markeringen efter start og vending"},
  {"code": "8.6-2", "group": "Butterfly", "area": "Udsvømning/vending", "text": "Mere end ét armtræk under vand"},
  {"code": "8.6-3", "group": "Butterfly", "area": "Svømning", "text": "Fuldt neddykket under svømningen (undtagen de første 15 m efter start eller vending)"},
  {"code": "8.6-4", "group": "Butterfly", "area": "Mål", "text": "Fuldt neddykket under svømningen (undtagen de sidste 5 m inden afslutningen, hvor svømmeren må være fuldt neddykket i forbindelse med målgang)"},
  {"code": "9.1", "group": "Medley", "area": "IM", "text": "Forkert rækkefølge i svømmearterne i individuel medley", "noMeters": true},
  {"code": "9.3", "group": "Medley", "area": "Vending/løbet", "text": "Var ikke brystliggende i frisvømningsdelen inden ben- eller armtag blev påbegyndt"},
  {"code": "5.1", "group": "Medley", "area": "IM + HM", "text": "Rygsvømning, brystsvømning eller butterfly svømmet i frisvømningsdelen"},
  {"code": "9.4", "group": "Medley", "area": "Vending/mål", "text": "Hver stilart ikke afsluttet i overensstemmelse med reglerne for den pågældende stilart. (jf. 5.2 / 6.5 / 7.7 / 8.5)"},
  {"code": "9.2", "group": "Medley", "area": "HM", "text": "Forkert stilrækkefølge i holdkapmedley", "noMeters": true},
  {"code": "10.2.1", "group": "Svømning", "area": "DNF", "text": "Svømmeren gennemførte ikke hele distancen - DNF", "noMeters": true},
  {"code": "10.2.2-2", "group": "Svømning", "area": "Svømning", "text": "Forblev ikke på samme bane, som der blev startet på."},
  {"code": "10.2.3-1", "group": "Svømning", "area": "Svømning", "text": "Berører ikke væggen ved vending eller i mål"},
  {"code": "10.2.3-2", "group": "Svømning", "area": "Svømning", "text": "Foretog et afsæt eller skridt på bassinbunden"},
  {"code": "10.2.4", "group": "Svømning", "area": "Svømning", "text": "Stod på bassinbunden (undtagen i fri svømning)"},
  {"code": "10.2.5", "group": "Svømning", "area": "Svømning", "text": "Svømmeren trak i banetovet"},
  {"code": "10.2.6", "group": "Svømning", "area": "Svømning", "text": "Generer en anden svømmer"},
  {"code": "10.2.7", "group": "Svømning", "area": "Svømning", "text": "Svømmeren springer i vandet, hvor et løb er under udførelse, som vedkommende ikke er tilmeldt", "noMeters": true},
  {"code": "10.2.8", "group": "Svømning", "area": "Individuelle løb", "text": "Forlader ikke så hurtigt som muligt sin bane efter fuldførelsen af sit løb. Generer anden svømmer der endnu ikke har fuldført sit løb (individuelle løb)", "noMeters": true},
  {"code": "10.2.9-1", "group": "Svømning", "area": "PACE", "text": "Svømmeren fungerede eller forsøgte at fungere som pacemaker for en anden svømmer", "noMeters": true},
  {"code": "10.2.9-2", "group": "Svømning", "area": "PACE", "text": "Svømmeren anvendte eller forsøgte at anvende et pacemaking-hjælpemiddel eller plan", "noMeters": true},
  {"code": "10.4.1", "group": "Holdkap", "area": "Holdkap løb", "text": "Færre end 4 svømmere på et holdkaphold", "noMeters": true},
  {"code": "10.4.2", "group": "Holdkap", "area": "Holdkap løb", "text": "Holdkaphold svømmede ikke i den anmeldte rækkefølge", "noMeters": true},
  {"code": "10.4.4", "group": "Holdkap", "area": "Holdkap løb", "text": "Holdkapskifte ikke påbegyndt fra startskamlen.", "noMeters": true, "kw": "skifte"},
  {"code": "10.4.5", "group": "Holdkap", "area": "Holdkap løb", "text": "Svømmer i et holdkapløb starter før foregående svømmer har rørt endevæggen", "noMeters": true, "kw": "tyvstart tidligt skifte for tidlig skifte skiftefejl"},
  {"code": "10.4.6", "group": "Holdkap", "area": "Holdkap løb", "text": "Svømmer på holdkaphold hoppede i vandet igen, inden alle hold havde afsluttet deres løb", "noMeters": true},
  {"code": "10.4.7", "group": "Holdkap", "area": "Holdkap løb", "text": "Forlod ikke bassinet så hurtigt som muligt efter afslutning af sit løb, eller sin del i en holdkap.", "noMeters": true},
  {"code": "14.1-1", "group": "Udstyr", "area": "", "text": "Svømmedragt overholder ikke gældende bestemmelser eller bærer mere end én svømmedragt", "noMeters": true},
  {"code": "14.1-2", "group": "Udstyr", "area": "", "text": "Svømmebriller overholder ikke gældende bestemmelser", "noMeters": true},
  {"code": "14.1-3", "group": "Udstyr", "area": "", "text": "Badehætte overholder ikke gældende bestemmelser", "noMeters": true},
  {"code": "14.2", "group": "Udstyr", "area": "", "text": "Svømmeren anvender ikke tilladt badetøj", "noMeters": true},
  {"code": "14.3", "group": "Udstyr", "area": "", "text": "Svømmeren anvender ikke godkendte wearables", "noMeters": true},
  {"code": "14.4", "group": "Udstyr", "area": "", "text": "Svømmeren har tape på flere end to fingre og/eller to tæer", "noMeters": true},
  {"code": "SSR 11", "group": "Stævnereglement", "area": "Tøj", "text": "Reklamer på badetøj overholder ikke gældende regler", "noMeters": true},
  {"code": "SSR 12.1", "group": "Stævnereglement", "area": "Startberettigelse", "text": "Ikke registreret i et nationalt svømmeforbund (ej startberettiget)", "noMeters": true},
  {"code": "SSR 12.2", "group": "Stævnereglement", "area": "Startberettigelse", "text": "Starter for mere end én forening under samme stævne", "noMeters": true},
  {"code": "SSR 12.4", "group": "Stævnereglement", "area": "Klar til start", "text": "Ikke mødt rettidigt inden øvelsen afholdes", "noMeters": true},
  {"code": "SSR 12.5", "group": "Stævnereglement", "area": "Færdig med løb", "text": "Har ikke forladt start-/målområdet straks efter øvelsens afslutning", "noMeters": true},
  {"code": "SSR 12.6", "group": "Stævnereglement", "area": "Doping", "text": "Har ikke overholdt dopingregulativer", "noMeters": true},
  {"code": "SSR 12.7", "group": "Stævnereglement", "area": "Etik", "text": "Har ikke overholdt etisk kodeks og adfærdskodeks", "noMeters": true},
  {"code": "SSR 12.8", "group": "Stævnereglement", "area": "Opførsel", "text": "Retter sig ikke efter anvisninger fra stævnets officials (gælder også trænere, holdledere og tilskuere)", "noMeters": true},
  {"code": "SSR 14", "group": "Stævnereglement", "area": "Opførsel", "text": "Usportslig optræden", "noMeters": true}
];
/* Sortér efter svømmeregel-nummer (4.1.1-1 < 4.1.3-1 < 4.2.1 < 10.2.2-1, SSR 11 < SSR 12.1 < SSR 14), numerisk pr. led */
function codeKey(c) { return (String(c).match(/\d+/g) || []).map(Number); }   /* "SSR 12.1" -> [12, 1] */
function codeCmp(a, b) {
  var x = codeKey(a), y = codeKey(b);
  for (var i = 0; i < Math.max(x.length, y.length); i++) {
    var d = (x[i] === undefined ? -1 : x[i]) - (y[i] === undefined ? -1 : y[i]);
    if (d) return d;
  }
  return 0;
}
DQ_CODES.sort(function (a, b) { return codeCmp(a.code, b.code); });
var DQ_BY_CODE = {};
DQ_CODES.forEach(function (c) { DQ_BY_CODE[c.code] = c; });

function legend(series) {
  return '<div class="legend">' + series.map(function (s) { return '<span><i style="background:' + s.color + '"></i>' + esc(s.label) + '</span>'; }).join('') + '</div>';
}
function niceScale(max) {
  if (max <= 0) return { max: 4, step: 1 };
  var raw = max / 4, mag = Math.pow(10, Math.floor(Math.log10(raw))), nm = raw / mag;
  var step = (nm <= 1 ? 1 : nm <= 2 ? 2 : nm <= 5 ? 5 : 10) * mag;
  return { max: Math.ceil(max / step) * step, step: step };
}
function barChart(W, cats, series, stacked, label) {
  var H = 240, ml = 30, mr = 8, mt = 16, mb = 34, pw = W - ml - mr, ph = H - mt - mb, n = cats.length;
  var maxV = 0;
  cats.forEach(function (_, i) {
    if (stacked) { var tot = 0; series.forEach(function (s) { tot += s.vals[i]; }); maxV = Math.max(maxV, tot); }
    else series.forEach(function (s) { maxV = Math.max(maxV, s.vals[i]); });
  });
  var sc = niceScale(maxV);
  function y(v) { return mt + ph - (v / sc.max) * ph; }
  var g = '';
  for (var v = 0; v <= sc.max + 1e-9; v += sc.step) {
    g += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (ml - 5) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + Math.round(v * 100) / 100 + '</text>';
  }
  var gw = pw / n, maxc = Math.max(3, Math.floor(gw / 6.2));
  cats.forEach(function (c, i) {
    var cx = ml + gw * i + gw / 2;
    var lab = c.length > maxc ? c.slice(0, Math.max(1, maxc - 1)) + '…' : c;
    g += '<text x="' + cx + '" y="' + (H - mb + 16) + '" text-anchor="middle">' + esc(lab) + '</text>';
    if (stacked) {
      var bw = Math.min(56, gw * 0.6), acc = 0;
      series.forEach(function (s) {
        var val = s.vals[i]; if (!val) return;
        var y1 = y(acc + val), hgt = y(acc) - y1;
        g += '<rect x="' + (cx - bw / 2) + '" y="' + y1 + '" width="' + bw + '" height="' + Math.max(0, hgt) + '" rx="2" style="fill:' + s.color + '"><title>' + esc(s.label) + ': ' + val + '</title></rect>';
        acc += val;
      });
      if (acc > 0) g += '<text class="v" x="' + cx + '" y="' + (y(acc) - 4) + '" text-anchor="middle">' + acc + '</text>';
    } else {
      var k = series.length, bw2 = Math.min(34, (gw * 0.82) / k), x0 = cx - (bw2 * k) / 2;
      series.forEach(function (s, j) {
        var val = s.vals[i], yy = y(val);
        g += '<rect x="' + (x0 + j * bw2 + 1) + '" y="' + yy + '" width="' + Math.max(1, bw2 - 2) + '" height="' + Math.max(0, y(0) - yy) + '" rx="2" style="fill:' + s.color + '"><title>' + esc(s.label) + ': ' + val + '</title></rect>';
        if (val > 0 && bw2 >= 14) g += '<text class="v" x="' + (x0 + j * bw2 + bw2 / 2) + '" y="' + (yy - 4) + '" text-anchor="middle">' + val + '</text>';
      });
    }
  });
  return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="' + esc(label) + '">' + g + '</svg>';
}

/* ---- Statistik: normalisering og visning (bruges af begge sider) ---- */
function normStat(s) {
  s = s || {};
  var g = s.gender || {};
  var o = { DSQ: +s.DSQ || 0, DNS: +s.DNS || 0, BACKUP: +s.BACKUP || 0, OVER03: +s.OVER03 || 0, SPOTON: +s.SPOTON || 0, UNDER01: +s.UNDER01 || 0, NOBACKUP: +s.NOBACKUP || 0,
            backupPlade: +s.backupPlade || 0, backupAndet: +s.backupAndet || 0,
            gender: { Damer: +g.Damer || 0, Herrer: +g.Herrer || 0, Mix: +g.Mix || 0 }, byCode: {}, byGroup: {} };
  ['entInd', 'entRelay', 'dnsInd', 'dnsRelay', 'dsqInd', 'dsqRelay'].forEach(function (k) { o[k] = +s[k] || 0; });
  /* Starter = startlistens besatte baner minus DNS */
  o.startInd = Math.max(0, o.entInd - o.dnsInd); o.startRelay = Math.max(0, o.entRelay - o.dnsRelay);
  o.starts = o.startInd + o.startRelay;
  ['byCode', 'byGroup'].forEach(function (k) {
    var src = s[k] || {};
    Object.keys(src).forEach(function (n) {
      var b = src[n] || {};
      o[k][n] = { Damer: +b.Damer || 0, Herrer: +b.Herrer || 0, Mix: +b.Mix || 0, total: +b.total || 0 };
    });
  });
  return o;
}
/* o = { st, per:[stat per afsnit], cats:[afsnitsnavne], el:bool, width:px, scopeLabel: afsnitsnavn når kun ét afsnit vises } */
function pct(n, d) { return d > 0 ? (n / d * 100).toFixed(1).replace('.', I18N.getLang() === 'en' ? '.' : ',') + ' %' : '–'; }
function statsBody(o) {
  var st = normStat(o.st), el = !!o.el;
  var h = '<div class="tiles">' +
    '<div class="tile" style="border-left-color:var(--accent)"><b>' + st.starts + '</b><span>' + esc(t('pub.st.starts')) + '</span><small>' + esc(t('pub.st.indiv_relay', { a: st.startInd, b: st.startRelay })) + '</small></div>' +
    '<div class="tile" style="border-left-color:var(--dsq)"><b>' + st.DSQ + '</b><span>DSQ</span><small>' + esc(t('pub.st.dsq_share', { pct: pct(st.DSQ, st.starts), d: st.gender.Damer, h: st.gender.Herrer, m: st.gender.Mix })) + '</small></div>' +
    '<div class="tile" style="border-left-color:var(--dns)"><b>' + st.DNS + '</b><span>DNS</span></div>';
  if (el) {
    /* Spot-on, under 0,1 s og over 0,3 s vises også som andel af de målte afvigelser */
    var meas = st.SPOTON + st.UNDER01 + st.OVER03, share = function (n) { return '<small>' + esc(t('pub.st.of_measured', { pct: pct(n, meas) })) + '</small>'; };
    h += '<div class="tile" style="border-left-color:var(--c-backup)"><b>' + st.BACKUP + '</b><span>' + esc(t('pub.st.backup_used')) + '</span><small>' + esc(t('pub.st.backup_detail', { a: st.backupPlade, b: st.backupAndet })) + '</small></div>' +
      '<div class="tile" style="border-left-color:var(--c-nobackup)"><b>' + st.NOBACKUP + '</b><span>' + esc(t('pub.st.backup_missing')) + '</span></div>' +
      '<div class="tile" style="border-left-color:var(--c-spot)"><b>' + st.SPOTON + '</b><span>' + esc(t('pub.st.spoton')) + '</span>' + share(st.SPOTON) + '</div>' +
      '<div class="tile" style="border-left-color:var(--c-under)"><b>' + st.UNDER01 + '</b><span>' + esc(t('pub.st.under01')) + '</span>' + share(st.UNDER01) + '</div>' +
      '<div class="tile" style="border-left-color:var(--c-over)"><b>' + st.OVER03 + '</b><span>' + esc(t('pub.st.over03')) + '</span>' + share(st.OVER03) + '</div>';
  }
  h += '</div>';
  var per = (o.per || []).map(normStat), cats = o.cats || [];
  /* Starter: tabel på bred skærm, kompakte kort pr. afsnit på mobil (CSS skifter) */
  var totalLbl = t('pub.st.total');
  var rows = o.scopeLabel ? [{ label: o.scopeLabel, p: st, sum: true }] :
    (cats.length > 1 ? per.map(function (p, i) { return { label: cats[i], p: p }; }) : []).concat([{ label: cats.length > 1 ? totalLbl : (cats[0] || totalLbl), p: st, sum: true }]);
  var hasRelay = st.entRelay > 0;
  var B = function (v, on) { return on ? '<b>' + v + '</b>' : String(v); };
  var startsH = esc(t('pub.st.starts')), dsqPctH = esc(t('pub.st.dsq_pct'));
  var tbl = '<div class="tw start-tbl"><table><thead><tr><th class="l" rowspan="2">' + esc(t('pub.st.session')) + '</th><th class="grp" colspan="3">' + esc(t('pub.st.individual')) + '</th>' +
    (hasRelay ? '<th class="grp" colspan="3">' + esc(t('pub.st.relay')) + '</th>' : '') + '<th class="grp" colspan="2">' + esc(totalLbl) + '</th></tr><tr>' +
    '<th>' + startsH + '</th><th>DSQ</th><th>' + dsqPctH + '</th>' + (hasRelay ? '<th>' + startsH + '</th><th>DSQ</th><th>' + dsqPctH + '</th>' : '') + '<th>' + startsH + '</th><th>DNS</th></tr></thead><tbody>' +
    rows.map(function (r) {
      var p = r.p, td = function (v) { return '<td>' + B(v, r.sum) + '</td>'; };
      return '<tr' + (r.sum && rows.length > 1 ? ' class="sum"' : '') + '><td class="l">' + B(esc(r.label), r.sum) + '</td>' + td(p.startInd) + td(p.dsqInd) + td(pct(p.dsqInd, p.startInd)) +
        (hasRelay ? td(p.startRelay) + td(p.dsqRelay) + td(pct(p.dsqRelay, p.startRelay)) : '') + td(p.starts) + td(p.DNS) + '</tr>';
    }).join('') + '</tbody></table></div>';
  var startsLc = esc(t('pub.st.starts_lc'));
  var line = function (label, n, d) { return '<div class="sl-line"><span>' + esc(label) + '</span><span><b>' + n + '</b> ' + startsLc + '</span><span>' + d + ' DSQ · ' + pct(d, n) + '</span></div>'; };
  var cardsHtml = '<div class="start-cards">' + rows.map(function (r) {
    var p = r.p;
    return '<div class="sl-item' + (r.sum && rows.length > 1 ? ' sum' : '') + '"><div class="sl-head"><b>' + esc(r.label) + '</b><span><b>' + p.starts + '</b> ' + startsLc + (p.DNS ? ' · ' + p.DNS + ' DNS' : '') + '</span></div>' +
      line(t('pub.st.individual'), p.startInd, p.dsqInd) + (hasRelay ? line(t('pub.st.relay'), p.startRelay, p.dsqRelay) : '') + '</div>';
  }).join('') + '</div>';
  h += '<div class="card"><h3>' + esc(t('pub.st.starts')) + '</h3><p class="small muted" style="margin:4px 0 8px">' + esc(t('pub.st.starts_note')) + '</p>' + tbl + cardsHtml + '</div>';
  var codes = Object.keys(st.byCode).sort(function (a, b) { return st.byCode[b].total - st.byCode[a].total || codeCmp(a, b); });
  var wH = esc(t('pub.st.women')), mH = esc(t('pub.st.men')), xH = esc(t('pub.st.mix')), totH = esc(totalLbl);
  h += '<div class="card"><h3>' + esc(t('pub.st.dsq_per_code')) + '</h3>' + (codes.length ? '<div class="tw"><table><thead><tr><th>' + esc(t('pub.st.code')) + '</th><th class="l">' + esc(t('pub.st.text')) + '</th><th>' + wH + '</th><th>' + mH + '</th><th>' + xH + '</th><th>' + totH + '</th></tr></thead><tbody>' +
    codes.map(function (c) {
      var b = st.byCode[c], d = DQ_BY_CODE[c];
      return '<tr><td><b>' + esc(c) + '</b></td><td class="l small">' + esc(d ? dqText(c) : '–') + '</td><td>' + b.Damer + '</td><td>' + b.Herrer + '</td><td>' + b.Mix + '</td><td><b>' + b.total + '</b></td></tr>';
    }).join('') + '</tbody></table></div>' : '<p class="muted">' + esc(t('pub.st.none_yet')) + '</p>') + '</div>';
  var grps = Object.keys(st.byGroup).sort(function (a, b) { return st.byGroup[b].total - st.byGroup[a].total || dqGroup(a).localeCompare(dqGroup(b)); });
  h += '<div class="card"><h3>' + esc(t('pub.st.dsq_per_area')) + '</h3>' + (grps.length ? '<div class="tw"><table><thead><tr><th>' + esc(t('pub.st.area')) + '</th><th>' + wH + '</th><th>' + mH + '</th><th>' + xH + '</th><th>' + totH + '</th></tr></thead><tbody>' +
    grps.map(function (g) {
      var b = st.byGroup[g];
      return '<tr><td><b>' + esc(dqGroup(g)) + '</b></td><td>' + b.Damer + '</td><td>' + b.Herrer + '</td><td>' + b.Mix + '</td><td><b>' + b.total + '</b></td></tr>';
    }).join('') + '</tbody></table></div>' : '<p class="muted">' + esc(t('pub.st.none_yet')) + '</p>') + '</div>';

  if (cats.length) {
    var w = Math.max(260, Math.floor((o.width || 360) - 30));
    var series = [{ label: 'DSQ', color: 'var(--dsq)', vals: per.map(function (p) { return p.DSQ; }) },
                  { label: 'DNS', color: 'var(--dns)', vals: per.map(function (p) { return p.DNS; }) }];
    if (el) {
      series.push({ label: t('pub.st.backup'), color: 'var(--c-backup)', vals: per.map(function (p) { return p.BACKUP; }) });
      series.push({ label: t('pub.st.backup_missing'), color: 'var(--c-nobackup)', vals: per.map(function (p) { return p.NOBACKUP; }) });
      series.push({ label: t('pub.st.spoton'), color: 'var(--c-spot)', vals: per.map(function (p) { return p.SPOTON; }) });
      series.push({ label: t('pub.st.under01'), color: 'var(--c-under)', vals: per.map(function (p) { return p.UNDER01; }) });
      series.push({ label: t('pub.st.over03_short'), color: 'var(--c-over)', vals: per.map(function (p) { return p.OVER03; }) });
    }
    h += '<div class="card"><h3>' + esc(t('pub.st.events_per_session')) + '</h3>' + legend(series) + barChart(w, cats, series, false, t('pub.st.chart_events')) + '</div>';
    var gs = [{ label: t('pub.st.women'), color: 'var(--g-d)', vals: per.map(function (p) { return p.gender.Damer; }) },
              { label: t('pub.st.men'), color: 'var(--g-h)', vals: per.map(function (p) { return p.gender.Herrer; }) },
              { label: t('pub.st.mix'), color: 'var(--g-m)', vals: per.map(function (p) { return p.gender.Mix; }) }];
    h += '<div class="card"><h3>' + esc(t('pub.st.dsq_gender_per_session')) + '</h3>' + legend(gs) + barChart(w, cats, gs, false, t('pub.st.chart_gender')) + '</div>';
  }
  return h;
}

/* ---- DSQ-katalog lokalisering. DQ_CODES holder de officielle koder og danske kilde-tekster; engelsk ligger i lang-dq.js ---- */
/* i18n-dyn: dq.t. dq.g. dq.a. dq.k. */
function dqLookup(key, fb) {
  var d = I18N.dict && I18N.dict[I18N.getLang()];
  return d && Object.prototype.hasOwnProperty.call(d, key) ? d[key] : fb;
}
function dqText(code) { var c = DQ_BY_CODE[code]; return c ? dqLookup('dq.t.' + code, c.text) : ''; }
function dqGroup(g) { return g ? dqLookup('dq.g.' + g, g) : ''; }
function dqArea(a) { return a ? dqLookup('dq.a.' + a, a) : ''; }
/* Søgetekst for en kode: dansk altid, plus engelsk (tekst, søgeord, gruppe, område) når sproget er engelsk */
function dqSearchText(c) {
  var s = c.code + ' ' + c.group + ' ' + (c.area || '') + ' ' + c.text + ' ' + (c.kw || '');
  if (I18N.getLang() === 'en') s += ' ' + dqGroup(c.group) + ' ' + dqArea(c.area) + ' ' + dqText(c.code) + ' ' + dqLookup('dq.k.' + c.code, '');
  return s;
}
function DQ_KEYS() {
  var ks = [], seenG = {}, seenA = {};
  DQ_CODES.forEach(function (c) {
    ks.push('dq.t.' + c.code);
    if (c.kw) ks.push('dq.k.' + c.code);
    if (!seenG[c.group]) { seenG[c.group] = 1; ks.push('dq.g.' + c.group); }
    if (c.area && !seenA[c.area]) { seenA[c.area] = 1; ks.push('dq.a.' + c.area); }
  });
  ks.push('dq.g.Uden kode');
  return ks;
}

window.SS = { esc: esc, codeCmp: codeCmp, GROUPS: GROUPS, DQ_CODES: DQ_CODES, DQ_BY_CODE: DQ_BY_CODE, legend: legend, niceScale: niceScale,
              barChart: barChart, normStat: normStat, statsBody: statsBody, pct: pct,
              dqText: dqText, dqGroup: dqGroup, dqArea: dqArea, dqSearchText: dqSearchText, DQ_KEYS: DQ_KEYS };
})();
