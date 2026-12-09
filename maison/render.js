import {
  ui,
  monthSpentTotal, weekSpentTotal, courseTotalsSnapshot,
  isPeriodClosed, monthBudget, weekBudget,
  canAddPeriodConsumption, visibleWeekSegments,
  getProduitsFiltered, getProduit,
} from "./data.js";
import { isAdmin } from "../shared/auth.js";
import {
  activeMonthKey, esc, formatDateShort,
  getDisplayWeekSegments, findDisplayWeekSegmentForDate, monthChipLabel,
  monthLabel, monthsRangeFrom, money, toISO, COURSE_START_MONTH,
} from "../shared/utils.js";
import { preserveScroll } from "../shared/ui-persist.js";

function weekSegmentStatus(seg, monthKey, isActiveMonth) {
  if (!isActiveMonth) return "past";
  const todayDisplay = findDisplayWeekSegmentForDate(new Date(), monthKey);
  if (!todayDisplay) return "past";
  if (seg.periodKey === todayDisplay.periodKey) return "current";
  if (seg.periodKey < todayDisplay.periodKey) return "past";
  return "future";
}

function lastDayOfMonthKey(monthKey) {
  const [y, m] = monthKey.split("-").map(Number);
  return new Date(y, m, 0);
}

function isPeriodEndReached(endDate) {
  return toISO(new Date()) >= toISO(endDate);
}

export function render() {
  preserveScroll(() => {
    const controls = document.getElementById("maison-controls");
    if (controls) controls.style.display = "flex";

    document.getElementById("header-title").textContent = "Courses & Dépenses";
    document.getElementById("month-btn-label").textContent = monthChipLabel(ui.viewedMonthKey);
    document.getElementById("subtabs").innerHTML = `
      <button type="button" class="subtab ${ui.subTab === "course" ? "active" : ""}" data-action="set-subtab" data-tab="course">Courses</button>
      <button type="button" class="subtab ${ui.subTab === "depenses" ? "active" : ""}" data-action="set-subtab" data-tab="depenses">Dépenses</button>`;

    const main = document.getElementById("main");
    if (ui.subTab === "depenses") {
      main.innerHTML = `<div class="stack"><div class="card"><div class="card-body open"><div class="small-label">Bloc Dépenses — à venir.</div></div></div></div>`;
    } else {
      main.innerHTML = renderCourseTab(ui.viewedMonthKey);
    }
    document.getElementById("modal-root").innerHTML =
      ui.monthPanelOpen ? renderMonthPanel() : (ui.modal ? renderModal() : "");
  });
}

function renderBudgetProgress(budget, total, colorVar) {
  const b = Number(budget) || 0;
  const pct = b > 0 ? Math.min(100, (total / b) * 100) : 0;
  const over = b > 0 && total > b;
  return `
    <div class="progress-row">
      <div class="progress-track">
        <div class="progress-fill" style="width:${pct}%;background:${over ? "var(--danger)" : colorVar}"></div>
      </div>
    </div>`;
}

function renderPeriodActions(type, cle, { budget, consumed, showEdit, showClose, canAdd, canSubtract }) {
  if (!isAdmin) return "";
  const periodType = type === "month" ? "mensuel" : "hebdo";
  const attrs = type === "month"
    ? `data-period-type="mensuel" data-period-key="${esc(cle)}"`
    : `data-period-type="hebdo" data-period-key="${esc(cle)}"`;
  const editAttrs = type === "month"
    ? `data-action="open-edit-budget" data-budget-type="month" data-month-key="${cle}"`
    : `data-action="open-edit-budget" data-budget-type="week" data-week-start="${cle}"`;

  let budgetBtn = "";
  if (showClose) {
    budgetBtn = `<button type="button" class="icon-btn" data-action="open-close-period" ${attrs} title="Clôturer">🔒</button>`;
  } else if (showEdit) {
    budgetBtn = `<button type="button" class="icon-btn edit" ${editAttrs} title="Modifier le budget">✏️</button>`;
  }

  const amountBtns = budget != null ? `
    <button type="button" class="icon-btn add" data-action="open-course-amount" data-sign="in" ${attrs} title="Ajouter conso" ${canAdd ? "" : "disabled"}>＋</button>
    <button type="button" class="icon-btn" data-action="open-course-amount" data-sign="out" ${attrs} title="Retirer conso" ${canSubtract ? "" : "disabled"}>−</button>
  ` : "";

  return `<div class="item-actions">${budgetBtn}${amountBtns}</div>`;
}

