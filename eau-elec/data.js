import { supabaseClient } from "../shared/supabase.js";
import { isAdmin, currentUser } from "../shared/auth.js";
import { loadWalletData, syncUtilityPayment, setAppOwner } from "../shared/wallet.js";
import {
  flash, getErrorMessage, normalizeName, EAU_START_MONTH, previousMonthKey, activeMonthKey, monthLabel, roundShare,
} from "../shared/utils.js";

export let state = {
  personnes: [],
  factures: [],
  relevesElec: [],
  partsEau: [],
};

export const ui = {
  subTab: "synthese",
  viewedMonthKey: null,
  monthPanelOpen: false,
  expanded: new Set(),
  modal: null,
};

export function resetState() {
  state = { personnes: [], factures: [], relevesElec: [], partsEau: [] };
}

export async function fetchStateFromSupabase() {
  if (!currentUser) return;
  const [personnes, factures, releves, parts] = await Promise.all([
    supabaseClient.from("eau_elec_personne").select("*").order("nom").order("prenom"),
    supabaseClient.from("eau_elec_facture_mois").select("*").order("mois_cle"),
    supabaseClient.from("eau_elec_releve_elec").select("*"),
    supabaseClient.from("eau_elec_part_eau").select("*"),
  ]);

  if (personnes.error) { flash(getErrorMessage(personnes.error, "Erreur chargement personnes. Exécutez supabase/eau-elec.sql."), true); return; }
  if (factures.error) { flash(getErrorMessage(factures.error, "Erreur chargement factures."), true); return; }
  if (releves.error) { flash(getErrorMessage(releves.error, "Erreur chargement relevés élec."), true); return; }
  if (parts.error) { flash(getErrorMessage(parts.error, "Erreur chargement parts eau."), true); return; }

  state.personnes = (personnes.data || []).map(p => ({
    ...p,
    proprietaire_app: p.proprietaire_app === true || p.proprietaire_app === "true" || p.proprietaire_app === "t",
  }));
  state.factures = factures.data || [];
  state.relevesElec = releves.data || [];
  state.partsEau = parts.data || [];

  const hasOwner = hasUtilityAppOwner();
  if (isAdmin && !hasOwner && state.personnes.length === 1) {
    await setPersonAppOwner(state.personnes[0].id);
  }
}

export function personName(p) {
  return `${p.prenom} ${p.nom}`;
}

export function hasUtilityAppOwner() {
  return state.personnes.some(p => p.proprietaire_app);
}

export function getBill(monthKey) {
  return state.factures.find(b => b.mois_cle === monthKey) || null;
}

export function getBillId(monthKey) {
  return getBill(monthKey)?.id || null;
}

export function elecReading(factureId, personneId) {
  if (!factureId) return null;
  return state.relevesElec.find(r => r.facture_id === factureId && r.personne_id === personneId) || null;
}

export function waterShare(factureId, personneId) {
  if (!factureId) return null;
  return state.partsEau.find(s => s.facture_id === factureId && s.personne_id === personneId) || null;
}

export function isFirstEauMonth(monthKey) {
  return monthKey === EAU_START_MONTH;
}

export function isPrevMonthElecComplete(monthKey) {
  if (isFirstEauMonth(monthKey)) return true;
  const prevKey = previousMonthKey(monthKey);
  if (prevKey < EAU_START_MONTH) return true;
  if (state.personnes.length === 0) return true;
  const prevBill = getBill(prevKey);
  if (!prevBill) return false;
  return state.personnes.every(p => {
    const r = elecReading(prevBill.id, p.id);
    return r && r.releve_courant != null;
  });
}

export function getPrevMeter(monthKey, personneId) {
  const bill = getBill(monthKey);
  const saved = bill ? elecReading(bill.id, personneId) : null;
  if (saved) return Number(saved.releve_precedent);

  if (isFirstEauMonth(monthKey)) return null;

  const prevBill = getBill(previousMonthKey(monthKey));
  if (!prevBill) return null;
  const prevReading = elecReading(prevBill.id, personneId);
  return prevReading ? Number(prevReading.releve_courant) : null;
}

