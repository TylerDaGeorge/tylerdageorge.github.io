/* Site-side RFQ configuration. Public site key only; never store API secrets here.
 * Public RFQ entry is enabled after D1, Turnstile, and sales-email notification verification.
 */
window.EIS_RFQ_CONFIG = Object.freeze({
  apiUrl: 'https://eden-rfq-intake.sales-30d.workers.dev/api/rfqs',
  turnstileSiteKey: '0x4AAAAAAGxV2OOscE2hZ15i',
  enabled: true // Production RFQ intake enabled; retain manual quotation fallback
});
