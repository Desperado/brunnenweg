import { forgetTranslation, showSuggestion } from './note-helper.js';
import { clearPhotos, finishPhotos, hasPhotos, photosSaved, photoSnapshot, restorePhotos } from './photo.js';
import { nearestSpot } from './location.mjs';

const byId = id => document.getElementById(id);
const form = byId('form');
const day = byId('date');
const notes = byId('notes');
const draft = byId('draft');
const review = byId('review');
const status = byId('status');
const placeStatus = byId('place-status');
const portal = byId('portal');
const gloss = byId('gloss');
// True when the page is read in a language other than the report's: those readers
// get the report repeated in theirs and the note translator ready to use.
const otherLanguage = document.documentElement.lang !== draft.lang;
const wasteTypes = [...form.querySelectorAll('.chips input[type=checkbox]')];
const amounts = [...form.querySelectorAll('input[name=amount]')];
const mapPins = [...document.querySelectorAll('.map-pin')];
const locate = byId('locate');
const geoStatus = byId('geo-status');
const autoLocate = byId('auto-locate');
const autoLocationKey = 'brunnenweg.auto-location.v1';
const sessionKey = 'brunnenweg.draft.v1';
const places = {
  path: {
    sentence: 'auf dem Fußweg hinter der Ramlerstraße 27',
    note: 'Fußweg hinter der Ramlerstraße 27, vom Bärbel-Bohley-Ring zur Swinemünder Brücke'
  },
  bridge: {
    sentence: 'unter der Swinemünder Brücke am Durchgang zur Brunnenstraße',
    note: 'Unter der Swinemünder Brücke, im Durchgang zur Brunnenstraße'
  }
};
let prepared = null;
let canSave = true;
let copyRequest = 0;
let locationRequest = 0;
let autoLocationPreference = null;
try {
  const saved = localStorage.getItem(autoLocationKey);
  if (saved === 'on' || saved === 'off') autoLocationPreference = saved;
} catch {}

function resetLocationRequest() {
  locationRequest++;
  if (locate) {
    locate.disabled = false;
    geoStatus.textContent = '';
  }
}

function useLocation() {
  const request = ++locationRequest;
  locate.disabled = true;
  geoStatus.textContent = geoStatus.dataset.loading;
  function finish(result) {
    if (request !== locationRequest || form.hidden) return;
    locate.disabled = false;
    if (Object.hasOwn(places, result)) {
      form.elements.place.value = result;
      form.querySelector('input[name=place]:checked').dispatchEvent(new Event('input', { bubbles: true }));
    }
    geoStatus.textContent = geoStatus.dataset[result];
  }
  try {
    navigator.geolocation.getCurrentPosition(position => {
      const recent = Date.now() - position.timestamp <= 60000;
      finish(recent ? nearestSpot(position.coords) : 'unavailable');
    }, error => finish(error.code === 1 ? 'denied' : 'unavailable'),
    { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 });
  } catch {
    finish('unavailable');
  }
}

async function locateIfAlreadyAllowed() {
  if (!locate || form.hidden || form.elements.place.value || day.value !== today() || autoLocationPreference === 'off') return;
  if (autoLocationPreference === 'on') return useLocation();
  if (!navigator.permissions) return;
  const request = locationRequest;
  try {
    const permission = await navigator.permissions.query({ name: 'geolocation' });
    if (permission.state === 'granted' && request === locationRequest && day.value === today()) {
      if (autoLocate) autoLocate.defaultChecked = autoLocate.checked = true;
      useLocation();
    }
  } catch {
    // Browsers without geolocation permission queries still support the button.
  }
}

if (locate) {
  locate.addEventListener('click', useLocation);
  locate.hidden = false;
}
if (autoLocate) {
  autoLocate.defaultChecked = autoLocate.checked = autoLocationPreference === 'on';
  byId('auto-locate-control').hidden = false;
  autoLocate.addEventListener('change', () => {
    autoLocationPreference = autoLocate.checked ? 'on' : 'off';
    autoLocate.defaultChecked = autoLocate.checked;
    try { localStorage.setItem(autoLocationKey, autoLocationPreference); } catch {}
    resetLocationRequest();
    if (autoLocate.checked && !form.elements.place.value && day.value === today()) useLocation();
  });
}

function today() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

