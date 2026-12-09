import { supabaseClient } from "../shared/supabase.js";
import { isAdmin, currentUser } from "../shared/auth.js";
import { flash, getErrorMessage, normalizeName, money, toISO } from "../shared/utils.js";

const RETRAIT_PERIMETRE = "global";

export let state = {
  membres: [],
  medecins: [],
  categoriesSoin: [],
  dossiers: [],
  soins: [],
  dossierCategories: [],
  totalRetire: 0,
};

export const ui = {
  subTab: "synthese",
  expanded: new Set(),
  modal: null,
};

export const STATUS_LABELS = {
  initie: "Initié",
  depose_cnss: "Déposé CNSS",
  en_cours: "En cours",
  partiellement_rembourse: "Partiellement remboursé",
  rembourse: "Remboursé",
};

export function resetState() {
  state = {
    membres: [], medecins: [], categoriesSoin: [],
    dossiers: [], soins: [], dossierCategories: [],
    totalRetire: 0,
  };
}

export async function fetchStateFromSupabase() {
  if (!currentUser) return;
  const [ben, docs, cats, doss, actions, dossCats, withdrawnRow] = await Promise.all([
    supabaseClient.from("maladie_membre_famille").select("*").order("nom"),
    supabaseClient.from("maladie_medecin").select("*").order("nom"),
    supabaseClient.from("maladie_categorie_soin").select("*").order("nom"),
    supabaseClient.from("maladie_dossier").select("*").order("date_creation", { ascending: false }),
    supabaseClient.from("maladie_soin").select("*").order("date_soin", { ascending: false }),
    supabaseClient.from("maladie_dossier_categorie").select("*"),
    supabaseClient.from("maladie_retrait_remboursement").select("*").eq("perimetre", RETRAIT_PERIMETRE).maybeSingle(),
  ]);

  if (ben.error) { flash(getErrorMessage(ben.error, "Erreur chargement bénéficiaires. Exécutez supabase/maladie.sql."), true); return; }
  if (docs.error) { flash(getErrorMessage(docs.error, "Erreur chargement médecins."), true); return; }
  if (cats.error) { flash(getErrorMessage(cats.error, "Erreur chargement catégories soins."), true); return; }
  if (doss.error) { flash(getErrorMessage(doss.error, "Erreur chargement dossiers."), true); return; }
  if (actions.error) { flash(getErrorMessage(actions.error, "Erreur chargement soins."), true); return; }
  if (dossCats.error) { flash(getErrorMessage(dossCats.error, "Erreur chargement catégories dossier."), true); return; }

  state.membres = ben.data || [];
  state.medecins = docs.data || [];
  state.categoriesSoin = cats.data || [];
  state.dossiers = doss.data || [];
  state.soins = actions.data || [];
  state.dossierCategories = dossCats.data || [];
  if (withdrawnRow.error) {
    flash(getErrorMessage(withdrawnRow.error, "Erreur chargement retraits. Exécutez supabase/maladie.sql."), true);
    state.totalRetire = 0;
  } else {
    state.totalRetire = withdrawnRow.data ? Number(withdrawnRow.data.total_retire) || 0 : 0;
  }
}

export function totalReimbursedGlobal() {
  const s = globalStats();
  return s.totalCnss + s.totalAss;
}

export async function addReimbWithdrawal(amount) {
  if (!isAdmin) return false;
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) {
    flash("Montant invalide.", true);
    return false;
  }
  const cap = totalReimbursedGlobal();
  const newTotal = state.totalRetire + amt;
  if (newTotal > cap) {
    flash("Le montant dépasse le montant remboursé.", true);
    return false;
  }
  const now = new Date().toISOString();
  const { data, error } = await supabaseClient.from("maladie_retrait_remboursement")
    .upsert({
      perimetre: RETRAIT_PERIMETRE,
      total_retire: newTotal,
      date_modification: now,
    }, { onConflict: "perimetre" })
    .select()
    .single();
  if (error) {
    flash(getErrorMessage(error, "Erreur enregistrement retrait."), true);
    return false;
  }
  state.totalRetire = Number(data.total_retire) || 0;
  flash("Retrait enregistré.");
  return true;
}

