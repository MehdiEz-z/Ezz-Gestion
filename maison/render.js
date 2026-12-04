import {
  ui,
  monthSpentTotal, weekSpentTotal, courseMonthSnapshot,
  isPeriodClosed, getPeriodeState, monthBudget, weekBudget,
  canAddPeriodConsumption,
} from "./data.js";
import { isAdmin } from "../shared/auth.js";
import {
  activeMonthKey, esc, formatDateFull, formatDateShort,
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
  const pct = budget > 0 ? Math.min(100, (total / Number(budget)) * 100) : 0;
  const over = total > Number(budget);
  return `
    <div class="progress-row">
      <div class="progress-track">
        <div class="progress-fill" style="width:${pct}%;background:${over ? "var(--danger)" : colorVar}"></div>
      </div>
    </div>
    ${over ? `<div class="small-label danger">Budget dépassé de ${money(total - Number(budget))} DH</div>` : ""}`;
}

function renderBudgetProgressRow(budget, total, colorVar, editBtnHtml) {
  return `
    <div class="progress-edit-row">
      <div class="progress-edit-track">${renderBudgetProgress(budget, total, colorVar)}</div>
      ${editBtnHtml || ""}
    </div>`;
}

function renderBudgetEditBtn(budgetType, attrs) {
  if (!isAdmin) return "";
  return `<button type="button" class="icon-btn edit" data-action="open-edit-budget" data-budget-type="${budgetType}" ${attrs} title="Modifier">✏️</button>`;
}

function closedBanner(type, cle) {
  const cloture = getPeriodeState(type, cle).cloture_le;
  if (!cloture) return "";
  const d = formatDateFull(new Date(cloture));
  return `<div class="small-label" style="margin-top:8px">🔒 Période clôturée le ${d}</div>`;
}

function renderConsumptionForm(type, cle, canAdd) {
  if (!canAdd) return "";
  return `
    <form class="inline-form" data-form="add-consumption" data-period-type="${type}" data-period-key="${esc(cle)}">
      <input class="field" name="amount" type="number" min="0.01" step="0.01" placeholder="Montant" required />
      <button type="submit" class="btn-small" style="background:${type === "mensuel" ? "var(--month)" : "var(--week)"}">Ajouter</button>
    </form>`;
}

function renderCloseBtn(type, cle, show) {
  if (!show || !isAdmin) return "";
  return `
    <button type="button" class="btn-secondary" style="margin-top:12px;width:100%" data-action="open-close-period" data-period-type="${type}" data-period-key="${esc(cle)}">Clôturer la période</button>`;
}

function renderCourseSummaryCard(monthKey) {
  const s = courseMonthSnapshot(monthKey);
  const budgetLabel = s.budget != null ? `${money(s.budget)} DH` : "—";
  const resteLabel = s.reste != null ? `${money(s.reste)} DH` : "—";
  const denom = s.budget != null && s.budget > 0 ? s.budget : (s.consomme || 1);
  const pct = s.budget != null && s.budget > 0 ? Math.min(100, (s.consomme / denom) * 100) : 0;

  return `
    <div class="card" style="border-color:var(--month)">
      <div class="card-head">
        <div class="card-title" style="color:var(--month)">Total courses</div>
        <div class="card-preview" style="text-align:right">
          Budget : ${budgetLabel}<br>
          Consommé : ${money(s.consomme)} DH<br>
          <span class="small-label success">Reste : ${resteLabel}</span>
        </div>
      </div>
      <div class="card-body open">
        ${s.budget != null ? `
        <div class="progress-row">
          <div class="progress-track">
            <div class="progress-fill" style="width:${pct}%;background:var(--month)"></div>
          </div>
        </div>` : `<div class="small-label">Budget mensuel non défini.</div>`}
      </div>
    </div>`;
}

