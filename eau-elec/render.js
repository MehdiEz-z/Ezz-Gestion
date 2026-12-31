import {
  state, ui,
  personName, getBill, elecReading, waterShare,
  getPrevMeter, calcElecConso, isFirstEauMonth, previousMonthKey,
} from "./data.js";
import { isAdmin } from "../shared/auth.js";
import {
  activeMonthKey, esc, EAU_START_MONTH, monthChipLabel, monthLabel, monthsRangeFrom, money,
} from "../shared/utils.js";
import { preserveScroll } from "../shared/ui-persist.js";

function renderUtilityKvRow(label, value, bold = false) {
  return `
    <div class="utility-kv-row${bold ? " utility-kv-row-bold" : ""}">
      <span>${label}</span>
      <span>${value}</span>
    </div>`;
}

function renderBillLine(monthKey, label, total, formName, colorVar) {
  if (total != null) {
    return `
      <div style="margin-bottom:16px">
        <div class="small-label" style="margin-bottom:6px;color:${colorVar}">${label}</div>
        ${renderUtilityKvRow("Facture :", `${money(total)} DH`, true)}
      </div>`;
  }
  if (!isAdmin) {
    return `
      <div style="margin-bottom:16px">
        <div class="small-label" style="margin-bottom:6px;color:${colorVar}">${label}</div>
        ${renderUtilityKvRow("Facture :", "—")}
      </div>`;
  }
  return `
    <div style="margin-bottom:12px">
      <div class="small-label" style="margin-bottom:6px;color:${colorVar}">${label}</div>
      <form class="inline-form" data-form="${formName}" data-month-key="${monthKey}">
        <input class="field" name="bill_total" type="number" min="0" step="0.01" placeholder="Montant facture" required />
        <button type="submit" class="btn-check" style="background:${colorVar}" title="Enregistrer">✓</button>
      </form>
    </div>`;
}

function renderElecPersonBlock(monthKey, p) {
  const bill = getBill(monthKey);
  const r = bill ? elecReading(bill.id, p.id) : null;
  const prevKnown = r?.releve_precedent != null
    ? Number(r.releve_precedent)
    : getPrevMeter(monthKey, p.id);
  const currKnown = r?.releve_courant != null ? Number(r.releve_courant) : null;
  const first = isFirstEauMonth(monthKey);
  const billElec = bill?.montant_facture_elec != null ? Number(bill.montant_facture_elec) : null;
  const part = r && Number(r.montant_part) > 0 ? Number(r.montant_part) : null;
  const conso = prevKnown != null && currKnown != null ? calcElecConso(prevKnown, currKnown) : null;

  const head = `<div class="small-label" style="margin:12px 0 6px;color:var(--month)">${esc(personName(p))}</div>`;

  if (currKnown != null) {
    return `${head}
      ${renderUtilityKvRow(`Relevé ${monthLabel(previousMonthKey(monthKey))} :`, prevKnown != null ? String(prevKnown) : "—")}
      ${renderUtilityKvRow(`Relevé ${monthLabel(monthKey)} :`, String(currKnown))}
      ${renderUtilityKvRow("Consommation :", conso != null ? `${conso} kWh` : "—")}
      ${part != null ? renderUtilityKvRow("Part à payer :", `${money(part)} DH`, true) : ""}`;
  }

  if (!isAdmin || billElec == null) {
    return `${head}<div class="small-label">${billElec == null ? "Saisissez la facture électricité." : "Relevé non saisi."}</div>`;
  }

  return `${head}
    <form class="form-col" data-form="save-elec-meter" data-month-key="${monthKey}" data-person-id="${p.id}" style="gap:8px;margin-bottom:8px">
      ${first
    ? `<input class="field" name="prev_meter" type="number" min="0" step="0.01" placeholder="Relevé ${monthLabel(previousMonthKey(monthKey))}" required />`
    : `<div class="small-label">Relevé ${monthLabel(previousMonthKey(monthKey))} : ${prevKnown != null ? prevKnown : "—"}</div>`}
      <div class="inline-form">
        <input class="field" name="curr_meter" type="number" min="0" step="0.01" placeholder="Relevé ${monthLabel(monthKey)}" required />
        <button type="submit" class="btn-check" style="background:var(--month)" title="Enregistrer">✓</button>
      </div>
    </form>`;
}

