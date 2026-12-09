# waha-calendar-reminder

[![Google Apps Script](https://img.shields.io/badge/Google%20Apps%20Script-4285F4?style=flat&logo=google&logoColor=white)](https://developers.google.com/apps-script)
[![Google Calendar](https://img.shields.io/badge/Google%20Calendar-4285F4?style=flat&logo=googlecalendar&logoColor=white)](https://workspace.google.com/products/calendar/)
[![Google Contacts](https://img.shields.io/badge/Google%20Contacts-4285F4?style=flat&logo=googlecontacts&logoColor=white)](https://contacts.google.com/)
[![Google Sheets](https://img.shields.io/badge/Google%20Sheets-34A853?style=flat&logo=googlesheets&logoColor=white)](https://workspace.google.com/products/sheets/)
[![WAHA](https://img.shields.io/badge/WAHA-WhatsApp%20HTTP%20API-25D366?style=flat&logo=whatsapp&logoColor=white)](https://waha.devlike.pro/)
[![Tests](https://img.shields.io/badge/tests-243%20passed-2ea44f?style=flat&logo=node.js&logoColor=white)](tests/apps-script)
[![License: MIT](https://img.shields.io/badge/license-MIT-informational?style=flat)](LICENSE)

A Google Apps Script automation that connects **Google Calendar**, **Google Contacts**, and **Google Sheets** to a self-hosted [WAHA](https://waha.devlike.pro/) (WhatsApp HTTP API) instance.

It sends automated appointment reminders via WhatsApp with interactive 1-click confirmation pages that update your Google Calendar in real time.

**Key workflow advantage: Zero calendar clutter.**  
Unlike tools that force you to type phone numbers into event titles (e.g. `Appointment Mario Rossi +39347...`), you just write the client's name. The system automatically resolves, normalizes, and verifies their phone number from your **Google Contacts** address book.

---

## Screenshots

### Operator Dashboard
<p align="center">
  <img src="assets/screenshots/dashboard.png" width="620" alt="Operator Dashboard" />
</p>

### Settings & Reminder Configuration
<p align="center">
  <img src="assets/screenshots/settings.png" width="620" alt="Settings and Reminder Configuration" />
</p>

### Client Experience (WhatsApp & 1-Click Confirmation)
<p align="center">
  <img src="assets/screenshots/whatsapp-preview.png" width="31%" alt="WhatsApp Reminder" />
  <img src="assets/screenshots/client-confirmation.png" width="31%" alt="1-Click Confirmation" />
  <img src="assets/screenshots/client-confirmed.png" width="31%" alt="Confirmed State" />
</p>

---

## How It Works

1. **Calendar Polling & Diff Detection:**
   A time-driven trigger runs every 5 minutes and rests from 22:00 to 07:00. It checks upcoming events (today + 3 days) against a spreadsheet cache. If nothing changed, it exits immediately without making any spreadsheet write calls, staying well within Google's daily script quotas.
2. **Contact Lookup (Google People API):**
   When new appointments are detected, phone numbers are retrieved from Google Contacts. The matching logic handles reversed names (e.g. `Rossi Mario` vs `Mario Rossi`), accent variations, and flags homonyms instead of guessing numbers.
3. **Automated Sending (WAHA):**
   A daily trigger (09:00) sends a confirmation request `CONFIRMATION_DAYS_IN_ADVANCE` days before the appointment (default: 1). A separate final reminder goes out the day before, only when that number is not 1 or confirmation links are off. Events marked `[SPOSTARE]` or `[ANNULLATO]` are skipped.
4. **1-Click Confirmation:**
   Messages can include a unique tokenized link. When opened, the client sees their appointment details with two actions:
   - **Confirm:** Event title receives an `[OK]` prefix and changes to green.
   - **Reschedule / Cancel:** Event title receives a `[SPOSTARE]` prefix and changes to red.
   Once submitted, the link locks into a read-only state to prevent conflicting re-submissions.

```mermaid
flowchart TD
    Cal["Google Calendar"] -->|Every minute| Sync["Sync Engine"]
    Sync -->|No changes| Exit["Exit (0 writes)"]
    Sync -->|Changes found| Lookup["Google Contacts (People API)"]
    Lookup -->|Resolve and Normalize Phone| Sheets["Google Sheets Cache"]
    
    Cron["Daily Sender (09:00)"] -->|Read upcoming day| Sheets
    Cron -->|HTTP POST| WAHA["WAHA Instance"]
    WAHA -->|WhatsApp| ClientPhone["Client WhatsApp"]
    
    ClientPhone -->|Open token link| WebApp["Confirmation WebApp"]
    WebApp -->|Update status and color| Cal
```

---

## Smart Contact Resolution (Google People API)

Most reminder tools force you to type phone numbers directly into calendar titles or descriptions (e.g. `Appointment Mario Rossi +393471234567`).

This project integrates directly with your **Google Contacts** address book via Google People API to keep your calendar natural and uncluttered:

- **Clean calendar titles:** Simply create events with the client's name (e.g. `Mario Rossi` or `Mario Rossi (colore + taglio)`). Configured service keywords are stripped automatically.
- **Order and accent tolerance:** Matches names regardless of ordering (`Rossi Mario` matches `Mario Rossi`), case, or accent variations (`José` matches `Jose`).
- **Anti-homonym protection:** If your contacts contain multiple people with the same name and different numbers, the system **never guesses**. It leaves the appointment without a number, so nothing is sent to the wrong client.
- **Automatic phone normalization:** Cleans formatting (spaces, dashes, brackets, leading zeros) and prepends the international country code (`COUNTRY_CODE`, default: `39`).
- **Continuous background backfill:** If you create an appointment before saving the client's number, the engine flags it and retries at configured intervals (`PHONE_RETRY_MINUTES`). As soon as you add the contact on your smartphone, the next sync cycle picks up the number and updates the sheets automatically.

---

## Key Features

- **Google Contacts address book sync:** Zero manual copy-pasting of phone numbers. Matches contacts intelligently from your phone's address book.
- **Quota-friendly sync:** Uses in-memory state comparison before touching Google Sheets. Free Google accounts (`@gmail.com`) stay comfortably under the 90-minute daily execution limit.
- **Interactive client confirmation:** Clients do not need to reply with text or have a Google account. Tapping the link directly updates the operator's calendar.
- **Anti-replay locking:** Tokens are single-use. Once an appointment is confirmed or flagged, the page informs the client that changes require calling directly.
- **Privacy & security:** The web app strictly separates client confirmation views (`?token=<token>`) from the operator dashboard. Anonymous visits to the dashboard root return an access denied page unless authenticated as the owner account or using the admin secret. Server functions enforce the same check.
- **Operational alerts via Gotify:** Optional notifications for consecutive sync errors, high quota consumption (>80%), or appointments missing phone numbers.
- **Comprehensive test suite:** 243 unit and integration tests written with Node's native test runner (`node:test`), mocking Google Apps Script services (SpreadsheetApp, CalendarApp, CacheService, PropertiesService, People API).

---

## Requirements

- A Google account (personal or Google Workspace).
- A Google Spreadsheet.
- A running [WAHA](https://waha.devlike.pro/) instance (Docker / VPS).
- Node.js >= 18 (for local development, running tests, or using clasp).
- Google clasp CLI: `npm install -g @google/clasp`

---

## Setup Guide

### 1. Create the Google Spreadsheet

Create an empty Google Spreadsheet and note its ID. The script creates the tabs it needs, with headers, on first use:

| Tab | Content | Columns |
| :--- | :--- | :--- |
| `Clienti` | Clients directory | Name, Phone, Last Appointment, Total Appointments |
| `Storico` | Appointment log | Appointment ID, Client Name, Date, Time |
| `CachePromemoria` | Active window (today + 3 days) | Appointment ID, Client Name, Phone, Date, Time |
| `Archivio` | Clients removed by the nightly cleanup | Name, Phone, Last Appointment, Total Appointments, Archived Date, Reason |

The script reads columns by position, so you can translate the headers but not reorder them.

> **Upgrading:** earlier versions created tabs literally named `ALL_CLIENTS_SHEET_NAME`, `ALL_APPOINTMENTS_SHEET_NAME` and `CACHED_APPOINTMENTS_SHEET_NAME`. If they exist they are still used. To switch to the short names, pause the triggers, delete any unused tab with the short name, then rename the long one.

---

### 2. Deploy with Clasp

Clone this repository and push the code to your Apps Script project:

```bash
git clone https://github.com/mattiamelodia/waha-calendar-reminder.git
cd waha-calendar-reminder

# Login to Google
clasp login

# Link your Apps Script project (create or clone)
clasp create --type sheets --parentId "<YOUR_SPREADSHEET_ID>" --rootDir apps-script
# or if you already have a script ID:
# clasp clone "<YOUR_SCRIPT_ID>" --rootDir apps-script

# Push files
clasp push
```

---

### 3. Configure Script Properties

In the Apps Script Editor, go to **Project Settings > Script Properties** (or run `setup()` once to populate default values):

| Key | Required | Description | Default |
| :--- | :--- | :--- | :--- |
| `SHEET_ID` | Yes | The ID of your Google Spreadsheet | - |
| `WEBHOOK_URL` | Yes | WAHA base URL (`https://<domain>`, without `/api/sendText`) | - |
| `WEBHOOK_SECRET` | Yes | WAHA API key (`X-Api-Key`) | - |
| `WAHA_SESSION` | No | WAHA session name | `default` |
| `CALENDAR_ID` | No | Calendar to read | `default` |
| `MESSAGE_TEMPLATE` | No | Confirmation request. Supports `%NOME%`, `%DATA%`, `%ORE%`, `%LINK%` | Italian text |
| `MESSAGE_TEMPLATE_FINAL` | No | Final reminder. Same placeholders, no link | Italian text |
| `CONFIRMATION_DAYS_IN_ADVANCE` | No | Days before the appointment for the confirmation request | `1` |
| `ENABLE_CONFIRMATION_LINKS` | No | Include the 1-click confirmation link | `true` |
| `SHORTEN_CONFIRMATION_URLS` | No | Shorten links through TinyURL (the link, with its token, is sent to that service) | `true` |
| `FINAL_REMINDER_ENABLED` | No | Send the final reminder | `true` |
| `FINAL_REMINDER_ONLY_CONFIRMED` | No | Final reminder only to events marked `[OK]` | `false` |
| `COUNTRY_CODE` | No | International dial code for phone normalization | `39` |
| `PHONE_RETRY_MINUTES` | No | Minutes between lookups for missing numbers (paused 22:00-07:00) | `10` |
| `WORDS_TO_REMOVE` | No | JSON array of words to remove from calendar titles | `[]` |
| `ADMIN_SECRET` | No | Dashboard access via `?admin=<SECRET>` | generated by `setup()` |
| `ALERT_NUMBER` | No | WhatsApp number that gets the names of clients with no valid phone (set it in the dashboard settings) | empty |
| `WEBAPP_URL` | No | Web app URL used in confirmation links | detected |
| `ICON_URL` | No | Public HTTPS URL of a PNG used as the dashboard icon | - |
| `GOTIFY_URL`, `GOTIFY_TOKEN` | No | Gotify server and application token for alerts | - |

---

### 4. Initialize Triggers

From the Apps Script code editor:
1. Select `setup` and click **Run**. It fills in missing properties and creates the triggers for calendar sync (every 5 minutes), reminders (09:00) and the two nightly cleanups (03:00 and 03:30).
2. Select `setupAlertTriggers` and click **Run**. It adds the 08:30 check for missing phone numbers tomorrow and the day after (saving an alert number in the dashboard settings adds it too).
3. Review and grant the requested OAuth permissions when prompted.

---

### 5. Deploy Web App

To enable the confirmation interface and operator dashboard:
1. Click **Deploy > New Deployment**.
2. Select type: **Web app**.
3. Set **Execute as**: `Me`.
4. Set **Who has access**: `Anyone` (required so clients can confirm without needing a Google login).
5. Copy the generated Web App URL.

> Note: the Google account that runs the web app opens the dashboard directly, as do links with `?admin=<ADMIN_SECRET>`. Anyone else gets a locked screen with no data: typing `ADMIN_SECRET` once unlocks it and the device remembers it.

---

## Installable Dashboard (optional)

Apps Script cannot serve a web app manifest, so [pwa/](pwa/) is a small static page that installs on the phone and opens the dashboard. Client confirmation pages are not affected.

1. Copy `pwa/` to any static host with HTTPS.
2. On the host copy only, replace `__URL_EXEC__` in `index.html` with your web app `/exec` URL.
3. Set the script property `ICON_URL` to `https://<host>/icona-192.png` to give the dashboard tab the same icon.
4. Open `https://<host>/` on the phone and install it (on iPhone: Share > Add to Home Screen).

The phone must be signed in to the Google account that owns the script. The dashboard keeps the last appointment list (names and times, no phone numbers) in the browser, shows it read-only on opening, and then refreshes it.

---

## Local Development & Tests

The test suite runs completely offline with no dependencies on external Google services:

```bash
# Run unit & integration tests
npm test

# Or using Make
make test
```

---

## Documentation

For a detailed breakdown of functions, data schemas, locking mechanisms, and operational procedures, see:
- [docs/architecture.md](docs/architecture.md)

---

## License

MIT License. See [LICENSE](LICENSE) for details.