export function calcElecConso(prevMeter, currMeter) {
  const prev = Number(prevMeter);
  const curr = Number(currMeter);
  if (!Number.isFinite(prev) || !Number.isFinite(curr) || curr < prev) return 0;
  return curr - prev;
}

export function calcElecShares(billTotal, entries) {
  const total = Number(billTotal);
  if (!Number.isFinite(total) || total <= 0) return null;
  const totalConso = entries.reduce((s, e) => s + e.conso, 0);
  if (totalConso <= 0) return null;
  return entries.map(e => ({
    personId: e.personId,
    conso: e.conso,
    share: total * e.conso / totalConso,
  }));
}

export function calcWaterShare(billTotal, personCount) {
  const total = Number(billTotal);
  const n = Number(personCount);
  if (!Number.isFinite(total) || total <= 0 || n <= 0) return null;
  return total / n;
}

export function monthElecStats(monthKey) {
  const bill = getBill(monthKey);
  if (!bill || bill.montant_facture_elec == null) {
    return { toPay: 0, paid: 0, total: 0, hasData: false };
  }

  const billTotal = Number(bill.montant_facture_elec);

  if (!hasElecSharesCalculated(bill)) {
    let paid = 0;
    for (const p of state.personnes) {
      const r = elecReading(bill.id, p.id);
      if (r?.date_paiement && Number(r.montant_part) > 0) paid += Number(r.montant_part);
    }
    const toPay = Math.max(0, billTotal - paid);
    return { toPay, paid, total: billTotal, hasData: true };
  }

  let toPay = 0;
  let paid = 0;
  for (const p of state.personnes) {
    const r = elecReading(bill.id, p.id);
    if (!r) continue;
    const share = Number(r.montant_part);
    if (r.date_paiement) paid += share;
    else toPay += share;
  }
  return { toPay, paid, total: toPay + paid, hasData: true };
}

export function hasElecSharesCalculated(monthKeyOrBill) {
  const bill = typeof monthKeyOrBill === "string" ? getBill(monthKeyOrBill) : monthKeyOrBill;
  if (!bill?.montant_facture_elec) return false;
  if (state.personnes.length === 0) return false;

  const allHaveShare = state.personnes.every(p => {
    const r = elecReading(bill.id, p.id);
    return r && r.releve_courant != null && Number(r.montant_part) > 0;
  });
  if (allHaveShare) return true;

  const entries = collectElecEntriesFromSaved(bill);
  if (!entries) return false;
  return calcElecShares(bill.montant_facture_elec, entries) != null;
}

export function monthWaterStats(monthKey) {
  const bill = getBill(monthKey);
  if (!bill || bill.montant_facture_eau == null) {
    return { toPay: 0, paid: 0, total: 0, hasData: false };
  }
  let toPay = 0;
  let paid = 0;
  for (const p of state.personnes) {
    const s = waterShare(bill.id, p.id);
    if (!s) continue;
    const share = Number(s.montant_part);
    if (s.date_paiement) paid += share;
    else toPay += share;
  }
  const total = toPay + paid || Number(bill.montant_facture_eau);
  return { toPay, paid, total, hasData: true };
}

export function personRecap(monthKey, personneId) {
  const bill = getBill(monthKey);
  if (!bill) return { elec: 0, water: 0, total: 0, elecPaid: false, waterPaid: false };
  const er = elecReading(bill.id, personneId);
  const ws = waterShare(bill.id, personneId);
  const elec = er && Number(er.montant_part) > 0 ? Number(er.montant_part) : 0;
  const water = ws ? Number(ws.montant_part) : 0;
  return {
    elec, water, total: elec + water,
    elecPaid: !!(er && er.date_paiement),
    waterPaid: !!(ws && ws.date_paiement),
  };
}

