var APP_BUILD_INVENTORY = '23';
var fisUndoStack; if (typeof fisUndoStack === 'undefined' || !fisUndoStack) fisUndoStack = []; // geri alma geçmişi (her dosyada güvenli tanım)
// ============================================================
// EXCEL İÇE AKTARIM FONKSİYONLARI
// ============================================================

const IMPORT_FIELD_DEFS = [
  { key: 'name', label: 'Ürün Adı', required: true, guesses: ['ürün adı','urun adi','stok adı','stok adi','açıklama','aciklama','ürün','urun','mal adı','mal adi','isim','ad','stok tanımı','stok tanimi','name'] },
  { key: 'barcode', label: 'Barkod / Stok Kodu', required: false, guesses: ['barkod','barcode','stok kodu','kod','ean','barkod no','barkod numarası','barkod numarasi','ürün kodu','urun kodu'] },
  { key: 'qty', label: 'Miktar / Stok Adedi', required: false, guesses: ['miktar','stok miktarı','stok miktari','mevcut stok','mevcut','adet','qty','stok adedi','kalan'] },
  { key: 'price', label: 'Satış Fiyatı', required: false, guesses: ['satış fiyatı','satis fiyati','satış fiyat','satis fiyat','perakende','birim fiyat','fiyat','price'] },
  { key: 'cost', label: 'Alış / Geliş Fiyatı', required: false, guesses: ['alış fiyatı','alis fiyati','geliş fiyatı','gelis fiyati','maliyet','alım fiyatı','alim fiyati','cost'] },
  { key: 'category', label: 'Kategori / Grup', required: false, guesses: ['kategori','grup','stok grubu','sınıf','sinif','category'] },
  { key: 'brand', label: 'Marka', required: false, guesses: ['marka','brand'] },
  { key: 'unit', label: 'Ölçü Birimi', required: false, guesses: ['birim','ölçü birimi','olcu birimi','ölçü','olcu','unit'] },
  { key: 'vat', label: 'KDV Oranı', required: false, guesses: ['kdv','kdv oranı','kdv orani','vat','tax'] },
  { key: 'profit', label: 'Hedef Kâr (%)', required: false, guesses: ['kar','kâr','hedef kar','hedef kâr','kar oranı','kar orani','profit'] }
];

function normalizeHeaderTr(h) {
  return String(h || '').toLocaleLowerCase('tr-TR').replace(/[^a-z0-9ğüşıöç\s]/gi, ' ').replace(/\s+/g, ' ').trim();
}

function guessColumnForField(headers, guesses) {
  const normHeaders = headers.map(h => ({ raw: h, norm: normalizeHeaderTr(h) }));
  for (const g of guesses) {
    const hit = normHeaders.find(h => h.norm === g || h.norm.includes(g));
    if (hit) return hit.raw;
  }
  return '';
}

function renderImportMapping(headers) {
  importHeaders = headers;
  const box = document.getElementById('import-mapping-section');
  if (!box) return;

  let html = `<p style="font-size:11px; color:var(--info); font-weight:600; margin:0 0 10px;">🔗 Sütunları Eşleştirin — dosyanızdaki hangi sütun bizim hangi alanımıza karşılık geliyor? Sistem otomatik tahmin etti, yanlışsa aşağıdan kendiniz değiştirebilirsiniz:</p>`;
  html += `<div class="form-row" style="grid-template-columns: 1fr 1fr;">`;
  IMPORT_FIELD_DEFS.forEach(f => {
    const guess = guessColumnForField(headers, f.guesses);
    html += `
      <div>
        <label>${f.label}${f.required ? ' *' : ''}</label>
        <select id="map-${f.key}" onchange="onImportMappingChange()">
          <option value="">— Kullanma —</option>
          ${headers.map(h => `<option value="${h}" ${h === guess ? 'selected' : ''}>${h}</option>`).join('')}
        </select>
      </div>
    `;
  });
  html += `</div>`;
  html += `<div id="import-barcode-warning" style="display:none; margin-top:10px; padding:8px; background:#FEF3C7; border:1px solid #F59E0B; border-radius:4px; font-size:11px; color:var(--charcoal);">⚠️ <b>Barkod sütunu seçilmedi!</b> Dosyanızdaki gerçek barkodlar kaydedilmeyecek, tüm ürünlere sistem tarafından rastgele kod atanacak. Barkodlarınız varsa yukarıdan "Barkod / Stok Kodu" alanı için doğru sütunu seçin.</div>`;
  box.innerHTML = html;
  box.style.display = 'block';
  onImportMappingChange();
}

function onImportMappingChange() {
  const barcodeSel = document.getElementById('map-barcode');
  const warnEl = document.getElementById('import-barcode-warning');
  if (warnEl) {
    warnEl.style.display = (barcodeSel && !barcodeSel.value) ? 'block' : 'none';
  }
  if (pendingImportRows) renderImportPreview(pendingImportRows);
}

function getMappedValue(row, fieldKey) {
  const sel = document.getElementById(`map-${fieldKey}`);
  if (!sel || !sel.value) return '';
  return row[sel.value];
}

function downloadImportTemplate() {
  const headers = ["Ürün Adı", "Miktar", "Birim Fiyat", "Ölçü Birimi", "Kategori", "Marka", "Geliş Fiyatı", "KDV Oranı", "Hedef Kar", "Barkod (boş bırakılabilir)"];
  const example1 = ["Akfix Silikon 280ml", 24, 65.5, "Adet", "Silikon & Mastik", "BMS", 40, 20, 25, ""];
  const example2 = ["8mm Çelik Vida (100'lü)", 50, 32, "Adet", "Vida & Civata", "Kale", 18, 20, 30, ""];
  const ws = XLSX.utils.aoa_to_sheet([headers, example1, example2]);
  ws['!cols'] = headers.map(() => ({ wch: 18 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sablon");
  XLSX.writeFile(wb, "Urun_Aktarim_Sablonu.xlsx");
}

let pendingImportRows = null;
let importHeaders = [];
let importRowPlans = null;

document.getElementById('bulk-import-file').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const statusEl = document.getElementById('bulk-import-status');
  const startBtn = document.getElementById('bulk-import-start-btn');
  statusEl.textContent = "Dosya okunuyor...";
  startBtn.style.display = 'none';
  pendingImportRows = null;
  importRowPlans = null;
  document.getElementById('import-mapping-section').style.display = 'none';
  document.getElementById('import-mapping-section').innerHTML = '';
  document.getElementById('import-conflict-section').style.display = 'none';
  document.getElementById('import-conflict-section').innerHTML = '';

  const reader = new FileReader();
  reader.onload = (evt) => {
    try {
      const data = new Uint8Array(evt.target.result);
      const wb = XLSX.read(data, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      if (rows.length === 0) {
        statusEl.innerHTML = `<span style="color:var(--rust);">Dosyada okunacak satır bulunamadı.</span>`;
        return;
      }
      pendingImportRows = rows;
      const headers = Object.keys(rows[0]);
      renderImportMapping(headers);
      statusEl.innerHTML = `<b>${rows.length}</b> satır okundu. Yukarıdaki sütun eşleştirmesini kontrol edip önizlemeye bakın, sonra butona basın.`;
      startBtn.style.display = 'inline-block';
      renderImportPreview(rows);
    } catch (err) {
      statusEl.innerHTML = `<span style="color:var(--rust);">Dosya okunamadı: ${err.message}</span>`;
    }
  };
  reader.readAsArrayBuffer(file);
});

function renderImportPreview(rows) {
  const box = document.getElementById('bulk-import-preview');
  const preview = rows.slice(0, 5);
  let html = `<div style="overflow-x:auto; margin-top:10px;"><table style="width:100%; font-size:11px; border-collapse:collapse; min-width:400px;">
    <tr style="background:var(--bg); text-align:left;"><th style="padding:5px;">Ürün Adı</th><th style="padding:5px;">Barkod</th><th style="padding:5px;">Miktar</th><th style="padding:5px;">Fiyat</th><th style="padding:5px;">Kategori</th></tr>`;
  preview.forEach(r => {
    const name = getMappedValue(r, 'name') || '<span style="color:var(--rust);">BOŞ</span>';
    const barcode = getMappedValue(r, 'barcode') || '-';
    const qty = getMappedValue(r, 'qty') || 0;
    const price = getMappedValue(r, 'price') || 0;
    const category = getMappedValue(r, 'category') || '-';
    html += `<tr style="border-top:1px solid var(--steel-line);"><td style="padding:5px;">${name}</td><td style="padding:5px; font-family:'IBM Plex Mono';">${barcode}</td><td style="padding:5px;">${qty}</td><td style="padding:5px;">${price}</td><td style="padding:5px;">${category}</td></tr>`;
  });
  html += `</table></div>`;
  if (rows.length > 5) html += `<p style="font-size:10px; color:var(--steel); margin-top:4px;">...ve ${rows.length - 5} satır daha</p>`;
  box.innerHTML = html;
}

function generateUniqueImportCode(usedCodes) {
  let code;
  do {
    code = "RYH-" + Math.floor(100000 + Math.random() * 900000);
  } while (productsData[code] || usedCodes.has(code));
  usedCodes.add(code);
  return code;
}

function analyzeImportConflicts() {
  if (currentRole !== 'admin' || !pendingImportRows) return;

  const nameSel = document.getElementById('map-name');
  if (!nameSel || !nameSel.value) {
    alert('Lütfen en azından "Ürün Adı" alanı için dosyanızdaki hangi sütunun kullanılacağını seçin.');
    return;
  }

  importRowPlans = [];
  const seenBarcodesInFile = new Set();

  pendingImportRows.forEach((row, idx) => {
    const name = String(getMappedValue(row, 'name') || '').trim();
    const barcode = String(getMappedValue(row, 'barcode') || '').trim().toUpperCase();

    if (!name) {
      importRowPlans.push({ idx, row, name, barcode, status: 'invalid', note: 'Ürün adı boş' });
      return;
    }

    if (barcode) {
      if (productsData[barcode]) {
        importRowPlans.push({ idx, row, name, barcode, status: 'barcode_conflict', matchCode: barcode, matchProduct: productsData[barcode], action: 'merge' });
        return;
      }
      if (seenBarcodesInFile.has(barcode)) {
        importRowPlans.push({ idx, row, name, barcode, status: 'invalid', note: `Dosya içinde "${barcode}" barkodu tekrar ediyor` });
        return;
      }
      seenBarcodesInFile.add(barcode);
    }

    const matches = findSimilarProducts(name, 1);
    if (matches.length > 0 && matches[0].score >= 0.80) {
      importRowPlans.push({ idx, row, name, barcode, status: 'name_conflict', matchCode: matches[0].product.code, matchProduct: matches[0].product, matchScore: matches[0].score, action: 'new' });
      return;
    }

    importRowPlans.push({ idx, row, name, barcode, status: 'new' });
  });

  renderImportConflictReview();
}

function applyGlobalBarcodeAction() {
  const val = document.getElementById('global-barcode-conflict-action').value;
  importRowPlans.filter(p => p.status === 'barcode_conflict').forEach(p => p.action = val);
}

function applyGlobalNameAction() {
  const val = document.getElementById('global-name-conflict-action').value;
  importRowPlans.filter(p => p.status === 'name_conflict').forEach(p => p.action = val);
  showToast(`Tüm isim benzerliği çakışmaları için "${val}" seçeneği uygulandı.`);
}

function renderImportConflictReview() {
  const box = document.getElementById('import-conflict-section');
  if (!box || !importRowPlans) return;

  const invalidRows = importRowPlans.filter(p => p.status === 'invalid');
  const newRows = importRowPlans.filter(p => p.status === 'new');
  const barcodeConflicts = importRowPlans.filter(p => p.status === 'barcode_conflict');
  const nameConflicts = importRowPlans.filter(p => p.status === 'name_conflict');

  let html = `<div style="background:#F1F5F9; border:1px solid var(--steel-line); border-radius:6px; padding:14px; margin-top:12px;">`;
  html += `<h4 style="margin:0 0 8px; font-family:'Oswald';">📋 Ön Kontrol Sonucu</h4>`;
  html += `<p style="font-size:12px; margin:2px 0;">✅ <b>${newRows.length}</b> satır tamamen yeni ürün olarak eklenecek.</p>`;
  if (invalidRows.length) html += `<p style="font-size:12px; margin:2px 0; color:var(--rust);">⛔ <b>${invalidRows.length}</b> satır atlanacak (isim boş veya dosya içinde tekrar eden barkod).</p>`;

  if (barcodeConflicts.length) {
    html += `<div style="margin-top:12px; padding-top:10px; border-top:1px dashed var(--steel-line);">
      <p style="font-size:12px; font-weight:600; color:var(--rust); margin-bottom:6px;">⚠️ ${barcodeConflicts.length} satırın barkodu, sistemde zaten kayıtlı bir ürünle birebir aynı. Bu satırlarda ne yapılsın?</p>
      <select id="global-barcode-conflict-action" onchange="applyGlobalBarcodeAction()">
        <option value="merge">Stok miktarlarını topla (mevcut stok + gelen miktar)</option>
        <option value="overwrite">Var olan ürünün bilgilerini güncelle, miktarı yeni değerle DEĞİŞTİR</option>
        <option value="skip">Bu satırları atla, dokunma</option>
      </select>
      <div style="max-height:150px; overflow-y:auto; margin-top:8px; font-size:11px;">
        ${barcodeConflicts.map(p => `<div style="padding:3px 0; border-top:1px dashed var(--steel-line);">${p.name} <span style="color:var(--steel); font-family:'IBM Plex Mono';">(${p.barcode})</span> → sistemde kayıtlı: <b>${p.matchProduct.name}</b> (mevcut stok: ${p.matchProduct.qty ?? 0})</div>`).join('')}
      </div>
    </div>`;
  }

  if (nameConflicts.length) {
    html += `<div style="margin-top:12px; padding-top:10px; border-top:1px dashed var(--steel-line);">
      <p style="font-size:12px; font-weight:600; color:var(--info); margin-bottom:6px;">
        ⚡ Tümüne Uygula (${nameConflicts.length} adet isim benzerliği çakışması için)
      </p>
      <select id="global-name-conflict-action" onchange="applyGlobalNameAction()" style="margin-right:10px;">
        <option value="new" selected>Hepsini Yeni Ürün Olarak Ekle</option>
        <option value="merge">Hepsini Mevcut Ürüne Ekle (Stoğu Topla)</option>
        <option value="skip">Hepsini Atlama</option>
      </select>
      <div style="max-height:240px; overflow-y:auto; margin-top:6px;">
        ${nameConflicts.map(p => `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:6px 0; border-top:1px dashed var(--steel-line); font-size:11px; flex-wrap:wrap;">
            <span>"${p.name}" ≈ sistemde <b>${p.matchProduct.name}</b> <span style="color:var(--steel); font-family:'IBM Plex Mono';">(${p.matchProduct.code}, stok: ${p.matchProduct.qty ?? 0})</span></span>
            <select style="width:auto; flex-shrink:0;" onchange="importRowPlans[${p.idx}].action=this.value">
              <option value="new" ${p.action === 'new' ? 'selected' : ''}>Farklı ürün, yeni olarak ekle</option>
              <option value="merge" ${p.action === 'merge' ? 'selected' : ''}>Aynı ürün, stoğu bu ürüne ekle</option>
              <option value="skip" ${p.action === 'skip' ? 'selected' : ''}>Bu satırı atla</option>
            </select>
          </div>
        `).join('')}
      </div>
    </div>`;
  }

  html += `<button class="btn btn-success" style="margin-top:14px;" onclick="finalizeBulkImport()">✅ Onayla ve İçe Aktar</button>`;
  html += `</div>`;
  box.innerHTML = html;
  box.style.display = 'block';
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function finalizeBulkImport() {
  if (currentRole !== 'admin' || !importRowPlans) return;
  if (!confirm(`Seçtiğiniz ayarlara göre içe aktarım başlatılacak. Onaylıyor musunuz?`)) return;

  const statusEl = document.getElementById('bulk-import-status');
  const updates = {};
  const qtyIncrements = [];
  const usedCodes = new Set();
  const errorRows = [];
  let newCount = 0, mergedCount = 0, overwrittenCount = 0, skippedCount = 0;

  importRowPlans.forEach(p => {
    if (p.status === 'invalid') { errorRows.push(`Satır ${p.idx + 2}: ${p.note}, atlandı`); skippedCount++; return; }

    const row = p.row;
    const costRaw = getMappedValue(row, 'cost');
    const profitRaw = getMappedValue(row, 'profit');
    const importedQty = parseFloat(getMappedValue(row, 'qty')) || 0;
    const importedPrice = parseFloat(getMappedValue(row, 'price')) || 0;
    const importedUnit = String(getMappedValue(row, 'unit') || 'Adet').trim() || 'Adet';
    const importedCategory = String(getMappedValue(row, 'category') || 'Diğer').trim() || 'Diğer';
    const importedBrand = String(getMappedValue(row, 'brand') || '').trim() || null;
    const importedCost = (costRaw !== '' && costRaw != null) ? (Math.max(0, parseFloat(costRaw)) || 0) : null;
    const importedVat = parseFloat(getMappedValue(row, 'vat')) || 0;
    const importedProfit = (profitRaw !== '' && profitRaw != null) ? (parseFloat(profitRaw) || 0) : null;

    if (p.status === 'new') {
      let code = p.barcode;
      if (!code) {
        code = generateUniqueImportCode(usedCodes);
      } else if (productsData[code] || usedCodes.has(code)) {
        errorRows.push(`Satır ${p.idx + 2}: "${code}" kodu çakıştı, atlandı`);
        skippedCount++;
        return;
      } else {
        usedCodes.add(code);
      }
      updates[code] = {
        name: p.name, qty: importedQty, price: importedPrice, unit: importedUnit,
        category: importedCategory, brand: importedBrand, costPrice: importedCost,
        vat: importedVat, targetProfit: importedProfit, code,
        lastPriceUpdate: new Date().toISOString(), lastUpdatedBy: 'Yönetici (Toplu Aktarım)'
      };
      newCount++;
      return;
    }

    const action = p.action || 'merge';
    const matchCode = p.matchCode;

    if (action === 'skip') { skippedCount++; return; }

    if (action === 'overwrite') {
      updates[matchCode] = {
        name: p.name, qty: importedQty, price: importedPrice, unit: importedUnit,
        category: importedCategory, brand: importedBrand, costPrice: importedCost,
        vat: importedVat, targetProfit: importedProfit, code: matchCode,
        lastPriceUpdate: new Date().toISOString(), lastUpdatedBy: 'Yönetici (Toplu Aktarım - Güncellendi)'
      };
      overwrittenCount++;
      return;
    }

    qtyIncrements.push({ code: matchCode, qty: importedQty });
    mergedCount++;
  });

  statusEl.textContent = "Yükleniyor, lütfen bekleyin... (bu birkaç saniye sürebilir)";

  const finishUp = () => {
    let resultHtml = `<span style="color:var(--success); font-weight:bold;">✅ Tamamlandı: ${newCount} yeni ürün eklendi, ${mergedCount} ürünün stoğu toplandı, ${overwrittenCount} ürün güncellendi.</span>`;
    if (skippedCount > 0 || errorRows.length > 0) {
      resultHtml += `<div style="margin-top:6px; color:var(--rust); font-size:11px;">${skippedCount} satır atlandı.${errorRows.length ? '<br>' + errorRows.slice(0, 15).join('<br>') : ''}</div>`;
    }
    statusEl.innerHTML = resultHtml;
    pendingImportRows = null;
    importRowPlans = null;
    document.getElementById('bulk-import-preview').innerHTML = '';
    document.getElementById('bulk-import-file').value = '';
    document.getElementById('import-mapping-section').style.display = 'none';
    document.getElementById('import-mapping-section').innerHTML = '';
    document.getElementById('import-conflict-section').style.display = 'none';
    document.getElementById('import-conflict-section').innerHTML = '';
    document.getElementById('bulk-import-start-btn').style.display = 'none';
    showToast(`İçe aktarım tamamlandı: ${newCount} yeni, ${mergedCount} birleştirildi, ${overwrittenCount} güncellendi.`);
  };

  db.update(updates, (err) => {
    if (err) {
      statusEl.innerHTML = `<span style="color:var(--rust);">Yükleme hatası: ${err.message}</span>`;
      return;
    }
    if (qtyIncrements.length === 0) { finishUp(); return; }

    let remaining = qtyIncrements.length;
    let hadError = false;
    qtyIncrements.forEach(inc => {
      db.child(inc.code).child('qty').transaction((cur) => Number(cur || 0) + Number(inc.qty), (err2) => {
        if (err2) hadError = true;
        remaining--;
        if (remaining === 0) {
          if (hadError) statusEl.innerHTML = `<span style="color:var(--rust);">Bazı stok toplama işlemlerinde hata oluştu, lütfen kontrol edin.</span>`;
          finishUp();
        }
      });
    });
  });
}

// ============================================================
// BARCODE FIX FONKSİYONLARI
// ============================================================

let pendingBarcodeFixRows = null;
let barcodeFixPlans = null;

document.getElementById('barcode-fix-file').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const statusEl = document.getElementById('barcode-fix-status');
  const analyzeBtn = document.getElementById('barcode-fix-analyze-btn');
  statusEl.textContent = "Dosya okunuyor...";
  analyzeBtn.style.display = 'none';
  pendingBarcodeFixRows = null;
  barcodeFixPlans = null;
  document.getElementById('barcode-fix-review').style.display = 'none';
  document.getElementById('barcode-fix-review').innerHTML = '';

  const reader = new FileReader();
  reader.onload = (evt) => {
    try {
      const data = new Uint8Array(evt.target.result);
      const wb = XLSX.read(data, { type: 'array' });
      const sheet = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' });
      if (rows.length === 0) {
        statusEl.innerHTML = `<span style="color:var(--rust);">Dosyada okunacak satır bulunamadı.</span>`;
        return;
      }
      pendingBarcodeFixRows = rows;
      const headers = Object.keys(rows[0]);
      renderBarcodeFixMapping(headers);
      statusEl.innerHTML = `<b>${rows.length}</b> satır okundu. Sütun eşleştirmesini kontrol edip "Eşleşmeleri Bul" butonuna basın.`;
      analyzeBtn.style.display = 'inline-block';
    } catch (err) {
      statusEl.innerHTML = `<span style="color:var(--rust);">Dosya okunamadı: ${err.message}</span>`;
    }
  };
  reader.readAsArrayBuffer(file);
});

function renderBarcodeFixMapping(headers) {
  const box = document.getElementById('barcode-fix-mapping');
  if (!box) return;
  const nameGuess = guessColumnForField(headers, IMPORT_FIELD_DEFS.find(f => f.key === 'name').guesses);
  const barcodeGuess = guessColumnForField(headers, IMPORT_FIELD_DEFS.find(f => f.key === 'barcode').guesses);
  box.innerHTML = `
    <p style="font-size:11px; color:var(--info); font-weight:600; margin:0 0 8px;">🔗 Sütunları Eşleştirin:</p>
    <div class="form-row" style="grid-template-columns: 1fr 1fr;">
      <div>
        <label>Ürün Adı Sütunu *</label>
        <select id="bf-map-name">
          <option value="">— Seçin —</option>
          ${headers.map(h => `<option value="${h}" ${h === nameGuess ? 'selected' : ''}>${h}</option>`).join('')}
        </select>
      </div>
      <div>
        <label>Barkod Sütunu *</label>
        <select id="bf-map-barcode">
          <option value="">— Seçin —</option>
          ${headers.map(h => `<option value="${h}" ${h === barcodeGuess ? 'selected' : ''}>${h}</option>`).join('')}
        </select>
      </div>
    </div>
  `;
  box.style.display = 'block';
}

function analyzeBarcodeFix() {
  if (currentRole !== 'admin' || !pendingBarcodeFixRows) return;
  const nameCol = document.getElementById('bf-map-name').value;
  const barcodeCol = document.getElementById('bf-map-barcode').value;
  if (!nameCol || !barcodeCol) { alert('Lütfen hem Ürün Adı hem de Barkod sütununu seçin.'); return; }

  barcodeFixPlans = [];
  const usedNewBarcodes = new Set();

  pendingBarcodeFixRows.forEach((row) => {
    const name = String(row[nameCol] || '').trim();
    const barcode = String(row[barcodeCol] || '').trim().toUpperCase();
    if (!name || !barcode) return;
    if (productsData[barcode]) return;
    if (usedNewBarcodes.has(barcode)) return;

    const normTarget = normalizeTr(name);
    let matchProduct = Object.values(productsData).find(p => p.code.startsWith('RYH-') && normalizeTr(p.name) === normTarget);

    if (!matchProduct) {
      const similar = findSimilarProducts(name, 1);
      if (similar.length > 0 && similar[0].score >= 0.8 && similar[0].product.code.startsWith('RYH-')) {
        matchProduct = similar[0].product;
      }
    }

    if (matchProduct) {
      usedNewBarcodes.add(barcode);
      barcodeFixPlans.push({ name, barcode, oldCode: matchProduct.code, matchProduct, include: true });
    }
  });

  renderBarcodeFixReview();
}

function renderBarcodeFixReview() {
  const box = document.getElementById('barcode-fix-review');
  if (!box || !barcodeFixPlans) return;

  if (barcodeFixPlans.length === 0) {
    box.innerHTML = `<p style="font-size:12px; color:var(--steel); margin-top:12px;">Eşleşme bulunamadı. Ürün adlarının dosyanızla sistemdekiyle örtüştüğünden ve barkodların sistemde henüz kayıtlı olmadığından emin olun.</p>`;
    box.style.display = 'block';
    return;
  }

  let html = `<div style="background:#F1F5F9; border:1px solid var(--steel-line); border-radius:6px; padding:14px; margin-top:12px;">`;
  html += `<p style="font-size:12px; font-weight:600; margin-bottom:8px;">🔗 ${barcodeFixPlans.length} ürün için eşleşme bulundu. Onaylamak istemediklerinizin işaretini kaldırın:</p>`;
  html += `<div style="max-height:280px; overflow-y:auto;">`;
  barcodeFixPlans.forEach((p, i) => {
    html += `
      <div style="display:flex; align-items:center; gap:8px; padding:5px 0; border-top:1px dashed var(--steel-line); font-size:11px;">
        <input type="checkbox" checked style="width:auto;" onchange="barcodeFixPlans[${i}].include=this.checked">
        <span style="flex:1;">${p.matchProduct.name} <span style="color:var(--steel); font-family:'IBM Plex Mono';">(${p.oldCode})</span> → <b>${p.barcode}</b></span>
      </div>
    `;
  });
  html += `</div>`;
  html += `<button class="btn btn-success" style="margin-top:12px;" onclick="applyBarcodeFix()">✅ Seçilenlere Barkod Ata</button>`;
  html += `</div>`;
  box.innerHTML = html;
  box.style.display = 'block';
}

async function applyBarcodeFix() {
  if (currentRole !== 'admin' || !barcodeFixPlans) return;
  const toApply = barcodeFixPlans.filter(p => p.include);
  if (toApply.length === 0) { alert('Hiçbir satır seçili değil.'); return; }
  if (!confirm(`${toApply.length} ürüne barkod atanacak (kodları değişecek). Onaylıyor musunuz?`)) return;

  const statusEl = document.getElementById('barcode-fix-status');
  statusEl.textContent = "Uygulanıyor, lütfen bekleyin... (bu birkaç saniye sürebilir)";

  let success = 0, failed = 0;
  for (const p of toApply) {
    try {
      if (productsData[p.barcode]) { failed++; continue; }

      const fullData = Object.assign({}, productsData[p.oldCode], { code: p.barcode });
      await db.child(p.barcode).set(fullData);
      await db.child(p.oldCode).remove();

      try {
        const imgSnap = await dbProductImages.child(p.oldCode).once('value');
        if (imgSnap.exists()) {
          await dbProductImages.child(p.barcode).set(imgSnap.val());
          await dbProductImages.child(p.oldCode).remove();
        }
      } catch (e) { /* fotoğraf yoksa sorun değil */ }

      dbBarcodeCache.child(p.barcode).set({ name: p.name, source: 'toplu-eslesme', savedAt: new Date().toISOString() });
      productsData[p.barcode] = fullData;
      delete productsData[p.oldCode];
      success++;
    } catch (err) {
      failed++;
    }
  }

  statusEl.innerHTML = `<span style="color:var(--success); font-weight:bold;">✅ ${success} ürüne barkod atandı.</span>${failed ? `<br><span style="color:var(--rust);">${failed} üründe hata oluştu.</span>` : ''}`;
  showToast(`${success} ürüne barkod atandı!`);

  pendingBarcodeFixRows = null;
  barcodeFixPlans = null;
  document.getElementById('barcode-fix-file').value = '';
  document.getElementById('barcode-fix-mapping').style.display = 'none';
  document.getElementById('barcode-fix-mapping').innerHTML = '';
  document.getElementById('barcode-fix-review').style.display = 'none';
  document.getElementById('barcode-fix-review').innerHTML = '';
  document.getElementById('barcode-fix-analyze-btn').style.display = 'none';
  renderGrid();
}

// ============================================================
// BARCODE SCANNER FONKSİYONLARI
// ============================================================


// ============================================================
// BARKOD YARDIMCILARI (kontrol basamağı, çift okuma doğrulaması, zaman aşımı, fotoğraftan tanıma)
// ============================================================

// EAN-8 / UPC-A / EAN-13 / GTIN-14 kontrol basamağı doğrulaması (yanlış okunan barkodları ayıklar)
function isValidGtinChecksum(code) {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  const d = code.split('').map(Number);
  const check = d.pop();
  let sum = 0;
  for (let i = d.length - 1, w = 3; i >= 0; i--, w = (w === 3 ? 1 : 3)) sum += d[i] * w;
  return ((10 - (sum % 10)) % 10) === check;
}

// Kameradan okunan değeri hemen kabul etmez: (1) EAN/UPC ise kontrol basamağı tutmalı,
// (2) aynı değer arka arkaya 2 kez okunmalı. Böylece yanlış/eksik okunan barkodlar aramaya gitmez.
function makeScanAcceptor(onAccept) {
  let last = '', count = 0, done = false;
  return function (decodedText, decodedResult) {
    if (done) return;
    const text = String(decodedText || '').trim();
    if (!text) return;
    const fmt = (decodedResult && decodedResult.result && decodedResult.result.format && decodedResult.result.format.formatName) || '';
    if (/^(EAN_13|EAN_8|UPC_A)$/.test(fmt) && !isValidGtinChecksum(text)) { last = ''; count = 0; return; }
    if (text === last) count++; else { last = text; count = 1; }
    if (count >= 2) { done = true; onAccept(text); }
  };
}

// Süresiz asılı kalan (ölü proxy vb.) istekleri keser
function fetchWithTimeout(url, opts, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms || 6000);
  return fetch(url, Object.assign({}, opts || {}, { signal: ctrl.signal })).finally(() => clearTimeout(t));
}