export function nomMembre(m) {
  return `${m.prenom} ${m.nom}`;
}

export function nombreDossiersMembre(membreId) {
  return state.dossiers.filter(d => d.membre_id === membreId).length;
}

export function soinsDossier(dossierId) {
  return state.soins.filter(a => a.dossier_id === dossierId);
}

export function dossierSpentTotal(dossierId) {
  return soinsDossier(dossierId).reduce((s, a) => s + Number(a.montant), 0);
}

export function dossierReimbursedTotal(d) {
  const cnss = d.cnss_recu != null ? Number(d.cnss_recu) : 0;
  const ass = d.assurance_recu != null ? Number(d.assurance_recu) : 0;
  return cnss + ass;
}

export function dossierRemainder(d) {
  return dossierSpentTotal(d.id) - dossierReimbursedTotal(d);
}

export function isDossierLocked(d) {
  return d.statut === "rembourse";
}

export function isDossierCareLocked(d) {
  if (isDossierLocked(d)) return true;
  return !!d.numero_dossier && d.statut !== "initie";
}

export function isDossierEditable(d) {
  return isAdmin && !isDossierLocked(d);
}

export function canEditCareActions(d) {
  return isAdmin && !isDossierCareLocked(d);
}

export function isDossierCategoryAssigned(dossierId, categorieId) {
  return state.dossierCategories.some(
    dc => dc.dossier_id === dossierId && dc.categorie_id === categorieId,
  );
}

export function categoryHasActionsInDossier(categorieId, dossierId) {
  return state.soins.some(
    a => a.categorie_id === categorieId && a.dossier_id === dossierId,
  );
}

export function isCategoryActiveInDossier(cat, dossierId) {
  return categoryHasActionsInDossier(cat.id, dossierId)
    || isDossierCategoryAssigned(dossierId, cat.id);
}

export function getActiveCategoriesForDossier(dossierId) {
  return state.categoriesSoin.filter(c => isCategoryActiveInDossier(c, dossierId));
}

export function getAvailableCategoriesForDossier(dossierId) {
  return state.categoriesSoin.filter(c => !isCategoryActiveInDossier(c, dossierId));
}

export function computeDossierStatus(d) {
  if (d.statut === "rembourse") return "rembourse";
  const hasCnss = d.cnss_recu != null;
  const hasAss = d.assurance_recu != null;
  if (hasCnss && hasAss) return "rembourse";
  if (hasCnss || hasAss) return "partiellement_rembourse";
  const actions = soinsDossier(d.id);
  if (d.numero_dossier) {
    return actions.length > 0 ? "en_cours" : "depose_cnss";
  }
  return "initie";
}

export async function syncDossierStatus(dossierId) {
  const d = state.dossiers.find(x => x.id === dossierId);
  if (!d) return;
  const statut = computeDossierStatus(d);
  if (statut === d.statut) return;
  const payload = { statut };
  if (statut === "rembourse") payload.verrouille = true;
  const { error } = await supabaseClient.from("maladie_dossier").update(payload).eq("id", dossierId);
  if (error) { flash(getErrorMessage(error, "Erreur mise à jour statut."), true); return; }
  d.statut = statut;
  if (statut === "rembourse") d.verrouille = true;
}

export function categoryTotalForDossier(categorieId, dossierId) {
  return state.soins
    .filter(a => a.categorie_id === categorieId && a.dossier_id === dossierId)
    .reduce((s, a) => s + Number(a.montant), 0);
}

export function actionsForCategory(dossierId, categorieId) {
  return state.soins
    .filter(a => a.dossier_id === dossierId && a.categorie_id === categorieId)
    .sort((a, b) => (a.date_soin < b.date_soin ? 1 : -1));
}

export function categoryHasActions(categorieId) {
  return state.soins.some(a => a.categorie_id === categorieId);
}