function renderCourseSummaryCard(monthKey) {
  const s = courseTotalsSnapshot(monthKey);
  const denom = s.budget > 0 ? s.budget : (s.consomme || 1);
  const pct = s.budget > 0 ? Math.min(100, (s.consomme / denom) * 100) : 0;

  return `
    <div class="card" style="border-color:var(--month)">
      <div class="card-head">
        <div class="card-title" style="color:var(--month)">Total courses</div>
        <div class="card-preview" style="text-align:right">
          Budget : ${money(s.budget)} DH<br>
          Consommé : ${money(s.consomme)} DH<br>
          <span class="small-label success">Reste : ${money(s.reste)} DH</span>
        </div>
      </div>
      <div class="card-body open">
        <div class="progress-row">
          <div class="progress-track">
            <div class="progress-fill" style="width:${pct}%;background:var(--month)"></div>
          </div>
        </div>
      </div>
    </div>`;
}

function renderMonthCard(monthKey) {
  const isActiveMonth = monthKey === activeMonthKey();
  const budget = monthBudget(monthKey);
  const consumed = monthSpentTotal(monthKey);
  const closed = isPeriodClosed("mensuel", monthKey);
  const canClose = !closed && budget != null && isPeriodEndReached(lastDayOfMonthKey(monthKey));
  const showEdit = !closed && !canClose && isAdmin && isActiveMonth;
  const canAdd = !closed && budget != null && canAddPeriodConsumption("mensuel", monthKey);
  const canSubtract = !closed && consumed > 0.001;

  const badges = [
    isActiveMonth && !closed ? `<span class="badge badge-current">Mois en cours</span>` : "",
    closed ? `<span class="badge badge-past">Clôturé</span>` : "",
    budget != null && consumed > Number(budget) ? `<span class="badge badge-danger">Dépassé</span>` : "",
  ].filter(Boolean).join(" ");

  if (closed) {
    return `
      <div class="card" style="border-color:var(--month)">
        <div class="card-head course-period-card-head">
          <div class="course-period-top">
            <div class="course-period-left">
              <div class="card-title" style="color:var(--month)">Budget mensuel</div>
              <div class="card-range">${monthLabel(monthKey)}</div>
              <div class="course-period-badges">${badges}</div>
            </div>
            <div class="card-preview">
              ${budget != null ? `${money(budget)} DH` : `${money(0)} DH`}<br>
              <span class="small-label">Consommé : ${money(consumed)} DH</span>
            </div>
          </div>
        </div>
      </div>`;
  }

  return `
    <div class="card" style="border-color:var(--month)">
      <div class="card-head course-period-card-head">
        <div class="course-period-top">
          <div class="course-period-left">
            <div class="card-title" style="color:var(--month)">Budget mensuel</div>
            <div class="card-range">${monthLabel(monthKey)}</div>
            <div class="course-period-badges">${badges}</div>
          </div>
          <div class="card-preview">
            ${budget != null ? `${money(budget)} DH` : `${money(0)} DH`}<br>
            <span class="small-label">Consommé : ${money(consumed)} DH</span>
          </div>
        </div>
        ${budget != null ? `<div class="course-period-progress">${renderBudgetProgress(budget, consumed, "var(--month)")}</div>` : ""}
      </div>
      <div class="card-body open">
        <li class="item-row" style="list-style:none">
          <div class="item-name">${budget == null ? "Budget non défini" : `Reste : ${money(Math.max(0, budget - consumed))} DH`}</div>
          ${renderPeriodActions("month", monthKey, { budget, consumed, showEdit, showClose: canClose, canAdd, canSubtract })}
        </li>
      </div>
    </div>`;
}