// Hiçbir veritabanında çıkmayan barkodlar için elle bakma bağlantıları
function barcodeWebSearchLinks(code) {
  const q = encodeURIComponent(code);
  return `<a href="https://www.google.com/search?q=${q}" target="_blank" rel="noopener">Google</a> / ` +
         `<a href="https://www.trendyol.com/sr?q=${q}" target="_blank" rel="noopener">Trendyol</a> / ` +
         `<a href="https://www.hepsiburada.com/ara?q=${q}" target="_blank" rel="noopener">Hepsiburada</a>`;
}

async function fileToResizedBase64(file, maxSide) {
  maxSide = maxSide || 1024;
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('Fotoğraf açılamadı.'));
      i.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.85).split(',')[1];
  } finally { URL.revokeObjectURL(url); }
}

// Ürün ambalajının fotoğrafından marka + ürün adını Gemini (görsel okuma) ile çıkarır.
// İnternet araması (Search) kullanmadığı için o özelliğin düşük kotasına takılmaz.
async function identifyProductFromPhoto(file) {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return { error: 'Google API anahtarı girilmemiş (sağ üstteki 🔑 API Key butonu).' };
  let b64;
  try { b64 = await fileToResizedBase64(file); } catch (e) { return { error: e.message || 'Fotoğraf okunamadı.' }; }
  const prompt = `Bu fotoğraf, Türkiye'de satılan bir hırdavat/nalbur/yapı malzemesi ürününün ambalajı veya etiketi.
Üzerinde YAZAN marka, ürün adı, model ve ölçü/miktar bilgisine bakarak ürünü tanımla.
Bulursan SADECE şu JSON'u döndür:
{"found":true,"name":"Marka + ürün adı + model/ölçü (kısa, Türkçe, satış etiketi gibi)","brand":"marka","barcode":"fotoğrafta barkodun altındaki rakamlar okunuyorsa yaz, yoksa boş bırak"}
Yazılar okunmuyorsa: {"found":false}
Görünmeyen hiçbir bilgiyi uydurma. JSON dışında hiçbir şey yazma.`;
  const models = await getGeminiCandidateModels(apiKey);
  let lastError = '';
  for (const model of models) {
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=` + encodeURIComponent(apiKey.trim());
    try {
      const resp = await fetchWithTimeout(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }, { inline_data: { mime_type: 'image/jpeg', data: b64 } }] }],
          generationConfig: { temperature: 0 }
        })
      }, 30000);
      const data = await resp.json().catch(() => null);
      if (!resp.ok || !data || data.error) {
        lastError += (lastError ? ' | ' : '') + model + ': ' + (((data && data.error && data.error.message) || ('HTTP ' + resp.status)).slice(0, 140));
        continue;
      }
      const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
      const text = parts.map(p => p.text || '').join('').trim();
      const m = text.match(/\{[\s\S]*\}/);
      if (m) {
        try {
          const j = JSON.parse(m[0]);
          if (j && j.found && j.name) return { title: String(j.name).trim(), brand: j.brand || null, barcode: String(j.barcode || '').replace(/[^0-9]/g, '') };
          return { error: 'Fotoğraftaki yazılardan ürün tanınamadı. Ürünün ön yüzünü, yazıların net göründüğü şekilde çekin.' };
        } catch (e) { /* JSON bozuk, aşağıda ham cevap */ }
      }
      return { error: 'Yapay zekanın cevabı anlaşılamadı: ' + (text || '(boş cevap)').slice(0, 160) };
    } catch (e) {
      lastError += (lastError ? ' | ' : '') + model + ': ' + (((e && e.message) || String(e)).slice(0, 140));
    }
  }
  return { error: 'Yapay zeka fotoğrafı okuyamadı: ' + lastError };
}

// Ürün Ekle ekranı: fotoğraftan isim doldur
async function lookupBarcodeFromPhoto(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  const statusEl = document.getElementById('f-barcode-lookup-status');
  const nameEl = document.getElementById('f-name');
  const lookupEl = document.getElementById('f-barcode-lookup');
  statusEl.textContent = 'Fotoğraf okunuyor... (yapay zeka ürünü tanıyor, birkaç saniye sürer)';
  const r = await identifyProductFromPhoto(file);
  if (r.title) {
    nameEl.value = r.title;
    if (typeof checkNameDuplicate === 'function') checkNameDuplicate();
    let extra = '';
    if (r.barcode && isValidGtinChecksum(r.barcode) && !lookupEl.value.trim()) {
      lookupEl.value = r.barcode;
      document.getElementById('f-code').value = r.barcode;
      extra = ` Fotoğraftaki barkod (${r.barcode}) da dolduruldu.`;
    }
    statusEl.innerHTML = `<span style="color:var(--success); font-weight:600;">📸 Fotoğraftan tanındı: "${r.title}"${r.brand ? ' — ' + r.brand : ''}.</span> <b>Lütfen adı kontrol edin</b>.${extra}`;
  } else {
    statusEl.innerHTML = `<span style="color:var(--rust);">📸 ${r.error}</span>`;
  }
}

// Malzeme Fişi ekranı: fotoğraftan isim doldur
async function lookupFisBarcodeFromPhoto(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  const statusEl = document.getElementById('fis-barcode-lookup-status');
  const lookupEl = document.getElementById('fis-barcode-lookup');
  statusEl.textContent = 'Fotoğraf okunuyor... (yapay zeka ürünü tanıyor, birkaç saniye sürer)';
  const r = await identifyProductFromPhoto(file);
  if (r.title) {
    let code = lookupEl.value.trim();
    if (!code && r.barcode && isValidGtinChecksum(r.barcode)) { code = r.barcode; lookupEl.value = code; }
    if (code) setFisPendingBarcode(code);
    document.getElementById('fis-product').value = r.title;
    checkFisProductMatch();
    statusEl.innerHTML = `<span style="color:var(--success); font-weight:600;">📸 Fotoğraftan tanındı: "${r.title}"${r.brand ? ' — ' + r.brand : ''}.</span> <b>Lütfen adı kontrol edin</b>, YENİ ÜRÜN bilgilerini doldurup fişe ekleyin.${code ? ` Barkod (${code}) ürün kodu olarak kullanılacak.` : ''}`;
  } else {
    statusEl.innerHTML = `<span style="color:var(--rust);">📸 ${r.error}</span>`;
  }
}


// ============================================================
// KOTASIZ İNTERNET ARAMASI: arama motoru sayfasını CORS proxy ile okuyup sonuç başlıklarından
// ürün adı çıkarır (elle Google'da aratmanın otomatiği). Gemini Search kotasına bağlı DEĞİL.
// ============================================================
async function fetchViaProxies(url, perTryMs, deadline) {
  const attempts = [
    { u: `https://api.codetabs.com/v1/proxy/?quest=${encodeURIComponent(url)}` },
    { u: `https://corsproxy.io/?url=${encodeURIComponent(url)}` },
    { u: `https://api.allorigins.win/get?url=${encodeURIComponent(url)}`, wrap: true },
    { u: `https://thingproxy.freeboard.io/fetch/${url}` }
  ];
  for (const a of attempts) {
    if (Date.now() > deadline) return null;
    try {
      const resp = await fetchWithTimeout(a.u, {}, perTryMs || 6000);
      if (!resp.ok) continue;
      let text;
      if (a.wrap) { const j = await resp.json(); text = (j && j.contents) || ''; }
      else text = await resp.text();
      if (text && text.length > 500) return text;
    } catch (e) { /* sıradaki proxy */ }
  }
  return null;
}

function cleanProductTitle(t) {
  let s = String(t || '').replace(/\s+/g, ' ').trim();
  s = s.replace(/\s*[-–—|·»]\s*(Trendyol|Hepsiburada|n11|Amazon|Çiçeksepeti|Akakçe|Cimri|Epey|Google|Bing|Barkod|Barcode)[^]*$/i, '');
  s = s.replace(/\s*[-–—|,]?\s*(Fiyatı|Fiyatları|Fiyat|Satın Al|Online|Sipariş|Özellikleri|Yorumları|İncele|Modelleri)\b[^]*$/i, '');
  s = s.replace(/\s*[-–—|]\s*$/, '').trim();
  return s.slice(0, 120);
}

function parseSearchResults(html, engine) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const out = [];
  if (engine === 'ddg') {
    doc.querySelectorAll('.result, .web-result').forEach(r => {
      const a = r.querySelector('a.result__a');
      const sn = r.querySelector('.result__snippet');
      if (a) out.push({ title: a.textContent || '', snippet: sn ? sn.textContent : '' });
    });
  } else {
    doc.querySelectorAll('li.b_algo').forEach(r => {
      const h = r.querySelector('h2');
      const sn = r.querySelector('.b_caption p, .b_lineclamp2, .b_lineclamp3, .b_algoSlug');
      if (h) out.push({ title: h.textContent || '', snippet: sn ? sn.textContent : '' });
    });
  }
  return out;
}

// Sadece başlığında/özetinde barkod numarası GEÇEN sonuçlar kabul edilir (alakasız sonuçlar elenir).
async function fetchBarcodeNameViaWebSearch(code) {
  const deadline = Date.now() + 22000;
  const engines = [
    { id: 'ddg', url: `https://html.duckduckgo.com/html/?q=${encodeURIComponent(code)}` },
    { id: 'bing', url: `https://www.bing.com/search?q=${encodeURIComponent(code)}&setlang=tr&cc=TR` }
  ];
  for (const eng of engines) {
    if (Date.now() > deadline) break;
    const html = await fetchViaProxies(eng.url, 6000, deadline);
    if (!html) continue;
    let results = [];
    try { results = parseSearchResults(html, eng.id); } catch (e) { continue; }
    const seen = new Set();
    const candidates = [];
    for (const r of results) {
      if (!(r.title + ' ' + r.snippet).includes(code)) continue;
      const t = cleanProductTitle(r.title.replace(code, '').replace(/\s+/g, ' '));
      if (t.length < 6) continue;
      const key = t.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push(t);
      if (candidates.length >= 4) break;
    }
    if (candidates.length) return { title: candidates[0], candidates, source: eng.id };
  }
  return null;
}

function pickBarcodeCandidate(i) {
  const c = (window._barcodeCandidates || [])[i];
  if (!c) return;
  const nameEl = document.getElementById('f-name');
  if (nameEl) { nameEl.value = c; if (typeof checkNameDuplicate === 'function') checkNameDuplicate(); }
}

let barcodeLookupScanner = null;

function openBarcodeLookupScanner() {
  document.getElementById('barcode-lookup-modal').style.display = 'flex';
  if (barcodeLookupScanner) return;
  barcodeLookupScanner = new Html5Qrcode("barcode-lookup-reader");
  barcodeLookupScanner.start(
    { facingMode: "environment" },
    {
      fps: 10,
      qrbox: { width: 260, height: 150 },
      formatsToSupport: [
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.UPC_E,
        Html5QrcodeSupportedFormats.CODE_128
      ]
    },
    makeScanAcceptor((decodedText) => {
      document.getElementById('f-barcode-lookup').value = decodedText;
      closeBarcodeLookupScanner();
      lookupBarcode();
    }),
    () => {}
  ).catch((err) => {
    document.getElementById('f-barcode-lookup-status').innerHTML =
      `<span style="color:var(--rust);">Kamera açılamadı: ${err}</span>`;
  });
}

function closeBarcodeLookupScanner() {
  document.getElementById('barcode-lookup-modal').style.display = 'none';
  if (barcodeLookupScanner) {
    barcodeLookupScanner.stop().then(() => barcodeLookupScanner.clear()).catch(() => {});
    barcodeLookupScanner = null;
  }
}

let fisBarcodeScanner = null;

let _barcodeScanTarget = 'fis';
function openFisBarcodeScanner(target) {
  _barcodeScanTarget = target || 'fis';
  document.getElementById('fis-barcode-modal').style.display = 'flex';
  if (fisBarcodeScanner) return;
  fisBarcodeScanner = new Html5Qrcode("fis-barcode-reader");
  fisBarcodeScanner.start(
    { facingMode: "environment" },
    {
      fps: 10,
      qrbox: { width: 260, height: 150 },
      formatsToSupport: [
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.UPC_E,
        Html5QrcodeSupportedFormats.CODE_128
      ]
    },
    makeScanAcceptor((decodedText) => {
      closeFisBarcodeScanner();
      if (_barcodeScanTarget === 're-add') {
        document.getElementById('re-add-barcode').value = decodedText;
        document.getElementById('re-add-barcode-pending').value = decodedText;
      } else {
        document.getElementById('fis-barcode-lookup').value = decodedText;
        lookupFisBarcode();
      }
    }),
    () => {}
  ).catch((err) => {
    document.getElementById('fis-barcode-lookup-status').innerHTML =
      `<span style="color:var(--rust);">Kamera açılamadı: ${err}</span>`;
  });
}

function closeFisBarcodeScanner() {
  document.getElementById('fis-barcode-modal').style.display = 'none';
  if (fisBarcodeScanner) {
    fisBarcodeScanner.stop().then(() => fisBarcodeScanner.clear()).catch(() => {});
    fisBarcodeScanner = null;
  }
}

function setFisPendingBarcode(code) {
  const hidden = document.getElementById('fis-barcode-pending-code');
  const visible = document.getElementById('fis-new-barcode');
  if (hidden) hidden.value = code || '';
  if (visible) visible.value = code || '';
}

// UPCItemDB'nin trial endpoint'i sadece 8/12/13/14 haneli sayısal GTIN kabul ediyor;
// format uymazsa (boşluk, tire, harf, eksik/fazla hane vb.) dış servis HTTP 400 ile
// reddediyor. Bunu göndermeden önce yakalayıp kullanıcıyı boşuna bekletmemek için.
function sanitizeBarcodeForLookup(code) {
  return (code || '').replace(/[^0-9]/g, '');
}
function isLikelyGtin(code) {
  return /^\d{8}$|^\d{12,14}$/.test(code);
}

// Açık, ücretsiz ve dünya genelinde (Türkiye dahil) barkod kapsaması daha geniş olan
// Open Food Facts veritabanı — UPCItemDB'nin bulamadığı/400 döndürdüğü barkodlar için
// ikinci bir kaynak olarak deniyoruz.
async function fetchOpenFoodFacts(code) {
  // Aynı ailenin üç ücretsiz veritabanı: gıda, genel ürünler, kozmetik
  const hosts = ['world.openfoodfacts.org', 'world.openproductsfacts.org', 'world.openbeautyfacts.org'];
  for (const host of hosts) {
    try {
      const resp = await fetchWithTimeout(`https://${host}/api/v2/product/${encodeURIComponent(code)}.json`, {}, 6000);
      if (!resp.ok) continue;
      const data = await resp.json();
      if (data && data.status === 1 && data.product) {
        const title = data.product.product_name_tr || data.product.product_name || data.product.generic_name || null;
        if (title) return { title, brand: data.product.brands || null };
      }
    } catch (e) { /* bu kaynak yanıt vermediyse sıradakine geç */ }
  }
  return null;
}

// Hiçbir veritabanında yoksa: Gemini'ye internette (Trendyol, Hepsiburada, üretici siteleri vb.) aratır.
// Google'dan, bu API anahtarının kullanabildiği güncel Gemini "flash" modellerini öğrenir (en yeni önce).
// Model adlarını koda sabitlemek, Google eski modelleri kapatınca aramanın bozulmasına yol açıyordu.
let _geminiModelCache = null;
async function getGeminiCandidateModels(apiKey) {
  if (_geminiModelCache && _geminiModelCache.length) return _geminiModelCache;
  const fallback = ['gemini-3.5-flash', 'gemini-3.5-flash-lite'];   // liste alınamazsa: sitenin zaten kullandığı model dahil
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=' + encodeURIComponent(apiKey.trim()));
    if (!r.ok) return fallback;
    const j = await r.json();
    const ver = (n) => { const m = n.match(/gemini-(\d+(?:\.\d+)?)/); return m ? parseFloat(m[1]) : 0; };
    const names = (j.models || [])
      .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map(m => String(m.name || '').replace(/^models\//, ''))
      .filter(n => /^gemini-\d/.test(n) && n.includes('flash') && !/(image|tts|live|audio|embed|robotics|computer|vision|exp|preview|latest|thinking)/.test(n));
    // Önce lite olmayanlar, sürümü büyük olan önce; sonra lite'lar
    const rank = (n) => ver(n) * 10 - (n.includes('lite') ? 5 : 0);
    names.sort((a, b) => rank(b) - rank(a));
    const picked = names.slice(0, 5);
    if (!picked.includes('gemini-3.5-flash-lite')) picked.push('gemini-3.5-flash-lite');   // sitenin diğer özelliklerinde çalışan model
    if (picked.length) { _geminiModelCache = picked; return picked; }
  } catch (e) { console.warn('Gemini model listesi alınamadı:', e); }
  return fallback;
}

async function fetchBarcodeNameViaGemini(code) {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return { error: 'Google API anahtarı girilmemiş (sağ üstteki 🔑 API Key butonu).' };
  const prompt = `Türkiye'de satılan bir ürünün barkod numarası: ${code}
İnternette "${code}" barkod numarasını ara (Trendyol, Hepsiburada, n11, üretici ve satıcı/toptancı siteleri dahil) ve bu BARKODA ait ürünü bul.
Barkod numarasının geçtiği bir sayfada ürün adı yazıyorsa o ürünü kullan.
Bulursan SADECE şu JSON'u döndür:
{"found":true,"name":"Marka + ürün adı + model/ölçü (kısa, Türkçe, satış etiketi gibi)","brand":"marka"}
Bulamazsan: {"found":false}
Uydurma, tahmin etme. JSON dışında hiçbir şey yazma.`;
  const models = await getGeminiCandidateModels(apiKey);
  let lastError = '';
  for (const model of models) {
    const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=` + encodeURIComponent(apiKey.trim());
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 30000);
      let resp;
      try {
        resp = await fetch(apiUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], tools: [{ google_search: {} }] }),
          signal: ctrl.signal
        });
      } finally { clearTimeout(timer); }
      const data = resp ? await resp.json().catch(() => null) : null;
      if (!resp || !resp.ok || !data || data.error) {
        lastError += (lastError ? ' | ' : '') + model + ': ' + (((data && data.error && data.error.message) || ('HTTP ' + (resp ? resp.status : 'yanıt yok'))).slice(0, 140));
        console.warn('Gemini barkod araması (' + model + '):', lastError);
        continue;   // sıradaki modeli dene
      }
      const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
      const text = parts.map(p => p.text || '').join('').trim();
      const m = text.match(/\{[\s\S]*\}/);
      if (m) {
        try {
          const j = JSON.parse(m[0]);
          if (j && j.found && j.name) return { title: String(j.name).trim(), brand: j.brand || null };
          return { error: 'Yapay zeka internette bu barkodla eşleşen bir ürün bulamadı.' };
        } catch (e) { /* JSON bozuksa aşağıda ham cevabı göster */ }
      }
      console.warn('Gemini barkod cevabı anlaşılamadı:', text);
      return { error: 'Yapay zekanın cevabı anlaşılamadı: ' + (text || '(boş cevap)').slice(0, 160) };
    } catch (e) {
      lastError += (lastError ? ' | ' : '') + model + ': ' + (((e && e.message) || String(e)).slice(0, 140));
      console.warn('Gemini barkod araması hatası (' + model + '):', e);
    }
  }
  _geminiModelCache = null;
  if (/quota|exceeded|resource_exhausted|429/i.test(lastError)) {
    return { error: 'Google, internette arama (Search) için kullanım kotanızı dolu gösteriyor. Ücretsiz anahtarlarda bu özelliğin günlük hakkı çok düşük. Yarın tekrar deneyin ya da aistudio.google.com üzerinden projenizde faturalandırmayı açın (ücretsiz kotayı aşmadıkça ücret çıkmaz). Ürün adını elle girip kaydederseniz bu barkod hafızaya alınır. [Teknik: ' + lastError.slice(0, 200) + ']' };
  }
  return { error: 'Yapay zeka araması çalışmadı: ' + lastError };
}

async function fetchUpcItemDb(code) {
  const directUrl = `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(code)}`;
  const attempts = [
    { url: directUrl },
    { url: `https://api.codetabs.com/v1/proxy/?quest=${encodeURIComponent(directUrl)}` },
    { url: `https://api.allorigins.win/get?url=${encodeURIComponent(directUrl)}`, wrapper: 'allorigins' },
    { url: `https://corsproxy.io/?url=${encodeURIComponent(directUrl)}` },
    { url: `https://thingproxy.freeboard.io/fetch/${directUrl}` }
  ];

  let lastErr = null;
  for (const attempt of attempts) {
    try {
      const resp = await fetchWithTimeout(attempt.url, {}, 6000);
      if (attempt.wrapper === 'allorigins') {
        const wrapperData = await resp.json();
        const httpCode = wrapperData && wrapperData.status ? wrapperData.status.http_code : resp.status;
        const bodyText = wrapperData && wrapperData.contents != null ? wrapperData.contents : '';
        return {
          ok: httpCode >= 200 && httpCode < 300,
          status: httpCode,
          json: async () => JSON.parse(bodyText),
          text: async () => bodyText
        };
      }
      return resp;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Tüm bağlantı yolları başarısız oldu.');
}

// Malzeme Fişi barkod aramasında diğer kaynaklar sonuç vermezse (401/400/bulunamadı vb.) yapay zeka internette arar
async function tryFisGeminiFallback(code, statusEl) {
  statusEl.textContent = "Aranıyor... (internet arama motorları)";
  try {
    const web = await fetchBarcodeNameViaWebSearch(sanitizeBarcodeForLookup(code) || code);
    if (web && web.title) {
      setFisPendingBarcode(code);
      document.getElementById('fis-product').value = web.title;
      checkFisProductMatch();
      statusEl.innerHTML = `<span style="color:var(--success); font-weight:600;">🌐 İnternet aramasında bulundu: "${web.title.replace(/</g, '&lt;')}".</span> <b>Lütfen adı kontrol edin</b>, YENİ ÜRÜN bilgilerini doldurup fişe ekleyin. Barkod (${code}) ürün kodu olarak kullanılacak.`;
      return true;
    }
  } catch (e) { console.warn('Web araması hatası:', e); }
  if (!getGeminiApiKey()) return false;
  statusEl.textContent = "Aranıyor... (yapay zeka internette arıyor, birkaç saniye sürebilir)";
  const ai = await fetchBarcodeNameViaGemini(sanitizeBarcodeForLookup(code) || code);
  if (ai && ai.title) {
    setFisPendingBarcode(code);
    document.getElementById('fis-product').value = ai.title;
    checkFisProductMatch();
    statusEl.innerHTML = `<span style="color:var(--success); font-weight:600;">🤖 İnternet aramasıyla bulundu: "${ai.title}"${ai.brand ? ' — ' + ai.brand : ''}.</span> <b>Lütfen adı kontrol edin</b>, YENİ ÜRÜN bilgilerini doldurup fişe ekleyin. Barkod (${code}) ürün kodu olarak kullanılacak.`;
    return true;
  }
  return false;
}

async function lookupFisBarcode() {
  const code = document.getElementById('fis-barcode-lookup').value.trim();
  const statusEl = document.getElementById('fis-barcode-lookup-status');
  if (!code) { statusEl.innerHTML = '<span style="color:var(--rust);">Önce bir barkod numarası girin ya da okutun.</span>'; return; }

  statusEl.textContent = "Aranıyor...";
  setFisPendingBarcode('');

  const __foundP = (typeof fisFindProductByBarcode === 'function') ? fisFindProductByBarcode(code) : productsData[code];
  if (__foundP) {
    const p = __foundP;
    document.getElementById('fis-product').value = `${p.code} - ${p.name}`;
    checkFisProductMatch();
    statusEl.innerHTML = `<span style="color:var(--success); font-weight:600;">✅ Bu barkod sistemde kayıtlı: "${p.name}" (stok: ${p.qty ?? 0}).</span> Malzeme alanına otomatik seçildi, miktar/fiyat girip fişe ekleyin.`;
    return;
  }

  try {
    const cacheSnap = await dbBarcodeCache.child(code).once('value');
    const cached = cacheSnap.val();
    if (cached && cached.name) {
      document.getElementById('fis-product').value = cached.name;
      checkFisProductMatch();
      setFisPendingBarcode(code);
      statusEl.innerHTML = `<span style="color:var(--success); font-weight:600;">✅ Kendi hafızamızdan tanındı: "${cached.name}"</span> (dış sorgu hakkı harcanmadı). Sistemde henüz kayıtlı değil — YENİ ÜRÜN bilgilerini doldurup fişe ekleyin, barkod (${code}) ürün kodu olarak kullanılacak.`;
      return;
    }
  } catch (e) { /* sessizce dış API'ye geç */ }

  const numericCode = sanitizeBarcodeForLookup(code);

  // Open Food Facts, dünya genelinde (Türkiye dahil) daha geniş barkod kapsaması
  // sunuyor ve format konusunda UPCItemDB kadar katı değil — önce onu deniyoruz.
  if (numericCode) {
    const off = await fetchOpenFoodFacts(numericCode);
    if (off && off.title) {
      setFisPendingBarcode(code);
      document.getElementById('fis-product').value = off.title;
      checkFisProductMatch();
      dbBarcodeCache.child(code).set({ name: off.title, source: 'openfoodfacts', savedAt: new Date().toISOString() });
      statusEl.innerHTML = `<span style="color:var(--success); font-weight:600;">✅ Dış veritabanında bulundu: "${off.title}"${off.brand ? ' — ' + off.brand : ''}.</span> YENİ ÜRÜN bilgilerini kontrol edip fişe ekleyin. Barkod (${code}) ürün kodu olarak kullanılacak.`;
      return;
    }
  }

  // UPCItemDB'nin trial endpoint'i sadece standart 8/12/13/14 haneli GTIN kabul
  // ediyor; format uymuyorsa (harf, eksik/fazla hane, boşluk vb.) HTTP 400 döndürüyor.
  // Böyle bir barkodu göndermek zaten başarısız olacağından, boşuna denemiyoruz.
  if (!isLikelyGtin(numericCode)) {
    if (await tryFisGeminiFallback(code, statusEl)) return;
    setFisPendingBarcode(code);
    checkFisProductMatch();
    statusEl.innerHTML = `<span style="color:var(--steel);">Bu barkod ("${code}") standart bir ürün barkodu (8/12/13/14 haneli) formatında görünmüyor, dış veritabanlarında aranamadı. Malzeme adını elle girip fişe ekleyin — barkod yine de ürün kodu olarak kaydedilecek, bir dahaki sefere otomatik tanınacak.</span>`;
    return;
  }

  try {
    const resp = await fetchUpcItemDb(numericCode);

    if (resp.status === 429) {
      setFisPendingBarcode(code);
      checkFisProductMatch();
      statusEl.innerHTML = `<span style="color:var(--rust); font-weight:600;">⏳ Bugünkü ücretsiz dış sorgu hakkı dolmuş.</span> Malzeme adını elle girin — barkod (${code}) yine de ürün kodu olarak kaydedilecek.`;
      return;
    }
    if (!resp.ok) {
      if (await tryFisGeminiFallback(code, statusEl)) return;
      setFisPendingBarcode(code);
      checkFisProductMatch();
      const reason = resp.status === 400
        ? 'Dış veritabanı bu barkodu geçersiz/tanınmayan formatta buldu (muhtemelen yerel/özel bir barkod).'
        : `Dış servis hata döndürdü (HTTP ${resp.status}).`;
      statusEl.innerHTML = `<span style="color:var(--rust); font-weight:600;">⚠️ ${reason}</span> Malzeme adını elle girin, barkod (${code}) yine de kaydedilecek.`;
      return;
    }

    const data = await resp.json();
    if (data && data.items && data.items.length > 0) {
      const item = data.items[0];
      setFisPendingBarcode(code);
      if (item.title) {
        document.getElementById('fis-product').value = item.title;
        checkFisProductMatch();
        dbBarcodeCache.child(code).set({ name: item.title, source: 'upcitemdb', savedAt: new Date().toISOString() });
      } else {
        checkFisProductMatch();
      }
      statusEl.innerHTML = `<span style="color:var(--success); font-weight:600;">✅ Dış veritabanında bulundu: "${item.title || '-'}"${item.brand ? ' — ' + item.brand : ''}.</span> YENİ ÜRÜN bilgilerini kontrol edip fişe ekleyin. Barkod (${code}) ürün kodu olarak kullanılacak.`;
    } else {
      if (await tryFisGeminiFallback(code, statusEl)) return;
      setFisPendingBarcode(code);
      checkFisProductMatch();
      statusEl.innerHTML = `<span style="color:var(--steel);">Bu barkod hiçbir yerde bulunamadı. <b>📸 Fotoğraftan Bul</b> ile deneyin ya da bakın: ${barcodeWebSearchLinks(code)}. Malzeme adını elle girip fişe ekleyin — barkod (${code}) yine de ürün kodu olarak kaydedilecek, bir dahaki sefere otomatik tanınacak.</span>`;
    }
  } catch (err) {
    if (await tryFisGeminiFallback(code, statusEl)) return;
    setFisPendingBarcode(code);
    checkFisProductMatch();
    statusEl.innerHTML = `<span style="color:var(--rust);">Dış arama yapılamadı: <b>${err.message || err}</b> (internet bağlantınızı kontrol edin — 5 farklı bağlantı yolu da denendi). Malzeme adını elle girip devam edebilirsiniz, barkod (${code}) yine de kaydedilecek.</span>`;
  }
}

let _barcodeLookupSeq = 0;
async function lookupBarcode(opts) {
  opts = opts || {};
  const lookupEl = document.getElementById('f-barcode-lookup');
  const nameEl = document.getElementById('f-name');
  const statusEl = document.getElementById('f-barcode-lookup-status');
  const code = (opts.code || lookupEl.value || '').trim();
  if (!code) { statusEl.innerHTML = '<span style="color:var(--rust);">Önce bir barkod numarası girin ya da okutun.</span>'; return; }

  const mySeq = ++_barcodeLookupSeq;            // eski/geç gelen cevaplar yenisini ezmesin
  const stale = () => mySeq !== _barcodeLookupSeq;
  lookupEl.value = code;
  document.getElementById('f-code').value = code;
  statusEl.textContent = "Aranıyor...";

  const setName = (n) => {
    if (opts.onlyIfEmpty && nameEl.value.trim()) return;   // elle yazılmış ismi ezme
    nameEl.value = n;
    if (typeof checkNameDuplicate === 'function') checkNameDuplicate();
  };
  const ok = (html) => { statusEl.innerHTML = `<span style="color:var(--success); font-weight:600;">${html}`; };

  // 0) Bu barkod sistemde zaten kayıtlı mı?
  const existing = productsData[code] || productsData[code.toUpperCase()] ||
    Object.values(productsData).find(p => p && p.barcode && String(p.barcode) === code);
  if (existing) {
    statusEl.innerHTML = `<span style="color:var(--rust); font-weight:600;">⚠️ Bu barkod sistemde zaten kayıtlı: "${existing.name}" (stok: ${existing.qty ?? 0} ${existing.unit || ''}).</span> Yeni ürün olarak eklenemez — stok eklemek için <b>Malzeme Fişi</b> veya <b>Stok</b> bölümünü kullanın.`;
    return;
  }

  // 1) Kendi hafızamız (daha önce kaydedilen / bulunan barkodlar)
  try {
    const cached = (await dbBarcodeCache.child(code).once('value')).val();
    if (stale()) return;
    if (cached && cached.name) {
      setName(cached.name);
      ok(`✅ Kendi hafızamızdan bulundu: "${cached.name}"</span> Kontrol edip diğer alanları doldurun.`);
      return;
    }
  } catch (e) { /* sessizce devam */ }

  const numericCode = sanitizeBarcodeForLookup(code);

  // 2) Open Food / Products / Beauty Facts
  if (numericCode) {
    statusEl.textContent = "Aranıyor... (ürün veritabanları)";
    const off = await fetchOpenFoodFacts(numericCode);
    if (stale()) return;
    if (off && off.title) {
      setName(off.title);
      dbBarcodeCache.child(code).set({ name: off.title, source: 'openfacts', savedAt: new Date().toISOString() });
      ok(`✅ Bulundu: "${off.title}"${off.brand ? ' — ' + off.brand : ''}.</span> Kontrol edip fiyat/miktar/kategori girin.`);
      return;
    }
  }

  // 3) UPCItemDB (sadece standart 8/12/13/14 haneli barkodlar)
  if (isLikelyGtin(numericCode)) {
    statusEl.textContent = "Aranıyor... (UPC veritabanı)";
    try {
      const resp = await fetchUpcItemDb(numericCode);
      if (stale()) return;
      if (resp.ok) {
        const data = await resp.json();
        const item = data && data.items && data.items[0];
        if (item && item.title) {
          setName(item.title);
          dbBarcodeCache.child(code).set({ name: item.title, source: 'upcitemdb', savedAt: new Date().toISOString() });
          ok(`✅ Bulundu: "${item.title}"${item.brand ? ' — ' + item.brand : ''}.</span> Kontrol edip fiyat/miktar/kategori girin.`);
          return;
        }
      }
    } catch (e) { /* internet/servis sorunu: AI aramasına geç */ }
  }

  // 3.5) Kotasız internet araması (arama motoru sonuç başlıkları)
  statusEl.textContent = "Aranıyor... (internet arama motorları)";
  try {
    const web = await fetchBarcodeNameViaWebSearch(numericCode || code);
    if (stale()) return;
    if (web && web.title) {
      setName(web.title);
      window._barcodeCandidates = web.candidates;
      const alts = web.candidates.slice(1).map((c, i) => `<a href="#" onclick="pickBarcodeCandidate(${i + 1}); return false;">${c.replace(/</g, '&lt;')}</a>`).join(' · ');
      ok(`🌐 İnternet aramasında bulundu: "${web.title.replace(/</g, '&lt;')}"</span> <b>Lütfen adı kontrol edin</b>, kaydettiğinizde bu barkod hafızaya alınır.${alts ? `<br><span style="color:var(--steel);">Diğer sonuçlar (tıklayıp seçin): ${alts}</span>` : ''}`);
      return;
    }
  } catch (e) { console.warn('Web araması hatası:', e); }

  let aiNote = getGeminiApiKey() ? '' : 'Google API anahtarı girilmediği için yapay zeka araması yapılamadı (sağ üstteki 🔑 API Key butonu).';
  // 4) Son çare: Gemini internette aratır (Türkiye'deki yerel ürünler için en etkili yol)
  if (getGeminiApiKey()) {
    statusEl.textContent = "Aranıyor... (yapay zeka internette arıyor, birkaç saniye sürebilir)";
    var ai = await fetchBarcodeNameViaGemini(numericCode || code);
    if (stale()) return;
    if (ai && ai.error) aiNote = ai.error;
    if (ai && ai.title) {
      setName(ai.title);
      ok(`🤖 İnternet aramasıyla bulundu: "${ai.title}"${ai.brand ? ' — ' + ai.brand : ''}.</span> <b>Lütfen adı kontrol edin</b>, kaydettiğinizde bu barkod hafızaya alınır.`);
      return;
    }
  }

  const csNote = (numericCode === code && /^\d{8}$|^\d{12,14}$/.test(code) && !isValidGtinChecksum(code))
    ? '<br><span style="color:var(--rust); font-weight:600;">⚠️ Bu barkodun kontrol basamağı tutmuyor — yanlış okunmuş veya yanlış yazılmış olabilir, tekrar okutun.</span>' : '';
  statusEl.innerHTML = `<span style="color:var(--steel);">Bu barkod (${code}) hiçbir kaynakta bulunamadı.</span>${csNote}${aiNote ? `<br><span style="color:var(--rust);">🤖 ${aiNote}</span>` : ''}<br><span style="color:var(--steel);">📸 <b>Fotoğraftan Bul</b> butonuyla ürünün ön yüzünü çektirin ya da kendiniz bakın: ${barcodeWebSearchLinks(code)}.</span><br><span style="color:var(--steel);">Barkod numarası dolduruldu — <b>ürün adını bir kez elle girip kaydedin, bir dahaki sefere bu barkod otomatik tanınacak.</b></span>`;
}

// OTOMATİK BARKOD ARAMA
function setupAutoBarcodeLookup(inputId, lookupFn) {
  const el = document.getElementById(inputId);
  if (!el) return;
  let debounceTimer = null;
  let lastAutoLookupValue = '';

  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      clearTimeout(debounceTimer);
      const val = el.value.trim();
      if (val && val !== lastAutoLookupValue) {
        lastAutoLookupValue = val;
        lookupFn();
      }
    }
  });

  el.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    const val = el.value.trim();
    if (val.length >= 8) {
      debounceTimer = setTimeout(() => {
        const current = el.value.trim();
        if (current && current === val && current !== lastAutoLookupValue) {
          lastAutoLookupValue = current;
          lookupFn();
        }
      }, 500);
    }
  });
}