export function personGlobalSummary(personneId) {
  let chargeElec = 0;
  let chargeWater = 0;
  let paidElec = 0;
  let paidWater = 0;
  let totalElec = 0;
  let totalWater = 0;

  for (const bill of state.factures) {
    const er = elecReading(bill.id, personneId);
    if (er && er.releve_courant != null && Number(er.montant_part) > 0) {
      const amt = Number(er.montant_part);
      totalElec += amt;
      if (er.date_paiement) paidElec += amt;
      else chargeElec += amt;
    }
    const ws = waterShare(bill.id, personneId);
    if (ws) {
      const amt = Number(ws.montant_part);
      totalWater += amt;
      if (ws.date_paiement) paidWater += amt;
      else chargeWater += amt;
    }
  }

  const chargeTotal = chargeElec + chargeWater;
  const paidTotal = paidElec + paidWater;
  const grandTotal = totalElec + totalWater;

  return {
    chargeElec, chargeWater, chargeTotal,
    paidElec, paidWater, paidTotal,
    totalElec, totalWater, grandTotal,
  };
}

export function monthElecStatus(monthKey) {
  const stats = monthElecStats(monthKey);
  const isActive = monthKey === activeMonthKey();
  if (!stats.hasData) {
    return { label: isActive ? "Mois en cours" : "Consultation", cls: isActive ? "badge-current" : "badge-past" };
  }
  if (stats.toPay <= 0.005) return { label: "Clôturé", cls: "badge-current" };
  return { label: isActive ? "Mois en cours" : "En attente", cls: isActive ? "badge-current" : "badge-danger" };
}

export function monthWaterStatus(monthKey) {
  const stats = monthWaterStats(monthKey);
  const isActive = monthKey === activeMonthKey();
  if (!stats.hasData) {
    return { label: isActive ? "Mois en cours" : "Consultation", cls: isActive ? "badge-current" : "badge-past" };
  }
  if (stats.toPay <= 0.005) return { label: "Clôturé", cls: "badge-current" };
  return { label: isActive ? "Mois en cours" : "En attente", cls: isActive ? "badge-current" : "badge-danger" };
}

async function ensureBill(monthKey) {
  let bill = getBill(monthKey);
  if (bill) return bill;

  const { data, error } = await supabaseClient.from("eau_elec_facture_mois")
    .insert({ mois_cle: monthKey }).select().single();
  if (error) { flash(getErrorMessage(error, "Erreur création mois."), true); return null; }
  state.factures.push(data);
  return data;
}

export async function addPerson(prenom, nom, telephone) {
  if (!isAdmin) return false;
  const p = normalizeName(prenom);
  const n = normalizeName(nom);
  if (!p || !n) { flash("Prénom et nom obligatoires.", true); return false; }

  const { data, error } = await supabaseClient.from("eau_elec_personne")
    .insert({ prenom: p, nom: n, telephone: (telephone || "").trim() }).select().single();
  if (error) { flash(getErrorMessage(error, "Erreur ajout personne."), true); return false; }
  state.personnes.push(data);
  flash("Personne ajoutée.");
  return true;
}

export async function updatePerson(personneId, prenom, nom, telephone) {
  if (!isAdmin) return false;
  const p = normalizeName(prenom);
  const n = normalizeName(nom);
  if (!p || !n) { flash("Prénom et nom obligatoires.", true); return false; }

  const { data, error } = await supabaseClient.from("eau_elec_personne")
    .update({ prenom: p, nom: n, telephone: (telephone || "").trim() })
    .eq("id", personneId).select().single();
  if (error) { flash(getErrorMessage(error, "Erreur mise à jour personne."), true); return false; }
  const row = state.personnes.find(x => x.id === personneId);
  if (row) Object.assign(row, data);
  flash("Personne mise à jour.");
  return true;
}

export async function setPersonAppOwner(personneId) {
  if (!isAdmin) return false;
  const ok = await setAppOwner(personneId);
  if (!ok) return false;
  state.personnes.forEach(p => { p.proprietaire_app = p.id === personneId; });
  return true;
}

export async function saveElecBillTotal(monthKey, billTotal) {
  if (!isAdmin) return false;
  const total = Number(billTotal);
  if (!Number.isFinite(total) || total <= 0) { flash("Facture électricité invalide.", true); return false; }

  const bill = await ensureBill(monthKey);
  if (!bill) return false;

  const { error: billErr } = await supabaseClient.from("eau_elec_facture_mois")
    .update({ montant_facture_elec: total, date_modification: new Date().toISOString() })
    .eq("id", bill.id);
  if (billErr) { flash(getErrorMessage(billErr, "Erreur enregistrement facture élec."), true); return false; }
  bill.montant_facture_elec = total;

  flash("Facture électricité enregistrée.");
  return true;
}

