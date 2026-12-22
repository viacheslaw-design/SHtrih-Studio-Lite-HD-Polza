// Interface-only preference. No project, history, raster or AI settings are changed.
export const UI_SCALES = Object.freeze([100, 115, 125, 150]);
export const DEFAULT_UI_SCALE = 125;
export const UI_SCALE_KEY = 'shtrih.ui.scale.v1';
export function normalizeUIScale(value) {
  return UI_SCALES.find(scale => String(scale) === String(value)) ?? DEFAULT_UI_SCALE;
}
export function mountUIPreferences({showDialog, root = document} = {}) {
  const byId = id => root.getElementById(id);
  const controls = [...root.querySelectorAll('input[name="uiScale"]')];
  const status = byId('uiPreferencesStatus');
  let current = DEFAULT_UI_SCALE;
  let storage;
  let readable = true;
  try { storage = globalThis.localStorage; current = normalizeUIScale(storage.getItem(UI_SCALE_KEY)); }
  catch { readable = false; }
  function apply(value, persist = false) {
    current = normalizeUIScale(value);
    root.documentElement.dataset.uiScale = String(current);
    byId('uiScaleValue').textContent = `${current}%`;
    byId('uiPreferencesBtn').setAttribute('aria-label', `Масштаб интерфейса: ${current}%`);
    for (const input of controls) input.checked = Number(input.value) === current;
    if (persist) {
      try { storage = globalThis.localStorage; storage.setItem(UI_SCALE_KEY, String(current)); readable = true; }
      catch { readable = false; }
    }
    status.textContent = readable ? '' : 'Локальное сохранение недоступно. Масштаб действует до закрытия вкладки.';
    return current;
  }
  for (const input of controls) input.addEventListener('change', () => { if (input.checked) apply(input.value, true); });
  byId('uiScaleReset').addEventListener('click', () => apply(DEFAULT_UI_SCALE, true));
  byId('uiPreferencesBtn').addEventListener('click', () => {
    showDialog('uiPreferencesDialog');
    controls.find(input => input.checked)?.focus?.({preventScroll: true});
  });
  apply(current);
  return {get scale() { return current; }};
}
