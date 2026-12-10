import {
  state, ui, STATUS_LABELS, globalStats, alertDossiers,
  nomMembre, nombreDossiersMembre, dossierSpentTotal, dossierRemainder,
  isDossierEditable, isDossierLocked, isDossierCareLocked, canEditCareActions,
  categoryTotalForDossier, actionsForCategory, libelleTypeLieu, libelleGenre,
  getActiveCategoriesForDossier, getAvailableCategoriesForDossier,
  isDossierCategoryAssigned, reimbursementDelayDays,
} from "./data.js";
import { isAdmin } from "../shared/auth.js";
import { esc, formatDateFull, money, parseISODate, renderDateField } from "../shared/utils.js";
import { preserveScroll } from "../shared/ui-persist.js";

export function render() {
  preserveScroll(() => {
  document.getElementById("subtabs").innerHTML = `
    <button class="subtab ${ui.subTab === "synthese" ? "active" : ""}" data-action="set-subtab" data-tab="synthese">Synthèse</button>
    <button class="subtab ${ui.subTab === "referentiel" ? "active" : ""}" data-action="set-subtab" data-tab="referentiel">Référentiel</button>
    <button class="subtab ${ui.subTab === "dossiers" ? "active" : ""}" data-action="set-subtab" data-tab="dossiers">Dossiers</button>`;

  const main = document.getElementById("main");
  if (ui.subTab === "synthese") main.innerHTML = renderSyntheseTab();
  else if (ui.subTab === "referentiel") main.innerHTML = renderReferentielTab();
  else main.innerHTML = renderDossiersTab();

  document.getElementById("modal-root").innerHTML = ui.modal ? renderModal() : "";
  });
}

