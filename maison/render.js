import {
  ui,
  monthSpentTotal, weekSpentTotal, courseTotalsSnapshot,
  isPeriodClosed, monthBudget, weekBudget,
  canAddPeriodConsumption, visibleWeekSegments,
  getProduitsFiltered, getProduit,
  getDepenseCategoriesForMonth, totalDepensesMonth, getDepenseCategory,
} from "./data.js";
import { isAdmin } from "../shared/auth.js";
import {
  activeMonthKey, esc, formatDateShort,
  getDisplayWeekSegments, findDisplayWeekSegmentForDate, monthChipLabel,
  monthLabel, monthsRangeFrom, money, toISO, COURSE_START_MONTH,
} from "../shared/utils.js";
import { preserveScroll } from "../shared/ui-persist.js";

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

function renderDepenseCategoryRow(c) {
  const bal = Number(c.solde);
  return `
    <li class="item-row">
      <div class="item-name">${esc(c.nom)}</div>
      <div class="item-amount">${money(bal)} DH</div>
      <div class="item-actions">
        ${isAdmin ? `
          <button type="button" class="icon-btn add" data-action="open-depense-amount" data-sign="in" data-category-id="${c.id}" title="Dépense">＋</button>
          <button type="button" class="icon-btn" data-action="open-depense-amount" data-sign="out" data-category-id="${c.id}" title="Correction" ${bal <= 0 ? "disabled" : ""}>−</button>
        ` : ""}
      </div>
    </li>`;
}

function renderDepensesTab(monthKey) {
  const cats = getDepenseCategoriesForMonth(monthKey);
  const total = totalDepensesMonth(monthKey);
  const addKey = `depense-add:${monthKey}`;

  const addForm = `
    <form class="form-col" data-form="add-depense-category" data-mois-cle="${esc(monthKey)}">
      <input class="field" name="nom" placeholder="Nom de la catégorie" required />
      <button type="submit" class="btn-primary">Ajouter</button>
    </form>`;

  const listBlock = cats.length === 0
    ? `<div class="small-label">Aucune catégorie.</div>`
    : `<ul class="list">${cats.map(renderDepenseCategoryRow).join("")}</ul>`;

  return `
    <div class="card" style="border-color:var(--danger)">
      <div class="card-head">
        <div class="card-title" style="color:var(--danger)">Total dépenses</div>
        <div class="card-preview">${money(total)} DH</div>
      </div>
    </div>
    ${isAdmin ? renderExpandableAddCard(addKey, "Ajouter une catégorie", addForm) : ""}
    <div class="card" style="border-color:var(--danger)">
      <div class="card-head">
        <div class="card-title" style="color:var(--danger)">Catégories dépenses</div>
        <div class="card-preview">${cats.length} catégorie${cats.length > 1 ? "s" : ""}</div>
      </div>
      <div class="card-body open">${listBlock}</div>
    </div>`;
}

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
      main.innerHTML = `<div class="stack">${renderDepensesTab(ui.viewedMonthKey)}</div>`;
    } else {
      main.innerHTML = renderCourseTab(ui.viewedMonthKey);
    }
    document.getElementById("modal-root").innerHTML =
      ui.monthPanelOpen ? renderMonthPanel() : (ui.modal ? renderModal() : "");
  });
}

function renderPeriodPreview(budget, consumed) {
  const budgetLine = budget != null ? `${money(budget)} DH` : `${money(0)} DH`;
  let html = `${budgetLine}<br><span class="small-label">Consommé : ${money(consumed)} DH</span>`;
  if (budget != null) {
    html += `<br><span class="small-label success">Reste : ${money(Math.max(0, budget - consumed))} DH</span>`;
  }
  return html;
}

function renderBudgetProgressWithActions(budget, consumed, colorVar, type, cle, actionOpts) {
  const b = Number(budget) || 0;
  const pct = b > 0 ? Math.min(100, (consumed / b) * 100) : 0;
  const over = b > 0 && consumed > b;
  return `
    <div class="progress-edit-row course-period-progress">
      <div class="progress-edit-track">
        <div class="progress-row" style="margin-top:0">
          <div class="progress-track">
            <div class="progress-fill" style="width:${pct}%;background:${over ? "var(--danger)" : colorVar}"></div>
          </div>
        </div>
      </div>
      ${renderPeriodActions(type, cle, actionOpts)}
    </div>`;
}