export function globalStats() {
  let totalSpent = 0;
  let totalCnss = 0;
  let totalAss = 0;
  let totalPending = 0;
  let globalCharge = 0;
  let rembourseCount = 0;
  let pendingCount = 0;

  state.dossiers.forEach(d => {
    const spent = dossierSpentTotal(d.id);
    const cnss = d.cnss_recu != null ? Number(d.cnss_recu) : 0;
    const ass = d.assurance_recu != null ? Number(d.assurance_recu) : 0;
    const cnssExp = d.cnss_attendu != null ? Number(d.cnss_attendu) : 0;
    const assExp = d.assurance_attendu != null ? Number(d.assurance_attendu) : 0;
    totalSpent += spent;
    totalCnss += cnss;
    totalAss += ass;
    totalPending += Math.max(0, (cnssExp + assExp) - (cnss + ass));
    globalCharge += dossierRemainder(d);
    if (d.statut === "rembourse") rembourseCount++;
    else pendingCount++;
  });

  return {
    totalSpent, totalCnss, totalAss, totalPending, globalCharge,
    totalDossiers: state.dossiers.length,
    rembourseCount, pendingCount,
  };
}

export function alertDossiers() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return state.dossiers.filter(d => {
    if (d.statut === "rembourse") return false;
    if (!d.date_depot_cnss) return false;
    const deposit = new Date(d.date_depot_cnss + "T00:00:00");
    const diffDays = Math.floor((today - deposit) / 86400000);
    if (diffDays < 30) return false;
    return d.cnss_recu == null && d.assurance_recu == null;
  });
}

export function reimbursementDelayDays(depositDate, receivedDate) {
  if (!depositDate || !receivedDate) return null;
  const start = new Date(depositDate + "T00:00:00");
  const end = new Date(receivedDate + "T00:00:00");
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  const days = Math.floor((end - start) / 86400000);
  return days >= 0 ? days : null;
}

function parseDateInput(val) {
  if (!val || !/^\d{4}-\d{2}-\d{2}$/.test(val)) return null;
  return val;
}

export async function addMembre(prenom, nom, dateNaissance, genre) {
  if (!isAdmin) return false;
  const p = normalizeName(prenom);
  const n = normalizeName(nom);
  if (!p || !n) { flash("Nom et prénom obligatoires.", true); return false; }
  const dn = parseDateInput(dateNaissance);
  if (!dn) { flash("Date de naissance invalide (AAAA-MM-JJ).", true); return false; }
  if (!["M", "F"].includes(genre)) { flash("Genre obligatoire.", true); return false; }
  const { data, error } = await supabaseClient.from("maladie_membre_famille")
    .insert({ prenom: p, nom: n, date_naissance: dn, genre }).select().single();
  if (error) { flash(getErrorMessage(error, "Erreur ajout bénéficiaire."), true); return false; }
  state.membres.push(data);
  flash("Membre de famille ajouté.");
  return true;
}

export async function updateMembre(id, prenom, nom, dateNaissance, genre) {
  if (!isAdmin) return false;
  const p = normalizeName(prenom);
  const n = normalizeName(nom);
  if (!p || !n) { flash("Nom et prénom obligatoires.", true); return false; }
  const dn = parseDateInput(dateNaissance);
  if (!dn) { flash("Date de naissance invalide.", true); return false; }
  const { data, error } = await supabaseClient.from("maladie_membre_famille")
    .update({ prenom: p, nom: n, date_naissance: dn, genre }).eq("id", id).select().single();
  if (error) { flash(getErrorMessage(error, "Erreur modification bénéficiaire."), true); return false; }
  const idx = state.membres.findIndex(b => b.id === id);
  if (idx >= 0) state.membres[idx] = data;
  flash("Membre modifié.");
  return true;
}

export async function addMedecin(nom, typeLieu, telephone, specialite) {
  if (!isAdmin) return false;
  const n = normalizeName(nom);
  if (!n) { flash("Nom du médecin obligatoire.", true); return false; }
  if (!["cabinet", "clinique", "hopital"].includes(typeLieu)) {
    flash("Type de lieu obligatoire.", true); return false;
  }
  const { data, error } = await supabaseClient.from("maladie_medecin")
    .insert({ nom: n, type_lieu: typeLieu, telephone: telephone.trim(), specialite: specialite.trim() }).select().single();
  if (error) { flash(getErrorMessage(error, "Erreur ajout médecin."), true); return false; }
  state.medecins.push(data);
  flash("Médecin ajouté.");
  return true;
}

