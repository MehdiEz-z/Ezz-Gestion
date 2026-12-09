import { getActiveModule } from "../shared/router.js";
import { dismissModal, saveSubTab } from "../shared/ui-persist.js";
import {
  ui,
  addMembre, updateMembre,
  addMedecin, updateMedecin,
  addCategorieSoin, updateCategorieSoin,
  createDossier, updateDossierDates, cancelDossier,
  assignDossierNumber, updateReimbursements,
  assignDossierCategory, unassignDossierCategory,
  addSoin, updateSoin, deleteSoin,
  addReimbWithdrawal,
} from "./data.js";
import { render } from "./render.js";
import { guardAction, guardFormSubmit, BUSY_DELETE } from "../shared/submit-busy.js";

export function setupEvents() {
  document.addEventListener("click", onClick);
  document.addEventListener("submit", onSubmit);
}

async function onClick(e) {
  if (getActiveModule() !== "maladie") return;

  if (e.target.classList && e.target.classList.contains("overlay")) {
    if (e.target.dataset.overlayClose === "modal") {
      dismissModal(ui);
      render();
    }
    return;
  }

  const target = e.target.closest("[data-action]");
  if (!target) return;
  const action = target.dataset.action;

  if (action === "set-subtab") {
    ui.subTab = target.dataset.tab;
    saveSubTab("maladie", ui.subTab);
    render();
  }
  else if (action === "toggle-card") {
    const key = target.dataset.key;
    if (ui.expanded.has(key)) ui.expanded.delete(key);
    else ui.expanded.add(key);
    render();
  }
  else if (action === "pick-genre") {
    const form = target.closest("form");
    form.querySelectorAll("[data-action='pick-genre']").forEach(b => b.classList.remove("active-week"));
    target.classList.add("active-week");
    form.querySelector("[name='genre']").value = target.dataset.value;
  }
  else if (action === "pick-type-lieu") {
    const form = target.closest("form");
    form.querySelectorAll("[data-action='pick-type-lieu']").forEach(b => b.classList.remove("active-week"));
    target.classList.add("active-week");
    form.querySelector("[name='type_lieu']").value = target.dataset.value;
  }
  else if (action === "open-reimb-withdraw") {
    if (target.disabled) return;
    ui.modal = { type: "reimb-withdraw" };
    render();
  }
  else if (action === "open-init-dossier") { ui.modal = { type: "init-dossier" }; render(); }
  else if (action === "open-edit-membre") {
    ui.modal = { type: "edit-membre", membreId: target.dataset.membreId };
    render();
  }
  else if (action === "open-edit-medecin") {
    ui.modal = { type: "edit-medecin", medecinId: target.dataset.medecinId };
    render();
  }
  else if (action === "open-edit-categorie-soin") {
    ui.modal = { type: "edit-categorie-soin", categorieId: target.dataset.categorieId };
    render();
  }
  else if (action === "assign-dossier-category") {
    await guardAction(target, async () => {
      await assignDossierCategory(target.dataset.dossierId, target.dataset.categorieId);
      render();
    });
  }
  else if (action === "unassign-dossier-category") {
    await guardAction(target, async () => {
      await unassignDossierCategory(target.dataset.dossierId, target.dataset.categorieId);
      render();
    });
  }
  else if (action === "cancel-dossier") {
    await guardAction(target, async () => {
      await cancelDossier(target.dataset.dossierId);
      render();
    });
  }
  else if (action === "open-add-action") {
    const prev = ui.modal?.type === "action-details" ? { ...ui.modal } : null;
    ui.modal = {
      type: "add-action",
      dossierId: target.dataset.dossierId,
      categorieId: target.dataset.categorieId,
      returnTo: prev,
    };
    render();
  }
  else if (action === "open-action-details") {
    ui.modal = { type: "action-details", dossierId: target.dataset.dossierId, categorieId: target.dataset.categorieId };
    render();
  }
  else if (action === "open-edit-action") {
    const prev = ui.modal && ui.modal.type === "action-details" ? { ...ui.modal } : null;
    ui.modal = { type: "edit-action", actionId: target.dataset.id, returnTo: prev };
    render();
  }
  else if (action === "open-delete-action") {
    const prev = ui.modal && ui.modal.type === "action-details" ? { ...ui.modal } : null;
    ui.modal = { type: "confirm-delete-action", actionId: target.dataset.id, returnTo: prev };
    render();
  }
  else if (action === "confirm-delete-action") {
    await guardAction(target, async () => {
      const returnTo = ui.modal && ui.modal.returnTo;
      const ok = await deleteSoin(target.dataset.id);
      if (!ok) return;
      ui.modal = returnTo || null;
      render();
    }, BUSY_DELETE);
  }
  else if (action === "close-modal") { dismissModal(ui); render(); }
}