function renderNoBudgetFooter(type, cle, showEdit) {
  if (!showEdit) return "";
  return `
    <div class="progress-edit-row course-period-progress course-period-no-budget">
      <span class="small-label course-period-no-budget-label">Budget non défini</span>
      ${renderPeriodActions(type, cle, {
    budget: null,
    consumed: 0,
    showEdit,
    showClose: false,
    canAdd: false,
    canSubtract: false,
  })}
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

  const actionOpts = { budget, consumed, showEdit, showClose: canClose, canAdd, canSubtract };

  if (closed) {
    return `
      <div class="card disabled" style="border-color:var(--month)">
        <div class="card-head course-period-card-head">
          <div class="course-period-top">
            <div class="course-period-left">
              <div class="card-title" style="color:var(--month)">Budget mensuel</div>
              <div class="card-range">${monthLabel(monthKey)}</div>
              <div class="course-period-badges">${badges}</div>
            </div>
            <div class="card-preview">${renderPeriodPreview(budget, consumed)}</div>
          </div>
        </div>
      </div>`;
  }

  const footer = budget != null
    ? renderBudgetProgressWithActions(budget, consumed, "var(--month)", "month", monthKey, actionOpts)
    : (isActiveMonth ? renderNoBudgetFooter("month", monthKey, showEdit) : "");

  return `
    <div class="card" style="border-color:var(--month)">
      <div class="card-head course-period-card-head">
        <div class="course-period-top">
          <div class="course-period-left">
            <div class="card-title" style="color:var(--month)">Budget mensuel</div>
            <div class="card-range">${monthLabel(monthKey)}</div>
            <div class="course-period-badges">${badges}</div>
          </div>
          <div class="card-preview">${renderPeriodPreview(budget, consumed)}</div>
        </div>
        ${footer}
      </div>
    </div>`;
}

function renderWeekCard(seg, monthKey, isActiveMonth) {
  const isoWs = seg.periodKey;
  const n = seg.number;
  const status = weekSegmentStatus(seg, monthKey, isActiveMonth);
  const closedDb = isPeriodClosed("hebdo", isoWs);
  const budget = weekBudget(isoWs);
  const consumed = weekSpentTotal(isoWs);
  const implicitClosed = status === "past" && budget == null;
  const closed = closedDb || implicitClosed;

  if (status === "future") return "";

  const canClose = !closed && budget != null && isPeriodEndReached(seg.end);
  const showEdit = !closed && !canClose && status === "current" && isAdmin;
  const canAdd = !closed && budget != null && canAddPeriodConsumption("hebdo", isoWs);
  const canSubtract = !closed && consumed > 0.001;
  const actionOpts = {
    budget,
    consumed,
    showEdit,
    showClose: canClose,
    canAdd,
    canSubtract,
  };

  const badges = [
    status === "current" && !closed ? `<span class="badge badge-current">Semaine active</span>` : "",
    closed ? `<span class="badge badge-past">Clôturé</span>` : "",
    !closed && budget != null && consumed > Number(budget) ? `<span class="badge badge-danger">Dépassé</span>` : "",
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
            <div class="card-preview">${renderPeriodPreview(budget, consumed)}</div>
          </div>
        </div>
      </div>`;
  }

  const footer = budget != null
    ? renderBudgetProgressWithActions(budget, consumed, "var(--week)", "week", isoWs, actionOpts)
    : renderNoBudgetFooter("week", isoWs, showEdit);

  return `
    <div class="card" style="border-color:var(--week)">
      <div class="card-head course-period-card-head">
        <div class="course-period-top">
          <div class="course-period-left">
            <div class="card-title" style="color:var(--week)">Semaine ${n}</div>
            <div class="card-range">${formatDateShort(seg.start)} → ${formatDateShort(seg.end)}</div>
            <div class="course-period-badges">${badges}</div>
          </div>
          <div class="card-preview">${renderPeriodPreview(budget, consumed)}</div>
        </div>
        ${footer}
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

function renderProduitPrixRow(p) {
  const minN = Number(p.prix_min);
  const maxN = Number(p.prix_max);
  const min = money(minN);
  const max = minN === maxN ? "" : money(maxN);
  return `
    <li class="item-row produit-prix-row">
      <div class="item-name produit-prix-name" dir="auto">${esc(p.nom)}</div>
      <div class="produit-prix-right">
        <span class="produit-prix-cell" title="Prix min">${min}</span>
        <span class="produit-prix-cell" title="Prix max">${max}</span>
        ${isAdmin ? `<button type="button" class="icon-btn edit" data-action="open-edit-produit-prix" data-produit-id="${p.id}" title="Mettre à jour le prix">✏️</button>` : ""}
      </div>
    </li>`;
}

function renderProduitPrixCard() {
  const refKey = "course-ref-prix";
  const open = ui.expanded.has(refKey);
  const list = getProduitsFiltered();
  const searchBar = `
    <div class="inline-form produit-prix-search-row">
      <input
        class="field"
        type="text"
        inputmode="search"
        data-input="produit-search"
        placeholder="Rechercher"
        dir="auto"
        lang="ar"
        value="${esc(ui.produitSearch)}"
        autocomplete="off"
      />
      ${isAdmin ? `<button type="button" class="icon-btn add" data-action="open-add-produit-prix" title="Ajouter un produit">＋</button>` : ""}
    </div>`;

  return `
    <div class="card">
      <div class="card-head" data-action="toggle-card" data-key="${refKey}">
        <div class="card-title">Référence prix</div>
        <span class="chevron">${open ? "▲" : "▼"}</span>
      </div>
      <div class="card-body ${open ? "open" : ""}">
        ${searchBar}
        ${list.length === 0
    ? `<div class="small-label" style="margin-top:10px">Aucun produit${ui.produitSearch.trim() ? " pour cette recherche" : ""}.</div>`
    : `<ul class="list produit-prix-list" style="margin-top:10px">${list.map(renderProduitPrixRow).join("")}</ul>`}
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
  if (m.type === "add-produit-prix") return renderAddProduitPrixModal();
  if (m.type === "depense-amount") return renderDepenseAmountModal(m);
  return "";
}

