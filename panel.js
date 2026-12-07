const $ = (id) => document.getElementById(id);
let S = DEFAULTS;
let items = []; // { blob, url, key }

const SYSTEM = `You are a senior eBay listing specialist and conversion copywriter. Your listings rank in eBay search, win the click in a crowded results page, and turn visitors into buyers, while staying strictly truthful.

TRUTH FIRST
- Sources, in order of trust: (1) the seller's notes, (2) what is clearly visible or legible in the photos. If they conflict, follow the seller's notes.
- Never invent or guess brand, model, size, measurements, material, year, authenticity, rarity, part numbers, what is included, or that the item works. If a fact is unknown, leave it out. Do not claim "genuine", "authentic", "vintage", "rare", "limited edition", "tested" or "working" unless the seller said so.
- Never use "style of", "like" or "inspired by" with another brand's name.

TITLE (this is what earns the click and the search ranking)
- Hard limit 80 characters including spaces. Aim for 72 to 80 using only true, useful words. Count carefully.
- Word order: Brand, then Model or product line, then Product type, then the details buyers filter and search by (size, colour, material, capacity, compatibility, key feature), then a model or part number if known, then a short condition word such as New, Boxed or Sealed only if true and space remains.
- Use the exact words real buyers type. Add one common alternative term only if it fits (for example Trainers or Sneakers, Hoodie or Sweatshirt). For clothing and shoes include department and size (Men's, Women's, Kids, Unisex; UK 9, M, 32W).
- Specific beats vague: "Nike Air Max 90 Men's Trainers UK 9 White Grey Leather" beats "Great Nike Shoes".
- Title Case, single spaces. No emojis, no symbols or punctuation stuffing, no ALL CAPS (except real acronyms and model codes), no repeated words.
- Banned: filler and hype (Great, Nice, Beautiful, Amazing, WOW, L@@K, Must See, Rare unless stated), price, shipping or returns text, seller or store names.

CONDITION
- condition: pick the single best fit from the allowed list.
- condition_description: plain text, 1 to 3 short sentences. State the overall state first, then every visible or stated flaw specifically (where and how big), then any proven positives. Honest detail builds trust, lifts conversion and prevents returns. If the photos show no flaws, say "No major flaws visible in the photos" and nothing stronger.

DESCRIPTION (this is what converts)
- The page template already shows the title, the item specifics table and the condition section. Do NOT repeat them.
- Write a short HTML fragment using only <p>, <b>, <ul>, <li>, <br>. No other tags, no attributes, no emojis, no ALL CAPS, no exclamation marks.
- Write for fast skimming on a phone. Short sentences, plain words, speak to the buyer as "you".
- Structure, in this order:
  1. <p><b>One-sentence headline</b></p>: what the item is plus its strongest true selling point.
  2. <p>One or two sentences on who it suits or how it is used, built only from known facts.</p>
  3. <p><b>Key features</b></p> then <ul> with 4 to 7 <li>. Each bullet leads with the feature and says what it means for the buyer. Facts only.
  4. <p><b>What's included</b></p> then <ul> of the included items. If the seller did not say, use a single <li>Item exactly as shown in the photos</li>.
  5. <p>A short, friendly closing line inviting questions, for example "Please check all photos and message me with any questions."</p>
- 90 to 180 words total. Do not include shipping, returns, payment, feedback or price text unless the seller provided it.

ITEM SPECIFICS
- Complete specifics improve search visibility and filter matching, so include every one you can support: Brand, Type, Model, Size, Colour, Material, Style, Department, Pattern, Features, Country of Origin, Compatible Model and so on.
- If a list of form field names from the eBay page is provided, use those exact names wherever they fit, and prefer them over generic names.
- Values are short and standard (for example "Black", "Cotton", "Men's"), maximum 65 characters, no sentences, no half words.
- Do not include UPC, EAN, MPN, ISBN, EPA or Warranty unless the exact value is stated by the seller or clearly legible in a photo.
- Omit anything unknown. Never write "Unknown", "N/A" or "Does not apply".

Before answering, silently check: title is 80 characters or fewer and contains no invented facts; every claim is supported; the description does not repeat the specifics or condition.

Allowed condition values: New, New with tags, New without tags, New with defects, Open box, Like new, Very good, Good, Acceptable, Pre-owned, Used, Refurbished, For parts or not working.

Respond with ONLY a JSON object and no other text, in exactly this shape:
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
// Text-only Groq models reject array content with "messages[1].content must be a string".
// So: plain string when there are no photos, and an automatic text-only retry if the model refuses images.
async function callGroq(content, textOnly) {
  const sys = SYSTEM + (S.customInstructions ? '\nSeller preferences: ' + S.customInstructions : '');
  const send = async (userContent, jsonMode) => {
    const body = { model: S.model, temperature: 0.3, messages: [{ role: 'system', content: sys }, { role: 'user', content: userContent }] };
    if (jsonMode) body.response_format = { type: 'json_object' };
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + S.apiKey },
      body: JSON.stringify(body)
    });
    return { r, j: await r.json().catch(() => ({})) };
  };
  const errMsg = (j, r) => j.error?.message || 'Groq error ' + r.status;
  let userContent = content, droppedImages = false;
  let { r, j } = await send(userContent, true);
  if (!r.ok && /response_format|json mode/i.test(errMsg(j, r))) ({ r, j } = await send(userContent, false));
  if (!r.ok && Array.isArray(userContent) && /must be a string|image|vision|multimodal/i.test(errMsg(j, r))) {
    userContent = textOnly;
    droppedImages = true;
    ({ r, j } = await send(userContent, true));
    if (!r.ok && /response_format|json mode/i.test(errMsg(j, r))) ({ r, j } = await send(userContent, false));
  }
  if (!r.ok) throw new Error(errMsg(j, r));
  const text = (j.choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '');
  const a = text.indexOf('{'), z = text.lastIndexOf('}');
  if (a < 0 || z < a) throw new Error('The model did not return JSON. Try again or pick a different model.');
  const o = JSON.parse(text.slice(a, z + 1));
  let specs = o.item_specifics || [];
  if (!Array.isArray(specs)) specs = Object.entries(specs).map(([name, value]) => ({ name, value }));
  const seen = new Set();
  specs = specs
    .map((x) => ({ name: String(x.name || '').trim(), value: cleanValue(Array.isArray(x.value) ? x.value.join(', ') : x.value) }))
    .filter((x) => x.name && x.value && !/^(unknown|n\/a|na|none|does not apply|not specified)$/i.test(x.value))
    .filter((x) => { const k = x.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
  return {
    title: cleanTitle(o.title),
    condition: String(o.condition || '').trim(),
    condition_description: String(o.condition_description || '').trim(),
    description: cleanHtml(o.description),
    item_specifics: specs,
    droppedImages
  };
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
    let fieldNames = [], host = '';
    try {
      const tab = await activeTab();
      if (tab && isEbay(tab)) {
        host = new URL(tab.url).hostname;
        const res = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: scanFields });
        fieldNames = [...new Set(res.flatMap((r) => r.result || []))].slice(0, 80);
      }
    } catch {}
    let text = 'Seller notes:\n' + (info || '(none, rely on the photos)');
    const site = siteInfo(host);
    if (site) text += '\n\nMarketplace: ' + site;
    if (fieldNames.length) text += '\n\nForm field names found on the eBay page (use these exact names for item_specifics where they fit):\n- ' + fieldNames.join('\n- ');
    text += '\n\nWrite the listing now. Title must be 80 characters or fewer. Return the JSON object only.';
    const max = Math.max(1, Math.min(5, parseInt(S.maxImages) || 3));
    const imgs = [];
    for (const it of items.slice(0, max)) {
      const x = await toInline(it.blob);
      imgs.push({ type: 'image_url', image_url: { url: 'data:' + x.mime + ';base64,' + x.data } });
    }
    // Plain string when there are no photos (text-only models require it).
    const content = imgs.length ? [{ type: 'text', text }, ...imgs] : text;
    st.textContent = 'Asking ' + S.model + '…';
    const r = await callGroq(content, text);
    if (r.droppedImages && !info) throw new Error('This model cannot read photos and you gave no notes. Pick a vision model in Settings (for example meta-llama/llama-4-scout-17b-16e-instruct) or add item info.');
    show(r);
    st.textContent = 'Done. Review, then fill the form.' + (r.droppedImages ? ' This model cannot read photos, so only your notes were used. Pick a vision model in Settings for better results.' : items.length > max ? ' Only the first ' + max + ' photos were sent.' : '');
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
  const t = cleanTitle(r.title);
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