function observation() {
  return {
    place: form.elements.place.value,
    date: day.value,
    items: wasteTypes.filter(input => input.checked).map(input => input.value),
    amount: form.elements.amount.value,
    notes: notes.value,
    germanNotes: byId('use-suggestion').checked ? byId('suggestion-text').textContent : ''
  };
}

// A machine translation can be wrong in ways its author cannot see, so the report
// says where the wording came from and quotes the original for the office to check.
function noteText(entry) {
  const original = entry.notes.trim();
  if (!entry.germanNotes) return original;
  return entry.germanNotes + '\n\n(Maschinell aus dem Englischen übersetzt.' +
    (original ? ' Originaltext: „' + original + '“)' : ')');
}

function reportText(entry) {
  const date = entry.date.split('-').reverse().join('.');
  return [
    'Abfallmeldung – Bezirk Mitte, Flurstück 349',
    'Am ' + date + ' habe ich ' + places[entry.place].sentence + ' Abfall gesehen.',
    entry.items.length ? 'Art des Abfalls: ' + entry.items.join(', ') + '.' : '',
    entry.amount ? 'Menge: ' + entry.amount + '.' : '',
    noteText(entry),
    'Bitte prüfen Sie die Ablagerung und veranlassen Sie die Beseitigung.'
  ].filter(Boolean).join('\n\n');
}

// The report in the page language, built from the same observation as reportText.
// Keep the two in step: a line added to one belongs in the other.
function glossLines(entry) {
  const seen = new Date(entry.date + 'T00:00:00Z');
  const date = Number.isNaN(seen.getTime()) ? entry.date :
    new Intl.DateTimeFormat(document.documentElement.lang, { dateStyle: 'long', timeZone: 'UTC' }).format(seen);
  const items = wasteTypes.filter(input => entry.items.includes(input.value))
    .map(input => input.parentElement.textContent.trim()).join(', ');
  const amount = amounts.find(input => input.value === entry.amount)?.parentElement.textContent.trim();
  return [
    gloss.dataset.header,
    gloss.dataset.seen.replace('{date}', () => date).replace('{place}', () => gloss.dataset[entry.place]),
    items ? gloss.dataset.types.replace('{items}', () => items) : '',
    entry.amount && amount ? gloss.dataset.amount.replace('{amount}', () => amount) : '',
    entry.notes.trim(),
    entry.germanNotes ? gloss.dataset.translated : '',
    gloss.dataset.closing
  ].filter(Boolean);
}

function syncGloss() {
  gloss.hidden = !otherLanguage || !prepared;
  if (gloss.hidden) return;
  byId('gloss-text').replaceChildren(...glossLines(prepared).map(line => {
    const paragraph = document.createElement('p');
    paragraph.textContent = line;
    return paragraph;
  }));
  byId('gloss-edited').hidden = draft.value === reportText(prepared);
}

// Show the whole report. A review box that scrolls hides part of what is sent.
function fitDraft() {
  if (review.hidden) return;
  const top = window.scrollY;
  draft.style.overflowY = 'hidden';
  draft.style.height = 'auto';
  draft.style.height = draft.scrollHeight + draft.offsetHeight - draft.clientHeight + 'px';
  // Collapsing the box to measure it can shorten the page and move the view.
  window.scrollTo(window.scrollX, top);
}

function hasWork(entry) {
  return Boolean(prepared || entry.place || entry.items.length || entry.amount || entry.notes || entry.date !== day.max || hasPhotos());
}

function syncHandoff() {
  const offline = !navigator.onLine;
  byId('offline').hidden = !offline;
  portal.hidden = offline;
}

function storageUnavailable() {
  canSave = false;
  byId('privacy').textContent = byId('privacy').dataset.unavailable;
}

function snapshot() {
  return { entry: observation(), prepared, text: draft.value, suggestion: byId('suggestion-text').textContent, reviewing: !review.hidden };
}

function saveDraft() {
  const state = snapshot();
  const active = hasWork(state.entry);
  byId('erase').hidden = !active;
  if (!canSave) return;
  try {
    if (active) sessionStorage.setItem(sessionKey, JSON.stringify(state));
    else sessionStorage.removeItem(sessionKey);
  } catch {
    // Drop an outdated snapshot when a write exceeds the storage quota.
    try { sessionStorage.removeItem(sessionKey); } catch {}
    storageUnavailable();
  }
}

