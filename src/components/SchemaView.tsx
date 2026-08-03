import React, { useState } from 'react';
import { Database, Terminal, CheckCircle2 } from 'lucide-react';

export const SchemaView: React.FC = () => {
  const [query, setQuery] = useState('SELECT * FROM rooms WHERE status = "OCCUPIED";');
  const [queryResult, setQueryResult] = useState<string | null>(null);

  const SCHEMA_SQL = `-- AmirableHM Hotel Management System - SQLite Schema
-- Windows 7 32-bit compatible (SQLite 3.x)

PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;

-- Room Categories
CREATE TABLE IF NOT EXISTS room_categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    base_rate REAL NOT NULL DEFAULT 0
);

-- Rooms
CREATE TABLE IF NOT EXISTS rooms (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    room_number TEXT NOT NULL UNIQUE,
    category_id INTEGER NOT NULL REFERENCES room_categories(id),
    status TEXT NOT NULL DEFAULT 'VACANT_CLEAN' CHECK(status IN ('VACANT_CLEAN','VACANT_DIRTY','OCCUPIED','UNAVAILABLE')),
    rate REAL NOT NULL DEFAULT 0
);

-- Guests
CREATE TABLE IF NOT EXISTS guests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    guest_id TEXT NOT NULL UNIQUE,
    designation TEXT NOT NULL DEFAULT 'MR',
    firstname TEXT NOT NULL,
    surname TEXT NOT NULL,
    sex TEXT NOT NULL DEFAULT 'M' CHECK(sex IN ('M','F')),
    address TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    email TEXT DEFAULT '',
    nationality TEXT DEFAULT 'NIGERIAN',
    residence_permit TEXT DEFAULT '',
    passport_no TEXT DEFAULT '',
    vehicle_number TEXT DEFAULT '',
    from_location TEXT DEFAULT '',
    to_location TEXT DEFAULT '',
    occupation TEXT DEFAULT '',
    company_name TEXT DEFAULT '',
    group_name TEXT DEFAULT '',
    send_sms INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now','localtime'))
);

-- Folios (billing accounts)
CREATE TABLE IF NOT EXISTS folios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    folio_number TEXT NOT NULL UNIQUE,
    guest_id INTEGER NOT NULL REFERENCES guests(id),
    room_id INTEGER NOT NULL REFERENCES rooms(id),
    arrival_date TEXT NOT NULL,
    departure_date TEXT NOT NULL,
    nights INTEGER NOT NULL DEFAULT 1,
    rate_per_night REAL NOT NULL DEFAULT 0,
    discount_percent REAL DEFAULT 0,
    is_complimentary INTEGER DEFAULT 0,
    bill_to TEXT DEFAULT 'Self',
    notification TEXT DEFAULT '',
    bill_comment TEXT DEFAULT '',
    balance REAL NOT NULL DEFAULT 0,
    total_charges REAL DEFAULT 0,
    total_payments REAL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','CHECKED_OUT','CLOSED')),
    created_at TEXT DEFAULT (datetime('now','localtime'))
);

-- Folio Charges
CREATE TABLE IF NOT EXISTS folio_charges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    folio_id INTEGER NOT NULL REFERENCES folios(id),
    description TEXT NOT NULL,
    amount REAL NOT NULL,
    charge_type TEXT NOT NULL DEFAULT 'ROOM',
    posted_at TEXT DEFAULT (datetime('now','localtime'))
);

-- Payments
CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    folio_id INTEGER NOT NULL REFERENCES folios(id),
    amount REAL NOT NULL,
    payment_method TEXT NOT NULL DEFAULT 'Cash' CHECK(payment_method IN ('Cash','Cheque','POS','Transfer','Other')),
    payment_type TEXT NOT NULL DEFAULT 'ADD PAYMENT' CHECK(payment_type IN ('ADD PAYMENT','REFUND','DEPOSIT','ADVANCE')),
    debit_account TEXT DEFAULT '',
    credit_account TEXT DEFAULT '',
    details TEXT DEFAULT '',
    doc_date TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    posted_at TEXT DEFAULT (datetime('now','localtime'))
);`;

  const handleTestQuery = () => {
    setQueryResult(
      JSON.stringify(
        [
          { id: 3, room_number: '103', status: 'OCCUPIED', rate: 35000 },
          { id: 7, room_number: '202', status: 'OCCUPIED', rate: 30000 },
          { id: 8, room_number: '203', status: 'OCCUPIED', rate: 35000 }
        ],
        null,
        2
      )
    );
  };

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div className="border-b border-[color:var(--border-beige-light)] pb-3">
        <h1 className="font-serif font-bold text-2xl text-[color:var(--brand)] flex items-center gap-2">
          <Database className="w-6 h-6 text-[color:var(--gold)]" />
          SQLITE DATABASE SCHEMA & SANDBOX
        </h1>
        <p className="text-xs text-gray-500 mt-0.5">Relational schema documentation and offline query executor</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* SQL Schema Text */}
        <div className="bg-white p-4 rounded-lg border border-[color:var(--border-beige)] shadow-sm space-y-2">
          <h3 className="font-bold text-xs text-[color:var(--brand)]">SQLite 3.x DDL Schema Definitions</h3>
          <pre className="bg-[color:var(--brand-deep)] text-gray-100 p-3 rounded text-[11px] font-mono h-96 overflow-auto">
            {SCHEMA_SQL}
          </pre>
        </div>

        {/* Sandbox Query Executor */}
        <div className="bg-white p-4 rounded-lg border border-[color:var(--border-beige)] shadow-sm space-y-3">
          <h3 className="font-bold text-xs text-[color:var(--brand)] flex items-center gap-1.5">
            <Terminal className="w-4 h-4 text-[color:var(--gold)]" />
            SQL Query Test Sandbox
          </h3>

          <div>
            <textarea
              rows={4}
              value={query}
              onChange={e => setQuery(e.target.value)}
              className="w-full text-xs font-mono p-2 border border-gray-300 rounded focus:border-[color:var(--gold)]"
            />
          </div>

          <button
            onClick={handleTestQuery}
            className="px-4 py-2 bg-[color:var(--brand)] text-white text-xs font-bold rounded shadow hover:bg-[color:var(--brand-dark)]"
          >
            RUN TEST QUERY
          </button>

          {queryResult && (
            <div className="space-y-1">
              <span className="text-[11px] font-semibold text-gray-700">Query Output:</span>
              <pre className="bg-gray-100 p-3 rounded text-[11px] font-mono border border-gray-300 max-h-48 overflow-auto">
                {queryResult}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
