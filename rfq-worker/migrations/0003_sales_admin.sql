-- Phase 4: single-operator sales administration, quote revisions and sales orders.
-- Additive only. Applies to the isolated eden-rfq-intake D1 database.
CREATE TABLE IF NOT EXISTS admin_login_challenges (
  id INTEGER PRIMARY KEY CHECK(id=1),
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  sent_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS admin_sessions (
  session_hash TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires ON admin_sessions(expires_at);
CREATE TABLE IF NOT EXISTS admin_rate_limits (
  fingerprint TEXT PRIMARY KEY,
  window_start TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS quotes (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 rfq_id INTEGER NOT NULL REFERENCES rfqs(id),
 quote_number TEXT,
 revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','sending','sent','accepted','declined','expired','superseded')),
 issue_date TEXT,
 valid_until TEXT,
 lead_time TEXT NOT NULL DEFAULT '',
 payment_terms TEXT NOT NULL DEFAULT '',
 delivery_terms TEXT NOT NULL DEFAULT '',
 customer_note TEXT NOT NULL DEFAULT '',
 internal_note TEXT NOT NULL DEFAULT '',
 freight_cents INTEGER NOT NULL DEFAULT 0 CHECK(freight_cents>=0),
 fees_cents INTEGER NOT NULL DEFAULT 0 CHECK(fees_cents>=0),
 tax_cents INTEGER NOT NULL DEFAULT 0 CHECK(tax_cents>=0),
 discount_cents INTEGER NOT NULL DEFAULT 0 CHECK(discount_cents>=0),
 subtotal_cents INTEGER NOT NULL DEFAULT 0 CHECK(subtotal_cents>=0),
 total_cents INTEGER NOT NULL DEFAULT 0 CHECK(total_cents>=0),
 sent_at TEXT,
 accepted_at TEXT,
 customer_po TEXT,
 mail_provider_id TEXT,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 UNIQUE(quote_number,revision)
);
CREATE INDEX IF NOT EXISTS idx_quotes_rfq ON quotes(rfq_id,id);
CREATE INDEX IF NOT EXISTS idx_quotes_status ON quotes(status,updated_at);
CREATE TABLE IF NOT EXISTS quote_lines (
 quote_id INTEGER NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
 line_no INTEGER NOT NULL,
 sku TEXT NOT NULL,
 description TEXT NOT NULL,
 quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 999),
 unit_price_cents INTEGER NOT NULL CHECK(unit_price_cents>=0),
 unit_cost_cents INTEGER CHECK(unit_cost_cents IS NULL OR unit_cost_cents>=0),
 PRIMARY KEY(quote_id,line_no)
);
CREATE TABLE IF NOT EXISTS sales_orders (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 order_number TEXT UNIQUE,
 quote_id INTEGER NOT NULL UNIQUE REFERENCES quotes(id),
 rfq_id INTEGER NOT NULL REFERENCES rfqs(id),
 customer_po TEXT NOT NULL,
 payment_gate TEXT NOT NULL CHECK(payment_gate IN ('paid','terms_approved')),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','in_production','ready_to_ship','shipped','completed','cancelled')),
 amount_cents INTEGER NOT NULL CHECK(amount_cents>=0),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS sales_order_lines (
 order_id INTEGER NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
 line_no INTEGER NOT NULL,
 sku TEXT NOT NULL,
 description TEXT NOT NULL,
 quantity INTEGER NOT NULL,
 unit_price_cents INTEGER NOT NULL,
 PRIMARY KEY(order_id,line_no)
);
CREATE TABLE IF NOT EXISTS quote_events (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 quote_id INTEGER NOT NULL REFERENCES quotes(id),
 event_type TEXT NOT NULL,
 note TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_quote_events_quote ON quote_events(quote_id,id);
