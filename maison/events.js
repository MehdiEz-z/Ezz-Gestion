import { getActiveModule } from "../shared/router.js";
import { dismissModal, saveSubTab } from "../shared/ui-persist.js";
import {
  ui,
  setMonthBudget, setWeekBudget,
  applyPeriodConsumption, closePeriod,
  addProduitPrix, recordProduitPrix,
  addDepenseCategory, applyDepenseCategoryAmount,
} from "./data.js";
import { render } from "./render.js";
import { guardAction, guardFormSubmit } from "../shared/submit-busy.js";

let produitSearchDebounce = null;

export function setupEvents() {
  document.addEventListener("click", onClick);
  document.addEventListener("input", onInput);
  document.addEventListener("submit", onSubmit);
}

function onInput(e) {
  if (getActiveModule() !== "maison") return;
  const el = e.target.closest("[data-input]");
  if (!el || el.dataset.input !== "produit-search") return;
  ui.produitSearch = el.value;
  clearTimeout(produitSearchDebounce);
  produitSearchDebounce = setTimeout(() => render(), 200);
}

async function onClick(e) {
  if (getActiveModule() !== "maison") return;
  if (e.target.classList && e.target.classList.contains("overlay")) {
    const type = e.target.dataset.overlayClose;
    if (type === "month") ui.monthPanelOpen = false;
    else if (type === "modal") dismissModal(ui);
    render();
    return;
  }

  const target = e.target.closest("[data-action]");
  if (!target) return;
  const action = target.dataset.action;

  if (action === "open-month-panel") { ui.monthPanelOpen = true; render(); }
  else if (action === "close-month-panel") { ui.monthPanelOpen = false; render(); }
  else if (action === "set-subtab") {
    const tab = target.dataset.tab;
    if (tab !== "course" && tab !== "depenses") return;
    ui.subTab = tab;
    saveSubTab("maison", tab);
    ui.modal = null;
    render();
  }
  else if (action === "select-month") {
    ui.viewedMonthKey = target.dataset.month;
    ui.monthPanelOpen = false;
    render();
  }
  else if (action === "open-edit-budget") {
    if (target.dataset.budgetType === "month") {
      ui.modal = { type: "edit-budget", budgetType: "month", monthKey: target.dataset.monthKey };
    } else {
      ui.modal = { type: "edit-budget", budgetType: "week", weekStart: target.dataset.weekStart };
    }
    render();
  }
  else if (action === "open-course-amount") {
    if (target.disabled) return;
    ui.modal = {
      type: "course-amount",
      periodType: target.dataset.periodType,
      periodKey: target.dataset.periodKey,
      sign: target.dataset.sign,
    };
    render();
  }
  else if (action === "open-close-period") {
    ui.modal = {
      type: "confirm-close",
      periodType: target.dataset.periodType,
      periodKey: target.dataset.periodKey,
    };
    render();
  }
  else if (action === "confirm-close-period") {
    await guardAction(target, async () => {
      const ok = await closePeriod(target.dataset.periodType, target.dataset.periodKey);
      if (ok) ui.modal = null;
      render();
    });
  }
  else if (action === "close-modal") { dismissModal(ui); render(); }
  else if (action === "toggle-card") {
    const key = target.dataset.key;
    if (!key) return;
    if (ui.expanded.has(key)) ui.expanded.delete(key);
    else ui.expanded.add(key);
    render();
  }
  else if (action === "open-edit-produit-prix") {
    ui.modal = { type: "edit-produit-prix", produitId: target.dataset.produitId };
    render();
  }
  else if (action === "open-add-produit-prix") {
    ui.modal = { type: "add-produit-prix" };
    render();
  }
  else if (action === "open-depense-amount") {
    if (target.disabled) return;
    ui.modal = {
      type: "depense-amount",
      categoryId: target.dataset.categoryId,
      sign: target.dataset.sign,
    };
    render();
  }
}

async function onSubmit(e) {
  if (getActiveModule() !== "maison") return;
  const form = e.target.closest("[data-form]");
  if (!form) return;
  e.preventDefault();

  await guardFormSubmit(form, async () => {
    const type = form.dataset.form;

    if (type === "edit-budget") {
      const n = parseFloat(form.amount.value);
      if (isNaN(n) || n < 0) return;
      let ok;
      if (form.dataset.budgetType === "month") ok = await setMonthBudget(form.dataset.monthKey, n);
      else ok = await setWeekBudget(form.dataset.weekStart, n);
      if (ok) ui.modal = null;
      render();
    }
    else if (type === "course-amount") {
      const ok = await applyPeriodConsumption(
        form.dataset.periodType,
        form.dataset.periodKey,
        form.dataset.sign,
        form.amount.value,
      );
      if (ok) ui.modal = null;
      render();
    }
    else if (type === "add-produit-prix") {
      const ok = await addProduitPrix(form.nom.value, form.prix.value);
      if (ok) {
        ui.modal = null;
        if (!ui.expanded.has("course-ref-prix")) ui.expanded.add("course-ref-prix");
      }
      render();
    }
    else if (type === "edit-produit-prix") {
      const ok = await recordProduitPrix(form.dataset.produitId, form.prix.value);
      if (ok) ui.modal = null;
      render();
    }
    else if (type === "add-depense-category") {
      const ok = await addDepenseCategory(form.nom.value, form.dataset.moisCle);
      if (ok) {
        form.reset();
        const key = `depense-add:${form.dataset.moisCle}`;
        if (ui.expanded.has(key)) ui.expanded.delete(key);
      }
      render();
    }
    else if (type === "depense-amount") {
      const ok = await applyDepenseCategoryAmount(
        form.dataset.categoryId,
        form.dataset.sign,
        form.amount.value,
      );
      if (ok) ui.modal = null;
      render();
    }
  });
}
