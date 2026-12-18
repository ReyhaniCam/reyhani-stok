// ============================================================
// DOLAR KURU TAKİBİ
//  • Sayfanın üstünde (header) her zaman güncel USD/TRY kuru görünür; tıklayınca ayrıntı/ayar penceresi açılır.
//  • Kur otomatik (internetten, 10 dk'da bir) alınır; yönetici isterse "Manuel kur" seçebilir.
//  • Ürün ekleme ve ürün düzenleme formlarında geliş fiyatı $ olarak girilebilir; kur "güncel (otomatik takip)"
//    veya "sabit (elle girilen)" seçilir. Kaydettikten sonra ✏️ Düzenle ile kur seçimi değiştirilebilir.
//  • "Güncel kura bağlı" dolarlı ürünlerin ₺ geliş fiyatı (costPrice) kur değişince yönetici cihazında
//    otomatik yenilenir. Satış fiyatı da varsayılan olarak otomatik: önerilen satış fiyatı (geliş × KDV × kâr) satış fiyatına yansır ve kurla birlikte sürekli güncellenir.
// Firebase: fx_settings/usd  →  { mode:'auto'|'manual', manualRate, autoRate, autoAt, updatedAt, updatedBy }
// Ürün alanları: costCurrency('USD'), costUsd, fxMode('live'|'fixed'), fxRate, fxAutoPrice, fxLastTl
// ============================================================
const dbFx = dbRoot.child('fx_settings/usd');
const FX_REFRESH_MS = 10 * 60 * 1000;
const FX_CACHE_KEY = 'fx_usd_cache_v1';
const FX_SOURCES = [
  { name: 'open.er-api.com', url: 'https://open.er-api.com/v6/latest/USD', pick: j => (j && j.result === 'success' && j.rates) ? j.rates.TRY : 0 },
  { name: 'frankfurter.app', url: 'https://api.frankfurter.app/latest?from=USD&to=TRY', pick: j => (j && j.rates) ? j.rates.TRY : 0 }
];
const fxState = { mode: 'auto', manualRate: 0, autoRate: 0, autoAt: 0, source: '', fetching: false, failed: false };

(function fxLoadCache() {
  try {
    const c = JSON.parse(localStorage.getItem(FX_CACHE_KEY) || '{}');
    if (Number(c.autoRate) > 0) { fxState.autoRate = Number(c.autoRate); fxState.autoAt = Number(c.autoAt) || 0; fxState.source = c.source || ''; }
    if (c.mode === 'manual' && Number(c.manualRate) > 0) { fxState.mode = 'manual'; fxState.manualRate = Number(c.manualRate); }
  } catch (e) {}
})();
function fxSaveCache() {
  try { localStorage.setItem(FX_CACHE_KEY, JSON.stringify({ autoRate: fxState.autoRate, autoAt: fxState.autoAt, source: fxState.source, mode: fxState.mode, manualRate: fxState.manualRate })); } catch (e) {}
}

const fxRound4 = n => Math.round(n * 10000) / 10000;
const fxEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
function fxFmtRate(r) { return Number(r).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 4 }); }
function fxFmtTime(ms) {
  if (!ms) return '—';
  const d = new Date(ms), now = new Date();
  const t = d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === now.toDateString() ? t : d.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit' }) + ' ' + t;
}
function fxIsAdmin() { try { return currentRole === 'admin'; } catch (e) { return false; } }

// Geçerli kur: manuel seçiliyse manuel, değilse otomatik
function fxGetRate() {
  if (fxState.mode === 'manual' && fxState.manualRate > 0) return fxState.manualRate;
  return fxState.autoRate > 0 ? fxState.autoRate : 0;
}
window.fxGetRate = fxGetRate;

// ---------------- Canlı kur çekme ----------------
async function fxFetchLive() {
  if (fxState.fetching) return;
  fxState.fetching = true;
  let ok = false;
  for (const src of FX_SOURCES) {
    try {
      const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      const timer = setTimeout(() => ctrl && ctrl.abort(), 8000);
      const res = await fetch(src.url, ctrl ? { signal: ctrl.signal, cache: 'no-store' } : { cache: 'no-store' });
      clearTimeout(timer);
      if (!res.ok) continue;
      const rate = Number(src.pick(await res.json()));
      if (!(rate > 5 && rate < 1000)) continue; // mantıksız değerleri reddet
      const prev = fxState.autoRate;
      fxState.autoRate = fxRound4(rate);
      fxState.autoAt = Date.now();
      fxState.source = src.name;
      fxState.failed = false;
      ok = true;
      fxSaveCache();
      if (fxIsAdmin() && Math.abs(prev - fxState.autoRate) >= 0.0005) {
        dbFx.update({ autoRate: fxState.autoRate, autoAt: fxState.autoAt, autoSource: src.name }).catch(() => {});
      }
      break;
    } catch (e) { /* sıradaki kaynağı dene */ }
  }
  if (!ok) fxState.failed = true;
  fxState.fetching = false;
  fxRateChanged();
}

// Yönetici cihazı kuru Firebase'e yazar; diğer cihazlar (internet erişimi kısıtlıysa bile) buradan okur
try {
  dbFx.on('value', snap => {
    const v = snap.val() || {};
    fxState.mode = v.mode === 'manual' ? 'manual' : 'auto';
    fxState.manualRate = Number(v.manualRate) > 0 ? Number(v.manualRate) : 0;
    fxState.updatedAt = v.updatedAt || 0; fxState.updatedBy = v.updatedBy || '';
    if (Number(v.autoRate) > 0 && (Number(v.autoAt) || 0) > fxState.autoAt) {
      fxState.autoRate = Number(v.autoRate); fxState.autoAt = Number(v.autoAt); fxState.source = v.autoSource || fxState.source;
    }
    fxSaveCache();
    fxRateChanged();
  }, () => { /* okuma izni yoksa yerel kurla devam */ });
} catch (e) {}

