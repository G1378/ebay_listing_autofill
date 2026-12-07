const $ = (id) => document.getElementById(id);
const FIELDS = ['apiKey', 'model', 'customInstructions', 'brandName', 'logoUrl', 'template'];
const SAMPLE = {
  title: 'Nike Air Max 90 Mens Trainers UK 9 White Grey Leather Sneakers',
  condition: 'Pre-owned',
  conditionDescription: 'Light creasing on the toe box and minor sole wear. No holes or tears. Insoles clean.',
  description: '<p>Classic Nike Air Max 90 trainers in white and grey leather with a visible Air unit.</p><ul><li>Comfortable and supportive</li><li>Clean uppers</li></ul>',
  specifics: [{ name: 'Brand', value: 'Nike' }, { name: 'Model', value: 'Air Max 90' }, { name: 'UK Shoe Size', value: '9' }, { name: 'Colour', value: 'White' }]
};

function current() { const o = {}; FIELDS.forEach((f) => (o[f] = $(f).value)); return o; }
function preview() {
  const s = current();
  $('preview').srcdoc = '<body style="margin:12px;background:#fff">' + renderTemplate(s.template, SAMPLE, s) + '</body>';
}

(async () => {
  const s = await getSettings();
  FIELDS.forEach((f) => ($(f).value = s[f]));
  preview();
})();

['template', 'brandName', 'logoUrl'].forEach((f) => $(f).addEventListener('input', preview));

$('save').onclick = async () => {
  await chrome.storage.local.set(current());
  $('status').textContent = 'Saved.';
  setTimeout(() => ($('status').textContent = ''), 2000);
};
$('reset').onclick = () => { $('template').value = DEFAULT_TEMPLATE; preview(); };

$('loadModels').onclick = async () => {
  const key = $('apiKey').value.trim();
  const st = $('modelStatus');
  if (!key) { st.textContent = 'Enter your API key first.'; return; }
  st.textContent = 'Loading…';
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': key } });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message || r.status);
    const names = (j.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent') && /gemini/.test(m.name))
      .map((m) => m.name.replace('models/', ''));
    $('models').innerHTML = names.map((n) => '<option value="' + esc(n) + '">').join('');
    st.textContent = names.length + ' models loaded. Click the field and pick one.';
  } catch (e) { st.textContent = 'Could not load models: ' + e.message; st.className = 'err'; }
};
