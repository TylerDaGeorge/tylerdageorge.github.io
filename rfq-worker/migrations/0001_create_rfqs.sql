-- Eden RFQ storage. Apply only to the dedicated eden-rfq-intake database.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS rfqs (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 submission_key TEXT NOT NULL UNIQUE,
 payload_hash TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 customer_name TEXT NOT NULL,
 company TEXT NOT NULL,
 email TEXT NOT NULL,
 phone TEXT,
 destination_country TEXT,
 destination_postal TEXT,
 timeframe TEXT,
 notes TEXT,
 status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','reviewing','quoted','closed')),
 notification_status TEXT NOT NULL DEFAULT 'pending' CHECK(notification_status IN ('pending','sent','failed'))
);
CREATE TABLE IF NOT EXISTS rfq_lines (
 rfq_id INTEGER NOT NULL REFERENCES rfqs(id) ON DELETE CASCADE,
 line_no INTEGER NOT NULL,
 product_family TEXT NOT NULL CHECK(product_family IN ('cet','csc')),
 sku TEXT NOT NULL,
 quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 999),
 options_json TEXT NOT NULL,
 notes TEXT NOT NULL DEFAULT '',
 PRIMARY KEY (rfq_id,line_no)
);
CREATE INDEX IF NOT EXISTS idx_rfqs_created ON rfqs(created_at);
CREATE INDEX IF NOT EXISTS idx_rfqs_notification ON rfqs(notification_status,created_at);