function renderDepenseAmountModal(m) {
  const c = getDepenseCategory(m.categoryId);
  if (!c) return "";
  const isIn = m.sign === "in";
  return `
    <div class="overlay" data-overlay-close="modal">
      <div class="sheet">
        <div class="sheet-title">${esc(c.nom)} <button type="button" class="close-btn" data-action="close-modal">✕</button></div>
        <p class="small-label" style="margin-bottom:12px">${isIn ? "Dépense" : "Correction"}</p>
        <form class="form-col" data-form="depense-amount" data-category-id="${c.id}" data-sign="${m.sign}">
          <input class="field" name="amount" type="number" min="0.01" step="0.01" placeholder="Montant" required autofocus />
          <button type="submit" class="btn-primary">Enregistrer</button>
        </form>
      </div>
    </div>`;
}

function renderAddProduitPrixModal() {
  return `
    <div class="overlay" data-overlay-close="modal">
      <div class="sheet">
        <div class="sheet-title">Ajouter un produit <button type="button" class="close-btn" data-action="close-modal">✕</button></div>
        <form class="form-col" data-form="add-produit-prix">
          <input class="field" name="nom" placeholder="Nom du produit" dir="auto" required autofocus />
          <input class="field" name="prix" type="number" min="0" step="0.01" placeholder="Prix" required />
          <button type="submit" class="btn-primary">Enregistrer</button>
        </form>
      </div>
    </div>`;
}

function renderEditProduitPrixModal(m) {
  const p = getProduit(m.produitId);
  if (!p) return "";
  return `
    <div class="overlay" data-overlay-close="modal">
      <div class="sheet">
        <div class="sheet-title"><span dir="auto">${esc(p.nom)}</span> <button type="button" class="close-btn" data-action="close-modal">✕</button></div>
        <form class="form-col" data-form="edit-produit-prix" data-produit-id="${p.id}">
          <input class="field" name="prix" type="number" min="0" step="0.01" placeholder="Nouveau prix" required autofocus />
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
          <input class="field" name="amount" type="number" min="0" step="0.01" value="${val}" placeholder="Budget" required />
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
