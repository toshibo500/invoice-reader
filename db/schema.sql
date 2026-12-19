drop table if exists processing_logs, corrections, invoice_lines, invoices, vendors cascade;

-- 取引先マスタ（既存システムにある想定）
create table vendors (
  id text primary key,
  name text not null,
  registration_number text unique,
  bank_name text not null,
  branch_name text not null,
  account_type text not null,
  account_number text not null,
  account_holder text not null
);

create table invoices (
  id serial primary key,
  file_name text not null,
  status text not null check (status in ('extracted', 'needs_review', 'registered', 'rejected')),
  vendor_id text references vendors(id),
  extracted jsonb not null,               -- AIの読み取り結果（あとから変えない）
  issues jsonb not null default '[]',     -- 検証ルールの結果
  -- ここから下は、人が確認して承認したときに入る確定値
  invoice_number text,
  issue_date date,
  due_date date,
  total integer,
  bank jsonb,
  tax_summary jsonb,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now()
);

-- 同じ請求書の二重登録を防ぐ
create unique index invoices_no_duplicate on invoices (vendor_id, invoice_number) where status = 'registered';

create table invoice_lines (
  invoice_id int references invoices(id) on delete cascade,
  line_no int,
  description text not null,
  quantity numeric not null,
  unit_price integer not null,
  amount integer not null,
  tax_rate integer not null,
  primary key (invoice_id, line_no)
);

-- 人が直した項目（AIの値 → 人の値）。運用しながら精度を測る材料
create table corrections (
  id serial primary key,
  invoice_id int references invoices(id) on delete cascade,
  field text not null,
  ai_value jsonb,
  human_value jsonb,
  created_at timestamptz not null default now()
);

-- 処理ログ（読み取り・承認・差し戻し）
create table processing_logs (
  id serial primary key,
  invoice_id int references invoices(id) on delete cascade,
  step text not null,
  model text,
  input_tokens int,
  output_tokens int,
  cost_jpy numeric(10, 4),
  ms int,
  detail jsonb,
  created_at timestamptz not null default now()
);