export async function updateMedecin(id, nom, typeLieu, telephone, specialite) {
  if (!isAdmin) return false;
  const n = normalizeName(nom);
  if (!n) { flash("Nom du médecin obligatoire.", true); return false; }
  const { data, error } = await supabaseClient.from("maladie_medecin")
    .update({ nom: n, type_lieu: typeLieu, telephone: telephone.trim(), specialite: specialite.trim() })
    .eq("id", id).select().single();
  if (error) { flash(getErrorMessage(error, "Erreur modification médecin."), true); return false; }
  const idx = state.medecins.findIndex(d => d.id === id);
  if (idx >= 0) state.medecins[idx] = data;
  flash("Médecin modifié.");
  return true;
}

export async function addCategorieSoin(nom) {
  if (!isAdmin) return false;
  const n = normalizeName(nom);
  if (!n) { flash("Nom de catégorie obligatoire.", true); return false; }
  if (state.categoriesSoin.some(c => c.nom.toLowerCase() === n.toLowerCase())) {
    flash("Cette catégorie existe déjà.", true); return false;
  }
  const { data, error } = await supabaseClient.from("maladie_categorie_soin").insert({ nom: n }).select().single();
  if (error) { flash(getErrorMessage(error, "Erreur ajout catégorie."), true); return false; }
  state.categoriesSoin.push(data);
  flash("Catégorie de soin ajoutée.");
  return true;
}

export async function updateCategorieSoin(id, nom) {
  if (!isAdmin) return false;
  const n = normalizeName(nom);
  if (!n) { flash("Nom obligatoire.", true); return false; }
  const { data, error } = await supabaseClient.from("maladie_categorie_soin")
    .update({ nom: n }).eq("id", id).select().single();
  if (error) { flash(getErrorMessage(error, "Erreur modification catégorie."), true); return false; }
  const idx = state.categoriesSoin.findIndex(c => c.id === id);
  if (idx >= 0) state.categoriesSoin[idx] = data;
  flash("Catégorie modifiée.");
  return true;
}

export async function createDossier({ membreId, medecinId, dateConsultation }) {
  if (!isAdmin) return false;
  const dc = parseDateInput(dateConsultation);
  if (!membreId || !medecinId || !dc) {
    flash("Bénéficiaire, médecin et date de consultation sont obligatoires.", true);
    return false;
  }
  const { data, error } = await supabaseClient.from("maladie_dossier").insert({
    membre_id: membreId,
    medecin_id: medecinId,
    date_consultation: dc,
    date_depot_cnss: null,
    date_depot_assurance: null,
    statut: "initie",
    verrouille: false,
  }).select().single();
  if (error) { flash(getErrorMessage(error, "Erreur création dossier."), true); return false; }
  state.dossiers.unshift(data);
  flash("Dossier initié.");
  return true;
}

export async function updateDossierDates(dossierId, { dateDepotCnss, dateDepotAssurance }) {
  if (!isAdmin) return false;
  const d = state.dossiers.find(x => x.id === dossierId);
  if (!d || isDossierLocked(d)) { flash("Dossier non modifiable.", true); return false; }

  const payload = {};
  if (dateDepotCnss !== undefined) {
    payload.date_depot_cnss = dateDepotCnss ? parseDateInput(dateDepotCnss) : null;
    if (dateDepotCnss && !payload.date_depot_cnss) {
      flash("Date dépôt CNSS invalide.", true); return false;
    }
  }
  if (dateDepotAssurance !== undefined) {
    payload.date_depot_assurance = dateDepotAssurance ? parseDateInput(dateDepotAssurance) : null;
    if (dateDepotAssurance && !payload.date_depot_assurance) {
      flash("Date dépôt assurance invalide.", true); return false;
    }
  }

  const { data, error } = await supabaseClient.from("maladie_dossier")
    .update(payload).eq("id", dossierId).select().single();
  if (error) { flash(getErrorMessage(error, "Erreur mise à jour dates."), true); return false; }
  Object.assign(d, data);
  if (payload.date_depot_cnss !== undefined && payload.date_depot_assurance === undefined) {
    flash("Date dépôt CNSS enregistrée.");
  } else if (payload.date_depot_assurance !== undefined && payload.date_depot_cnss === undefined) {
    flash("Date dépôt assurance enregistrée.");
  } else {
    flash("Dates enregistrées.");
  }
  return true;
}

