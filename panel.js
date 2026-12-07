const $ = (id) => document.getElementById(id);
let S = DEFAULTS;
let items = []; // { blob, url, key }

const SYSTEM = `You are an expert eBay listing writer. Using the seller's notes and the photos, produce a listing as JSON.
Rules:
- title: max 80 characters, keyword-rich and buyer-searchable: brand, product type, model, size, colour, key features. No emojis, no ALL CAPS filler, no punctuation spam.
- condition: one of New, New with tags, New without tags, New with defects, Open box, Like new, Very good, Good, Acceptable, Pre-owned, Used, Refurbished, For parts or not working. Pick the best fit.
- condition_description: honest, specific wear or flaws visible in the photos or mentioned by the seller. If nothing is visible, say so plainly without over-promising. Plain text, 1-3 sentences.
- description: short HTML fragment using only <p>, <ul>, <li>, <b>, <br>. Describe what the item is, key features and what is included. Do not include shipping, returns, or payment text unless the seller provided it.
- item_specifics: eBay-style name/value pairs (Brand, Type, Model, Size, Colour, Material, Style, Features, Country of Origin, etc). If a list of form field names from the eBay page is provided, use those exact names wherever they fit. Only include values you can see or were told; never guess or invent. Omit unknowns.
- Never invent facts, measurements, authenticity claims or model numbers that are not visible or stated.
Respond with ONLY a JSON object, no other text, in exactly this shape:
{"title": string, "condition": string, "condition_description": string, "description": string, "item_specifics": [{"name": string, "value": string}]}`;

// ---------- photos ----------
function addBlob(blob, key) {
  if (!blob.type.startsWith('image/')) return;
  if (items.length >= 16) return;
  items.push({ blob, url: URL.createObjectURL(blob), key: key || null });
}
function renderThumbs() {
  const t = $('thumbs'); t.innerHTML = '';
  items.forEach((it, i) => {
    const d = document.createElement('div'); d.className = 'th';
    d.innerHTML = '<img src="' + it.url + '"><b title="Remove">×</b>';
    d.querySelector('b').onclick = () => { URL.revokeObjectURL(it.url); items.splice(i, 1); renderThumbs(); };
    t.appendChild(d);
  });
  $('photoCount').textContent = items.length ? items.length + ' photo' + (items.length > 1 ? 's' : '') : '';
}
const drop = $('drop');
drop.onclick = () => $('fileInput').click();
$('fileInput').onchange = (e) => { [...e.target.files].forEach((f) => addBlob(f)); e.target.value = ''; renderThumbs(); };
drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
drop.ondragleave = () => drop.classList.remove('over');
drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); [...e.dataTransfer.files].forEach((f) => addBlob(f)); renderThumbs(); };
document.addEventListener('paste', (e) => { [...(e.clipboardData?.files || [])].forEach((f) => addBlob(f)); renderThumbs(); });

async function activeTab() { const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); return t; }
const isEbay = (t) => { try { return /(^|\.)ebay\./.test(new URL(t.url).hostname); } catch { return false; } };

$('grab').onclick = async () => {
  const st = $('status'); st.className = 'mut'; st.textContent = 'Looking for photos…';
  try {
    const tab = await activeTab();
    if (!tab || !isEbay(tab)) throw new Error('Open your eBay listing page first.');
    const res = await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true },
      func: () => [...document.images].map((i) => ({ s: i.currentSrc || i.src, w: i.naturalWidth || i.width })).filter((x) => /ebayimg\.com/.test(x.s) && x.w >= 120).map((x) => x.s)
    });
    const seen = new Set(items.map((i) => i.key));
    let added = 0;
    for (const u of [...new Set(res.flatMap((r) => r.result || []))]) {
      const key = u.replace(/\/s-l\d+\.\w+.*$/, '');
      if (seen.has(key) || items.length >= 16) continue;
      seen.add(key);
      try {
        const r = await fetch(u.replace(/s-l\d+/, 's-l1000'));
        if (r.ok) { addBlob(await r.blob(), key); added++; }
      } catch {}
    }
    renderThumbs();
    st.textContent = added ? 'Added ' + added + ' photo' + (added > 1 ? 's' : '') + '. Remove any that are not the item.' : 'No new photos found on this page.';
  } catch (e) { st.className = 'err'; st.textContent = e.message; }
};

