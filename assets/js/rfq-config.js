/* Site-side RFQ configuration. Public site key only; never store API secrets here.
 * Enable only after the Worker, D1 binding, Turnstile, and notification route are tested.
 */
window.EIS_RFQ_CONFIG = Object.freeze({
  apiUrl: 'https://eden-rfq-intake.sales-30d.workers.dev/api/rfqs',
  turnstileSiteKey: '0x4AAAAAAGxV2OOscE2hZ15i',
  enabled: false // Intentionally off until notification delivery and full live QA pass
});
