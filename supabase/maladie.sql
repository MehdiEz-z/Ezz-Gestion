-- Maladie (tables et colonnes en français)

create table maladie_membre_famille (
  id uuid primary key default gen_random_uuid(),
  prenom text not null,
  nom text not null,
  date_naissance date not null,
  genre text not null check (genre in ('M', 'F'))
);

create table maladie_medecin (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  type_lieu text not null check (type_lieu in ('cabinet', 'clinique', 'hopital')),
  telephone text not null default '',
  specialite text not null default ''
);

create table maladie_categorie_soin (
  id uuid primary key default gen_random_uuid(),
  nom text not null
);

create unique index maladie_categorie_soin_nom on maladie_categorie_soin (lower(trim(nom)));

create table maladie_dossier (
  id uuid primary key default gen_random_uuid(),
  membre_id uuid not null references maladie_membre_famille (id) on delete restrict,
  medecin_id uuid not null references maladie_medecin (id) on delete restrict,
  date_consultation date not null,
  date_depot_cnss date,
  date_depot_assurance date,
  numero_dossier text,
  statut text not null default 'initie',
  verrouille boolean not null default false,
  cnss_attendu numeric(12, 2),
  cnss_recu numeric(12, 2),
  date_cnss_recu date,
  assurance_attendu numeric(12, 2),
  assurance_recu numeric(12, 2),
  date_assurance_recu date,
  date_creation timestamptz not null default now()
);

create unique index maladie_dossier_numero on maladie_dossier (numero_dossier) where numero_dossier is not null;

create table maladie_soin (
  id uuid primary key default gen_random_uuid(),
  dossier_id uuid not null references maladie_dossier (id) on delete cascade,
  categorie_id uuid not null references maladie_categorie_soin (id) on delete restrict,
  montant numeric(12, 2) not null check (montant >= 0),
  lieu text not null,
  date_soin date not null
);

create table maladie_dossier_categorie (
  id uuid primary key default gen_random_uuid(),
  dossier_id uuid not null references maladie_dossier (id) on delete cascade,
  categorie_id uuid not null references maladie_categorie_soin (id) on delete restrict,
  unique (dossier_id, categorie_id)
);

create table maladie_retrait_remboursement (
  perimetre text primary key,
  total_retire numeric(12, 2) not null default 0 check (total_retire >= 0),
  date_modification timestamptz not null default now()
);

alter table maladie_membre_famille enable row level security;
alter table maladie_medecin enable row level security;
alter table maladie_categorie_soin enable row level security;
alter table maladie_dossier enable row level security;
alter table maladie_soin enable row level security;
alter table maladie_dossier_categorie enable row level security;
alter table maladie_retrait_remboursement enable row level security;

create policy "maladie_membre_famille_all" on maladie_membre_famille for all to authenticated using (true) with check (true);
create policy "maladie_medecin_all" on maladie_medecin for all to authenticated using (true) with check (true);
create policy "maladie_categorie_soin_all" on maladie_categorie_soin for all to authenticated using (true) with check (true);
create policy "maladie_dossier_all" on maladie_dossier for all to authenticated using (true) with check (true);
create policy "maladie_soin_all" on maladie_soin for all to authenticated using (true) with check (true);
create policy "maladie_dossier_categorie_all" on maladie_dossier_categorie for all to authenticated using (true) with check (true);
create policy "maladie_retrait_remboursement_all" on maladie_retrait_remboursement for all to authenticated using (true) with check (true);

grant select, insert, update, delete on
  maladie_membre_famille, maladie_medecin, maladie_categorie_soin,
  maladie_dossier, maladie_soin, maladie_dossier_categorie, maladie_retrait_remboursement
to authenticated;