function renderWeekCard(seg, monthKey, isActiveMonth) {
  const isoWs = seg.periodKey;
  const n = seg.number;
  const status = weekSegmentStatus(seg, monthKey, isActiveMonth);
  const closed = isPeriodClosed("hebdo", isoWs);
  const budget = weekBudget(isoWs);
  const consumed = weekSpentTotal(isoWs);

  if (status === "future") return "";

  const canClose = !closed && budget != null && isPeriodEndReached(seg.end);
  const showEdit = !closed && !canClose && status === "current" && isAdmin;
  const showEditNoBudget = !closed && budget == null && status === "current" && isAdmin;
  const canAdd = !closed && budget != null && canAddPeriodConsumption("hebdo", isoWs);
  const canSubtract = !closed && consumed > 0.001;

  const badges = [
    status === "current" && !closed ? `<span class="badge badge-current">Semaine active</span>` : "",
    closed ? `<span class="badge badge-past">Clôturé</span>` : "",
    budget != null && consumed > Number(budget) ? `<span class="badge badge-danger">Dépassé</span>` : "",
  ].filter(Boolean).join(" ");

  if (closed) {
    return `
      <div class="card disabled" style="border-color:var(--week)">
        <div class="card-head course-period-card-head">
          <div class="course-period-top">
            <div class="course-period-left">
              <div class="card-title" style="color:var(--week)">Semaine ${n}</div>
              <div class="card-range">${formatDateShort(seg.start)} → ${formatDateShort(seg.end)}</div>
              <div class="course-period-badges">${badges}</div>
            </div>
            <div class="card-preview">
              ${money(budget ?? 0)} DH<br>
              <span class="small-label">Consommé : ${money(consumed)} DH</span>
            </div>
          </div>
        </div>
      </div>`;
  }

  return `
    <div class="card" style="border-color:var(--week)">
      <div class="card-head course-period-card-head">
        <div class="course-period-top">
          <div class="course-period-left">
            <div class="card-title" style="color:var(--week)">Semaine ${n}</div>
            <div class="card-range">${formatDateShort(seg.start)} → ${formatDateShort(seg.end)}</div>
            <div class="course-period-badges">${badges}</div>
          </div>
          <div class="card-preview">
            ${money(budget ?? 0)} DH<br>
            <span class="small-label">Consommé : ${money(consumed)} DH</span>
          </div>
        </div>
        ${budget != null ? `<div class="course-period-progress">${renderBudgetProgress(budget, consumed, "var(--week)")}</div>` : ""}
      </div>
      <div class="card-body open">
        <li class="item-row" style="list-style:none">
          <div class="item-name">${budget == null ? "Budget non défini" : `Reste : ${money(Math.max(0, budget - consumed))} DH`}</div>
          ${renderPeriodActions("week", isoWs, {
    budget,
    consumed,
    showEdit: showEdit || showEditNoBudget,
    showClose: canClose,
    canAdd,
    canSubtract,
  })}
        </li>
      </div>
    </div>`;
}

function renderCourseTab(monthKey) {
  const isActiveMonth = monthKey === activeMonthKey();
  const weekCards = visibleWeekSegments(monthKey)
    .map(seg => renderWeekCard(seg, monthKey, isActiveMonth))
    .join("");
  return `<div class="stack">${renderCourseSummaryCard(monthKey)}${renderMonthCard(monthKey)}${weekCards}${renderProduitPrixCard()}</div>`;
}

function formatProduitPrix(p) {
  const min = Number(p.prix_min);
  const max = Number(p.prix_max);
  if (min === max) return `${money(min)} DH`;
  return `${money(min)} – ${money(max)} DH`;
}

function renderProduitPrixCard() {
  const list = getProduitsFiltered();
  const addKey = "course-produit-add";
  const addOpen = ui.expanded.has(addKey);
  const addBlock = isAdmin ? `
    <div class="card card-add" style="margin-top:12px">
      <div class="card-head" data-action="toggle-card" data-key="${addKey}">
        <div class="card-title">Ajouter un produit</div>
        <span class="chevron">${addOpen ? "▲" : "▼"}</span>
      </div>
      <div class="card-body ${addOpen ? "open" : ""}">
        <form class="form-col" data-form="add-produit-prix">
          <input class="field" name="nom" placeholder="Nom du produit" dir="auto" required />
          <input class="field" name="prix" type="number" min="0" step="0.01" placeholder="Prix (DH)" required />
          <button type="submit" class="btn-primary">Enregistrer</button>
        </form>
      </div>
    </div>` : "";

  const rows = list.length === 0
    ? `<div class="small-label">Aucun produit${ui.produitSearch.trim() ? " pour cette recherche" : ""}.</div>`
    : `<ul class="list">${list.map(p => `
      <li class="item-row">
        <div class="item-name" dir="auto">${esc(p.nom)}</div>
        <div class="item-amount">${formatProduitPrix(p)}</div>
        ${isAdmin ? `
        <div class="item-actions">
          <button type="button" class="icon-btn edit" data-action="open-edit-produit-prix" data-produit-id="${p.id}" title="Mettre à jour le prix">✏️</button>
        </div>` : ""}
      </li>`).join("")}</ul>`;

  return `
    <div class="card">
      <div class="card-head">
        <div class="card-title">Référence prix</div>
        <div class="card-preview small-label">Hors filtre mois</div>
      </div>
      <div class="card-body open">
        <input
          class="field"
          type="search"
          data-input="produit-search"
          placeholder="Rechercher (début du nom, arabe ou français)…"
          dir="auto"
          lang="ar"
          value="${esc(ui.produitSearch)}"
          autocomplete="off"
        />
        ${rows}
        ${addBlock}
      </div>
    </div>`;
}

