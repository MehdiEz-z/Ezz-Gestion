-- Courses (bloc course — hors trésorerie ; dépenses = vague ultérieure)

create table course_budget_mois (
  mois_cle text primary key,
  montant numeric(12, 2) not null check (montant >= 0),
  date_modification timestamptz not null default now()
);

create table course_budget_semaine (
  semaine_debut text primary key,
  montant numeric(12, 2) not null check (montant >= 0),
  date_modification timestamptz not null default now()
);

create table course_periode_consommation (
  type_periode text not null check (type_periode in ('mensuel', 'hebdo')),
  cle_periode text not null,
  consomme_total numeric(12, 2) not null default 0 check (consomme_total >= 0),
  cloture_le timestamptz,
  date_modification timestamptz not null default now(),
  primary key (type_periode, cle_periode)
);

alter table course_budget_mois enable row level security;
alter table course_budget_semaine enable row level security;
alter table course_periode_consommation enable row level security;

create policy "course_budget_mois_all" on course_budget_mois for all to authenticated using (true) with check (true);
create policy "course_budget_semaine_all" on course_budget_semaine for all to authenticated using (true) with check (true);
create policy "course_periode_consommation_all" on course_periode_consommation for all to authenticated using (true) with check (true);

create table course_produit_prix (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  prix_min numeric(12, 2) not null check (prix_min >= 0),
  prix_max numeric(12, 2) not null check (prix_max >= 0),
  date_modification timestamptz not null default now(),
  check (prix_max >= prix_min)
);

create unique index course_produit_prix_nom on course_produit_prix (lower(trim(nom)));

alter table course_produit_prix enable row level security;
create policy "course_produit_prix_all" on course_produit_prix for all to authenticated using (true) with check (true);

grant select, insert, update, delete on course_budget_mois, course_budget_semaine, course_periode_consommation, course_produit_prix to authenticated;
