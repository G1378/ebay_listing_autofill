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


// ---------- output hygiene (used by panel.js) ----------
// Cut at a word boundary so we never leave half words.
function cutAtWord(t, max) {
  t = String(t || '');
  if (t.length <= max) return t;
  const c = t.slice(0, max);
  const i = c.lastIndexOf(' ');
  return (i > max * 0.6 ? c.slice(0, i) : c).replace(/[\s,;:\-–—|/&+]+$/, '');
}

// Title: strip emoji, symbol spam and double spaces, then cap at eBay's 80 characters.
function cleanTitle(t) {
  t = String(t || '')
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '')
    .replace(/\bL@+K\b!*|\bWOW\b!*|\bMUST SEE\b|\bFREE\s+(P&P|P\+P|POST(AGE)?|SHIPPING|DELIVERY)\b/gi, '')
    .replace(/["“”`~^*_=<>{}\[\]\\@]/g, '')
    .replace(/[!?.]{1,}\s*$/g, '')
    .replace(/\s*[|•·]+\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cutAtWord(t, 80);
}

// Item specific values: eBay caps them at 65 characters.
function cleanValue(v) {
  return cutAtWord(String(v || '').replace(/\s+/g, ' ').trim(), 65);
}

// Description: allow only the tags the template expects; drop scripts, styles and every attribute.
function cleanHtml(h) {
  return String(h || '')
    .replace(/<(script|style|iframe|object|embed)[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/?(?!(?:p|ul|li|b|br)\b)[a-z][^>]*>/gi, '')
    .replace(/<(p|ul|li|b|br)\b[^>]*?>/gi, '<$1>')
    .replace(/<\/(p|ul|li|b)\b[^>]*>/gi, '</$1>')
    .trim();
}

// Map the eBay site to wording the model should use.
function siteInfo(host) {
  const h = String(host || '').toLowerCase();
  const m = [
    [/ebay\.co\.uk$/, 'eBay UK. Use British English (colour, trainers), UK sizes, metric units, GBP.'],
    [/ebay\.ie$/, 'eBay Ireland. Use British English, EU/UK sizes, metric units, EUR.'],
    [/ebay\.com\.au$/, 'eBay Australia. Use British English, metric units, AUD.'],
    [/ebay\.ca$/, 'eBay Canada. Use Canadian English, CAD.'],
    [/ebay\.de$/, 'eBay Germany. Write in English unless the seller wrote in German.'],
    [/ebay\.fr$/, 'eBay France. Write in English unless the seller wrote in French.'],
    [/ebay\.it$/, 'eBay Italy. Write in English unless the seller wrote in Italian.'],
    [/ebay\.es$/, 'eBay Spain. Write in English unless the seller wrote in Spanish.'],
    [/ebay\.com$/, 'eBay US. Use American English (color, sneakers), US sizes, imperial units, USD.']
  ].find(([re]) => re.test(h));
  return m ? m[1] : '';
}
