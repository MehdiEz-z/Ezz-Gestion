import { getActiveModule } from "../shared/router.js";
import { ui, saveElecBillTotal, saveWaterMonth, saveElecMeters } from "./data.js";
import { render } from "./render.js";
import { guardFormSubmit } from "../shared/submit-busy.js";

export function setupEvents() {
  document.addEventListener("click", onClick);
  document.addEventListener("submit", onSubmit);
}

async function onClick(e) {
  if (getActiveModule() !== "eau-elec") return;

  if (e.target.classList && e.target.classList.contains("overlay")) {
    const type = e.target.dataset.overlayClose;
    if (type === "month") ui.monthPanelOpen = false;
    render();
    return;
  }

  const target = e.target.closest("[data-action]");
  if (!target) return;
  const action = target.dataset.action;

  if (action === "open-month-panel") { ui.monthPanelOpen = true; render(); }
  else if (action === "close-month-panel") { ui.monthPanelOpen = false; render(); }
  else if (action === "select-month") {
    ui.viewedMonthKey = target.dataset.month;
    ui.monthPanelOpen = false;
    render();
  }
  else if (action === "toggle-card") {
    const key = target.dataset.key;
    if (ui.expanded.has(key)) ui.expanded.delete(key);
    else ui.expanded.add(key);
    render();
  }
}

async function onSubmit(e) {
  if (getActiveModule() !== "eau-elec") return;
  const form = e.target.closest("[data-form]");
  if (!form) return;
  e.preventDefault();

  await guardFormSubmit(form, async () => {
    const type = form.dataset.form;

    if (type === "save-elec-bill") {
      await saveElecBillTotal(form.dataset.monthKey, form.bill_total.value);
      render();
    }
    else if (type === "save-water-bill") {
      await saveWaterMonth(form.dataset.monthKey, form.bill_total.value);
      render();
    }
    else if (type === "save-elec-meter") {
      const inp = { currMeter: form.curr_meter.value };
      if (form.prev_meter) inp.prevMeter = form.prev_meter.value;
      await saveElecMeters(form.dataset.monthKey, form.dataset.personId, inp);
      render();
    }
  });
}