function renderDualProgress(spent, cnss, ass) {
  const total = spent || 0;
  if (total <= 0) {
    return `<div class="progress-row"><div class="progress-track"><div class="progress-fill" style="width:0"></div></div></div>`;
  }
  const cnssPct = Math.min(100, (cnss / total) * 100);
  const assPct = Math.min(100 - cnssPct, (ass / total) * 100);
  return `
    <div class="progress-row">
      <div class="progress-track progress-dual">
        <div class="progress-seg progress-cnss" style="width:${cnssPct}%"></div>
        <div class="progress-seg progress-ass" style="width:${assPct}%"></div>
      </div>
    </div>
    <div class="progress-legend">
      <span><i class="dot dot-cnss"></i> CNSS ${money(cnss)} DH</span>
      <span><i class="dot dot-ass"></i> Assurance ${money(ass)} DH</span>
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

function renderSelectPlaceholder(optionsHtml, label = "Choisir…") {
  return `<option value="" disabled selected hidden>${esc(label)}</option>${optionsHtml}`;
}

function renderDossierCategoryPicker(dossierId) {
  if (!isAdmin || isDossierCareLocked(state.dossiers.find(x => x.id === dossierId))) return "";
  const available = getAvailableCategoriesForDossier(dossierId);
  if (available.length === 0) return "";
  return `
    <div class="period-cat-picker">
      <div class="chip-row period-cat-scroll">
        ${available.map(c => `
          <button type="button" class="chip chip-pick chip-pick-month" data-action="assign-dossier-category" data-dossier-id="${dossierId}" data-categorie-id="${c.id}">${esc(c.nom)}</button>
        `).join("")}
      </div>
    </div>`;
}

function renderDossierCategoryRow(d, cat) {
  const total = categoryTotalForDossier(cat.id, d.id);
  const careEditable = canEditCareActions(d);
  const canUnassign = careEditable && total === 0 && isDossierCategoryAssigned(d.id, cat.id);
  return `
    <li class="item-row">
      <div class="item-name">${esc(cat.nom)}</div>
      <div class="item-amount">${money(total)} DH</div>
      <div class="item-actions">
        <button type="button" class="icon-btn" ${total === 0 ? "disabled" : ""} data-action="open-action-details" data-dossier-id="${d.id}" data-categorie-id="${cat.id}" title="Détails">🧾</button>
        ${careEditable ? `<button type="button" class="icon-btn add" data-action="open-add-action" data-dossier-id="${d.id}" data-categorie-id="${cat.id}" title="Ajouter">＋</button>` : ""}
        ${canUnassign ? `<button type="button" class="btn-delete" data-action="unassign-dossier-category" data-dossier-id="${d.id}" data-categorie-id="${cat.id}" title="Retirer">✕</button>` : ""}
      </div>
    </li>`;
}

function renderSyntheseTab() {
  const s = globalStats();
  const alerts = alertDossiers();
  const dossierPct = s.totalDossiers > 0 ? (s.rembourseCount / s.totalDossiers) * 100 : 0;

  const alertCard = alerts.length === 0
    ? `<div class="small-label">Aucune alerte.</div>`
    : alerts.map(d => {
      const ben = state.membres.find(b => b.id === d.membre_id);
      return `<div class="alert-banner" style="margin-bottom:8px">
        ${esc(d.numero_dossier || "Sans N°")} — ${ben ? esc(nomMembre(ben)) : "—"}
        <div class="small-label" style="color:var(--danger);margin-top:4px">Dépôt CNSS : ${formatDateFull(parseISODate(d.date_depot_cnss))} · Aucun remboursement</div>
      </div>`;
    }).join("");

  const totalReimb = s.totalCnss + s.totalAss;
  const withdrawn = state.totalRetire;
  const reste = Math.max(0, totalReimb - withdrawn);
  const withdrawPct = totalReimb > 0 ? Math.min(100, (withdrawn / totalReimb) * 100) : 0;
  const canWithdraw = isAdmin && totalReimb > 0 && reste > 0.001;

  const withdrawCard = totalReimb <= 0 ? "" : `
      <div class="card" style="border-color:var(--week)">
        <div class="card-head course-period-card-head">
          <div class="course-period-top">
            <div class="course-period-left">
              <div class="card-title" style="color:var(--week)">Retraits</div>
            </div>
            <div class="card-preview">
              <span class="small-label">Retiré : ${money(withdrawn)} DH</span><br>
              <span class="small-label success">Reste : ${money(reste)} DH</span>
            </div>
          </div>
          <div class="progress-edit-row course-period-progress">
            <div class="progress-edit-track">
              <div class="progress-row" style="margin-top:0">
                <div class="progress-track">
                  <div class="progress-fill" style="width:${withdrawPct}%;background:var(--week)"></div>
                </div>
              </div>
            </div>
            ${isAdmin ? `<div class="item-actions">
              <button type="button" class="icon-btn" data-action="open-reimb-withdraw" title="Enregistrer un retrait" ${canWithdraw ? "" : "disabled"}>−</button>
            </div>` : ""}
          </div>
        </div>
      </div>`;

  return `
    <div class="stack">
      <div class="card" style="border-color:var(--danger)">
        <div class="card-head">
          <div>
            <div class="card-title" style="color:var(--danger)">Total dépensé</div>
            <span class="badge badge-danger">Charge globale : ${money(s.globalCharge)} DH</span>
          </div>
          <div class="card-preview">Dépensé : ${money(s.totalSpent)} DH<br><span class="small-label success">Remboursé : ${money(totalReimb)} DH</span></div>
        </div>
        <div class="card-body open">
          ${renderDualProgress(s.totalSpent, s.totalCnss, s.totalAss)}
        </div>
      </div>

      <div class="card" style="border-color:var(--month)">
        <div class="card-head">
          <div>
            <div class="card-title" style="color:var(--month)">Total dossiers</div>
            <span class="badge badge-current">${s.totalDossiers} dossier${s.totalDossiers > 1 ? "s" : ""}</span>
          </div>
          <div class="card-preview" style="text-align:right">
            En attente : ${s.pendingCount}<br>
            <span class="small-label success">Remboursé : ${s.rembourseCount}</span>
          </div>
        </div>
        <div class="card-body open">
          <div class="progress-row">
            <div class="progress-track">
              <div class="progress-fill" style="width:${dossierPct}%;background:var(--month)"></div>
            </div>
          </div>
        </div>
      </div>

      ${withdrawCard}

      <div class="card">
        <div class="card-head" data-action="toggle-card" data-key="alerts">
          <div class="card-title">Alerte +30j</div>
          <span class="chevron">${ui.expanded.has("alerts") ? "▲" : "▼"}</span>
        </div>
        <div class="card-body ${ui.expanded.has("alerts") ? "open" : ""}">${alertCard}</div>
      </div>
    </div>`;
}

function renderMembreRow(m) {
  const count = nombreDossiersMembre(m.id);
  return `
    <li class="list-item">
      <div>
        <div class="list-item-name">${esc(nomMembre(m))}</div>
        <div class="small-label">${formatDateFull(parseISODate(m.date_naissance))} · ${libelleGenre(m.genre)} · ${count} dossier${count > 1 ? "s" : ""}</div>
      </div>
      <div class="list-item-right">
        ${isAdmin ? `<button class="icon-btn edit" data-action="open-edit-membre" data-membre-id="${m.id}" title="Modifier">✏️</button>` : ""}
      </div>
    </li>`;
}

function renderMedecinRow(med) {
  return `
    <li class="list-item">
      <div>
        <div class="list-item-name">${esc(med.nom)}</div>
        <div class="small-label">${libelleTypeLieu(med.type_lieu)} · ${esc(med.specialite)} · ${esc(med.telephone)}</div>
      </div>
      <div class="list-item-right">
        ${isAdmin ? `<button class="icon-btn edit" data-action="open-edit-medecin" data-medecin-id="${med.id}" title="Modifier">✏️</button>` : ""}
      </div>
    </li>`;
}

function renderCategorieSoinRow(c) {
  return `
    <li class="list-item">
      <div class="list-item-name">${esc(c.nom)}</div>
      <div class="list-item-right">
        ${isAdmin ? `<button class="icon-btn edit" data-action="open-edit-categorie-soin" data-categorie-id="${c.id}" title="Modifier">✏️</button>` : ""}
      </div>
    </li>`;
}

function renderReferentielTab() {
  const famOpen = ui.expanded.has("ref:famille");
  const docOpen = ui.expanded.has("ref:doctors");
  const catOpen = ui.expanded.has("ref:care-cats");

  const addBenForm = `
    <form class="form-col" data-form="add-membre">
      <input class="field" name="prenom" placeholder="Prénom" required />
      <input class="field" name="nom" placeholder="Nom" required />
      ${renderDateField("date_naissance")}
      <div class="segment-row">
        <button type="button" class="segment active-week" data-action="pick-genre" data-value="M">Homme</button>
        <button type="button" class="segment" data-action="pick-genre" data-value="F">Femme</button>
      </div>
      <input type="hidden" name="genre" value="M" />
      <button type="submit" class="btn-primary">Ajouter le membre</button>
    </form>`;

  const addDocForm = `
    <form class="form-col" data-form="add-medecin">
      <input class="field" name="nom" placeholder="Nom du médecin" required />
      <div class="segment-row">
        <button type="button" class="segment active-week" data-action="pick-type-lieu" data-value="cabinet">Cabinet</button>
        <button type="button" class="segment" data-action="pick-type-lieu" data-value="clinique">Clinique</button>
        <button type="button" class="segment" data-action="pick-type-lieu" data-value="hopital">Hôpital</button>
      </div>
      <input type="hidden" name="type_lieu" value="cabinet" />
      <input class="field" name="telephone" placeholder="Numéro de téléphone" />
      <input class="field" name="specialite" placeholder="Nature" required />
      <button type="submit" class="btn-primary">Ajouter le médecin</button>
    </form>`;

  const addCatForm = `
    <form class="inline-form" data-form="add-categorie-soin">
      <input class="field" name="nom" placeholder="Nom de la catégorie" required />
      <button type="submit" class="btn-small" style="background:var(--ink)">Ajouter</button>
    </form>`;

  const addCards = isAdmin ? `
      ${renderExpandableAddCard("ref:add-ben", "Ajouter un membre de famille", addBenForm)}
  ` : "";

  const addDocCard = isAdmin ? `
      ${renderExpandableAddCard("ref:add-doc", "Ajouter un médecin", addDocForm)}
  ` : "";

  const addCatCard = isAdmin ? `
      ${renderExpandableAddCard("ref:add-cat", "Ajouter une catégorie de soin", addCatForm)}
  ` : "";

  return `
    <div class="stack">
      ${addCards}
      <div class="card" style="border-color:var(--week)">
        <div class="card-head" data-action="toggle-card" data-key="ref:famille">
          <div class="card-title" style="color:var(--week)">Famille</div>
          <div style="display:flex;align-items:center;gap:10px">
            <div class="card-preview">${state.membres.length} membre${state.membres.length > 1 ? "s" : ""}</div>
            <span class="chevron">${famOpen ? "▲" : "▼"}</span>
          </div>
        </div>
        <div class="card-body ${famOpen ? "open" : ""}">
          ${state.membres.length === 0 ? `<div class="small-label">Aucun membre.</div>` : `<ul class="list">${state.membres.map(renderMembreRow).join("")}</ul>`}
        </div>
      </div>

      ${addDocCard}
      <div class="card" style="border-color:var(--month)">
        <div class="card-head" data-action="toggle-card" data-key="ref:doctors">
          <div class="card-title" style="color:var(--month)">Médecins</div>
          <div style="display:flex;align-items:center;gap:10px">
            <div class="card-preview">${state.medecins.length} médecin${state.medecins.length > 1 ? "s" : ""}</div>
            <span class="chevron">${docOpen ? "▲" : "▼"}</span>
          </div>
        </div>
        <div class="card-body ${docOpen ? "open" : ""}">
          ${state.medecins.length === 0 ? `<div class="small-label">Aucun médecin.</div>` : `<ul class="list">${state.medecins.map(renderMedecinRow).join("")}</ul>`}
        </div>
      </div>

      ${addCatCard}
      <div class="card card-list-neutral">
        <div class="card-head" data-action="toggle-card" data-key="ref:care-cats">
          <div class="card-title">Catégories de soins</div>
          <div style="display:flex;align-items:center;gap:10px">
            <div class="card-preview">${state.categoriesSoin.length} catégorie${state.categoriesSoin.length > 1 ? "s" : ""}</div>
            <span class="chevron">${catOpen ? "▲" : "▼"}</span>
          </div>
        </div>
        <div class="card-body ${catOpen ? "open" : ""}">
          ${state.categoriesSoin.length === 0 ? `<div class="small-label">Aucune catégorie.</div>` : `<ul class="list">${state.categoriesSoin.map(renderCategorieSoinRow).join("")}</ul>`}
        </div>
      </div>
    </div>`;
}

function statusBadgeClass(status) {
  if (status === "rembourse") return "badge-current";
  if (status === "partiellement_rembourse") return "badge-danger";
  if (status === "initie") return "badge-past";
  return "badge-current";
}

function renderCnssDepositRow(d, editable) {
  if (d.date_depot_cnss) {
    if (editable && !d.numero_dossier) {
      return `
        <form class="inline-form dossier-date-row" data-form="assign-dossier-number" data-dossier-id="${d.id}" style="margin-bottom:8px">
          <input class="field" name="numero_dossier" placeholder="N° dossier CNSS" required />
          <button type="submit" class="btn-small" style="background:var(--month);white-space:nowrap">Définir N°</button>
        </form>`;
    }
    return "";
  }
  if (!editable) return "";
  return `
    <form class="inline-form dossier-date-row" data-form="save-date-depot-cnss" data-dossier-id="${d.id}" style="margin-bottom:8px">
      ${renderDateField("date_depot_cnss", { required: true, placeholder: "Date dépôt CNSS" })}
      <button type="submit" class="btn-check" style="background:var(--month)" title="Enregistrer">✓</button>
    </form>`;
}

function renderAssuranceDepositRow(d, editable) {
  if (d.date_depot_assurance || !editable) return "";
  return `
    <form class="inline-form dossier-date-row" data-form="save-date-depot-assurance" data-dossier-id="${d.id}" style="margin-bottom:12px">
      ${renderDateField("date_depot_assurance", { required: true, placeholder: "Date dépôt assurance" })}
      <button type="submit" class="btn-check" style="background:var(--week)" title="Enregistrer">✓</button>
    </form>`;
}

function renderReimbBlock(d, block, editable) {
  const isCnss = block === "cnss";
  const color = isCnss ? "var(--month)" : "var(--week)";
  const label = isCnss ? "CNSS" : "Assurance";
  const received = isCnss ? d.cnss_recu : d.assurance_recu;
  const depositDate = isCnss ? d.date_depot_cnss : d.date_depot_assurance;
  const receivedDate = isCnss ? d.date_cnss_recu : d.date_assurance_recu;
  const delayDays = received != null ? reimbursementDelayDays(depositDate, receivedDate) : null;
  const delayBadge = delayDays != null
    ? `<span class="badge badge-current reimb-delay-badge" title="Jours entre dépôt et saisie du remboursement">${delayDays}</span>`
    : "";
  const blockEditable = editable && received == null;
  return `
    <div class="reimb-block" style="border-color:${color}">
      <div class="reimb-title" style="color:${color}">
        <span>${label}</span>${delayBadge}
      </div>
      ${blockEditable ? `
        <form class="form-col" data-form="update-reimb" data-dossier-id="${d.id}" data-block="${block}">
          <input class="field" name="montant" type="number" min="0" step="0.01" placeholder="Montant" required />
          <button type="submit" class="btn-small" style="background:${color}">Enregistrer</button>
        </form>` : `
        <div class="small-label">Montant : ${received != null ? money(received) + " DH" : "—"}</div>`}
    </div>`;
}

function renderDossierCard(d) {
  const key = "dossier:" + d.id;
  const open = ui.expanded.has(key);
  const ben = state.membres.find(b => b.id === d.membre_id);
  const spent = dossierSpentTotal(d.id);
  const remainder = dossierRemainder(d);
  const editable = isDossierEditable(d);
  const remCls = remainder > 0 ? "danger" : "success";
  const doctor = state.medecins.find(doc => doc.id === d.medecin_id);
  const activeCats = getActiveCategoriesForDossier(d.id);

  const cnssRowHtml = renderCnssDepositRow(d, editable);
  const assuranceRowHtml = renderAssuranceDepositRow(d, editable);

  const reimbHtml = (d.date_depot_cnss || d.date_depot_assurance) ? `
    <div class="reimb-grid">
      ${d.date_depot_cnss ? renderReimbBlock(d, "cnss", editable) : ""}
      ${d.date_depot_assurance ? renderReimbBlock(d, "assurance", editable) : ""}
    </div>` : "";

  const categoriesHtml = state.categoriesSoin.length === 0
    ? `<div class="small-label">Créez des catégories de soins dans Référentiel.</div>`
    : activeCats.length === 0
      ? `<div class="small-label">Sélectionne une catégorie ci-dessus.</div>`
      : `<ul class="list">${activeCats.map(cat => renderDossierCategoryRow(d, cat)).join("")}</ul>`;

  const cancelBtn = editable && d.cnss_recu == null && d.numero_dossier ? `
    <button type="button" class="btn-danger" style="width:100%;margin-top:16px" data-action="cancel-dossier" data-dossier-id="${d.id}">Dossier annulé</button>` : "";

  return `
    <div class="card ${isDossierLocked(d) ? "disabled" : ""}" style="border-color:var(--month)">
      <div class="card-head" data-action="toggle-card" data-key="${key}">
        <div>
          <div class="card-title" style="color:var(--month)">N° ${esc(d.numero_dossier || "—")}</div>
          <div class="card-range">Dépôt CNSS ${d.date_depot_cnss ? formatDateFull(parseISODate(d.date_depot_cnss)) : "—"}</div>
          <div class="card-range">${ben ? esc(nomMembre(ben)) : "—"}</div>
          <span class="badge ${statusBadgeClass(d.statut)}">${STATUS_LABELS[d.statut] || d.statut}</span>
        </div>
        <div style="display:flex;align-items:center;gap:10px">
          <div class="card-preview">${money(spent)} DH<br><span class="small-label ${remCls}">Charge finale : ${money(remainder)} DH</span></div>
          <span class="chevron">${open ? "▲" : "▼"}</span>
        </div>
      </div>
      <div class="card-body ${open ? "open" : ""}">
        <div style="margin-bottom:10px">
          <div class="small-label"><strong>Médecin :</strong> ${doctor ? esc(doctor.nom) : "—"}</div>
          <div class="small-label"><strong>Consultation :</strong> ${formatDateFull(parseISODate(d.date_consultation))}</div>
          ${d.date_depot_assurance ? `<div class="small-label" style="color:var(--week)"><strong>Dépôt assurance :</strong> ${formatDateFull(parseISODate(d.date_depot_assurance))}</div>` : ""}
        </div>
        ${cnssRowHtml}
        ${assuranceRowHtml}
        ${reimbHtml}
        <div class="card-title" style="margin:16px 0 8px;font-size:14px">Soins par catégorie</div>
        ${renderDossierCategoryPicker(d.id)}
        ${categoriesHtml}
        ${cancelBtn}
      </div>
    </div>`;
}

function renderDossiersTab() {
  const initBtn = isAdmin
    ? `<button type="button" class="btn-primary" style="width:100%;margin-bottom:12px" data-action="open-init-dossier">＋ Initier un dossier</button>`
    : "";

  return `
    <div class="stack">
      ${initBtn}
      ${state.dossiers.length === 0
    ? `<div class="small-label">Aucun dossier.</div>`
    : state.dossiers.map(renderDossierCard).join("")}
    </div>`;
}

function renderModal() {
  const m = ui.modal;
  if (m.type === "init-dossier") {
    const benOpts = state.membres.map(b =>
      `<option value="${b.id}">${esc(nomMembre(b))}</option>`).join("");
    const docOpts = state.medecins.map(med =>
      `<option value="${med.id}">${esc(med.nom)} — ${libelleTypeLieu(med.type_lieu)}</option>`).join("");
    return `
      <div class="overlay" data-overlay-close="modal">
        <div class="sheet">
          <div class="sheet-title">Initier un dossier<button type="button" class="close-btn" data-action="close-modal">✕</button></div>
          <form class="form-col" data-form="init-dossier">
            <select class="field" name="membre_id" required>${renderSelectPlaceholder(benOpts, "Choisir un bénéficiaire…")}</select>
            <select class="field" name="medecin_id" required>${renderSelectPlaceholder(docOpts, "Choisir un médecin…")}</select>
            ${renderDateField("date_consultation", { required: true })}
            <button type="submit" class="btn-primary">Enregistrer</button>
          </form>
        </div>
      </div>`;
  }

  if (m.type === "edit-membre") {
    const b = state.membres.find(x => x.id === m.membreId);
    if (!b) return "";
    return `
      <div class="overlay" data-overlay-close="modal">
        <div class="sheet">
          <div class="sheet-title">Modifier membre<button type="button" class="close-btn" data-action="close-modal">✕</button></div>
          <form class="form-col" data-form="edit-membre" data-membre-id="${b.id}">
            <input class="field" name="prenom" value="${esc(b.prenom)}" required />
            <input class="field" name="nom" value="${esc(b.nom)}" required />
            ${renderDateField("date_naissance", { value: b.date_naissance })}
            <div class="segment-row">
              <button type="button" class="segment ${b.genre === "M" ? "active-week" : ""}" data-action="pick-genre" data-value="M">Homme</button>
              <button type="button" class="segment ${b.genre === "F" ? "active-week" : ""}" data-action="pick-genre" data-value="F">Femme</button>
            </div>
            <input type="hidden" name="genre" value="${b.genre}" />
            <button type="submit" class="btn-primary">Enregistrer</button>
          </form>
        </div>
      </div>`;
  }

  if (m.type === "edit-medecin") {
    const med = state.medecins.find(x => x.id === m.medecinId);
    if (!med) return "";
    const types = ["cabinet", "clinique", "hopital"];
    return `
      <div class="overlay" data-overlay-close="modal">
        <div class="sheet">
          <div class="sheet-title">Modifier médecin<button type="button" class="close-btn" data-action="close-modal">✕</button></div>
          <form class="form-col" data-form="edit-medecin" data-medecin-id="${med.id}">
            <input class="field" name="nom" value="${esc(med.nom)}" required />
            <div class="segment-row">
              ${types.map(t => `<button type="button" class="segment ${med.type_lieu === t ? "active-week" : ""}" data-action="pick-type-lieu" data-value="${t}">${libelleTypeLieu(t)}</button>`).join("")}
            </div>
            <input type="hidden" name="type_lieu" value="${med.type_lieu}" />
            <input class="field" name="telephone" value="${esc(med.telephone || "")}" />
            <input class="field" name="specialite" value="${esc(med.specialite || "")}" required />
            <button type="submit" class="btn-primary">Enregistrer</button>
          </form>
        </div>
      </div>`;
  }

  if (m.type === "edit-categorie-soin") {
    const c = state.categoriesSoin.find(x => x.id === m.categorieId);
    if (!c) return "";
    return `
      <div class="overlay" data-overlay-close="modal">
        <div class="sheet">
          <div class="sheet-title">Modifier catégorie<button type="button" class="close-btn" data-action="close-modal">✕</button></div>
          <form class="form-col" data-form="edit-categorie-soin" data-categorie-id="${c.id}">
            <input class="field" name="nom" value="${esc(c.nom)}" required />
            <button type="submit" class="btn-primary">Enregistrer</button>
          </form>
        </div>
      </div>`;
  }

  if (m.type === "add-action") {
    return `
      <div class="overlay" data-overlay-close="modal">
        <div class="sheet">
          <div class="sheet-title">Ajouter une action<button type="button" class="close-btn" data-action="close-modal">✕</button></div>
          <form class="form-col" data-form="add-action" data-dossier-id="${m.dossierId}" data-categorie-id="${m.categorieId}">
            <input class="field" name="montant" type="number" min="0" step="0.01" placeholder="Prix" required />
            <input class="field" name="lieu" placeholder="Lieu" required />
            ${renderDateField("date_soin")}
            <button type="submit" class="btn-primary">Enregistrer</button>
          </form>
        </div>
      </div>`;
  }

  if (m.type === "action-details") {
    const actions = actionsForCategory(m.dossierId, m.categorieId);
    const cat = state.categoriesSoin.find(c => c.id === m.categorieId);
    const d = state.dossiers.find(x => x.id === m.dossierId);
    const editable = d && canEditCareActions(d);
    const rows = actions.length === 0
      ? `<div class="small-label">Aucune action.</div>`
      : actions.map(a => `
        <div class="purchase-detail-row">
          <div>
            <div style="font-weight:600">${money(a.montant)} DH</div>
            <div class="small-label">${esc(a.lieu)} · ${formatDateFull(parseISODate(a.date_soin))}</div>
          </div>
          <div class="purchase-detail-trailing">
            ${editable ? `<div class="purchase-detail-actions">
            <button type="button" class="icon-btn edit" data-action="open-edit-action" data-id="${a.id}" title="Modifier">✏️</button>
            <button type="button" class="btn-delete" data-action="open-delete-action" data-id="${a.id}" title="Supprimer">🗑️</button>
          </div>` : ""}
          </div>
        </div>`).join("");
    return `
      <div class="overlay" data-overlay-close="modal">
        <div class="sheet">
          <div class="sheet-title">${cat ? esc(cat.nom) : "Détails"}<button type="button" class="close-btn" data-action="close-modal">✕</button></div>
          ${rows}
        </div>
      </div>`;
  }

  if (m.type === "edit-action") {
    const a = state.soins.find(x => x.id === m.actionId);
    if (!a) return "";
    return `
      <div class="overlay" data-overlay-close="modal">
        <div class="sheet">
          <div class="sheet-title">Modifier action<button type="button" class="close-btn" data-action="close-modal">✕</button></div>
          <form class="form-col" data-form="edit-action" data-id="${a.id}">
            <input class="field" name="montant" type="number" min="0" step="0.01" value="${a.montant}" required />
            <input class="field" name="lieu" value="${esc(a.lieu)}" required />
            ${renderDateField("date_soin", { value: a.date_soin })}
            <button type="submit" class="btn-primary">Enregistrer</button>
          </form>
        </div>
      </div>`;
  }

  if (m.type === "confirm-delete-action") {
    const a = state.soins.find(x => x.id === m.actionId);
    const label = a ? `${money(a.montant)} DH — ${a.lieu}` : "";
    return `
      <div class="overlay" data-overlay-close="modal">
        <div class="sheet">
          <div class="sheet-title">Confirmer la suppression<button type="button" class="close-btn" data-action="close-modal">✕</button></div>
          <p class="confirm-text">Voulez-vous vraiment supprimer cette action <strong>${esc(label)}</strong> ? Cette action est irréversible.</p>
          <div class="btn-row">
            <button type="button" class="btn-danger" data-action="confirm-delete-action" data-id="${m.actionId}">Supprimer</button>
            <button type="button" class="btn-secondary" data-action="close-modal">Annuler</button>
          </div>
        </div>
      </div>`;
  }

  if (m.type === "reimb-withdraw") {
    return `
      <div class="overlay" data-overlay-close="modal">
        <div class="sheet">
          <div class="sheet-title">Retrait <button type="button" class="close-btn" data-action="close-modal">✕</button></div>
          <form class="form-col" data-form="add-reimb-withdrawal">
            <input class="field" name="montant" type="number" min="0.01" step="0.01" placeholder="Montant" required autofocus />
            <button type="submit" class="btn-primary">Enregistrer</button>
          </form>
        </div>
      </div>`;
  }

  return "";
}