export async function cancelDossier(dossierId) {
  if (!isAdmin) return false;
  const d = state.dossiers.find(x => x.id === dossierId);
  if (!d || isDossierLocked(d)) { flash("Dossier non modifiable.", true); return false; }
  if (d.cnss_recu != null) {
    flash("Impossible : le montant CNSS est déjà enregistré.", true); return false;
  }
  const { data, error } = await supabaseClient.from("maladie_dossier")
    .update({ statut: "initie", verrouille: false }).eq("id", dossierId).select().single();
  if (error) { flash(getErrorMessage(error, "Erreur annulation dossier."), true); return false; }
  Object.assign(d, data);
  flash("Dossier réouvert (statut initié).");
  return true;
}

export async function assignDossierCategory(dossierId, categorieId) {
  if (!isAdmin) return false;
  const d = state.dossiers.find(x => x.id === dossierId);
  const cat = state.categoriesSoin.find(c => c.id === categorieId);
  if (!d || !cat || isDossierCareLocked(d)) return false;
  if (isCategoryActiveInDossier(cat, dossierId)) return true;

  const { data, error } = await supabaseClient.from("maladie_dossier_categorie")
    .insert({ dossier_id: dossierId, categorie_id: categorieId }).select().single();
  if (error) { flash(getErrorMessage(error, "Erreur affectation catégorie."), true); return false; }
  state.dossierCategories.push(data);
  return true;
}

export async function unassignDossierCategory(dossierId, categorieId) {
  if (!isAdmin) return false;
  if (categoryHasActionsInDossier(categorieId, dossierId)) {
    flash("Impossible : des soins existent pour cette catégorie.", true); return false;
  }
  const row = state.dossierCategories.find(
    dc => dc.dossier_id === dossierId && dc.categorie_id === categorieId,
  );
  if (!row) return true;

  const { error } = await supabaseClient.from("maladie_dossier_categorie").delete().eq("id", row.id);
  if (error) { flash(getErrorMessage(error, "Erreur retrait catégorie."), true); return false; }
  state.dossierCategories = state.dossierCategories.filter(dc => dc.id !== row.id);
  return true;
}

export async function assignDossierNumber(dossierId, number) {
  if (!isAdmin) return false;
  const d = state.dossiers.find(x => x.id === dossierId);
  if (!d || isDossierLocked(d)) { flash("Dossier non modifiable.", true); return false; }
  if (!d.date_depot_cnss) {
    flash("Renseigne d'abord la date de dépôt CNSS.", true); return false;
  }
  const num = number.trim();
  if (!num) { flash("N° dossier obligatoire.", true); return false; }
  if (state.dossiers.some(x => x.id !== dossierId && x.numero_dossier === num)) {
    flash("Ce N° dossier existe déjà.", true); return false;
  }
  const statut = soinsDossier(dossierId).length > 0 ? "en_cours" : "depose_cnss";
  const { data, error } = await supabaseClient.from("maladie_dossier")
    .update({ numero_dossier: num, statut }).eq("id", dossierId).select().single();
  if (error) { flash(getErrorMessage(error, "Erreur attribution N°."), true); return false; }
  Object.assign(d, data);
  flash("N° dossier CNSS enregistré.");
  return true;
}