function readDraft() {
  // A language switch can carry the draft through a same-origin history entry
  // even when the browser refuses Web Storage. Consume this copy immediately.
  if (history.state?.brunnenwegTransfer) {
    const state = history.state.brunnenwegTransfer;
    history.replaceState(null, '');
    return state;
  }
  let raw;
  try {
    raw = sessionStorage.getItem(sessionKey);
  } catch {
    storageUnavailable();
  }
  if (raw) {
    try { return JSON.parse(raw); } catch {}
  }
  return null;
}

function validEntry(entry) {
  return entry && typeof entry.date === 'string' && typeof entry.notes === 'string' &&
    (entry.place === '' || Object.hasOwn(places, entry.place)) && Array.isArray(entry.items) &&
    entry.items.every(item => wasteTypes.some(input => input.value === item)) &&
    (entry.amount === undefined || amounts.some(input => input.value === entry.amount)) &&
    (entry.germanNotes === undefined || typeof entry.germanNotes === 'string');
}

function switchView(reviewing, focus = true) {
  resetLocationRequest();
  review.hidden = !reviewing;
  form.hidden = reviewing;
  copyRequest++;
  status.textContent = placeStatus.textContent = '';
  draft.removeAttribute('aria-invalid');
  byId(reviewing ? 'review-photo-slot' : 'form-photo-slot').append(byId('photo-tool'));
  syncHandoff();
  byId('keep').hidden = !prepared || draft.value === reportText(prepared);
  if (reviewing) {
    byId('portal-place').textContent = places[prepared.place].note;
    syncGloss();
    fitDraft();
  }
  if (focus) byId(reviewing ? 'heading' : 'form-heading').focus();
}

function restore(state) {
  form.reset();
  forgetTranslation();
  byId('note-assist').open = otherLanguage;
  day.max = today();
  day.value = day.max;
  draft.value = '';
  prepared = null;
  if (validEntry(state?.entry)) {
    const entry = state.entry;
    if (entry.place) form.elements.place.value = entry.place;
    day.value = entry.date;
    notes.value = entry.notes;
    const suggestion = typeof state.suggestion === 'string' ? state.suggestion : '';
    showSuggestion(entry.germanNotes || suggestion, Boolean(entry.germanNotes));
    for (const input of wasteTypes) input.checked = entry.items.includes(input.value);
    form.elements.amount.value = entry.amount || '';
    if (validEntry(state.prepared) && state.prepared.place && typeof state.text === 'string') {
      prepared = state.prepared;
      draft.value = state.text;
    }
  }
  clearErrors();
  syncMap();
  switchView(Boolean(prepared && state.reviewing), false);
  byId('erase').hidden = !hasWork(observation());
}

function clearErrors() {
  for (const error of form.querySelectorAll('.error')) error.textContent = '';
  for (const field of form.querySelectorAll('[aria-invalid]')) field.removeAttribute('aria-invalid');
}

function fail(field, messageId, reason = 'required') {
  const error = byId(messageId);
  error.textContent = error.dataset[reason];
  field.setAttribute('aria-invalid', 'true');
  field.focus();
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  await finishPhotos();
  if (form.hidden) return;
  clearErrors();
  day.max = today();
  const entry = observation();
  if (!entry.place) return fail(form.elements.place[0], 'place-error');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.date) || day.validity.badInput) return fail(day, 'date-error');
  if (entry.date > day.max) return fail(day, 'date-error', 'future');
  if (!entry.items.length && !entry.notes.trim() && !photoSnapshot().length) return fail(wasteTypes[0], 'waste-error');

  const nextText = reportText(entry);
  const oldText = prepared ? reportText(prepared) : null;
  if (nextText !== oldText) {
    if (prepared && draft.value !== oldText && !window.confirm(form.querySelector('[type=submit]').dataset.replace)) return;
    draft.value = nextText;
  }
  prepared = entry;
  switchView(true);
  saveDraft();
});

form.addEventListener('input', event => {
  if (event.target === autoLocate) return;
  const id = event.target.id;
  const messageId = event.target.name === 'place' ? 'place-error' : id === 'date' ? 'date-error' : 'waste-error';
  const error = byId(messageId);
  if (error.textContent) clearErrors();
  if (event.target.name === 'place') {
    resetLocationRequest();
    syncMap();
  } else if (event.target === day) resetLocationRequest();
  saveDraft();
});