async function onSubmit(e) {
  if (getActiveModule() !== "maladie") return;
  const form = e.target.closest("[data-form]");
  if (!form) return;
  e.preventDefault();

  await guardFormSubmit(form, async () => {
    const type = form.dataset.form;

    if (type === "add-membre") {
      await addMembre(form.prenom.value, form.nom.value, form.date_naissance.value, form.genre.value);
      form.reset();
      form.querySelector("[name='genre']").value = "M";
      render();
    }
    else if (type === "edit-membre") {
      const ok = await updateMembre(
        form.dataset.membreId,
        form.prenom.value,
        form.nom.value,
        form.date_naissance.value,
        form.genre.value,
      );
      if (ok) ui.modal = null;
      render();
    }
    else if (type === "add-medecin") {
      await addMedecin(form.nom.value, form.type_lieu.value, form.telephone.value, form.specialite.value);
      form.reset();
      form.querySelector("[name='type_lieu']").value = "cabinet";
      render();
    }
    else if (type === "edit-medecin") {
      const ok = await updateMedecin(
        form.dataset.medecinId,
        form.nom.value,
        form.type_lieu.value,
        form.telephone.value,
        form.specialite.value,
      );
      if (ok) ui.modal = null;
      render();
    }
    else if (type === "add-categorie-soin") {
      await addCategorieSoin(form.nom.value);
      form.reset();
      render();
    }
    else if (type === "edit-categorie-soin") {
      const ok = await updateCategorieSoin(form.dataset.categorieId, form.nom.value);
      if (ok) ui.modal = null;
      render();
    }
    else if (type === "init-dossier") {
      const ok = await createDossier({
        membreId: form.membre_id.value,
        medecinId: form.medecin_id.value,
        dateConsultation: form.date_consultation.value,
      });
      if (ok) ui.modal = null;
      render();
    }
    else if (type === "save-date-depot-cnss") {
      await updateDossierDates(form.dataset.dossierId, {
        dateDepotCnss: form.date_depot_cnss.value,
      });
      render();
    }
    else if (type === "save-date-depot-assurance") {
      await updateDossierDates(form.dataset.dossierId, {
        dateDepotAssurance: form.date_depot_assurance.value,
      });
      render();
    }
    else if (type === "assign-dossier-number") {
      const ok = await assignDossierNumber(form.dataset.dossierId, form.numero_dossier.value);
      if (ok) form.reset();
      render();
    }
    else if (type === "update-reimb") {
      const dossierId = form.dataset.dossierId;
      const block = form.dataset.block;
      const amount = form.montant.value;
      const payload = block === "cnss"
        ? { cnssRecu: amount }
        : { assuranceRecu: amount };
      await updateReimbursements(dossierId, payload);
      render();
    }
    else if (type === "add-action") {
      const montant = parseFloat(form.montant.value);
      const ok = await addSoin(
        form.dataset.dossierId,
        form.dataset.categorieId,
        montant,
        form.lieu.value,
        form.date_soin.value,
      );
      if (ok) {
        const returnTo = ui.modal?.returnTo;
        ui.modal = returnTo || null;
      }
      render();
    }
    else if (type === "add-reimb-withdrawal") {
      const n = parseFloat(form.montant.value);
      if (!isNaN(n) && n > 0) {
        const ok = await addReimbWithdrawal(n);
        if (ok) ui.modal = null;
      }
      render();
    }
    else if (type === "edit-action") {
      const montant = parseFloat(form.montant.value);
      const returnTo = ui.modal && ui.modal.returnTo;
      const ok = await updateSoin(
        form.dataset.id,
        montant,
        form.lieu.value,
        form.date_soin.value,
      );
      if (ok) ui.modal = returnTo || null;
      render();
    }
  });
}
