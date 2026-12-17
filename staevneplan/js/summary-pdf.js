/* Stævneplan – PDF-layout til opsamlingen (summary.js): tegner opsamlingen på A4 med en jsPDF-konstruktør (indsendt udefra, så layoutet kan testes
   i node med en lille stub, se tests/summary_pdf_test.js).  Brug: SPSummaryPdf.render(sum, jsPDF) -> doc, SPSummaryPdf.fileName(sum, { date }).
   Kun den indbyggede Helvetica (WinAnsi/Latin-1): safe() mapper alt uden for Latin-1 til sikre erstatninger.
   Brugt fra jsPDF: new jsPDF({ unit, format }), setFont, setFontSize, text, splitTextToSize, line, addPage, getNumberOfPages, setPage. */
(function (root) {
'use strict';

function t(key, vars) { var I = root.SSI18n; return I ? I.t(key, vars) : key; }
function SM() { return root.SPSummary; }

/* ---- tegn og filnavn ---- */
var MAP = { '−': '-', '‐': '-', '‑': '-', '‒': '-', '–': '-', '—': '-', '―': '-', '‘': "'", '’': "'", '‚': "'", '‛': "'",
  '“': '"', '”': '"', '„': '"', '…': '...', '•': '*', '→': '->', '←': '<-', ' ': ' ', ' ': ' ', ' ': ' ', '€': 'EUR',
  '✓': '', '✔': '', '·': '·' };
/* tekst -> kun Latin-1 (æøåÆØÅ, é, ö osv. bevares); smarte tegn mappes, resten (emoji, symboler) fjernes */
function safe(s) {
  var out = String(s == null ? '' : s).replace(/[\u0080-￿]/g, function (c) {
    if (Object.prototype.hasOwnProperty.call(MAP, c)) return MAP[c];
    var code = c.charCodeAt(0);
    return code >= 0xA0 && code <= 0xFF ? c : '';
  });
  return out.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/ {2,}/g, ' ').replace(/^ | $/g, '');
}
function slug(s) {
  var x = String(s == null ? '' : s).toLowerCase().replace(/æ/g, 'ae').replace(/ø/g, 'oe').replace(/å/g, 'aa');
  if (x.normalize) x = x.normalize('NFD').replace(/[̀-ͯ]/g, '');
  return x.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
}
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function todayIso() { var d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
/* "raceplaner-<stævne>-<yyyy-mm-dd>.pdf"; én svømmer: "raceplaner-<svømmer>.pdf".  opts.date overstyrer datoen (ellers stævnets startdato, ellers i dag) */
function fileName(sum, opts) {
  opts = opts || {};
  if (sum.single && sum.swimmers[0]) return 'raceplaner-' + (slug(sum.swimmers[0].name) || 'svoemmer') + '.pdf';
  var m = sum.meets[0] || {}, d = opts.date || (/^\d{4}-\d{2}-\d{2}/.test(m.start || '') ? m.start.slice(0, 10) : todayIso());
  return 'raceplaner-' + (slug(sum.meets.length > 1 ? 'flere-staevner' : m.name) || 'staevne') + '-' + d + '.pdf';
}

/* ---- layout ---- */
var PAGE_W = 210, PAGE_H = 297, MARGIN = 15, FOOT = 10, PT = 0.3528;   /* mm pr. punkt */
var WIDTH = PAGE_W - 2 * MARGIN, BOTTOM = PAGE_H - MARGIN - 4, TOP = MARGIN;

function render(sum, JsPDF) {
  var sm = SM(), doc = new JsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' }), y = TOP;
  function lh(size) { return size * PT * 1.28; }
  /* tekst -> linjer (med skrifttypen sat, så ombrydningen passer) */
  function wrap(text, style, size, width) {
    doc.setFont('helvetica', style); doc.setFontSize(size);
    var lines = doc.splitTextToSize(safe(text), width);
    return Array.isArray(lines) ? lines : [String(lines)];
  }
  /* blok = [{ style, size, lines, x, before }] */
  function item(text, style, size, indent, before) { return { style: style, size: size, x: MARGIN + (indent || 0), before: before || 0, lines: wrap(text, style, size, WIDTH - (indent || 0)) }; }
  function height(block) { return block.reduce(function (h, it) { return h + it.before + it.lines.length * lh(it.size); }, 0); }
  function newPage() { doc.addPage(); y = TOP; }
  function draw(block) {
    var h = height(block);
    if (y + h > BOTTOM && h <= BOTTOM - TOP && y > TOP) newPage();     /* kort blok: hele blokken på næste side */
    block.forEach(function (it) {
      y += it.before;
      doc.setFont('helvetica', it.style); doc.setFontSize(it.size);
      it.lines.forEach(function (line) {
        if (y + lh(it.size) > BOTTOM) { newPage(); doc.setFont('helvetica', it.style); doc.setFontSize(it.size); }   /* lang blok: bryd mellem linjer */
        doc.text(line, it.x, y + it.size * PT);
        y += lh(it.size);
      });
    });
  }
  function rule() { doc.line(MARGIN, y, PAGE_W - MARGIN, y); y += 2; }

  /* titelblok */
  var head = sm.heading(sum), tb = [item(t('sp.sum.title'), 'bold', 18, 0, 0)];
  if (head) tb.push(item(head, 'bold', 12, 0, 1));
  if (!sum.multi && sum.meets[0] && sum.meets[0].dates) tb.push(item(sum.meets[0].dates, 'normal', 10, 0, 1));
  if (sum.clubs.length) tb.push(item(sum.clubs.join(', '), 'normal', 10, 0, 1));
  draw(tb);
  y += 3;

  sum.swimmers.forEach(function (s, i) {
    if (i > 0) newPage();
    var st = sm.swimmerTitle(s);
    draw([item(st.name, 'bold', 15, 0, 3)].concat(st.meta ? [item(st.meta, 'normal', 10, 0, 0.5)] : []));
    rule();
    sm.noteLines(s, sum.multi).forEach(function (n) {
      draw([item(t('sp.note.head') + (n.meetName ? ' (' + n.meetName + ')' : ''), 'bold', 9.5, 0, 1.6), item(n.text, 'normal', 9.5, 3, 0.3)]);
    });
    s.races.forEach(function (r) {
      var meta = sm.raceMeta(r, sum.multi), block = [item(sm.raceTitle(r), 'bold', 11, 0, 3)];
      if (meta.length) block.push(item(meta.join(' · '), 'normal', 9, 0, 0.3));
      r.rows.forEach(function (row) {
        block.push(item(row.label + (row.points.length ? ': ' + row.points.join(', ') : ''), 'bold', 9.5, 2, 1.6));
        if (row.text) block.push(item(row.text, 'normal', 9.5, 5, 0.3));
      });
      draw(block);
    });
    draw([item(t('sp.sum.summary'), 'bold', 10.5, 0, 5), item(sm.improveLine(s), 'normal', 10, 2, 0.5)]);
  });

  /* sidetal */
  var n = doc.getNumberOfPages();
  for (var p = 1; p <= n; p++) {
    doc.setPage(p); doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
    doc.text(safe(t('sp.sum.page', { n: p, total: n })), PAGE_W / 2, PAGE_H - FOOT, { align: 'center' });
  }
  return doc;
}

var api = { render: render, fileName: fileName, safe: safe, slug: slug };
root.SPSummaryPdf = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
