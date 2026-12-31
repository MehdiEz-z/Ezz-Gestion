import {
  state, ui,
  personName, getBill, elecReading, waterShare,
  getPrevMeter, calcElecConso, isFirstEauMonth,
  monthElecStatus, monthWaterStatus, personRecap,
} from "./data.js";
import { isAdmin } from "../shared/auth.js";
import {
  activeMonthKey, esc, EAU_START_MONTH, monthChipLabel, monthLabel, monthsRangeFrom, money, previousMonthKey,
} from "../shared/utils.js";
import { preserveScroll } from "../shared/ui-persist.js";

function renderUtilityKvRow(label, value, bold = false) {
  return `
    <div class="utility-kv-row${bold ? " utility-kv-row-bold" : ""}">
      <span>${label}</span>
      <span>${value}</span>
    </div>`;
}

function cardOpen(toggleKey) {
  return ui.expanded.has(toggleKey);
}

function renderMonthCardHead(title, titleColor, monthKey, status, toggleKey, billAmount) {
  const open = cardOpen(toggleKey);
  const badgeHtml = status.label === "Mois en cours"
    ? `<span class="badge ${status.cls}">${esc(status.label)}</span>`
    : "";
  const montant = billAmount != null ? Number(billAmount) : 0;
  return `
    <div class="card-head course-period-card-head" data-action="toggle-card" data-key="${toggleKey}">
      <div class="course-period-top">
        <div class="course-period-left">
          <div class="card-title" style="color:${titleColor}">${title}</div>
          <div class="card-range">${monthLabel(monthKey)}</div>
          ${badgeHtml ? `<div class="course-period-badges">${badgeHtml}</div>` : ""}
        </div>
        <div class="course-period-preview-wrap">
          <div class="card-preview">Montant : ${money(montant)} DH</div>
          <span class="chevron">${open ? "▲" : "▼"}</span>
        </div>
      </div>
    </div>`;
}

function renderPersonHead(name, partDh, titleColor) {
  const partHtml = partDh != null
    ? `<span class="utility-person-part">${money(partDh)} DH</span>`
    : `<span class="utility-person-part"></span>`;
  return `
    <div class="utility-person-head">
      <span class="utility-person-name" style="color:${titleColor}">${esc(name)}</span>
      ${partHtml}
    </div>`;
}

function renderSimpleCardHead(title, toggleKey) {
  const open = cardOpen(toggleKey);
  return `
    <div class="card-head" data-action="toggle-card" data-key="${toggleKey}">
      <div class="card-title">${title}</div>
      <span class="chevron">${open ? "▲" : "▼"}</span>
    </div>`;
}

function renderBillForm(monthKey, formName, colorVar, placeholder = "Montant facture") {
  return `
    <form class="inline-form" data-form="${formName}" data-month-key="${monthKey}" style="margin-bottom:8px">
      <input class="field" name="bill_total" type="number" min="0" step="0.01" placeholder="${placeholder}" required />
      <button type="submit" class="btn-check" style="background:${colorVar}" title="Enregistrer">✓</button>
    </form>`;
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
  const partDh = billElec != null ? Number(r?.montant_part ?? 0) : null;
  const conso = prevKnown != null && currKnown != null ? calcElecConso(prevKnown, currKnown) : null;
  const prevLbl = monthLabel(previousMonthKey(monthKey));
  const currLbl = monthLabel(monthKey);

  let body = "";
  if (currKnown != null) {
    body = `
      ${renderUtilityKvRow(`Relevé ${prevLbl} :`, prevKnown != null ? String(prevKnown) : "—")}
      ${renderUtilityKvRow(`Relevé ${currLbl} :`, String(currKnown))}
      ${renderUtilityKvRow("Conso :", conso != null ? `${conso} kWh` : "—")}`;
  } else if (!isAdmin || billElec == null) {
    body = `<div class="small-label">${billElec == null ? "Saisissez le montant facture ci-dessous." : "Relevé non saisi."}</div>`;
  } else {
    body = `
      ${first
    ? `<form class="form-col" data-form="save-elec-meter" data-month-key="${monthKey}" data-person-id="${p.id}" style="gap:8px;margin-bottom:8px">
          <input class="field" name="prev_meter" type="number" min="0" step="0.01" placeholder="Relevé ${prevLbl}" required />
          <div class="inline-form">
            <input class="field" name="curr_meter" type="number" min="0" step="0.01" placeholder="Relevé ${currLbl}" required />
            <button type="submit" class="btn-check" style="background:var(--month)" title="Enregistrer">✓</button>
          </div>
        </form>`
    : `${prevKnown != null ? renderUtilityKvRow(`Relevé ${prevLbl} :`, String(prevKnown)) : ""}
        <form class="inline-form" data-form="save-elec-meter" data-month-key="${monthKey}" data-person-id="${p.id}">
          <input class="field" name="curr_meter" type="number" min="0" step="0.01" placeholder="Relevé ${currLbl}" required />
          <button type="submit" class="btn-check" style="background:var(--month)" title="Enregistrer">✓</button>
        </form>`}`;
  }

  return `
    <div class="reimb-block utility-meter-col" style="border-color:var(--month)">
      ${renderPersonHead(personName(p), partDh, "var(--month)")}
      ${body}
    </div>`;
}

