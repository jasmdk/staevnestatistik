/* SSSources: register over kilder til stævneimport. Svømmetider-kilden bruger serverens import/svommetider-endpoints
   og pdf.js (indlæses fra CDN i siden, window.pdfjsLib). */
(function () {
'use strict';

var reg = {};

function register(src) { reg[src.id] = src; return src; }
function get(id) { return reg[id] || null; }

/* PDF -> tekstlinjer (items sorteres efter y, derefter x; sidetal markeres med =====PAGE=====) */
async function extractPdfText(buf) {
  if (!window.pdfjsLib) throw new Error(window.SSUtil ? window.SSUtil.t('ss.err.pdfjs') : 'pdf.js kunne ikke indlæses');
  var pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
  var out = [];
  for (var p = 1; p <= pdf.numPages; p++) {
    var page = await pdf.getPage(p);
    var tc = await page.getTextContent();
    var items = tc.items.filter(function (i) { return i.str && i.str.trim(); })
      .map(function (i) { return { s: i.str.trim(), x: i.transform[4], y: Math.round(i.transform[5]) }; });
    items.sort(function (a, b) { return b.y - a.y || a.x - b.x; });
    var lines = [];
    items.forEach(function (it) {
      var l = lines[lines.length - 1];
      if (l && Math.abs(l.y - it.y) <= 2) l.items.push(it); else lines.push({ y: it.y, items: [it] });
    });
    lines.forEach(function (l) {
      l.items.sort(function (a, b) { return a.x - b.x; });
      out.push(l.items.map(function (i) { return i.s; }).join(' '));
    });
    out.push('=====PAGE=====');
  }
  return out.join('\n');
}

/* client: { api(method, path, body), fetchBinary(path, timeoutMs) } (typisk en SSCore-instans) */
function svommetider(client) {
  return {
    id: 'svommetider',
    lookup: function (input) { return client.api('POST', 'import/svommetider', { url: input }); },
    fetchFile: function (srcId, file) {
      var seg = String(file.url || '').split('/').pop();
      return client.fetchBinary('import/svommetider/file?id=' + encodeURIComponent(srcId) + '&f=' + seg, 60000);
    },
    extractPdfText: extractPdfText
  };
}

window.SSSources = { register: register, get: get, svommetider: svommetider, extractPdfText: extractPdfText };
})();
