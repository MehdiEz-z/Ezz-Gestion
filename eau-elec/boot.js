import { activeMonthKey, EAU_START_MONTH, flash } from "../shared/utils.js";
import { ui, fetchStateFromSupabase } from "./data.js";
import { render } from "./render.js";
import { setupEvents } from "./events.js";

let eventsReady = false;
let dataLoaded = false;

export function deactivate() {
  ui.monthPanelOpen = false;
}

export function resetModule() {
  dataLoaded = false;
}

export async function activate() {
  if (!ui.viewedMonthKey) ui.viewedMonthKey = activeMonthKey();
  if (ui.viewedMonthKey < EAU_START_MONTH) ui.viewedMonthKey = EAU_START_MONTH;
  if (!eventsReady) {
    setupEvents();
    eventsReady = true;
  }
  render();
  if (!dataLoaded) {
    try {
      await Promise.race([
        fetchStateFromSupabase(),
        new Promise((_, reject) => {
          setTimeout(() => reject(new Error("Délai dépassé")), 15000);
        }),
      ]);
      dataLoaded = true;
    } catch (err) {
      console.error("eau-elec fetch", err);
      flash("Chargement eau/élec incomplet. Vérifiez le réseau ou exécutez supabase/eau-elec.sql.", true);
    }
    render();
  }
}

export { render };
