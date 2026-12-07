const DEFAULT_TEMPLATE = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:900px;margin:0 auto;color:#222;line-height:1.55;">
  <div style="text-align:center;padding:20px 10px;border-bottom:3px solid #222;">
    {{LOGO_IMG}}
    <div style="font-size:22px;font-weight:bold;letter-spacing:1px;margin-top:8px;">{{BRAND_NAME}}</div>
  </div>

  <h1 style="font-size:22px;margin:24px 0 12px;">{{TITLE}}</h1>
  <div style="font-size:15px;">{{DESCRIPTION}}</div>

  <h2 style="font-size:18px;margin:28px 0 10px;border-bottom:1px solid #ddd;padding-bottom:6px;">Item specifics</h2>
  {{ITEM_SPECIFICS_TABLE}}

  <h2 style="font-size:18px;margin:28px 0 10px;border-bottom:1px solid #ddd;padding-bottom:6px;">Condition</h2>
  <p style="margin:0 0 6px;"><b>{{CONDITION}}</b></p>
  <p style="margin:0;">{{CONDITION_DESCRIPTION}}</p>

  <div style="text-align:center;margin-top:32px;padding:16px;background:#f5f5f5;font-size:13px;">
    Thanks for shopping with {{BRAND_NAME}}.
  </div>
</div>`;

const DEFAULTS = {
  apiKey: '',
  model: 'meta-llama/llama-4-scout-17b-16e-instruct',
  maxImages: 3,
  brandName: 'Your Brand',
  logoUrl: '',
  customInstructions: '',
  template: DEFAULT_TEMPLATE
};

async function getSettings() {
  const s = await chrome.storage.local.get(null);
  return { ...DEFAULTS, ...s };
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// d = { title, condition, conditionDescription, description (HTML), specifics: [{name, value}] }
function renderTemplate(tpl, d, s) {
  const rows = (d.specifics || []).filter((x) => x.name && x.value);
  const table = rows.length
    ? '<table style="width:100%;border-collapse:collapse;font-size:14px;">' +
      rows.map((r) => '<tr><td style="padding:8px 10px;border:1px solid #e5e5e5;background:#fafafa;width:35%;font-weight:bold;">' + esc(r.name) + '</td><td style="padding:8px 10px;border:1px solid #e5e5e5;">' + esc(r.value) + '</td></tr>').join('') +
      '</table>'
    : '';
  const list = rows.length ? '<ul>' + rows.map((r) => '<li><b>' + esc(r.name) + ':</b> ' + esc(r.value) + '</li>').join('') + '</ul>' : '';
  const logo = s.logoUrl ? '<img src="' + esc(s.logoUrl) + '" alt="' + esc(s.brandName) + '" style="max-height:80px;max-width:100%;">' : '';
  const map = {
    BRAND_NAME: esc(s.brandName),
    LOGO_URL: esc(s.logoUrl),
    LOGO_IMG: logo,
    TITLE: esc(d.title),
    DESCRIPTION: d.description || '',
    CONDITION: esc(d.condition),
    CONDITION_DESCRIPTION: esc(d.conditionDescription),
    ITEM_SPECIFICS_TABLE: table,
    ITEM_SPECIFICS_LIST: list
  };
  return tpl.replace(/\{\{\s*([A-Z_]+)\s*\}\}/g, (m, k) => (k in map ? map[k] : m));
}