function renderPeriodHead({
  title, titleColor, periodLabel, budget, consumed,
  badges, progressHtml, toggleKey, canToggle,
}) {
  const open = ui.expanded.has(toggleKey);
  const hasBudget = budget != null;
  const toggleAttr = canToggle ? `data-action="toggle-card" data-key="${toggleKey}"` : "";
  return `
    <div class="card-head course-period-card-head" ${toggleAttr}>
      <div class="course-period-top">
        <div class="course-period-left">
          <div class="card-title" style="color:${titleColor}">${title}</div>
          <div class="card-range">${periodLabel}</div>
          <div class="course-period-badges">${badges.filter(Boolean).join(" ")}</div>
        </div>
        ${hasBudget || canToggle ? `
        <div class="course-period-preview-wrap">
          ${hasBudget ? `
            <div class="card-preview">
              ${money(budget)} DH<br>
              <span class="small-label">Consommé : ${consumed}</span>
            </div>` : ""}
          ${canToggle ? `<span class="chevron">${open ? "▲" : "▼"}</span>` : ""}
        </div>` : ""}
      </div>
      ${hasBudget
    ? `<div class="course-period-progress">${progressHtml}</div>`
    : `<div class="small-label" style="margin-top:4px">Budget non défini</div>`}
    </div>`;
}