const b64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result.split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
async function toInline(blob) {
  try {
    const bmp = await createImageBitmap(blob);
    const sc = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const out = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8));
    return { mime: 'image/jpeg', data: await b64(out) };
  } catch { return { mime: blob.type || 'image/jpeg', data: await b64(blob) }; }
}

// ---------- page scanning (runs inside the eBay tab) ----------
function scanFields() {
  const out = new Set();
  document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]),textarea,select').forEach((e) => {
    if (!(e.offsetParent || e.getClientRects().length) || e.closest('header,#gh')) return;
    let t = e.getAttribute('aria-label');
    if (!t && e.id) { const l = document.querySelector('label[for="' + CSS.escape(e.id) + '"]'); if (l) t = l.textContent; }
    if (!t) { const w = e.closest('label'); if (w) t = w.textContent; }
    t = (t || '').replace(/\s+/g, ' ').replace(/[*:]/g, '').trim();
    if (t.length > 1 && t.length < 40) out.add(t);
  });
  return [...out];
}

// ---------- Groq ----------
async function callGroq(content) {
  const sys = SYSTEM + (S.customInstructions ? '\nSeller preferences: ' + S.customInstructions : '');
  const send = async (jsonMode) => {
    const body = { model: S.model, temperature: 0.4, messages: [{ role: 'system', content: sys }, { role: 'user', content }] };
    if (jsonMode) body.response_format = { type: 'json_object' };
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + S.apiKey },
      body: JSON.stringify(body)
    });
    return { r, j: await r.json().catch(() => ({})) };
  };
  let { r, j } = await send(true);
  if (!r.ok && /response_format|json mode/i.test(j.error?.message || '')) ({ r, j } = await send(false));
  if (!r.ok) {
    const msg = j.error?.message || 'Groq error ' + r.status;
    throw new Error(/image|vision|multimodal/i.test(msg) ? msg + ' (pick a vision-capable model in Settings)' : msg);
  }
  const text = (j.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '');
  const a = text.indexOf('{'), z = text.lastIndexOf('}');
  if (a < 0 || z < a) throw new Error('The model did not return JSON. Try again or pick a different model.');
  const o = JSON.parse(text.slice(a, z + 1));
  let specs = o.item_specifics || [];
  if (!Array.isArray(specs)) specs = Object.entries(specs).map(([name, value]) => ({ name, value }));
  return { title: o.title || '', condition: o.condition || '', condition_description: o.condition_description || '', description: o.description || '', item_specifics: specs.map((x) => ({ name: String(x.name || ''), value: String(x.value || '') })) };
}

$('gen').onclick = async () => {
  const st = $('status'); st.className = 'mut';
  S = await getSettings();
  const info = $('info').value.trim();
  if (!S.apiKey) { st.className = 'err'; st.textContent = 'Add your Groq API key in Settings.'; return; }
  if (!info && !items.length) { st.className = 'err'; st.textContent = 'Add some item info or photos first.'; return; }
  $('gen').disabled = true;
  try {
    st.textContent = 'Preparing photos…';
    let fieldNames = [];
    try {
      const tab = await activeTab();
      if (tab && isEbay(tab)) {
        const res = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: scanFields });
        fieldNames = [...new Set(res.flatMap((r) => r.result || []))].slice(0, 80);
      }
    } catch {}
    let text = 'Seller notes:\n' + (info || '(none, rely on the photos)');
    if (fieldNames.length) text += '\n\nForm field names found on the eBay page (use these exact names for item_specifics where they fit):\n- ' + fieldNames.join('\n- ');
    const content = [{ type: 'text', text }];
    const max = Math.max(1, Math.min(5, parseInt(S.maxImages) || 3));
    for (const it of items.slice(0, max)) {
      const x = await toInline(it.blob);
      content.push({ type: 'image_url', image_url: { url: 'data:' + x.mime + ';base64,' + x.data } });
    }
    st.textContent = 'Asking ' + S.model + '…';
    const r = await callGroq(content);
    show(r);
    st.textContent = 'Done. Review, then fill the form.' + (items.length > max ? ' Only the first ' + max + ' photos were sent.' : '');
  } catch (e) { st.className = 'err'; st.textContent = e.message; }
  $('gen').disabled = false;
};

