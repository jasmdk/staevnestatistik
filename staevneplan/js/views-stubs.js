/* Stævneplan – pladsholdere for faner, som senere dele fylder ud. Hver fane registrerer sig selv med SP.registerTab:
     { id, label, order, needsMeet, show(): bool, render(): html, after(viewEl) }
   Udskift render() i den rigtige fil (fx views-live.js) og fjern pladsholderen herfra.
   Nyttige hjælpere: SP.curMeet(), SP.curSession(), SP.offsetMin(), SP.focusOf(entry), SP.hl(entry), SP.collectSwimmers(session),
   SP.docs (get/set/list/remove), SP.renderView(). */
(function () {
'use strict';
var SP = window.SP;
function soon(title, text) {
  return function () { return '<section class="card empty soon"><h2>' + title + '</h2><p>Kommer snart</p><p class="small">' + text + '</p></section>'; };
}
SP.registerTab({ id: 'live', label: 'Live', order: 20, needsMeet: true, render: soon('Live', 'Se hvilket løb og heat der er i vandet nu, tilpasset med tidsforskydningen.') });
SP.registerTab({ id: 'next', label: 'Næste start', order: 30, needsMeet: true, render: soon('Næste start', 'Dine markerede svømmeres næste starter med forventet tid.') });
SP.registerTab({ id: 'plans', label: 'Raceplaner', order: 40, needsMeet: true, show: function () { return SP.isCoach(); },
  render: soon('Raceplaner', 'Lav og del raceplaner for dine svømmere.') });
})();
