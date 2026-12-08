const notes = document.getElementById('notes');
const button = document.getElementById('translate');
const cancel = document.getElementById('cancel-translation');
const status = document.getElementById('translation-status');
const suggestion = document.getElementById('suggestion-text');
const use = document.getElementById('use-suggestion');
let active = null;
let translator = null;

function stop() {
  active?.abort();
  active = null;
  button.disabled = false;
  cancel.hidden = true;
  status.textContent = '';
}

export function showSuggestion(text = '', accepted = false) {
  stop();
  suggestion.textContent = text;
  use.checked = accepted && Boolean(text);
  document.getElementById('suggestion').hidden = !text;
  if (text) document.getElementById('note-assist').open = true;
}

export function forgetTranslation() {
  showSuggestion();
  if (translator) translator.delete().catch(() => {});
  translator = null;
}

notes.addEventListener('input', () => showSuggestion());
cancel.addEventListener('click', stop);

button.addEventListener('click', async () => {
  const source = notes.value.trim();
  if (!source) {
    status.textContent = status.dataset.empty;
    notes.focus();
    return;
  }
  stop();
  const request = new AbortController();
  active = request;
  button.disabled = true;
  cancel.hidden = false;
  status.textContent = status.dataset.loading;
  const timeout = setTimeout(() => request.abort(), 90000);
  try {
    const { LatencyOptimisedTranslator } = await import('/mt/v1/translator.js');
    if (request.signal.aborted) return;
    if (!translator) {
      translator = new LatencyOptimisedTranslator({
        registryUrl: '/mt/v1/registry.json',
        cacheSize: 0,
        downloadTimeout: 80000
      });
      // The library sends its constructor options to the worker by postMessage.
      // Install the main-thread error handler separately so those options are cloneable.
      translator.backing.onerror = () => active?.abort();
    }
    const result = await translator.translate({ from: 'en', to: 'de', text: source, html: false }, { signal: request.signal });
    if (active !== request || request.signal.aborted || source !== notes.value.trim()) return;
    const text = result.target.text.trim();
    if (!text) throw new Error('Empty translation');
    // Asking for the translation is asking to use it. The report quotes the original too.
    showSuggestion(text, true);
    use.dispatchEvent(new Event('input', { bubbles: true }));
    use.focus();
  } catch {
    if (active === request) {
      forgetTranslation();
      status.textContent = status.dataset.error;
    }
  } finally {
    clearTimeout(timeout);
    if (active === request) {
      active = null;
      button.disabled = false;
      cancel.hidden = true;
      status.textContent = request.signal.aborted ? status.dataset.error : '';
    }
  }
});