function buildSingleElecEntry(monthKey, bill, personneId, inp) {
  const pers = state.personnes.find(x => x.id === personneId);
  if (!pers) return null;
  if (elecReading(bill.id, personneId)?.date_paiement) return null;

  const existing = elecReading(bill.id, personneId);
  let prev = getPrevMeter(monthKey, personneId);
  if (isFirstEauMonth(monthKey)) {
    const rawPrev = inp?.prevMeter ?? (existing ? existing.releve_precedent : null);
    prev = Number(rawPrev);
    if (!Number.isFinite(prev) || prev < 0) {
      flash(`Relevé ${monthLabel(previousMonthKey(monthKey))} invalide pour ${personName(pers)}.`, true);
      return null;
    }
  } else if (prev == null) {
    flash(`Relevé précédent manquant pour ${personName(pers)}.`, true);
    return null;
  }

  const rawCurr = inp?.currMeter ?? (existing ? existing.releve_courant : null);
  const curr = Number(rawCurr);
  if (!Number.isFinite(curr) || curr < prev) {
    flash(`Relevé ${monthLabel(monthKey)} invalide pour ${personName(pers)}.`, true);
    return null;
  }
  return { personId: personneId, conso: calcElecConso(prev, curr), prev, curr };
}

function collectElecEntriesFromSaved(bill) {
  const entries = [];
  for (const p of state.personnes) {
    if (elecReading(bill.id, p.id)?.date_paiement) continue;
    const r = elecReading(bill.id, p.id);
    if (!r || r.releve_courant == null || r.releve_precedent == null) return null;
    const prev = Number(r.releve_precedent);
    const curr = Number(r.releve_courant);
    if (!Number.isFinite(prev) || !Number.isFinite(curr) || curr < prev) return null;
    entries.push({ personId: p.id, conso: calcElecConso(prev, curr), prev, curr });
  }
  const unpaidCount = state.personnes.filter(x => !elecReading(bill.id, x.id)?.date_paiement).length;
  if (entries.length !== unpaidCount || unpaidCount === 0) return null;
  return entries;
}

async function upsertElecReading(bill, personneId, prev, curr, shareAmount) {
  const existing = elecReading(bill.id, personneId);
  const payload = {
    facture_id: bill.id,
    personne_id: personneId,
    releve_precedent: prev,
    releve_courant: curr,
    montant_part: shareAmount,
  };

  if (existing) {
    const { data, error } = await supabaseClient.from("eau_elec_releve_elec")
      .update(payload).eq("id", existing.id).select().single();
    if (error) { flash(getErrorMessage(error, "Erreur enregistrement relevé."), true); return false; }
    Object.assign(existing, data);
  } else {
    const { data, error } = await supabaseClient.from("eau_elec_releve_elec")
      .insert(payload).select().single();
    if (error) { flash(getErrorMessage(error, "Erreur enregistrement relevé."), true); return false; }
    state.relevesElec.push(data);
  }
  return true;
}

async function recalcElecShares(monthKey, silent = false) {
  const bill = getBill(monthKey);
  if (!bill?.montant_facture_elec) return true;

  const entries = collectElecEntriesFromSaved(bill);
  if (!entries) return true;

  const shares = calcElecShares(bill.montant_facture_elec, entries);
  if (!shares) {
    if (!silent) flash("Impossible de calculer les parts électricité.", true);
    return false;
  }

  for (const sh of shares) {
    const entry = entries.find(e => e.personId === sh.personId);
    const ok = await upsertElecReading(
      bill, sh.personId, entry.prev, entry.curr,
      roundShare(sh.share),
    );
    if (!ok) return false;
  }
  return true;
}

