import { activeMonthKey, COURSE_START_MONTH } from "../shared/utils.js";
import { loadSubTab } from "../shared/ui-persist.js";
import { ui, fetchStateFromSupabase } from "./data.js";
import { render } from "./render.js";
import { setupEvents } from "./events.js";

let eventsReady = false;
let dataLoaded = false;

export function deactivate() {
  ui.modal = null;
  ui.monthPanelOpen = false;
}

export function resetModule() {
  dataLoaded = false;
}

function defaultViewedMonth() {
  const cur = activeMonthKey();
  return cur < COURSE_START_MONTH ? COURSE_START_MONTH : cur;
}

export async function activate() {
  if (!ui.viewedMonthKey) ui.viewedMonthKey = defaultViewedMonth();
  if (!eventsReady) {
    setupEvents();
    eventsReady = true;
  }
  if (!dataLoaded) {
    await fetchStateFromSupabase();
    dataLoaded = true;
  }
  ui.subTab = loadSubTab("maison", ui.subTab);
  if (ui.subTab !== "course" && ui.subTab !== "depenses") ui.subTab = "course";
  render();
}

export { render };
