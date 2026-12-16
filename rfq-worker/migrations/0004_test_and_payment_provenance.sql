-- Phase 4 release hardening. Additive to the dedicated RFQ D1 database.
-- A test flag belongs to the original RFQ; linked quotes/orders inherit it.
ALTER TABLE rfqs ADD COLUMN is_test INTEGER NOT NULL DEFAULT 0 CHECK(is_test IN (0,1));
CREATE INDEX IF NOT EXISTS idx_rfqs_is_test ON rfqs(is_test,id);

-- Legacy 'paid' flag never proved a Stripe payment. Treat all existing
-- rows as unverified until a trusted provider confirms otherwise.
ALTER TABLE sales_orders ADD COLUMN payment_verification TEXT NOT NULL DEFAULT 'unverified'
 CHECK(payment_verification IN ('unverified','manual_recorded','stripe_verified'));

-- Manual admin actions may set 'manual_recorded', NEVER 'stripe_verified'.
-- The Stripe-verified state is reserved for a future server-verified webhook.