function renderElecCard(monthKey) {
  const bill = getBill(monthKey);
  const elec = bill?.montant_facture_elec != null ? Number(bill.montant_facture_elec) : null;
  const status = monthElecStatus(monthKey);

  const billBlock = elec == null && isAdmin
    ? renderBillForm(monthKey, "save-elec-bill", "var(--month)")
    : "";

  const persons = state.personnes.length === 0
    ? `<div class="small-label">Personnes non chargées.</div>`
    : `<div class="utility-person-stack">${state.personnes.map(p => renderElecPersonBlock(monthKey, p)).join("")}</div>`;

  const key = "util:elec";
  return `
    <div class="card" style="border-color:var(--month)">
      ${renderMonthCardHead("Électricité", "var(--month)", monthKey, status, key, elec)}
      <div class="card-body ${cardOpen(key) ? "open" : ""}">
        ${billBlock}
        ${persons}
      </div>
    </div>`;
}

function renderWaterPersonBlock(monthKey, p) {
  const bill = getBill(monthKey);
  const s = bill ? waterShare(bill.id, p.id) : null;
  const waterTotal = bill?.montant_facture_eau != null;
  const partDh = waterTotal ? Number(s?.montant_part ?? 0) : null;

  return `
    <div class="reimb-block" style="border-color:var(--week)">
      ${renderPersonHead(personName(p), partDh, "var(--week)")}
      ${!waterTotal ? `<div class="small-label">Saisissez le montant facture ci-dessous.</div>` : ""}
    </div>`;
}

function renderWaterCard(monthKey) {
  const bill = getBill(monthKey);
  const water = bill?.montant_facture_eau != null ? Number(bill.montant_facture_eau) : null;
  const status = monthWaterStatus(monthKey);

  const billBlock = water == null && isAdmin
    ? renderBillForm(monthKey, "save-water-bill", "var(--week)")
    : "";

  const persons = state.personnes.length === 0
    ? ""
    : `<div class="utility-person-stack">${state.personnes.map(p => renderWaterPersonBlock(monthKey, p)).join("")}</div>`;

  const key = "util:eau";
  return `
    <div class="card" style="border-color:var(--week)">
      ${renderMonthCardHead("Eau", "var(--week)", monthKey, status, key, water)}
      <div class="card-body ${cardOpen(key) ? "open" : ""}">
        ${billBlock}
        ${persons}
      </div>
    </div>`;
}

function renderRecapCard(monthKey) {
  const key = "util:recap";
  if (state.personnes.length === 0) {
    return `
      <div class="card">
        ${renderSimpleCardHead("Récapitulatif", key)}
        <div class="card-body ${cardOpen(key) ? "open" : ""}"><div class="small-label">Aucune personne.</div></div>
      </div>`;
  }

  const rows = state.personnes.map((p, i) => {
    const recap = personRecap(monthKey, p.id);
    const sep = i > 0 ? `<hr class="utility-recap-sep">` : "";
    return `
      ${sep}
      <div class="utility-recap-row">
        <div class="utility-recap-inner">
          <div class="utility-recap-section-title">${esc(personName(p))}</div>
          ${renderUtilityKvRow("Électricité", `${money(recap.elec)} DH`)}
          ${renderUtilityKvRow("Eau", `${money(recap.water)} DH`)}
          ${renderUtilityKvRow("Total", `${money(recap.total)} DH`, true)}
        </div>
      </div>`;
  }).join("");

  return `
    <div class="card">
      ${renderSimpleCardHead("Récapitulatif", key)}
      <div class="card-body ${cardOpen(key) ? "open" : ""}">${rows}</div>
    </div>`;
}

function renderFacturesView(monthKey) {
  return `
    <div class="stack">
      ${renderElecCard(monthKey)}
      ${renderWaterCard(monthKey)}
      ${renderRecapCard(monthKey)}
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
      main.innerHTML = renderFacturesView(monthKey);
    } catch (err) {
      console.error("eau-elec render", err);
      main.innerHTML = `<div class="stack"><div class="small-label">Erreur affichage. Rechargez la page.</div></div>`;
    }
  }

  const modalRoot = document.getElementById("modal-root");
  if (modalRoot) modalRoot.innerHTML = ui.monthPanelOpen ? renderMonthPanel() : "";
  });
}