form.addEventListener('click', event => {
  // Tapping an already selected radio also confirms a manual choice.
  if (event.target.name === 'place') resetLocationRequest();
});

function syncMap() {
  for (const pin of mapPins) pin.setAttribute('aria-pressed', String(pin.dataset.place === form.elements.place.value));
}

for (const pin of mapPins) {
  pin.disabled = false;
  pin.addEventListener('click', () => {
    form.elements.place.value = pin.dataset.place;
    clearErrors();
    switchView(false, false);
    syncMap();
    saveDraft();
    form.querySelector('input[name=place]:checked').focus();
  });
}

draft.addEventListener('input', () => {
  status.textContent = '';
  draft.removeAttribute('aria-invalid');
  fitDraft();
  syncGloss();
  saveDraft();
});
// A different width wraps the report onto a different number of lines.
window.addEventListener('resize', fitDraft);

// The city form opens in its own tab, so each value is copied when the form asks
// for it. The clipboard holds one value: only the latest copy stays confirmed.
async function copyValue(read, message, select) {
  const request = ++copyRequest;
  const text = read();
  status.textContent = placeStatus.textContent = '';
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    if (request !== copyRequest) return;
    // Without clipboard access, leave the value selected for the device's Copy command.
    select();
    message.textContent = message.dataset.manual;
    return;
  }
  if (request !== copyRequest || read() !== text) return;
  message.textContent = message.dataset.copied;
}

byId('copy').addEventListener('click', () => {
  if (!draft.value.trim()) {
    copyRequest++;
    placeStatus.textContent = '';
    status.textContent = status.dataset.empty;
    draft.setAttribute('aria-invalid', 'true');
    draft.focus();
    return;
  }
  copyValue(() => draft.value, status, () => {
    draft.focus();
    draft.select();
  });
});
byId('copy-place').addEventListener('click', () => {
  const place = byId('portal-place');
  copyValue(() => place.textContent, placeStatus, () => getSelection().selectAllChildren(place));
});
byId('back').addEventListener('click', () => {
  switchView(false);
  saveDraft();
});
byId('keep').addEventListener('click', () => {
  switchView(true);
  saveDraft();
});
byId('erase').addEventListener('click', event => {
  if (!window.confirm(event.currentTarget.dataset.confirm)) return;
  clearPhotos();
  restore(null);
  saveDraft();
  byId('form-heading').focus();
});

document.querySelector('.languages').addEventListener('click', async event => {
  const link = event.target.closest('a');
  if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  resetLocationRequest();
  try { localStorage.setItem('brunnenweg.language', link.hreflang); } catch {}
  event.preventDefault();
  await finishPhotos();
  saveDraft();
  if ((!canSave || !photosSaved()) && hasWork(observation())) {
    const state = snapshot();
    if (!photosSaved()) state.transferredPhotos = photoSnapshot();
    try {
      history.replaceState({ brunnenwegTransfer: state }, '', link.href);
      location.reload();
    } catch {
      byId('photo-memory').hidden = false;
      byId('photo-tool').scrollIntoView();
    }
  } else {
    location.assign(link.href);
  }
});

byId('photo-tool').addEventListener('photoschange', () => {
  if (photoSnapshot().length && byId('waste-error').textContent) {
    byId('waste-error').textContent = '';
    wasteTypes[0].removeAttribute('aria-invalid');
  }
  saveDraft();
});

function restoreTab() {
  const state = readDraft();
  restore(state);
  restorePhotos(state?.transferredPhotos);
}
restoreTab();
saveDraft();
byId('fallback').hidden = true;
byId('draft-tools').hidden = false;
locateIfAlreadyAllowed();
window.addEventListener('pagehide', resetLocationRequest);
window.addEventListener('pageshow', event => {
  if (event.persisted && canSave && photosSaved()) restoreTab();
});
window.addEventListener('online', syncHandoff);
window.addEventListener('offline', syncHandoff);
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    byId('offline-ready').hidden = false;
  }).catch(() => {
    // The form also works online when browser storage or workers are disabled.
  });
}
