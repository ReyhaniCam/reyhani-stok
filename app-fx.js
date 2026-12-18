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