// ---------- result editing ----------
function addSpec(n = '', v = '') {
  const d = document.createElement('div'); d.className = 'sp';
  d.innerHTML = '<input placeholder="Name"><input placeholder="Value"><button type="button" title="Remove">×</button>';
  const [a, b] = d.querySelectorAll('input'); a.value = n; b.value = v;
  d.querySelector('button').onclick = () => { d.remove(); refresh(); };
  d.addEventListener('input', refresh);
  $('specs').appendChild(d);
}
function data() {
  return {
    title: $('title').value.trim(),
    condition: $('cond').value.trim(),
    conditionDescription: $('condDesc').value.trim(),
    description: $('desc').value,
    specifics: [...document.querySelectorAll('#specs .sp')].map((r) => { const [a, b] = r.querySelectorAll('input'); return { name: a.value.trim(), value: b.value.trim() }; }).filter((x) => x.name && x.value)
  };
}
const html = () => renderTemplate(S.template, data(), S);
function refresh() {
  const n = $('title').value.length;
  $('count').textContent = n + '/80'; $('count').className = n > 80 ? 'err' : 'mut';
  $('preview').srcdoc = '<body style="margin:12px;background:#fff">' + html() + '</body>';
}
function show(r) {
  let t = (r.title || '').trim();
  if (t.length > 80) t = t.slice(0, 80).replace(/\s+\S*$/, '');
  $('title').value = t; $('cond').value = r.condition || ''; $('condDesc').value = r.condition_description || ''; $('desc').value = r.description || '';
  $('specs').innerHTML = ''; (r.item_specifics || []).forEach((x) => addSpec(x.name, x.value));
  $('out').hidden = false; $('report').innerHTML = ''; refresh();
}
['title', 'cond', 'condDesc', 'desc'].forEach((id) => $(id).addEventListener('input', refresh));
$('addSpec').onclick = () => addSpec();
$('copy').onclick = async () => { await navigator.clipboard.writeText(html()); $('report').innerHTML = '<div class="ok">HTML copied.</div>'; };

// ---------- fill form (runs inside every frame of the eBay tab; must be self-contained) ----------
function fillForm(d) {
  const R = { title: false, condition: false, conditionDescription: false, description: false, specifics: {} };
  try {
    const norm = (s) => String(s || '').toLowerCase().replace(/[*:]/g, '').replace(/colour/g, 'color').replace(/\s+/g, ' ').trim();
    const vis = (e) => !!(e.offsetParent || (e.getClientRects && e.getClientRects().length));
    const SEL = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=submit]):not([type=button]),textarea,select';
    const fields = () => [...document.querySelectorAll(SEL)].filter((e) => vis(e) && !e.closest('header,#gh,#gh-top'));
    const labels = (e) => {
      const t = [e.getAttribute('aria-label'), e.getAttribute('placeholder')];
      (e.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean).forEach((i) => { const x = document.getElementById(i); if (x) t.push(x.textContent); });
      if (e.id) { const l = document.querySelector('label[for="' + CSS.escape(e.id) + '"]'); if (l) t.push(l.textContent); }
      const w = e.closest('label'); if (w) t.push(w.textContent);
      return [...new Set(t.map(norm).filter(Boolean))];
    };
    const setVal = (e, v) => {
      e.focus();
      if (e.tagName === 'SELECT') {
        const n = norm(v);
        const o = [...e.options].find((o) => norm(o.text) === n) || (n && [...e.options].find((o) => norm(o.text).includes(n)));
        if (!o) return false;
        e.value = o.value;
      } else {
        const p = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(p, 'value').set.call(e, v);
      }
      e.dispatchEvent(new Event('input', { bubbles: true }));
      e.dispatchEvent(new Event('change', { bubbles: true }));
      e.blur();
      return true;
    };
    const findField = (name) => {
      const n = norm(name);
      const hit = fields().find((e) => labels(e).includes(n));
      if (hit) return hit;
      const leaf = [...document.querySelectorAll('label,span,div,legend,h2,h3,h4,p,dt,th,td')].find((e) => vis(e) && e.children.length <= 1 && norm(e.textContent) === n);
      let p = leaf;
      for (let i = 0; leaf && i < 5 && p; i++) {
        p = p.parentElement; if (!p) break;
        const c = [...p.querySelectorAll(SEL)].filter((e) => vis(e) && !leaf.contains(e));
        if (c.length) return c[0];
      }
      return null;
    };

    // title
    const T = fields().find((e) => e.tagName === 'INPUT' && (labels(e).some((s) => s === 'title' || s === 'item title') || e.name === 'title' || /title$/i.test(e.id)));
    if (T && d.title) R.title = setVal(T, d.title);

    // condition description
    const C = fields().find((e) => e.tagName !== 'SELECT' && labels(e).some((s) => s.includes('condition') && /descri|detail|note/.test(s)));
    if (C && d.conditionDescription) R.conditionDescription = setVal(C, d.conditionDescription);

    // description (rich-text iframe body, or a textarea)
    const b = document.body;
    if (window !== window.top && b && (b.isContentEditable || document.designMode === 'on')) {
      b.innerHTML = d.html; b.dispatchEvent(new Event('input', { bubbles: true })); R.description = true;
    } else {
      const D = fields().find((e) => e.tagName === 'TEXTAREA' && labels(e).concat([norm(e.name), norm(e.id)]).some((s) => s.includes('descri') && !s.includes('condition')));
      if (D) R.description = setVal(D, d.html);
    }

    // condition (dropdown or clickable option)
    if (d.condition) {
      const sel = fields().find((e) => e.tagName === 'SELECT' && labels(e).some((s) => s.includes('condition')));
      if (sel) R.condition = setVal(sel, d.condition);
      if (!R.condition) {
        const n = norm(d.condition);
        const el = [...document.querySelectorAll('[role=radio],[role=option],[role=menuitem],[role=menuitemradio],button,label,li,a,span')]
          .filter((e) => vis(e) && !e.closest('header,#gh') && norm(e.textContent) === n)
          .sort((a, c) => a.querySelectorAll('*').length - c.querySelectorAll('*').length)[0];
        if (el) { el.click(); R.condition = true; }
      }
    }

    // item specifics
    const skip = new Set(['title', 'condition', 'description', 'condition description']);
    (d.specifics || []).forEach(({ name, value }) => {
      if (skip.has(norm(name))) return;
      const e = findField(name);
      R.specifics[name] = !!(e && setVal(e, value));
    });
  } catch (err) { R.error = String(err); }
  return R;
}