function renderWaterPersonParts(monthKey) {
  const bill = getBill(monthKey);
  const total = bill?.montant_facture_eau;
  if (total == null) return "";
  return state.personnes.map(p => {
    const s = bill ? waterShare(bill.id, p.id) : null;
    const part = s ? Number(s.montant_part) : null;
    if (part == null || part <= 0) return "";
    return renderUtilityKvRow(`${esc(personName(p))} :`, `${money(part)} DH`);
  }).join("");
}

function renderEauElecCard(monthKey) {
  const bill = getBill(monthKey);
  const isCurrentMonth = monthKey === activeMonthKey();
  const elec = bill?.montant_facture_elec != null ? Number(bill.montant_facture_elec) : null;
  const water = bill?.montant_facture_eau != null ? Number(bill.montant_facture_eau) : null;
  const totalFactures = (elec ?? 0) + (water ?? 0);

  const elecBlocks = state.personnes.length === 0
    ? `<div class="small-label">Personnes non chargées.</div>`
    : state.personnes.map(p => renderElecPersonBlock(monthKey, p)).join("");

  return `
    <div class="card" style="border-color:var(--ink)">
      <div class="card-head">
        <div>
          <div class="card-title" style="font-size:18px;color:var(--ink)">Eau &amp; Electricité</div>
          <div class="card-range">${monthLabel(monthKey)}</div>
          ${isCurrentMonth ? `<span class="badge badge-current">Mois en cours</span>` : ""}
        </div>
        <div class="card-preview" style="text-align:right">
          Total : ${money(totalFactures)} DH
        </div>
      </div>
      <div class="card-body open">
        ${renderBillLine(monthKey, "Électricité", elec, "save-elec-bill", "var(--month)")}
        <div class="utility-elec-meters">${elecBlocks}</div>
        ${renderBillLine(monthKey, "Eau", water, "save-water-bill", "var(--week)")}
        ${water != null ? renderWaterPersonParts(monthKey) : ""}
      </div>
    </div>`;
}

function renderMonthPanel() {
  const active = activeMonthKey();
  const months = monthsRangeFrom(EAU_START_MONTH);
  return `
    <div class="overlay" data-overlay-close="month">
      <div class="sheet">
        <div class="sheet-title">Choisir un mois <button class="close-btn" data-action="close-month-panel">✕</button></div>
        <div class="chip-row">
          ${months.map(mk => {
    const isFuture = mk > active;
    const isActive = mk === active;
    const isSelected = mk === ui.viewedMonthKey && !isActive;
    const cls = isFuture ? "chip is-disabled" : isActive ? "chip is-active" : isSelected ? "chip is-selected" : "chip";
    return `<button class="${cls}" ${isFuture ? "" : `data-action="select-month" data-month="${mk}"`}>${monthChipLabel(mk)}</button>`;
  }).join("")}
        </div>
      </div>
    </div>`;
}

function viewedMonthOrActive() {
  const mk = ui.viewedMonthKey || activeMonthKey();
  return mk < EAU_START_MONTH ? EAU_START_MONTH : mk;
}

export function render() {
  preserveScroll(() => {
  const monthKey = viewedMonthOrActive();
  ui.viewedMonthKey = monthKey;

  const controls = document.getElementById("maison-controls");
  if (controls) controls.style.display = "flex";

  const monthLabelEl = document.getElementById("month-btn-label");
  if (monthLabelEl) monthLabelEl.textContent = monthChipLabel(monthKey);

  const subtabs = document.getElementById("subtabs");
  if (subtabs) subtabs.innerHTML = "";

  const main = document.getElementById("main");
  if (main) {
    try {
      main.innerHTML = `<div class="stack">${renderEauElecCard(monthKey)}</div>`;
    } catch (err) {
      console.error("eau-elec render", err);
      main.innerHTML = `<div class="stack"><div class="small-label">Erreur affichage. Rechargez la page.</div></div>`;
    }
  }

  const modalRoot = document.getElementById("modal-root");
  if (modalRoot) modalRoot.innerHTML = ui.monthPanelOpen ? renderMonthPanel() : "";
  });
}