setupAutoBarcodeLookup('f-barcode-lookup', lookupBarcode);
// "Ürün Kodu / Barkod" alanına doğrudan barkod okutulunca da isim otomatik gelsin (sadece 8-14 haneli sayısal barkodlar)
setupAutoBarcodeLookup('f-code', () => {
  const v = document.getElementById('f-code').value.trim();
  if (/^\d{8,14}$/.test(v)) lookupBarcode({ code: v, onlyIfEmpty: true });
});
setupAutoBarcodeLookup('fis-barcode-lookup', lookupFisBarcode);

// ============================================================
// ÜRÜN İŞLEMLERİ (CRUD)
// ============================================================

function addProduct() {
  if(currentRole !== 'admin') return;
  const name = document.getElementById('f-name').value.trim();
  const qty = parseFloat(document.getElementById('f-qty').value) || 0;
  const price = parseFloat(document.getElementById('f-price').value) || 0;
  const unit = document.getElementById('f-unit').value;
  let code = document.getElementById('f-code').value.trim().toUpperCase();
  const category = document.getElementById('f-category').value;
  const brand = document.getElementById('f-brand').value;
  const costPriceRaw = document.getElementById('f-cost-price').value;
  const costPrice = costPriceRaw === '' ? null : Math.max(0, parseFloat(costPriceRaw) || 0);
  const vat = parseFloat(document.getElementById('f-vat').value) || 0;
  const targetProfit = document.getElementById('f-profit').value === '' ? null : parseFloat(document.getElementById('f-profit').value) || 0;
  
  if(!name) { alert("Lütfen ürün adını giriniz."); return; }
  const fxErr = window.fxValidate ? fxValidate('f') : '';
  if (fxErr) { alert(fxErr); return; }
  const fxF = window.fxFields ? fxFields('f', costPrice) : {};
  if(!code) code = "RYH-" + Math.floor(100000 + Math.random() * 900000);

  db.child(code).once('value', snapshot => {
    if(snapshot.exists()) {
      alert(`HATA: '${code}' barkod numarası zaten başka bir üründe kullanılıyor!`);
    } else {
      db.child(code).set({ name, qty, price, unit, category, brand: brand || null, costPrice, vat, targetProfit, code, lastPriceUpdate: new Date().toISOString(), lastUpdatedBy: getActorLabel(), ...fxF }, (error) => {
        if(!error) {
          if(qty > 0) logMovement(code, name, qty, 'YENİ ÜRÜN GİRİŞİ');
          if (!code.startsWith('RYH-')) {
            dbBarcodeCache.child(code).set({ name, source: 'manuel', savedAt: new Date().toISOString() });
          }
          dbNotifications.push({
            text: `Yeni Ürün Eklendi: ${name} (${qty} ${unit}) - Kategori: ${category}`,
            time: new Date().toLocaleTimeString('tr-TR', {hour:'2-digit', minute:'2-digit'}),
            by: getActorLabel()
          });
          showToast("Ürün eklendi ve bildirim gönderildi!");
          document.getElementById('f-name').value = ''; 
          document.getElementById('f-qty').value = ''; 
          document.getElementById('f-price').value = ''; 
          document.getElementById('f-code').value = '';
          document.getElementById('f-vat').value = '';
          document.getElementById('f-profit').value = '';
          document.getElementById('f-suggested-price').value = '';
          document.getElementById('f-barcode-lookup').value = '';
          document.getElementById('f-barcode-lookup-status').innerHTML = '';
          document.getElementById('f-cost-price').value = '';
          if (window.fxResetForm) fxResetForm('f');
          document.getElementById('f-cost-calc').innerHTML = '';
          document.getElementById('f-cost-calc').classList.remove('active');
          document.getElementById('f-name-duplicate-warning').innerHTML = '';
          document.getElementById('f-name-duplicate-warning').style.display = 'none';
        } else {
          alert("Kaydedilemedi: " + error.message);
        }
      });
    }
  });
}

function updateQty(code, change) {
  if (currentRole !== 'admin' && currentRole !== 'staff') return;
  const now = Date.now();
  if (actionCooldowns[code] && now - actionCooldowns[code] < 500) return;
  actionCooldowns[code] = now;

  const p = productsData[code];
  const tx = adjustStockTx(code, change, { strict: true });
  const warn = (s) => alert('⚠️ Stok 0\'ın altına düşemez — işlem iptal edildi.' + (p ? '\n\n' + p.name : '') + '\nMevcut: ' + s.available + ', düşülmek istenen: ' + Math.abs(change));
  if (tx.aborted) { warn(tx); return; }
  tx.done.then((s) => {
    if (s.error) { alert("Hata: " + (s.error.message || s.error)); return; }
    if (s.aborted) { warn(s); return; }
    if (s.committed && s.applied && p) logMovement(code, p.name, s.applied, change > 0 ? 'STOK EKLENDİ' : 'STOK DÜŞÜLDÜ');
  });
}

function updatePrice(code) {
  if (currentRole !== 'admin') return;
  const p = productsData[code];
  if (!p) return;
  const newPrice = prompt(`${p.name} için yeni fiyatı giriniz (₺):`, p.price);
  if (newPrice === null) return;
  const parsed = parseFloat(newPrice);
  if (!isNaN(parsed) && parsed >= 0) {
    const oldPrice = p.price;
    db.child(code).update({ price: parsed, lastPriceUpdate: new Date().toISOString(), lastUpdatedBy: getActorLabel() }, (err) => {
      if (!err) {
        showToast("Fiyat güncellendi!");
        logProductChange(code, p.name, [{ f: 'price', from: oldPrice, to: parsed }]);
      }
    });
  }
}

function openEditModal(code) {
  if (currentRole !== 'admin' && currentRole !== 'staff') return;
  const p = productsData[code];
  if (!p) return;
  
  document.getElementById('edit-code').value = p.code;
  document.getElementById('edit-code-visible').value = p.code;
  document.getElementById('edit-code-status').innerHTML = '';
  document.getElementById('edit-barcode').value = p.barcode || '';
  document.getElementById('edit-code-section').style.display = currentRole === 'admin' ? 'block' : 'none';
  document.getElementById('edit-name').value = p.name || '';
  document.getElementById('edit-qty').value = p.qty || 0;
  document.getElementById('edit-price').value = p.price || 0;
  document.getElementById('edit-unit').value = p.unit || 'Adet';
  document.getElementById('edit-category').value = p.category || 'Diğer';
  
  document.getElementById('edit-vat').value = p.vat || 0;
  document.getElementById('edit-profit').value = p.targetProfit != null ? p.targetProfit : '';
  
  const priceInput = document.getElementById('edit-price');
  const priceLockNote = document.getElementById('price-lock-note');
  if (currentRole === 'staff') {
    priceInput.readOnly = true;
    priceInput.style.backgroundColor = '#e9ecef';
    priceLockNote.style.display = 'inline';
    document.getElementById('edit-cost-section').style.display = 'none';
  } else {
    priceInput.readOnly = false;
    priceInput.style.backgroundColor = '#FCFBF9';
    priceLockNote.style.display = 'none';
    document.getElementById('edit-cost-section').style.display = 'block';
  }

  populateBrandSelect('edit-brand', p.brand);
  document.getElementById('edit-cost-price').value = p.costPrice != null ? p.costPrice : '';
  if (window.fxFillForm) fxFillForm('edit', p);
  updateCostCalc('edit');
  updateEditProfit();

  const standSel = document.getElementById('edit-stand');
  const stands = layoutData.stands || {};
  standSel.innerHTML = '<option value="">Atanmamış</option>' + Object.keys(stands).sort().map(l => `<option value="${l}">${l} (${stands[l].label || ''})</option>`).join('');
  
  if (p.location) {
    const parts = p.location.split('-');
    standSel.value = parts[0] || '';
    document.getElementById('edit-slot').value = parts[1] || '';
  } else {
    standSel.value = '';
    document.getElementById('edit-slot').value = '';
  }
  updateSlotMax();
  updateEditProfit();

  document.getElementById('edit-photo-status').textContent = '';
  if (imageCache[p.code]) {
    setEditPhotoPreview(imageCache[p.code]);
  } else {
    setEditPhotoPreview(null);
    dbProductImages.child(p.code).once('value', snap => {
      const val = snap.val();
      imageCache[p.code] = val || null;
      setEditPhotoPreview(imageCache[p.code]);
    });
  }

  if (p.lastPriceUpdate) {
    const d = new Date(p.lastPriceUpdate);
    document.getElementById('edit-last-update-note').textContent = `Son Güncelleme: ${d.toLocaleString('tr-TR')} (${p.lastUpdatedBy || 'Bilinmiyor'})`;
    document.getElementById('edit-last-update-note').style.display = 'block';
  } else {
    document.getElementById('edit-last-update-note').style.display = 'none';
  }

  document.getElementById('edit-modal').style.display = 'flex';
}

function closeEditModal() {
  document.getElementById('edit-modal').style.display = 'none';
  pendingImageDataUrl = null;
}

function updateSlotMax() {
  const standLetter = document.getElementById('edit-stand').value;
  const slotInput = document.getElementById('edit-slot');
  if (!standLetter) { slotInput.value = ''; slotInput.disabled = true; return; }
  slotInput.disabled = false;
  const s = layoutData.stands[standLetter];
  if (s && s.slotCount) {
    slotInput.max = s.slotCount;
    slotInput.placeholder = `1 - ${s.slotCount}`;
  }
}

async function saveEditProduct() {
  const oldCode = document.getElementById('edit-code').value;
  if (!oldCode) return;
  const p = productsData[oldCode];
  if (!p) return;

  const statusEl = document.getElementById('edit-code-status');
  if (statusEl) statusEl.innerHTML = '';

  let newCode = oldCode;
  if (currentRole === 'admin') {
    const visibleCodeInput = document.getElementById('edit-code-visible');
    const enteredCode = visibleCodeInput.value.trim().toUpperCase();
    if (!enteredCode) {
      if (statusEl) statusEl.innerHTML = 'Barkod/kod boş olamaz.';
      return;
    }
    newCode = enteredCode;
  }
  const codeChanged = currentRole === 'admin' && newCode !== oldCode;

  if (codeChanged && productsData[newCode]) {
    if (statusEl) statusEl.innerHTML = `HATA: '${newCode}' kodu zaten başka bir üründe kullanılıyor!`;
    return;
  }

  const barcodeRaw = (document.getElementById('edit-barcode').value || '').trim();
  if (barcodeRaw) {
    const barcodeOwner = Object.values(productsData).find(bp => bp.barcode === barcodeRaw && bp.code !== oldCode);
    if (barcodeOwner) {
      if (statusEl) statusEl.innerHTML = `HATA: '${barcodeRaw}' barkodu zaten '${barcodeOwner.name}' ürününde kayıtlı!`;
      return;
    }
  }

  const updates = {
    name: document.getElementById('edit-name').value.trim(),
    qty: parseFloat(document.getElementById('edit-qty').value) || 0,
    unit: document.getElementById('edit-unit').value,
    category: document.getElementById('edit-category').value,
    barcode: barcodeRaw || null,
    lastPriceUpdate: new Date().toISOString(),
    lastUpdatedBy: typeof getActorLabel === 'function' ? getActorLabel() : (currentRole === 'admin' ? 'Yönetici' : 'Çalışan')
  };

  if (currentRole === 'admin') {
    updates.brand = document.getElementById('edit-brand').value || null;
    updates.price = parseFloat(document.getElementById('edit-price').value) || 0;
    updates.vat = parseFloat(document.getElementById('edit-vat').value) || 0;
    const profitRaw = document.getElementById('edit-profit').value;
    updates.targetProfit = profitRaw === '' ? null : parseFloat(profitRaw) || 0;
    const costRaw = document.getElementById('edit-cost-price').value;
    updates.costPrice = costRaw === '' ? null : Math.max(0, parseFloat(costRaw) || 0);
    const fxErr = window.fxValidate ? fxValidate('edit') : '';
    if (fxErr) { if (statusEl) statusEl.innerHTML = fxErr; else alert(fxErr); return; }
    if (window.fxFields) Object.assign(updates, fxFields('edit', updates.costPrice));
  }

  const stand = document.getElementById('edit-stand').value;
  const slot = document.getElementById('edit-slot').value;
  if (stand && slot) updates.location = `${stand}-${slot}`;
  else updates.location = null;

  const editChanges = diffProductFields(p, updates);
  if (codeChanged) editChanges.unshift({ f: 'code', from: oldCode, to: newCode });

  if (codeChanged) {
    const fullData = Object.assign({}, p, updates, { code: newCode });
    try {
      await db.child(newCode).set(fullData);
      await db.child(oldCode).remove();

      try {
        const imgSnap = await dbProductImages.child(oldCode).once('value');
        if (imgSnap.exists()) {
          await dbProductImages.child(newCode).set(imgSnap.val());
          await dbProductImages.child(oldCode).remove();
        }
      } catch (e) { /* fotoğraf yoksa sorun değil */ }

      if (!newCode.startsWith('RYH-')) {
        dbBarcodeCache.child(newCode).set({ name: updates.name, source: 'manuel', savedAt: new Date().toISOString() });
      }

      // Eski koda ait geçmişi yeni koda taşı, sonra bu düzenlemeyi ekle
      try {
        const hs = await dbProductHistory.child(oldCode).once('value');
        if (hs.exists()) { await dbProductHistory.child(newCode).update(hs.val()); await dbProductHistory.child(oldCode).remove(); }
      } catch (e) { /* geçmiş yoksa sorun değil */ }
      logProductChange(newCode, updates.name, editChanges);
      showToast("Ürün güncellendi ve kod/barkod değiştirildi!");
      closeEditModal();
      if (pendingImageDataUrl) { refreshCardPhoto(newCode); pendingImageDataUrl = null; }
    } catch (err) {
      if (statusEl) statusEl.innerHTML = "Kod değiştirilemedi: " + (err.message || err);
    }
    return;
  }

  db.child(oldCode).update(updates, (err) => {
    if (!err) {
      logProductChange(oldCode, updates.name, editChanges);
      showToast("Ürün güncellendi!");
      closeEditModal();
      if (pendingImageDataUrl) { refreshCardPhoto(oldCode); pendingImageDataUrl = null; }
    }
  });
}

function deleteProduct(code) {
  if (currentRole !== 'admin') return;
  if (confirm("Bu ürünü silmek istediğinize emin misiniz?")) {
    db.child(code).remove();
    dbProductImages.child(code).remove();
  }
}

// ============================================================
// YAZDIRMA FONKSİYONLARI
// ============================================================

function printQR(code) {
  const p = productsData[code];
  if (!p) return;
  const printArea = document.getElementById('print-area');
  const currentBaseUrl = window.location.href.split('?')[0];
  
  printArea.innerHTML = `
    <div class="sticker-label">
      <div class="sticker-title">${p.name}</div>
      <div class="sticker-qr" id="print-qr-${p.code}"></div>
      <div class="sticker-footer">
        <span>${p.code}</span>
        <span>₺${formatMoney(p.price)}</span>
      </div>
    </div>
  `;
  
  new QRCode(document.getElementById(`print-qr-${p.code}`), { text: `${currentBaseUrl}?item=${p.code}`, width: 128, height: 128, correctLevel: QRCode.CorrectLevel.M });
  
  document.body.className = 'printing-label';
  setTimeout(() => {
    window.print();
    document.body.className = '';
  }, 300);
}

function printBarcodeLabel(code) {
  const p = productsData[code];
  if (!p) return;

  const qtyStr = prompt("Kaç adet etiket basılsın? (Yazıcınız her seferinde 5'li yatay şerit halinde bastığı için toplam 5'in katına yuvarlanır)", "5");
  if (qtyStr === null) return;
  const requestedQty = Math.max(1, Math.min(100, parseInt(qtyStr) || 5));
  const rows = Math.ceil(requestedQty / 5);
  const totalToPrint = rows * 5;

  const printArea = document.getElementById('print-area');
  printArea.innerHTML = '';
  const currentBaseUrl = window.location.href.split('?')[0];
  const shortName = p.name.length > 20 ? p.name.slice(0, 18) + '…' : p.name;

  const qrTargets = [];
  for (let r = 0; r < rows; r++) {
    const rowDiv = document.createElement('div');
    rowDiv.className = 'barcode-strip-page';
    for (let c = 0; c < 5; c++) {
      const cellId = `bl-qr-${code}-${r}-${c}`;
      const cell = document.createElement('div');
      cell.className = 'bl-cell';
      cell.innerHTML = `
        <div class="bl-qr" id="${cellId}"></div>
        <div class="bl-name">${shortName}</div>
        <div class="bl-code">${p.code}</div>
      `;
      rowDiv.appendChild(cell);
      qrTargets.push(cellId);
    }
    printArea.appendChild(rowDiv);
  }

  qrTargets.forEach(id => {
    const el = document.getElementById(id);
    if (el) new QRCode(el, { text: `${currentBaseUrl}?item=${p.code}`, width: 150, height: 150, correctLevel: QRCode.CorrectLevel.M });
  });

  if (totalToPrint !== requestedQty) {
    showToast(`Yazıcınız 5'li şerit bastığı için toplam ${totalToPrint} adet (${rows} şerit) basılacak.`);
  }

  let pageStyle = document.getElementById('dynamic-barcode-page-size');
  if (!pageStyle) {
    pageStyle = document.createElement('style');
    pageStyle.id = 'dynamic-barcode-page-size';
    document.head.appendChild(pageStyle);
  }
  pageStyle.textContent = '@page { size: 100mm 40mm; margin: 0; }';

  document.body.className = 'printing-barcode-label';
  setTimeout(() => {
    window.print();
    document.body.className = '';
    // ÖNEMLİ: Bu özel sayfa boyutunu (100mm x 40mm) hemen temizle. Temizlenmezse
    // <head>'de kalıcı kalır ve ondan SONRAKİ TÜM yazdırmalar (satış fişi dahil)
    // bu sabit/yanlış boyuta sıkışır — yazıcı "boyu çok uzun" davranır ya da
    // hata verip hiç basmaz. (Aşağıdaki 'afterprint' dinleyicisi de ek güvence.)
    pageStyle.textContent = '';
  }, 400);
}

// GÜVENLİK AĞI: Bazı mobil/tablet tarayıcılarda yazdırma penceresi asenkron açılır
// (window.print() hemen geri döner, kullanıcı önizlemede beklerken kod çalışmaya devam eder).
// Bu durumda yukarıdaki setTimeout içindeki temizlik erken tetiklenebilir. 'afterprint'
// olayı, yazdırma penceresi GERÇEKTEN kapandığında ateşlenir; burada da aynı temizliği
// tekrar yaparak barkod etiketi sayfa boyutunun (@page 100mm x 40mm) kalıcı kalıp
// sonraki satış fişi / diğer yazdırmaları bozmasını kesin olarak engelliyoruz.
window.addEventListener('afterprint', () => {
  document.body.className = '';
  const leftoverPageStyle = document.getElementById('dynamic-barcode-page-size');
  if (leftoverPageStyle) leftoverPageStyle.textContent = '';
});

function printAllLabels() {
  if(currentRole !== 'admin' && currentRole !== 'staff') return;
  const printArea = document.getElementById('print-area');
  printArea.innerHTML = '';
  const currentBaseUrl = window.location.href.split('?')[0];

  const search = document.getElementById('search').value.toLowerCase();
  const toPrint = Object.values(productsData).filter(p => productMatchesQuery(p, search));

  if(toPrint.length === 0) { alert("Yazdırılacak ürün bulunamadı!"); return; }
  if(toPrint.length > 50) { if(!confirm(`${toPrint.length} adet etiket yazdırılacak, onaylıyor musunuz?`)) return; }

  toPrint.forEach(p => {
    const div = document.createElement('div');
    div.className = 'sticker-label';
    div.innerHTML = `
      <div class="sticker-title">${p.name}</div>
      <div class="sticker-qr" id="print-all-qr-${p.code}"></div>
      <div class="sticker-footer">
        <span>${p.code}</span>
        <span>₺${formatMoney(p.price)}</span>
      </div>
    `;
    printArea.appendChild(div);
    new QRCode(div.querySelector('.sticker-qr'), { text: `${currentBaseUrl}?item=${p.code}`, width: 128, height: 128, correctLevel: QRCode.CorrectLevel.M });
  });

  document.body.className = 'printing-label';
  setTimeout(() => {
    window.print();
    document.body.className = '';
  }, 500);
}

async function exportBackup() {
  if(currentRole !== 'admin') return;
  const dataRow = [["Ürün Kodu", "Ürün Adı", "Kategori", "Marka", "Miktar", "Birim", "Satış Fiyatı", "Geliş Fiyatı", "Konum", "Envanter (Maliyet)"]];
  Object.values(productsData).forEach(p => {
    const cost = p.costPrice != null ? p.costPrice : (p.price || 0);
    dataRow.push([
      p.code, p.name, p.category || '', p.brand || '', p.qty, p.unit || 'Adet',
      p.price, p.costPrice || '', p.location || '', parseFloat(p.qty) * cost
    ]);
  });
  const ws = XLSX.utils.aoa_to_sheet(dataRow);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Stok");
  const dateStr = new Date().toISOString().slice(0,10);
  await saveExcelFile(wb, `Reyhani_Stok_Yedek_${dateStr}.xlsx`);
}

// ============================================================
// QR SCANNER
// ============================================================

