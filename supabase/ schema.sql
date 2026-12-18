-- Mocca Coffe POS — Skema Database Supabase (PostgreSQL)
-- Jalankan SQL ini sekali di Supabase Dashboard > SQL Editor > New Query

create table if not exists public.mocca_settings (
  id text primary key default 'default',
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.mocca_products (
  id text primary key,
  name text not null,
  price integer not null check (price >= 0),
  type text not null check (type in ('item', 'jasa')),
  category text not null default 'Minuman',
  emoji text not null default '☕',
  description text not null default '',
  available boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.mocca_transactions (
  id text primary key,
  receipt_no text not null unique,
  store_name text not null default 'Mocca Coffe',
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  status text not null check (status in ('pending', 'paid')),
  items jsonb not null default '[]'::jsonb,
  subtotal integer not null default 0,
  tax_enabled boolean not null default true,
  tax_name text not null default 'PPN',
  tax_rate numeric not null default 10,
  tax_amount integer not null default 0,
  total integer not null default 0,
  payment_method text not null default 'Tunai',
  cash_received integer not null default 0,
  change integer not null default 0,
  cashier_name text not null default 'Kasir Mocca Coffe',
  paid_via text not null default 'Kasir Utama',
  customer jsonb not null default '{}'::jsonb,
  note text not null default '',
  google_sync jsonb not null default '{"status":"not_configured","message":""}'::jsonb
);

create index if not exists idx_mocca_transactions_created_at
  on public.mocca_transactions (created_at desc);

create index if not exists idx_mocca_transactions_status
  on public.mocca_transactions (status);

-- Aktifkan Row Level Security agar kunci anon browser tidak bisa mengubah tabel secara langsung.
-- Server Node.js (server.js) memakai SUPABASE_SERVICE_ROLE_KEY yang melewati RLS dengan aman di sisi server.
alter table public.mocca_settings enable row level security;
alter table public.mocca_products enable row level security;
alter table public.mocca_transactions enable row level security;
