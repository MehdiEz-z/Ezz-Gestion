-- Eau & Électricité (factures mensuelles ; tables utility_* utilisées par le module)

create table utility_persons (
  id uuid primary key default gen_random_uuid(),
  first_name text not null,
  last_name text not null,
  phone text not null default '',
  is_app_owner boolean not null default false
);

create unique index utility_persons_one_owner on utility_persons (is_app_owner) where is_app_owner = true;

create table utility_bills (
  id uuid primary key default gen_random_uuid(),
  month_key text not null,
  elec_bill_total numeric(12, 2) check (elec_bill_total is null or elec_bill_total >= 0),
  water_bill_total numeric(12, 2) check (water_bill_total is null or water_bill_total >= 0),
  updated_at timestamptz not null default now(),
  unique (month_key)
);

create table utility_elec_readings (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references utility_bills (id) on delete cascade,
  person_id uuid not null references utility_persons (id) on delete cascade,
  prev_meter numeric(12, 2),
  curr_meter numeric(12, 2),
  share_amount numeric(12, 2) not null default 0 check (share_amount >= 0),
  paid_at timestamptz,
  unique (bill_id, person_id)
);

create table utility_water_shares (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references utility_bills (id) on delete cascade,
  person_id uuid not null references utility_persons (id) on delete cascade,
  share_amount numeric(12, 2) not null default 0 check (share_amount >= 0),
  paid_at timestamptz,
  unique (bill_id, person_id)
);

alter table utility_persons enable row level security;
alter table utility_bills enable row level security;
alter table utility_elec_readings enable row level security;
alter table utility_water_shares enable row level security;

create policy "utility_persons_all" on utility_persons for all to authenticated using (true) with check (true);
create policy "utility_bills_all" on utility_bills for all to authenticated using (true) with check (true);
create policy "utility_elec_readings_all" on utility_elec_readings for all to authenticated using (true) with check (true);
create policy "utility_water_shares_all" on utility_water_shares for all to authenticated using (true) with check (true);

grant select, insert, update, delete on
  utility_persons, utility_bills, utility_elec_readings, utility_water_shares
to authenticated;

-- Personnes initiales (exécuter une seule fois sur projet vide)
insert into utility_persons (first_name, last_name, phone, is_app_owner)
select v.fn, v.ln, '', v.owner
from (values
  ('Mehdi', 'Ezzahri', true),
  ('Abdelkarrim', 'Ben Zair', false)
) as v(fn, ln, owner)
where not exists (
  select 1 from utility_persons p
  where lower(trim(p.first_name)) = lower(v.fn)
    and lower(trim(p.last_name)) = lower(v.ln)
);
