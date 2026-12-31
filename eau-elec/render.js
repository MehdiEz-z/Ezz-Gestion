import {
  state, ui,
  personName, getBill, personGlobalSummary,
  hasUtilityAppOwner,
} from "./data.js";
import { isAdmin } from "../shared/auth.js";
import {
  activeMonthKey, esc, EAU_START_MONTH, monthChipLabel, monthLabel,
  monthsRangeFrom, money,
} from "../shared/utils.js";
import { preserveScroll } from "../shared/ui-persist.js";

function renderDualProgress(paid, total, paidElec, paidWater) {
  const pct = total > 0 ? Math.min(100, (paid / total) * 100) : 0;
  const elecPct = total > 0 ? Math.min(100, (paidElec / total) * 100) : 0;
  const waterPct = total > 0 ? Math.min(100 - elecPct, (paidWater / total) * 100) : 0;
  return `
    <div class="progress-row">
      <div class="progress-track progress-dual">
        <div class="progress-seg progress-cnss" style="width:${elecPct}%"></div>
        <div class="progress-seg progress-ass" style="width:${waterPct}%"></div>
      </div>
    </div>
    <div class="progress-legend">
      <span><i class="dot dot-cnss"></i> Électricité ${money(paidElec)} DH</span>
      <span><i class="dot dot-ass"></i> Eau ${money(paidWater)} DH</span>
      <span><i class="dot dot-paid"></i> ${money(paid)} DH</span>
    </div>`;
}

function renderExpandableAddCard(key, title, bodyHtml) {
  const open = ui.expanded.has(key);
  return `
    <div class="card card-add">
      <div class="card-head" data-action="toggle-card" data-key="${key}">
        <div class="card-title">${title}</div>
        <span class="chevron">${open ? "▲" : "▼"}</span>
      </div>
      <div class="card-body ${open ? "open" : ""}">${bodyHtml}</div>
    </div>`;
}

function renderPersonSummaryCard(p) {
  const s = personGlobalSummary(p.id);
  return `
    <div class="card" style="border-color:var(--month)">
      <div class="card-head">
        <div>
          <div class="card-title" style="color:var(--month)">Charge à payer</div>
          <span class="badge badge-current">${esc(personName(p))}</span>
        </div>
        <div class="card-preview" style="text-align:right">
          <div><span class="small-label">Électricité :</span> ${money(s.totalElec)} DH</div>
          <div><span class="small-label">Eau :</span> ${money(s.totalWater)} DH</div>
        </div>
      </div>
      <div class="card-body open">
        ${renderDualProgress(s.paidTotal, s.grandTotal, s.paidElec, s.paidWater)}
      </div>
    </div>`;
}

function renderSyntheseTab() {
  if (state.personnes.length === 0) {
    return `<div class="small-label">Ajoutez des personnes dans le Référentiel.</div>`;
  }
  return `<div class="stack">${state.personnes.map(renderPersonSummaryCard).join("")}</div>`;
}

function renderPersonRow(p) {
  const showSetOwner = isAdmin && !hasUtilityAppOwner();
  return `
    <li class="list-item">
      <div>
        <div class="list-item-name">${esc(personName(p))}${p.proprietaire_app ? ` <span class="badge badge-current">Propriétaire</span>` : ""}</div>
        <div class="small-label">${esc(p.telephone || "—")}</div>
      </div>
      <div class="list-item-right">
        ${showSetOwner ? `<button class="icon-btn" data-action="set-app-owner" data-person-id="${p.id}" title="Définir propriétaire app">👤</button>` : ""}
        ${isAdmin ? `<button class="icon-btn edit" data-action="open-edit-person" data-person-id="${p.id}" title="Modifier">✏️</button>` : ""}
      </div>
    </li>`;
}

