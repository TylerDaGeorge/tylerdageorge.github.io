-- Invoice-managed orders are separate from legacy manual payment/credit records.
CREATE TABLE IF NOT EXISTS order_billing (
 order_id INTEGER PRIMARY KEY REFERENCES sales_orders(id),
 plan TEXT NOT NULL CHECK(plan IN ('upfront','deposit','net30')),
 mode TEXT NOT NULL CHECK(mode IN ('test','live')),
 billing_email TEXT NOT NULL,
 billing_address_json TEXT NOT NULL,
 drawing_reference TEXT NOT NULL,
 tax_reference TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS order_invoices (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 order_id INTEGER NOT NULL REFERENCES order_billing(order_id),
 stage TEXT NOT NULL CHECK(stage IN ('full','deposit','balance')),
 amount_cents INTEGER NOT NULL CHECK(amount_cents>=50),
 request_key TEXT NOT NULL UNIQUE,
 stripe_customer_id TEXT,
 stripe_invoice_id TEXT UNIQUE,
 stripe_number TEXT,
 status TEXT NOT NULL DEFAULT 'reserved',
 hosted_url TEXT,
 pdf_url TEXT,
 sent_at TEXT,
 due_date INTEGER,
 paid_cents INTEGER NOT NULL DEFAULT 0,
 verified_cents INTEGER NOT NULL DEFAULT 0,
 payment_intents_json TEXT NOT NULL DEFAULT '[]',
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 UNIQUE(order_id,stage)
);
-- Prevent cancellation / test reclassification racing a reserved invoice.
CREATE TRIGGER IF NOT EXISTS invoice_no_cancelled_order
BEFORE INSERT ON order_invoices
WHEN (SELECT status FROM sales_orders WHERE id=NEW.order_id)='cancelled'
BEGIN SELECT RAISE(ABORT,'Cannot invoice a cancelled order'); END;
CREATE TRIGGER IF NOT EXISTS invoice_no_active_cancel
BEFORE UPDATE OF status ON sales_orders
WHEN NEW.status='cancelled' AND EXISTS(SELECT 1 FROM order_invoices WHERE order_id=NEW.id AND (status<>'void' OR verified_cents<>0))
BEGIN SELECT RAISE(ABORT,'Reconcile all invoices before cancelling'); END;
CREATE TRIGGER IF NOT EXISTS invoice_no_reclassify
BEFORE UPDATE OF is_test ON rfqs
WHEN NEW.is_test<>OLD.is_test AND EXISTS(SELECT 1 FROM order_billing b JOIN sales_orders o ON o.id=b.order_id WHERE o.rfq_id=NEW.id)
BEGIN SELECT RAISE(ABORT,'Invoice-managed records cannot change mode'); END;