$('fill').onclick = async () => {
  const rep = $('report'); rep.innerHTML = '';
  S = await getSettings();
  try {
    const tab = await activeTab();
    if (!tab || !isEbay(tab)) throw new Error('Open your eBay listing form in the active tab first.');
    const d = data(); const h = html();
    const res = await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true }, func: fillForm,
      args: [{ title: d.title, condition: d.condition, conditionDescription: d.conditionDescription, html: h, specifics: d.specifics }]
    });
    const m = { title: false, condition: false, conditionDescription: false, description: false, specifics: {} };
    d.specifics.forEach((s) => (m.specifics[s.name] = false));
    res.forEach(({ result: r }) => {
      if (!r) return;
      ['title', 'condition', 'conditionDescription', 'description'].forEach((k) => (m[k] = m[k] || r[k]));
      Object.keys(r.specifics || {}).forEach((k) => (m.specifics[k] = m.specifics[k] || r.specifics[k]));
    });
    const line = (ok, t) => '<div class="' + (ok ? 'ok' : 'err') + '">' + (ok ? '✓ ' : '✗ ') + esc(t) + '</div>';
    let out = line(m.title, 'Title') + line(m.condition, 'Condition') + line(m.conditionDescription, 'Condition description') + line(m.description, 'Description');
    Object.entries(m.specifics).forEach(([k, v]) => (out += line(v, 'Item specific: ' + k)));
    if (!m.description) { await navigator.clipboard.writeText(h); out += '<div class="mut">Could not find the description editor. The HTML is on your clipboard: switch the editor to HTML view and paste.</div>'; }
    if (Object.values(m).concat(Object.values(m.specifics)).includes(false)) out += '<div class="mut">Anything marked ✗ needs filling by hand. eBay changes its form often, so check the page before submitting.</div>';
    rep.innerHTML = out;
  } catch (e) { rep.innerHTML = '<div class="err">' + esc(e.message) + '</div>'; }
};

$('settings').onclick = () => chrome.runtime.openOptionsPage();
chrome.storage.onChanged.addListener(async () => { S = await getSettings(); if (!$('out').hidden) refresh(); });
getSettings().then((s) => (S = s));