function renderReferentielTab() {
  const listOpen = ui.expanded.has("ref:persons");
  const addForm = `
    <form class="form-col" data-form="add-person">
      <input class="field" name="prenom" placeholder="Prénom" required />
      <input class="field" name="nom" placeholder="Nom" required />
      <input class="field" name="telephone" placeholder="Numéro de téléphone" />
      <button type="submit" class="btn-primary">Ajouter la personne</button>
    </form>`;

  const ownerHint = isAdmin && state.personnes.length > 1 && !hasUtilityAppOwner()
    ? `<div class="small-label">Définissez le propriétaire de l'app avec 👤 (une seule fois).</div>`
    : "";

  return `
    <div class="stack">
      ${ownerHint}
      ${isAdmin ? renderExpandableAddCard("ref:add-person", "Ajouter une personne", addForm) : ""}
      <div class="card" style="border-color:var(--month)">
        <div class="card-head" data-action="toggle-card" data-key="ref:persons">
          <div class="card-title" style="color:var(--month)">Personnes</div>
          <div style="display:flex;align-items:center;gap:10px">
            <div class="card-preview">${state.personnes.length} personne${state.personnes.length > 1 ? "s" : ""}</div>
            <span class="chevron">${listOpen ? "▲" : "▼"}</span>
          </div>
        </div>
        <div class="card-body ${listOpen ? "open" : ""}">
          ${state.personnes.length === 0
            ? `<div class="small-label">Aucune personne.</div>`
            : `<ul class="list">${state.personnes.map(renderPersonRow).join("")}</ul>`}
        </div>
      </div>
    </div>`;
}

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

function renderEauElecFacturesCard(monthKey) {
  const bill = getBill(monthKey);
  const isCurrentMonth = monthKey === activeMonthKey();
  const elec = bill?.montant_facture_elec != null ? Number(bill.montant_facture_elec) : null;
  const water = bill?.montant_facture_eau != null ? Number(bill.montant_facture_eau) : null;
  const totalFactures = (elec ?? 0) + (water ?? 0);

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
        ${renderBillLine(monthKey, "Eau", water, "save-water-bill", "var(--week)")}
      </div>
    </div>`;
}

function renderFacturesTab() {
  return `<div class="stack">${renderEauElecFacturesCard(ui.viewedMonthKey)}</div>`;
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

function renderModal() {
  const m = ui.modal;
  if (m.type === "edit-person") {
    const p = state.personnes.find(x => x.id === m.personId);
    if (!p) return "";
    return `
      <div class="overlay" data-overlay-close="modal">
        <div class="sheet">
          <div class="sheet-title">Modifier la personne <button class="close-btn" data-action="close-modal">✕</button></div>
          <form class="form-col" data-form="edit-person" data-person-id="${p.id}">
            <input class="field" name="prenom" placeholder="Prénom" value="${esc(p.prenom)}" required />
            <input class="field" name="nom" placeholder="Nom" value="${esc(p.nom)}" required />
            <input class="field" name="telephone" placeholder="Numéro de téléphone" value="${esc(p.telephone || "")}" />
            <button type="submit" class="btn-primary">Enregistrer</button>
          </form>
        </div>
      </div>`;
  }
  return "";
}

export function render() {
  preserveScroll(() => {
  const controls = document.getElementById("maison-controls");
  if (controls) controls.style.display = ui.subTab === "factures" ? "flex" : "none";

  if (ui.subTab === "factures" && ui.viewedMonthKey) {
    document.getElementById("month-btn-label").textContent = monthChipLabel(ui.viewedMonthKey);
  }

  document.getElementById("subtabs").innerHTML = `
    <button class="subtab ${ui.subTab === "synthese" ? "active" : ""}" data-action="set-subtab" data-tab="synthese">Synthèse</button>
    <button class="subtab ${ui.subTab === "referentiel" ? "active" : ""}" data-action="set-subtab" data-tab="referentiel">Référentiel</button>
    <button class="subtab ${ui.subTab === "factures" ? "active" : ""}" data-action="set-subtab" data-tab="factures">Factures</button>`;

  const main = document.getElementById("main");
  if (ui.subTab === "synthese") main.innerHTML = renderSyntheseTab();
  else if (ui.subTab === "referentiel") main.innerHTML = renderReferentielTab();
  else main.innerHTML = renderFacturesTab();

  document.getElementById("modal-root").innerHTML =
    ui.monthPanelOpen ? renderMonthPanel() : (ui.modal ? renderModal() : "");
  });
}
