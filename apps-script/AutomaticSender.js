function notifyGotify_(title, message, priority) {
  try {
    const props = PropertiesService.getScriptProperties();
    const url = props.getProperty('GOTIFY_URL');
    const token = props.getProperty('GOTIFY_TOKEN');
    if (!url || !token) return;
    UrlFetchApp.fetch(url.replace(/\/$/, "") + '/message', {
      method: 'post',
      contentType: 'application/json',
      headers: { 'X-Gotify-Key': token },
      payload: JSON.stringify({ title: title, message: message, priority: priority }),
      muteHttpExceptions: true
    });
  } catch (e) {
    Logger.log("Gotify non raggiungibile: " + e.message);
  }
}

function testGotify(e) {
  assertOwner_(e);
  notifyGotify_("Test da Apps Script", "Se leggi questo, Google raggiunge Gotify.", 3);
}












/**
 * Funzione principale AGGIORNATA per WAHA.
 * Invia i promemoria automatici parlando direttamente con l'API di WAHA sul tuo VPS.
 * Viene eseguita da un trigger giornaliero.
 */
function sendAutomaticReminders(e) {
  assertOwner_(e);
  Logger.log("--- [WAHA] Avvio processo di invio promemoria automatici ---");

  const wahaBaseUrl = getConfig_(CONFIG_KEYS.WEBHOOK_URL, null);
  const apiKey = getConfig_(CONFIG_KEYS.WEBHOOK_SECRET, null);

  if (!wahaBaseUrl || !apiKey || !wahaBaseUrl.startsWith('http')) {
    Logger.log("ERRORE: URL di WAHA o API Key non configurati correttamente nelle Proprietà dello Script.");
    return;
  }

  const confirmationDays = parseInt(getConfig_(CONFIG_KEYS.CONFIRMATION_DAYS_IN_ADVANCE, '1'), 10);
  const confirmationLinksEnabled = getConfirmationLinksEnabled_();
  const templateConfirmation = getConfig_(CONFIG_KEYS.MESSAGE_TEMPLATE, DEFAULT_CONFIRMATION_TEMPLATE) || DEFAULT_CONFIRMATION_TEMPLATE;
  const finalReminderEnabled = getConfig_(CONFIG_KEYS.FINAL_REMINDER_ENABLED, 'true') === 'true';
  const finalOnlyConfirmed = getConfig_(CONFIG_KEYS.FINAL_REMINDER_ONLY_CONFIRMED, 'false') === 'true';
  const templateFinal = getConfig_(CONFIG_KEYS.MESSAGE_TEMPLATE_FINAL, DEFAULT_FINAL_TEMPLATE) || DEFAULT_FINAL_TEMPLATE;

  let totalSent = 0;
  let totalAttempted = 0;
  const errors = [];

  const wahaSession = getConfig_(CONFIG_KEYS.WAHA_SESSION, "default");

  function sendWahaMsg(chatId, text) {
    const payload = {
      chatId: chatId,
      text: text,
      session: wahaSession,
      linkPreview: false
    };

    const options = {
      method: "post",
      contentType: "application/json",
      headers: { "X-Api-Key": apiKey },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    };
    const apiUrl = `${wahaBaseUrl.replace(/\/$/, "")}/api/sendText`;
    return UrlFetchApp.fetch(apiUrl, options);
  }

  // Lo stato ([OK], [SPOSTARE]...) sta nel titolo dell'evento: il nome nella cache ne è privo.
  // Si leggono gli eventi del giorno, così vale il titolo della singola ricorrenza.
  function titlesByEventId(dayKey) {
    const { startDate, endDate } = calculateDateRange_(dayKey);
    return new Map(getCalendar_().getEvents(startDate, endDate).map(ev => [ev.getId(), ev.getTitle()]));
  }
  const isCancelledTitle = title => /^\s*\[(?:SPOSTARE|ANNULLATO)\]/i.test(title || '');
  const isConfirmedTitle = title => /^\s*\[(?:OK|CONFERMATO)\]/i.test(title || '');

  // ---- FASE 1: Richiesta di conferma N giorni prima ----
  if (confirmationDays > 0 && confirmationLinksEnabled) {
    const dayKey = confirmationDays === 1 ? 'tomorrow' : (confirmationDays === 2 ? 'dayAfterTomorrow' : (confirmationDays === 3 ? 'in3days' : confirmationDays));
    const confirmAppointments = getReminderDataForDay_(dayKey) || [];
    Logger.log(`[Fase 1 - Conferma ${confirmationDays}gg prima] Trovati ${confirmAppointments.length} appuntamenti.`);

    const titles = titlesByEventId(dayKey);
    const toSendConfirm = confirmAppointments.filter(app => {
      const hasValidNumber = app.number && app.number !== "N/A";
      const isAlreadySent = getSentStatus_(app.id, 'confirm') || getSentStatus_(app.id);
      const isCancelled = isCancelledTitle(titles.get(app.id));
      return hasValidNumber && !isAlreadySent && !isCancelled;
    });

    for (const app of toSendConfirm) {
      totalAttempted++;
      try {
        const confirmUrl = confirmationLinksEnabled ? getConfirmationUrl_(app) : '';
        const personalMessage = personalizeMessage_(templateConfirmation, app.firstName, app.date, app.time, confirmUrl);
        const cleanNumber = app.number.toString().replace(/[^\d]/g, "");
        const chatId = cleanNumber + "@c.us";

        const response = sendWahaMsg(chatId, personalMessage);
        const code = response.getResponseCode();
        if (code === 200 || code === 201) {
          updateSentStatus_(app.id, true, 'confirm');
          updateSentStatus_(app.id, true);
          totalSent++;
          Logger.log(`✅ [Conferma] Inviato a ${app.name} (${cleanNumber})`);
        } else {
          const reason = `HTTP ${code}: ${response.getContentText().substring(0, 100)}`;
          errors.push(reason);
          Logger.log(`❌ ERRORE invio conferma a ${app.name}: ${reason}`);
        }
        if (toSendConfirm.length > 1) {
          Utilities.sleep(2000);
        }
      } catch (err) {
        errors.push(err.message);
        Logger.log(`⚠️ ERRORE critico conferma per ${app.name}: ${err.message}`);
      }
    }
  }

  // ---- FASE 2: Promemoria finale il giorno prima (se confirmationDays != 1 o conferma disattivata, e finalReminderEnabled) ----
  if ((confirmationDays !== 1 || !confirmationLinksEnabled) && finalReminderEnabled) {
    const tomorrowAppointments = getReminderDataForDay_("tomorrow") || [];
    Logger.log(`[Fase 2 - Promemoria Finale 24h] Trovati ${tomorrowAppointments.length} appuntamenti per domani.`);

    const titles = titlesByEventId("tomorrow");
    const toSendFinal = tomorrowAppointments.filter(app => {
      const hasValidNumber = app.number && app.number !== "N/A";
      const isAlreadySentFinal = getSentStatus_(app.id, 'final');
      const isCancelled = isCancelledTitle(titles.get(app.id));
      const isConfirmed = isConfirmedTitle(titles.get(app.id));

      if (finalOnlyConfirmed && !isConfirmed) {
        return false;
      }
      return hasValidNumber && !isAlreadySentFinal && !isCancelled;
    });

    for (const app of toSendFinal) {
      totalAttempted++;
      try {
        const personalMessage = personalizeMessage_(templateFinal, app.firstName, app.date, app.time, null);
        const cleanNumber = app.number.toString().replace(/[^\d]/g, "");
        const chatId = cleanNumber + "@c.us";

        const response = sendWahaMsg(chatId, personalMessage);
        const code = response.getResponseCode();
        if (code === 200 || code === 201) {
          updateSentStatus_(app.id, true, 'final');
          updateSentStatus_(app.id, true);
          totalSent++;
          Logger.log(`✅ [Promemoria Finale] Inviato a ${app.name} (${cleanNumber})`);
        } else {
          const reason = `HTTP ${code}: ${response.getContentText().substring(0, 100)}`;
          errors.push(reason);
          Logger.log(`❌ ERRORE finale per ${app.name}: ${reason}`);
        }
        if (toSendFinal.length > 1) {
          Utilities.sleep(2000);
        }
      } catch (err) {
        errors.push(err.message);
        Logger.log(`⚠️ ERRORE critico finale per ${app.name}: ${err.message}`);
      }
    }
  }

  Logger.log(`--- Fine processo: ${totalSent} inviati su ${totalAttempted} tentativi ---`);

  if (totalAttempted > 0) {
    if (errors.length === 0) {
      notifyGotify_("✅ Promemoria WhatsApp", `${totalSent} promemoria inviati con successo.`, 3);
    } else {
      notifyGotify_("❌ Promemoria WhatsApp", `${totalSent} inviati su ${totalAttempted}, ${errors.length} errori (${errors[0]}).`, 8);
    }
  }
}

/**
 * Crea o aggiorna il trigger giornaliero per l'invio automatico dei promemoria.
 */
function setupDailyReminderTrigger_() {
  const functionName = "sendAutomaticReminders";
  const triggers = ScriptApp.getProjectTriggers();
  for (const trigger of triggers) {
    if (trigger.getHandlerFunction() === functionName) {
      ScriptApp.deleteTrigger(trigger);
    }
  }
  ScriptApp.newTrigger(functionName)
    .timeBased()
    .atHour(9) 
    .everyDays(1)
    .create();
  Logger.log(`Trigger giornaliero configurato per le 9:00 AM.`);
}
