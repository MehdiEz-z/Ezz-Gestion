import { supabaseClient } from "../shared/supabase.js";
import { isAdmin, currentUser } from "../shared/auth.js";
import {
  flash, getErrorMessage, money, getDisplayWeekSegments, findDisplayWeekSegmentForDate, activeMonthKey,
} from "../shared/utils.js";

/** Semaines affichées : passées + active ; pas les semaines futures du mois en cours. */
export function visibleWeekSegments(monthKey) {
  const segments = getDisplayWeekSegments(monthKey);
  if (monthKey !== activeMonthKey()) return segments;
  const today = findDisplayWeekSegmentForDate(new Date(), monthKey);
  if (!today) return segments;
  return segments.filter(seg => seg.periodKey <= today.periodKey);
}

export let state = {
  budgetMois: {},
  budgetSemaine: {},
  periodes: {},
};

export const ui = {
  subTab: "course",
  viewedMonthKey: null,
  monthPanelOpen: false,
  expanded: new Set(),
  modal: null,
};

function periodeKey(type, cle) {
  return `${type}:${cle}`;
}

export function getPeriodeState(type, cle) {
  const row = state.periodes[periodeKey(type, cle)];
  return row
    ? { consomme: Number(row.consomme_total) || 0, cloture_le: row.cloture_le }
    : { consomme: 0, cloture_le: null };
}

export function isPeriodClosed(type, cle) {
  return !!getPeriodeState(type, cle).cloture_le;
}

export function resetState() {
  state = { budgetMois: {}, budgetSemaine: {}, periodes: {} };
  ui.expanded.clear();
  ui.modal = null;
}

export async function fetchStateFromSupabase() {
  if (!currentUser) return;
  const [bm, bs, periodes] = await Promise.all([
    supabaseClient.from("course_budget_mois").select("*"),
    supabaseClient.from("course_budget_semaine").select("*"),
    supabaseClient.from("course_periode_consommation").select("*"),
  ]);
  if (bm.error) {
    flash(getErrorMessage(bm.error, "Erreur budgets mois. Exécutez supabase/courses.sql."), true);
    state.budgetMois = {};
  } else {
    state.budgetMois = {};
    for (const r of bm.data || []) state.budgetMois[r.mois_cle] = Number(r.montant);
  }
  if (bs.error) {
    flash(getErrorMessage(bs.error, "Erreur budgets semaine."), true);
    state.budgetSemaine = {};
  } else {
    state.budgetSemaine = {};
    for (const r of bs.data || []) state.budgetSemaine[r.semaine_debut] = Number(r.montant);
  }
  if (periodes.error) {
    flash(getErrorMessage(periodes.error, "Erreur consommations courses."), true);
    state.periodes = {};
  } else {
    state.periodes = {};
    for (const r of periodes.data || []) {
      state.periodes[periodeKey(r.type_periode, r.cle_periode)] = r;
    }
  }
}

export function monthBudget(monthKey) {
  const v = state.budgetMois[monthKey];
  return v === undefined ? undefined : Number(v);
}

export function weekBudget(isoWeekStart) {
  const v = state.budgetSemaine[isoWeekStart];
  return v === undefined ? undefined : Number(v);
}

export function monthSpentTotal(monthKey) {
  return getPeriodeState("mensuel", monthKey).consomme;
}

export function weekSpentTotal(isoWeekStart) {
  return getPeriodeState("hebdo", isoWeekStart).consomme;
}

export function courseTotalsSnapshot(monthKey) {
  const mb = monthBudget(monthKey) ?? 0;
  let budget = mb;
  let consomme = monthSpentTotal(monthKey);
  let reste = Math.max(0, mb - monthSpentTotal(monthKey));

  for (const seg of visibleWeekSegments(monthKey)) {
    const wb = weekBudget(seg.periodKey) ?? 0;
    const wc = weekSpentTotal(seg.periodKey);
    budget += wb;
    consomme += wc;
    reste += Math.max(0, wb - wc);
  }
  return { budget, consomme, reste };
}

export function canAddPeriodConsumption(type, cle, additional = 0) {
  if (isPeriodClosed(type, cle)) return false;
  if (type === "mensuel") {
    const budget = monthBudget(cle);
    if (budget == null) return false;
    return monthSpentTotal(cle) + additional <= budget;
  }
  const budget = weekBudget(cle);
  if (budget == null) return false;
  return weekSpentTotal(cle) + additional <= budget;
}

function checkBudgetAlert(type, cle) {
  if (type === "mensuel") {
    const budget = monthBudget(cle);
    if (budget == null) return;
    if (monthSpentTotal(cle) > budget) flash("Alerte : budget mensuel dépassé !", true);
  } else {
    const budget = weekBudget(cle);
    if (budget == null) return;
    if (weekSpentTotal(cle) > budget) flash("Alerte : budget hebdo dépassé !", true);
  }
}