function renderMonthPanel() {
  const active = activeMonthKey();
  const months = monthsRangeFrom(COURSE_START_MONTH);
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

function periodLabelFromModal(m) {
  if (m.periodType === "mensuel") return "Budget mensuel";
  return "Semaine";
}

function renderModal() {
  const m = ui.modal;
  if (m.type === "confirm-close") return renderConfirmCloseModal(m);
  if (m.type === "edit-budget") return renderEditBudgetModal(m);
  if (m.type === "course-amount") return renderCourseAmountModal(m);
  if (m.type === "edit-produit-prix") return renderEditProduitPrixModal(m);
  return "";
}

function renderEditProduitPrixModal(m) {
  const p = getProduit(m.produitId);
  if (!p) return "";
  return `
    <div class="overlay" data-overlay-close="modal">
      <div class="sheet">
        <div class="sheet-title"><span dir="auto">${esc(p.nom)}</span> <button type="button" class="close-btn" data-action="close-modal">✕</button></div>
        <p class="small-label" style="margin-bottom:12px">Prix actuel : ${formatProduitPrix(p)}</p>
        <form class="form-col" data-form="edit-produit-prix" data-produit-id="${p.id}">
          <input class="field" name="prix" type="number" min="0" step="0.01" placeholder="Nouveau prix constaté (DH)" required autofocus />
          <button type="submit" class="btn-primary">Enregistrer</button>
        </form>
      </div>
    </div>`;
}

function renderCourseAmountModal(m) {
  const isIn = m.sign === "in";
  const title = periodLabelFromModal(m);
  return `
    <div class="overlay" data-overlay-close="modal">
      <div class="sheet">
        <div class="sheet-title">${title} <button type="button" class="close-btn" data-action="close-modal">✕</button></div>
        <p class="small-label" style="margin-bottom:12px">${isIn ? "Ajouter consommation" : "Retirer consommation"}</p>
        <form class="form-col" data-form="course-amount" data-period-type="${m.periodType}" data-period-key="${esc(m.periodKey)}" data-sign="${m.sign}">
          <input class="field" name="amount" type="number" min="0.01" step="0.01" placeholder="Montant" required autofocus />
          <button type="submit" class="btn-primary">Enregistrer</button>
        </form>
      </div>
    </div>`;
}

function renderEditBudgetModal(m) {
  const isMonth = m.budgetType === "month";
  const current = isMonth ? monthBudget(m.monthKey) : weekBudget(m.weekStart);
  const title = isMonth ? "Budget mensuel" : "Budget hebdo";
  const val = current !== undefined ? current : "";
  return `
    <div class="overlay" data-overlay-close="modal">
      <div class="sheet">
        <div class="sheet-title">${title} <button class="close-btn" data-action="close-modal">✕</button></div>
        <form class="form-col" data-form="edit-budget" data-budget-type="${m.budgetType}" ${isMonth ? `data-month-key="${m.monthKey}"` : `data-week-start="${m.weekStart}"`}>
          <input class="field" name="amount" type="number" min="0" step="0.01" value="${val}" placeholder="Budget en DH" required />
          <button type="submit" class="btn-primary">Enregistrer</button>
        </form>
      </div>
    </div>`;
}

function renderConfirmCloseModal(m) {
  const label = m.periodType === "mensuel" ? "ce mois" : "cette semaine";
  return `
    <div class="overlay" data-overlay-close="modal">
      <div class="sheet">
        <div class="sheet-title">Clôturer la période</div>
        <p class="confirm-text">Après clôture, <strong>aucune modification</strong> ne sera possible sur ${label}. Confirmer ?</p>
        <div class="btn-row">
          <button type="button" class="btn-primary" data-action="confirm-close-period" data-period-type="${m.periodType}" data-period-key="${esc(m.periodKey)}">Clôturer</button>
          <button type="button" class="btn-secondary" data-action="close-modal">Annuler</button>
        </div>
      </div>
    </div>`;
}