export async function saveElecMeters(monthKey, personneId, inp, silent = false) {
  if (!isAdmin) return false;
  if (state.personnes.length === 0) { flash("Ajoutez des personnes dans le Référentiel.", true); return false; }

  const bill = await ensureBill(monthKey);
  if (!bill) return false;

  const entry = buildSingleElecEntry(monthKey, bill, personneId, inp);
  if (!entry) return false;

  const ok = await upsertElecReading(bill, personneId, entry.prev, entry.curr, 0);
  if (!ok) return false;

  if (bill.montant_facture_elec != null) {
    const recalcOk = await recalcElecShares(monthKey, true);
    if (!recalcOk) return false;
  }

  if (!silent) flash("Relevé enregistré.");
  return true;
}

export async function saveElecMonth(monthKey, billTotal, personInputs) {
  if (!isAdmin) return false;
  const ok = await saveElecBillTotal(monthKey, billTotal);
  if (!ok) return false;
  for (const p of state.personnes) {
    const inp = personInputs[p.id];
    if (inp && (inp.currMeter || inp.prevMeter)) {
      const meterOk = await saveElecMeters(monthKey, p.id, inp, true);
      if (!meterOk) return false;
    }
  }
  return true;
}

export async function saveWaterMonth(monthKey, billTotal) {
  if (!isAdmin) return false;

  const total = Number(billTotal);
  if (!Number.isFinite(total) || total <= 0) { flash("Facture eau invalide.", true); return false; }

  const bill = await ensureBill(monthKey);
  if (!bill) return false;

  const { error: billErr } = await supabaseClient.from("eau_elec_facture_mois")
    .update({ montant_facture_eau: total, date_modification: new Date().toISOString() })
    .eq("id", bill.id);
  if (billErr) { flash(getErrorMessage(billErr, "Erreur enregistrement facture eau."), true); return false; }
  bill.montant_facture_eau = total;

  flash("Facture eau enregistrée.");
  return true;
}

export async function markElecPaid(monthKey, personneId, paymentMethod = "banque") {
  if (!isAdmin) return false;
  const bill = getBill(monthKey);
  const r = bill ? elecReading(bill.id, personneId) : null;
  if (!r) { flash("Aucune part électricité à payer.", true); return false; }
  if (r.date_paiement) return true;

  const p = state.personnes.find(x => x.id === personneId);
  if (p?.proprietaire_app) {
    await loadWalletData();
    const walletOk = await syncUtilityPayment({
      monthKey,
      personName: personName(p),
      amount: Number(r.montant_part),
      sourceType: "elec_pay",
      refKey: `elec:${r.id}`,
      paymentMethod,
    });
    if (!walletOk) return false;
  }

  const { data, error } = await supabaseClient.from("eau_elec_releve_elec")
    .update({ date_paiement: new Date().toISOString() }).eq("id", r.id).select().single();
  if (error) { flash(getErrorMessage(error, "Erreur paiement électricité."), true); return false; }
  Object.assign(r, data);
  flash("Paiement électricité enregistré.");
  return true;
}

export async function markWaterPaid(monthKey, personneId, paymentMethod = "banque") {
  if (!isAdmin) return false;
  const bill = getBill(monthKey);
  const s = bill ? waterShare(bill.id, personneId) : null;
  if (!s) { flash("Aucune part eau à payer.", true); return false; }
  if (s.date_paiement) return true;

  const p = state.personnes.find(x => x.id === personneId);
  if (p?.proprietaire_app) {
    await loadWalletData();
    const walletOk = await syncUtilityPayment({
      monthKey,
      personName: personName(p),
      amount: Number(s.montant_part),
      sourceType: "water_pay",
      refKey: `water:${s.id}`,
      paymentMethod,
    });
    if (!walletOk) return false;
  }

  const { data, error } = await supabaseClient.from("eau_elec_part_eau")
    .update({ date_paiement: new Date().toISOString() }).eq("id", s.id).select().single();
  if (error) { flash(getErrorMessage(error, "Erreur paiement eau."), true); return false; }
  Object.assign(s, data);
  flash("Paiement eau enregistré.");
  return true;
}

export function recapBadge(recap) {
  if (recap.total <= 0) return { label: "Non saisi", cls: "badge-past" };
  if (recap.elecPaid && recap.waterPaid) return { label: "Payé", cls: "badge-current" };
  if (recap.elecPaid || recap.waterPaid) return { label: "Partiel", cls: "badge-danger" };
  return { label: "En attente", cls: "badge-danger" };
}