// Okunan metinden ürün kodunu çıkarır: QR ise "...?item=KOD" (URL-encoded olabilir, sonunda &/# olabilir),
// barkod ise düz sayı/metin. Boşluk/görünmez karakterleri temizler.
function extractScannedCode(text) {
  let t = String(text || '').trim();
  const m = t.match(/[?&]item=([^&#]*)/i);
  if (m) { t = m[1]; try { t = decodeURIComponent(t); } catch (e) {} }
  return fisNormBarcode(t);
}

// Bulma sırası: ürün kodu → büyük harf → ürüne kayıtlı "barcode" alanı → başındaki sıfır farkı (UPC-A/EAN-13)
function findProductForScan(code) {
  if (!code) return null;
  return productsData[code] || productsData[code.toUpperCase()] || fisFindProductByBarcode(code) || null;
}

let _scanBusy = false;
function startScanner() {
  if (html5QrcodeScanner) return;
  html5QrcodeScanner = new Html5Qrcode("reader");
  _scanBusy = false;
  let last = '', count = 0;
  const F = Html5QrcodeSupportedFormats;
  html5QrcodeScanner.start(
    { facingMode: "environment" },
    {
      fps: 10,
      qrbox: { width: 280, height: 160 },   // 1D barkod için yatay dikdörtgen; QR de bu alanda okunur
      formatsToSupport: [F.QR_CODE, F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39],
      videoConstraints: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } }
    },
    (decodedText, decodedResult) => {
      if (_scanBusy) return;
      const raw = String(decodedText || '').trim();
      if (!raw) return;
      const fmt = (decodedResult && decodedResult.result && decodedResult.result.format && decodedResult.result.format.formatName) || '';
      // Yanlış/eksik okunan EAN-UPC'leri ele (kontrol basamağı) ve 1D barkodda aynı değeri 2 kez bekle
      if (/^(EAN_13|EAN_8|UPC_A)$/.test(fmt) && !isValidGtinChecksum(raw)) { last = ''; count = 0; return; }
      if (fmt !== 'QR_CODE') {
        if (raw === last) count++; else { last = raw; count = 1; }
        if (count < 2) return;
      }
      _scanBusy = true;
      const code = extractScannedCode(raw);
      const box = document.getElementById('scan-result');
      const prod = findProductForScan(code);
      if (prod) {
        box.innerHTML = `<p style="color:var(--success);font-weight:bold;">Okundu: ${code} → ${prod.name}</p>`;
        switchTab('stok');
        document.getElementById('search').value = prod.code;
        renderGrid();
      } else {
        box.innerHTML = `<p style="color:var(--rust);font-weight:bold;">Okundu: ${code}</p><p style="color:var(--rust);">Ürün sistemde bulunamadı (bu barkod hiçbir ürüne tanımlı değil).</p>`;
        setTimeout(() => { _scanBusy = false; last = ''; count = 0; }, 1500);
      }
    },
    () => {}
  ).catch((err) => {
    html5QrcodeScanner = null;
    document.getElementById('scan-result').innerHTML = `<p style="color:var(--rust);">Kamera açılamadı: ${err}</p>`;
  });
}

function stopScanner() {
  if (html5QrcodeScanner) {
    const sc = html5QrcodeScanner;
    html5QrcodeScanner = null;
    sc.stop().then(() => sc.clear()).catch(() => {});
  }
}

// ============================================================
// TOPTANCI İŞLEMLERİ
// ============================================================

function addWholesaler() {
  if(currentRole !== 'admin') return;
  const name = document.getElementById('w-name').value.trim();
  const contact = document.getElementById('w-contact').value.trim();
  const phone = document.getElementById('w-phone').value.trim();
  const whatsapp = document.getElementById('w-whatsapp').value.trim();
  const category = document.getElementById('w-category').value;
  const day = document.getElementById('w-day').value;
  const paymentTerm = document.getElementById('w-payment-term').value;
  const tax = document.getElementById('w-tax').value.trim();
  const iban = document.getElementById('w-iban').value.trim();
  const address = document.getElementById('w-address').value.trim();
  const notes = document.getElementById('w-notes').value.trim();

  if(!name) { alert("Firma adı giriniz."); return; }

  dbWholesalers.push({
    name, contact, phone, whatsapp, category, day, paymentTerm, tax, iban, address, notes,
    status: 'aktif', balance: 0
  }, (err) => {
    if(!err) {
      showToast("Toptancı eklendi!");
      ['w-name','w-contact','w-phone','w-whatsapp','w-tax','w-iban','w-address','w-notes'].forEach(id => {
        document.getElementById(id).value = '';
      });
    }
  });
}

function renderWholesalers() {
  const grid = document.getElementById('wholesalers-grid');
  if(!grid) return;

  const statusFilterEl = document.getElementById('w-filter-status');
  const categoryFilterEl = document.getElementById('w-filter-category');
  const statusFilter = statusFilterEl ? statusFilterEl.value : 'aktif';
  const categoryFilter = categoryFilterEl ? categoryFilterEl.value : '';
  const __wholesalerParts = [];

  Object.keys(wholesalersData).forEach(key => {
    const w = wholesalersData[key];
    const status = w.status || 'aktif';
    if (statusFilter === 'aktif' && status !== 'aktif') return;
    if (statusFilter === 'pasif' && status !== 'pasif') return;
    if (categoryFilter && (w.category || 'Genel') !== categoryFilter) return;
    if (wholesalerDayFilter !== 'Tümü' && normalizeWholesalerDay(w.day) !== wholesalerDayFilter) return;

    const isNegative = w.balance < 0;
    const isPassive = status === 'pasif';
    __wholesalerParts.push(`
      <div class="tag" style="${isPassive ? 'opacity:0.6;' : ''}">
        <div class="tag-header">
          <div>
            <div class="tag-title">${w.name} ${isPassive ? '<span style="font-size:11px; color:var(--rust); font-weight:600;">(PASİF)</span>' : ''}</div>
            <div class="tag-code">
              ${w.contact ? `👤 ${w.contact}<br>` : ''}
              📞 ${w.phone || '-'}${w.whatsapp ? ` | 💬 ${w.whatsapp}` : ''} | 📅 Ziyaret: ${w.day}<br>
              🏷️ ${w.category || 'Genel'} | 💳 Vade: ${w.paymentTerm || 'Peşin'}
              ${w.address ? `<br>📍 ${w.address}` : ''}
              ${w.tax ? `<br>🧾 ${w.tax}` : ''}
              ${w.iban ? `<br>🏦 ${w.iban}` : ''}
              ${w.notes ? `<br>📝 ${w.notes}` : ''}
            </div>
          </div>
          ${currentRole === 'admin' ? `
            <div style="display:flex; gap:4px; flex-shrink:0;">
              <button class="sm-btn" style="color:var(--info);" onclick="openWholesalerEdit('${key}')">✏️ Düzenle</button>
              <button class="sm-btn" style="color:var(--rust);" onclick="deleteWholesaler('${key}')">Sil</button>
            </div>
          ` : ''}
        </div>
        <div class="balance-box ${isNegative ? 'balance-negative' : 'balance-positive'}">
          ${(w.balance || 0) < 0 ? 'Borç: ₺' + formatMoney(-(w.balance || 0)) : ((w.balance || 0) > 0 ? 'Alacak: ₺' + formatMoney(w.balance) : 'Bakiye: ₺0,00')}
        </div>
        <div class="action-grid">
          <button class="btn btn-success btn-sm" onclick="updateBalance('${key}', 1)">+ Ödeme Yap</button>
          <button class="btn btn-danger btn-sm" onclick="updateBalance('${key}', -1)">- Borç Ekle</button>
        </div>
        <button class="btn btn-sm w-fis-btn" onclick="goToFisForWholesaler('${key}')">📥 Bu Toptancıdan Mal Girişi Yap</button>
        <button class="btn btn-dark btn-sm" style="width:100%; margin-top:6px;" onclick="openHistory('${key}', '${w.name.replace(/'/g, "\\'")}')">📄 Ekstre / Hesap Geçmişi</button>
      </div>
    `);
  });

  grid.innerHTML = __wholesalerParts.length ? __wholesalerParts.join('') : '<p style="color:var(--steel); font-size:13px;">Bu filtreye uyan toptancı yok.</p>';
  renderWholesalerDayBar(statusFilter, categoryFilter);
}

// ------------------------------------------------------------
// GÜNE GÖRE TOPTANCI LİSTESİ
// ------------------------------------------------------------
var WHOLESALER_DAYS = ['Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi','Belirsiz'];
var wholesalerDayFilter = 'Tümü';

function normalizeWholesalerDay(d) {
  return WHOLESALER_DAYS.indexOf(d) >= 0 ? d : 'Belirsiz';
}

function getTodayWholesalerDay() {
  // JS: 0=Pazar, 1=Pazartesi ... 6=Cumartesi. Pazar için toptancı günü tanımlı değil.
  const map = [null,'Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi'];
  return map[new Date().getDay()];
}

// Toptancılar sekmesi her açıldığında tüm toptancılar listelenir (gün filtresi: Tümü)
function initWholesalerDayView() {
  wholesalerDayFilter = 'Tümü';
  renderWholesalers();
}

function setWholesalerDayFilter(day) {
  wholesalerDayFilter = day;
  renderWholesalers();
}

function renderWholesalerDayBar(statusFilter, categoryFilter) {
  const bar = document.getElementById('w-day-bar');
  const summary = document.getElementById('w-day-summary');
  if (!bar) return;

  const today = getTodayWholesalerDay();
  const counts = { 'Tümü': 0 };
  WHOLESALER_DAYS.forEach(d => counts[d] = 0);
  const debts = {};
  WHOLESALER_DAYS.forEach(d => debts[d] = 0);

  Object.keys(wholesalersData).forEach(key => {
    const w = wholesalersData[key];
    const status = w.status || 'aktif';
    if (statusFilter === 'aktif' && status !== 'aktif') return;
    if (statusFilter === 'pasif' && status !== 'pasif') return;
    if (categoryFilter && (w.category || 'Genel') !== categoryFilter) return;
    const d = normalizeWholesalerDay(w.day);
    counts['Tümü']++;
    counts[d]++;
    if ((w.balance || 0) < 0) debts[d] += -(w.balance || 0);
  });

  const opts = ['Tümü'].concat(WHOLESALER_DAYS).map(d => {
    const label = d === 'Tümü' ? 'Tüm Günler' : (d === 'Belirsiz' ? 'Belirsiz / Her Zaman' : d);
    return `<option value="${d}"${wholesalerDayFilter === d ? ' selected' : ''}>${label} (${counts[d]})${d === today ? ' - BUGÜN' : ''}</option>`;
  }).join('');
  bar.innerHTML = `<div class="form-row" style="margin-bottom:10px;"><div><label>📅 Güne Göre Toptancılar</label><select onchange="setWholesalerDayFilter(this.value)">${opts}</select></div></div>`;

  if (!summary) return;
  if (wholesalerDayFilter === 'Tümü') { summary.innerHTML = ''; return; }
  const title = wholesalerDayFilter === 'Belirsiz' ? 'Günü belirsiz olan toptancılar' : `${wholesalerDayFilter} günü gelen toptancılar`;
  summary.innerHTML = `<b>${title}:</b> ${counts[wholesalerDayFilter]} firma &nbsp;|&nbsp; <b>Toplam borç:</b> ₺${formatMoney(debts[wholesalerDayFilter])}`;
}

// Kartın içinden doğrudan Malzeme Fişi sekmesine, ilgili toptancı seçili olarak geçer
function goToFisForWholesaler(key) {
  switchTab('fis');
  const sel = document.getElementById('fis-wholesaler');
  if (sel) {
    sel.value = key;
    if (typeof onFisWholesalerChange === 'function') onFisWholesalerChange();
    else if (typeof updateFisSlipSummary === 'function') updateFisSlipSummary();
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function deleteWholesaler(key) {
  if (currentRole !== 'admin') return;
  const w = wholesalersData[key];
  if (!confirm(`"${w ? w.name : ''}" toptancısını kalıcı olarak silmek istediğinize emin misiniz?\n\nİpucu: Artık çalışmadığınız ama geçmiş cari hesabını (ekstresini) saklamak istediğiniz bir toptancı varsa, silmek yerine "Düzenle" ekranından durumunu "Pasif" yapmanız önerilir.`)) return;
  dbWholesalers.child(key).remove(() => showToast("Toptancı silindi."));
}

function updateBalance(key, mult) {
  if(currentRole !== 'admin') return;
  const w = wholesalersData[key];
  const desc = prompt(`Açıklama giriniz (örn: "Mal Alımı", "Nakit Ödeme"):`, mult > 0 ? "Ödeme" : "Borç");
  if (desc === null) return;
  const amount = prompt(`${w.name} için ${mult > 0 ? 'yapılan ödeme' : 'eklenen borç'} tutarını giriniz (₺):`);
  if(amount === null) return;
  const parsed = parseFloat(amount);
  
  if(!isNaN(parsed) && parsed > 0) {
    dbWholesalers.child(key).child('balance').transaction(cur => (cur || 0) + (parsed * mult), (err) => {
      if(!err) {
        dbWholesalers.child(key).child('transactions').push({
          desc: desc || (mult > 0 ? 'Ödeme' : 'Borç'),
          amount: parsed,
          type: mult > 0 ? 'odeme' : 'borc',
          date: new Date().toLocaleString('tr-TR')
        });
        showToast("Bakiye güncellendi.");
      }
    });
  }
}

let activeWholesalerKey = null;

function openHistory(key, name) {
  // Önceki/Sonraki ile firma değişirken eski firmanın dinleyicisini kapat
  if (activeWholesalerKey && activeWholesalerKey !== key) dbWholesalers.child(activeWholesalerKey).child('transactions').off('value');
  activeWholesalerKey = key;
  document.getElementById('history-title').textContent = "Cari Hesap Ekstresi";
  const box = document.querySelector('#history-modal .modal-content');
  if (box) box.style.maxWidth = '1000px';
  document.getElementById('history-modal').style.display = 'flex';
  loadHistory(key);
}

function closeHistory() {
  document.getElementById('history-modal').style.display = 'none';
  const box = document.querySelector('#history-modal .modal-content');
  if (box) box.style.maxWidth = '';
  if (activeWholesalerKey) dbWholesalers.child(activeWholesalerKey).child('transactions').off('value');
  activeWholesalerKey = null;
}

// ============================================================
// TOPTANCI CARİ HESAP EKSTRESİ (Veresiye programı görünümü)
// Tarih | Tür | Açıklama | Borç | Alacak — altta T. Borç, T. Alacak, Bakiye
// ============================================================
let ledgerState = { selectedId: null, filterText: '', filterType: '', formMode: null, editId: null, data: {} };

function ledgerEsc(v) {
  return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function parseTrDateTime(s) {
  const m = String(s || '').match(/(\d{1,2})\.(\d{1,2})\.(\d{4})(?:[\s,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return NaN;
  return new Date(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)).getTime();
}
function ledgerDateOnly(s) {
  const m = String(s || '').match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  return m ? `${m[1].padStart(2, '0')}.${m[2].padStart(2, '0')}.${m[3]}` : (s || '-');
}
function ledgerIsoFromTr(s) {
  const m = String(s || '').match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
}
function ledgerTrFromIso(iso, timePart) {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y} ${timePart || new Date().toLocaleTimeString('tr-TR')}`;
}
function ledgerMoney(n) { return formatMoney(n) + ' TL'; }

function injectLedgerStyle() {
  if (document.getElementById('ledger-style')) return;
  const st = document.createElement('style');
  st.id = 'ledger-style';
  st.textContent = `
    .ledger-top{display:flex; align-items:stretch; gap:8px; margin-bottom:8px;}
    .ledger-firm{flex:1; text-align:center; font-family:'Oswald',sans-serif; font-size:24px; font-weight:700; letter-spacing:1px; padding:8px; border:1px solid var(--steel-line); background:var(--bg); border-radius:6px; display:flex; align-items:center; justify-content:center;}
    .ledger-tools{display:flex; gap:8px; flex-wrap:wrap; margin-bottom:8px; align-items:center;}
    .ledger-tools input{flex:1; min-width:160px;} .ledger-tools select{width:auto;}
    .ledger-scroll{overflow:auto; max-height:46vh; border:1px solid var(--steel-line); border-radius:4px; background:#fff;}
    .ledger-table{width:100%; border-collapse:collapse; font-size:13px; min-width:780px; color:#111;}
    .ledger-table th{position:sticky; top:0; background:#E6E9EE; border-bottom:1px solid #9AA0A6; padding:6px 8px; text-align:left; font-weight:700; z-index:1;}
    .ledger-table td{padding:5px 8px; border-bottom:1px solid #EEF0F3; white-space:nowrap;}
    .ledger-table td.desc{white-space:normal; min-width:220px;}
    .ledger-table td.num, .ledger-table th.num{text-align:right; font-family:'IBM Plex Mono',monospace;}
    .ledger-table tbody tr{cursor:pointer;} .ledger-table tbody tr:hover{background:#F3F6FA;}
    .ledger-table tbody tr.ledger-sel{background:#1F4E8C !important; color:#fff;}
    .ledger-table tbody tr.ledger-virtual{background:#FFF8E1; color:#6B5B00; cursor:default;}
    .ledger-footer{display:flex; flex-wrap:wrap; gap:6px 18px; margin:10px 0; font-size:13px; align-items:center; justify-content:space-between; background:var(--bg); padding:8px 10px; border-radius:6px;}
    .ledger-footer b{font-family:'IBM Plex Mono',monospace;}
    .ledger-actions{display:grid; grid-template-columns:repeat(4,1fr); gap:8px;}
    .ledger-form{margin-top:12px; background:var(--bg); padding:12px; border-radius:6px; border:1px solid var(--steel-line);}
  `;
  document.head.appendChild(st);
}

// Her satır için "bu hareketten SONRA toplam borç" (yürüyen bakiye). Devir tutarından başlar.
// + = toptancıya borcumuz, - = alacağımız. Filtre/arama bu rakamları değiştirmez.
function ledgerRunningDebt(all, opening) {
  const map = {};
  let run = opening;
  all.forEach(r => {
    run = Math.round((run + (r.type === 'borc' ? r.amount : -r.amount)) * 100) / 100;
    map[r.id] = run;
  });
  return map;
}
function ledgerDebtText(v) {
  if (v > 0.005) return ledgerMoney(v);
  if (v < -0.005) return ledgerMoney(-v) + ' (Alacak)';
  return ledgerMoney(0);
}

function getLedgerSorted() {
  const data = ledgerState.data || {};
  const rows = Object.keys(data).map(id => {
    const t = data[id] || {};
    return { id, t, ts: parseTrDateTime(t.date), amount: Number(t.amount) || 0, type: t.type === 'borc' ? 'borc' : 'odeme' };
  });
  rows.sort((a, b) => ((isNaN(a.ts) ? 0 : a.ts) - (isNaN(b.ts) ? 0 : b.ts)) || (a.id < b.id ? -1 : 1));
  return rows;
}

function buildLedgerShell(key) {
  injectLedgerStyle();
  const w = wholesalersData[key] || {};
  const isAdmin = currentRole === 'admin';
  const list = document.getElementById('history-list');
  list.innerHTML = `
    <div class="ledger-top">
      <button class="btn btn-dark btn-sm" style="width:auto;" onclick="ledgerNav(-1)">◀ Önceki</button>
      <div class="ledger-firm" id="ledger-firm">${ledgerEsc(w.name || '')}</div>
      <button class="btn btn-dark btn-sm" style="width:auto;" onclick="ledgerNav(1)">Sonraki ▶</button>
    </div>
    <div class="ledger-tools">
      <input type="text" id="ledger-q" placeholder="🔍 Sorgula: açıklama, tutar veya tarih yazın..." oninput="ledgerSetFilter()">
      <select id="ledger-t" onchange="ledgerSetFilter()">
        <option value="">Tümü</option><option value="borc">Borç Dekontu</option><option value="odeme">Ödeme</option>
      </select>
      <button class="btn btn-dark btn-sm" style="width:auto;" onclick="printLedger()">🖨️ Yazdır</button>
    </div>
    <div class="ledger-scroll" id="ledger-scroll">
      <table class="ledger-table">
        <thead><tr><th style="width:92px;">Tarih</th><th style="width:110px;">Tür</th><th>Açıklama</th><th class="num" style="width:120px;">Borç</th><th class="num" style="width:120px;">Alacak</th><th class="num" style="width:150px;" title="Bu satırdan sonra o toptancıya toplam borcunuz">Toplam Borç</th></tr></thead>
        <tbody id="ledger-body"></tbody>
      </table>
    </div>
    <div class="ledger-footer" id="ledger-footer"></div>
    <div class="ledger-actions">
      ${isAdmin ? `
        <button class="btn btn-success btn-sm" onclick="ledgerOpenForm('add')">➕ Ekle</button>
        <button class="btn btn-primary btn-sm" onclick="ledgerOpenForm('edit')">✏️ Değiştir</button>
        <button class="btn btn-danger btn-sm" onclick="ledgerDeleteSelected()">❌ Sil</button>
        <button class="btn btn-dark btn-sm" onclick="repairMissingReceiptEntries()">🛠 Eksik fişleri ekstreye işle</button>
      ` : '<span></span><span></span><span></span>'}
      <button class="btn btn-dark btn-sm" onclick="closeHistory()">⬅ Geri</button>
    </div>
    <div id="ledger-form-box"></div>
    ${isAdmin ? `
    <div class="ledger-rc" style="margin-top:14px; border:1px solid var(--steel-line); border-radius:6px; padding:10px; background:#fff;">
      <div style="font-family:'Oswald',sans-serif; font-size:16px; margin-bottom:4px;">📦 Bu Toptancının Malzeme Fişleri</div>
      <div style="font-size:11px; color:var(--steel); margin-bottom:8px;">Bu firmaya girilmiş tüm malzeme fişleri burada listelenir. İstediğiniz fişi "Ekstreye Yükle" ile cari hesap ekstresine borç satırı olarak ekleyebilirsiniz.</div>
      <div class="ledger-tools">
        <input type="text" id="ledger-rc-q" placeholder="🔍 Fiş no, tarih, ürün adı veya tutar..." oninput="ledgerRcSetFilter()">
        <select id="ledger-rc-f" onchange="ledgerRcSetFilter()">
          <option value="">Tüm fişler</option><option value="missing">Sadece ekstrede OLMAYANLAR</option><option value="in">Sadece ekstrede OLANLAR</option>
        </select>
      </div>
      <div id="ledger-rc-list" style="max-height:40vh; overflow:auto;"></div>
    </div>` : ''}
    ${isAdmin ? `
    <details style="margin-top:12px;">
      <summary style="cursor:pointer; font-size:12px; color:var(--steel);">⚙️ Bakiyeyi manuel düzelt</summary>
      <div style="margin-top:8px; background:#FFF7ED; border:1px dashed var(--warning, #F59E0B); padding:10px; border-radius:6px;">
        <div class="form-row" style="align-items:flex-end;">
          <div style="flex:1;"><input type="number" id="h-manual-balance" step="0.01" value="${w.balance || 0}" placeholder="0.00"></div>
          <button class="btn btn-sm" style="width:auto; background:var(--warning, #F59E0B); color:#fff; white-space:nowrap; padding:8px 12px;" onclick="setWholesalerBalanceManually()">Bakiyeyi Ayarla</button>
        </div>
        <div style="font-size:11px; color:var(--steel); margin-top:4px;">Bakiyeyi doğrudan yazdığınız tutara eşitler. Negatif değer = borç, pozitif değer = alacak.</div>
      </div>
    </details>` : ''}
  `;
}

function ledgerSetFilter() {
  ledgerState.filterText = (document.getElementById('ledger-q').value || '').trim().toLocaleLowerCase('tr-TR');
  ledgerState.filterType = document.getElementById('ledger-t').value;
  renderLedger(false);
}

function renderLedger(scrollToEnd) {
  const body = document.getElementById('ledger-body');
  if (!body || !activeWholesalerKey) return;
  const w = wholesalersData[activeWholesalerKey] || {};
  const all = getLedgerSorted();

  let sumB = 0, sumO = 0;
  all.forEach(r => { if (r.type === 'borc') sumB += r.amount; else sumO += r.amount; });
  const balanceDebt = -(Number(w.balance) || 0);        // + = bizim borcumuz
  const opening = Math.round((balanceDebt - (sumB - sumO)) * 100) / 100; // hareket kaydı olmayan devir
  let totB = sumB + (opening > 0 ? opening : 0);
  let totO = sumO + (opening < 0 ? -opening : 0);
  const runMap = ledgerRunningDebt(all, opening);

  const q = ledgerState.filterText, ft = ledgerState.filterType;
  const shown = all.filter(r => {
    if (ft && r.type !== ft) return false;
    if (!q) return true;
    const hay = `${r.t.desc || ''} ${r.t.date || ''} ${formatMoney(r.amount)} ${r.amount}`.toLocaleLowerCase('tr-TR');
    return hay.includes(q);
  });

  let html = '';
  if (Math.abs(opening) > 0.005 && !q && !ft) {
    html += `<tr class="ledger-virtual" title="Hareket kaydı bulunmayan önceki bakiye (devir)">
      <td>-</td><td>Devir</td><td class="desc">Devreden / önceki bakiye (hareket kaydı olmayan kısım)</td>
      <td class="num">${opening > 0 ? formatMoney(opening) + ' TL' : ''}</td><td class="num">${opening < 0 ? formatMoney(-opening) + ' TL' : ''}</td>
      <td class="num"><b>${ledgerDebtText(opening)}</b></td></tr>`;
  }
  shown.forEach(r => {
    const sel = r.id === ledgerState.selectedId ? ' ledger-sel' : '';
    html += `<tr class="ledger-row${sel}" data-id="${r.id}" onclick="ledgerSelect('${r.id}')" ondblclick="ledgerSelect('${r.id}'); ledgerOpenForm('edit')">
      <td>${ledgerEsc(ledgerDateOnly(r.t.date))}</td>
      <td>${r.type === 'borc' ? 'Borç Dekontu' : 'Ödeme'}</td>
      <td class="desc">${ledgerEsc(r.t.desc)}</td>
      <td class="num">${r.type === 'borc' ? ledgerMoney(r.amount) : ''}</td>
      <td class="num">${r.type === 'odeme' ? ledgerMoney(r.amount) : ''}</td>
      <td class="num"><b>${ledgerDebtText(runMap[r.id])}</b></td></tr>`;
  });
  if (!html) html = '<tr><td colspan="6" style="text-align:center; padding:18px; color:#777;">Kayıt bulunamadı.</td></tr>';
  body.innerHTML = html;

  const footer = document.getElementById('ledger-footer');
  const bal = balanceDebt;
  footer.innerHTML = `
    <span>T. Borç = <b>${ledgerMoney(totB)}</b></span>
    <span>T. Alacak = <b>${ledgerMoney(totO)}</b></span>
    <span>Bakiye = <b style="color:${bal > 0 ? 'var(--rust)' : 'var(--success)'}; font-size:15px;">${ledgerMoney(Math.abs(bal))} ${bal > 0 ? '(Borçlusunuz)' : (bal < 0 ? '(Alacaklısınız)' : '')}</b></span>
    <span>Bulunan Kayıt = <b>${shown.length}</b></span>`;

  const nameEl = document.getElementById('ledger-firm');
  if (nameEl) nameEl.textContent = w.name || '';
  const manual = document.getElementById('h-manual-balance');
  if (manual && document.activeElement !== manual) manual.value = w.balance || 0;
  renderLedgerReceipts();

  if (scrollToEnd) {
    const sc = document.getElementById('ledger-scroll');
    if (sc) sc.scrollTop = sc.scrollHeight;
  }
}

function ledgerSelect(id) {
  ledgerState.selectedId = id;
  document.querySelectorAll('#ledger-body tr.ledger-row').forEach(tr => tr.classList.toggle('ledger-sel', tr.getAttribute('data-id') === id));
}


// ============================================================
// EKSİK FİŞLERİ EKSTREYE İŞLE: bu toptancıya ait, "borç olarak işle" işaretli ama ekstrede satırı
// bulunmayan Malzeme Fişlerini bulur ve (onayla) ekstreye / bakiyeye ekler.
// ============================================================
async function repairMissingReceiptEntries() {
  if (currentRole !== 'admin' || !activeWholesalerKey) return;
  const key = activeWholesalerKey;
  const w = wholesalersData[key] || {};
  try {
    const [txSnap, rcSnap] = await Promise.all([
      dbWholesalers.child(key).child('transactions').once('value'),
      dbGoodsReceipts.once('value')
    ]);
    const txList = Object.values(txSnap.val() || {});
    const all = rcSnap.val() || {};
    const missing = [];
    Object.keys(all).forEach(date => Object.keys(all[date] || {}).forEach(rid => {
      const r = all[date][rid];
      if (!r || r.wholesalerKey !== key || !r.addedToDebt || !(Number(r.total) > 0)) return;
      const has = txList.some(t => t.desc && (t.desc.includes(rid) || (r.fisNo && t.desc.includes(r.fisNo))));
      if (!has) missing.push({ date, rid, r });
    }));
    if (!missing.length) { alert('Bu toptancı için ekstrede eksik görünen fiş bulunamadı.\n\nFiş "borç olarak işle" kutusu kapalıyken kaydedilmiş ya da başka bir toptancı seçilmiş olabilir.'); return; }
    missing.sort((a, b) => (a.date + (a.r.time || '')).localeCompare(b.date + (b.r.time || '')));
    const list = missing.map(m => `• ${m.date} ${m.r.time || ''} — ${m.r.fisNo || m.rid} — ₺${formatMoney(m.r.total)}`).join('\n');
    const sum = missing.reduce((a, m) => a + Number(m.r.total), 0);
    if (!confirm(`${w.name || 'Bu toptancı'} için ekstrede satırı OLMAYAN ${missing.length} fiş bulundu:\n\n${list}\n\nToplam: ₺${formatMoney(sum)}\n\nBu fişler ekstreye "Malzeme Fişi" borç satırı olarak eklensin mi?`)) return;
    const curDebt = -(Number(w.balance) || 0);
    const addBal = confirm(`Mevcut sistem borcu: ₺${formatMoney(curDebt)}\n\nBu ₺${formatMoney(sum)} tutar toptancı BAKİYESİNE de eklensin mi?\n\nTamam: bakiye de artar (fişler bakiyeye hiç yansımamışsa bunu seçin)\nİptal: sadece ekstre satırları eklenir, bakiye değişmez (toptancı listesindeki borç fişleri zaten içeriyorsa bunu seçin)`);
    for (const m of missing) {
      const total = Number(m.r.total);
      if (addBal) await dbWholesalers.child(key).child('balance').transaction(cur => Math.round(((cur || 0) - total) * 100) / 100);
      await dbWholesalers.child(key).child('transactions').push({
        desc: 'Malzeme Fişi: ' + (m.r.fisNo || m.rid),
        amount: total,
        type: 'borc',
        date: ledgerTrFromIso(m.date)
      });
    }
    showToast(`${missing.length} fiş ekstreye işlendi.`);
  } catch (e) {
    console.error(e);
    alert('Eksik fişler işlenirken hata oluştu: ' + ((e && e.message) || e));
  }
}

// ============================================================
// EKSTRE ALTI: BU TOPTANCININ MALZEME FİŞLERİ (istenen fiş ekstreye yüklenebilir)
// ============================================================
function ledgerRcNorm(v) { return String(v == null ? '' : v).toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ').trim(); }

async function loadLedgerReceipts(key) {
  const box = document.getElementById('ledger-rc-list');
  if (!box) return;
  box.innerHTML = '<div style="color:#777; padding:10px;">Fişler yükleniyor...</div>';
  try {
    const snap = await dbGoodsReceipts.once('value');
    if (key !== activeWholesalerKey) return;
    const all = snap.val() || {};
    const wName = ledgerRcNorm((wholesalersData[key] || {}).name);
    const list = [];
    Object.keys(all).forEach(date => Object.keys(all[date] || {}).forEach(rid => {
      const r = all[date][rid];
      if (!r) return;
      const sameKey = r.wholesalerKey === key;
      const sameName = !sameKey && wName && ledgerRcNorm(r.wholesalerName) === wName;   // aynı isimli başka kayda girilmiş fişler
      if (!sameKey && !sameName) return;
      list.push({ date, rid, r, sameName });
    }));
    list.sort((a, b) => (b.date + (b.r.time || '')).localeCompare(a.date + (a.r.time || '')));
    ledgerState.receipts = list;
    renderLedgerReceipts();
  } catch (e) {
    console.error(e);
    box.innerHTML = '<div style="color:#B91C1C; padding:10px;">Fişler okunamadı: ' + ledgerEsc((e && e.message) || e) + '</div>';
  }
}

function ledgerReceiptInStatement(item) {
  const label = 'Malzeme Fişi: ' + (item.r.fisNo || item.rid);
  return Object.values(ledgerState.data || {}).some(t => t && t.desc && (t.desc === label || t.desc.includes(item.rid)));
}

function ledgerRcSetFilter() {
  renderLedgerReceipts();
}

function renderLedgerReceipts() {
  const box = document.getElementById('ledger-rc-list');
  if (!box || !ledgerState.receipts) return;
  const q = ledgerRcNorm((document.getElementById('ledger-rc-q') || {}).value);
  const f = (document.getElementById('ledger-rc-f') || {}).value || '';
  const rows = ledgerState.receipts.map(it => Object.assign({}, it, { inSt: ledgerReceiptInStatement(it) })).filter(it => {
    if (f === 'missing' && it.inSt) return false;
    if (f === 'in' && !it.inSt) return false;
    if (!q) return true;
    const names = (it.r.items || []).map(i => i.name).join(' ');
    return ledgerRcNorm(`${it.date} ${it.r.time || ''} ${it.r.fisNo || ''} ${it.rid} ${formatMoney(it.r.total || 0)} ${it.r.total || ''} ${names}`).includes(q);
  });
  if (!rows.length) { box.innerHTML = '<div style="color:#777; padding:10px; text-align:center;">Bu filtreye uyan malzeme fişi yok.</div>'; return; }
  box.innerHTML = rows.map(it => {
    const r = it.r, total = Number(r.total) || 0;
    const badge = it.inSt
      ? '<span style="background:#DCFCE7; color:#166534; padding:2px 8px; border-radius:10px; font-size:11px; font-weight:700;">✅ Ekstrede var</span>'
      : '<span style="background:#FEF3C7; color:#92400E; padding:2px 8px; border-radius:10px; font-size:11px; font-weight:700;">⚠️ Ekstrede yok</span>';
    const extra = [
      it.sameName ? 'başka toptancı kaydına girilmiş (aynı isim)' : '',
      r.addedToDebt === false ? 'kaydedilirken "borç olarak işle" kapalıydı' : ''
    ].filter(Boolean).join(' · ');
    const items = (r.items || []).map(i => `<li>${ledgerEsc(i.name)} — ${ledgerEsc(i.qty)} ${ledgerEsc(i.unit || '')} × ₺${formatMoney(Number(i.cost) || 0)} = <b>₺${formatMoney(Number(i.total) || 0)}</b></li>`).join('');
    return `<div style="border:1px solid #E2E5EA; border-radius:6px; padding:8px 10px; margin-bottom:6px; background:${it.inSt ? '#fff' : '#FFFBEB'};">
      <div style="display:flex; flex-wrap:wrap; gap:6px 12px; align-items:center; justify-content:space-between;">
        <div style="font-size:13px;"><b>${ledgerEsc(it.date)}</b> ${ledgerEsc(r.time || '')} · ${r.fisNo ? 'İrsaliye: <b>' + ledgerEsc(r.fisNo) + '</b>' : ledgerEsc(it.rid)} · ${(r.items || []).length} kalem · <b>₺${formatMoney(total)}</b> ${badge}</div>
        <button class="btn btn-primary btn-sm" style="width:auto;" onclick="ledgerLoadReceipt('${ledgerEsc(it.date)}','${ledgerEsc(it.rid)}')">📥 Ekstreye Yükle</button>
      </div>
      ${extra ? `<div style="font-size:11px; color:#92400E; margin-top:2px;">${ledgerEsc(extra)}</div>` : ''}
      <details style="margin-top:4px;"><summary style="cursor:pointer; font-size:12px; color:var(--steel);">Kalemleri göster</summary><ul style="margin:6px 0 0 18px; font-size:12px;">${items || '<li>Kalem yok</li>'}</ul></details>
    </div>`;
  }).join('');
}

async function ledgerLoadReceipt(date, rid) {
  if (currentRole !== 'admin' || !activeWholesalerKey) return;
  const key = activeWholesalerKey;
  const item = (ledgerState.receipts || []).find(x => x.date === date && x.rid === rid);
  if (!item) { alert('Fiş bulunamadı, listeyi yenileyip tekrar deneyin.'); return; }
  const r = item.r, total = Number(r.total) || 0;
  const w = wholesalersData[key] || {};
  const label = `${date} ${r.time || ''} — ${r.fisNo || rid} — ₺${formatMoney(total)}`;
  if (!(total > 0)) { alert('Bu fişin tutarı ₺0 görünüyor, ekstreye yüklenemez.\n\n' + label); return; }
  if (ledgerReceiptInStatement(item) && !confirm('⚠️ Bu fiş ekstrede ZATEN görünüyor.\n\n' + label + '\n\nYine de ikinci bir borç satırı eklensin mi? (mükerrer olabilir)')) return;
  if (!confirm(`${w.name || 'Bu toptancı'} ekstresine "Malzeme Fişi" borç satırı olarak yüklenecek:\n\n${label}\n\nOnaylıyor musunuz?`)) return;
  const curDebt = -(Number(w.balance) || 0);
  const addBal = confirm(`Mevcut sistem borcu: ₺${formatMoney(curDebt)}\n\nBu ₺${formatMoney(total)} tutar toptancı BAKİYESİNE de eklensin mi?\n\nTamam: bakiye de artar (fiş bakiyeye hiç yansımamışsa bunu seçin)\nİptal: sadece ekstre satırı eklenir, bakiye değişmez (borç bu fişi zaten içeriyorsa bunu seçin)`);
  try {
    if (addBal) await dbWholesalers.child(key).child('balance').transaction(cur => Math.round(((cur || 0) - total) * 100) / 100);
    await dbWholesalers.child(key).child('transactions').push({
      desc: 'Malzeme Fişi: ' + (r.fisNo || rid),
      amount: total,
      type: 'borc',
      date: ledgerTrFromIso(date, r.time ? r.time + ':00' : undefined)
    });
    const upd = {};
    if (!r.addedToDebt) upd.addedToDebt = true;
    if (item.sameName) upd.wholesalerKey = key;   // fiş bu toptancıya bağlanır
    if (Object.keys(upd).length) {
      await dbGoodsReceipts.child(date).child(rid).update(upd);
      Object.assign(r, upd);
      item.sameName = false;
    }
    showToast('Fiş ekstreye yüklendi.');
    renderLedgerReceipts();
  } catch (e) {
    console.error(e);
    alert('Fiş ekstreye yüklenirken hata oluştu: ' + ((e && e.message) || e));
  }
}

function ledgerNav(dir) {
  const keys = Object.keys(wholesalersData).sort((a, b) => (wholesalersData[a].name || '').localeCompare(wholesalersData[b].name || '', 'tr-TR'));
  if (keys.length < 2) return;
  const idx = keys.indexOf(activeWholesalerKey);
  const nextKey = keys[(idx + dir + keys.length) % keys.length];
  openHistory(nextKey, wholesalersData[nextKey].name);
}

function loadHistory(key) {
  ledgerState = { selectedId: null, filterText: '', filterType: '', formMode: null, editId: null, data: {} };
  buildLedgerShell(key);
  loadLedgerReceipts(key);
  let first = true;
  dbWholesalers.child(key).child('transactions').on('value', snap => {
    if (key !== activeWholesalerKey) return;
    ledgerState.data = snap.val() || {};
    renderLedger(first);
    first = false;
  });
}

function ledgerOpenForm(mode) {
  if (currentRole !== 'admin' || !activeWholesalerKey) return;
  let t = null;
  if (mode === 'edit') {
    const id = ledgerState.selectedId;
    t = id ? ledgerState.data[id] : null;
    if (!t) { alert('Değiştirmek için önce listeden bir satır seçin.'); return; }
    ledgerState.editId = id;
  }
  ledgerState.formMode = mode;
  const iso = t ? (ledgerIsoFromTr(t.date) || new Date().toISOString().slice(0, 10)) : new Date().toISOString().slice(0, 10);
  const box = document.getElementById('ledger-form-box');
  box.innerHTML = `
    <div class="ledger-form">
      <div style="font-weight:800; margin-bottom:8px;">${mode === 'add' ? '➕ Yeni Hareket Ekle' : '✏️ Seçili Hareketi Değiştir'}</div>
      <div class="form-row">
        <div><label>Tarih</label><input type="date" id="lf-date" value="${iso}"></div>
        <div><label>Tür</label>
          <select id="lf-type">
            <option value="borc" ${(!t || t.type === 'borc') ? 'selected' : ''}>Borç Dekontu (borçlan)</option>
            <option value="odeme" ${(t && t.type !== 'borc') ? 'selected' : ''}>Ödeme (yaptığımız ödeme)</option>
          </select></div>
      </div>
      <div class="form-row">
        <div style="flex:2;"><label>Açıklama</label><input type="text" id="lf-desc" value="${ledgerEsc(t ? t.desc : '')}" placeholder="Örn: Mal alımı / Havale / Nakit ödeme"></div>
        <div><label>Tutar (₺)</label><input type="number" id="lf-amount" step="0.01" value="${t ? (Number(t.amount) || 0) : ''}" placeholder="0.00"></div>
      </div>
      <div style="display:flex; gap:8px; margin-top:8px;">
        <button class="btn btn-success btn-sm" onclick="ledgerSaveForm()">💾 Kaydet</button>
        <button class="btn btn-dark btn-sm" onclick="ledgerCloseForm()">Vazgeç</button>
      </div>
    </div>`;
  document.getElementById('lf-desc').focus();
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function ledgerCloseForm() {
  ledgerState.formMode = null; ledgerState.editId = null;
  const box = document.getElementById('ledger-form-box');
  if (box) box.innerHTML = '';
}

async function ledgerSaveForm() {
  if (currentRole !== 'admin' || !activeWholesalerKey) return;
  const key = activeWholesalerKey;
  const iso = document.getElementById('lf-date').value;
  const type = document.getElementById('lf-type').value;
  const desc = document.getElementById('lf-desc').value.trim();
  const amount = parseFloat(document.getElementById('lf-amount').value);
  if (!iso || !desc || isNaN(amount) || amount <= 0) { alert('Lütfen tarih, açıklama ve geçerli bir tutar girin.'); return; }
  const effect = (tp, amt) => (tp === 'borc' ? -amt : amt);   // bakiye: borç = eksi, ödeme = artı
  const round2 = (n) => Math.round(n * 100) / 100;
  try {
    if (ledgerState.formMode === 'add') {
      await dbWholesalers.child(key).child('balance').transaction(cur => round2((cur || 0) + effect(type, amount)));
      await dbWholesalers.child(key).child('transactions').push({ desc, amount, type, date: ledgerTrFromIso(iso) });
      showToast('Hareket eklendi.');
    } else {
      const id = ledgerState.editId;
      const old = ledgerState.data[id];
      if (!old) { alert('Hareket bulunamadı (silinmiş olabilir).'); return; }
      const delta = effect(type, amount) - effect(old.type === 'borc' ? 'borc' : 'odeme', Number(old.amount) || 0);
      const oldTime = (String(old.date || '').match(/\d{1,2}:\d{2}(?::\d{2})?/) || [null])[0];
      const date = ledgerIsoFromTr(old.date) === iso ? old.date : ledgerTrFromIso(iso, oldTime || '00:00:00');
      if (Math.abs(delta) > 0.0001) {
        await dbWholesalers.child(key).child('balance').transaction(cur => round2((cur || 0) + delta));
      }
      await dbWholesalers.child(key).child('transactions').child(id).update({ desc, amount, type, date, editedAt: new Date().toLocaleString('tr-TR') });
      showToast('Hareket güncellendi ve bakiye düzeltildi.');
    }
    ledgerCloseForm();
  } catch (e) {
    alert('Kaydedilemedi: ' + (e && e.message ? e.message : e));
  }
}

function ledgerDeleteSelected() {
  if (currentRole !== 'admin') return;
  const id = ledgerState.selectedId;
  if (!id || !ledgerState.data[id]) { alert('Silmek için önce listeden bir satır seçin.'); return; }
  deleteWholesalerTransaction(id);
}

function printLedger() {
  const key = activeWholesalerKey;
  if (!key) return;
  const w = wholesalersData[key] || {};
  const all = getLedgerSorted();
  let sumB = 0, sumO = 0;
  all.forEach(r => { if (r.type === 'borc') sumB += r.amount; else sumO += r.amount; });
  const balanceDebt = -(Number(w.balance) || 0);
  const opening = Math.round((balanceDebt - (sumB - sumO)) * 100) / 100;
  const totB = sumB + (opening > 0 ? opening : 0), totO = sumO + (opening < 0 ? -opening : 0);
  const runMap = ledgerRunningDebt(all, opening);
  const rows = (Math.abs(opening) > 0.005 ? `<tr><td>-</td><td>Devir</td><td>Devreden / önceki bakiye</td><td class="n">${opening > 0 ? ledgerMoney(opening) : ''}</td><td class="n">${opening < 0 ? ledgerMoney(-opening) : ''}</td><td class="n"><b>${ledgerDebtText(opening)}</b></td></tr>` : '') +
    all.map(r => `<tr><td>${ledgerEsc(ledgerDateOnly(r.t.date))}</td><td>${r.type === 'borc' ? 'Borç Dekontu' : 'Ödeme'}</td><td>${ledgerEsc(r.t.desc)}</td><td class="n">${r.type === 'borc' ? ledgerMoney(r.amount) : ''}</td><td class="n">${r.type === 'odeme' ? ledgerMoney(r.amount) : ''}</td><td class="n"><b>${ledgerDebtText(runMap[r.id])}</b></td></tr>`).join('');
  const logo = (typeof SENET_LOGO_SRC !== 'undefined') ? `<img src="${SENET_LOGO_SRC}" style="width:22mm;height:22mm;object-fit:cover;border-radius:2mm;">` : '';
  const win = window.open('', '_blank');
  if (!win) { alert('Yazdırma penceresi engellendi. Tarayıcıdan bu site için açılır pencerelere izin verin.'); return; }
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${ledgerEsc(w.name)} - Cari Ekstre</title>
    <style>@page{size:A4;margin:12mm} body{font-family:Arial,sans-serif;color:#111;font-size:12px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .h{display:flex;align-items:center;gap:6mm;border-bottom:2px solid #26282B;padding-bottom:4mm;margin-bottom:4mm}
    h1{margin:0;font-size:18px;letter-spacing:1px} .sub{color:#555;font-size:11px;margin-top:1mm}
    table{width:100%;border-collapse:collapse} th{background:#26282B;color:#fff;text-align:left;padding:5px 6px;font-size:11px} td{padding:4px 6px;border-bottom:1px solid #ddd}
    .n{text-align:right;white-space:nowrap} tr{page-break-inside:avoid} .t{margin-top:5mm;display:flex;justify-content:flex-end;gap:10mm;font-size:13px}</style></head><body>
    <div class="h">${logo}<div><h1>${ledgerEsc(w.name)}</h1><div class="sub">Cari Hesap Ekstresi — REYHANİ CAM HIRDAVAT — ${new Date().toLocaleDateString('tr-TR')}</div></div></div>
    <table><thead><tr><th style="width:80px">Tarih</th><th style="width:90px">Tür</th><th>Açıklama</th><th class="n" style="width:100px">Borç</th><th class="n" style="width:100px">Alacak</th><th class="n" style="width:110px">Toplam Borç</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="t"><span>T. Borç: <b>${ledgerMoney(totB)}</b></span><span>T. Alacak: <b>${ledgerMoney(totO)}</b></span><span>Bakiye: <b>${ledgerMoney(Math.abs(balanceDebt))} ${balanceDebt > 0 ? '(Borç)' : (balanceDebt < 0 ? '(Alacak)' : '')}</b></span></div>
    </body></html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 400);
}

// Mükerrer/hatalı bir hareketi (örn. aynı fiş 4 kere kaydedilince oluşan 3 fazladan
// "borç" girişi) silmek ve bakiyeyi otomatik olarak düzeltmek için.
async function deleteWholesalerTransaction(tId) {
  if (currentRole !== 'admin' || !activeWholesalerKey) return;
  const key = activeWholesalerKey;
  const snap = await dbWholesalers.child(key).child('transactions').child(tId).once('value');
  const t = snap.val();
  if (!t) { showToast("İşlem bulunamadı (zaten silinmiş olabilir)."); return; }

  const ok = confirm(`Bu hareketi silmek istediğinize emin misiniz?\n\n${t.desc}\n${t.type === 'borc' ? '+' : '-'}₺${formatMoney(t.amount)}  (${t.date})\n\nSilindiğinde bu tutar bakiyeden geri alınacak/eklenecek.`);
  if (!ok) return;

  // 'borc' eklenirken bakiye düşürülmüştü (cur - amount); silince tersine bakiyeye geri ekliyoruz.
  // 'odeme' eklenirken bakiye artırılmıştı (cur + amount); silince tersine bakiyeden düşüyoruz.
  const reverseMult = t.type === 'borc' ? 1 : -1;
  dbWholesalers.child(key).child('balance').transaction(cur => (cur || 0) + (Number(t.amount) || 0) * reverseMult, (err) => {
    if (err) { showToast("Bakiye güncellenemedi: " + err.message); return; }
    dbWholesalers.child(key).child('transactions').child(tId).remove(() => {
      showToast("Hareket silindi ve bakiye düzeltildi.");
    });
  });
}

function setWholesalerBalanceManually() {
  if (currentRole !== 'admin' || !activeWholesalerKey) return;
  const input = document.getElementById('h-manual-balance');
  const newBalance = parseFloat(input.value);
  if (isNaN(newBalance)) { alert("Lütfen geçerli bir tutar girin."); return; }

  const w = wholesalersData[activeWholesalerKey] || {};
  const oldBalance = w.balance || 0;
  if (newBalance === oldBalance) { showToast("Bakiye zaten bu tutarda."); return; }

  const ok = confirm(`Mevcut bakiye: ₺${formatMoney(oldBalance)}\nYeni bakiye: ₺${formatMoney(newBalance)}\n\nBakiyeyi doğrudan bu tutara eşitlemek istediğinize emin misiniz?`);
  if (!ok) return;

  const date = new Date().toLocaleString('tr-TR');
  dbWholesalers.child(activeWholesalerKey).child('balance').set(newBalance, (err) => {
    if (err) { showToast("Bakiye güncellenemedi: " + err.message); return; }
    // Şeffaflık için hareket geçmişine de bir düzeltme kaydı düşelim
    dbWholesalers.child(activeWholesalerKey).child('transactions').push({
      desc: `Manuel Düzeltme (₺${formatMoney(oldBalance)} → ₺${formatMoney(newBalance)})`,
      amount: Math.abs(newBalance - oldBalance),
      type: newBalance < oldBalance ? 'borc' : 'odeme',
      date
    }, () => {
      showToast("Bakiye manuel olarak güncellendi.");
    });
  });
}

function addTransaction() {
  if (currentRole !== 'admin' || !activeWholesalerKey) return;
  const desc = document.getElementById('h-desc').value.trim();
  const amount = parseFloat(document.getElementById('h-amount').value);
  const type = document.getElementById('h-type').value;
  if(!desc || isNaN(amount) || amount <= 0) { alert("Lütfen geçerli açıklama ve tutar girin."); return; }
  const date = new Date().toLocaleString('tr-TR');
  const mult = type === 'borc' ? -1 : 1;

  dbWholesalers.child(activeWholesalerKey).child('balance').transaction(cur => (cur || 0) + (amount * mult), (err) => {
    if (err) return;
    dbWholesalers.child(activeWholesalerKey).child('transactions').push({ desc, amount, type, date }, err2 => {
      if(!err2) {
        showToast("İşlem eklendi.");
        document.getElementById('h-desc').value = '';
        document.getElementById('h-amount').value = '';
      }
    });
  });
}

// ============================================================
// Z RAPORU
// ============================================================

// Depo sayım tutanağı — sabit, önceden hazırlanmış boş form (base64 gömülü PDF).
// İşçilere dağıtmak için her sayımda buradan indirilir.
const SAYIM_TUTANAGI_PDF_BASE64 = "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";

function downloadSayimTutanagi() {
  const link = document.createElement('a');
  link.href = "data:application/pdf;base64," + SAYIM_TUTANAGI_PDF_BASE64;
  link.download = "Depo_Sayim_Tutanagi_Reyhani.pdf";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast("Sayım tutanağı indirildi.");
}

function generateDailyZReport() {
  if(currentRole !== 'admin') { alert("Sadece yönetici Z raporu oluşturabilir."); return; }
  const dateStr = new Date().toISOString().slice(0, 10);
  const timeStr = new Date().toLocaleTimeString('tr-TR');
  
  let totalSales = 0;
  if (globalPastOrders) {
    Object.values(globalPastOrders).forEach(o => {
      if (o.date === dateStr) {
        totalSales += o.orderData.total;
      }
    });
  }
  
  const reportData = {
    date: dateStr,
    time: timeStr,
    malGirisi: 0,
    malCikisi: 0,
    paraGirisi: totalSales,
    paraCikisi: 0,
    movements: movementsData[dateStr] || {},
    createdBy: getActorLabel()
  };

  dbZReports.child(dateStr).set(reportData, (err) => {
    if(!err) {
      showToast("Bugünün Z Raporu oluşturuldu ve arşivlendi!");
    } else {
      alert("Z Raporu oluşturulurken hata oluştu.");
    }
  });
}

async function downloadZReportByDate(dateStr) {
  const report = globalZReports[dateStr];
  if(!report) { alert("Rapor bulunamadı."); return; }
  
  const dataRow = [["Saat", "Ürün Kodu", "Ürün Adı", "Değişim", "İşlem Tipi"]];
  if(report.movements) {
    Object.values(report.movements).forEach(m => {
      dataRow.push([m.time, m.code, m.name, m.change, m.type]);
    });
  } else {
    dataRow.push(["", "", "Bu tarihte hareket yok", "", ""]);
  }
  
  dataRow.push(["", "", "", "", ""]);
  dataRow.push(["ÖZET BİLGİLER", "", "", "", ""]);
  dataRow.push(["Para Girişi (Satışlar)", "₺" + report.paraGirisi, "", "", ""]);
  
  const ws = XLSX.utils.aoa_to_sheet(dataRow);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Z Raporu " + dateStr);
  
  await saveExcelFile(wb, `Reyhani_Z_Raporu_${dateStr}.xlsx`);
}

// ============================================================
// AI GÜNLÜK SATIŞ RAPORU (Raporlar sekmesi)
// Fotoğraftaki satış satırlarını (ürün, adet, tutar) Gemini ile okur,
// düzenlenebilir tabloya döker, günlük toplamı hesaplar ve Firebase'e kaydeder.
// ============================================================
const dbAiSalesReports = dbRoot.child('ai_sales_reports');
let aiSalesRows = [];          // {name, qty, amount, customer}
let aiSalesDeclaredTotals = []; // kağıtta yazan genel toplamlar (varsa) — kontrol için
let aiSalesDirty = false;
let globalAiSalesReports = {};
let aiSalesDate = null;         // ekrandaki raporun KAYDEDİLECEĞİ tarih (null = bugün)
let aiSalesEditingDate = null;  // ekrana yüklenen kayıtlı raporun tarihi (null = yeni rapor)
let aiSalesExpanded = {};       // kayıtlı raporlar listesinde açık olan detaylar
let aiSalesLedgerOpen = {};     // müşteri defterinde açık olan müşteriler

// Yerel (Türkiye) saatine göre bugünün tarihi — gece yarısından sonra bir önceki güne yazılmasın
function aiSalesToday() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
function aiSalesCurDate() { return aiSalesDate || aiSalesToday(); }
function aiSalesRound(n) { return Math.round(((parseFloat(n) || 0) + Number.EPSILON) * 100) / 100; }
function aiSalesFmtDate(d) {
  const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : String(d || '');
}

function aiSalesParseNum(v) {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  let s = String(v == null ? '' : v).replace(/[^\d.,-]/g, '');
  if (!s) return 0;
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
  else if (s.includes(',')) s = s.replace(',', '.');
  const n = parseFloat(s);
  return isFinite(n) ? n : 0;
}

function aiSalesTotal() {
  return aiSalesRows.reduce((t, r) => t + (parseFloat(r.amount) || 0), 0);
}

// Kayıtlı (tanınan) müşteriler arasında bu isimle eşleşeni bulur; yoksa '' döner
function aiSalesKnownCustomer(name) {
  const n = (typeof normCust === 'function') ? normCust(name) : String(name || '').trim().toLowerCase();
  if (!n) return '';
  const list = Object.values(typeof customersData !== 'undefined' ? (customersData || {}) : {});
  for (const c of list) { if (c && c.name && normCust(c.name) === n) return c.name; }
  return '';
}

// Satırları müşteri adına göre gruplar: [{key, name, count, total, items:[]}]
function aiSalesGroupByCustomer(rows) {
  const map = {};
  (rows || []).forEach(r => {
    const cn = String(r.customer || '').trim();
    if (!cn) return;
    const key = (typeof normCust === 'function' ? normCust(cn) : cn.toLowerCase()) || cn.toLowerCase();
    if (!map[key]) map[key] = { key, name: cn, count: 0, total: 0, items: [] };
    map[key].count++;
    map[key].total += parseFloat(r.amount) || 0;
    map[key].items.push(r);
  });
  return Object.values(map).sort((a, b) => b.total - a.total);
}

function aiSalesRefreshCustomerDatalist() {
  let dl = document.getElementById('ai-sales-customer-datalist');
  if (!dl) { dl = document.createElement('datalist'); dl.id = 'ai-sales-customer-datalist'; document.body.appendChild(dl); }
  dl.innerHTML = Object.values(typeof customersData !== 'undefined' ? (customersData || {}) : {})
    .map(c => c && c.name ? `<option value="${escHtml(c.name)}"></option>` : '').join('');
}

function aiSalesSummaryHtml() {
  const total = aiSalesTotal();
  const groups = aiSalesGroupByCustomer(aiSalesRows);
  const custTotal = groups.reduce((t, g) => t + g.total, 0);
  let warn = '';
  const declared = aiSalesDeclaredTotals.filter(t => t > 0);
  if (declared.length) {
    const dsum = declared.reduce((a, b) => a + b, 0);
    if (Math.abs(dsum - total) > 0.5) {
      warn = `<div style="font-size:12px; color:var(--rust); margin-top:6px;">⚠️ Kağıtta yazan genel toplam (₺${formatMoney(dsum)}) ile okunan satırların toplamı (₺${formatMoney(total)}) farklı. Satırları kontrol edin.</div>`;
    } else {
      warn = `<div style="font-size:12px; color:var(--success); margin-top:6px;">✅ Satır toplamı kağıttaki genel toplamla uyuşuyor.</div>`;
    }
  }
  let custHtml = '';
  if (groups.length) {
    custHtml = `<div style="margin-top:10px; padding:10px; border:1px dashed var(--steel-line); border-radius:6px;">
      <div style="font-family:'Oswald'; font-size:14px; margin-bottom:6px;">👤 MÜŞTERİ ADINA ALINANLAR <span style="font-size:12px; color:var(--steel);">(₺${formatMoney(custTotal)} • diğer satışlar: ₺${formatMoney(total - custTotal)})</span></div>
      ${groups.map(g => `<div style="display:flex; justify-content:space-between; gap:8px; font-size:13px; padding:2px 0;"><span>${escHtml(g.name)} <span style="color:var(--steel); font-size:11px;">(${g.count} kalem)</span></span><strong>₺${formatMoney(g.total)}</strong></div>`).join('')}
    </div>`;
  }
  return `<div style="font-family:'Oswald'; font-size:18px;">📊 Gün İçi Toplam Satış: <span style="color:var(--success);">₺${formatMoney(total)}</span> <span style="font-size:12px; color:var(--steel);">(${aiSalesRows.length} satır)</span></div>${warn}${custHtml}`;
}

function aiSalesRefreshSummary() {
  const el = document.getElementById('ai-sales-summary');
  if (el) el.innerHTML = aiSalesSummaryHtml();
  const d = document.getElementById('ai-sales-dirty');
  if (d) d.style.display = aiSalesDirty ? 'inline' : 'none';
}

function aiSalesCustFlagHtml(name) {
  const v = String(name || '').trim();
  if (!v) return '';
  return aiSalesKnownCustomer(v) ? '<span title="Kayıtlı müşteri" style="color:var(--success);">✓</span>' : '<span title="Kayıtlı müşteri listesinde yok (yine de kaydedilir)" style="color:var(--rust);">!</span>';
}

function renderAiSalesReview() {
  const box = document.getElementById('ai-sales-review');
  if (!box) return;
  aiSalesRefreshCustomerDatalist();
  if (!aiSalesRows.length) { box.style.display = 'none'; box.innerHTML = ''; return; }
  box.style.display = 'block';
  const inp = 'width:100%; box-sizing:border-box;';
  const rowsHtml = aiSalesRows.map((r, i) => {
    const unit = r.qty > 0 ? aiSalesRound(r.amount / r.qty) : 0;
    return `
    <tr style="border-bottom:1px solid var(--steel-line);">
      <td style="padding:3px; color:var(--steel); font-size:11px;">${i + 1}</td>
      <td style="padding:3px;"><input type="text" id="aisr-name-${i}" value="${escHtml(r.name)}" onchange="updateAiSalesRow(${i}, 'name', this.value)" style="${inp} min-width:150px;"></td>
      <td style="padding:3px;"><input type="number" step="any" id="aisr-qty-${i}" value="${r.qty}" onchange="updateAiSalesRow(${i}, 'qty', this.value)" style="width:64px;"></td>
      <td style="padding:3px;"><input type="number" step="any" id="aisr-unit-${i}" value="${unit}" onchange="updateAiSalesRow(${i}, 'unit', this.value)" style="width:84px;"></td>
      <td style="padding:3px;"><input type="number" step="any" id="aisr-amt-${i}" value="${r.amount}" onchange="updateAiSalesRow(${i}, 'amount', this.value)" style="width:92px;"></td>
      <td style="padding:3px; white-space:nowrap;"><input type="text" id="aisr-cust-${i}" list="ai-sales-customer-datalist" placeholder="(boş = normal satış)" value="${escHtml(r.customer || '')}" onchange="updateAiSalesRow(${i}, 'customer', this.value)" style="width:150px;"> <span id="aisr-flag-${i}">${aiSalesCustFlagHtml(r.customer)}</span></td>
      <td style="padding:3px; white-space:nowrap;">
        <button class="btn btn-sm" title="Satırı kopyala" onclick="duplicateAiSalesRow(${i})" style="width:auto;">⧉</button>
        <button class="btn btn-sm" title="Satırı sil" onclick="removeAiSalesRow(${i})" style="width:auto;">🗑️</button>
      </td>
    </tr>`;
  }).join('');

  const editBanner = aiSalesEditingDate
    ? `<div style="background:rgba(245,158,11,.12); border:1px solid #F59E0B; border-radius:6px; padding:8px 10px; font-size:13px; margin-bottom:10px; text-align:left;">✏️ <strong>${escHtml(aiSalesFmtDate(aiSalesEditingDate))}</strong> tarihli kayıtlı raporu düzenliyorsunuz. Kaydettiğinizde aynı rapor güncellenir.</div>`
    : '';
  box.innerHTML = `
    ${editBanner}
    <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap; margin-bottom:8px; text-align:left;">
      <label style="font-size:13px;">📅 Rapor tarihi:
        <input type="date" id="ai-sales-date" value="${aiSalesCurDate()}" onchange="setAiSalesDate(this.value)" style="width:auto;">
      </label>
      <span id="ai-sales-dirty" style="display:${aiSalesDirty ? 'inline' : 'none'}; font-size:12px; color:#F59E0B;">● Kaydedilmemiş değişiklik var</span>
    </div>
    <div style="overflow-x:auto;">
      <table style="width:100%; border-collapse:collapse; font-size:13px; text-align:left;">
        <thead><tr style="border-bottom:1px solid var(--steel-line);"><th>#</th><th>Malzeme</th><th>Adet</th><th>Birim ₺</th><th>Tutar (₺)</th><th>Müşteri Adına</th><th></th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
    <div style="font-size:11px; color:var(--steel); margin-top:4px; text-align:left;">İpucu: Adeti değiştirirseniz tutar birim fiyata göre yeniden hesaplanır; birim fiyatı veya tutarı doğrudan da düzeltebilirsiniz.</div>
    <div id="ai-sales-summary" style="margin-top:10px; text-align:left;">${aiSalesSummaryHtml()}</div>
    <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px;">
      <button class="btn btn-success" onclick="saveAiSalesReport()">💾 ${aiSalesEditingDate ? 'Değişiklikleri Kaydet' : 'Raporu Kaydet'} (${escHtml(aiSalesFmtDate(aiSalesCurDate()))})</button>
      <button class="btn btn-dark" onclick="downloadAiSalesExcel(null)">📊 Excel İndir</button>
      <button class="btn btn-sm" onclick="clearAiSalesRows()" style="width:auto;">${aiSalesEditingDate ? 'Düzenlemeyi Bırak' : 'Temizle'}</button>
    </div>`;
}

function aiSalesSetStatus(msg, color) {
  const el = document.getElementById('ai-sales-status');
  if (!el) return;
  if (!msg) { el.style.display = 'none'; return; }
  el.style.display = 'block';
  el.style.color = color || '#F59E0B';
  el.innerHTML = msg;
}

function setAiSalesDate(v) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v || '')) { renderAiSalesReview(); return; }
  aiSalesDate = v;
  aiSalesDirty = true;
  renderAiSalesReview();
}

// Odağı kaybettirmeden (sekmeyle diğer kutuya geçilebilsin diye) satırı yerinde günceller
function updateAiSalesRow(i, field, val) {
  const r = aiSalesRows[i]; if (!r) return;
  if (field === 'name') {
    r.name = String(val || '').trim();
  } else if (field === 'customer') {
    let v = String(val || '').trim();
    const known = aiSalesKnownCustomer(v);
    if (known) v = known;               // yazım farkı olsa da kayıtlı müşteri adına çevir
    r.customer = v;
    const ci = document.getElementById('aisr-cust-' + i); if (ci) ci.value = v;
    const fl = document.getElementById('aisr-flag-' + i); if (fl) fl.innerHTML = aiSalesCustFlagHtml(v);
  } else if (field === 'qty') {
    const unit = r.qty > 0 ? r.amount / r.qty : 0;
    r.qty = aiSalesParseNum(val);
    if (unit > 0 && r.qty > 0) r.amount = aiSalesRound(unit * r.qty);
  } else if (field === 'unit') {
    const u = aiSalesParseNum(val);
    r.amount = aiSalesRound(u * (r.qty > 0 ? r.qty : 1));
  } else if (field === 'amount') {
    r.amount = aiSalesParseNum(val);
  }
  aiSalesDirty = true;
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  set('aisr-qty-' + i, r.qty);
  set('aisr-amt-' + i, r.amount);
  set('aisr-unit-' + i, r.qty > 0 ? aiSalesRound(r.amount / r.qty) : 0);
  aiSalesRefreshSummary();
}
function removeAiSalesRow(i) { aiSalesRows.splice(i, 1); aiSalesDirty = true; renderAiSalesReview(); }
function duplicateAiSalesRow(i) {
  const r = aiSalesRows[i]; if (!r) return;
  aiSalesRows.splice(i + 1, 0, { ...r });
  aiSalesDirty = true; renderAiSalesReview();
}
function addAiSalesRow(forCustomer) {
  aiSalesRows.push({ name: '', qty: 1, amount: 0, customer: '' });
  aiSalesDirty = true;
  renderAiSalesReview();
  const idx = aiSalesRows.length - 1;
  const el = document.getElementById((forCustomer ? 'aisr-cust-' : 'aisr-name-') + idx);
  if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); }
}
function clearAiSalesRows() {
  if (aiSalesRows.length && aiSalesDirty && !confirm('Kaydedilmemiş değişiklikler var, ekrandaki satırlar kapatılsın mı? (Kayıtlı raporlar silinmez.)')) return;
  aiSalesRows = []; aiSalesDeclaredTotals = []; aiSalesDirty = false;
  aiSalesDate = null; aiSalesEditingDate = null;
  aiSalesSetStatus('');
  renderAiSalesReview();
}

async function processAiSalesPhotos(event) {
  const files = Array.from(event.target.files || []);
  event.target.value = '';
  if (!files.length) return;
  if (currentRole !== 'admin' && currentRole !== 'staff') { alert('Bu işlem için yetkiniz yok.'); return; }

  let apiKey = getGeminiApiKey();
  if (!apiKey) {
    apiKey = prompt('Bu özelliği kullanabilmek için Google API Anahtarınızı girmelisiniz:');
    if (!apiKey) return;
    saveGeminiApiKey(apiKey);
  }

  const prompt1 = "Görsel, bir hırdavat/nalburiye/cam mağazasında gün içinde yapılan satışların EL YAZISI veya BASILI listesidir (malzeme adı ve satış tutarı). Her satış satırını tespit et: name (malzeme adı, ölçüsüyle birlikte), qty (adet; yazmıyorsa 1), amount (o satırın TL cinsinden TOPLAM tutarı, sadece sayı; birim fiyat ve adet ayrı yazıyorsa adet x birim fiyatı hesapla). Kağıtta bir GENEL TOPLAM yazıyorsa onu total alanına sayı olarak yaz, yoksa 0 yaz. Okunamayan/belirsiz tutarı UYDURMA: o satırın amount değerini 0 yap. Satır olmayan başlık/tarih/imza gibi yazıları satır sayma. SADECE geçerli bir JSON nesnesi döndür, başka açıklama veya markdown ekleme. Örnek: {\"items\":[{\"name\":\"Dirsek 50\",\"qty\":3,\"amount\":150},{\"name\":\"Silikon Beyaz\",\"qty\":1,\"amount\":85.5}],\"total\":235.5}";

  let added = 0, failed = 0;
  for (let n = 0; n < files.length; n++) {
    aiSalesSetStatus(`⏳ Fotoğraf okunuyor (${n + 1}/${files.length})...`);
    try {
      const dataUrl = await compressImageFile(files[n], 1600, 0.8);
      const pureBase64 = dataUrl.split(',')[1];
      const apiUrl = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=" + encodeURIComponent(apiKey.trim());
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt1 }, { inlineData: { mimeType: 'image/jpeg', data: pureBase64 } }] }] })
      });
      const data = await response.json();
      if (data.error) throw new Error(data.error.message);
      const txt = data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts[0] && data.candidates[0].content.parts[0].text;
      if (!txt) throw new Error('Yapay zeka görselden veri okuyamadı.');
      const parsed = JSON.parse(txt.replace(/```(?:json)?/gi, '').replace(/```/g, '').trim());
      const items = Array.isArray(parsed) ? parsed : (parsed.items || []);
      items.forEach(it => {
        const name = String(it.name || '').trim();
        if (!name) return;
        aiSalesRows.push({ name, qty: aiSalesParseNum(it.qty) || 1, amount: aiSalesParseNum(it.amount), customer: '' });
        added++;
      });
      if (parsed && parsed.total) aiSalesDeclaredTotals.push(aiSalesParseNum(parsed.total));
      aiSalesDirty = true;
    } catch (err) {
      failed++;
      console.error('AI satış fotoğrafı okunamadı:', err);
      aiSalesSetStatus('❌ Okunamadı: ' + (typeof friendlyAIErrorMessage === 'function' ? friendlyAIErrorMessage(err) : err.message), '#EF4444');
    }
  }
  renderAiSalesReview();
  if (added) {
    const zeroCount = aiSalesRows.filter(r => !r.amount).length;
    aiSalesSetStatus(`✅ ${added} satır okundu.${zeroCount ? ` ⚠️ ${zeroCount} satırın tutarı 0 — kontrol edin.` : ''}${failed ? ` (${failed} fotoğraf okunamadı)` : ''} Kaydetmeden önce değerleri kontrol edin.`, '#10B981');
  } else if (!failed) {
    aiSalesSetStatus('⚠️ Fotoğrafta satış satırı bulunamadı.', '#F59E0B');
  }
}

function aiSalesCleanRows() {
  return aiSalesRows.filter(r => r.name).map(r => ({
    name: r.name, qty: r.qty || 0, amount: r.amount || 0, customer: String(r.customer || '').trim()
  }));
}

function saveAiSalesReport() {
  if (!aiSalesRows.length) { alert('Kaydedilecek satır yok.'); return; }
  const clean = aiSalesCleanRows();
  if (!clean.length) { alert('Malzeme adı boş olan satırlar kaydedilemez.'); return; }
  const dateStr = aiSalesCurDate();
  const old = aiSalesEditingDate;
  const existing = globalAiSalesReports[dateStr];
  if (old && old !== dateStr) {
    if (existing && !confirm(`${aiSalesFmtDate(dateStr)} tarihinde zaten bir rapor var (₺${formatMoney(existing.total || 0)}). Bu rapor oraya TAŞINIP onun yerine geçsin mi? (${aiSalesFmtDate(old)} kaydı silinir)`)) return;
    if (!existing && !confirm(`Bu rapor ${aiSalesFmtDate(old)} tarihinden ${aiSalesFmtDate(dateStr)} tarihine TAŞINACAK (eski tarihteki kayıt silinir). Devam edilsin mi?`)) return;
  } else if (!old && existing) {
    if (!confirm(`${aiSalesFmtDate(dateStr)} için kayıtlı bir AI satış raporu var (₺${formatMoney(existing.total || 0)}). Ekrandaki satırlarla DEĞİŞTİRİLSİN mi?`)) return;
  }
  const src = (old && globalAiSalesReports[old]) || existing || {};
  const groups = aiSalesGroupByCustomer(clean);
  const report = {
    date: dateStr,
    time: new Date().toLocaleTimeString('tr-TR'),
    items: clean,
    total: clean.reduce((t, r) => t + r.amount, 0),
    customerTotals: groups.map(g => ({ name: g.name, count: g.count, total: aiSalesRound(g.total) })),
    createdBy: src.createdBy || getActorLabel(),
    createdTime: src.createdTime || new Date().toLocaleTimeString('tr-TR')
  };
  if (src.createdBy) { report.updatedBy = getActorLabel(); report.updatedAt = new Date().toLocaleString('tr-TR'); }
  const ops = {};
  ops[dateStr] = report;
  if (old && old !== dateStr) ops[old] = null;
  dbAiSalesReports.update(ops, (err) => {
    if (err) { alert('Rapor kaydedilemedi: ' + (err.message || err)); return; }
    aiSalesDirty = false;
    aiSalesEditingDate = dateStr;
    aiSalesDate = dateStr;
    renderAiSalesReview();
    showToast('AI satış raporu kaydedildi!');
  });
}

function deleteAiSalesReport(dateStr) {
  const rep = globalAiSalesReports[dateStr]; if (!rep) return;
  if (currentRole !== 'admin') { alert('Rapor silmek için yönetici yetkisi gerekir.'); return; }
  if (!confirm(`${aiSalesFmtDate(dateStr)} tarihli AI satış raporu (₺${formatMoney(rep.total || 0)}) KALICI olarak silinsin mi?`)) return;
  dbAiSalesReports.child(dateStr).remove((err) => {
    if (err) { alert('Silinemedi: ' + (err.message || err)); return; }
    if (aiSalesEditingDate === dateStr) { aiSalesRows = []; aiSalesEditingDate = null; aiSalesDate = null; aiSalesDirty = false; renderAiSalesReview(); }
    showToast('Rapor silindi.');
  });
}

function toggleAiSalesDetail(dateStr) {
  aiSalesExpanded[dateStr] = !aiSalesExpanded[dateStr];
  renderAiSalesSavedList();
}

async function downloadAiSalesExcel(dateStr) {
  let rows, total, label;
  if (dateStr) {
    const rep = globalAiSalesReports[dateStr];
    if (!rep) { alert('Rapor bulunamadı.'); return; }
    rows = rep.items || []; total = rep.total || 0; label = dateStr;
  } else {
    rows = aiSalesRows; total = aiSalesTotal(); label = aiSalesCurDate();
  }
  const aoa = [['Malzeme', 'Adet', 'Birim Fiyat (₺)', 'Tutar (₺)', 'Müşteri Adına']];
  rows.forEach(r => aoa.push([r.name, r.qty, r.qty > 0 ? aiSalesRound(r.amount / r.qty) : 0, r.amount, r.customer || '']));
  aoa.push(['', '', '', '', '']);
  aoa.push(['GÜN İÇİ TOPLAM SATIŞ', '', '', total, '']);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), ('AI Satış ' + label).slice(0, 31));
  const groups = aiSalesGroupByCustomer(rows);
  if (groups.length) {
    const a2 = [['Müşteri', 'Malzeme', 'Adet', 'Tutar (₺)']];
    groups.forEach(g => {
      g.items.forEach(r => a2.push([g.name, r.name, r.qty, r.amount]));
      a2.push([g.name + ' TOPLAM', '', '', g.total]);
      a2.push(['', '', '', '']);
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(a2), 'Müşteri Adına');
  }
  await saveExcelFile(wb, `Reyhani_AI_Satis_Raporu_${label}.xlsx`);
}

// ---- Kayıtlı raporlar listesi (detay açılır, düzenle/sil) ----
function renderAiSalesSavedList() {
  const list = document.getElementById('ai-sales-saved-list');
  if (!list) return;
  const keys = Object.keys(globalAiSalesReports).sort().reverse();
  const isAdmin = (typeof currentRole !== 'undefined' && currentRole === 'admin');
  list.innerHTML = keys.length ? keys.map(d => {
    const rep = globalAiSalesReports[d] || {};
    const items = rep.items || [];
    const groups = aiSalesGroupByCustomer(items);
    const editing = aiSalesEditingDate === d;
    const open = !!aiSalesExpanded[d];
    const detail = open ? `<div style="width:100%; overflow-x:auto; margin-top:6px;">
        <table style="width:100%; border-collapse:collapse; font-size:12px;">
          <thead><tr style="text-align:left; border-bottom:1px solid var(--steel-line);"><th>Malzeme</th><th>Adet</th><th>Tutar</th><th>Müşteri</th></tr></thead>
          <tbody>${items.map(r => `<tr style="border-bottom:1px solid var(--steel-line);"><td>${escHtml(r.name)}</td><td>${r.qty}</td><td>₺${formatMoney(r.amount || 0)}</td><td>${escHtml(r.customer || '')}</td></tr>`).join('')}</tbody>
        </table></div>` : '';
    return `<div class="tag" style="margin-bottom:8px; display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px; ${editing ? 'border:1px solid #F59E0B;' : ''}">
      <div>
        <div class="tag-title">📅 ${escHtml(aiSalesFmtDate(rep.date || d))} ${editing ? '<span style="font-size:11px; color:#F59E0B;">(ekranda düzenleniyor)</span>' : ''}</div>
        <div style="font-size:12px; margin-top:4px;">${items.length} satır | Toplam: <strong style="color:var(--success);">₺${formatMoney(rep.total || 0)}</strong></div>
        ${groups.length ? `<div style="font-size:11px; color:var(--info); margin-top:3px;">👤 ${groups.map(g => escHtml(g.name) + ' ₺' + formatMoney(g.total)).join(' • ')}</div>` : ''}
        ${rep.createdBy ? `<div style="font-size:10px; color:var(--info); margin-top:2px;">📱 ${escHtml(rep.createdBy)}${rep.updatedBy ? ` • son düzenleme: ${escHtml(rep.updatedBy)}${rep.updatedAt ? ' (' + escHtml(rep.updatedAt) + ')' : ''}` : ''}</div>` : ''}
      </div>
      <div style="display:flex; gap:6px; flex-wrap:wrap;">
        <button class="btn btn-sm" onclick="toggleAiSalesDetail('${d}')" style="width:auto;">${open ? '🔼 Gizle' : '👁️ Detay'}</button>
        <button class="btn btn-sm" onclick="loadAiSalesReport('${d}')" style="width:auto;">✏️ Düzenle</button>
        <button class="btn btn-success btn-sm" onclick="downloadAiSalesExcel('${d}')" style="width:auto;">📊 Excel</button>
        ${isAdmin ? `<button class="btn btn-sm" onclick="deleteAiSalesReport('${d}')" style="width:auto;">🗑️</button>` : ''}
      </div>
      ${detail}
    </div>`;
  }).join('') : '<p style="color:var(--steel);font-size:13px;">Henüz kayıtlı AI satış raporu yok.</p>';
}

// ---- Müşteri defteri: tüm raporlardaki "müşteri adına alınanlar" isim altında toplanır ----
function aiSalesLedgerData() {
  const map = {};
  Object.keys(globalAiSalesReports).sort().reverse().forEach(d => {
    const rep = globalAiSalesReports[d] || {};
    (rep.items || []).forEach(r => {
      const cn = String(r.customer || '').trim(); if (!cn) return;
      const key = (typeof normCust === 'function' ? normCust(cn) : cn.toLowerCase()) || cn.toLowerCase();
      if (!map[key]) map[key] = { key, name: cn, total: 0, count: 0, lines: [] };
      map[key].total += parseFloat(r.amount) || 0;
      map[key].count++;
      map[key].lines.push({ date: d, name: r.name, qty: r.qty, amount: r.amount });
    });
  });
  return Object.values(map).sort((a, b) => b.total - a.total);
}

function renderAiSalesLedger() {
  const box = document.getElementById('ai-sales-customer-ledger');
  if (!box) return;
  const q = ((document.getElementById('ai-sales-ledger-search') || {}).value || '');
  const nq = (typeof normCust === 'function') ? normCust(q) : q.toLowerCase();
  const data = aiSalesLedgerData().filter(c => !nq || (typeof normCust === 'function' ? normCust(c.name) : c.name.toLowerCase()).includes(nq));
  const out = document.getElementById('ai-sales-ledger-list');
  if (!out) return;
  out.innerHTML = data.length ? data.map(c => {
    const open = !!aiSalesLedgerOpen[c.key];
    return `<div class="tag" style="margin-bottom:8px;">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
        <div><div class="tag-title">👤 ${escHtml(c.name)}</div>
        <div style="font-size:12px; margin-top:3px;">${c.count} kalem | Toplam: <strong style="color:var(--success);">₺${formatMoney(c.total)}</strong></div></div>
        <div style="display:flex; gap:6px;">
          <button class="btn btn-sm" onclick="toggleAiSalesLedger('${c.key}')" style="width:auto;">${open ? '🔼 Gizle' : '👁️ Kalemler'}</button>
          <button class="btn btn-success btn-sm" onclick="downloadAiSalesCustomerExcel('${c.key}')" style="width:auto;">📊 Excel</button>
        </div>
      </div>
      ${open ? `<div style="overflow-x:auto; margin-top:6px;"><table style="width:100%; border-collapse:collapse; font-size:12px;">
        <thead><tr style="text-align:left; border-bottom:1px solid var(--steel-line);"><th>Tarih</th><th>Malzeme</th><th>Adet</th><th>Tutar</th><th></th></tr></thead>
        <tbody>${c.lines.map(l => `<tr style="border-bottom:1px solid var(--steel-line);"><td>${escHtml(aiSalesFmtDate(l.date))}</td><td>${escHtml(l.name)}</td><td>${l.qty}</td><td>₺${formatMoney(l.amount || 0)}</td><td><button class="btn btn-sm" onclick="loadAiSalesReport('${l.date}')" style="width:auto;" title="O günün raporunu düzenle">✏️</button></td></tr>`).join('')}</tbody>
      </table></div>` : ''}
    </div>`;
  }).join('') : '<p style="color:var(--steel);font-size:13px;">Henüz müşteri adına kaydedilmiş ürün yok. Rapor satırlarındaki "Müşteri Adına" kutusuna isim yazıp raporu kaydedin.</p>';
}

function toggleAiSalesLedger(key) { aiSalesLedgerOpen[key] = !aiSalesLedgerOpen[key]; renderAiSalesLedger(); }

async function downloadAiSalesCustomerExcel(key) {
  const c = aiSalesLedgerData().find(x => x.key === key); if (!c) return;
  const aoa = [['Tarih', 'Malzeme', 'Adet', 'Tutar (₺)']];
  c.lines.forEach(l => aoa.push([l.date, l.name, l.qty, l.amount]));
  aoa.push(['', '', '', '']);
  aoa.push(['TOPLAM', '', '', c.total]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), c.name.replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31) || 'Müşteri');
  await saveExcelFile(wb, `Reyhani_Musteri_Alimlari_${c.name.replace(/[^\w\u00C0-\u024F]+/g, '_')}.xlsx`);
}

dbAiSalesReports.on('value', (snapshot) => {
  globalAiSalesReports = snapshot.val() || {};
  renderAiSalesSavedList();
  renderAiSalesLedger();
  // Ekran boşsa ve kullanıcı henüz bir şey yapmadıysa bugünün kaydını göster
  const t = aiSalesToday();
  const today = globalAiSalesReports[t];
  if (today && !aiSalesRows.length && !aiSalesDirty) {
    aiSalesRows = (today.items || []).map(r => ({ name: r.name, qty: r.qty, amount: r.amount, customer: r.customer || '' }));
    aiSalesEditingDate = t; aiSalesDate = t;
    renderAiSalesReview();
  }
});

// Müşteri listesi değişirse (yeni müşteri eklendi vb.) öneri listesini yenile
if (typeof dbCustomers !== 'undefined') dbCustomers.on('value', () => { aiSalesRefreshCustomerDatalist(); });

function loadAiSalesReport(dateStr) {
  const rep = globalAiSalesReports[dateStr];
  if (!rep) return;
  if (aiSalesRows.length && aiSalesDirty && !confirm('Ekrandaki kaydedilmemiş satırlar silinip bu rapor yüklensin mi?')) return;
  aiSalesRows = (rep.items || []).map(r => ({ name: r.name, qty: r.qty, amount: r.amount, customer: r.customer || '' }));
  aiSalesDeclaredTotals = [];
  aiSalesEditingDate = dateStr;
  aiSalesDate = dateStr;
  aiSalesDirty = false;
  renderAiSalesReview();
  aiSalesSetStatus('');
  const rv = document.getElementById('ai-sales-review');
  if (rv) rv.scrollIntoView({ behavior: 'smooth', block: 'start' });
  showToast(`${aiSalesFmtDate(dateStr)} raporu düzenleme için yüklendi.`);
}
// Initialize
checkDeviceAuthorizationLink();
updateAuthUI();

// YAPAY ZEKA MOTORU (GÜNCEL & HATASIZ)
function getGeminiApiKey() { 
  return localStorage.getItem('gemini_api_key') || ''; 
}

// API hatasını (özellikle kota/rate-limit hatalarını) kullanıcıya anlaşılır Türkçe mesaja çevirir
function friendlyAIErrorMessage(err) {
  const msg = (err && err.message) || String(err);
  if (/quota|rate.?limit|resource_exhausted|429/i.test(msg)) {
    return '⏳ Google\'ın ücretsiz kullanım sınırına ulaşıldı (dakikada belirli sayıda mesaj hakkı var). Birkaç saniye bekleyip tekrar deneyin. Sık sık bu hatayı alıyorsanız, Google AI Studio\'da (aistudio.google.com) projenizde faturalandırmayı etkinleştirerek bu sınırı büyük ölçüde yükseltebilirsiniz — ücretsiz kotayı aşmadıkça ücret yansımaz.';
  }
  if (/api key not valid|api_key_invalid/i.test(msg)) {
    return '🔑 API Anahtarı geçersiz görünüyor. Sağ üstteki "🔑 API Key" butonuyla anahtarınızı kontrol edin.';
  }
  return '❌ Hata: ' + msg;
}

function promptGeminiApiKey() {
  const currentKey = getGeminiApiKey();
  const newKey = prompt("Google'dan aldığınız API Anahtarını yapıştırın:", currentKey);
  if (newKey !== null && newKey !== "") {
    saveGeminiApiKey(newKey);
    alert("API Anahtarı kaydedildi!");
  }
}

// ============================================================
// ÜRÜN ADI EŞLEŞTİRME MOTORU
// Fiş fotoğrafından okunan ürün adlarını, mevcut 3600+ ürünlük
// envanterle karşılaştırıp "zaten kayıtlı mı, yoksa gerçekten yeni mi"
// olduğunu tespit eder. Amaç: aynı ürünün farklı adla tekrar tekrar
// yeni ürün olarak oluşturulmasını (stok kirliliği) engellemek.
// ============================================================
const FIS_MATCH_THRESHOLD = 0.55;

function normalizeProductName(s) {
  return (s || '')
    .toString()
    .toLocaleLowerCase('tr-TR')
    .replace(/İ/g, 'i').replace(/I/g, 'ı')
    .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshteinDistance(a, b) {
  const m = a.length, n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = new Array(n + 1);
  for (let j = 0; j <= n; j++) dp[j] = j;
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = temp;
    }
  }
  return dp[n];
}

// İçinde rakam geçen kelimeleri döndürür ("25lik", "280ml" gibi ölçü/boyut ifadeleri)
function extractSizeTokens(tokens) {
  return tokens.filter(t => /\d/.test(t));
}

function productNameSimilarity(nameA, nameB) {
  const na = normalizeProductName(nameA);
  const nb = normalizeProductName(nameB);
  if (!na || !nb) return 0;
  if (na === nb) return 1;

  const ta = na.split(' ').filter(Boolean);
  const tb = nb.split(' ').filter(Boolean);
  const setA = new Set(ta), setB = new Set(tb);
  let inter = 0;
  setA.forEach(t => { if (setB.has(t)) inter++; });
  const union = new Set([...setA, ...setB]).size || 1;
  const jaccard = inter / union;

  const dist = levenshteinDistance(na, nb);
  const maxLen = Math.max(na.length, nb.length) || 1;
  const charRatio = 1 - dist / maxLen;

  // Kısaltılmış isimler için (AI bazen ürünü kısa okur) hafif bonus
  const containmentBonus = (na.includes(nb) || nb.includes(na)) ? 0.15 : 0;

  let score = Math.min(1, jaccard * 0.55 + charRatio * 0.3 + containmentBonus);

  // ÖLÇÜ/BOYUT GÜVENLİĞİ: "25lik" ile "20lik" gibi farklı ölçüleri ASLA birbirine karıştırma.
  // İkisinde de rakamlı bir ifade varsa ve bunlar örtüşmüyorsa, eşleşmeyi neredeyse imkansız kıl.
  const sizeA = extractSizeTokens(ta);
  const sizeB = extractSizeTokens(tb);
  if (sizeA.length > 0 && sizeB.length > 0) {
    const sameSize = sizeA.some(s => sizeB.includes(s));
    if (!sameSize) score *= 0.1;
  } else if (sizeA.length > 0 || sizeB.length > 0) {
    // Sadece birinde ölçü belirtilmiş -> hangi ölçü/varyant olduğu belirsiz, temkinli ol
    score *= 0.75;
  }

  return score;
}

// Envanterdeki (3600+ ürün olabilir) tüm ürünlerle karşılaştırıp en iyi eşleşmeyi bulur
function findBestProductMatch(aiName) {
  const all = Object.values(productsData || {});
  let best = null, bestScore = 0;
  for (const p of all) {
    const score = productNameSimilarity(aiName, p.name);
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return { product: best, score: bestScore };
}

// Gemini "yoğunluk" (503/429) hatalarında otomatik yeniden dener; olmazsa yedek modele geçer.
async function geminiFetchRetry(apiUrl, init, onStatus) {
  const urls = [apiUrl, apiUrl.replace('gemini-3.5-flash-lite', 'gemini-3.5-flash')];
  const delays = [2000, 4000, 8000];
  const statusMsg = document.getElementById('ai-status-msg');
  const notify = (text) => {
    if (onStatus) onStatus(text);
    if (statusMsg) { statusMsg.style.display = 'block'; statusMsg.style.color = '#F59E0B'; statusMsg.innerHTML = text; }
  };
  // Yanıt hiç gelmezse sonsuza kadar beklemesin: her denemeye 40 sn süre sınırı
  const fetchWithTimeout = async (url) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 40000);
    try { return await fetch(url, Object.assign({}, init, { signal: ctrl.signal })); }
    finally { clearTimeout(timer); }
  };
  let last = null;
  for (let u = 0; u < urls.length; u++) {
    if (u > 0 && urls[u] === urls[0]) break;
    for (let a = 0; a <= delays.length; a++) {
      let res;
      try {
        res = await fetchWithTimeout(urls[u]);
      } catch (e) {
        if (u < urls.length - 1) { notify('⏳ Yapay zeka yanıt vermedi, yedek model deneniyor...'); break; }
        throw new Error('Yapay zeka 40 saniyede yanıt vermedi. İnternet bağlantınızı kontrol edip tekrar deneyin.');
      }
      if (res.ok) return res;
      let overloaded = [429, 500, 502, 503, 504].includes(res.status);
      try {
        const j = await res.clone().json();
        const m = ((j && j.error && j.error.message) || '').toLowerCase();
        if (m.includes('high demand') || m.includes('overloaded') || m.includes('try again later')) overloaded = true;
      } catch (e) { /* gövde okunamadıysa durum koduna göre karar ver */ }
      if (!overloaded) return res;   // anahtar hatası vb. gerçek hatalar tekrar denenmez
      last = res;
      if (a < delays.length) {
        notify('⏳ Yapay zeka şu an yoğun, tekrar deneniyor (' + (a + 1) + '/' + delays.length + ')...');
        await new Promise(r => setTimeout(r, delays[a]));
      }
    }
  }
  return last;
}

// ============================================================
// KATALOG / FİYAT LİSTESİ OKUMA
// Katalog sayfasındaki ürünleri (barkod, kod, ölçü, fiyat) fiş sepetine ekler.
// - Katalogda ADET yoktur: kalemler adet 0 ile eklenir, ✏️ Düzenle ile adet girilir.
// - Fiyat $ / € ise kur sorulur ve ₺'ye çevrilir (son kullanılan kur hatırlanır).
// - Barkod stokta varsa mevcut ürünle eşleşir (🔴), yoksa barkod ürün kodu olan YENİ ürün olur (🔵).
// - Toptancı seçiliyse KDV / iskonto / kâr oranları normal fişteki gibi otomatik uygulanır.
// ============================================================
function fisGetFxRate(cur) {
  try { const o = JSON.parse(localStorage.getItem('fis_fx_rates') || '{}'); return Number(o[cur]) || 0; } catch (e) { return 0; }
}
function fisSaveFxRate(cur, rate) {
  try { const o = JSON.parse(localStorage.getItem('fis_fx_rates') || '{}'); o[cur] = rate; localStorage.setItem('fis_fx_rates', JSON.stringify(o)); } catch (e) {}
}

function importCatalogItems(items, meta, statusMsg) {
  const cur = String(meta.currency || 'TRY').toUpperCase();
  let rate = 1;
  if (cur === 'USD' || cur === 'EUR') {
    const def = (cur === 'USD' && window.fxGetRate && fxGetRate()) || fisGetFxRate(cur);
    const ans = prompt(
      `Katalogdaki fiyatlar ${cur === 'USD' ? '$ (Dolar)' : '€ (Euro)'} cinsinden.\n\n1 ${cur} kaç ₺? (örn: 42,50)\n\nİptal ederseniz geliş fiyatları boş kalır, sonra ✏️ Düzenle ile girebilirsiniz.`,
      def ? String(def).replace('.', ',') : ''
    );
    const r = parseTrNumber(ans);
    rate = (r && r > 0) ? r : 0;
    if (rate > 0) fisSaveFxRate(cur, rate);
  }

  const brand = String(meta.brand || '').trim();
  const round4 = n => Math.round(n * 10000) / 10000;
  let added = 0, matched = 0, created = 0, noCost = 0, skippedDup = 0;

  pushFisUndo('Katalog okuma');
  items.forEach(it => {
    const base = String(it.name || '').trim();
    const size = String(it.size || '').trim();
    const model = String(it.modelCode || '').trim();
    const name = [base, size, model].filter(Boolean).join(' ') || 'Bilinmeyen Ürün';

    let barcode = fisNormBarcode(it.barcode);
    if (!/^\d{8,14}$/.test(barcode) || fisBarcodeHasBadChars(barcode)) barcode = '';

    // Aynı barkod bu fişte zaten varsa tekrar ekleme (aynı fotoğraf iki kez yüklenirse)
    if (barcode && goodsReceiptCart.some(x => x.code === barcode)) { skippedDup++; return; }

    const listPrice = parseTrNumber(it.cost);
    const costTL = (listPrice && listPrice > 0 && rate > 0) ? round4(listPrice * rate) : 0;
    if (!(costTL > 0)) noCost++;

    let existing = barcode ? fisFindProductByBarcode(barcode) : null;
    if (!existing) {
      const m = findBestProductMatch(name);
      if (m.product && m.score >= FIS_MATCH_THRESHOLD && !barcode) existing = m.product;
    }

    const receiptItem = {
      name: existing ? existing.name : name,
      unit: existing ? (existing.unit || 'Adet') : 'Adet',
      qty: 0,
      cost: costTL,
      total: 0,
      aiOriginalName: name
    };
    if (listPrice && cur !== 'TRY') receiptItem.fxOriginal = { currency: cur, amount: listPrice, rate: rate };
    if (Number(it.packQty) > 0) receiptItem.packQty = Number(it.packQty);
    if (Number(it.boxQty) > 0) receiptItem.boxQty = Number(it.boxQty);

    if (existing) {
      receiptItem.code = existing.code;
      receiptItem.isNew = false;
      receiptItem.matched = true;
      receiptItem.matchScore = 1;
      matched++;
    } else {
      if (barcode) receiptItem.code = barcode;
      if (brand) receiptItem.brand = brand;
      receiptItem.isNew = true;
      receiptItem.matched = false;
      receiptItem.category = 'Diğer';
      receiptItem.price = 0;
      created++;
    }
    goodsReceiptCart.push(receiptItem);
    added++;
  });

  if (typeof applyFisWholesalerPricing === 'function') applyFisWholesalerPricing();
  else if (typeof renderGoodsReceiptCart === 'function') renderGoodsReceiptCart();

  if (statusMsg) {
    statusMsg.style.color = noCost ? '#F59E0B' : '#10B981';
    let msg = `✅ Katalogtan ${added} ürün eklendi — 🔴 ${matched} tanesi stokta var, 🔵 ${created} tanesi yeni ürün.`;
    if (cur !== 'TRY') msg += rate > 0 ? ` 💱 Fiyatlar ${cur} → ₺ (kur ${String(rate).replace('.', ',')}) çevrildi.` : ` ⚠️ Kur girilmediği için geliş fiyatları boş.`;
    msg += ` ✏️ Her ürün için ADET girmeyi unutmayın (katalogda adet yok, 0 olarak eklendi).`;
    if (noCost && rate > 0) msg += ` ⚠️ ${noCost} üründe fiyat okunamadı.`;
    if (skippedDup) msg += ` (${skippedDup} tekrar eden barkod atlandı.)`;
    statusMsg.innerHTML = msg;
  }
}

async function processReceiptWithAI(event) {
  const file = event.target.files[0];
  if (!file) return;

  let apiKey = getGeminiApiKey();
  if (!apiKey) {
    apiKey = prompt("Fiş okuyabilmek için Google API Anahtarınızı girmelisiniz:");
    if (!apiKey) { 
      event.target.value = ''; 
      return; 
    }
    saveGeminiApiKey(apiKey);
  }

  const statusMsg = document.getElementById('ai-status-msg');
  if (statusMsg) {
    statusMsg.style.display = 'block';
    statusMsg.style.color = '#F59E0B';
    statusMsg.innerHTML = '⏳ Fotoğraf inceleniyor, bekleyin...';
  }

  try {
    const base64Data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result);
      reader.onerror = e => reject(e);
    });
    const pureBase64 = base64Data.split(',')[1];

    const apiUrl = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=" + encodeURIComponent(apiKey.trim());

    const response = await geminiFetchRetry(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: "Sen bir toptancı belgesi okuma sistemisin. Önce görselin TÜRÜNÜ belirle: (A) SİPARİŞ/MALZEME FİŞİ (genellikle el yazısıyla doldurulmuş; sütunlar: Miktarı, Birim, Cinsi, Fiyatı, Tutarı) veya (B) basılı ÜRÜN KATALOĞU / FİYAT LİSTESİ sayfası (sütunlar: Barkod No, Kod No, Ölçü, Paket, Koli, Fiyat; üstünde ürün fotoğrafı ve başlık bulunur). SADECE geçerli bir JSON nesnesi ver, başka hiçbir şey yazma.\n\n(A) FİŞ İÇİN şema: {\"docType\":\"slip\",\"items\": [{\"name\": \"Ürün adı\", \"qty\": 5, \"cost\": 75}], \"itemsSubtotal\": 2115, \"previousBalance\": 38714, \"grandTotal\": 40829}. Kalemlerin altında çizgiyle ayrılmış toplamlar olabilir: önce bu fişteki malların ara toplamı, sonra ESKİ BAKİYE (önceki borç / devir), en altta GENEL TOPLAM. Kurallar: (1) name = Cinsi sütunundaki ürün adı, el yazısını en makul Türkçe ürün adı olarak oku. (2) qty = Miktarı sütunu. (3) cost = BİRİM FİYAT (Fiyatı sütunu); Tutarı sütununu cost olarak yazma. Birim fiyat okunamıyorsa Tutar / Miktar hesapla. (4) Rakamlarda nokta/virgül binlik ya da ondalık ayracı olabilir: 2.115,00 ve 2,115.00 ikisi de 2115 demektir; sayıları düz sayı olarak ver. (5) itemsSubtotal, previousBalance, grandTotal fişte yoksa null yaz; UYDURMA. Kalem toplamı + eski bakiye = genel toplam olmalı, okuduğun rakamları buna göre kontrol et.\n\n(B) KATALOG İÇİN şema: {\"docType\":\"catalog\",\"currency\":\"USD\",\"brand\":\"Bay-Tec\",\"groupName\":\"Tel Fırça Grubu\",\"items\":[{\"name\":\"Burgulu Çanak Fırça\",\"size\":\"65 mm\",\"modelCode\":\"MK1140\",\"barcode\":\"8681128535869\",\"cost\":1.68,\"packQty\":50,\"boxQty\":100}]}. Kurallar: (1) Sayfada birden fazla tablo olabilir; HER tablonun satırlarını ayrı ayrı oku. Her satırın name alanı, kendi tablosunun ürün başlığıdır (ör. 'Burgulu Çanak Fırça'). (2) size = Ölçü sütunu (birimiyle: '65 mm'). (3) modelCode = Kod No sütunu. (4) barcode = Barkod No sütunu, yalnızca rakamlar; okunamıyorsa null. (5) cost = Fiyat sütunundaki sayı; para işaretini ($, €, ₺) yazma, ondalık ayracını nokta yap. (6) currency: fiyat yanında $ varsa USD, € varsa EUR, ₺ veya TL varsa TRY. (7) brand = üründe/sayfada görünen marka yazısı (ör. BAY-TEC), yoksa null. (8) packQty = Paket sütunu, boxQty = Koli sütunu (yoksa null). (9) Sayfa kenarında yarım kesilmiş, barkodu/kodu görünmeyen tabloların satırlarını ATLA; hiçbir değeri UYDURMA." },
            { inlineData: { mimeType: file.type || "image/jpeg", data: pureBase64 } }
          ]
        }],
        generationConfig: { responseMimeType: "application/json" }
      })
    });

    const data = await response.json();
    if (data.error) throw new Error(data.error.message);

    if (!data.candidates || !data.candidates[0]?.content?.parts[0]?.text) {
      throw new Error("Yapay zeka gorselden veri okuyamadi.");
    }

    let textResult = data.candidates[0].content.parts[0].text
      .replace(/```(?:json)?/gi, '')
      .replace(/```/g, '')
      .trim();

    const parsedRoot = JSON.parse(textResult);
    // Eski biçim (düz dizi) ve yeni biçim ({items, previousBalance, ...}) ikisi de desteklenir
    const parsedItems = Array.isArray(parsedRoot) ? parsedRoot : (parsedRoot.items || []);
    const slipMeta = Array.isArray(parsedRoot) ? {} : parsedRoot;

    if (!Array.isArray(parsedItems) || parsedItems.length === 0) throw new Error("Görselde okunabilir ürün/kalem bulunamadı. Fişi ya da katalog tablosunu düz, net ve yakından çekip tekrar deneyin.");

    // Katalog / fiyat listesi sayfası: fişten farklı işlenir (adet yok, barkod + kod + ölçü var, fiyat dövizli olabilir)
    if (!Array.isArray(parsedRoot) && parsedRoot.docType === 'catalog') {
      importCatalogItems(parsedItems, parsedRoot, statusMsg);
      return;
    }

    // Fişin altındaki eski bakiye / ara toplam / genel toplam bilgisi
    const slipPrev = parseTrNumber(slipMeta.previousBalance);
    const slipSub = parseTrNumber(slipMeta.itemsSubtotal);
    const slipGrand = parseTrNumber(slipMeta.grandTotal);
    fisSlipInfo = { previousBalance: slipPrev, subtotal: slipSub, grandTotal: slipGrand };
    const prevEl = document.getElementById('fis-prev-balance');
    const grandEl = document.getElementById('fis-slip-grand');
    if (prevEl) prevEl.value = (slipPrev !== null) ? slipPrev : '';
    if (grandEl) grandEl.value = (slipGrand !== null) ? slipGrand : '';

    pushFisUndo('AI fiş okuma');
    let addedCount = 0;
    let matchedCount = 0;
    let newCount = 0;
    parsedItems.forEach(item => {
      const aiName = item.name || 'Bilinmeyen Ürün';
      const qty = parseTrNumber(item.qty) || 1;
      const cost = parseTrNumber(item.cost) || 0;
      const { product: matchedProduct, score } = findBestProductMatch(aiName);
      const isMatch = !!(matchedProduct && score >= FIS_MATCH_THRESHOLD);

      const receiptItem = {
        name: isMatch ? matchedProduct.name : aiName,
        unit: isMatch ? (matchedProduct.unit || 'Adet') : 'Adet',
        qty,
        cost,
        total: qty * cost,
        aiOriginalName: aiName
      };

      if (isMatch) {
        receiptItem.code = matchedProduct.code;
        receiptItem.isNew = false;
        receiptItem.matched = true;
        receiptItem.matchScore = score;
        matchedCount++;
      } else {
        receiptItem.isNew = true;
        receiptItem.matched = false;
        receiptItem.category = 'Diğer';
        receiptItem.price = 0;
        newCount++;
      }

      if (typeof goodsReceiptCart !== 'undefined') {
        goodsReceiptCart.push(receiptItem);
        addedCount++;
      }
    });

    // Toptancı seçiliyse KDV/İskonto/Kâr oranları okunan kalemlere de uygulanır (kendi içinde listeyi çizer)
    if (typeof applyFisWholesalerPricing === 'function') applyFisWholesalerPricing();
    else if (typeof renderGoodsReceiptCart === 'function') renderGoodsReceiptCart();
    
    if (statusMsg) {
      statusMsg.style.color = '#10B981';
      statusMsg.innerHTML = `✅ ${addedCount} ürün tabloya eklendi — 🔴 ${matchedCount} tanesi stokta bulundu, 🔵 ${newCount} tanesi yeni ürün gibi görünüyor. Tamamlamadan önce listeyi kontrol edin!${slipPrev !== null ? ' 🧾 Fişteki eski bakiye: ₺' + formatMoney(slipPrev) + ' (aşağıdaki Cari Hesap kutusunda kontrol edin).' : ''}`;
    }
  } catch (err) {
    if (statusMsg) {
      statusMsg.style.color = '#EF4444';
      statusMsg.innerHTML = '❌ Fiş okunamadı.';
    }
    alert("Hata: " + err.message + "\n\n[Sürüm kontrolü: core=" + (typeof APP_BUILD_CORE !== "undefined" ? APP_BUILD_CORE : "ESKİ") + ", operations=" + (typeof APP_BUILD_OPERATIONS !== "undefined" ? APP_BUILD_OPERATIONS : "ESKİ") + ", inventory=" + (typeof APP_BUILD_INVENTORY !== "undefined" ? APP_BUILD_INVENTORY : "ESKİ") + "]");
  } finally {
    event.target.value = '';
  }
}

// ============================================================
// BORÇ FİŞİ (VERESİYE) — malzeme fişindeki AI okuma motorunun BİREBİR
// aynısı (aynı model, aynı istek yapısı, aynı ürün eşleştirme motoru),
// tek farkla: burada geliş fiyatı değil müşteriden alınacak satış fiyatı
// ve müşteri adı/telefonu okunuyor, sonuç borç sepetine (borcCart) işleniyor.
// ============================================================
async function processDebtReceiptWithAI(event) {
  const file = event.target.files[0];
  if (!file) return;

  let apiKey = getGeminiApiKey();
  if (!apiKey) {
    apiKey = prompt("Fiş okuyabilmek için Google API Anahtarınızı girmelisiniz:");
    if (!apiKey) {
      event.target.value = '';
      return;
    }
    saveGeminiApiKey(apiKey);
  }

  const statusMsg = document.getElementById('ai-debt-status-msg');
  if (statusMsg) {
    statusMsg.style.display = 'block';
    statusMsg.style.color = '#F59E0B';
    statusMsg.innerHTML = '⏳ Fotoğraf inceleniyor, bekleyin...';
  }

  try {
    const base64Data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result);
      reader.onerror = e => reject(e);
    });
    const pureBase64 = base64Data.split(',')[1];

    const apiUrl = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=" + encodeURIComponent(apiKey.trim());

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: "Sen bir veresiye/borç fişi okuma sistemisin. Bu kağıtta bir müşteriye borca (veresiye) verilen ürünler el yazısıyla veya matbu olarak yazılıdır. Fişteki MÜŞTERİ ADINI, varsa TELEFON NUMARASINI ve ürün listesini (ürün adı, miktar, müşteriye yazılan birim SATIŞ fiyatı) tespit et. SADECE geçerli bir JSON nesnesi ver, başka hiçbir açıklama ekleme. Format tam olarak şu şekilde olmalı: {\"customer\": \"Müşteri Adı\", \"phone\": \"05xxxxxxxxx veya boş string\", \"items\": [{\"name\": \"Ürün Adı\", \"qty\": 5, \"price\": 45.50}]}. Müşteri adı okunamıyorsa customer alanını boş string yap. price alanı ALIŞ fiyatı değil, müşteriden alınacak/borç yazılan TOPLAM BİRİM SATIŞ FİYATIDIR." },
            { inlineData: { mimeType: file.type || "image/jpeg", data: pureBase64 } }
          ]
        }]
      })
    });

    const data = await response.json();
    if (data.error) throw new Error(data.error.message);

    if (!data.candidates || !data.candidates[0]?.content?.parts[0]?.text) {
      throw new Error("Yapay zeka gorselden veri okuyamadi.");
    }

    let textResult = data.candidates[0].content.parts[0].text
      .replace(/```(?:json)?/gi, '')
      .replace(/```/g, '')
      .trim();

    const parsed = JSON.parse(textResult);
    const aiCustomer = (parsed.customer || '').trim();
    const aiPhone = (parsed.phone || '').trim();
    const parsedItems = Array.isArray(parsed.items) ? parsed.items : [];

    if (aiCustomer) {
      // Fotoğraftan okunan ad, kayıtlı müşteriyle aynı/benzerse kayıtlı adı kullan (harf farkı yüzünden ayrı kayıt oluşmasın)
      const ident = (typeof resolveCustomerIdentity === 'function') ? resolveCustomerIdentity(aiCustomer, aiPhone) : { name: aiCustomer, phone: aiPhone };
      document.getElementById('borc-sale-customer').value = ident.name;
      if (!aiPhone && ident.phone) document.getElementById('borc-sale-phone').value = ident.phone;
    }
    if (aiPhone) document.getElementById('borc-sale-phone').value = aiPhone;

    let addedCount = 0;
    const unmatchedNames = [];
    const insufficientStock = [];

    parsedItems.forEach(item => {
      const aiName = item.name || 'Bilinmeyen Ürün';
      const qty = parseFloat(item.qty) || 1;
      const aiPrice = parseFloat(item.price) || 0;
      const { product: matchedProduct, score } = findBestProductMatch(aiName);
      const isMatch = !!(matchedProduct && score >= FIS_MATCH_THRESHOLD);

      if (!isMatch) {
        unmatchedNames.push(aiName);
        return;
      }

      const availableQty = Number(matchedProduct.qty || 0);
      if (availableQty < qty) {
        insufficientStock.push(`${matchedProduct.name} (istenen ${qty}, mevcut ${availableQty})`);
      }

      const price = aiPrice > 0 ? aiPrice : Number(matchedProduct.price || 0);
      const existingIndex = borcCart.findIndex(ci => ci.code === matchedProduct.code);
      if (existingIndex !== -1) {
        borcCart[existingIndex].qty += qty;
        borcCart[existingIndex].total = borcCart[existingIndex].qty * borcCart[existingIndex].price;
      } else {
        borcCart.push({
          code: matchedProduct.code,
          name: matchedProduct.name,
          price,
          qty,
          unit: matchedProduct.unit || 'Adet',
          total: price * qty
        });
      }
      addedCount++;
    });

    renderBorcCart();

    if (statusMsg) {
      let msg = `✅ ${aiCustomer ? `Müşteri: <b>${aiCustomer}</b> — ` : ''}${addedCount} ürün sepete eklendi.`;
      if (unmatchedNames.length > 0) {
        msg += `<br>🔵 Stokta bulunamayıp eklenemeyenler (elle ekleyin): ${unmatchedNames.join(', ')}`;
      }
      if (insufficientStock.length > 0) {
        msg += `<br>⚠️ Stok yetersiz olabilir: ${insufficientStock.join(', ')}`;
      }
      statusMsg.style.color = (unmatchedNames.length > 0 || insufficientStock.length > 0) ? '#F59E0B' : '#10B981';
      statusMsg.innerHTML = msg;
    }
  } catch (err) {
    if (statusMsg) {
      statusMsg.style.color = '#EF4444';
      statusMsg.innerHTML = '❌ Fiş okunamadı.';
    }
    alert("Hata: " + err.message);
  } finally {
    event.target.value = '';
  }
}
// (processReceiptWithAI ile aynı okuma mantığı + aynı eşleştirme motoru,
// ama burada amaç FİŞ değil; fiziksel stokta olup sisteme hiç girilmemiş
// ürünleri tespit edip toplu olarak stoğa kaydetmek.)
// ============================================================
let bulkAddCart = [];

async function processBulkStockPhoto(event) {
  const file = event.target.files[0];
  if (!file) return;
  if (currentRole !== 'admin') {
    alert("Bu işlem için yetkiniz yok.");
    event.target.value = '';
    return;
  }

  let apiKey = getGeminiApiKey();
  if (!apiKey) {
    apiKey = prompt("Ürün listesini okuyabilmek için Google API Anahtarınızı girmelisiniz:");
    if (!apiKey) { event.target.value = ''; return; }
    saveGeminiApiKey(apiKey);
  }

  const statusMsg = document.getElementById('bulk-ai-stock-status');
  if (statusMsg) {
    statusMsg.style.display = 'block';
    statusMsg.style.color = '#F59E0B';
    statusMsg.innerHTML = '⏳ Fotoğraf inceleniyor, bekleyin...';
  }

  try {
    const base64Data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result);
      reader.onerror = e => reject(e);
    });
    const pureBase64 = base64Data.split(',')[1];

    const apiUrl = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=" + encodeURIComponent(apiKey.trim());

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: "Görselde bir hırdavat/nalburiye dükkanının rafında duran ürünler ya da elle/bilgisayarla yazılmış bir ürün listesi var. Görebildiğin her ürünü/satırı tespit et: ürün adı (name), varsa görünen miktarı (qty, yoksa 1 yaz) ve varsa görünen satış fiyatını (price, yoksa 0 yaz). SADECE geçerli bir JSON dizisi döndür, başka hiçbir açıklama ekleme. Örnek: [{\"name\": \"Akfix Silikon 280ml\", \"qty\": 5, \"price\": 65}]" },
            { inlineData: { mimeType: file.type || "image/jpeg", data: pureBase64 } }
          ]
        }]
      })
    });

    const data = await response.json();
    if (data.error) throw new Error(data.error.message);
    if (!data.candidates || !data.candidates[0]?.content?.parts[0]?.text) {
      throw new Error("Yapay zeka görselden veri okuyamadı.");
    }

    let textResult = data.candidates[0].content.parts[0].text
      .replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
    const parsedItems = JSON.parse(textResult);
    if (!Array.isArray(parsedItems) || parsedItems.length === 0) throw new Error("Ürün bulunamadı.");

    let newCount = 0, skippedCount = 0;
    parsedItems.forEach(item => {
      const aiName = (item.name || '').trim();
      if (!aiName) return;

      // Aynı eşleştirme motorunu kullanıyoruz (fiş okumada da kullanılan) —
      // sistemde zaten kayıtlı bir ürünle eşleşirse, stok kirliliği olmasın
      // diye bu listeye HİÇ eklemiyoruz.
      const { product: matchedProduct, score } = findBestProductMatch(aiName);
      const isMatch = !!(matchedProduct && score >= FIS_MATCH_THRESHOLD);
      if (isMatch) { skippedCount++; return; }

      // Bu oturumda az önce eklenmiş aynı isimli bir kalemle de eşleşmeyi kontrol et
      // (aynı fotoğrafta / farklı fotoğraflarda aynı ürün tekrar okunmuş olabilir)
      const alreadyInCart = bulkAddCart.some(b => productNameSimilarity(b.name, aiName) >= FIS_MATCH_THRESHOLD);
      if (alreadyInCart) { skippedCount++; return; }

      bulkAddCart.push({
        name: aiName,
        qty: parseFloat(item.qty) || 0,
        unit: 'Adet',
        category: 'Diğer',
        brand: null,
        price: parseFloat(item.price) || 0,
        vat: 0,
        targetProfit: null
      });
      newCount++;
    });

    renderBulkAddCart();

    if (statusMsg) {
      statusMsg.style.color = '#10B981';
      statusMsg.innerHTML = `✅ ${newCount} yeni ürün listeye eklendi.` + (skippedCount > 0 ? ` ℹ️ ${skippedCount} ürün zaten kayıtlı/tekrar olduğu için atlandı.` : '') + ` Eklemeden önce miktar/sınıf/marka/fiyat bilgilerini kontrol edin!`;
    }
  } catch (err) {
    if (statusMsg) {
      statusMsg.style.color = '#EF4444';
      statusMsg.innerHTML = '❌ Liste okunamadı: ' + err.message;
    }
  } finally {
    event.target.value = '';
  }
}

function renderBulkAddCart() {
  const container = document.getElementById('bulk-ai-stock-container');
  const tbody = document.getElementById('bulk-ai-stock-items');
  if (!container || !tbody) return;

  if (bulkAddCart.length === 0) { container.style.display = 'none'; return; }
  container.style.display = 'block';

  const categoryOptionsList = ['Banyo','Bahçe','Mutfak','Boya','Toz Grubu','Kapı Kolu Grubu','Cam & Aksesuar','Silikon & Mastik','Vida & Civata','El Aletleri','Diğer'];
  const brandList = currentBrandList();

  const parts = [];
  bulkAddCart.forEach((item, index) => {
    const categoryOptions = categoryOptionsList.map(c => `<option value="${c}" ${item.category === c ? 'selected' : ''}>${c}</option>`).join('');
    const brandOptions = '<option value="">-</option>' + brandList.map(b => `<option value="${b}" ${item.brand === b ? 'selected' : ''}>${b}</option>`).join('');
    parts.push(`
      <tr style="border-bottom:1px dashed var(--steel-line);">
        <td style="padding:8px 4px;"><input type="text" value="${(item.name || '').replace(/"/g, '&quot;')}" style="min-width:150px;" oninput="bulkAddCart[${index}].name=this.value"></td>
        <td style="padding:8px 4px;"><input type="number" value="${item.qty}" style="width:70px;" oninput="bulkAddCart[${index}].qty=parseFloat(this.value)||0"></td>
        <td style="padding:8px 4px;">
          <select onchange="bulkAddCart[${index}].unit=this.value" style="width:95px;">
            <option value="Adet" ${item.unit === 'Adet' ? 'selected' : ''}>Adet</option>
            <option value="Kilogram" ${item.unit === 'Kilogram' ? 'selected' : ''}>Kilogram</option>
            <option value="Metre" ${item.unit === 'Metre' ? 'selected' : ''}>Metre</option>
          </select>
        </td>
        <td style="padding:8px 4px;"><select onchange="bulkAddCart[${index}].category=this.value" style="min-width:130px;">${categoryOptions}</select></td>
        <td style="padding:8px 4px;"><select onchange="bulkAddCart[${index}].brand=this.value||null" style="min-width:110px;">${brandOptions}</select></td>
        <td style="padding:8px 4px;"><input type="number" value="${item.price}" style="width:85px;" oninput="bulkAddCart[${index}].price=parseFloat(this.value)||0"></td>
        <td style="padding:8px 4px;"><button class="btn btn-dark btn-sm" style="width:auto;" onclick="removeBulkAddItem(${index})">Çıkar</button></td>
      </tr>
    `);
  });
  tbody.innerHTML = parts.join('');
}

function removeBulkAddItem(index) {
  bulkAddCart.splice(index, 1);
  renderBulkAddCart();
}

async function completeBulkStockUpload() {
  if (currentRole !== 'admin') return;
  if (bulkAddCart.length === 0) return;
  if (!confirm(`${bulkAddCart.length} yeni ürünü, girdiğiniz miktarlarla birlikte stoğa eklemek istediğinize emin misiniz?`)) return;

  const usedCodes = new Set();
  let successCount = 0;
  const failed = [];

  for (const item of bulkAddCart) {
    try {
      // Ürün kaydını, fiş akışıyla AYNI merkezi fonksiyonla oluşturuyoruz (tutarlılık için).
      // Bu fonksiyon her zaman qty:0 ile oluşturur (fişte "gelecek mal" mantığı için tasarlandı),
      // o yüzden burada gerçek fiziksel miktarı hemen ardından ayrıca yazıyoruz.
      const code = await createNewProductRecord(item, 'AI Toplu Ürün Yükleme', usedCodes);
      if (item.qty && item.qty > 0) {
        await db.child(code).child('qty').set(item.qty);
        if (productsData[code]) productsData[code].qty = item.qty;
      }
      successCount++;
    } catch (err) {
      failed.push(item.name + ': ' + (err.message || err));
    }
  }

  bulkAddCart = [];
  renderBulkAddCart();

  let msg = `✅ ${successCount} ürün başarıyla sisteme eklendi.`;
  if (failed.length > 0) msg += `\n\n❌ Eklenemeyenler:\n` + failed.join('\n');
  alert(msg);
}

// ============================================================
// AI SOHBET ASİSTANI (Komut verebileceğiniz Gemini destekli sohbet)
// ============================================================
let aiPendingImage = null; // { dataUrl, mimeType }
let aiChatHistory = [];    // {role:'user'|'model', text:'...'}
let aiChatBusy = false;

function toggleAIChat() {
  const panel = document.getElementById('ai-chat-panel');
  panel.classList.toggle('open');
  if (panel.classList.contains('open') && aiChatHistory.length === 0) {
    addAIChatBubble('bot', 'Merhaba! Ben Reyhani deposu asistanınızım. Ürün stoğu, fiyatı hakkında soru sorabilir; "25lik dirsekten 10 adet stok ekle" veya "silikon fiyatını 65 yap" gibi komutlar verebilirsiniz. Yazdıklarınızı önce size onaylatırım, onayınız olmadan hiçbir şeyi değiştirmem.');
    setTimeout(() => document.getElementById('ai-chat-input').focus(), 200);
  }
}
function handleAIChatFileUpload(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(e) {
    aiPendingImage = { dataUrl: e.target.result, mimeType: file.type };
    // Fotoğraf yüklendi, hemen gönder
    sendAIChatMessage();
    event.target.value = '';
  };
  reader.readAsDataURL(file);
}
function addAIChatBubble(role, text, extraClass) {
  const wrap = document.getElementById('ai-chat-messages');
  const div = document.createElement('div');
  div.className = 'ai-msg ' + (role === 'user' ? 'user' : 'bot') + (extraClass ? ' ' + extraClass : '');
  div.textContent = text;
  wrap.appendChild(div);
  wrap.scrollTop = wrap.scrollHeight;
  return div;
}

// Envanterden AI'nin kullanabileceği kısa, hafif bir özet çıkarır.
// Envanter çok büyükse (400+ ürün), rastgele ilk 400'ü göndermek yerine
// kullanıcının mesajındaki kelimelerle EŞLEŞEN ürünleri önceliklendirir;
// böylece liste ne kadar büyük olursa olsun, sorulan ürün gözden kaçmaz.
function buildInventoryContextForAI(queryText) {
  const all = Object.values(productsData || {});
  const LIMIT = 400;

  const normalize = (s) => (s || '').toString().toLowerCase()
    .replace(/İ/g, 'i').replace(/I/g, 'ı')
    .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c');

  let list = all;
  let note = '';

  if (all.length > LIMIT) {
    const words = normalize(queryText).split(/[^a-zçğıöşü0-9]+/i).filter(w => w.length >= 3);
    let matches = [];
    if (words.length > 0) {
      matches = all.filter(p => {
        const hay = normalize((p.name || '') + ' ' + (p.code || ''));
        return words.some(w => hay.includes(w));
      });
    }
    if (matches.length > 0) {
      // Eşleşenleri öne al, kalan kotayı genel listeden doldur (bağlam için)
      const matchedCodes = new Set(matches.map(p => p.code));
      const rest = all.filter(p => !matchedCodes.has(p.code));
      list = matches.concat(rest).slice(0, LIMIT);
      note = `\n(Not: Envanterde toplam ${all.length} ürün var. Mesajınızla eşleşen ${matches.length} ürün listenin başına eklendi, kalan yer genel listeden dolduruldu.)`;
    } else {
      list = all.slice(0, LIMIT);
      note = `\n(Not: Envanterde toplam ${all.length} ürün var, ilk ${LIMIT} tanesi listelendi. Aradığınız ürün burada yoksa, tam adını/kodunu tekrar yazıp sorabilirsiniz.)`;
    }
  }

  const trimmed = list.map(p => ({
    kod: p.code, ad: p.name, stok: p.qty, birim: p.unit, fiyat: p.price
  }));
  return JSON.stringify(trimmed) + note;
}

// ------------------------------------------------------------
// ASİSTAN İÇİN MALZEME FİŞİ VE STOK HAREKETİ BAĞLAMI
// ------------------------------------------------------------
function aiNormText(s) {
  return (s || '').toString().toLowerCase()
    .replace(/İ/g, 'i').replace(/I/g, 'ı')
    .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c').replace(/ı/g, 'i');
}

function aiQueryWords(queryText) {
  const stop = ['fisi','fis','fisleri','malzeme','stok','gecmisi','hareket','hareketi','hareketleri','toptanci','toptancidan','geldi','gelen','nedir','kac','kadar','son','bana','goster','var','mi','mu','ne','ile','icin','olan','bugun','dun','hangi'];
  return aiNormText(queryText).split(/[^a-z0-9]+/).filter(w => w.length >= 3 && !stop.includes(w));
}

// Son 60 günün malzeme fişleri (ekranda yüklenen globalPastReceipts verisinden)
function buildReceiptsContextForAI(queryText) {
  const list = Object.keys(globalPastReceipts || {}).map(id => {
    const e = globalPastReceipts[id] || {}; const r = e.receiptData || {};
    return { id, date: e.date || r.date || '', time: r.time || '', r };
  });
  if (!list.length) return 'Malzeme fişi verisi bulunamadı (son 60 günde kayıtlı fiş yok ya da henüz yüklenmedi).';
  list.sort((a, b) => (b.date + ' ' + b.time).localeCompare(a.date + ' ' + a.time));

  const words = aiQueryWords(queryText);
  const hay = (x) => aiNormText((x.r.wholesalerName || '') + ' ' + (x.r.fisNo || '') + ' ' + (x.r.note || '') + ' ' + (x.r.items || []).map(i => i.name + ' ' + (i.code || '')).join(' '));
  const matches = words.length ? list.filter(x => { const h = hay(x); return words.some(w => h.includes(w)); }) : [];
  const ids = new Set();
  const picked = [];
  matches.slice(0, 40).concat(list.slice(0, 40)).forEach(x => { if (!ids.has(x.id) && picked.length < 70) { ids.add(x.id); picked.push(x); } });
  picked.sort((a, b) => (b.date + ' ' + b.time).localeCompare(a.date + ' ' + a.time));

  // Tutar / alış fiyatı / borç bilgisi SADECE yöneticiye verilir; çalışan fişin tarih, toptancı ve kalemlerini (adet) görür.
  const showMoney = (currentRole === 'admin');
  const out = picked.map(x => {
    const row = {
      fisId: x.id, tarih: x.date, saat: x.time, toptanci: x.r.wholesalerName || '-', fisNo: x.r.fisNo || null,
      not: x.r.note || null, giren: x.r.processedBy || null,
      kalemler: (x.r.items || []).slice(0, 40).map(i => `${i.name} x${i.qty} ${i.unit || 'Adet'}` + (showMoney && i.cost ? ` (alış ${i.cost})` : ''))
    };
    if (showMoney) { row.borcaIslendi = !!x.r.addedToDebt; row.toplam = x.r.total; }
    return row;
  });
  let txt = JSON.stringify(out);
  if (txt.length > 30000) txt = txt.slice(0, 30000) + '...(kısaltıldı)';
  return txt + `\n(Not: Toplam ${list.length} fiş var, en yeni/eşleşen ${picked.length} tanesi gösterildi.)`;
}

// Son 30 günün stok hareketleri (giriş/çıkış geçmişi)
function buildMovementsContextForAI(queryText) {
  const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 30);
  const cutoffStr = cutoff.toISOString().slice(0, 10);
  const all = [];
  Object.keys(movementsData || {}).forEach(date => {
    if (date < cutoffStr) return;
    const day = movementsData[date] || {};
    Object.keys(day).forEach(id => { const m = day[id] || {}; all.push({ date, m }); });
  });
  if (!all.length) return 'Son 30 günde stok hareketi bulunamadı.';
  all.sort((a, b) => (b.date + ' ' + (b.m.time || '')).localeCompare(a.date + ' ' + (a.m.time || '')));

  const words = aiQueryWords(queryText);
  const matches = words.length ? all.filter(x => { const h = aiNormText((x.m.name || '') + ' ' + (x.m.code || '') + ' ' + (x.m.type || '')); return words.some(w => h.includes(w)); }) : [];
  const picked = []; const seen = new Set();
  matches.slice(0, 120).concat(all.slice(0, 80)).forEach(x => { if (!seen.has(x) && picked.length < 180) { seen.add(x); picked.push(x); } });
  picked.sort((a, b) => (b.date + ' ' + (b.m.time || '')).localeCompare(a.date + ' ' + (a.m.time || '')));

  const lines = picked.map(x => `${x.date} ${x.m.time || ''} | ${x.m.code || ''} | ${x.m.name || ''} | ${x.m.change > 0 ? '+' : ''}${x.m.change} | ${x.m.type || ''} | ${x.m.by || ''}`);
  let txt = lines.join('\n');
  if (txt.length > 24000) txt = txt.slice(0, 24000) + '\n...(kısaltıldı)';
  return txt + `\n(Not: Son 30 günde toplam ${all.length} hareket var, en yeni/eşleşen ${picked.length} tanesi gösterildi. Sütunlar: tarih saat | kod | ürün | değişim | işlem tipi | işlemi yapan)`;
}

// Toptancılar ve cari hesap ekstreleri (SADECE yönetici): her toptancının borcu + sorguda adı geçenlerin son hareketleri
function buildWholesalersContextForAI(queryText) {
  const keys = Object.keys(wholesalersData || {});
  if (!keys.length) return 'Toptancı verisi bulunamadı.';
  const msg = aiNormText(queryText || '');
  const generic = new Set(['toptan', 'toptanci', 'ticaret', 'insaat', 'hirdavat', 'sanayi', 'limited', 'sirketi', 'ltd', 'sti', 'san', 'tic', 'pazarlama', 'gida', 'yapi']);
  const matched = new Set();
  keys.forEach(k => {
    const toks = aiNormText((wholesalersData[k] || {}).name || '').split(/\s+/).filter(t => t.length >= 3 && !generic.has(t));
    if (toks.length && toks.some(t => msg.includes(t))) matched.add(k);
  });
  const out = keys.map(k => {
    const w = wholesalersData[k] || {};
    const row = { key: k, ad: w.name || '-', durum: w.status || null, borc: Math.round(-(Number(w.balance) || 0) * 100) / 100 };
    if (matched.has(k)) {
      const txs = w.transactions || {};
      row.sonHareketler = Object.keys(txs).sort().slice(-60).map(id => {
        const t = txs[id] || {};
        return { tarih: t.date || '', tur: t.type === 'borc' ? 'borç' : 'ödeme', tutar: Number(t.amount) || 0, aciklama: t.desc || '' };
      });
    }
    return row;
  });
  let txt = JSON.stringify(out);
  if (txt.length > 30000) txt = txt.slice(0, 30000) + '...(kısaltıldı)';
  return txt + '\n(Not: "borc" = bizim toptancıya olan borcumuz (TL). "sonHareketler" yalnızca kullanıcının mesajında adı geçen toptancılar için verilir, en eski → en yeni sıralıdır.)';
}

// Asistan komutuyla toptancı ekstresine hareket ekler (SADECE yönetici, kullanıcı onayıyla)
function handleAIWholesalerEntry(parsed) {
  if (currentRole !== 'admin') {
    addAIChatBubble('bot', 'Toptancı ekstresine kayıt girmek için yönetici girişi gerekiyor.', 'error');
    return;
  }
  const key = parsed.wholesalerKey;
  const w = wholesalersData[key];
  if (!w) { addAIChatBubble('bot', 'Bu toptancıyı bulamadım: ' + key, 'error'); return; }
  const type = parsed.type === 'odeme' ? 'odeme' : (parsed.type === 'borc' ? 'borc' : null);
  const amount = Math.round(Number(parsed.amount) * 100) / 100;
  if (!type || !(amount > 0)) { addAIChatBubble('bot', 'Tür (borç/ödeme) veya tutar geçersiz, işlem yapılmadı.', 'error'); return; }
  const desc = String(parsed.desc || '').trim() || (type === 'borc' ? 'Borç kaydı (Asistan)' : 'Ödeme (Asistan)');
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(String(parsed.date || '')) ? parsed.date : new Date().toISOString().slice(0, 10);
  const updateBalance = parsed.updateBalance !== false;
  const curDebt = -(Number(w.balance) || 0);
  const newDebt = updateBalance ? curDebt + (type === 'borc' ? amount : -amount) : curDebt;

  const dup = Object.values(w.transactions || {}).some(t => t && t.type === type && Math.abs((Number(t.amount) || 0) - amount) < 0.005 && t.desc === desc);
  const msg = `${w.name}\n\n${type === 'borc' ? 'BORÇ' : 'ÖDEME'}: ₺${formatMoney(amount)}\nAçıklama: ${desc}\nTarih: ${iso.split('-').reverse().join('.')}\n\n` +
    (updateBalance ? `Bakiye de güncellenecek: borç ₺${formatMoney(curDebt)} → ₺${formatMoney(newDebt)}` : `Sadece ekstre satırı eklenecek, bakiye DEĞİŞMEYECEK (borç ₺${formatMoney(curDebt)} kalır).`) +
    (dup ? '\n\n⚠️ Ekstrede aynı açıklama ve tutarda bir satır ZATEN var, mükerrer olabilir!' : '') + '\n\nOnaylıyor musunuz?';
  if (!confirm(msg)) { addAIChatBubble('bot', 'İşlem iptal edildi.'); return; }

  (async () => {
    try {
      if (updateBalance) {
        await dbWholesalers.child(key).child('balance').transaction(cur => Math.round(((cur || 0) + (type === 'borc' ? -amount : amount)) * 100) / 100);
      }
      await dbWholesalers.child(key).child('transactions').push({ desc, amount, type, date: ledgerTrFromIso(iso) });
      addAIChatBubble('bot', `✅ ${w.name} ekstresine işlendi: ${type === 'borc' ? 'borç' : 'ödeme'} ₺${formatMoney(amount)}${updateBalance ? '' : ' (bakiye değişmedi)'}.`);
    } catch (e) {
      console.error(e);
      addAIChatBubble('bot', '❌ Kayıt yapılamadı: ' + ((e && e.message) || e), 'error');
    }
  })();
}

async function sendAIChatMessage() {
  if (aiChatBusy) return;
  const input = document.getElementById('ai-chat-input');
  const text = input.value.trim();
  if (!text && !aiPendingImage) return;

  let apiKey = getGeminiApiKey();
  if (!apiKey) {
    apiKey = prompt("Sohbet asistanını kullanmak için Google API Anahtarınızı girin:");
    if (!apiKey) return;
    saveGeminiApiKey(apiKey);
  }

  // Kullanıcı mesajını göster
  let userMessage = text || (aiPendingImage ? '📷 Fotoğraf yükledim' : '');
  if (userMessage) {
    addAIChatBubble('user', userMessage);
    aiChatHistory.push({ role: 'user', text: userMessage });
  }
  input.value = '';
  const thinkingBubble = addAIChatBubble('bot', 'Yazıyor...', 'thinking');
  aiChatBusy = true;

  // Rol bilgisi
  let roleInfo = '';
  if (currentRole === 'admin') roleInfo = 'Yönetici yetkisine sahipsin. Tüm modülleri kullanabilirsin: Borç, Toptancılar, Satış Sepeti, Malzeme Fişi, Yeni Ürün Ekle / AI ile Toplu Ürün Yükle, Raporlar, Yerleşim, Görevler, Stok.';
  else if (currentRole === 'staff') roleInfo = 'Çalışan yetkisine sahipsin. Modüller: Satış Sepeti, Yerleşim, Raporlar, Görevler, Stok. (Yeni Ürün Ekle, Toptancılar, Borç ve Malzeme Fişi ekranı sadece yöneticiye açıktır.) Malzeme fişlerindeki tutar, toplam, alış/geliş fiyatı ve borç bilgileri çalışanlarla PAYLAŞILMAZ; sorulursa bu bilginin sadece yöneticide olduğunu söyle.';
  else roleInfo = 'Ziyaretçi yetkisine sahipsin. Sadece stok sorgulama yapabilirsin, işlem yapamazsın.';

  const inventoryContext = buildInventoryContextForAI(userMessage);
  let extraContext = '';
  if (currentRole === 'admin' || currentRole === 'staff') {
    try {
      extraContext = '\n\nSon 60 günün malzeme fişleri (JSON):\n' + buildReceiptsContextForAI(userMessage) +
                     '\n\nSon 30 günün stok hareketleri:\n' + buildMovementsContextForAI(userMessage);
    } catch (e) { console.error('Asistan fiş/hareket bağlamı hazırlanamadı:', e); }
  }
  if (currentRole === 'admin') {
    try {
      extraContext += '\n\nToptancılar ve cari hesap ekstreleri (JSON):\n' + buildWholesalersContextForAI(userMessage);
    } catch (e) { console.error('Asistan toptancı bağlamı hazırlanamadı:', e); }
  }
  const systemPrompt = `Sen Reyhani Cam Hırdavat deposunun akıllı asistanısın. Kullanıcıya yardım et.
Kullanıcının rolü: ${roleInfo}
${aiPendingImage ? 'Kullanıcı bir fotoğraf yükledi. Lütfen fotoğrafı analiz et ve hangi modülle ilgili olduğunu tahmin et. Ardından kullanıcıya hangi modülde işlem yapmak istediğini sor. Modül seçenekleri: borç, toptancılar, satış sepeti, malzeme fişi, stok, raporlar, yerleşim, görevler, yeni ürün ekle (rafta/depoda olup sisteme hiç girilmemiş ürünleri toplu AI ile eklemek için). Fotoğraf bir mal giriş fişi ise "malzeme fişi", fotoğraf raf/ürün listesi gibi görünüyor ama fiş değilse "yeni ürün ekle" modülünü öner. Yetkisi yoksa bu modülleri önerme.' : ''}
Sana güncel ürün listesi (JSON) ile (yetkisi varsa) son 60 günün malzeme fişleri ve son 30 günün stok hareketleri verilecek. Fiş ve stok geçmişi sorularında bu verilere bakarak cevap ver; "okuma yetkim yok" deme. Sadece verilen verilere ve kullanıcının söylediklerine dayanarak cevap ver, uydurma bilgi verme. Veride olmayan (örn. 60 günden eski) kayıt sorulursa bunu açıkça söyle.

Cevabını HER ZAMAN şu JSON formatında, başka hiçbir metin eklemeden ver:
{"action": "none", "reply": "kullanıcıya gösterilecek doğal, kısa ve Türkçe cevap"}
veya kullanıcı bir ürünün stoğunu artırmak/azaltmak istiyorsa:
{"action": "update_stock", "code": "ÜRÜN_KODU", "change": sayı (pozitif=ekleme, negatif=azaltma), "reply": "onay mesajı"}
veya kullanıcı bir ürünün fiyatını değiştirmek istiyorsa:
{"action": "update_price", "code": "ÜRÜN_KODU", "price": sayı, "reply": "onay mesajı"}
veya (SADECE yönetici) bir toptancının cari hesap ekstresine borç/ödeme satırı girilmesini istiyorsa:
{"action": "add_wholesaler_entry", "wholesalerKey": "TOPTANCI_KEY", "type": "borc" veya "odeme", "amount": sayı, "desc": "ekstre açıklaması", "date": "YYYY-MM-DD", "updateBalance": true veya false, "reply": "onay mesajı"}
veya kullanıcıyı bir modüle yönlendirmek istiyorsan (önce kullanıcıdan onay al, sonra yönlendir):
{"action": "navigate", "module": "borc|toptanci|siparis|fis|stok|raporlar|yerlesim|gorevler|ekle", "reply": "yönlendirme açıklaması"}

Kurallar:
- Kullanıcı yetkisi yoksa (ziyaretçi), asla update_stock, update_price veya navigate yapma, sadece stok sorgulama yap. Çalışan yetkisinde toptancı borcu/ekstresi bilgisi verme ve add_wholesaler_entry yapma (bu yönetici verisidir).
- update_stock/update_price önerirken, "code" gerçek bir ürün kodu olmalı.
- Ürünü net bulamazsan, action:"none" ile sor.
- Toptancı ekstresi/borcu sorularında "Toptancılar ve cari hesap ekstreleri" verisine bak; "veri yok" deme. Bir fişin ekstreye yansıyıp yansımadığını, o toptancının sonHareketler listesinde fişin numarası/tutarı/tarihi ile eşleşen bir "borç" satırı olup olmadığına bakarak söyle (fiş açıklaması genelde "Malzeme Fişi: <fişNo veya fisId>" biçimindedir).
- add_wholesaler_entry SADECE yönetici içindir ve yalnızca kullanıcı açıkça "işle/gir/ekle" gibi bir komut verdiğinde kullanılır; "wholesalerKey" verideki gerçek key olmalı. Eksik bir fiş için: type "borc", amount fiş toplamı, desc "Malzeme Fişi: <fişNo veya fisId>", date fişin tarihi. "updateBalance" için kullanıcıya SOR: toptancının verideki "borc" rakamı bu fişi zaten içeriyorsa false (sadece ekstre satırı), içermiyorsa true (bakiye de artar); kullanıcı net söylemediyse action:"none" ile sor.
- Modül navigasyonu için önce kullanıcıya sor, onay al, sonra navigate action'ı ile yönlendir.
- Asla JSON dışında metin yazma, kod bloğu kullanma.

Güncel ürün listesi (JSON):
${inventoryContext}${extraContext}`;

  // Contents oluştur
  const contents = [
    { role: 'user', parts: [{ text: systemPrompt }] },
    { role: 'model', parts: [{ text: '{"action":"none","reply":"Anladım, yardımcı olmaya hazırım."}' }] }
  ];
  // Hız için: tüm geçmişi değil, sadece son 10 mesajı gönder (istek boyutu küçülsün, model daha hızlı cevap versin)
  const recentHistory = aiChatHistory.slice(-10);
  recentHistory.forEach(h => {
    contents.push({ role: h.role === 'user' ? 'user' : 'model', parts: [{ text: h.text }] });
  });

  // Eğer fotoğraf varsa, son kullanıcı mesajına inlineData ekle
  if (aiPendingImage) {
    const lastUserIndex = contents.length - 1;
    if (contents[lastUserIndex] && contents[lastUserIndex].role === 'user') {
      contents[lastUserIndex].parts.push({
        inlineData: { mimeType: aiPendingImage.mimeType, data: aiPendingImage.dataUrl.split(',')[1] }
      });
    } else {
      contents.push({ role: 'user', parts: [
        { text: userMessage },
        { inlineData: { mimeType: aiPendingImage.mimeType, data: aiPendingImage.dataUrl.split(',')[1] } }
      ]});
    }
    aiPendingImage = null; // temizle
  }

  try {
    const apiUrl = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=" + encodeURIComponent(apiKey.trim());
    const response = await geminiFetchRetry(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents })
    }, (t) => { thinkingBubble.textContent = t.replace(/<[^>]*>/g,''); });

    const data = await response.json();
    if (data.error) throw new Error(data.error.message);
    if (!data.candidates || !data.candidates[0]?.content?.parts[0]?.text) {
      throw new Error("Yapay zekadan cevap alınamadı.");
    }

    let raw = data.candidates[0].content.parts[0].text.replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      parsed = { action: 'none', reply: raw };
    }

    aiChatHistory.push({ role: 'model', text: raw });
    thinkingBubble.remove();

    if (parsed.action === 'update_stock' && parsed.code) {
      addAIChatBubble('bot', parsed.reply || 'Stok değişikliği yapmak istiyorum, onaylıyor musunuz?');
      handleAIChatConfirmAction(parsed);
    } else if (parsed.action === 'update_price' && parsed.code) {
      addAIChatBubble('bot', parsed.reply || 'Fiyat değişikliği yapmak istiyorum, onaylıyor musunuz?');
      handleAIChatConfirmAction(parsed);
    } else if (parsed.action === 'add_wholesaler_entry' && parsed.wholesalerKey) {
      addAIChatBubble('bot', parsed.reply || 'Toptancı ekstresine kayıt girmek istiyorum, onaylıyor musunuz?');
      handleAIWholesalerEntry(parsed);
    } else if (parsed.action === 'navigate' && parsed.module) {
      addAIChatBubble('bot', parsed.reply || 'Yönlendiriliyor...');
      const tabMap = {
        'borc': 'borc',
        'acikhesap': 'acikhesap',
        'toptanci': 'toptanci',
        'siparis': 'siparis',
        'fis': 'fis',
        'stok': 'stok',
        'raporlar': 'raporlar',
        'yerlesim': 'yerlesim',
        'gorevler': 'gorevler',
        'ekle': 'ekle'
      };
      const tabName = tabMap[parsed.module];
      if (tabName) {
        // switchTab() zaten kendi içinde yetki kontrolü yapıp alert() ile uyarıyor,
        // ama sohbette daha yumuşak bir bildirim vermek için burada da kontrol ediyoruz.
        const adminOnlyTabs = ['ekle', 'toptanci', 'borc', 'acikhesap', 'fis'];
        const staffTabs = ['siparis', 'raporlar', 'gorevler', 'yerlesim'];
        let blocked = false;
        if (adminOnlyTabs.includes(tabName) && currentRole !== 'admin') blocked = true;
        if (staffTabs.includes(tabName) && currentRole !== 'admin' && currentRole !== 'staff') blocked = true;

        if (blocked) {
          addAIChatBubble('bot', 'Bu modüle erişim yetkiniz yok. Lütfen giriş yapın.', 'error');
        } else {
          switchTab(tabName);
          showToast('Yönlendirildi: ' + tabName);
          if (tabName === 'ekle') {
            setTimeout(() => {
              const el = document.getElementById('bulk-ai-stock-card');
              if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 200);
          }
        }
      } else {
        addAIChatBubble('bot', 'Geçersiz modül.', 'error');
      }
    } else {
      addAIChatBubble('bot', parsed.reply || raw);
    }
  } catch (err) {
    thinkingBubble.remove();
    addAIChatBubble('bot', friendlyAIErrorMessage(err), 'error');
  } finally {
    aiChatBusy = false;
  }
}

// Yazma işlemleri (stok/fiyat değişimi) için kullanıcıdan native confirm() ile onay ister,
// ardından mevcut updateQty/updatePrice fonksiyonlarını kullanarak Firebase'e yazar.
function handleAIChatConfirmAction(parsed) {
  if (currentRole !== 'admin' && currentRole !== 'staff') {
    addAIChatBubble('bot', 'Bu işlemi yapabilmeniz için yönetici veya çalışan girişi yapmanız gerekiyor.', 'error');
    return;
  }
  const p = productsData[parsed.code];
  if (!p) {
    addAIChatBubble('bot', 'Bu ürün kodunu envanterde bulamadım: ' + parsed.code, 'error');
    return;
  }

  if (parsed.action === 'update_stock') {
    const ok = confirm(`${p.name} (${parsed.code})\nMevcut stok: ${p.qty} ${p.unit}\nDeğişim: ${parsed.change > 0 ? '+' : ''}${parsed.change}\n\nOnaylıyor musunuz?`);
    if (ok) {
      updateQty(parsed.code, parsed.change);
      addAIChatBubble('bot', '✅ Stok güncellendi: ' + p.name);
    } else {
      addAIChatBubble('bot', 'İşlem iptal edildi.');
    }
  } else if (parsed.action === 'update_price') {
    const ok = confirm(`${p.name} (${parsed.code})\nMevcut fiyat: ₺${p.price}\nYeni fiyat: ₺${parsed.price}\n\nOnaylıyor musunuz?`);
    if (ok) {
      const aiOldPrice = p.price;
      db.child(parsed.code).update({ price: parseFloat(parsed.price), lastPriceUpdate: new Date().toISOString(), lastUpdatedBy: 'AI Asistan' }, (err) => {
        if (!err) { addAIChatBubble('bot', '✅ Fiyat güncellendi: ' + p.name); logProductChange(parsed.code, p.name, [{ f: 'price', from: aiOldPrice, to: parseFloat(parsed.price) }]); }
        else addAIChatBubble('bot', '❌ Fiyat güncellenemedi: ' + err.message, 'error');
      });
    } else {
      addAIChatBubble('bot', 'İşlem iptal edildi.');
    }
  }
}

// ============================================================
// SEKME İÇİNE GÖMÜLÜ AI ASİSTANLAR (her panel kendi işine hakim)
// ============================================================
// Yeni bir sekmeye asistan eklemek için:
//  1) O sekmenin HTML'ine ".panel-ai-box" kutusunu kopyalayın (siparis'teki gibi),
//     id'lerdeki "siparis" kelimesini yeni panel anahtarıyla değiştirin (örn. "borc").
//  2) Aşağıdaki PANEL_AI_CONFIG'e o anahtarla yeni bir girdi ekleyin:
//     getSystemPrompt(userMessage) -> o panelin işine özel talimat + ilgili veriler
//     handleAction(parsed) -> AI'nin önerdiği işlemi onaylatıp uygulayan kod
const panelAIHistory = {};
const panelAIBusy = {};

const PANEL_AI_CONFIG = {
  siparis: {
    getSystemPrompt: (userMessage) => `Sen "Reyhani Cam Hırdavat" mağazasının SATIŞ / SEPET ekranında çalışan bir yapay zeka asistanısın. Kullanıcı (mağaza çalışanı) sana ürün stok/fiyat sorabilir, sepete ürün eklemeni isteyebilir ya da o an sepette ne olduğunu sorabilir. Sadece bu ekranın işine yardımcı ol; borç, toptancı, malzeme fişi gibi başka konularda kısaca "bunun için ilgili sekmedeki asistana sorabilirsiniz" de.

Sana JSON formatında güncel ürün listesi ve o an sepette olanlar verilecek. SADECE bu verilere dayanarak cevap ver, uydurma bilgi verme.

Cevabını HER ZAMAN şu JSON formatlarından biriyle, başka hiçbir metin eklemeden ver:
{"action":"none","reply":"kullanıcıya gösterilecek doğal, kısa, Türkçe cevap"}
{"action":"add_to_cart","code":"ÜRÜN_KODU","qty":sayı,"reply":"onay için kısa açıklama, örn: 25lik dirsekten 3 adet sepete eklensin mi?"}

Kurallar:
- "code" alanı MUTLAKA sana verilen ürün listesindeki gerçek bir kod olmalı; ürünü isimden bulup doğru kodu kullan.
- Ürünü net bulamıyorsan veya birden fazla eşleşme varsa action:"none" dön ve hangi ürünü kastettiğini sorun.
- Genel sohbet/selamlaşmada action:"none" kullan.
- Asla JSON dışında metin yazma, kod bloğu (\`\`\`) kullanma.

Güncel ürün listesi (JSON):
${buildInventoryContextForAI(userMessage)}

Şu an sepette olanlar (JSON):
${JSON.stringify(cart.map(i => ({ kod: i.code, ad: i.name, miktar: i.qty })))}`,
    handleAction: (parsed) => {
      if (parsed.action !== 'add_to_cart' || !parsed.code) return false;
      if (currentRole !== 'admin' && currentRole !== 'staff') {
        addPanelAIBubble('siparis', 'bot', 'Bu işlemi yapabilmeniz için yönetici veya çalışan girişi yapmanız gerekiyor.', 'error');
        return true;
      }
      const p = productsData[parsed.code];
      if (!p) {
        addPanelAIBubble('siparis', 'bot', 'Bu ürün kodunu envanterde bulamadım: ' + parsed.code, 'error');
        return true;
      }
      const qty = Number(parsed.qty) > 0 ? Number(parsed.qty) : 1;
      const ok = confirm(`${p.name} (${parsed.code})\n${qty} ${p.unit || 'Adet'} sepete eklensin mi?`);
      if (ok) {
        const existingIndex = cart.findIndex(item => item.code === parsed.code);
        if (existingIndex !== -1) {
          cart[existingIndex].qty += qty;
          cart[existingIndex].total = cart[existingIndex].qty * cart[existingIndex].price;
        } else {
          const price = Number(p.price || 0);
          cart.push({ code: p.code, name: p.name, price, qty, unit: p.unit || 'Adet', total: price * qty });
        }
        renderCart();
        addPanelAIBubble('siparis', 'bot', '✅ Sepete eklendi: ' + p.name);
      } else {
        addPanelAIBubble('siparis', 'bot', 'İşlem iptal edildi.');
      }
      return true;
    }
  }
};

function addPanelAIBubble(panelKey, role, text, extraClass) {
  const wrap = document.getElementById(panelKey + '-ai-messages');
  if (!wrap) return null;
  const div = document.createElement('div');
  div.className = 'ai-msg ' + (role === 'user' ? 'user' : 'bot') + (extraClass ? ' ' + extraClass : '');
  div.textContent = text;
  wrap.appendChild(div);
  wrap.scrollTop = wrap.scrollHeight;
  return div;
}

async function sendPanelAIMessage(panelKey) {
  const cfg = PANEL_AI_CONFIG[panelKey];
  if (!cfg) return;
  if (panelAIBusy[panelKey]) return;

  const input = document.getElementById(panelKey + '-ai-input');
  if (!input) return;
  const userMessage = input.value.trim();
  if (!userMessage) return;

  let key = getGeminiApiKey();
  if (!key) {
    key = prompt("Bu asistanı kullanmak için Google API Anahtarınızı girin:");
    if (!key) return;
    saveGeminiApiKey(key);
  }

  if (!panelAIHistory[panelKey]) panelAIHistory[panelKey] = [];

  input.value = '';
  addPanelAIBubble(panelKey, 'user', userMessage);
  panelAIHistory[panelKey].push({ role: 'user', text: userMessage });
  const thinkingBubble = addPanelAIBubble(panelKey, 'bot', 'Yazıyor...', 'thinking');
  panelAIBusy[panelKey] = true;

  try {
    const systemPrompt = cfg.getSystemPrompt(userMessage);
    const apiUrl = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=" + encodeURIComponent(key.trim());

    const contents = [
      { role: 'user', parts: [{ text: systemPrompt }] },
      { role: 'model', parts: [{ text: '{"action":"none","reply":"Anladım, yardımcı olmaya hazırım."}' }] }
    ];
    // Hız için sadece son 10 mesajı gönderiyoruz
    panelAIHistory[panelKey].slice(-10).forEach(h => {
      contents.push({ role: h.role === 'user' ? 'user' : 'model', parts: [{ text: h.text }] });
    });

    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents })
    });

    const data = await response.json();
    if (data.error) throw new Error(data.error.message);
    if (!data.candidates || !data.candidates[0]?.content?.parts[0]?.text) {
      throw new Error("Yapay zekadan cevap alınamadı.");
    }

    let raw = data.candidates[0].content.parts[0].text.replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
    let parsed;
    try { parsed = JSON.parse(raw); } catch (e) { parsed = { action: 'none', reply: raw }; }

    panelAIHistory[panelKey].push({ role: 'model', text: raw });
    thinkingBubble.remove();

    const handled = cfg.handleAction ? cfg.handleAction(parsed) : false;
    if (!handled) {
      addPanelAIBubble(panelKey, 'bot', parsed.reply || raw);
    }
  } catch (err) {
    thinkingBubble.remove();
    addPanelAIBubble(panelKey, 'bot', friendlyAIErrorMessage(err), 'error');
  } finally {
    panelAIBusy[panelKey] = false;
  }
}

// Tüm betikler yüklendi: bekleyen Firebase dinleyicilerini şimdi çalıştır
if (typeof flushReadyQueue === 'function') flushReadyQueue();
