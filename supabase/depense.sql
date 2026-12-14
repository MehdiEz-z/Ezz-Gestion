-- Dépenses maison (par mois, hors trésorerie — onglet Dépenses)

create table depense_categorie (
  id uuid primary key default gen_random_uuid(),
  mois_cle text not null,
  nom text not null,
  solde numeric(12, 2) not null default 0 check (solde >= 0),
  date_creation timestamptz not null default now(),
  date_modification timestamptz not null default now()
);

create unique index depense_categorie_mois_nom on depense_categorie (mois_cle, lower(trim(nom)));

alter table depense_categorie enable row level security;

create policy "depense_categorie_all" on depense_categorie for all to authenticated using (true) with check (true);

grant select, insert, update, delete on depense_categorie to authenticated;
