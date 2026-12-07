/**
 * Controllo degli accessi.
 *
 * Con google.script.run qualsiasi pagina della web app (anche quella di conferma del cliente) può chiamare
 * ogni funzione globale il cui nome NON finisce con "_". Regola: le funzioni nuove sono private ("_").
 * Le poche pubbliche (trigger e strumenti da editor) iniziano con assertOwner_; la dashboard passa da adminCall.
 */

function isOwner_() {
  const active = Session.getActiveUser().getEmail();
  const effective = Session.getEffectiveUser().getEmail();
  return Boolean(active) && Boolean(effective) && active.toLowerCase() === effective.toLowerCase();
}

function isAdminKey_(key) {
  const secret = getConfig_(CONFIG_KEYS.ADMIN_SECRET, null);
  return Boolean(secret) && key === secret;
}

// Consente il proprietario (editor) e i trigger del progetto, riconosciuti dal loro ID.
function assertOwner_(e) {
  if (isOwner_()) return;
  if (e && e.triggerUid && ScriptApp.getProjectTriggers().some(t => t.getUniqueId() === e.triggerUid)) return;
  throw new Error('Accesso negato.');
}

// Le sole operazioni che la dashboard può richiedere.
function adminOperations_() {
  return {
    forceSyncAndUpdatePhones: forceSyncAndUpdatePhones_,
    getClientHistory: getClientHistory_,
    getClientsPage: getClientsPage_,
    getConfirmationLinksEnabled: getConfirmationLinksEnabled_,
    getReminderDataForDay: getReminderDataForDay_,
    getSalonSettings: getSalonSettings_,
    saveSalonSettings: saveSalonSettings_,
    searchInSheets: searchInSheets_,
    sendSingleReminderViaWaha: sendSingleReminderViaWaha_,
    setConfirmationLinksEnabled: setConfirmationLinksEnabled_,
    updateSentStatus: updateSentStatus_
  };
}

function adminCall(adminKey, operation, args) {
  if (!isOwner_() && !isAdminKey_(adminKey)) {
    throw new Error('Accesso negato.');
  }
  const operations = adminOperations_();
  if (!Object.prototype.hasOwnProperty.call(operations, operation)) {
    throw new Error('Operazione non consentita.');
  }
  return operations[operation].apply(null, args || []);
}