function fxRateChanged() {
  fxRenderBadge();
  fxRenderModal();
  ['f', 'edit'].forEach(p => { const m = document.getElementById(p + '-fx-mode'); if (m && m.value === 'live') fxRecalc(p); });
  clearTimeout(fxRateChanged._t);
  fxRateChanged._t = setTimeout(() => fxApplyToProducts(false), 1500);
}

// ---------------- Üst bardaki kur göstergesi ----------------
function fxRenderBadge() {
  const el = document.getElementById('fx-badge');
  if (!el) return;
  const r = fxGetRate();
  if (!(r > 0)) { el.innerHTML = '💵 Dolar kuru alınamadı'; el.classList.add('stale'); return; }
  const manual = fxState.mode === 'manual';
  const stale = !manual && fxState.autoAt && (Date.now() - fxState.autoAt) > 6 * 3600 * 1000;
  el.classList.toggle('stale', !!stale);
  el.innerHTML = `💵 <b>$1 = ₺${fxFmtRate(r)}</b>` + (manual ? ' <span class="fx-tag">✋ manuel</span>' : `<span class="fx-time"> · ${fxFmtTime(fxState.autoAt)}</span>`);
  el.title = manual ? 'Manuel dolar kuru kullanılıyor — ayrıntı için tıklayın' : 'Güncel dolar kuru — ayrıntı ve ayar için tıklayın';
}

// ---------------- Kur penceresi ----------------
function fxEnsureModal() {
  let m = document.getElementById('fx-modal');
  if (m) return m;
  m = document.createElement('div');
  m.id = 'fx-modal';
  m.className = 'modal-overlay';
  m.style.display = 'none';
  m.onclick = e => { if (e.target === m) fxCloseModal(); };
  m.innerHTML = '<div class="fx-modal-box" onclick="event.stopPropagation()"><div id="fx-modal-body"></div></div>';
  document.body.appendChild(m);
  return m;
}
function fxOpenModal() { fxEnsureModal().style.display = 'flex'; fxRenderModal(true); fxFetchLive(); }
function fxCloseModal() { const m = document.getElementById('fx-modal'); if (m) m.style.display = 'none'; }