export async function updateReimbursements(dossierId, { cnssAttendu, cnssRecu, assuranceAttendu, assuranceRecu }) {
  if (!isAdmin) return false;
  const d = state.dossiers.find(x => x.id === dossierId);
  if (!d || isDossierLocked(d)) { flash("Dossier verrouillé.", true); return false; }
  if (cnssRecu !== undefined && d.cnss_recu != null) {
    flash("Le montant CNSS est déjà enregistré.", true);
    return false;
  }
  if (assuranceRecu !== undefined && d.assurance_recu != null) {
    flash("Le montant assurance est déjà enregistré.", true);
    return false;
  }

  const payload = {};
  if (cnssAttendu !== undefined) payload.cnss_attendu = cnssAttendu === "" ? null : Number(cnssAttendu);
  if (cnssRecu !== undefined) {
    payload.cnss_recu = cnssRecu === "" ? null : Number(cnssRecu);
    if (cnssRecu !== "" && cnssRecu != null) {
      payload.date_cnss_recu = toISO(new Date());
    }
  }
  if (assuranceAttendu !== undefined) payload.assurance_attendu = assuranceAttendu === "" ? null : Number(assuranceAttendu);
  if (assuranceRecu !== undefined) {
    payload.assurance_recu = assuranceRecu === "" ? null : Number(assuranceRecu);
    if (assuranceRecu !== "" && assuranceRecu != null) {
      payload.date_assurance_recu = toISO(new Date());
    }
  }

  const merged = { ...d, ...payload };
  const statut = computeDossierStatus(merged);
  payload.statut = statut;
  if (statut === "rembourse") payload.verrouille = true;

  const { data, error } = await supabaseClient.from("maladie_dossier")
    .update(payload).eq("id", dossierId).select().single();
  if (error) { flash(getErrorMessage(error, "Erreur remboursements."), true); return false; }
  Object.assign(d, data);
  if (statut === "rembourse") flash("Dossier remboursé et verrouillé.");
  else flash("Remboursements enregistrés.");
  return true;
}

export async function addSoin(dossierId, categorieId, montant, lieu, dateSoin) {
  if (!isAdmin) return false;
  const d = state.dossiers.find(x => x.id === dossierId);
  if (!d || !canEditCareActions(d)) { flash("Soins non modifiables.", true); return false; }
  const ds = parseDateInput(dateSoin);
  if (!ds || isNaN(montant) || montant < 0 || !lieu.trim()) {
    flash("Prix, lieu et date obligatoires.", true); return false;
  }
  const { data, error } = await supabaseClient.from("maladie_soin")
    .insert({
      dossier_id: dossierId,
      categorie_id: categorieId,
      montant,
      lieu: lieu.trim(),
      date_soin: ds,
    })
    .select().single();
  if (error) { flash(getErrorMessage(error, "Erreur ajout action."), true); return false; }
  state.soins.unshift(data);
  if (d.numero_dossier && d.statut === "depose_cnss") {
    await supabaseClient.from("maladie_dossier").update({ statut: "en_cours" }).eq("id", dossierId);
    d.statut = "en_cours";
  }
  flash("Action enregistrée.");
  return true;
}

export async function updateSoin(id, montant, lieu, dateSoin) {
  if (!isAdmin) return false;
  const action = state.soins.find(a => a.id === id);
  if (!action) return false;
  const d = state.dossiers.find(x => x.id === action.dossier_id);
  if (!d || !canEditCareActions(d)) { flash("Soins non modifiables.", true); return false; }
  const ds = parseDateInput(dateSoin);
  if (!ds || isNaN(montant) || montant < 0 || !lieu.trim()) return false;
  const { data, error } = await supabaseClient.from("maladie_soin")
    .update({
      montant,
      lieu: lieu.trim(),
      date_soin: ds,
    }).eq("id", id).select().single();
  if (error) { flash(getErrorMessage(error, "Erreur modification action."), true); return false; }
  const idx = state.soins.findIndex(a => a.id === id);
  if (idx >= 0) state.soins[idx] = data;
  flash("Action modifiée.");
  return true;
}

export async function deleteSoin(id) {
  if (!isAdmin) return false;
  const action = state.soins.find(a => a.id === id);
  if (!action) return false;
  const d = state.dossiers.find(x => x.id === action.dossier_id);
  if (!d || !canEditCareActions(d)) { flash("Soins non modifiables.", true); return false; }
  const { error } = await supabaseClient.from("maladie_soin").delete().eq("id", id);
  if (error) { flash(getErrorMessage(error, "Erreur suppression action."), true); return false; }
  state.soins = state.soins.filter(a => a.id !== id);
  flash("Action supprimée.");
  return true;
}

export function libelleTypeLieu(type) {
  return { cabinet: "Cabinet", clinique: "Clinique", hopital: "Hôpital" }[type] || type;
}

export function libelleGenre(g) {
  return g === "M" ? "Homme" : "Femme";
}
