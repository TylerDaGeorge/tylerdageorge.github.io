/* Phase 5B: privacy-conscious conversion events.
 * No cookies, personal information, or network requests are created here.
 * When a privacy-friendly analytics provider supplies window.plausible,
 * the named aggregate events are forwarded to it.
 */
(() => {
  'use strict';
  const known = new Set(['cet_configurator_started','cet_summary_downloaded','cet_quote_basket_added','quote_basket_opened','rfq_started','rfq_submitted']);
  const firedOnce = new Set();
  function emit(name) {
    if (!known.has(name)) return;
    window.dispatchEvent(new CustomEvent('eis:conversion', {detail:{name}}));
    if (typeof window.plausible === 'function') window.plausible(name);
  }
  function once(name) {
    if (firedOnce.has(name)) return;
    firedOnce.add(name);
    emit(name);
  }
  document.addEventListener('change', event => {
    if (event.target.closest('#cet-configurator, .cet-configurator, #cet-configure, #cet-type, #cet-width, #cet-depth, #cet-height')) once('cet_configurator_started');
  });
  document.addEventListener('click', event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('#cet-download')) emit('cet_summary_downloaded');
    if (target.closest('a[href^="/quote-basket/"]')) emit('quote_basket_opened');
    if (target.closest('a[href^="/request-a-quote/"], a[href^="/quote-request/"]')) once('rfq_started');
  });
  document.addEventListener('submit', event => {
    if (event.target?.matches('#eis-quote-form')) once('rfq_started');
  });
  // Successful operations invoke the same event contract at their actual success points.
  window.EISConversion = Object.freeze({track:emit});
})();