function fxRenderModal(force) {
  const m = document.getElementById('fx-modal');
  if (!m || m.style.display === 'none') return;
  const body = document.getElementById('fx-modal-body');
  // Yönetici kutuya yazarken yeniden çizip girişi silmeyelim
  if (!force && body.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
  const r = fxGetRate(), admin = fxIsAdmin();
  const manual = fxState.mode === 'manual';
  const liveCount = admin ? fxLiveProducts().length : 0;
  body.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
      <h3 style="margin:0;font-family:'Oswald';">💵 Dolar Kuru (USD/TRY)</h3>
      <button class="btn btn-dark btn-sm" style="width:auto;" onclick="fxCloseModal()">✕</button>
    </div>
    <div class="fx-big">${r > 0 ? '₺' + fxFmtRate(r) : 'Alınamadı'}</div>
    <div class="fx-sub">${manual ? '✋ <b>Manuel kur</b> kullanılıyor (yönetici girdi' + (fxState.updatedAt ? ', ' + fxFmtTime(fxState.updatedAt) : '') + ')'
      : 'Otomatik kur · kaynak: ' + fxEsc(fxState.source || '—') + ' · son güncelleme: ' + fxFmtTime(fxState.autoAt)}</div>
    ${manual && fxState.autoRate > 0 ? `<div class="fx-sub">Otomatik piyasa kuru şu an: ₺${fxFmtRate(fxState.autoRate)}</div>` : ''}
    ${fxState.failed ? '<div class="fx-sub" style="color:var(--rust);">⚠️ Kur internetten alınamadı; son bilinen değer gösteriliyor.</div>' : ''}
    <button class="btn btn-primary btn-sm" style="width:auto;margin:10px 0;" onclick="fxFetchLive()">${fxState.fetching ? '⏳ Alınıyor…' : '🔄 Şimdi Yenile'}</button>
    ${admin ? `
      <div class="fx-admin">
        <label>Kur Kaynağı</label>
        <select id="fx-set-mode" onchange="document.getElementById('fx-set-manual-row').style.display = this.value==='manual' ? 'block' : 'none'">
          <option value="auto" ${manual ? '' : 'selected'}>Otomatik (internetten güncel kur)</option>
          <option value="manual" ${manual ? 'selected' : ''}>Manuel (kendim gireceğim)</option>
        </select>
        <div id="fx-set-manual-row" style="display:${manual ? 'block' : 'none'};margin-top:8px;">
          <label>Manuel Kur (1 $ = ? ₺)</label>
          <input type="text" inputmode="decimal" id="fx-set-manual" value="${fxState.manualRate > 0 ? String(fxState.manualRate).replace('.', ',') : (r > 0 ? String(r).replace('.', ',') : '')}" placeholder="örn: 43,50">
        </div>
        <button class="btn btn-success btn-sm" style="width:auto;margin-top:10px;" onclick="fxSaveSettings()">Kaydet</button>
        <div class="fx-sub" style="margin-top:10px;">Güncel kura bağlı dolarlı ürün: <b>${liveCount}</b>
          ${liveCount ? ` <button class="btn btn-dark btn-sm" style="width:auto;margin-left:6px;" onclick="fxApplyToProducts(true)">Şimdi ürünlere uygula</button>` : ''}</div>
      </div>` : '<div class="fx-sub">Kuru sadece yönetici değiştirebilir.</div>'}
    <div class="fx-note">Otomatik kur uluslararası piyasa (ortalama) kurudur; bankanın/döviz bürosunun satış kurundan birkaç kuruş farklı olabilir. Farkı istemiyorsanız Manuel kur seçip kendi kurunuzu girin.</div>`;
}

function fxSaveSettings() {
  if (!fxIsAdmin()) return;
  const mode = document.getElementById('fx-set-mode').value;
  const upd = { mode, updatedAt: Date.now(), updatedBy: (typeof getActorLabel === 'function' ? getActorLabel() : 'Yönetici') };
  if (mode === 'manual') {
    const v = (typeof parseTrNumber === 'function') ? parseTrNumber(document.getElementById('fx-set-manual').value) : parseFloat(document.getElementById('fx-set-manual').value);
    if (!(v > 5 && v < 1000)) { alert('Lütfen geçerli bir kur girin (örn: 43,50).'); return; }
    upd.manualRate = fxRound4(v);
  }
  // Yerelde hemen uygula; Firebase dinleyicisi de aynı değeri getirecek
  fxState.mode = mode; if (upd.manualRate) fxState.manualRate = upd.manualRate;
  fxSaveCache(); fxRateChanged();
  dbFx.update(upd).then(() => { if (typeof showToast === 'function') showToast(mode === 'manual' ? '✋ Manuel kur kaydedildi.' : '💵 Otomatik kura geçildi.'); })
    .catch(err => alert('Kur ayarı kaydedilemedi: ' + (err && err.message || err) + '\n\n(Firebase kurallarına fx_settings yolu için yazma izni eklenmesi gerekebilir.)'));
}

// ---------------- Ürün formları ($ geliş fiyatı + kur seçimi) ----------------
function fxEl(p, id) { return document.getElementById(`${p}-fx-${id}`); }

function fxMountForm(p) {
  if (document.getElementById(`${p}-fx-box`)) return;
  const costInput = document.getElementById(`${p}-cost-price`);
  if (!costInput) return;
  const box = document.createElement('div');
  box.id = `${p}-fx-box`;
  box.className = 'fx-box';
  box.innerHTML = `
    <div class="fx-line"><span>Para birimi:</span>
      <select id="${p}-fx-cur" onchange="fxOnCur('${p}', true)">
        <option value="TRY">₺ Türk Lirası</option>
        <option value="USD">$ Amerikan Doları</option>
      </select></div>
    <div id="${p}-fx-usd" class="fx-usd" style="display:none;">
      <label>Geliş Fiyatı ($ / birim)</label>
      <input type="number" id="${p}-fx-amt" step="0.0001" min="0" placeholder="0.00" oninput="fxRecalc('${p}')">
      <label style="margin-top:8px;">Kur</label>
      <select id="${p}-fx-mode" onchange="fxOnMode('${p}')">
        <option value="live">💵 Güncel kur — otomatik takip et</option>
        <option value="fixed">🔒 Sabit kur — kendim gireceğim</option>
      </select>
      <input type="number" id="${p}-fx-rate" step="0.0001" min="0" placeholder="1 $ = ? ₺" oninput="fxRecalc('${p}')" style="margin-top:6px;">
      <label class="fx-check"><input type="checkbox" id="${p}-fx-autoprice" checked onchange="fxOnAutoPrice('${p}')"> <b>Satış fiyatı</b> = önerilen satış fiyatı (geliş × KDV × kâr); kur değiştikçe otomatik güncellensin</label>
      <div class="fx-preview" id="${p}-fx-preview"></div>
    </div>`;
  costInput.parentNode.insertBefore(box, costInput);
  ['vat', 'profit'].forEach(k => { const el = document.getElementById(`${p}-${k}`); if (el) el.addEventListener('input', () => fxSyncPrice(p)); });
}

function fxOnCur(p, byUser) {
  const usd = fxEl(p, 'cur').value === 'USD';
  if (usd && byUser) fxEl(p, 'autoprice').checked = true; // dolar seçilince satış fiyatı otomatik takip etsin
  const costInput = document.getElementById(`${p}-cost-price`);
  fxEl(p, 'usd').style.display = usd ? 'block' : 'none';
  costInput.readOnly = usd;
  costInput.style.backgroundColor = usd ? '#e9ecef' : '';
  if (usd) fxOnMode(p); else { fxEl(p, 'preview').innerHTML = ''; fxLockPrice(p, false); }
}

// Satış fiyatı kutusunu (otomatik modda) kilitle / aç
function fxLockPrice(p, lock) {
  const pr = document.getElementById(`${p}-price`);
  if (!pr) return;
  if (p === 'edit' && !fxIsAdmin()) return; // çalışan modunda zaten kilitli
  pr.readOnly = !!lock;
  pr.style.backgroundColor = lock ? '#e9ecef' : (p === 'edit' ? '#FCFBF9' : '');
  pr.title = lock ? 'Dolar kuruna bağlı: geliş × KDV × kâr ile otomatik hesaplanır' : '';
}
function fxOnAutoPrice(p) { fxSyncPrice(p); fxRecalc(p); }

// Önerilen satış fiyatını (geliş × KDV × kâr) satış fiyatı kutusuna yansıt
function fxSyncPrice(p) {
  const curEl = fxEl(p, 'cur');
  if (!curEl || curEl.value !== 'USD') return;
  const auto = fxEl(p, 'autoprice').checked;
  fxLockPrice(p, auto);
  if (!auto) return;
  const priceInput = document.getElementById(`${p}-price`);
  const cost = parseFloat(document.getElementById(`${p}-cost-price`).value);
  const profitRaw = (document.getElementById(`${p}-profit`) || {}).value;
  if (!priceInput || !(cost > 0) || profitRaw === '' || profitRaw == null) return;
  const vat = parseFloat((document.getElementById(`${p}-vat`) || {}).value) || 0;
  const profit = parseFloat(profitRaw) || 0;
  priceInput.value = (Math.round(cost * (1 + vat / 100) * (1 + profit / 100) * 100) / 100).toFixed(2);
  const upd = p === 'edit' ? window.updateEditProfit : window.updateAddProfit;
  if (typeof upd === 'function') upd();
}

function fxOnMode(p) {
  const live = fxEl(p, 'mode').value === 'live';
  const rateInput = fxEl(p, 'rate');
  rateInput.readOnly = live;
  rateInput.style.backgroundColor = live ? '#e9ecef' : '';
  if (live || !(parseFloat(rateInput.value) > 0)) { const r = fxGetRate(); if (r > 0) rateInput.value = r; }
  fxRecalc(p);
}

function fxRecalc(p) {
  const curEl = fxEl(p, 'cur');
  if (!curEl || curEl.value !== 'USD') return;
  const costInput = document.getElementById(`${p}-cost-price`);
  const amt = parseFloat(fxEl(p, 'amt').value);
  const live = fxEl(p, 'mode').value === 'live';
  const rateInput = fxEl(p, 'rate');
  if (live) { const g = fxGetRate(); if (g > 0) rateInput.value = g; }
  const rate = parseFloat(rateInput.value);
  const prev = fxEl(p, 'preview');
  if (!(rate > 0)) {
    prev.innerHTML = '⚠️ Kur alınamadı — "Sabit kur" seçip kuru elle girin.';
    costInput.value = ''; costInput.dispatchEvent(new Event('input')); return;
  }
  if (!(amt > 0)) { prev.innerHTML = `Kur: ₺${fxFmtRate(rate)} — dolar fiyatını girin.`; costInput.value = ''; costInput.dispatchEvent(new Event('input')); return; }
  const tl = fxRound4(amt * rate);
  costInput.value = tl;
  costInput.dispatchEvent(new Event('input')); // marka maliyet kutusu + önerilen satış fiyatı yeniden hesaplanır
  fxSyncPrice(p);
  let priceLine = '';
  if (fxEl(p, 'autoprice').checked) {
    const profitRaw = (document.getElementById(`${p}-profit`) || {}).value;
    const sp = parseFloat((document.getElementById(`${p}-price`) || {}).value);
    if (profitRaw === '' || profitRaw == null) priceLine = '<br>⚠️ Satış fiyatının otomatik hesaplanması için <b>Hedef Kâr (%)</b> girin.';
    else if (sp > 0) priceLine = `<br>Satış fiyatı: <b>₺${fxFmtRate(sp)}</b> (≈ $${(sp / rate).toFixed(2)}) — kurla birlikte otomatik güncellenir.`;
  }
  prev.innerHTML = `$${amt} × ₺${fxFmtRate(rate)} = <b>₺${fxFmtRate(tl)}</b> geliş fiyatı` +
    (live ? '<br><small>Güncel kura bağlı: kur değişince ₺ fiyatı otomatik yenilenir.</small>' : '<br><small>Sabit kur: kur değişse de bu ürünün ₺ fiyatı değişmez.</small>') + priceLine;
}

// Formdan okunan alanlar (₺ seçiliyse hepsi null → eski dolar bağlantısı temizlenir)
function fxFields(p, costTl) {
  const empty = { costCurrency: null, costUsd: null, fxMode: null, fxRate: null, fxAutoPrice: null, fxLastTl: null };
  const curEl = fxEl(p, 'cur');
  if (!curEl || curEl.value !== 'USD') return empty;
  const mode = fxEl(p, 'mode').value === 'fixed' ? 'fixed' : 'live';
  return {
    costCurrency: 'USD',
    costUsd: parseFloat(fxEl(p, 'amt').value) || 0,
    fxMode: mode,
    fxRate: parseFloat(fxEl(p, 'rate').value) || null,
    fxAutoPrice: fxEl(p, 'autoprice').checked ? true : false,
    fxLastTl: costTl != null ? costTl : null
  };
}
function fxValidate(p) {
  const curEl = fxEl(p, 'cur');
  if (!curEl || curEl.value !== 'USD') return '';
  if (!(parseFloat(fxEl(p, 'amt').value) > 0)) return 'Dolar cinsinden geliş fiyatını girin.';
  if (!(parseFloat(fxEl(p, 'rate').value) > 0)) return 'Dolar kuru alınamadı — "Sabit kur" seçip kuru elle girin.';
  return '';
}
function fxFillForm(p, prod) {
  fxMountForm(p);
  if (prod && prod.costCurrency === 'USD') {
    fxEl(p, 'cur').value = 'USD';
    fxEl(p, 'amt').value = prod.costUsd != null ? prod.costUsd : '';
    fxEl(p, 'mode').value = prod.fxMode === 'fixed' ? 'fixed' : 'live';
    fxEl(p, 'rate').value = prod.fxMode === 'fixed' && prod.fxRate ? prod.fxRate : (fxGetRate() || prod.fxRate || '');
    fxEl(p, 'autoprice').checked = prod.fxAutoPrice !== false; // eski kayıtlarda da varsayılan: otomatik
  } else {
    fxEl(p, 'cur').value = 'TRY';
    fxEl(p, 'amt').value = ''; fxEl(p, 'mode').value = 'live'; fxEl(p, 'rate').value = ''; fxEl(p, 'autoprice').checked = true;
  }
  fxOnCur(p);
}
function fxResetForm(p) { fxFillForm(p, null); }

// Kart/liste satırında küçük not: "$1,68 × 43,21"
function fxCostBadge(prod) {
  if (!prod || prod.costCurrency !== 'USD' || !(prod.costUsd > 0)) return '';
  const live = prod.fxMode !== 'fixed';
  return ` <span class="fx-chip" title="${live ? 'Güncel dolar kuruna bağlı' : 'Sabit kur'}">${live ? '💵' : '🔒'} $${fxEsc(prod.costUsd)}${prod.fxRate ? ' × ' + fxFmtRate(prod.fxRate) : ''}</span>`;
}
window.fxCostBadge = fxCostBadge;

// ---------------- Güncel kura bağlı ürünlerin ₺ fiyatlarını yenile (sadece yönetici) ----------------
function fxLiveProducts() {
  try { return Object.values(productsData || {}).filter(p => p && p.code && p.costCurrency === 'USD' && p.fxMode !== 'fixed' && p.costUsd > 0); }
  catch (e) { return []; }
}
let fxApplying = false;
async function fxApplyToProducts(manual) {
  if (!fxIsAdmin() || fxApplying) return;
  const rate = fxGetRate();
  if (!(rate > 0)) { if (manual) alert('Dolar kuru alınamadı.'); return; }
  const list = fxLiveProducts();
  const now = new Date().toISOString();
  const by = 'Otomatik (Dolar kuru)';
  const updates = {}; let n = 0;
  list.forEach(p => {
    const base = `products/${p.code}/`;
    // Başka bir yerden (fiş, katalog, marka güncellemesi) ₺ geliş fiyatı elle değiştirilmişse dolar bağlantısını kaldır
    if (p.fxLastTl != null && p.costPrice != null && Math.abs(Number(p.costPrice) - Number(p.fxLastTl)) > 0.005) {
      ['costCurrency', 'costUsd', 'fxMode', 'fxRate', 'fxAutoPrice', 'fxLastTl'].forEach(k => { updates[base + k] = null; });
      return;
    }
    const newCost = fxRound4(p.costUsd * rate);
    const oldCost = Number(p.costPrice) || 0;
    const costSame = oldCost > 0 && Math.abs(newCost - oldCost) / oldCost < 0.0005;
    // Satış fiyatı: dolar kuruna bağlı ürünlerde varsayılan olarak otomatik (geliş × KDV × kâr)
    let newPrice = null;
    if (p.fxAutoPrice !== false && p.targetProfit != null) {
      const sug = newCost * (1 + (Number(p.vat) || 0) / 100) * (1 + (Number(p.targetProfit) || 0) / 100);
      const r2 = Math.round(sug * 100) / 100;
      if (Math.abs(r2 - (Number(p.price) || 0)) >= 0.005) newPrice = r2;
    }
    if (costSame && newPrice == null) {
      if (Math.abs((Number(p.fxRate) || 0) - rate) >= 0.0005) updates[base + 'fxRate'] = rate;
      return;
    }
    if (!costSame) {
      updates[base + 'costPrice'] = newCost;
      updates[base + 'fxLastTl'] = newCost;
    }
    updates[base + 'fxRate'] = rate;
    updates[base + 'lastPriceUpdate'] = now;
    updates[base + 'lastUpdatedBy'] = by;
    if (newPrice != null) updates[base + 'price'] = newPrice;
    n++;
  });
  const keys = Object.keys(updates);
  if (!keys.length) { if (manual && typeof showToast === 'function') showToast('Dolarlı ürünlerin fiyatları zaten güncel kurla uyumlu.'); return; }
  fxApplying = true;
  try {
    for (let i = 0; i < keys.length; i += 400) {
      const chunk = {}; keys.slice(i, i + 400).forEach(k => { chunk[k] = updates[k]; });
      await dbRoot.update(chunk);
    }
    if (n && typeof showToast === 'function') showToast(`💵 ${n} dolarlı ürünün geliş ve satış fiyatı ₺${fxFmtRate(rate)} kuruna göre yenilendi.`);
  } catch (err) {
    console.warn('[Dolar] ürün fiyatları güncellenemedi:', err);
    if (manual) alert('Ürün fiyatları güncellenemedi: ' + (err && err.message || err));
  }
  fxApplying = false;
}

// ---------------- Başlat ----------------
fxMountForm('f');
fxMountForm('edit');
fxRenderBadge();
fxFetchLive();
setInterval(fxFetchLive, FX_REFRESH_MS);
setInterval(() => { fxRenderBadge(); fxApplyToProducts(false); }, 60 * 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && (Date.now() - fxState.autoAt) > 2 * 60 * 1000) fxFetchLive(); });

// ============================================================
// MARKA BAZLI "DOLAR İLE FİYATLANDIR"
//  • Marka Ayarları'nda her markanın yanında "💵 Dolar ile fiyatlandır" kutusu çıkar (brand_settings/<marka>/usdPricing).
//  • İşaretli markayla Ürün Ekle'de para birimi otomatik $ olur (geliş fiyatı dolar girilir, güncel kura bağlanır).
//  • "Ürünleri dolara çevir" penceresi: markadaki mevcut ürünlerin $ geliş fiyatını tek ekranda girip toplu kaydeder.
//    Varsayılan değer = ₺ geliş fiyatı ÷ güncel kur; gerçek dolar fiyatını yazarak düzeltebilirsiniz. Her işlem geri alınabilir.
// Firebase: brand_usd_history/<id> → { brand, at, by, rate, count, undone, items:{kod:{eski değerler}} }
// ============================================================
const dbBrandUsdHistory = dbRoot.child('brand_usd_history');
let brandUsdHistoryData = {};
try {
  dbBrandUsdHistory.limitToLast(30).on('value', snap => { brandUsdHistoryData = snap.val() || {}; fxBulkRenderHistory(); }, () => {});
} catch (e) {}

function fxBrandIsUsd(brand) { try { return !!(brand && brandSettingsData[brand] && brandSettingsData[brand].usdPricing); } catch (e) { return false; } }
function fxBrandProducts(brand) { try { return Object.values(productsData || {}).filter(p => p && p.code && p.brand === brand); } catch (e) { return []; } }
const fxRound2 = n => Math.round(n * 100) / 100;

// ---- Marka Ayarları satırlarına kutu ekle ----
(function fxHookBrandSettings() {
  const orig = window.renderBrandSettings;
  if (typeof orig !== 'function') return;
  window.renderBrandSettings = function () { orig.apply(this, arguments); try { fxDecorateBrandSettings(); } catch (e) { console.warn('[Dolar] marka kutusu eklenemedi', e); } };
  const origFilter = window.populateGridBrandFilter;
  if (typeof origFilter === 'function') {
    window.populateGridBrandFilter = function () {
      origFilter.apply(this, arguments);
      const sel = document.getElementById('brand-filter');
      if (sel) Array.from(sel.options).forEach(o => { if (o.value && fxBrandIsUsd(o.value)) o.textContent = '💵 ' + o.textContent; });
    };
  }
})();

function fxDecorateBrandSettings() {
  if (!fxIsAdmin()) return;
  currentBrandList().forEach(brand => {
    const input = document.getElementById('bs-category-' + brand);
    const row = input && input.parentElement && input.parentElement.parentElement;
    if (!row || row.querySelector('.fx-brand-usd')) return;
    const usd = fxBrandIsUsd(brand);
    const n = fxBrandProducts(brand).length;
    const d = document.createElement('div');
    d.className = 'fx-brand-usd';
    d.style.cssText = 'flex-basis:100%;display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:' + (usd ? '#eef6ff' : '#f8f8f8') + ';border:1px solid ' + (usd ? '#cfe2fa' : 'var(--steel-line)') + ';border-radius:6px;padding:6px 10px;';
    d.innerHTML = `<label style="display:flex;align-items:center;gap:6px;margin:0;cursor:pointer;text-transform:none;font-size:12px;font-weight:600;">
        <input type="checkbox" style="width:auto;margin:0;" ${usd ? 'checked' : ''}> 💵 Dolar ile fiyatlandır</label>
      <span style="font-size:11px;color:var(--steel);flex:1;min-width:140px;">${usd ? 'Bu markanın ürünleri dolar üzerinden takip edilir; kur değişince ₺ fiyatları otomatik güncellenir.' : 'İşaretlerseniz bu markayla eklenen ürünler dolar olarak kaydedilir.'}</span>
      ${usd ? `<button type="button" class="btn btn-primary btn-sm" style="width:auto;">📥 Ürünleri dolara çevir (${n})</button>` : ''}`;
    d.querySelector('input').addEventListener('change', e => fxToggleBrandUsd(brand, e.target.checked));
    const btn = d.querySelector('button');
    if (btn) btn.addEventListener('click', () => fxBulkOpen(brand));
    row.appendChild(d);
  });
}

function fxToggleBrandUsd(brand, on) {
  if (!fxIsAdmin()) return;
  dbBrandSettings.child(brand).child('usdPricing').set(on ? true : null).then(() => {
    showToast(on ? `💵 ${brand} artık dolar ile fiyatlandırılıyor.` : `${brand} için dolar fiyatlandırma kapatıldı (mevcut dolarlı ürünler olduğu gibi kalır).`);
    if (on && fxBrandProducts(brand).length) setTimeout(() => fxBulkOpen(brand), 400);
  }).catch(err => alert('Kaydedilemedi: ' + (err && err.message || err)));
}

// ---- Ürün Ekle: dolar işaretli marka seçilince para birimi otomatik $ ----
(function fxHookAddForm() {
  const sel = document.getElementById('f-brand');
  if (!sel || sel.dataset.fxHooked) return;
  sel.dataset.fxHooked = '1';
  const hint = document.createElement('div');
  hint.id = 'f-brand-usd-hint';
  hint.style.cssText = 'display:none;font-size:11px;color:#1b4f8a;margin-top:4px;';
  sel.parentNode.insertBefore(hint, sel.nextSibling);
  sel.addEventListener('change', () => {
    const usd = fxBrandIsUsd(sel.value);
    hint.style.display = usd ? 'block' : 'none';
    if (!usd) return;
    hint.textContent = '💵 Bu marka dolar ile fiyatlandırılıyor — geliş fiyatını $ olarak girin.';
    const cur = fxEl('f', 'cur');
    if (cur && cur.value !== 'USD') { cur.value = 'USD'; fxOnCur('f', true); }
  });
})();

// ---- Toplu "dolara çevir" penceresi ----
let fxBulk = null;
function fxParseNum(v) { const n = parseFloat(String(v == null ? '' : v).replace(/\s/g, '').replace(',', '.')); return isFinite(n) ? n : 0; }

function fxBulkOpen(brand) {
  if (!fxIsAdmin()) return;
  const rate = fxGetRate();
  if (!(rate > 0)) { alert('Dolar kuru alınamadı. Üstteki kur göstergesinden manuel kur girebilirsiniz.'); return; }
  const prods = fxBrandProducts(brand).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'tr'));
  if (!prods.length) { showToast(`${brand} markasında kayıtlı ürün yok; yeni ürünler dolar olarak eklenecek.`); return; }
  fxBulk = {
    brand, rate, autoPrice: true,
    rows: prods.map(p => {
      const isUsd = p.costCurrency === 'USD' && Number(p.costUsd) > 0;
      const cost = Number(p.costPrice) || 0;
      const usd = isUsd ? Number(p.costUsd) : (cost > 0 ? fxRound4(cost / rate) : 0);
      return { code: p.code, name: p.name || p.code, isUsd, costTl: cost, usd, checked: !isUsd && usd > 0 };
    })
  };
  let ov = document.getElementById('fx-bulk-modal');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'fx-bulk-modal'; ov.className = 'modal-overlay'; ov.style.zIndex = '2100';
    ov.onclick = e => { if (e.target === ov) fxBulkClose(); };
    document.body.appendChild(ov);
  }
  fxBulkRender();
  ov.style.display = 'flex';
}
function fxBulkClose() { const ov = document.getElementById('fx-bulk-modal'); if (ov) ov.style.display = 'none'; fxBulk = null; }

function fxBulkRender() {
  const ov = document.getElementById('fx-bulk-modal');
  if (!ov || !fxBulk) return;
  const b = fxBulk;
  const rows = b.rows.map((r, i) => `
    <tr style="border-top:1px solid var(--steel-line);">
      <td style="padding:4px 6px;"><input type="checkbox" ${r.checked ? 'checked' : ''} onchange="fxBulkCheck(${i}, this.checked)" style="width:auto;"></td>
      <td style="padding:4px 6px;font-size:12px;">${fxEsc(r.name)}${r.isUsd ? ' <span class="fx-chip">zaten $</span>' : ''}<br><small style="color:var(--steel);">${fxEsc(r.code)}</small></td>
      <td style="padding:4px 6px;text-align:right;font-family:'IBM Plex Mono';font-size:12px;">${r.costTl > 0 ? '₺' + fxFmtRate(r.costTl) : '—'}</td>
      <td style="padding:4px 6px;"><input type="text" inputmode="decimal" value="${r.usd > 0 ? String(r.usd).replace('.', ',') : ''}" placeholder="$" oninput="fxBulkUsd(${i}, this.value)" style="width:90px;text-align:right;"></td>
      <td id="fx-bulk-tl-${i}" style="padding:4px 6px;text-align:right;font-family:'IBM Plex Mono';font-size:12px;font-weight:bold;color:var(--rust);">${r.usd > 0 ? '₺' + fxFmtRate(r.usd * b.rate) : '—'}</td>
    </tr>`).join('');
  ov.innerHTML = `
    <div class="modal-content" style="max-width:720px;">
      <button class="modal-close" onclick="fxBulkClose()">X</button>
      <h3 style="margin-top:0;font-family:'Oswald';">💵 ${fxEsc(b.brand)} — Ürünleri Dolara Çevir</h3>
      <p style="font-size:12px;margin-top:-6px;">Güncel kur: <b>$1 = ₺${fxFmtRate(b.rate)}</b>. <b>$ Geliş</b> kutusu, ₺ fiyatın kura bölünmesiyle dolduruldu; ürünün gerçek dolar fiyatını biliyorsanız üstüne yazın. İşaretli ürünler güncel kura bağlı dolarlı ürün olarak kaydedilir.</p>
      <label style="display:flex;gap:8px;align-items:flex-start;font-size:12px;margin:6px 0;cursor:pointer;text-transform:none;">
        <input type="checkbox" ${b.autoPrice ? 'checked' : ''} onchange="fxBulk.autoPrice=this.checked" style="width:auto;margin-top:2px;">
        <span>Satış fiyatı da otomatik olsun (geliş × KDV × kâr, kurla birlikte güncellenir). Kâr oranı girilmemiş ürünlerin satış fiyatı değişmez.</span></label>
      <div style="display:flex;gap:8px;margin-bottom:6px;">
        <button class="btn btn-sm" style="width:auto;" onclick="fxBulk.rows.forEach(r=>{if(r.usd>0)r.checked=true}); fxBulkRender()">Hepsini seç</button>
        <button class="btn btn-sm" style="width:auto;" onclick="fxBulk.rows.forEach(r=>r.checked=false); fxBulkRender()">Hiçbirini seçme</button>
      </div>
      <div style="max-height:42vh;overflow:auto;">
        <table style="width:100%;border-collapse:collapse;">
          <thead><tr><th></th><th style="text-align:left;padding:4px 6px;font-size:12px;">Ürün</th><th style="text-align:right;padding:4px 6px;font-size:12px;">Şimdiki ₺</th><th style="text-align:right;padding:4px 6px;font-size:12px;">$ Geliş</th><th style="text-align:right;padding:4px 6px;font-size:12px;">Yeni ₺</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;align-items:center;">
        <button class="btn btn-dark btn-sm" style="width:auto;" onclick="fxBulkClose()">İptal</button>
        <button class="btn btn-primary btn-sm" style="width:auto;" onclick="fxBulkApply()">✅ <span id="fx-bulk-count">${b.rows.filter(r => r.checked && r.usd > 0).length}</span> ürünü dolara çevir</button>
      </div>
      <div id="fx-bulk-history" style="margin-top:12px;"></div>
    </div>`;
  fxBulkRenderHistory();
}
function fxBulkUpdateCount() { const el = document.getElementById('fx-bulk-count'); if (el && fxBulk) el.textContent = fxBulk.rows.filter(r => r.checked && r.usd > 0).length; }
function fxBulkCheck(i, on) { if (!fxBulk) return; fxBulk.rows[i].checked = !!on; fxBulkUpdateCount(); }
function fxBulkUsd(i, v) {
  if (!fxBulk) return;
  const r = fxBulk.rows[i];
  r.usd = fxParseNum(v);
  if (r.usd > 0 && !r.checked) { r.checked = true; const cb = document.querySelectorAll('#fx-bulk-modal tbody input[type=checkbox]')[i]; if (cb) cb.checked = true; }
  const td = document.getElementById('fx-bulk-tl-' + i);
  if (td) td.textContent = r.usd > 0 ? '₺' + fxFmtRate(r.usd * fxBulk.rate) : '—';
  fxBulkUpdateCount();
}

async function fxBulkApply() {
  if (!fxIsAdmin() || !fxBulk) return;
  const b = fxBulk;
  const rate = fxGetRate();
  if (!(rate > 0)) { alert('Dolar kuru alınamadı.'); return; }
  const sel = b.rows.filter(r => r.checked && r.usd > 0);
  if (!sel.length) { alert('Dolara çevrilecek ürün seçin ($ fiyatı girilmiş olmalı).'); return; }
  if (!confirm(`${b.brand} markasındaki ${sel.length} ürün, $1 = ₺${fxFmtRate(rate)} kuruyla dolarlı ürün olarak kaydedilecek.\n` +
    (b.autoPrice ? 'Satış fiyatları (kâr oranı girilmiş olanlar) geliş × KDV × kâr formülüne göre yeniden hesaplanacak.\n' : '') + '\nİşlemi geri alabilirsiniz. Devam edilsin mi?')) return;
  const now = new Date().toISOString();
  const actor = (typeof getActorLabel === 'function') ? getActorLabel() : 'Yönetici';
  const updates = {}, items = {};
  sel.forEach(r => {
    const old = productsData[r.code] || {};
    const base = `products/${r.code}/`;
    const tl = fxRound4(r.usd * rate);
    items[r.code] = {
      costPrice: old.costPrice == null ? null : old.costPrice, price: old.price == null ? null : old.price,
      costCurrency: old.costCurrency || null, costUsd: old.costUsd == null ? null : old.costUsd,
      fxMode: old.fxMode || null, fxRate: old.fxRate == null ? null : old.fxRate,
      fxAutoPrice: old.fxAutoPrice == null ? null : old.fxAutoPrice, fxLastTl: old.fxLastTl == null ? null : old.fxLastTl,
      newCost: tl
    };
    updates[base + 'costCurrency'] = 'USD';
    updates[base + 'costUsd'] = r.usd;
    updates[base + 'fxMode'] = 'live';
    updates[base + 'fxRate'] = rate;
    updates[base + 'fxAutoPrice'] = !!b.autoPrice;
    updates[base + 'fxLastTl'] = tl;
    updates[base + 'costPrice'] = tl;
    updates[base + 'lastPriceUpdate'] = now;
    updates[base + 'lastUpdatedBy'] = actor + ' (Marka Dolar Çevirme: ' + b.brand + ')';
    if (b.autoPrice && old.targetProfit != null) {
      updates[base + 'price'] = fxRound2(tl * (1 + (Number(old.vat) || 0) / 100) * (1 + (Number(old.targetProfit) || 0) / 100));
    }
  });
  try {
    const keys = Object.keys(updates);
    for (let i = 0; i < keys.length; i += 400) {
      const chunk = {}; keys.slice(i, i + 400).forEach(k => { chunk[k] = updates[k]; });
      await dbRoot.update(chunk);
    }
  } catch (err) { alert('Ürünler güncellenemedi: ' + (err && err.message || err)); return; }
  let undoOk = true;
  try { await dbBrandUsdHistory.push({ brand: b.brand, at: now, by: actor, rate, count: sel.length, autoPrice: !!b.autoPrice, undone: false, items }); }
  catch (err) { undoOk = false; console.warn('[Dolar] geri alma kaydı yazılamadı', err); }
  fxBulkClose();
  showToast(`💵 ${b.brand}: ${sel.length} ürün dolara çevrildi.` + (undoOk ? '' : ' (Geri alma kaydı tutulamadı: Firebase kurallarına brand_usd_history yolu için yazma izni ekleyin.)'));
  fxRateChanged();
}

function fxBulkRenderHistory() {
  const box = document.getElementById('fx-bulk-history');
  if (!box || !fxBulk) return;
  const list = Object.entries(brandUsdHistoryData).filter(([, h]) => h && h.brand === fxBulk.brand && !h.undone)
    .sort((a, b) => String(b[1].at).localeCompare(String(a[1].at))).slice(0, 3);
  if (!list.length) { box.innerHTML = ''; return; }
  box.innerHTML = '<div style="border-top:2px solid var(--charcoal);padding-top:8px;font-size:12px;"><b>↩️ Son dolara çevirmeler</b></div>' + list.map(([id, h]) => `
    <div style="display:flex;gap:8px;align-items:center;justify-content:space-between;padding:6px 0;font-size:12px;flex-wrap:wrap;">
      <span>${new Date(h.at).toLocaleString('tr-TR')} · ${h.count} ürün · $1 = ₺${fxFmtRate(h.rate)}</span>
      <button class="btn btn-dark btn-sm" style="width:auto;" onclick="fxBulkUndo('${id}')">↩️ Geri Al</button>
    </div>`).join('');
}

async function fxBulkUndo(id) {
  if (!fxIsAdmin()) return;
  const h = brandUsdHistoryData[id];
  if (!h || h.undone) return;
  const codes = Object.keys(h.items || {}).filter(c => productsData[c]);
  if (!codes.length) { alert('Geri alınacak ürün bulunamadı.'); return; }
  if (!confirm(`${new Date(h.at).toLocaleString('tr-TR')} tarihli "${h.brand}" dolara çevirme işlemi geri alınacak.\n\n${codes.length} ürün eski ₺ geliş/satış fiyatına ve eski para birimine dönecek. Bu işlemden sonra bu ürünlerde yaptığınız fiyat değişiklikleri de silinir. Devam edilsin mi?`)) return;
  const now = new Date().toISOString();
  const actor = (typeof getActorLabel === 'function') ? getActorLabel() : 'Yönetici';
  const updates = {};
  codes.forEach(c => {
    const it = h.items[c], base = `products/${c}/`;
    ['costPrice', 'price', 'costCurrency', 'costUsd', 'fxMode', 'fxRate', 'fxAutoPrice', 'fxLastTl'].forEach(k => { updates[base + k] = it[k] == null ? null : it[k]; });
    updates[base + 'lastPriceUpdate'] = now;
    updates[base + 'lastUpdatedBy'] = actor + ' (Dolara Çevirme Geri Alındı: ' + h.brand + ')';
  });
  updates[`brand_usd_history/${id}/undone`] = true;
  updates[`brand_usd_history/${id}/undoneAt`] = now;
  try { await dbRoot.update(updates); showToast(`↩️ ${codes.length} ürün eski fiyatına döndü.`); }
  catch (err) { alert('Geri alma başarısız (hiçbir değişiklik yapılmadı): ' + (err && err.message || err)); }
}

try { if (typeof renderBrandSettings === 'function') renderBrandSettings(); } catch (e) {}