export async function setMonthBudget(monthKey, amount) {
  if (!isAdmin) return false;
  if (isPeriodClosed("mensuel", monthKey)) {
    flash("Mois clôturé : budget non modifiable.", true);
    return false;
  }
  const consumed = monthSpentTotal(monthKey);
  if (amount < consumed) {
    flash(`Impossible : budget (${money(amount)} DH) inférieur au consommé (${money(consumed)} DH).`, true);
    return false;
  }
  const now = new Date().toISOString();
  const { error } = await supabaseClient.from("course_budget_mois")
    .upsert({ mois_cle: monthKey, montant: amount, date_modification: now });
  if (error) { flash(getErrorMessage(error, "Erreur budget mensuel."), true); return false; }
  state.budgetMois[monthKey] = amount;
  flash("Budget mensuel enregistré.");
  return true;
}

export async function setWeekBudget(isoWeekStart, amount) {
  if (!isAdmin) return false;
  if (isPeriodClosed("hebdo", isoWeekStart)) {
    flash("Semaine clôturée : budget non modifiable.", true);
    return false;
  }
  const consumed = weekSpentTotal(isoWeekStart);
  if (amount < consumed) {
    flash(`Impossible : budget (${money(amount)} DH) inférieur au consommé (${money(consumed)} DH).`, true);
    return false;
  }
  const now = new Date().toISOString();
  const { error } = await supabaseClient.from("course_budget_semaine")
    .upsert({ semaine_debut: isoWeekStart, montant: amount, date_modification: now });
  if (error) { flash(getErrorMessage(error, "Erreur budget hebdo."), true); return false; }
  state.budgetSemaine[isoWeekStart] = amount;
  flash("Budget hebdo enregistré.");
  return true;
}

async function upsertConsumptionTotal(type, cle, newTotal) {
  const cloture = getPeriodeState(type, cle).cloture_le;
  const now = new Date().toISOString();
  const { data, error } = await supabaseClient.from("course_periode_consommation")
    .upsert({
      type_periode: type,
      cle_periode: cle,
      consomme_total: newTotal,
      cloture_le: cloture,
      date_modification: now,
    }, { onConflict: "type_periode,cle_periode" })
    .select()
    .single();
  if (error) {
    flash(getErrorMessage(error, "Erreur consommation."), true);
    return false;
  }
  state.periodes[periodeKey(type, cle)] = data;
  return true;
}

/** @param {"in"|"out"} sign */
export async function applyPeriodConsumption(type, cle, sign, amount) {
  if (!isAdmin) return false;
  if (isPeriodClosed(type, cle)) {
    flash("Période clôturée.", true);
    return false;
  }
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) {
    flash("Montant invalide.", true);
    return false;
  }
  if (type === "mensuel" && monthBudget(cle) == null) {
    flash("Définis d'abord le budget mensuel.", true);
    return false;
  }
  if (type === "hebdo" && weekBudget(cle) == null) {
    flash("Définis d'abord le budget de la semaine.", true);
    return false;
  }
  const prev = type === "mensuel" ? monthSpentTotal(cle) : weekSpentTotal(cle);

  if (sign === "in") {
    if (!canAddPeriodConsumption(type, cle, amt)) {
      flash(type === "mensuel"
        ? "Le montant dépasse le budget mensuel."
        : "Le montant dépasse le budget de la semaine.", true);
      return false;
    }
    const ok = await upsertConsumptionTotal(type, cle, prev + amt);
    if (!ok) return false;
    checkBudgetAlert(type, cle);
    flash("Consommation ajoutée.");
    return true;
  }

  if (amt > prev + 0.001) {
    flash(`Le montant dépasse le consommé (${money(prev)} DH).`, true);
    return false;
  }
  const ok = await upsertConsumptionTotal(type, cle, Math.max(0, prev - amt));
  if (!ok) return false;
  flash("Consommation retirée.");
  return true;
}

export async function closePeriod(type, cle) {
  if (!isAdmin) return false;
  if (isPeriodClosed(type, cle)) {
    flash("Période déjà clôturée.", true);
    return false;
  }
  if (type === "mensuel" && monthBudget(cle) == null) {
    flash("Budget mensuel non défini.", true);
    return false;
  }
  if (type === "hebdo" && weekBudget(cle) == null) {
    flash("Budget semaine non défini.", true);
    return false;
  }
  const consumed = type === "mensuel" ? monthSpentTotal(cle) : weekSpentTotal(cle);
  const now = new Date().toISOString();
  const { data, error } = await supabaseClient.from("course_periode_consommation")
    .upsert({
      type_periode: type,
      cle_periode: cle,
      consomme_total: consumed,
      cloture_le: now,
      date_modification: now,
    }, { onConflict: "type_periode,cle_periode" })
    .select()
    .single();
  if (error) { flash(getErrorMessage(error, "Erreur clôture."), true); return false; }
  state.periodes[periodeKey(type, cle)] = data;
  flash(type === "mensuel" ? "Mois clôturé." : "Semaine clôturée.");
  return true;
}
