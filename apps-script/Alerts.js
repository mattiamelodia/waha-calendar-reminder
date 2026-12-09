/**
 * Gotify alerts for sync failures, missing phone numbers and quota.
 */

function notifyOnce_(key, title, message, priority, cooldownMin) {
  const props = PropertiesService.getScriptProperties();
  const propKey = `LASTNOTIFY_${key}`;
  const lastNotifyMs = Number(props.getProperty(propKey)) || 0;
  const nowMs = new Date().getTime();
  const cooldownMs = (Number(cooldownMin) || 0) * 60 * 1000;

  if (lastNotifyMs > 0 && (nowMs - lastNotifyMs) < cooldownMs) {
    Logger.log(`[Alerts] Notifica "${key}" saltata per cooldown (${cooldownMin} min).`);
    return false;
  }

  notifyGotify_(title, message, priority);
  props.setProperty(propKey, String(nowMs));
  return true;
}

function nextFailStreak_(prev, ok) {
  if (ok) return 0;
  return (Number(prev) || 0) + 1;
}

// Avvisa se domani o dopodomani qualcuno non ha un numero utilizzabile: quel cliente non riceverebbe il promemoria.
function checkTomorrowNumbers(e) {
  assertOwner_(e);
  const cacheData = getClientSheet_(CONFIG_KEYS.CACHED_APPOINTMENTS_SHEET_NAME).getDataRange().getDisplayValues();

  const days = [['Domani', 'domani', 1], ['Dopodomani', 'dopodomani', 2]].map(([title, word, offset]) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    const dateStr = formatDate_(date, "yyyy-MM-dd");
    const missing = cacheData.slice(1)
      .filter((row) => row[CACHE_COL_DATE] === dateStr && !formatPhoneNumber_(row[CACHE_COL_PHONE]))
      .sort((x, y) => String(x[CACHE_COL_TIME]).localeCompare(String(y[CACHE_COL_TIME])));
    return { title, word, missing };
  }).filter((day) => day.missing.length > 0);

  if (days.length === 0) return;

  // Gotify (per chi gestisce il server) riceve solo i numeri; i nomi vanno a chi usa l'agenda.
  const counts = days.map((d, i) => i === 0
    ? `${d.missing.length} appuntamenti di ${d.word} senza numero`
    : `${d.missing.length} di ${d.word}`).join(', ');
  const sentNow = notifyOnce_("tomorrow_missing", "Promemoria Appuntamenti", `⚠️ ${counts}`, 6, 600);
  if (!sentNow) return;

  const lines = days.map((d) =>
    `${d.title}: ${d.missing.map((row) => `${row[CACHE_COL_NAME]} (${row[CACHE_COL_TIME]})`).join(', ')}`);
  sendOperatorWhatsApp_(['⚠️ Appuntamenti senza numero', ...lines, 'Aggiungi il numero nei Contatti Google.'].join('\n'));
}

// WhatsApp al "numero per gli avvisi" delle Impostazioni. Se è quello che spedisce, arriva nella chat con se stessi.
function sendOperatorWhatsApp_(text) {
  const number = getConfig_(CONFIG_KEYS.ALERT_NUMBER, '');
  if (!number) return;

  const baseUrl = getConfig_(CONFIG_KEYS.WEBHOOK_URL, null);
  const apiKey = getConfig_(CONFIG_KEYS.WEBHOOK_SECRET, null);
  const phone = formatPhoneNumber_(number);
  if (!phone || !baseUrl || !apiKey) {
    Logger.log("[Alerts] Avviso WhatsApp non inviato: controlla il numero per gli avvisi e la configurazione di WAHA.");
    return;
  }

  try {
    const response = UrlFetchApp.fetch(`${baseUrl.replace(/\/$/, "")}/api/sendText`, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'X-Api-Key': apiKey },
      payload: JSON.stringify({
        chatId: `${phone}@c.us`,
        text: text,
        session: getConfig_(CONFIG_KEYS.WAHA_SESSION, 'default'),
        linkPreview: false
      }),
      muteHttpExceptions: true
    });
    const code = response.getResponseCode();
    if (code !== 200 && code !== 201) {
      Logger.log(`[Alerts] Avviso WhatsApp rifiutato: HTTP ${code}: ${response.getContentText().substring(0, 100)}`);
    }
  } catch (err) {
    Logger.log("[Alerts] Avviso WhatsApp non inviato: " + err.message);
  }
}

function checkQuotaUsage_() {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = formatDate_(yesterday, "yyyy-MM-dd");
  const key = `RUNSTATS_${yesterdayStr}`;

  const props = PropertiesService.getScriptProperties();
  const statsJson = props.getProperty(key);
  if (!statsJson) return;

  try {
    const stats = JSON.parse(statsJson);
    const msUsed = Number(stats.ms) || 0;
    const quotaMinutes = Number(props.getProperty("QUOTA_MINUTES")) || 90;
    const usedMinutes = msUsed / (60 * 1000);
    const usageRatio = usedMinutes / quotaMinutes;

    if (usageRatio > 0.8) {
      const pct = Math.round(usageRatio * 100);
      notifyOnce_(
        "quota_warning",
        "Avviso Quota Trigger",
        `⚠️ Utilizzo quota trigger al ${pct}% (${Math.round(usedMinutes)} min su ${quotaMinutes} min)`,
        7,
        1440
      );
    }
  } catch (e) {
    Logger.log(`[Alerts] Errore verifica quota: ${e}`);
  }
}

function setupAlertTriggers(e) {
  assertOwner_(e);
  createAlertTrigger_();
}

function createAlertTrigger_() {
  Logger.log("Configurazione trigger per checkTomorrowNumbers (8:30)...");
  const triggers = ScriptApp.getProjectTriggers();
  for (const trigger of triggers) {
    if (trigger.getHandlerFunction() === "checkTomorrowNumbers") {
      ScriptApp.deleteTrigger(trigger);
      Logger.log("Rimosso trigger esistente per checkTomorrowNumbers.");
    }
  }

  ScriptApp.newTrigger("checkTomorrowNumbers")
    .timeBased()
    .atHour(8)
    .nearMinute(30)
    .everyDays(1)
    .create();

  Logger.log("Trigger giornaliero per checkTomorrowNumbers configurato per le 8:30.");
}