function renderCourseTab(monthKey) {
  const isActiveMonth = monthKey === activeMonthKey();
  const monthBudgetVal = monthBudget(monthKey);
  const monthTotal = monthSpentTotal(monthKey);
  const monthClosed = isPeriodClosed("mensuel", monthKey);
  const monthKeyStr = "month:" + monthKey;
  const monthOpen = ui.expanded.has(monthKeyStr);
  const monthBodyOpen = monthBudgetVal === undefined ? true : monthOpen;
  const canEditMonthBudget = isActiveMonth && !monthClosed && monthBudgetVal !== undefined;
  const canAddMonth = isActiveMonth && !monthClosed && monthBudgetVal != null
    && canAddPeriodConsumption("mensuel", monthKey);
  const canCloseMonth = !monthClosed && monthBudgetVal != null
    && isPeriodEndReached(lastDayOfMonthKey(monthKey));
  const monthCanToggle = monthBudgetVal !== undefined;

  const monthHead = renderPeriodHead({
    title: "Budget mensuel",
    titleColor: "var(--month)",
    periodLabel: monthLabel(monthKey),
    budget: monthBudgetVal,
    consumed: `${money(monthTotal)} DH`,
    badges: [
      `<span class="badge ${isActiveMonth ? "badge-current" : "badge-past"}">${isActiveMonth ? "Mois en cours" : "Consultation"}</span>`,
      monthClosed ? `<span class="badge badge-past">Clôturé</span>` : "",
      monthBudgetVal !== undefined && monthTotal > Number(monthBudgetVal) ? `<span class="badge badge-danger">Dépassé</span>` : "",
    ],
    progressHtml: monthBudgetVal !== undefined
      ? renderBudgetProgressRow(monthBudgetVal, monthTotal, "var(--month)", canEditMonthBudget ? renderBudgetEditBtn("month", `data-month-key="${monthKey}"`) : "")
      : "",
    toggleKey: monthKeyStr,
    canToggle: monthCanToggle,
  });

  const monthCard = `
    <div class="card" style="border-color:var(--month)">
      ${monthHead}
      <div class="card-body ${monthBodyOpen ? "open" : ""}">
        ${monthBudgetVal === undefined ? (
    isActiveMonth && !monthClosed ? `
          <form class="inline-form" data-form="set-month-budget">
            <input class="field" name="amount" type="number" min="0" step="0.01" placeholder="Définir le budget en DH" required />
            <button type="submit" class="btn-small" style="background:var(--month)">Fixer</button>
          </form>` : `<div class="small-label">Budget non défini pour ce mois.</div>`
  ) : `
          ${closedBanner("mensuel", monthKey)}
          ${renderConsumptionForm("mensuel", monthKey, canAddMonth)}
          ${renderCloseBtn("mensuel", monthKey, canCloseMonth)}
        `}
      </div>
    </div>`;

  const weekCards = getDisplayWeekSegments(monthKey).map(seg => {
    const isoWs = seg.periodKey;
    const n = seg.number;
    const status = weekSegmentStatus(seg, monthKey, isActiveMonth);
    const closed = isPeriodClosed("hebdo", isoWs);
    const budget = weekBudget(isoWs);
    const total = weekSpentTotal(isoWs);
    const key = "week:" + isoWs;
    const canToggle = status !== "future" && budget !== undefined;
    const open = ui.expanded.has(key);
    const weekBodyOpen = budget === undefined
      ? (status === "current" && !closed)
      : (open && status !== "future");
    const canEditWeek = status === "current" && budget !== undefined && !closed;
    const canAddWeek = isActiveMonth && status !== "future" && !closed && budget != null
      && canAddPeriodConsumption("hebdo", isoWs);
    const canCloseWeek = !closed && budget != null && status !== "future"
      && isPeriodEndReached(seg.end);
    const overWeek = budget !== undefined && total > Number(budget);

    const weekHead = status === "future" ? `
      <div class="card-head course-period-card-head">
        <div class="course-period-top">
          <div class="course-period-left">
            <div class="card-title" style="color:var(--week)">Semaine ${n}</div>
            <div class="card-range">${formatDateShort(seg.start)} → ${formatDateShort(seg.end)}</div>
            <div class="course-period-badges"><span class="badge badge-future">Verrouillée</span></div>
          </div>
        </div>
      </div>` : renderPeriodHead({
      title: `Semaine ${n}`,
      titleColor: "var(--week)",
      periodLabel: `${formatDateShort(seg.start)} → ${formatDateShort(seg.end)}`,
      budget,
      consumed: `${money(total)} DH`,
      badges: [
        `<span class="badge ${status === "current" ? "badge-current" : "badge-past"}">${status === "current" ? "Semaine active" : "Consultation"}</span>`,
        closed ? `<span class="badge badge-past">Clôturé</span>` : "",
        overWeek ? `<span class="badge badge-danger">Dépassé</span>` : "",
      ],
      progressHtml: budget !== undefined
        ? renderBudgetProgressRow(budget, total, "var(--week)", canEditWeek ? renderBudgetEditBtn("week", `data-week-start="${isoWs}"`) : "")
        : "",
      toggleKey: key,
      canToggle,
    });

    return `
      <div class="card ${status === "future" ? "disabled" : ""}" style="border-color:var(--week)">
        ${weekHead}
        <div class="card-body ${weekBodyOpen ? "open" : ""}">
          ${status === "future" ? "" : budget === undefined ? (
      status === "current" && !closed ? `
            <form class="inline-form" data-form="set-week-budget" data-week-start="${isoWs}">
              <input class="field" name="amount" type="number" min="0" step="0.01" placeholder="Définir le budget en DH" required />
              <button type="submit" class="btn-small" style="background:var(--week)">Fixer</button>
            </form>` : `<div class="small-label">Budget non défini pour cette semaine.</div>`
    ) : `
            ${closedBanner("hebdo", isoWs)}
            ${renderConsumptionForm("hebdo", isoWs, canAddWeek)}
            ${!canAddWeek && isActiveMonth && status === "current" && !closed && budget != null
      ? `<div class="small-label" style="margin-top:8px">Budget semaine atteint — clôturez ou ajustez le budget.</div>` : ""}
            ${renderCloseBtn("hebdo", isoWs, canCloseWeek)}
          `}
        </div>
      </div>`;
  }).join("");

  return `<div class="stack">${renderCourseSummaryCard(monthKey)}${monthCard}${weekCards}</div>`;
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

function renderModal() {
  const m = ui.modal;
  if (m.type === "confirm-close") return renderConfirmCloseModal(m);
  if (m.type === "edit-budget") return renderEditBudgetModal(m);
  return "";
}

function renderEditBudgetModal(m) {
  const isMonth = m.budgetType === "month";
  const current = isMonth ? monthBudget(m.monthKey) : weekBudget(m.weekStart);
  const title = isMonth ? "Modifier budget mensuel" : "Modifier budget hebdo";
  return `
    <div class="overlay" data-overlay-close="modal">
      <div class="sheet">
        <div class="sheet-title">${title} <button class="close-btn" data-action="close-modal">✕</button></div>
        <form class="form-col" data-form="edit-budget" data-budget-type="${m.budgetType}" ${isMonth ? `data-month-key="${m.monthKey}"` : `data-week-start="${m.weekStart}"`}>
          <input class="field" name="amount" type="number" min="0" step="0.01" value="${current}" placeholder="Budget en DH" required />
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
