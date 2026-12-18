var APP_BUILD_OPERATIONS = '23';
var fisUndoStack; if (typeof fisUndoStack === 'undefined' || !fisUndoStack) fisUndoStack = []; // geri alma geçmişi (her dosyada güvenli tanım)
// ============================================================
// DİĞER FONKSİYONLAR
// ============================================================

function toggleStandForm() {
  if (currentRole !== 'admin') return;
  const card = document.getElementById('stand-form-card');
  card.style.display = (card.style.display === 'none' || !card.style.display) ? 'block' : 'none';
}

function maybeSeedDefaultPlans() {
  if (Object.keys(layoutPlans).length > 0) return;
  dbLayout.child('plans').update({
    magaza: { name: 'Mağaza', visibility: 'public' },
    depo:   { name: 'Depo', visibility: 'admin' }
  });
}

function accessiblePlans() {
  return Object.keys(layoutPlans)
    .filter(id => currentRole === 'admin' || layoutPlans[id].visibility === 'public')
    .sort((a, b) => layoutPlans[a].name.localeCompare(layoutPlans[b].name, 'tr'));
}

function renderPlanSelector() {
  const sel = document.getElementById('plan-select');
  if (!sel) return;
  const ids = accessiblePlans();

  if (!ids.includes(currentPlanId)) {
    currentPlanId = ids[0] || null;
  }

  if (ids.length === 0) {
    sel.innerHTML = '<option value="">Kroki yok</option>';
  } else {
    sel.innerHTML = ids.map(id => {
      const p = layoutPlans[id];
      const lockIcon = p.visibility === 'admin' ? '🔒 ' : '';
      return `<option value="${id}" ${id === currentPlanId ? 'selected' : ''}>${lockIcon}${p.name}</option>`;
    }).join('');
  }

  document.getElementById('delete-plan-btn').style.display = (currentRole === 'admin' && ids.length > 1) ? 'inline-block' : 'none';
}

function switchPlan() {
  const sel = document.getElementById('plan-select');
  currentPlanId = sel.value;
  renderLayoutGrid();
}

function addPlan() {
  if (currentRole !== 'admin') return;
  const name = document.getElementById('np-name').value.trim();
  const visibility = document.getElementById('np-visibility').value;
  if (!name) { alert("Kroki adı girin (örn: Depo, 2. Kat Ambar)."); return; }

  let id = name.toLowerCase()
    .replace(/ç/g,'c').replace(/ğ/g,'g').replace(/ı/g,'i').replace(/ö/g,'o').replace(/ş/g,'s').replace(/ü/g,'u')
    .replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  if (!id) id = 'kroki-' + Date.now();
  if (layoutPlans[id]) id = id + '-' + Math.floor(Math.random() * 900 + 100);

  dbLayout.child('plans').child(id).set({ name, visibility }, (err) => {
    if (err) { alert("Eklenemedi: " + err.message); return; }
    document.getElementById('np-name').value = '';
    document.getElementById('new-plan-form').style.display = 'none';
    currentPlanId = id;
    showToast("Kroki eklendi: " + name);
  });
}

function toggleNewPlanForm() {
  if (currentRole !== 'admin') return;
  const f = document.getElementById('new-plan-form');
  f.style.display = (f.style.display === 'none' || !f.style.display) ? 'block' : 'none';
}

function deleteCurrentPlan() {
  if (currentRole !== 'admin' || !currentPlanId) return;
  const plan = layoutPlans[currentPlanId];
  if (!plan) return;
  if (accessiblePlans().length <= 1) { alert("Son kroki silinemez."); return; }
  if (!confirm(`"${plan.name}" krokisini ve içindeki TÜM standları kalıcı olarak silmek istiyor musunuz? Bu işlem geri alınamaz.`)) return;

  const updates = { ['plans/' + currentPlanId]: null };
  Object.keys(layoutData.stands || {}).forEach(letter => {
    const s = layoutData.stands[letter];
    if ((s.planId || 'magaza') === currentPlanId) updates['stands/' + letter] = null;
  });
  dbLayout.update(updates, () => showToast("Kroki silindi."));
}

const STAND_SIZE_PRESETS = {
  small:  { w: 11, h: 14 },
  medium: { w: 15, h: 18 },
  large:  { w: 24, h: 24 },
  wide:   { w: 32, h: 12 }
};

function addStand() {
  if (currentRole !== 'admin') return;
  const letter = document.getElementById('ns-letter').value.trim().toUpperCase();
  const slots = parseInt(document.getElementById('ns-slots').value, 10) || 1;
  const sizeKey = document.getElementById('ns-size').value;
  const size = STAND_SIZE_PRESETS[sizeKey] || STAND_SIZE_PRESETS.medium;
  const label = document.getElementById('ns-label').value.trim();

  if (!letter || !/^[A-ZÇĞİÖŞÜ0-9]{1,2}$/.test(letter)) {
    alert("Stand harfi 1-2 karakter olmalı (örn: A, B, K2).");
    return;
  }
  if (layoutData.stands && layoutData.stands[letter]) {
    alert("Bu harfte bir stand zaten var: " + letter);
    return;
  }

  const existingCount = Object.values(layoutData.stands || {}).filter(s => (s.planId || 'magaza') === currentPlanId).length;
  const x = Math.min(80, (existingCount * 9) % 82);
  const y = Math.min(78, Math.floor((existingCount * 9) / 82) * 22);

  dbLayout.child('stands').child(letter).set({ x, y, w: size.w, h: size.h, slotCount: slots, label, planId: currentPlanId }, (err) => {
    if (err) { alert("Kaydedilemedi: " + err.message); return; }
    showToast("Stand eklendi: " + letter + " — krokide sürükleyerek yerine taşıyabilirsiniz.");
    document.getElementById('ns-letter').value = '';
    document.getElementById('ns-label').value = '';
    document.getElementById('stand-form-card').style.display = 'none';
  });
}

function deleteStand(evt, letter) {
  if (currentRole !== 'admin') return;
  evt.stopPropagation();
  if (!confirm(`"${letter}" standını krokiden silmek istiyor musunuz? (Bu standa atanmış ürünlerin konum bilgisi otomatik temizlenmez, gerekirse elle güncelleyin.)`)) return;
  dbLayout.child('stands').child(letter).remove(() => showToast("Stand silindi."));
}

function productsInStand(letter) {
  return Object.values(productsData).filter(p => p.location && p.location.split('-')[0] === letter);
}

function migrateStandIfNeeded(letter, s) {
  if (s.x != null && s.y != null && s.planId) return s;
  const migrated = {
    ...s,
    x: s.x != null ? s.x : Math.min(85, (s.col || 0) * 16),
    y: s.y != null ? s.y : Math.min(80, (s.row || 0) * 20),
    w: s.w || STAND_SIZE_PRESETS.medium.w,
    h: s.h || STAND_SIZE_PRESETS.medium.h,
    planId: s.planId || 'magaza'
  };
  dbLayout.child('stands').child(letter).update({ x: migrated.x, y: migrated.y, w: migrated.w, h: migrated.h, planId: migrated.planId });
  return migrated;
}

function renderLayoutGrid() {
  const canvas = document.getElementById('layout-grid');
  if (!canvas) return;

  if (!currentPlanId) {
    canvas.innerHTML = `<p style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; text-align:center; color:var(--steel); font-size:13px; padding:20px;">${currentRole === 'admin' ? 'Önce "+ Yeni Kroki" ile bir kroki oluşturun.' : 'Görüntülenebilir bir kroki yok.'}</p>`;
    return;
  }

  const allStands = (layoutData && layoutData.stands) ? layoutData.stands : {};
  const letters = Object.keys(allStands)
    .filter(l => (allStands[l].planId || 'magaza') === currentPlanId)
    .sort();

  if (letters.length === 0) {
    canvas.innerHTML = `<p style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; text-align:center; color:var(--steel); font-size:13px; padding:20px;">Bu krokide henüz stand yok. ${currentRole === 'admin' ? '"+ Stand Ekle" ile başlayın.' : 'Yönetici standları tanımladığında burada görünecek.'}</p>`;
    return;
  }

  canvas.innerHTML = '';
  canvas.classList.toggle('view-only', currentRole !== 'admin' || !layoutEditMode);
  letters.forEach(letter => {
    let s = allStands[letter];
    s = migrateStandIfNeeded(letter, s);
    const count = productsInStand(letter).length;
    const box = document.createElement('div');
    box.className = 'stand-box' + (count > 0 ? ' has-items' : ' empty-stand');
    box.id = 'stand-' + letter;
    box.style.left = (s.x || 0) + '%';
    box.style.top = (s.y || 0) + '%';
    box.style.width = (s.w || STAND_SIZE_PRESETS.medium.w) + '%';
    box.style.height = (s.h || STAND_SIZE_PRESETS.medium.h) + '%';
    box.innerHTML = `
      ${currentRole === 'admin' ? `
        <button class="stand-del" onclick="deleteStand(event, '${letter}')">✕</button>
        <button class="stand-rotate" onclick="rotateStand(event, '${letter}')" title="90° Döndür">⟲</button>
      ` : ''}
      <span class="stand-status-dot">${count > 0 ? '🟢' : '⚪'}</span>
      <div class="stand-letter">${letter}</div>
      <div class="stand-label">${s.label || ''}</div>
      <div class="stand-count">${count} ürün · ${s.slotCount || 0} bölme</div>
      ${(currentRole === 'admin' && layoutEditMode) ? `<div class="stand-resize-handle" title="Sürükleyerek boyutlandır"></div>` : ''}
    `;
    box.addEventListener('mousedown', (e) => startStandDrag(e, letter));
    box.addEventListener('touchstart', (e) => startStandDrag(e, letter), { passive: false });
    box.addEventListener('click', () => { if (currentRole !== 'admin' || !layoutEditMode) openStandDetail(letter); });
    canvas.appendChild(box);

    if (currentRole === 'admin' && layoutEditMode) {
      const handle = box.querySelector('.stand-resize-handle');
      if (handle) {
        handle.addEventListener('mousedown', (e) => startStandResize(e, letter));
        handle.addEventListener('touchstart', (e) => startStandResize(e, letter), { passive: false });
      }
    }
  });
}

function rotateStand(evt, letter) {
  if (currentRole !== 'admin') return;
  evt.stopPropagation();
  const s = layoutData.stands[letter];
  if (!s) return;
  const w = s.w || STAND_SIZE_PRESETS.medium.w;
  const h = s.h || STAND_SIZE_PRESETS.medium.h;
  const maxX = Math.max(0, 100 - h);
  const maxY = Math.max(0, 100 - w);
  dbLayout.child('stands').child(letter).update({
    w: h, h: w,
    x: Math.min(maxX, s.x || 0),
    y: Math.min(maxY, s.y || 0)
  });
}

let standDrag = null;
let standResize = null;
let layoutEditMode = false;

function toggleLayoutEditMode() {
  if (currentRole !== 'admin') return;
  layoutEditMode = !layoutEditMode;
  const btn = document.getElementById('edit-mode-toggle-btn');
  const hint = document.getElementById('layout-hint-text');
  if (layoutEditMode) {
    btn.textContent = '🔓 Düzenle Modu: Açık';
    btn.classList.add('btn-primary');
    btn.classList.remove('btn-dark');
    hint.innerHTML = '<b>Düzenleme modu açık:</b> Standları sürükleyerek taşıyabilir, sağ-alt köşesindeki sarı koldan tutup <b>boyutlandırabilir</b>, ⟲ ile döndürebilirsiniz. Bitirince tekrar kapatmayı unutmayın.';
  } else {
    btn.textContent = '✏️ Düzenle Modu: Kapalı';
    btn.classList.remove('btn-primary');
    btn.classList.add('btn-dark');
    hint.innerHTML = 'Bir standa <b>tıklayınca</b> içindekileri görürsünüz. Standları taşımak için önce "✏️ Düzenle Modu"nu açın. 🟢 dolu, ⚪ boş standı gösterir.';
  }
  renderLayoutGrid();
}

function startStandDrag(evt, letter) {
  if (currentRole !== 'admin' || !layoutEditMode) return;
  evt.preventDefault();
  const canvas = document.getElementById('layout-grid');
  const rect = canvas.getBoundingClientRect();
  const point = evt.touches ? evt.touches[0] : evt;
  const s = layoutData.stands[letter] || {};
  standDrag = {
    letter,
    rect,
    startX: point.clientX,
    startY: point.clientY,
    origX: s.x || 0,
    origY: s.y || 0,
    w: s.w || STAND_SIZE_PRESETS.medium.w,
    h: s.h || STAND_SIZE_PRESETS.medium.h,
    moved: false,
    newX: null,
    newY: null
  };
  document.getElementById('stand-' + letter).classList.add('dragging');
  window.addEventListener('mousemove', onStandDragMove);
  window.addEventListener('touchmove', onStandDragMove, { passive: false });
  window.addEventListener('mouseup', endStandDrag);
  window.addEventListener('touchend', endStandDrag);
}

function onStandDragMove(evt) {
  if (!standDrag) return;
  evt.preventDefault();
  const point = evt.touches ? evt.touches[0] : evt;
  const dx = ((point.clientX - standDrag.startX) / standDrag.rect.width) * 100;
  const dy = ((point.clientY - standDrag.startY) / standDrag.rect.height) * 100;
  if (Math.abs(dx) > 0.6 || Math.abs(dy) > 0.6) standDrag.moved = true;
  const maxX = Math.max(0, 100 - standDrag.w);
  const maxY = Math.max(0, 100 - standDrag.h);
  const newX = Math.min(maxX, Math.max(0, standDrag.origX + dx));
  const newY = Math.min(maxY, Math.max(0, standDrag.origY + dy));
  const box = document.getElementById('stand-' + standDrag.letter);
  if (box) { box.style.left = newX + '%'; box.style.top = newY + '%'; }
  standDrag.newX = newX;
  standDrag.newY = newY;
}

function endStandDrag() {
  if (!standDrag) return;
  const { letter, moved, newX, newY } = standDrag;
  const box = document.getElementById('stand-' + letter);
  if (box) box.classList.remove('dragging');

  window.removeEventListener('mousemove', onStandDragMove);
  window.removeEventListener('touchmove', onStandDragMove);
  window.removeEventListener('mouseup', endStandDrag);
  window.removeEventListener('touchend', endStandDrag);

  if (moved && newX != null) {
    dbLayout.child('stands').child(letter).update({ x: newX, y: newY });
  } else {
    openStandDetail(letter);
  }
  standDrag = null;
}

function startStandResize(evt, letter) {
  if (currentRole !== 'admin' || !layoutEditMode) return;
  evt.preventDefault();
  evt.stopPropagation();
  const canvas = document.getElementById('layout-grid');
  const rect = canvas.getBoundingClientRect();
  const point = evt.touches ? evt.touches[0] : evt;
  const s = layoutData.stands[letter] || {};
  standResize = {
    letter,
    rect,
    startX: point.clientX,
    startY: point.clientY,
    origW: s.w || STAND_SIZE_PRESETS.medium.w,
    origH: s.h || STAND_SIZE_PRESETS.medium.h,
    x: s.x || 0,
    y: s.y || 0
  };
  const box = document.getElementById('stand-' + letter);
  if (box) box.classList.add('dragging');
  window.addEventListener('mousemove', onStandResizeMove);
  window.addEventListener('touchmove', onStandResizeMove, { passive: false });
  window.addEventListener('mouseup', endStandResize);
  window.addEventListener('touchend', endStandResize);
}

function onStandResizeMove(evt) {
  if (!standResize) return;
  evt.preventDefault();
  const point = evt.touches ? evt.touches[0] : evt;
  const dxPercent = ((point.clientX - standResize.startX) / standResize.rect.width) * 100;
  const dyPercent = ((point.clientY - standResize.startY) / standResize.rect.height) * 100;
  const MIN_SIZE = 6;
  const maxW = 100 - standResize.x;
  const maxH = 100 - standResize.y;
  const newW = Math.min(maxW, Math.max(MIN_SIZE, standResize.origW + dxPercent));
  const newH = Math.min(maxH, Math.max(MIN_SIZE, standResize.origH + dyPercent));
  const box = document.getElementById('stand-' + standResize.letter);
  if (box) {
    box.style.width = newW + '%';
    box.style.height = newH + '%';
  }
  standResize.newW = newW;
  standResize.newH = newH;
}

function endStandResize() {
  if (!standResize) return;
  const { letter, newW, newH } = standResize;
  const box = document.getElementById('stand-' + letter);
  if (box) box.classList.remove('dragging');

  window.removeEventListener('mousemove', onStandResizeMove);
  window.removeEventListener('touchmove', onStandResizeMove);
  window.removeEventListener('mouseup', endStandResize);
  window.removeEventListener('touchend', endStandResize);

  if (newW != null) {
    dbLayout.child('stands').child(letter).update({
      w: Math.round(newW * 10) / 10,
      h: Math.round(newH * 10) / 10
    });
  }
  standResize = null;
}

// ============================================================
// STAND DETAYI + RAF BÖLMESİNE ÜRÜN YERLEŞTİRME (yönetici + çalışan)
// Bölmeye tıkla → ürün ara → "Yerleştir". Konum ürüne "A-3" biçiminde yazılır (düzenleme ekranındakiyle aynı alan).
// ============================================================
let slotPickerState = { letter: null, slot: null };

function canPlaceInSlots() { return currentRole === 'admin' || currentRole === 'staff'; }

function openStandDetail(letter, keepPicker) {
  const s = layoutData.stands[letter];
  if (!s) return;
  slotPickerState.letter = letter;
  if (!keepPicker) slotPickerState.slot = null;
  document.getElementById('stand-detail-title').textContent = `Stand ${letter}${s.label ? ' — ' + s.label : ''}`;
  const itemsInStand = productsInStand(letter);
  const bySlot = {};
  itemsInStand.forEach(p => {
    const slotNum = p.location.split('-')[1] || '?';
    if (!bySlot[slotNum]) bySlot[slotNum] = [];
    bySlot[slotNum].push(p);
  });

  const can = canPlaceInSlots();
  let html = can
    ? '<p style="font-size:12px; color:var(--steel); margin:0 0 4px;">👆 Bir bölmeye <b>tıklayarak</b> ürün yerleştirebilir, yerleştirdiğiniz ürünü çıkarabilirsiniz.</p>'
    : '';
  html += '<div class="slot-grid">';
  const slotCount = s.slotCount || 0;
  for (let i = 1; i <= slotCount; i++) {
    const items = bySlot[String(i)] || [];
    const cls = 'slot-cell' + (items.length ? ' filled' : ' empty-slot') + (can ? ' clickable' : '') + (slotPickerState.slot === String(i) ? ' selected' : '');
    html += `
      <div class="${cls}" ${can ? `data-slot="${i}"` : ''}>
        <div class="slot-num">${wsFilterEsc(letter)}-${i}</div>
        ${items.map(p => `<div class="slot-item">${wsFilterEsc(p.name)}</div>`).join('') ||
          (can ? '<div class="slot-item slot-add">＋ ekle</div>' : '<div class="slot-item" style="color:var(--steel-line);">boş</div>')}
        ${(items.length && can) ? '<div class="slot-item slot-add">＋ / ✎</div>' : ''}
      </div>
    `;
  }
  html += '</div><div id="slot-picker"></div>';
  const body = document.getElementById('stand-detail-body');
  body.innerHTML = html;
  body.onclick = standDetailClick;
  document.getElementById('stand-detail-modal').style.display = 'block';
  if (can && slotPickerState.slot) renderSlotPicker();
}

// Modal içindeki tüm tıklamalar (bölme seçme / yerleştir / çıkar) tek yerden yönetilir
function standDetailClick(e) {
  if (!canPlaceInSlots()) return;
  const act = e.target.closest('[data-act]');
  if (act) {
    const code = act.getAttribute('data-code');
    if (act.getAttribute('data-act') === 'place') placeProductInSlot(code);
    else if (act.getAttribute('data-act') === 'remove') removeProductFromSlot(code);
    return;
  }
  const cell = e.target.closest('.slot-cell[data-slot]');
  if (cell) {
    slotPickerState.slot = cell.getAttribute('data-slot');
    openStandDetail(slotPickerState.letter, true);
  }
}

function renderSlotPicker() {
  const box = document.getElementById('slot-picker');
  const { letter, slot } = slotPickerState;
  if (!box || !letter || !slot) return;
  const loc = `${letter}-${slot}`;
  const inSlot = Object.values(productsData).filter(p => p.location === loc);
  box.innerHTML = `
    <div style="margin-top:14px; padding:12px; border:2px solid var(--safety); border-radius:10px; background:#FFFBEB;">
      <div style="font-family:'Oswald',sans-serif; font-size:17px; margin-bottom:8px;">📍 ${wsFilterEsc(loc)} bölmesi</div>
      ${inSlot.length ? `
        <div style="font-size:11px; color:var(--steel); text-transform:uppercase; margin-bottom:4px;">Bu bölmedekiler</div>
        ${inSlot.map(p => `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:5px 0; border-bottom:1px dashed var(--steel-line);">
            <span style="font-size:13px;">${wsFilterEsc(p.name)} <small style="color:var(--steel);">(stok ${p.qty ?? 0})</small></span>
            <button type="button" class="btn btn-danger btn-sm" style="width:auto; padding:4px 10px;" data-act="remove" data-code="${wsFilterEsc(p.code)}">Çıkar</button>
          </div>`).join('')}
        <div style="height:10px;"></div>` : ''}
      <label style="margin-bottom:4px;">Yerleştirilecek ürünü ara (ad, kod veya barkod)</label>
      <input type="text" id="slot-picker-search" placeholder="Örn: vida, silikon, 8690..." oninput="renderSlotPickerResults()" autocomplete="off">
      <div id="slot-picker-results" style="margin-top:8px;"></div>
    </div>`;
  renderSlotPickerResults();
  const inp = document.getElementById('slot-picker-search');
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  if (inp) setTimeout(() => inp.focus(), 50);
}

function renderSlotPickerResults() {
  const out = document.getElementById('slot-picker-results');
  if (!out) return;
  const loc = `${slotPickerState.letter}-${slotPickerState.slot}`;
  const q = ((document.getElementById('slot-picker-search') || {}).value || '').trim().toLocaleLowerCase('tr-TR');
  const qNoSpace = q.replace(/\s+/g, '');
  let list = Object.values(productsData).filter(p => p && p.code && p.location !== loc);
  let title;
  if (q) {
    list = list.filter(p => productMatchesQuery(p, q)).sort((a, b) => productSearchScore(b, q) - productSearchScore(a, q));
    title = list.length ? '' : '<div style="font-size:12px; color:var(--steel);">Eşleşen ürün yok.</div>';
  } else {
    list = list.filter(p => !p.location).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'tr'));
    title = list.length ? '<div style="font-size:11px; color:var(--steel); text-transform:uppercase; margin-bottom:4px;">Yeri henüz atanmamış ürünler</div>' : '<div style="font-size:12px; color:var(--steel);">Aramak için ürün adı yazın.</div>';
  }
  const shown = list.slice(0, 15);
  out.innerHTML = title + shown.map(p => `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:7px 0; border-top:1px solid var(--steel-line);">
      <div style="min-width:0;">
        <div style="font-size:13px; font-weight:600; overflow-wrap:anywhere;">${wsFilterEsc(p.name)}</div>
        <div style="font-size:11px; color:var(--steel);">${wsFilterEsc(p.code)} · stok ${p.qty ?? 0} ${wsFilterEsc(p.unit || '')}${p.location ? ` · <b style="color:#B45309;">📍 şu an ${wsFilterEsc(p.location)}</b>` : ''}</div>
      </div>
      <button type="button" class="btn btn-primary btn-sm" style="width:auto; flex-shrink:0;" data-act="place" data-code="${wsFilterEsc(p.code)}">${p.location ? 'Taşı' : 'Yerleştir'}</button>
    </div>`).join('') + (list.length > shown.length ? `<div style="font-size:11px; color:var(--steel); padding-top:6px;">…ve ${list.length - shown.length} ürün daha. Aramayı daraltın.</div>` : '');
}

function afterSlotChange() {
  try { renderLayoutGrid(); } catch (e) {}
  openStandDetail(slotPickerState.letter, true);
}

function placeProductInSlot(code) {
  if (!canPlaceInSlots()) return;
  const { letter, slot } = slotPickerState;
  const p = productsData[code];
  if (!p || !letter || !slot) return;
  const loc = `${letter}-${slot}`;
  const old = p.location || null;
  if (old === loc) { showToast('Ürün zaten bu bölmede.'); return; }
  if (old && !confirm(`"${p.name}" şu an ${old} konumunda.\n\n${loc} bölmesine taşınsın mı?`)) return;
  db.child(code).child('location').set(loc).then(() => {
    p.location = loc;
    if (typeof logProductChange === 'function') logProductChange(code, p.name, [{ f: 'location', from: old, to: loc }]);
    showToast(old ? `📍 "${p.name}" ${old} → ${loc} taşındı.` : `📍 "${p.name}" ${loc} bölmesine yerleştirildi.`);
    afterSlotChange();
  }).catch(err => alert('Ürün yerleştirilemedi: ' + ((err && err.message) || err)));
}

function removeProductFromSlot(code) {
  if (!canPlaceInSlots()) return;
  const p = productsData[code];
  if (!p || !p.location) return;
  if (!confirm(`"${p.name}" ${p.location} bölmesinden çıkarılsın mı? (Ürünün konumu "atanmamış" olur, stoğu değişmez.)`)) return;
  const old = p.location;
  db.child(code).child('location').remove().then(() => {
    p.location = null;
    if (typeof logProductChange === 'function') logProductChange(code, p.name, [{ f: 'location', from: old, to: null }]);
    showToast(`"${p.name}" ${old} bölmesinden çıkarıldı.`);
    afterSlotChange();
  }).catch(err => alert('Ürün çıkarılamadı: ' + ((err && err.message) || err)));
}

function closeStandDetail() {
  document.getElementById('stand-detail-modal').style.display = 'none';
}

// Stand adını değiştirme (Yerleşim sekmesi)
function editStandLabel() {
  const modal = document.getElementById('stand-detail-modal');
  const titleEl = document.getElementById('stand-detail-title');
  const currentText = titleEl.textContent;
  const letter = currentText.split(' ')[1]; // "Stand A — ..." -> A
  if (!letter) return;
  const s = layoutData.stands[letter];
  if (!s) return;
  const newLabel = prompt("Stand için yeni açıklama girin:", s.label || '');
  if (newLabel === null) return;
  dbLayout.child('stands').child(letter).update({ label: newLabel.trim() }, (err) => {
    if (!err) {
      showToast("Stand adı güncellendi.");
      closeStandDetail();
    }
  });
}

function findProductLocation() {
  const q = document.getElementById('layout-search').value.trim().toLowerCase();
  const resultBox = document.getElementById('layout-search-result');
  if (highlightTimer) { clearTimeout(highlightTimer); highlightTimer = null; }
  document.querySelectorAll('.stand-box.highlight').forEach(el => el.classList.remove('highlight'));

  if (!q) { resultBox.innerHTML = ''; return; }

  const matches = searchProducts(q, 8);

  if (matches.length === 0) {
    resultBox.innerHTML = `<p style="font-size:12px; color:var(--steel); margin-top:8px;">Eşleşen ürün yok.</p>`;
    return;
  }

  resultBox.innerHTML = matches.map(p => `
    <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 0; border-top:1px solid var(--steel-line);">
      <span style="font-size:13px;">${p.name}</span>
      ${p.location
        ? `<span class="location-badge" onclick="highlightStand('${p.location.split('-')[0]}')">📍 ${p.location}</span>`
        : `<span style="font-size:11px; color:var(--steel);">Konum atanmamış</span>`}
    </div>
  `).join('');
}

function highlightStand(letter) {
  const s = layoutData.stands ? layoutData.stands[letter] : null;
  if (!s) { showToast("Bu stand krokide bulunamadı: " + letter); return; }

  const targetPlanId = s.planId || 'magaza';
  const plan = layoutPlans[targetPlanId];
  if (plan && plan.visibility === 'admin' && currentRole !== 'admin') {
    showToast("Bu konum sadece yöneticiye açık bir krokide.");
    return;
  }

  const doHighlight = () => {
    const box = document.getElementById('stand-' + letter);
    if (!box) return;
    document.querySelectorAll('.stand-box.highlight').forEach(el => el.classList.remove('highlight'));
    box.classList.add('highlight');
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (highlightTimer) clearTimeout(highlightTimer);
    highlightTimer = setTimeout(() => box.classList.remove('highlight'), 4000);
  };

  if (currentPlanId !== targetPlanId) {
    currentPlanId = targetPlanId;
    renderPlanSelector();
    renderLayoutGrid();
    setTimeout(doHighlight, 60);
  } else {
    doHighlight();
  }
}

function goToLocation(location) {
  if (!location) return;
  switchTab('yerlesim');
  setTimeout(() => highlightStand(location.split('-')[0]), 150);
}

function currentBrandList() {
  return Object.keys(brandSettingsData).sort((a, b) => a.localeCompare(b, 'tr'));
}

function maybeSeedDefaultBrands() {
  if (Object.keys(brandSettingsData).length > 0) return;
  const updates = {};
  DEFAULT_BRANDS.forEach(b => {
    updates['brand_settings/' + b] = { discount: 0, vat: 0, profit: 0 };
  });
  dbRoot.update(updates);
}

function populateBrandSelect(selectId, selectedValue) {
  const sel = document.getElementById(selectId);
  if (!sel) return;
  sel.innerHTML = '<option value="">Marka Seçilmedi</option>' +
    currentBrandList().map(b => `<option value="${b}">${b}</option>`).join('');
  sel.value = selectedValue || '';
}

// Stok Listesi'ndeki "🏷️ Tüm Markalar" filtre kutusunu doldurur — marka
// isminin yanında (varsa) malzeme sınıfını da gösterir ki admin hangi markanın
// hangi tür malzeme getirdiğini listeden bakarak hemen görebilsin.
function populateGridBrandFilter() {
  const sel = document.getElementById('brand-filter');
  if (!sel) return;
  const current = sel.value;
  sel.innerHTML = '<option value="">🏷️ Tüm Markalar</option>' +
    currentBrandList().map(b => {
      const cat = brandSettingsData[b] && brandSettingsData[b].category ? ` — ${brandSettingsData[b].category}` : '';
      return `<option value="${b}">${b}${cat}</option>`;
    }).join('');
  sel.value = current || '';
}

// ============================================================
// STOK LİSTESİ — TOPTANCIYA GÖRE FİLTRE
// Ürün → toptancı eşleşmesi malzeme fişlerinden (goods_receipts) çıkarılır:
// bir toptancıdan fişle mal girişi yapılan her ürün o toptancının ürünü sayılır.
// ============================================================
let productWholesalerMap = {};      // { ürünKodu: { toptanciKey: true } }
let wholesalerProductCount = {};    // { toptanciKey: ürün sayısı }
let selectedWsFilter = {};          // { toptanciKey: true }

function wsFilterNorm(v) { return String(v == null ? '' : v).toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ').trim(); }
function wsFilterEsc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

function rebuildProductWholesalerMap() {
  const nameToKey = {};
  Object.keys(wholesalersData || {}).forEach(k => {
    const w = wholesalersData[k];
    if (w && w.name) nameToKey[wsFilterNorm(w.name)] = k;
  });
  const map = {};
  Object.keys(allGoodsReceiptsRaw || {}).forEach(date => {
    const day = allGoodsReceiptsRaw[date] || {};
    Object.keys(day).forEach(rid => {
      const r = day[rid];
      if (!r) return;
      let key = (r.wholesalerKey && wholesalersData[r.wholesalerKey]) ? r.wholesalerKey : nameToKey[wsFilterNorm(r.wholesalerName)];
      if (!key) return;
      (r.items || []).forEach(it => {
        if (!it || !it.code) return;
        (map[it.code] = map[it.code] || {})[key] = true;
      });
    });
  });
  productWholesalerMap = map;
  const counts = {};
  Object.keys(map).forEach(code => {
    if (!productsData[code]) return;
    Object.keys(map[code]).forEach(k => { counts[k] = (counts[k] || 0) + 1; });
  });
  wholesalerProductCount = counts;
  // seçili olup silinmiş toptancıları temizle
  Object.keys(selectedWsFilter).forEach(k => { if (!wholesalersData[k]) delete selectedWsFilter[k]; });
  const panel = document.getElementById('ws-filter-panel');
  if (panel && panel.style.display !== 'none') renderWsFilterPanel();
  updateWsFilterButton();
  if (Object.keys(selectedWsFilter).length && typeof renderGrid === 'function') renderGrid();
}

function productPassesWholesalerFilter(p) {
  const sel = Object.keys(selectedWsFilter);
  if (!sel.length) return true;
  const m = productWholesalerMap[p.code];
  if (!m) return false;
  return sel.some(k => m[k]);
}

function updateWsFilterButton() {
  const btn = document.getElementById('ws-filter-btn');
  if (!btn) return;
  const n = Object.keys(selectedWsFilter).length;
  btn.textContent = n ? `🤝 Toptancı (${n} seçili)` : '🤝 Toptancıya Göre';
  btn.classList.toggle('btn-warning', n > 0);
  btn.classList.toggle('btn-info', n === 0);
}

function toggleWsFilterPanel() {
  const panel = document.getElementById('ws-filter-panel');
  if (!panel) return;
  const open = panel.style.display === 'none';
  panel.style.display = open ? 'block' : 'none';
  if (open) renderWsFilterPanel();
}

function renderWsFilterPanel() {
  const box = document.getElementById('ws-filter-list');
  if (!box) return;
  const q = wsFilterNorm((document.getElementById('ws-filter-search') || {}).value);
  const keys = Object.keys(wholesalersData || {})
    .filter(k => wholesalersData[k] && wholesalersData[k].name)
    .filter(k => !q || wsFilterNorm(wholesalersData[k].name).includes(q))
    .sort((a, b) => wholesalersData[a].name.localeCompare(wholesalersData[b].name, 'tr'));
  if (!keys.length) {
    box.innerHTML = '<div style="color:var(--steel); font-size:12px;">Kayıtlı toptancı bulunamadı.</div>';
    return;
  }
  box.innerHTML = keys.map(k => {
    const checked = selectedWsFilter[k] ? 'checked' : '';
    const cnt = wholesalerProductCount[k] || 0;
    return `<label style="display:flex; align-items:center; gap:8px; background:#fff; border:1px solid ${selectedWsFilter[k] ? 'var(--charcoal)' : 'var(--steel-line)'}; border-radius:6px; padding:7px 9px; cursor:pointer; margin:0; text-transform:none; font-size:13px;">
      <input type="checkbox" ${checked} onchange="toggleWsFilterKey('${wsFilterEsc(k)}', this.checked)" style="width:auto; margin:0;">
      <span style="flex:1;">${wsFilterEsc(wholesalersData[k].name)}</span>
      <span style="font-size:11px; color:var(--steel);">${cnt} ürün</span>
    </label>`;
  }).join('');
}

function toggleWsFilterKey(key, on) {
  if (on) selectedWsFilter[key] = true; else delete selectedWsFilter[key];
  gridCurrentPage = 1;
  updateWsFilterButton();
  renderWsFilterPanel();
  renderGrid();
}

function clearWsFilter() {
  selectedWsFilter = {};
  gridCurrentPage = 1;
  updateWsFilterButton();
  renderWsFilterPanel();
  renderGrid();
}

function addBrandGroup() {
  if (currentRole !== 'admin') return;
  const input = document.getElementById('new-brand-name');
  const name = input.value.trim();
  if (!name) { alert("Marka adı girin."); return; }
  if (brandSettingsData[name]) { alert("Bu marka zaten listede: " + name); return; }
  const categoryEl = document.getElementById('new-brand-category');
  const category = categoryEl ? categoryEl.value.trim() : '';
  dbBrandSettings.child(name).set({ discount: 0, vat: 0, profit: 0, category: category || null }, (err) => {
    if (err) { alert("Eklenemedi: " + err.message); return; }
    input.value = '';
    if (categoryEl) categoryEl.value = '';
    showToast("Marka eklendi: " + name);
  });
}

function deleteBrandGroup(evt, brand) {
  if (currentRole !== 'admin') return;
  evt.stopPropagation();
  if (!confirm(`"${brand}" markasını listeden kalıcı olarak silmek istiyor musunuz? (Bu markaya atanmış ürünlerin marka bilgisi otomatik temizlenmez.)`)) return;
  dbBrandSettings.child(brand).remove(() => showToast("Marka silindi: " + brand));
}

function renderBrandSettings() {
  const box = document.getElementById('brand-settings-list');
  if (!box) return;
  const brands = currentBrandList();

  const assignBox = `
    <div style="padding:10px; margin-bottom:12px; background:#F1F5F9; border:1px solid var(--steel-line); border-radius:6px;">
      <h4 style="margin:0 0 4px; font-family:'Oswald';">🔗 Markasız Ürünleri Markaya Ata</h4>
      <p style="font-size:11px; color:var(--steel); margin:0 0 6px;">Ürün adında marka ismi geçen (ör. "Kale ...") ama markası boş olan ürünleri bulur; onayınızla ilgili markaya bağlar.</p>
      <button class="btn btn-primary btn-sm" style="width:auto;" onclick="openBrandAssignModal()">🔍 Markasız Ürünleri Tara</button>
      <div id="brand-assign-history" style="margin-top:8px;"></div>
    </div>`;

  let html = assignBox + `
    <div style="display:flex; gap:8px; align-items:flex-end; padding-bottom:10px; margin-bottom:4px; border-bottom:2px solid var(--charcoal); flex-wrap:wrap;">
      <div style="flex:1; min-width:120px;"><label style="margin-bottom:2px;">Yeni Marka Adı</label><input type="text" id="new-brand-name" placeholder="Örn: Ege Yıldız"></div>
      <div style="flex:1; min-width:140px;"><label style="margin-bottom:2px;">Malzeme Sınıfı</label><input type="text" id="new-brand-category" list="brand-category-suggestions" placeholder="Örn: Boru/Fitings"></div>
      <button class="btn btn-primary btn-sm" style="width:auto;" onclick="addBrandGroup()">+ Marka Ekle</button>
    </div>
    <datalist id="brand-category-suggestions">${brandCategorySuggestions().map(c => `<option value="${c}"></option>`).join('')}</datalist>
  `;

  if (brands.length === 0) {
    html += `<p style="font-size:12px; color:var(--steel); text-align:center; padding:14px 0;">Henüz marka eklenmedi.</p>`;
  } else {
    html += brands.map(brand => {
      const s = brandSettingsData[brand] || {};
      return `
        <div style="display:flex; gap:8px; align-items:flex-end; padding:8px 0; border-top:1px solid var(--steel-line); flex-wrap:wrap;">
          <div style="flex:1.2; min-width:100px;">
            <label style="margin-bottom:2px;">${brand}</label>
            ${s.category ? `<div style="font-size:10px; color:var(--info); font-weight:600;">🏗️ ${s.category}</div>` : ''}
          </div>
          <div style="flex:1.4; min-width:130px;">
            <label style="margin-bottom:2px;">Malzeme Sınıfı</label>
            <input type="text" id="bs-category-${brand}" list="brand-category-suggestions" value="${s.category || ''}" placeholder="Örn: Boru/Fitings">
          </div>
          <div style="flex:1; min-width:70px;">
            <label style="margin-bottom:2px;">İskonto %</label>
            <input type="number" step="0.01" id="bs-discount-${brand}" value="${s.discount != null ? s.discount : ''}" placeholder="0">
          </div>
          <div style="flex:1; min-width:70px;">
            <label style="margin-bottom:2px;">KDV %</label>
            <input type="number" step="0.01" id="bs-vat-${brand}" value="${s.vat != null ? s.vat : ''}" placeholder="0">
          </div>
          <div style="flex:1; min-width:70px;">
            <label style="margin-bottom:2px;">Kâr %</label>
            <input type="number" step="0.01" id="bs-profit-${brand}" value="${s.profit != null ? s.profit : ''}" placeholder="0">
          </div>
          <button class="btn btn-dark btn-sm" style="width:auto;" onclick="saveBrandSetting('${brand}')">Kaydet</button>
          <button class="stand-del" style="position:static; font-size:16px;" onclick="deleteBrandGroup(event, '${brand}')" title="Markayı Sil">✕</button>
        </div>
      `;
    }).join('');
  }

  html += `
    <div style="margin-top:16px; padding-top:10px; border-top:2px solid var(--charcoal);">
      <h4 style="margin:0 0 4px; font-family:'Oswald';">🕒 Fiyat Güncelleme Geçmişi / Geri Al</h4>
      <p style="font-size:11px; color:var(--steel); margin:0 0 6px;">Marka oranları kaydedilirken yapılan toplu fiyat güncellemeleri burada listelenir. Hata olursa "Geri Al" ile eski fiyatlara dönebilirsiniz.</p>
      <div id="brand-price-history"></div>
    </div>`;

  box.innerHTML = html;
  renderBrandPriceHistory();
  renderBrandAssignHistory();
}

// Marka için "Malzeme Sınıfı" alanında öneri olarak, hem daha önce başka
// markalara girilmiş sınıfları hem de stoktaki ürün kategorilerini toplar —
// böylece admin her seferinde aynı adlandırmayı kullanır, aramada kolay bulunur.
function brandCategorySuggestions() {
  const set = new Set();
  Object.values(brandSettingsData).forEach(s => { if (s && s.category) set.add(s.category); });
  Object.values(productsData).forEach(p => { if (p && p.category) set.add(p.category); });
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'tr-TR'));
}

// ============================================================================
// MARKA BAZLI TOPLU FİYAT GÜNCELLEME
// Marka için KDV / iskonto / kâr kaydedilince, o markadaki stok ürünlerinin
// satış fiyatı yeni oranlara göre yeniden hesaplanır. Önce uyarı + önizleme
// gösterilir, onaylanırsa uygulanır ve her işlem "geri alınabilir" olarak
// brand_price_history düğümüne kaydedilir.
// Formül (uygulamadaki diğer yerlerle aynı): Geliş Fiyatı × (1+KDV) × (1+Kâr)
// Geliş fiyatı zaten iskontolu kaydedildiği için iskonto varsayılan olarak
// tekrar uygulanmaz; istenirse onay penceresindeki kutuyla açılır.
// ============================================================================
let brandPriceHistoryData = {};
let brandPricePlan = null;

dbBrandPriceHistory.limitToLast(30).on('value', (snap) => {
  brandPriceHistoryData = snap.val() || {};
  renderBrandPriceHistory();
});

function calcBrandSalePrice(cost, vat, profit, discount, applyDiscount) {
  const base = applyDiscount ? cost * (1 - (discount || 0) / 100) : cost;
  return Math.round(base * (1 + (vat || 0) / 100) * (1 + (profit || 0) / 100) * 100) / 100;
}

function saveBrandSetting(brand) {
  if (currentRole !== 'admin') return;
  const discount = parseFloat(document.getElementById(`bs-discount-${brand}`).value) || 0;
  const vat = parseFloat(document.getElementById(`bs-vat-${brand}`).value) || 0;
  const profitEl = document.getElementById(`bs-profit-${brand}`);
  const profit = profitEl ? (parseFloat(profitEl.value) || 0) : 0;
  const categoryEl = document.getElementById(`bs-category-${brand}`);
  const category = categoryEl ? categoryEl.value.trim() : '';
  const newSettings = { discount, vat, profit, category: category || null };
  if (brandSettingsData[brand] && brandSettingsData[brand].usdPricing) newSettings.usdPricing = true; // dolar ile fiyatlandırma işareti kaybolmasın

  const products = Object.values(productsData).filter(p => p && p.code && p.brand === brand);
  if (products.length === 0) {
    saveBrandSettingOnly(brand, newSettings);
    return;
  }
  brandPricePlan = { brand, newSettings, products, applyDiscount: false };
  openBrandPriceModal();
}

function saveBrandSettingOnly(brand, newSettings, silent) {
  dbBrandSettings.child(brand).set(newSettings, (err) => {
    if (err) { alert("Kaydedilemedi: " + err.message); return; }
    if (!silent) showToast(`${brand} için oranlar ve malzeme sınıfı kaydedildi — bu markayla eklenen ürünlere/boru boyutlarına otomatik uygulanacak.`);
  });
}

function computeBrandPricePlan() {
  const plan = brandPricePlan;
  const s = plan.newSettings;
  const changes = [];
  let noCost = 0, unchanged = 0;
  plan.products.forEach(p => {
    const cost = Number(p.costPrice) || 0;
    if (cost <= 0) { noCost++; return; }
    const np = calcBrandSalePrice(cost, s.vat, s.profit, s.discount, plan.applyDiscount);
    const op = Number(p.price) || 0;
    const vatSame = (Number(p.vat) || 0) === s.vat;
    const profSame = (p.targetProfit == null ? null : Number(p.targetProfit)) === s.profit;
    if (Math.abs(np - op) < 0.005 && vatSame && profSame) { unchanged++; return; }
    changes.push({ code: p.code, name: p.name || p.code, cost, op, np, ov: p.vat == null ? null : Number(p.vat), opr: p.targetProfit == null ? null : Number(p.targetProfit) });
  });
  plan.changes = changes; plan.noCost = noCost; plan.unchanged = unchanged;
}

function openBrandPriceModal() {
  let ov = document.getElementById('brand-price-modal');
  if (!ov) {
    ov = document.createElement('div');
    ov.className = 'modal-overlay';
    ov.id = 'brand-price-modal';
    ov.style.zIndex = '2100';
    ov.onclick = (e) => { if (e.target === ov) closeBrandPriceModal(); };
    document.body.appendChild(ov);
  }
  renderBrandPriceModal();
  ov.style.display = 'flex';
}

function closeBrandPriceModal() {
  const ov = document.getElementById('brand-price-modal');
  if (ov) ov.style.display = 'none';
  brandPricePlan = null;
}

function toggleBrandPriceDiscount(checked) {
  if (!brandPricePlan) return;
  brandPricePlan.applyDiscount = !!checked;
  renderBrandPriceModal();
}

function renderBrandPriceModal() {
  const ov = document.getElementById('brand-price-modal');
  if (!ov || !brandPricePlan) return;
  computeBrandPricePlan();
  const p = brandPricePlan, s = p.newSettings, ch = p.changes;
  const sample = ch.slice(0, 8).map(c => `
    <tr>
      <td style="padding:4px 6px;">${c.name}</td>
      <td style="padding:4px 6px; text-align:right; font-family:'IBM Plex Mono';">₺${formatMoney(c.op)}</td>
      <td style="padding:4px 6px; text-align:right; font-family:'IBM Plex Mono'; font-weight:bold; color:var(--rust);">₺${formatMoney(c.np)}</td>
    </tr>`).join('');
  ov.innerHTML = `
    <div class="modal-content">
      <button class="modal-close" onclick="closeBrandPriceModal()">X</button>
      <h3 style="margin-top:0; font-family:'Oswald';">⚠️ Fiyatlar Değiştirilecek</h3>
      <p style="font-size:13px; margin-top:-6px;"><b>${p.brand}</b> markasındaki ürünlerin satış fiyatları yeni oranlara göre güncellenecek:<br>
        KDV <b>%${s.vat}</b> · İskonto <b>%${s.discount}</b> · Kâr <b>%${s.profit}</b></p>
      <label style="display:flex; gap:8px; align-items:center; font-size:12px; margin:8px 0; cursor:pointer;">
        <input type="checkbox" ${p.applyDiscount ? 'checked' : ''} onchange="toggleBrandPriceDiscount(this.checked)" style="width:auto;">
        İskontoyu da geliş fiyatına uygula (geliş fiyatı iskontosuz/liste fiyatıysa işaretleyin)
      </label>
      <div style="background:#FFF7ED; border:1px solid #FDBA74; border-radius:6px; padding:8px 10px; font-size:12px; margin-bottom:8px;">
        <b>${ch.length}</b> ürünün fiyatı değişecek
        ${p.unchanged ? ` · ${p.unchanged} ürün zaten güncel` : ''}
        ${p.noCost ? ` · <span style="color:var(--rust);">${p.noCost} ürün geliş fiyatı olmadığı için atlanacak</span>` : ''}
        <br>Formül: Geliş Fiyatı${p.applyDiscount ? ' × (1 − İskonto)' : ''} × (1 + KDV) × (1 + Kâr). İşlem sonrası <b>Geri Al</b> bölümünden eski fiyatlara dönebilirsiniz.
      </div>
      ${ch.length ? `
        <table style="width:100%; font-size:12px; border-collapse:collapse;">
          <thead><tr><th style="text-align:left; padding:4px 6px;">Ürün</th><th style="text-align:right; padding:4px 6px;">Eski</th><th style="text-align:right; padding:4px 6px;">Yeni</th></tr></thead>
          <tbody>${sample}</tbody>
        </table>
        ${ch.length > 8 ? `<div style="font-size:11px; color:var(--steel); margin-top:4px;">… ve ${ch.length - 8} ürün daha</div>` : ''}` : '<p style="font-size:12px; color:var(--steel);">Fiyatı değişecek ürün yok.</p>'}
      <div style="display:flex; gap:8px; margin-top:14px; flex-wrap:wrap;">
        <button class="btn btn-dark btn-sm" style="width:auto;" onclick="closeBrandPriceModal()">İptal</button>
        <button class="btn btn-sm" style="width:auto;" onclick="confirmBrandSettingsOnly()">Sadece oranları kaydet</button>
        <button class="btn btn-primary btn-sm" style="width:auto;" ${ch.length ? '' : 'disabled'} onclick="applyBrandPriceUpdate()">✅ Fiyatları Güncelle</button>
      </div>
    </div>`;
}

function confirmBrandSettingsOnly() {
  if (!brandPricePlan) return;
  const { brand, newSettings } = brandPricePlan;
  closeBrandPriceModal();
  saveBrandSettingOnly(brand, newSettings);
}

async function applyBrandPriceUpdate() {
  if (currentRole !== 'admin' || !brandPricePlan) return;
  computeBrandPricePlan();
  const { brand, newSettings, changes, applyDiscount } = brandPricePlan;
  if (!changes.length) { closeBrandPriceModal(); return; }
  const now = new Date().toISOString();
  const actor = getActorLabel();
  const histKey = dbBrandPriceHistory.push().key;
  const items = {};
  const updates = {};
  changes.forEach(c => {
    items[c.code] = { n: c.name, op: c.op, np: c.np, ov: c.ov, opr: c.opr };
    updates[`products/${c.code}/price`] = c.np;
    updates[`products/${c.code}/vat`] = newSettings.vat;
    updates[`products/${c.code}/targetProfit`] = newSettings.profit;
    updates[`products/${c.code}/lastPriceUpdate`] = now;
    updates[`products/${c.code}/lastUpdatedBy`] = actor + ' (Marka Fiyat Güncelleme: ' + brand + ')';
  });
  updates[`brand_settings/${brand}`] = newSettings;
  updates[`brand_price_history/${histKey}`] = {
    brand, at: now, by: actor, applyDiscount: !!applyDiscount,
    oldSettings: brandSettingsData[brand] || null, newSettings,
    count: changes.length, undone: false, items
  };
  try {
    await dbRoot.update(updates);
    closeBrandPriceModal();
    showToast(`✅ ${brand}: ${changes.length} ürünün satış fiyatı güncellendi. Geri almak için "Fiyat Güncelleme Geçmişi" bölümünü kullanın.`);
  } catch (err) {
    alert("Fiyatlar güncellenemedi (hiçbir değişiklik yapılmadı): " + (err.message || err));
  }
}

function renderBrandPriceHistory() {
  const box = document.getElementById('brand-price-history');
  if (!box) return;
  const entries = Object.entries(brandPriceHistoryData).sort((a, b) => String(b[1].at).localeCompare(String(a[1].at)));
  if (!entries.length) {
    box.innerHTML = `<p style="font-size:12px; color:var(--steel); text-align:center; padding:8px 0;">Henüz toplu fiyat güncellemesi yapılmadı.</p>`;
    return;
  }
  box.innerHTML = entries.map(([id, h]) => {
    const s = h.newSettings || {};
    const dt = new Date(h.at).toLocaleString('tr-TR');
    return `
      <div style="display:flex; gap:8px; align-items:center; justify-content:space-between; padding:8px 0; border-top:1px solid var(--steel-line); flex-wrap:wrap;">
        <div style="font-size:12px; flex:1; min-width:180px;">
          <b>${h.brand}</b> — ${h.count} ürün · KDV %${s.vat ?? 0} · İskonto %${s.discount ?? 0} · Kâr %${s.profit ?? 0}${h.applyDiscount ? ' (iskontolu hesap)' : ''}
          <br><small style="color:var(--steel);">${dt} · ${h.by || ''}${h.undone ? ` · <b style="color:var(--rust);">↩️ Geri alındı (${new Date(h.undoneAt).toLocaleString('tr-TR')})</b>` : ''}</small>
        </div>
        ${h.undone ? '' : `<button class="btn btn-dark btn-sm" style="width:auto;" onclick="undoBrandPriceUpdate('${id}')">↩️ Geri Al</button>`}
      </div>`;
  }).join('');
}

async function undoBrandPriceUpdate(id) {
  if (currentRole !== 'admin') return;
  const h = brandPriceHistoryData[id];
  if (!h || h.undone) return;
  const items = h.items || {};
  const codes = Object.keys(items);
  const restorable = [], skipped = [];
  codes.forEach(code => {
    const cur = productsData[code];
    const it = items[code];
    if (cur && Math.abs((Number(cur.price) || 0) - it.np) < 0.005) restorable.push(code);
    else skipped.push(code);
  });
  if (!restorable.length) { alert("Geri alınacak ürün bulunamadı: ürünlerin fiyatları bu işlemden sonra zaten değiştirilmiş veya ürünler silinmiş."); return; }
  if (!confirm(`"${h.brand}" markasının ${new Date(h.at).toLocaleString('tr-TR')} tarihli fiyat güncellemesi geri alınacak.\n\n• ${restorable.length} ürün eski satış fiyatına, KDV ve kâr oranına dönecek\n${skipped.length ? `• ${skipped.length} ürün atlanacak (fiyatı bu işlemden sonra elle/başka işlemle değişmiş veya silinmiş)\n` : ''}• Markanın eski KDV/iskonto/kâr ayarları geri yüklenecek\n\nDevam edilsin mi?`)) return;

  const now = new Date().toISOString();
  const actor = getActorLabel();
  const updates = {};
  restorable.forEach(code => {
    const it = items[code];
    updates[`products/${code}/price`] = it.op;
    updates[`products/${code}/vat`] = it.ov == null ? null : it.ov;
    updates[`products/${code}/targetProfit`] = it.opr == null ? null : it.opr;
    updates[`products/${code}/lastPriceUpdate`] = now;
    updates[`products/${code}/lastUpdatedBy`] = actor + ' (Marka Fiyat Güncellemesi Geri Alındı: ' + h.brand + ')';
  });
  if (h.oldSettings) updates[`brand_settings/${h.brand}`] = h.oldSettings;
  updates[`brand_price_history/${id}/undone`] = true;
  updates[`brand_price_history/${id}/undoneAt`] = now;
  updates[`brand_price_history/${id}/undoneBy`] = actor;
  try {
    await dbRoot.update(updates);
    showToast(`↩️ ${restorable.length} ürünün fiyatı geri alındı${skipped.length ? `, ${skipped.length} ürün atlandı` : ''}.`);
  } catch (err) {
    alert("Geri alma başarısız oldu (hiçbir değişiklik yapılmadı): " + (err.message || err));
  }
}


// ============================================================================
// MARKASIZ ÜRÜNLERİ MARKAYA ATAMA
// Ürün adında marka ismi geçen (ör. "Kale Kilit ...") ama marka alanı boş olan
// ürünleri bulur, önizleme gösterir, onaylananları o markaya bağlar.
// Her işlem geri alınabilir (brand_assign_history).
// ============================================================================
let brandAssignRows = [];
let brandAssignHistoryData = {};

dbBrandAssignHistory.limitToLast(20).on('value', (snap) => {
  brandAssignHistoryData = snap.val() || {};
  renderBrandAssignHistory();
});

// Türkçe karakterleri sadeleştirip küçük harfe çevirir (KALE = Kale = kale, İzeltaş = IZELTAS)
function foldTr(s) {
  return String(s || '').toLocaleLowerCase('tr')
    .replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g')
    .replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

function detectBrandForName(name, brandsFolded) {
  const n = ' ' + foldTr(name) + ' ';
  let best = null;
  brandsFolded.forEach(b => {
    if (!b.f) return;
    if (n.includes(' ' + b.f + ' ') && (!best || b.f.length > best.f.length)) best = b;
  });
  return best ? best.name : null;
}

function openBrandAssignModal() {
  if (currentRole !== 'admin') return;
  const brands = currentBrandList();
  if (!brands.length) { alert("Önce en az bir marka ekleyin."); return; }
  const brandsFolded = brands.map(b => ({ name: b, f: foldTr(b) }));
  brandAssignRows = [];
  Object.values(productsData).forEach(p => {
    if (!p || !p.code || p.brand) return;
    const b = detectBrandForName(p.name, brandsFolded);
    if (b) brandAssignRows.push({ code: p.code, name: p.name || p.code, brand: b, checked: true });
  });
  brandAssignRows.sort((a, b) => a.brand.localeCompare(b.brand, 'tr') || String(a.name).localeCompare(String(b.name), 'tr'));

  let ov = document.getElementById('brand-assign-modal');
  if (!ov) {
    ov = document.createElement('div');
    ov.className = 'modal-overlay';
    ov.id = 'brand-assign-modal';
    ov.style.zIndex = '2100';
    ov.onclick = (e) => { if (e.target === ov) closeBrandAssignModal(); };
    document.body.appendChild(ov);
  }
  renderBrandAssignModal();
  ov.style.display = 'flex';
}

function closeBrandAssignModal() {
  const ov = document.getElementById('brand-assign-modal');
  if (ov) ov.style.display = 'none';
  brandAssignRows = [];
}

function renderBrandAssignModal() {
  const ov = document.getElementById('brand-assign-modal');
  if (!ov) return;
  const brands = currentBrandList();
  const checkedCount = brandAssignRows.filter(r => r.checked).length;
  const rows = brandAssignRows.map((r, i) => `
    <tr style="border-top:1px solid var(--steel-line);">
      <td style="padding:4px 6px;"><input type="checkbox" ${r.checked ? 'checked' : ''} onchange="brandAssignRows[${i}].checked=this.checked; updateBrandAssignCount()" style="width:auto;"></td>
      <td style="padding:4px 6px; font-size:12px;">${r.name}<br><small style="color:var(--steel);">${r.code}</small></td>
      <td style="padding:4px 6px;"><select onchange="brandAssignRows[${i}].brand=this.value" style="min-width:100px;">${brands.map(b => `<option value="${b}" ${b === r.brand ? 'selected' : ''}>${b}</option>`).join('')}</select></td>
    </tr>`).join('');
  ov.innerHTML = `
    <div class="modal-content" style="max-width:640px;">
      <button class="modal-close" onclick="closeBrandAssignModal()">X</button>
      <h3 style="margin-top:0; font-family:'Oswald';">🔗 Markasız Ürünleri Markaya Ata</h3>
      ${brandAssignRows.length ? `
        <p style="font-size:12px; margin-top:-6px;">Ürün adında marka ismi geçen <b>${brandAssignRows.length}</b> markasız ürün bulundu. Yanlış eşleşenlerin işaretini kaldırın veya markayı listeden değiştirin.</p>
        <div style="display:flex; gap:8px; margin-bottom:6px;">
          <button class="btn btn-sm" style="width:auto;" onclick="brandAssignRows.forEach(r=>r.checked=true); renderBrandAssignModal()">Hepsini seç</button>
          <button class="btn btn-sm" style="width:auto;" onclick="brandAssignRows.forEach(r=>r.checked=false); renderBrandAssignModal()">Hiçbirini seçme</button>
        </div>
        <div style="max-height:45vh; overflow-y:auto;">
          <table style="width:100%; border-collapse:collapse;">
            <thead><tr><th></th><th style="text-align:left; padding:4px 6px; font-size:12px;">Ürün</th><th style="text-align:left; padding:4px 6px; font-size:12px;">Marka</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        <div style="display:flex; gap:8px; margin-top:14px; flex-wrap:wrap;">
          <button class="btn btn-dark btn-sm" style="width:auto;" onclick="closeBrandAssignModal()">İptal</button>
          <button class="btn btn-primary btn-sm" id="brand-assign-apply" style="width:auto;" onclick="applyBrandAssign()">✅ Seçilenleri Markaya Ata (${checkedCount})</button>
        </div>
        <p style="font-size:11px; color:var(--steel); margin-bottom:0;">Atama sonrası fiyatları marka oranlarına göre güncellemek isterseniz, ilgili markanın "Kaydet" butonuna basın. Atamayı "Geri Al" ile geri alabilirsiniz.</p>
      ` : `<p style="font-size:13px;">Adında marka ismi geçen markasız ürün bulunamadı.</p>
        <button class="btn btn-dark btn-sm" style="width:auto;" onclick="closeBrandAssignModal()">Kapat</button>`}
    </div>`;
}

function updateBrandAssignCount() {
  const btn = document.getElementById('brand-assign-apply');
  if (btn) btn.textContent = `✅ Seçilenleri Markaya Ata (${brandAssignRows.filter(r => r.checked).length})`;
}

async function applyBrandAssign() {
  if (currentRole !== 'admin') return;
  const sel = brandAssignRows.filter(r => r.checked && r.brand);
  if (!sel.length) { alert("Hiç ürün seçilmedi."); return; }
  const now = new Date().toISOString();
  const actor = getActorLabel();
  const histKey = dbBrandAssignHistory.push().key;
  const items = {};
  const updates = {};
  const counts = {};
  sel.forEach(r => {
    const cur = productsData[r.code];
    if (!cur || cur.brand) return; // bu arada marka atanmışsa dokunma
    items[r.code] = { n: r.name, b: r.brand };
    updates[`products/${r.code}/brand`] = r.brand;
    updates[`products/${r.code}/lastUpdatedBy`] = actor + ' (Toplu Marka Atama)';
    counts[r.brand] = (counts[r.brand] || 0) + 1;
  });
  const total = Object.keys(items).length;
  if (!total) { alert("Atanacak ürün kalmadı (ürünlere bu arada marka atanmış olabilir)."); closeBrandAssignModal(); return; }
  updates[`brand_assign_history/${histKey}`] = { at: now, by: actor, count: total, counts, undone: false, items };
  try {
    await dbRoot.update(updates);
    closeBrandAssignModal();
    showToast(`✅ ${total} ürün markasına atandı.`);
  } catch (err) {
    alert("Marka ataması yapılamadı (hiçbir değişiklik yapılmadı): " + (err.message || err));
  }
}

function renderBrandAssignHistory() {
  const box = document.getElementById('brand-assign-history');
  if (!box) return;
  const entries = Object.entries(brandAssignHistoryData).sort((a, b) => String(b[1].at).localeCompare(String(a[1].at)));
  if (!entries.length) { box.innerHTML = ''; return; }
  box.innerHTML = entries.map(([id, h]) => {
    const summary = Object.entries(h.counts || {}).map(([b, c]) => `${b}: ${c}`).join(' · ');
    return `
      <div style="display:flex; gap:8px; align-items:center; justify-content:space-between; padding:8px 0; border-top:1px solid var(--steel-line); flex-wrap:wrap;">
        <div style="font-size:12px; flex:1; min-width:180px;">
          <b>${h.count} ürün markaya atandı</b> — ${summary}
          <br><small style="color:var(--steel);">${new Date(h.at).toLocaleString('tr-TR')} · ${h.by || ''}${h.undone ? ` · <b style="color:var(--rust);">↩️ Geri alındı</b>` : ''}</small>
        </div>
        ${h.undone ? '' : `<button class="btn btn-dark btn-sm" style="width:auto;" onclick="undoBrandAssign('${id}')">↩️ Geri Al</button>`}
      </div>`;
  }).join('');
}

async function undoBrandAssign(id) {
  if (currentRole !== 'admin') return;
  const h = brandAssignHistoryData[id];
  if (!h || h.undone) return;
  const items = h.items || {};
  const restorable = Object.keys(items).filter(code => productsData[code] && productsData[code].brand === items[code].b);
  const skipped = Object.keys(items).length - restorable.length;
  if (!restorable.length) { alert("Geri alınacak ürün yok: ürünlerin markası sonradan değiştirilmiş veya ürünler silinmiş."); return; }
  if (!confirm(`${restorable.length} ürünün markası tekrar boş yapılacak.${skipped ? `\n${skipped} ürün atlanacak (markası sonradan değişmiş veya silinmiş).` : ''}\n\nDevam edilsin mi?`)) return;
  const now = new Date().toISOString();
  const actor = getActorLabel();
  const updates = {};
  restorable.forEach(code => {
    updates[`products/${code}/brand`] = null;
    updates[`products/${code}/lastUpdatedBy`] = actor + ' (Toplu Marka Ataması Geri Alındı)';
  });
  updates[`brand_assign_history/${id}/undone`] = true;
  updates[`brand_assign_history/${id}/undoneAt`] = now;
  try {
    await dbRoot.update(updates);
    showToast(`↩️ ${restorable.length} ürünün marka ataması geri alındı.`);
  } catch (err) {
    alert("Geri alma başarısız oldu (hiçbir değişiklik yapılmadı): " + (err.message || err));
  }
}

function updateCostCalc(prefix, costFieldId) {
  const brand = document.getElementById(`${prefix}-brand`).value;
  const costInput = document.getElementById(costFieldId || `${prefix}-cost-price`);
  const costPrice = costInput ? parseFloat(costInput.value) : NaN;
  const box = document.getElementById(`${prefix}-cost-calc`);

  if (!brand || isNaN(costPrice) || costPrice <= 0) {
    box.classList.remove('active');
    box.innerHTML = '';
    return;
  }

  const s = brandSettingsData[brand];
  if (!s || (s.discount == null && s.vat == null)) {
    box.classList.add('active');
    box.innerHTML = `<b>${brand}</b> için henüz iskonto/KDV oranı girilmemiş — "Marka İskonto/KDV Ayarları" panelinden ekleyin.`;
    return;
  }

  const discount = s.discount || 0;
  const vat = s.vat || 0;
  const afterDiscount = costPrice * (1 - discount / 100);
  const netCost = afterDiscount * (1 + vat / 100);

  box.classList.add('active');
  box.innerHTML = `
    Geliş Fiyatı: <b>₺${costPrice.toFixed(2)}</b> →
    İskonto (%${discount}) sonrası: <b>₺${afterDiscount.toFixed(2)}</b> →
    + KDV (%${vat}) = Net Maliyet: <b>₺${netCost.toFixed(2)}</b>
  `;
}

function updateAddProfit() {
  const cost = parseFloat(document.getElementById('f-cost-price').value);
  const vat = parseFloat(document.getElementById('f-vat').value) || 0;
  const profit = parseFloat(document.getElementById('f-profit').value) || 0;
  const suggestedInput = document.getElementById('f-suggested-price');

  if (!isNaN(cost) && cost > 0) {
    const costWithVat = cost * (1 + (vat / 100));
    const suggested = costWithVat * (1 + (profit / 100));
    suggestedInput.value = "₺ " + suggested.toFixed(2);
    suggestedInput.dataset.value = suggested.toFixed(2);
  } else {
    suggestedInput.value = "";
    suggestedInput.dataset.value = "";
  }
}

function updateEditProfit() {
  const cost = parseFloat(document.getElementById('edit-cost-price').value);
  const vat = parseFloat(document.getElementById('edit-vat').value) || 0;
  const profit = parseFloat(document.getElementById('edit-profit').value) || 0;
  const suggestedInput = document.getElementById('edit-suggested-price');

  if (!isNaN(cost) && cost > 0) {
    const costWithVat = cost * (1 + (vat / 100));
    const suggested = costWithVat * (1 + (profit / 100));
    suggestedInput.value = "₺ " + suggested.toFixed(2);
    suggestedInput.dataset.value = suggested.toFixed(2);
  } else {
    suggestedInput.value = "";
    suggestedInput.dataset.value = "";
  }
}

function updateFisProfit(prefix) {
  prefix = prefix || 'fis';
  const suggestedInput = document.getElementById(`${prefix}-suggested-price`);
  if(!suggestedInput) return;
  const cost = parseFloat(document.getElementById(`${prefix}-cost`).value);
  const vat = parseFloat(document.getElementById(`${prefix}-vat`).value) || 0;
  const profit = parseFloat(document.getElementById(`${prefix}-profit`).value) || 0;

  if(!isNaN(cost) && cost > 0) {
    const costWithVat = cost * (1 + (vat / 100));
    const suggested = costWithVat * (1 + (profit / 100));
    suggestedInput.value = "₺ " + suggested.toFixed(2);
    suggestedInput.dataset.value = suggested.toFixed(2);
  } else {
    suggestedInput.value = "";
    suggestedInput.dataset.value = "";
  }
}

function applySuggestedPrice(prefix) {
  const suggestedInput = document.getElementById(`${prefix}-suggested-price`);
  const val = suggestedInput.dataset.value;
  if (!val) { showToast("Önce geliş fiyatı ve hedef kârı girin."); return; }
  document.getElementById(`${prefix}-price`).value = val;
  showToast("Birim fiyat ₺" + val + " olarak dolduruldu.");
}

// ============================================================
// SON GÜNCELLENEN ÜRÜNLER — açılır/kapanır bölüm + ürün başına işlem geçmişi
// Her ürün satırına tıklayınca o ürünün önceki işlemleri açılır:
//  • ürün düzenlemeleri (alan: eski → yeni, kim, ne zaman)  — product_history
//  • stok hareketleri (giriş/çıkış/satış)                    — daily_movements
//  • marka bazlı toplu fiyat güncellemeleri                  — brand_price_history
// ============================================================
const ruState = { limit: { dash: 5, card: 25 }, open: {}, rows: { dash: [], card: [] } };
const RU_FIELD = { name: 'Ad', qty: 'Miktar', unit: 'Birim', category: 'Kategori', barcode: 'Barkod', brand: 'Marka', price: 'Satış fiyatı', vat: 'KDV %', targetProfit: 'Hedef kâr %', costPrice: 'Geliş fiyatı', location: 'Konum', code: 'Kod' };
const RU_MONEY = { price: 1, costPrice: 1 };

function ruCollapsed(id) { try { return localStorage.getItem('ru_collapsed_' + id) === '1'; } catch (e) { return false; } }
function ruApplyCollapse(id) {
  const body = document.getElementById('ru-body-' + id), arr = document.getElementById('ru-arrow-' + id);
  const c = ruCollapsed(id);
  if (body) body.style.display = c ? 'none' : '';
  if (arr) arr.textContent = c ? '▸' : '▾';
}
function ruToggleSection(id) {
  try { localStorage.setItem('ru_collapsed_' + id, ruCollapsed(id) ? '0' : '1'); } catch (e) {}
  ruApplyCollapse(id);
}

function ruFmtTime(ts) {
  const d = new Date(ts);
  return isNaN(d) ? '' : d.toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function ruVal(f, v) {
  if (v === null || v === undefined || v === '') return '—';
  if (RU_MONEY[f]) return '₺' + formatMoney(v);
  return escHtml(v);
}

async function ruCollectHistory(code) {
  const ev = [];
  try {
    const snap = await dbProductHistory.child(code).once('value');
    Object.values(snap.val() || {}).forEach(h => {
      if (!h) return;
      ev.push({ ts: new Date(h.at).getTime(), kind: 'edit', by: h.by, changes: h.changes || [] });
    });
  } catch (e) { console.warn('Ürün geçmişi okunamadı:', e); }
  Object.keys(movementsData || {}).forEach(date => {
    Object.values(movementsData[date] || {}).forEach(m => {
      if (!m || m.code !== code) return;
      let ts = new Date(`${date}T${m.time || '00:00:00'}`).getTime();
      if (isNaN(ts)) ts = new Date(date).getTime();
      ev.push({ ts, kind: 'move', by: m.by, change: m.change, type: m.type });
    });
  });
  Object.values(brandPriceHistoryData || {}).forEach(h => {
    const it = h && h.items && h.items[code];
    if (!it) return;
    ev.push({ ts: new Date(h.at).getTime(), kind: 'brand', by: h.by, brand: h.brand, op: it.op, np: it.np, undone: !!h.undone });
  });
  ev.sort((a, b) => (b.ts || 0) - (a.ts || 0));
  return ev;
}

function ruEventHtml(e) {
  const t = ruFmtTime(e.ts), by = e.by ? ' · ' + escHtml(e.by) : '';
  let text;
  if (e.kind === 'move') {
    const ch = Number(e.change) || 0;
    text = `${ch >= 0 ? '📥' : '📤'} <b>${escHtml(e.type || 'Stok hareketi')}</b>: <span class="${ch >= 0 ? 'ru-pos' : 'ru-neg'}">${ch > 0 ? '+' : ''}${ch}</span>`;
  } else if (e.kind === 'brand') {
    text = `💲 <b>Marka toplu fiyat güncelleme${e.brand ? ' (' + escHtml(e.brand) + ')' : ''}</b>: ₺${formatMoney(e.op || 0)} → ₺${formatMoney(e.np || 0)}${e.undone ? ' <i>(geri alındı)</i>' : ''}`;
  } else {
    text = '✏️ <b>Ürün düzenlendi</b>: ' + (e.changes || []).map(c => `${RU_FIELD[c.f] || escHtml(c.f)} ${ruVal(c.f, c.from)} → <b>${ruVal(c.f, c.to)}</b>`).join('; ');
  }
  return `<div class="ru-ev"><div class="ru-ev-time">${t}${by}</div><div>${text}</div></div>`;
}

async function ruRenderRowHistory(ctx, i) {
  const code = ruState.rows[ctx][i];
  const box = document.getElementById(`ruh-${ctx}-${i}`);
  const arrow = document.getElementById(`rua-${ctx}-${i}`);
  if (!box || !code) return;
  const open = !!ruState.open[ctx + '|' + code];
  if (arrow) arrow.textContent = open ? '▾' : '▸';
  if (!open) { box.style.display = 'none'; return; }
  box.style.display = 'block';
  box.innerHTML = '<div class="ru-ev-empty">Geçmiş yükleniyor...</div>';
  const ev = await ruCollectHistory(code);
  if (!document.body.contains(box) || !ruState.open[ctx + '|' + code]) return;
  const p = productsData[code] || {};
  const MAX = 40;
  let html = `<div style="margin-bottom:4px;"><button class="sm-btn" onclick="ruEditProduct('${ctx}', ${i})">✏️ Ürünü Düzenle</button></div>`;
  if (!ev.length) {
    html += `<div class="ru-ev-empty">Bu ürün için kayıtlı işlem geçmişi yok.${p.lastPriceUpdate ? ` Son güncelleme: ${ruFmtTime(p.lastPriceUpdate)}${p.lastUpdatedBy ? ' · ' + escHtml(p.lastUpdatedBy) : ''}.` : ''}</div>`;
  } else {
    html += ev.slice(0, MAX).map(ruEventHtml).join('');
    if (ev.length > MAX) html += `<div class="ru-ev-empty">… ve ${ev.length - MAX} eski kayıt daha</div>`;
  }
  html += `<div class="ru-ev-foot">Düzenleme ayrıntıları (eski → yeni değer) bu özellikten itibaren kaydedilir; öncesi için stok hareketleri ve toplu fiyat güncellemeleri gösterilir.</div>`;
  box.innerHTML = html;
}

function ruToggleRow(ctx, i) {
  const code = ruState.rows[ctx][i];
  if (!code) return;
  const key = ctx + '|' + code;
  ruState.open[key] = !ruState.open[key];
  ruRenderRowHistory(ctx, i);
}
function ruEditProduct(ctx, i) {
  const code = ruState.rows[ctx][i];
  if (code && typeof openEditModal === 'function') openEditModal(code);
}
function ruMore(ctx, step) {
  ruState.limit[ctx] = Math.max(ctx === 'dash' ? 5 : 25, ruState.limit[ctx] + step);
  if (ctx === 'dash') { if (typeof renderDashboard === 'function') renderDashboard(); }
  else renderRecentUpdates();
}
function ruMoreButtons(ctx, shown, total, step, base) {
  let h = '';
  if (shown < total) h += `<button class="sm-btn" onclick="ruMore('${ctx}', ${step})">▼ Daha fazla göster (+${step})</button> `;
  if (ruState.limit[ctx] > base) h += `<button class="sm-btn" onclick="ruMore('${ctx}', ${-(ruState.limit[ctx] - base)})">▲ Azalt</button>`;
  return h ? `<div style="margin-top:6px; text-align:center;">${h}</div>` : '';
}

// Ana sayfadaki kutu (koyu/açık tema)
function renderRecentDashboard(allProducts) {
  const c = document.getElementById('dash-recent-products');
  if (!c) return;
  if (currentRole === 'guest') { c.innerHTML = ''; return; } // ziyaretçiye gösterilmez
  ruApplyCollapse('dash');
  const sorted = (allProducts || []).filter(p => p.lastPriceUpdate)
    .sort((a, b) => new Date(b.lastPriceUpdate) - new Date(a.lastPriceUpdate));
  if (!sorted.length) {
    ruState.rows.dash = [];
    c.innerHTML = `<p style="color:#94A3B8; font-size:14px;">Henüz güncellenmiş ürün yok.</p>`;
    return;
  }
  const list = sorted.slice(0, ruState.limit.dash);
  ruState.rows.dash = list.map(p => p.code);
  c.innerHTML = list.map((p, i) => {
    const timeStr = new Date(p.lastPriceUpdate).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    return `<div class="recent-wrap">
      <div class="recent-item ru-clickable" onclick="ruToggleRow('dash', ${i})" title="Önceki işlemleri göster/gizle">
        <span class="name"><span class="ru-arrow" id="rua-dash-${i}">▸</span>${escHtml(p.name)}</span>
        <span class="meta">${timeStr} · ${escHtml(p.lastUpdatedBy || '-')}</span>
      </div>
      <div class="ru-hist" id="ruh-dash-${i}" style="display:none;"></div>
    </div>`;
  }).join('') + ruMoreButtons('dash', list.length, sorted.length, 10, 5);
  list.forEach((p, i) => { if (ruState.open['dash|' + p.code]) ruRenderRowHistory('dash', i); });
}

// Ürün Ekle sekmesindeki liste (yönetici)
function renderRecentUpdates() {
  const box = document.getElementById('recent-updates-list');
  if (!box) return;
  ruApplyCollapse('card');
  const all = Object.values(productsData);
  const withDate = all.filter(p => p.lastPriceUpdate).sort((a, b) => new Date(b.lastPriceUpdate) - new Date(a.lastPriceUpdate));
  const withoutDate = all.filter(p => !p.lastPriceUpdate);
  const extraCount = withoutDate.length;
  const list = withDate.slice(0, ruState.limit.card);
  ruState.rows.card = list.map(p => p.code);

  if (list.length === 0 && extraCount === 0) {
    box.innerHTML = `<p style="font-size:12px; color:var(--steel); text-align:center; padding:10px 0;">Henüz hiç ürün yok.</p>`;
    return;
  }

  let html = list.map((p, i) => `
    <div class="recent-wrap">
      <div class="recent-update-row ru-clickable" onclick="ruToggleRow('card', ${i})" title="Önceki işlemleri göster/gizle">
        <div>
          <div><span class="ru-arrow" id="rua-card-${i}">▸</span>${escHtml(p.name)} <span style="color:var(--steel); font-size:10px;">(${escHtml(p.code)})</span></div>
          <div class="ru-time">${ruFmtTime(p.lastPriceUpdate)}${p.lastUpdatedBy ? ' · ' + escHtml(p.lastUpdatedBy) : ''}</div>
        </div>
        <div style="text-align:right;">
          <div>Satış: <b>₺${formatMoney(p.price || 0)}</b></div>
          ${p.costPrice != null ? `<div style="color:var(--steel);">Geliş: ₺${formatMoney(p.costPrice)}${window.fxCostBadge ? fxCostBadge(p) : ''}</div>` : ''}
        </div>
      </div>
      <div class="ru-hist" id="ruh-card-${i}" style="display:none;"></div>
    </div>`).join('');

  html += ruMoreButtons('card', list.length, withDate.length, 25, 25);

  if (extraCount > 0) {
    html += `
      <div class="recent-update-row" style="color:var(--steel); font-style:italic;">
        <div>${extraCount} üründe henüz güncelleme tarihi yok (bu özellik eklenmeden önce oluşturulmuş — bir kez düzenleyip kaydedince tarih başlayacak).</div>
      </div>`;
  }
  box.innerHTML = html;
  list.forEach((p, i) => { if (ruState.open['card|' + p.code]) ruRenderRowHistory('card', i); });
}

function switchTab(tabName) {
  if (typeof enforceDeviceRole === 'function') enforceDeviceRole();
  if(tabName === 'ekle' && currentRole !== 'admin') { alert("Yetkiniz yok!"); return; }
  if(tabName === 'toptanci' && currentRole !== 'admin') { alert("Yetkiniz yok!"); return; }
  if(tabName === 'borc' && currentRole !== 'admin') { alert("Yetkiniz yok!"); return; }
  if(tabName === 'acikhesap' && currentRole !== 'admin') { alert("Yetkiniz yok!"); return; }
  if(tabName === 'fis' && currentRole !== 'admin') { alert("Yetkiniz yok!"); return; }
  if(tabName === 'fiyat' && currentRole !== 'admin') { alert("Yetkiniz yok!"); return; }
  if((tabName === 'siparis' || tabName === 'raporlar' || tabName === 'gorevler' || tabName === 'yerlesim' || tabName === 'katalog') && currentRole !== 'admin' && currentRole !== 'staff') { alert("Yetkiniz yok!"); return; }

  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
  
  document.getElementById('tab-' + tabName).classList.add('active');
  
  const allBtns = document.querySelectorAll('.tab-btn');
  for(let i=0; i<allBtns.length; i++) {
    if(allBtns[i].id === 'nav-' + tabName + '-btn') {
      allBtns[i].classList.add('active');
    }
  }
  if(tabName === 'okut') startScanner(); else stopScanner();
  if(tabName === 'acikhesap' && typeof renderCustomerAccounts === 'function') renderCustomerAccounts();
  if(tabName === 'katalog' && typeof initKatalogTab === 'function') initKatalogTab();
  if(tabName === 'toptanci' && typeof initWholesalerDayView === 'function') initWholesalerDayView();
  if(tabName === 'fiyat' && typeof initPriceCompareTab === 'function') initPriceCompareTab();
}

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.style.display = 'block';
  setTimeout(() => t.style.display = 'none', 2500);
}

function printThermalReceipt(items, total, customer, meta) {
  meta = meta || {};
  const now = new Date();
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set('t-date', meta.date || now.toLocaleDateString('tr-TR'));
  set('t-time', meta.time || now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }));
  set('t-no', meta.receiptNo || String(now.getTime()).slice(-8));

  const custRow = document.getElementById('t-customer-row');
  if (custRow) { custRow.style.display = customer ? 'block' : 'none'; set('t-customer', customer || ''); }

  const esc = (typeof cartEsc === 'function') ? cartEsc : (s => String(s == null ? '' : s));
  let itemsHtml = '';
  let net = 0, grand = 0;
  items.forEach(item => {
    const qty = Number(item.qty) || 0;
    const price = Number(item.price) || 0;
    const line = Math.round(qty * price * 100) / 100;
    const vat = Number(item.vat) > 0 ? Number(item.vat) : 0;
    grand += line;
    net += vat > 0 ? line / (1 + vat / 100) : line;
    itemsHtml += `
      <div style="margin-bottom:4px; font-size:10px;">
        <div style="font-weight:bold; word-break:break-word;">${esc(item.name)}</div>
        <div style="display:flex; justify-content:space-between;">
          <span>${qty} ${esc(item.unit || 'Adet')} x ${formatMoney(price)}</span>
          <span>₺${formatMoney(line)}</span>
        </div>
      </div>
    `;
  });
  const listEl = document.getElementById('t-items-list');
  if (listEl) listEl.innerHTML = itemsHtml;

  net = Math.round(net * 100) / 100;
  grand = Math.round(grand * 100) / 100;
  const vatAmount = Math.round((grand - net) * 100) / 100;
  const vatEl = document.getElementById('t-vat-rows');
  if (vatEl) {
    vatEl.innerHTML = vatAmount > 0
      ? `<div style="display:flex; justify-content:space-between; font-size:9px;"><span>KDV Hariç</span><span>₺${formatMoney(net)}</span></div>
         <div style="display:flex; justify-content:space-between; font-size:9px;"><span>KDV</span><span>₺${formatMoney(vatAmount)}</span></div>`
      : '';
  }
  set('t-total', '₺' + formatMoney(total != null ? total : grand));

  // Yazdırma bitince (veya iptal edilince) sınıfı temizle; diğer body sınıflarına dokunma
  const cleanup = () => {
    document.body.classList.remove('printing-receipt');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  document.body.classList.add('printing-receipt');
  setTimeout(() => window.print(), 250);
}

// Geçmiş bir satışın fişini (POS yazıcıdan) tekrar yazdırır
function printOrderReceiptById(orderId) {
  const target = globalPastOrders[orderId];
  if (!target || !target.orderData || !Array.isArray(target.orderData.items)) {
    alert("Bu satışın detayları bulunamadı.");
    return;
  }
  const o = target.orderData;
  const parts = String(target.date || '').split('-');
  const dateTr = parts.length === 3 ? `${parts[2]}.${parts[1]}.${parts[0]}` : '';
  printThermalReceipt(o.items, o.total, o.customer || '', {
    date: dateTr || undefined,
    time: o.time,
    receiptNo: String(orderId).replace('SATIŞ-', '').slice(-8)
  });
}

function renderNotifications() {
  const listDiv = document.getElementById('notifications-list');
  const badge = document.getElementById('notif-badge');
  if(!listDiv) return;
  
  listDiv.innerHTML = '';
  const keys = Object.keys(notificationsData);
  
  if(keys.length === 0) {
    listDiv.innerHTML = '<p style="font-size:13px; color:var(--steel); text-align:center; padding:10px;">Yeni bildirim bulunmuyor.</p>';
    badge.style.display = 'none';
    return;
  }
  
  badge.style.display = 'inline-block';
  badge.textContent = keys.length + " Yeni";
  
  const __notifParts = [];
  keys.reverse().forEach(key => {
    const n = notificationsData[key];
    __notifParts.push(`
      <div style="background:#F1F5F9; border:1px solid var(--steel-line); padding:10px; border-radius:6px; margin-bottom:8px; display:flex; justify-content:space-between; align-items:center; gap:10px;">
         <div>
            <div style="font-size:12px; font-weight:bold; color:var(--charcoal);">📥 ${n.text}</div>
            <div style="font-size:10px; color:var(--steel); font-family:'IBM Plex Mono';">🕒 ${n.time}${n.by ? ` · 📱 ${n.by}` : ''}</div>
         </div>
         <div style="display:flex; flex-direction:column; gap:4px;">
           <button class="btn btn-primary btn-sm" onclick="convertNotifToTask('${key}')" style="white-space:nowrap;">Çalışana Görev Ata</button>
           <button class="sm-btn" onclick="dismissNotification('${key}')" style="color:var(--steel);">Yoksay / Kapat</button>
         </div>
      </div>
    `);
  });
  listDiv.innerHTML = __notifParts.join('');
}

function dismissNotification(notifKey) {
  if(currentRole !== 'admin') return;
  dbNotifications.child(notifKey).remove();
}

function convertNotifToTask(notifKey) {
  if(currentRole !== 'admin') return;
  const n = notificationsData[notifKey];
  if(!n) return;
  
  const personSelect = document.getElementById('m-task-person');
  const assignedPerson = personSelect ? personSelect.value : "Tüm Ekip";
  const taskText = `Ürün Giriş Yerleşimi: ${n.text}`;
  dbTasks.push({
    text: taskText,
    person: assignedPerson,
    category: "Ürün Kabul",
    status: "Bekliyor",
    time: "-",
    createdBy: getActorLabel()
  }, (err) => {
    if(!err) {
      dbNotifications.child(notifKey).remove();
      showToast("Bildirim başarıyla çalışana görev olarak atandı!");
    }
  });
}

function handleManagerAssignTask(e) {
  e.preventDefault();
  if(currentRole !== 'admin') return;
  
  const text = document.getElementById('m-task-desc').value.trim();
  const person = document.getElementById('m-task-person').value;
  
  if(!text) return;
  
  dbTasks.push({
    text: text,
    person: person,
    category: "Yönetici Talimatı",
    status: "Bekliyor",
    time: "-",
    createdBy: getActorLabel()
  }, (err) => {
    if(!err) {
      document.getElementById('m-task-desc').value = '';
      showToast("Görev başarıyla eklendi!");
    }
  });
}

function toggleTaskStatus(taskId) {
  if(currentRole !== 'admin' && currentRole !== 'staff') return;
  const task = tasksData[taskId];
  if(!task) return;
  
  const newStatus = task.status === 'Tamamlandı' ? 'Bekliyor' : 'Tamamlandı';
  const newTime = newStatus === 'Tamamlandı' ? new Date().toLocaleTimeString('tr-TR', {hour:'2-digit', minute:'2-digit'}) : '-';
  
  dbTasks.child(taskId).update({
    status: newStatus,
    time: newTime,
    completedBy: newStatus === 'Tamamlandı' ? getActorLabel() : null
  }, (err) => {
    if(!err) {
      showToast(newStatus === 'Tamamlandı' ? "Görev tamamlandı olarak işaretlendi! ✅" : "Görev durumu güncellendi.");
    }
  });
}

function deleteTask(taskId) {
  if(currentRole !== 'admin') return;
  if(confirm("Bu görevi silmek istediğinize emin misiniz?")) {
    dbTasks.child(taskId).remove();
    showToast("Görev silindi.");
  }
}

function toggleSelectAllTasks(masterCheckbox) {
  selectedTaskIds.clear();
  if (masterCheckbox.checked) {
    Object.keys(tasksData).forEach(id => selectedTaskIds.add(id));
  }
  renderTasks();
}

function toggleTaskSelection(taskId, checkbox) {
  if (checkbox.checked) {
    selectedTaskIds.add(taskId);
  } else {
    selectedTaskIds.delete(taskId);
  }
  updateBulkDeleteUI();

  const master = document.getElementById('select-all-tasks');
  const allKeys = Object.keys(tasksData);
  if (master) {
    master.checked = allKeys.length > 0 && allKeys.every(k => selectedTaskIds.has(k));
  }
}

function updateBulkDeleteUI() {
  const actionContainer = document.getElementById('bulk-task-actions');
  const bulkBtn = document.getElementById('bulk-del-btn');
  const countSpan = document.getElementById('selected-task-count');
  
  if (!actionContainer || !bulkBtn) return;

  if (currentRole === 'admin') {
    actionContainer.style.display = 'flex';
    countSpan.textContent = `${selectedTaskIds.size} görev seçildi`;
    if (selectedTaskIds.size > 0) {
      bulkBtn.style.display = 'inline-block';
    } else {
      bulkBtn.style.display = 'none';
    }
  } else {
    actionContainer.style.display = 'none';
  }
}

function deleteSelectedTasks() {
  if (currentRole !== 'admin') return;
  if (selectedTaskIds.size === 0) return;

  if (confirm(`Seçilen ${selectedTaskIds.size} görevi kalıcı olarak silmek istediğinize emin misiniz?`)) {
    const updates = {};
    selectedTaskIds.forEach(id => {
      updates[id] = null;
    });

    dbTasks.update(updates, (err) => {
      if (!err) {
        showToast(`${selectedTaskIds.size} görev silindi.`);
        selectedTaskIds.clear();
        renderTasks();
      }
    });
  }
}

function renderTasks() {
  const tbody = document.getElementById('tasks-table-body');
  if(!tbody) return;
  
  const keys = Object.keys(tasksData);
  const __taskParts = [];
  selectedTaskIds.forEach(id => { if(!tasksData[id]) selectedTaskIds.delete(id); });
  updateBulkDeleteUI();

  if(keys.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:15px; color:var(--steel);">Kayıtlı görev bulunmuyor.</td></tr>`;
    const master = document.getElementById('select-all-tasks');
    if(master) master.checked = false;
    return;
  }
  
  keys.reverse().forEach(key => {
    const t = tasksData[key];
    const isDone = t.status === 'Tamamlandı';
    const isSelected = selectedTaskIds.has(key);
    const isAdmin = currentRole === 'admin';
    
    __taskParts.push(`
      <tr style="border-bottom:1px dashed var(--steel-line);">
        <td style="padding:10px 4px; text-align:center;">
          <input type="checkbox" value="${key}" ${isSelected ? 'checked' : ''} onclick="toggleTaskSelection('${key}', this)">
        </td>
        <td style="padding:10px 4px;">
          <strong>${t.text}</strong><br>
          <span style="font-size:10px; color:var(--steel);">Kategori: ${t.category || 'Genel'}</span>
          ${t.createdBy ? `<br><span style="font-size:10px; color:var(--info);">📱 Atayan: ${t.createdBy}</span>` : ''}
        </td>
        <td style="padding:10px 4px; font-weight:500;">${t.person}</td>
        <td style="padding:10px 4px;">
          ${isDone ? `<span style="color:var(--success); font-weight:bold; font-size:12px;">✅ Tamamlandı (${t.time})</span>` : `<span style="color:var(--rust); font-weight:bold; font-size:12px;">⏳ Bekliyor</span>`}
          ${isDone && t.completedBy ? `<br><span style="font-size:10px; color:var(--info);">📱 ${t.completedBy}</span>` : ''}
        </td>
        <td style="padding:10px 4px; text-align:center; white-space:nowrap;">
          <button class="btn btn-sm ${isDone ? 'btn-success' : 'btn-dark'}" onclick="toggleTaskStatus('${key}')">
            ${isDone ? '✅ Tamamlandı (Geri Al)' : '🔲 Yeşil Tik İle Bitir'}
          </button>
          ${isAdmin ? `<button class="sm-btn" onclick="deleteTask('${key}')" style="color:var(--rust); margin-left:8px;">Sil</button>` : ''}
        </td>
      </tr>
    `);
  });
  tbody.innerHTML = __taskParts.join('');

  const master = document.getElementById('select-all-tasks');
  if(master) {
    master.checked = keys.length > 0 && keys.every(k => selectedTaskIds.has(k));
  }
}

function updateOrderProductList() {
  const dl = document.getElementById('order-product-list');
  const dlFis = document.getElementById('fis-product-list');
  if(dl) dl.innerHTML = '';
  if(dlFis) dlFis.innerHTML = '';
  Object.values(productsData).forEach(p => {
    const optVal = `${p.code} - ${p.name}`;
    if(dl) { const opt = document.createElement('option'); opt.value = optVal; dl.appendChild(opt); }
    if(dlFis) { const optF = document.createElement('option'); optF.value = optVal; dlFis.appendChild(optF); }
  });
}

function normalizeTr(str) {
  return (str || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/[^a-z0-9ğüşıöç\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Folds Turkish-specific letters to their closest ASCII equivalent (ş→s, ı→i, ö→o,
// ü→u, ç→c, ğ→g) so "Musluk Bataryasi" and "Musluk Bataryası" — or any other
// typo that swaps a Turkish letter for its plain counterpart — are still recognized
// as the same product when scanning for duplicates.
function foldTr(str) {
  return normalizeTr(str)
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g');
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
      dp[j] = a[i-1] === b[j-1] ? prev : 1 + Math.min(prev, dp[j], dp[j-1]);
      prev = temp;
    }
  }
  return dp[n];
}

function similarityRatio(a, b) {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - (levenshteinDistance(a, b) / maxLen);
}

// Cache each product's normalized/folded name + token set so we don't redo that
// work (and re-run Levenshtein prep) on every single keystroke — this is what was
// making name search feel slow once the product list grew large.
let _prodMatchCache = {};
function getProductMatchMeta(p) {
  const cached = _prodMatchCache[p.code];
  if (cached && cached.name === p.name) return cached;
  const norm = normalizeTr(p.name || '');
  const fold = foldTr(p.name || '');
  const tokens = new Set(fold.split(' ').filter(t => t.length > 2));
  const meta = { name: p.name, norm, fold, tokens };
  _prodMatchCache[p.code] = meta;
  return meta;
}

function findSimilarProducts(inputName, limit) {
  limit = limit || 4;
  const norm = normalizeTr(inputName);
  if (!norm || norm.length < 4) return [];

  const inputTokens = norm.split(' ').filter(Boolean);
  if (inputTokens.length === 1 && inputTokens[0].length < 4) return [];

  const foldInput = foldTr(inputName);
  const foldInputTokens = new Set(foldInput.split(' ').filter(t => t.length > 2));

  const scored = [];
  const allProducts = Object.values(productsData);
  for (let idx = 0; idx < allProducts.length; idx++) {
    const p = allProducts[idx];
    const meta = getProductMatchMeta(p);
    if (!meta.norm || meta.norm.length < 3) continue;
    // Çok kelimeli arama: yazılan tüm kelimeler ürün adında (sırası/yeri önemsiz) geçiyorsa aday say
    const tokenHit = inputTokens.length >= 2 && productMatchesQuery(p, inputName);

    // Cheap pre-filter before running Levenshtein: only bother comparing names
    // that already look at least loosely related (shared word, one contains the
    // other, or similar length). This is what keeps large product lists fast.
    const substringHit = meta.fold.includes(foldInput) || foldInput.includes(meta.fold);
    let foldedOverlapCount = 0;
    foldInputTokens.forEach(t => { if (meta.tokens.has(t)) foldedOverlapCount++; });
    const lengthClose = Math.abs(meta.norm.length - norm.length) <= Math.max(4, Math.ceil(norm.length * 0.4));
    if (!substringHit && foldedOverlapCount === 0 && !lengthClose && !tokenHit) continue;

    let score = Math.max(similarityRatio(norm, meta.norm), similarityRatio(foldInput, meta.fold));
    if (substringHit || meta.norm.includes(norm) || norm.includes(meta.norm)) score = Math.max(score, 0.85);
    if (tokenHit) {
      // 0.85'in altında tutulur: otomatik "kesin eşleşme" sayılmasın, sadece öneri listesinde çıksın
      const words = meta.fold.split(' ');
      const starts = foldInput.split(' ').filter(t => t && words.some(w => w.startsWith(t))).length;
      score = Math.max(score, 0.75 + 0.04 * (starts / Math.max(1, foldInput.split(' ').filter(Boolean).length)));
    }

    const pnTokens = meta.norm.split(' ').filter(Boolean);
    if (inputTokens.length > 0 && pnTokens.length > 0) {
      const overlap = inputTokens.filter(t => t.length > 2 && pnTokens.includes(t)).length;
      score = Math.max(score, (overlap / inputTokens.length) * 0.9);
    }
    if (foldInputTokens.size > 0 && foldedOverlapCount > 0) {
      score = Math.max(score, (foldedOverlapCount / foldInputTokens.size) * 0.9);
    }

    // No upper cap here: if what's typed matches an existing product's name exactly
    // (just with/without Turkish-specific letters, e.g. "Bataryasi" vs "Bataryası"),
    // that's precisely the duplicate we want to catch and surface as a suggestion.
    if (score >= 0.70) scored.push({ product: p, score });
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

let _nameDupDebounce = null;
function checkNameDuplicate() {
  const nameInput = document.getElementById('f-name');
  const warnBox = document.getElementById('f-name-duplicate-warning');
  if (!nameInput || !warnBox) return;
  const val = nameInput.value.trim();

  if (_nameDupDebounce) clearTimeout(_nameDupDebounce);
  if (!val) { warnBox.innerHTML = ''; warnBox.style.display = 'none'; return; }

  // Debounce the fuzzy search itself so it runs once after the user pauses typing,
  // not on every keystroke — this is what was making the search feel slow/laggy.
  _nameDupDebounce = setTimeout(() => {
    const matches = findSimilarProducts(val);
    if (matches.length === 0) { warnBox.innerHTML = ''; warnBox.style.display = 'none'; return; }

    warnBox.style.display = 'block';
    warnBox.innerHTML = `
      <div style="font-weight:600; margin-bottom:6px;">⚠️ Bu ürün sistemde zaten kayıtlı olabilir. Yeni ürün olarak mı devam edelim, yoksa aşağıdakinin üstüne mi ekleyelim?</div>
      ${matches.map(m => `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:5px 0; border-top:1px dashed var(--steel-line);">
          <span style="display:flex; align-items:center; gap:8px;">${prodThumbHtml(m.product.code, 56)}<span>${m.product.name} <small style="color:var(--steel); font-family:'IBM Plex Mono';">(${m.product.code}, stok: ${m.product.qty ?? 0})</small></span></span>
          <button type="button" class="sm-btn" style="flex-shrink:0;" onclick="openEditModal('${m.product.code}')">Üstüne Ekle / Düzenle</button>
        </div>
      `).join('')}
    `;
    hydrateFisThumbs(warnBox);
  }, 250);
}

function renderFisWholesalerOptions() {
  const sel = document.getElementById('fis-wholesaler');
  if (!sel) return;
  const current = sel.value;
  sel.innerHTML = '<option value="">-- Toptancı Seçin --</option>';
  Object.keys(wholesalersData).forEach(key => {
    const w = wholesalersData[key];
    if ((w.status || 'aktif') === 'pasif') return;
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = w.name;
    sel.appendChild(opt);
  });
  if (current && wholesalersData[current]) sel.value = current;
  if (typeof updateFisSlipSummary === 'function') updateFisSlipSummary();
}

// ============================================================
// SEPETE ÜRÜN ÇÖZÜMLEME MOTORU
// Eski sistem sadece "KOD - İsim" biçiminde birebir eşleşme arıyordu; hem
// barkod okutulduğunda (kod formatı tutmadığı için) hem de öneri listesinden
// TIKLANMADAN yazı yazıldığında (özellikle mobilde native <datalist>
// güvenilir çalışmadığı için) "Ürün bulunamadı" hatası veriyordu. Bu fonksiyon
// tek bir yerden dört farklı yolla ürünü bulmayı dener.
// ============================================================
// ---- MALZEME FİŞİ BARKOD YARDIMCILARI ----
// Barkod okuyucular/klavyeler boşluk, satır sonu ya da görünmez karakter ekleyebilir; bunları temizler.
function fisNormBarcode(v) { return String(v == null ? '' : v).replace(/[\s\u200B-\u200D\uFEFF\u00A0]+/g, ''); }
// Firebase anahtarı olamayacak karakterler (ürün kodu olarak kullanılırsa kayıt sessizce/hata ile başarısız olur)
function fisBarcodeHasBadChars(v) { return /[.#$\[\]\/]/.test(String(v || '')); }
// Barkodu stoktaki ürünlerde arar: ürün kodu, ayrıca kayıtlı "barcode" alanı (RYH- kodlu ürünlerin gerçek barkodu).
function fisFindProductByBarcode(raw) {
  const c = fisNormBarcode(raw);
  if (!c || c.length < 4) return null;
  if (productsData[c]) return productsData[c];
  if (productsData[c.toUpperCase()]) return productsData[c.toUpperCase()];
  const strip = s => String(s).replace(/^0+/, '');
  const numeric = /^\d+$/.test(c);
  const list = Object.values(productsData);
  for (let i = 0; i < list.length; i++) {
    const p = list[i]; if (!p) continue;
    if (p.barcode && fisNormBarcode(p.barcode) === c) return p;
    if (numeric && p.code && /^\d{6,}$/.test(String(p.code)) && strip(p.code) === strip(c)) return p;
    if (numeric && p.barcode && /^\d{6,}$/.test(fisNormBarcode(p.barcode)) && strip(fisNormBarcode(p.barcode)) === strip(c)) return p;
  }
  return null;
}

function resolveProductInput(inputValRaw) {
  const inputVal = (inputValRaw || '').trim();
  if (!inputVal) return null;

  // 1) Tam kod eşleşmesi (ürünün kendi kodu, ya da kodu=barkodu olan ürünlerde barkodun kendisi)
  if (productsData[inputVal]) return productsData[inputVal];

  // 1b) Ürüne AYRICA kaydedilmiş gerçek barkod alanı (code'dan bağımsız).
  // Bir ürünün sistem kodu "RYH-000123" gibi dahili bir kod olsa bile, üzerine
  // kayıtlı gerçek barkodu buradan bulunur — kasadan barkod okutma/ürüne
  // barkod bağlama akışının çalışabilmesi için bu katman ZORUNLU.
  const byBarcodeField = Object.values(productsData).find(p => p.barcode && p.barcode === inputVal);
  if (byBarcodeField) return byBarcodeField;

  // 2) "KOD - İsim" biçimi (öneri listesinden seçildiğinde bu formatta gelir)
  if (inputVal.includes(' - ')) {
    const codePart = inputVal.split(' - ')[0].trim();
    if (productsData[codePart]) return productsData[codePart];
  }

  // 3) Barkod önbelleği: bu barkod daha önce (başka bir üründe/ilk kayıtta)
  // bir isimle eşleştirilmişse, o ismi stoktaki ürünlerle eşleştirmeyi dene.
  const cached = barcodeCacheData[inputVal];
  if (cached && cached.name) {
    const { product, score } = findBestProductMatch(cached.name);
    if (product && score >= FIS_MATCH_THRESHOLD) return product;
  }

  // 4) Bulanık isim arama: yazım/Türkçe karakter farkı olsa bile en yakın
  // ürünü bulmayı dener (aynı motor katalog/fiş modüllerinde de kullanılıyor).
  const matches = findSimilarProducts(inputVal, 1);
  if (matches.length > 0 && matches[0].score >= 0.85) return matches[0].product;

  // 5) Kısmi kod eşleşmesi: kısa barkod/kod parçaları isim aramasının (min 4
  // karakter) yakalayamayacağı durumları kapsar.
  if (inputVal.length >= 3) {
    const partial = Object.values(productsData).find(p => p.code && p.code.toLowerCase().includes(inputVal.toLowerCase()));
    if (partial) return partial;
  }

  return null;
}

// Yazarken (veya kutuya odaklanınca) canlı öneri listesi gösterir — telefon/
// tablette native <datalist> açılır menüsü güvenilir çalışmadığı için bunun
// yerine kendi çizdiğimiz, her cihazda aynı şekilde çalışan bir liste kullanıyoruz.
// Tanınmayan bir barkod okutulduğunda burada tutulur: kullanıcı aşağıdan
// doğru ürünü seçtiğinde bu barkod kalıcı olarak o ürüne bağlanır, bir daha
// okutulduğunda anında tanınır. Böylece sistem her okutmada kendi kendini
// zenginleştirir.
let pendingBarcodeToLink = null;

function renderCartProductSuggestions() {
  const input = document.getElementById('cart-product');
  const box = document.getElementById('cart-product-suggestions');
  if (!input || !box) return;
  const raw = input.value.trim();

  if (!raw) { box.style.display = 'none'; box.innerHTML = ''; return; }

  const MAX_SUG = 12;
  const results = [];
  const addRes = p => { if (p && results.length < MAX_SUG && !results.some(r => r.code === p.code)) results.push(p); };

  // 1) Tam kod / barkod
  addRes(productsData[raw]);
  // 2) Stok listesindeki ARAMA ile aynı motor: Türkçe harf duyarsız (ı/i, ş/s, ğ/g, ü/u, ö/o, ç/c),
  //    kelime sırası önemsiz, ürün adı/grup/kod/barkod/konum/marka içinde her yerde arar; 1-2 harften itibaren çalışır.
  searchProducts(raw, MAX_SUG).forEach(addRes);
  // 3) Hâlâ yer varsa yazım hatası toleranslı bulanık eşleştirme (eski davranış yedek olarak kalır)
  if (results.length < MAX_SUG) {
    findSimilarProducts(raw, MAX_SUG).forEach(m => addRes(m.product));
  }

  const linkHint = pendingBarcodeToLink
    ? `<div style="padding:8px 10px; background:rgba(245,158,11,0.12); font-size:11px; color:#92400E; font-weight:600; display:flex; justify-content:space-between; align-items:center; gap:8px;">
         <span>🔗 "${pendingBarcodeToLink}" barkodu seçeceğiniz ürüne kaydedilecek.</span>
         <button type="button" onmousedown="cancelPendingBarcodeLink()" style="background:none; border:none; color:#92400E; font-size:11px; text-decoration:underline; cursor:pointer; flex-shrink:0;">Vazgeç</button>
       </div>`
    : '';

  if (results.length === 0) {
    box.style.display = 'block';
    box.innerHTML = linkHint + `<div style="padding:10px; font-size:12px; color:var(--steel);">Eşleşen ürün bulunamadı. Ürün adını yazmayı deneyin.</div>`;
    return;
  }

  box.style.display = 'block';
  box.innerHTML = linkHint + results.slice(0, MAX_SUG).map(p => `
    <div style="padding:8px 10px; cursor:pointer; border-top:1px dashed var(--steel-line); font-size:12px;" onmousedown="selectCartProduct('${p.code}')">
      <strong>${p.name}</strong> <span style="color:var(--steel); font-family:'IBM Plex Mono';">(${p.code})</span>${p.returnCode ? ` <span style="color:var(--steel); font-size:11px;">· 🔁 ${p.returnCode}</span>` : ''}
      <br><small style="color:var(--steel);">Stok: ${p.qty || 0} ${p.unit || 'Adet'} · ₺${formatMoney(p.price || 0)}${p.barcode ? ' · 🔗 ' + p.barcode : ''}</small>
    </div>
  `).join('');
}

function selectCartProduct(code) {
  const input = document.getElementById('cart-product');
  const box = document.getElementById('cart-product-suggestions');
  const p = productsData[code];
  if (!input || !p) return;

  // Bekleyen bir barkod bağlama varsa: barkodu bu ürüne kalıcı olarak kaydet
  // ve seçimi doğrudan sepete ekleme olarak tamamla — tekrar okutulduğunda
  // bu ürün anında tanınacak.
  if (pendingBarcodeToLink) {
    const barcode = pendingBarcodeToLink;
    pendingBarcodeToLink = null;
    db.child(code).update({ barcode: barcode }, (err) => {
      if (err) { alert("Barkod kaydedilemedi: " + err.message); return; }
      productsData[code] = Object.assign({}, productsData[code], { barcode: barcode });
      showToast(`🔗 "${barcode}" barkodu "${p.name}" ürününe kaydedildi — bir daha anında tanınacak.`);
    });
    if (box) { box.style.display = 'none'; box.innerHTML = ''; }
    const qty = parseFloat(document.getElementById('cart-qty').value) || 1;
    addProductToCartCore(p, qty);
    input.value = '';
    document.getElementById('cart-qty').value = '1';
    input.focus();
    return;
  }

  input.value = `${p.code} - ${p.name}`;
  if (box) { box.style.display = 'none'; box.innerHTML = ''; }
  const qtyInput = document.getElementById('cart-qty');
  if (qtyInput) { qtyInput.focus(); qtyInput.select(); }
}

// Kullanıcı barkod bağlama ekranından vazgeçmek isterse.
function cancelPendingBarcodeLink() {
  pendingBarcodeToLink = null;
  const input = document.getElementById('cart-product');
  if (input) { input.value = ''; }
  renderCartProductSuggestions();
  const box = document.getElementById('cart-product-suggestions');
  if (box) { box.style.display = 'none'; box.innerHTML = ''; }
}

// Kutunun dışına tıklanınca öneri listesini kapat.
document.addEventListener('click', function(e) {
  const box = document.getElementById('cart-product-suggestions');
  const input = document.getElementById('cart-product');
  if (box && input && box.style.display !== 'none' && !box.contains(e.target) && e.target !== input) {
    box.style.display = 'none';
  }
});

// Sepete ürün+miktar ekleme işleminin ortak çekirdeği — normal arama ile
// barkod bağlama akışından gelen ekleme AYNI bu fonksiyonu kullanır.
function addProductToCartCore(p, qty) {
  const existingIndex = cart.findIndex(item => item.code === p.code);
  if (existingIndex !== -1) {
    cart[existingIndex].qty += qty;
    cart[existingIndex].total = cart[existingIndex].qty * cart[existingIndex].price;
  } else {
    const price = Number(p.price || 0);
    cart.push({ code: p.code, name: p.name, price: price, qty: qty, unit: p.unit || 'Adet', total: price * qty });
  }
  renderCart();
  showToast(`"${p.name}" sepete eklendi!`);
}

// ============================================================
// BORÇ KAĞIDI / SİPARİŞ NOTU FOTOĞRAFINDAN AI İLE SEPETE AKTARMA
// Müşterinin elle yazdığı veya gönderdiği bir not/borç kağıdının fotoğrafı
// AYNI yapay zeka modeliyle (Gemini) okunur, her satır stoktaki AYNI
// eşleştirme motoruyla (findBestProductMatch) bir ürüne bağlanmaya çalışılır.
// Hiçbir şey otomatik sepete düşmez — personel onaylamadan eklenmez.
// ============================================================
async function processCartPhoto(event) {
  const file = event.target.files[0];
  if (!file) return;
  if (currentRole !== 'admin' && currentRole !== 'staff') {
    alert("Bu işlem için yetkiniz yok.");
    event.target.value = '';
    return;
  }

  let apiKey = getGeminiApiKey();
  if (!apiKey) {
    apiKey = prompt("Bu özelliği kullanabilmek için Google API Anahtarınızı girmelisiniz:");
    if (!apiKey) { event.target.value = ''; return; }
    saveGeminiApiKey(apiKey);
  }

  const statusEl = document.getElementById('cart-photo-status');
  const reviewBox = document.getElementById('cart-photo-review');
  if (statusEl) {
    statusEl.style.display = 'block';
    statusEl.style.color = '#F59E0B';
    statusEl.innerHTML = '⏳ Fotoğraf inceleniyor...';
  }
  cartPhotoReviewItems = [];
  if (reviewBox) reviewBox.style.display = 'none';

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
            { text: "Görseldeki, bir hırdavat/nalburiye/cam mağazası müşterisine ait EL YAZISI veya BASILI bir BORÇ KAĞIDI / SİPARİŞ NOTUDUR. Üzerindeki HER ürün satırını tespit et: ürün adı (name — varsa ölçüsünü/ebadını da ismin içine dahil et, örn. 'Dirsek 50'), ve miktarı (qty — belirtilmemişse 1 yaz). Fiyat varsa dikkate ALMA, sadece ürün adı ve miktarı çıkar. El yazısı bozuk/belirsizse bağlamdan en mantıklı hırdavat/nalburiye/cam ürünü adını tahmin et ama tamamen alakasız bir şey uydurma. SADECE geçerli bir JSON dizisi döndür, başka hiçbir açıklama veya markdown işareti ekleme. Örnek: [{\"name\": \"Dirsek 50\", \"qty\": 3}, {\"name\": \"Silikon Beyaz\", \"qty\": 1}]" },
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

    let textResult = data.candidates[0].content.parts[0].text.replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
    const parsedItems = JSON.parse(textResult);
    if (!Array.isArray(parsedItems) || parsedItems.length === 0) throw new Error("Notta ürün bulunamadı.");

    cartPhotoReviewItems = parsedItems.map(item => {
      const aiName = (item.name || '').trim();
      const qty = parseFloat(item.qty) || 1;
      const { product, score } = aiName ? findBestProductMatch(aiName) : { product: null, score: 0 };
      const isMatch = !!(product && score >= FIS_MATCH_THRESHOLD);
      return {
        aiName,
        qty,
        matchedCode: isMatch ? product.code : null,
        matchedName: isMatch ? product.name : null,
        matchedPrice: isMatch ? (product.price || 0) : 0,
        matchedStock: isMatch ? (product.qty || 0) : 0,
        include: isMatch,
        matched: isMatch
      };
    }).filter(it => it.aiName);

    renderCartPhotoReview();

    const matchedCount = cartPhotoReviewItems.filter(i => i.matched).length;
    const unmatchedCount = cartPhotoReviewItems.length - matchedCount;
    if (statusEl) {
      statusEl.style.color = '#10B981';
      statusEl.innerHTML = `✅ ${cartPhotoReviewItems.length} satır okundu (${matchedCount} stokla eşleşti, ${unmatchedCount} eşleşmedi). Sepete eklemeden önce kontrol edin!`;
    }
  } catch (err) {
    if (statusEl) {
      statusEl.style.color = '#EF4444';
      statusEl.innerHTML = '❌ Not okunamadı: ' + (typeof friendlyAIErrorMessage === 'function' ? friendlyAIErrorMessage(err) : err.message);
    }
  } finally {
    event.target.value = '';
  }
}

function renderCartPhotoReview() {
  const box = document.getElementById('cart-photo-review');
  const itemsEl = document.getElementById('cart-photo-items');
  if (!box || !itemsEl) return;

  if (cartPhotoReviewItems.length === 0) { box.style.display = 'none'; return; }
  box.style.display = 'block';

  itemsEl.innerHTML = cartPhotoReviewItems.map((it, i) => {
    // Eşleşmeyen satırlar için, sistemin başka yerlerinde de (ör. yeni ürün
    // eklerken "bu ürün zaten kayıtlı olabilir" uyarısında) kullanılan AYNI
    // benzer-ürün motorunu (findSimilarProducts) çalıştırıp "bunu mu demek
    // istediniz?" önerileri çıkarıyoruz — yazım/marka farkları (ör. not'ta
    // "siyah eldiven" yazması ama stokta "Alper Siyah Eldiven" olarak kayıtlı
    // olması gibi durumlar) burada yakalanır.
    const suggestions = !it.matched && it.aiName ? findSimilarProducts(it.aiName, 3) : [];

    return `
    <div style="padding:8px 0; border-top:1px dashed var(--steel-line);">
      <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
        <input type="checkbox" ${it.include ? 'checked' : ''} ${!it.matched ? 'disabled' : ''} onchange="cartPhotoReviewItems[${i}].include=this.checked">
        <div style="flex:1; min-width:160px;">
          <input type="text" value="${(it.aiName || '').replace(/"/g, '&quot;')}" style="width:100%; font-size:12px;" oninput="cartPhotoReviewItems[${i}].aiName=this.value">
          ${it.matched
            ? `<small style="color:var(--success);">✅ Eşleşti: ${it.matchedName} (${it.matchedCode}) · Stok: ${it.matchedStock} · ₺${formatMoney(it.matchedPrice)}</small>`
            : `<small style="color:var(--rust);">⚠️ "${it.aiName}" adıyla birebir eşleşen ürün yok</small>`}
        </div>
        <input type="number" value="${it.qty}" min="0.1" step="any" style="width:70px; font-size:12px;" oninput="cartPhotoReviewItems[${i}].qty=parseFloat(this.value)||0">
        ${!it.matched ? `<button type="button" class="btn btn-info btn-sm" style="width:auto;" onclick="researchCartPhotoItem(${i})">🔍 Yeniden Ara</button>` : ''}
      </div>
      ${suggestions.length > 0 ? `
        <div style="margin:6px 0 0 26px; font-size:11px;">
          <span style="color:var(--steel);">Böyle bir ürün mevcut değil, bunu mu aramıştınız?</span>
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:4px;">
            ${suggestions.map(s => `
              <button type="button" class="btn btn-warning btn-sm" style="width:auto;" onclick="selectCartPhotoSuggestion(${i}, '${s.product.code}')">
                ${s.product.name} <small>(stokta mevcut, ${s.product.qty ?? 0} ${s.product.unit || 'Adet'})</small>
              </button>
            `).join('')}
          </div>
        </div>
      ` : ''}
    </div>
  `;
  }).join('');
}

// Kullanıcı eşleşmeyen bir satırın adını düzeltip bu butonla tekrar
// aratabilir — AYNI eşleştirme motoru (findBestProductMatch) kullanılır.
function researchCartPhotoItem(i) {
  const it = cartPhotoReviewItems[i];
  if (!it) return;
  const { product, score } = findBestProductMatch(it.aiName);
  const isMatch = !!(product && score >= FIS_MATCH_THRESHOLD);
  it.matched = isMatch;
  it.matchedCode = isMatch ? product.code : null;
  it.matchedName = isMatch ? product.name : null;
  it.matchedPrice = isMatch ? (product.price || 0) : 0;
  it.matchedStock = isMatch ? (product.qty || 0) : 0;
  it.include = isMatch;
  renderCartPhotoReview();
  if (!isMatch) showToast("Yine birebir eşleşen bir ürün bulunamadı — aşağıdaki \"bunu mu aramıştınız?\" önerilerine bakın.");
}

// "Bunu mu aramıştınız?" önerisine tıklanınca o satırı doğrudan o ürünle eşleştirir.
function selectCartPhotoSuggestion(i, code) {
  const it = cartPhotoReviewItems[i];
  const p = productsData[code];
  if (!it || !p) return;
  it.matched = true;
  it.matchedCode = p.code;
  it.matchedName = p.name;
  it.matchedPrice = p.price || 0;
  it.matchedStock = p.qty || 0;
  it.include = true;
  renderCartPhotoReview();
}

// İşaretli ve eşleşmiş kalemleri gerçek sepete (cart) aktarır — aynı sepet,
// aynı renderCart(), aynı ödeme akışı; fotoğraftan gelmiş olması bir şeyi değiştirmez.
function confirmCartPhotoItems() {
  const selected = cartPhotoReviewItems.filter(it => it.include && it.matched && it.matchedCode);
  if (selected.length === 0) { alert("Sepete eklemek için en az bir eşleşen ve işaretli ürün olmalı."); return; }

  selected.forEach(it => {
    const p = productsData[it.matchedCode];
    if (!p) return;
    const qty = it.qty > 0 ? it.qty : 1;
    const existingIndex = cart.findIndex(ci => ci.code === p.code);
    if (existingIndex !== -1) {
      cart[existingIndex].qty += qty;
      cart[existingIndex].total = cart[existingIndex].qty * cart[existingIndex].price;
    } else {
      const price = Number(p.price || 0);
      cart.push({ code: p.code, name: p.name, price: price, qty: qty, unit: p.unit || 'Adet', total: price * qty });
    }
  });

  cartPhotoReviewItems = cartPhotoReviewItems.filter(it => !(it.include && it.matched));
  renderCartPhotoReview();
  renderCart();
  showToast(`✅ ${selected.length} ürün sepete eklendi!`);
}

function addToCart() {
  if(currentRole !== 'admin' && currentRole !== 'staff') return;
  const inputEl = document.getElementById('cart-product');
  const inputVal = inputEl.value;
  const qty = parseFloat(document.getElementById('cart-qty').value);

  if(!inputVal || isNaN(qty) || qty <= 0) {
    alert("Lütfen geçerli bir ürün ve miktar girin.");
    return;
  }

  const p = resolveProductInput(inputVal);

  if(!p) {
    const trimmed = inputVal.trim();
    const looksLikeBarcode = /^\d{6,}$/.test(trimmed);

    if (looksLikeBarcode) {
      // Engelleyici bir alert yerine: bu barkodu kalıcı olarak bir ürüne
      // bağlama moduna geçiyoruz. Kullanıcı ürünün adını yazıp öneri
      // listesinden seçtiği an, barkod o ürüne kaydedilir VE aynı anda
      // sepete eklenir — bir daha okutulduğunda anında tanınacaktır.
      pendingBarcodeToLink = trimmed;
      inputEl.value = '';
      inputEl.placeholder = `"${trimmed}" barkodu için ürün adı yazın...`;
      inputEl.focus();
      renderCartProductSuggestions();
      showToast(`🔗 "${trimmed}" barkodu tanınmıyor. Ürünün adını yazıp listeden seçin, barkodu o ürüne kaydedelim.`);
    } else {
      alert(`"${trimmed}" için stokta eşleşen bir ürün bulunamadı.\n\nÜrün adının birkaç harfini yazıp açılan öneri listesinden seçmeyi deneyin.`);
    }
    return;
  }

  addProductToCartCore(p, qty);
  inputEl.value = '';
  inputEl.placeholder = 'Yazmaya başlayın veya barkod okutun...';
  document.getElementById('cart-qty').value = '1';
  const box = document.getElementById('cart-product-suggestions');
  if (box) { box.style.display = 'none'; box.innerHTML = ''; }
  inputEl.focus();
}

var _cartOrderBusy = false;

function cartEsc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Ürünün KDV oranı: önce stoktaki güncel kayıt, yoksa sepet kaleminde saklı olan.
function getCartItemVat(item) {
  const p = productsData[item.code];
  const v = (p && p.vat != null) ? Number(p.vat) : Number(item.vat);
  return (isFinite(v) && v > 0) ? v : 0;
}

function applyCartThumb(el, src) {
  if (!el || !src) return;
  el.textContent = '';
  const img = document.createElement('img');
  img.src = src;
  img.alt = '';
  img.onclick = () => { if (typeof openImageModal === 'function') openImageModal(src); };
  el.appendChild(img);
}

// ============================================================
// MALZEME FİŞİ: stokta kayıtlı ürünün fotoğrafını küçük resim olarak gösterme
// ("bu ürün zaten kayıtlı" uyarılarında ve fiş satırlarında). Fotoğraf önce
// imageCache'ten, yoksa dbProductImages'tan bir kez çekilip önbelleğe alınır.
// ============================================================
function prodThumbHtml(code, size) {
  if (!code) return '';
  size = size || 56;
  const c = String(code).replace(/"/g, '&quot;');
  return `<span class="fis-prod-thumb" data-code="${c}" style="width:${size}px;height:${size}px;" title="Stokta kayıtlı ürünün fotoğrafı">📦</span>`;
}

function applyFisThumb(el, src) {
  if (!el || !src) return;
  el.textContent = '';
  const img = document.createElement('img');
  img.src = src;
  img.alt = '';
  img.onclick = (e) => { e.stopPropagation(); if (typeof openImageModal === 'function') openImageModal(src); };
  el.appendChild(img);
}

function hydrateFisThumbs(root) {
  (root || document).querySelectorAll('.fis-prod-thumb[data-code]:not([data-done])').forEach(el => {
    el.setAttribute('data-done', '1');
    const code = el.getAttribute('data-code');
    if (!code) return;
    if (Object.prototype.hasOwnProperty.call(imageCache, code)) { applyFisThumb(el, imageCache[code]); return; }
    if (typeof dbProductImages === 'undefined') return;
    dbProductImages.child(code).once('value', snap => {
      const val = snap.val();
      imageCache[code] = val || null;
      if (!val) return;
      document.querySelectorAll('.fis-prod-thumb[data-code]').forEach(t => {
        if (t.getAttribute('data-code') === code) applyFisThumb(t, val);
      });
    });
  });
}

// Fişteki YENİ görünen kalem için stokta benzer kayıtlı ürünleri (en fazla 2) bulur.
// Sonuç 30 sn önbelleğe alınır; fiş kaydına yazılmasın diye WeakMap kullanılır.
const _fisSimCache = new WeakMap();
function fisSimilarForItem(item) {
  if (!item || !item.isNew || !item.aiOriginalName) return [];
  const c = _fisSimCache.get(item);
  const now = Date.now();
  if (c && c.name === item.aiOriginalName && now - c.at < 30000) return c.list;
  let list = [];
  try { list = findSimilarProducts(item.aiOriginalName, 2); } catch (e) { list = []; }
  _fisSimCache.set(item, { name: item.aiOriginalName, at: now, list });
  return list;
}

// Sepet satırındaki ürün fotoğrafı: önbellekte varsa anında, yoksa veritabanından çekip önbelleğe alır.
function fillCartThumb(el) {
  const code = el.getAttribute('data-code');
  if (!code) return;
  if (Object.prototype.hasOwnProperty.call(imageCache, code)) { applyCartThumb(el, imageCache[code]); return; }
  if (typeof dbProductImages === 'undefined') return;
  dbProductImages.child(code).once('value', snap => {
    const val = snap.val();
    imageCache[code] = val || null;
    if (!val) return;
    // Bu arada sepet yeniden çizilmiş olabilir: güncel satırları bul
    document.querySelectorAll('#cart-items .pos-thumb').forEach(t => {
      if (t.getAttribute('data-code') === code) applyCartThumb(t, val);
    });
  });
}

function renderCart() {
  // Sepeti her değişimde tarayıcıya kaydet, böylece sayfa kapansa/yenilense bile kaybolmaz
  localStorage.setItem('reyhani_cart', JSON.stringify(cart));

  const list = document.getElementById('cart-items');
  if (!list) return;
  const emptyEl = document.getElementById('cart-empty');
  const setText = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };

  let grand = 0, net = 0;
  const parts = [];

  cart.forEach((item, index) => {
    const qty = Number(item.qty) || 0;
    const price = Number(item.price) || 0;
    item.total = Math.round(qty * price * 100) / 100;
    const vat = getCartItemVat(item);
    grand += item.total;
    net += vat > 0 ? item.total / (1 + vat / 100) : item.total;

    const p = productsData[item.code];
    const stock = (p && p.qty != null) ? Number(p.qty) : null;
    const lowStock = stock !== null && isFinite(stock) && qty > stock;
    const unit = cartEsc(item.unit || 'Adet');

    parts.push(`
      <div class="pos-line">
        <div class="pos-thumb" data-code="${cartEsc(item.code)}">📦</div>
        <div class="pos-info">
          <div class="pos-name">${cartEsc(item.name)}</div>
          <div class="pos-code">${cartEsc(item.code)}${getReturnCodeOf(item.code) ? ' · 🔁 İade: ' + getReturnCodeOf(item.code) : ''}</div>
          <div class="pos-unit-price">₺${formatMoney(price)} / ${unit}${vat > 0 ? ' · KDV %' + vat : ''}</div>
          ${lowStock ? `<div class="pos-warn">⚠️ Stokta sadece ${stock} ${unit} var</div>` : ''}
        </div>
        <div class="pos-stepper">
          <button type="button" onclick="changeCartQty(${index}, -1)" title="Azalt" ${qty <= 1 ? 'disabled' : ''}>−</button>
          <input type="number" min="0.001" step="any" value="${qty}" onchange="setCartQty(${index}, this.value)">
          <button type="button" onclick="changeCartQty(${index}, 1)" title="Arttır">+</button>
        </div>
        <div class="pos-line-total">₺${formatMoney(item.total)}</div>
        <button type="button" class="pos-del" onclick="removeFromCart(${index})" title="Sepetten çıkar">🗑️</button>
      </div>
    `);
  });

  list.innerHTML = parts.join('');
  list.querySelectorAll('.pos-thumb').forEach(el => fillCartThumb(el));
  if (emptyEl) emptyEl.style.display = cart.length ? 'none' : 'block';

  grand = Math.round(grand * 100) / 100;
  net = Math.round(net * 100) / 100;
  const vatAmount = Math.round((grand - net) * 100) / 100;

  setText('cart-total', '₺' + formatMoney(grand));
  setText('cart-sum-net', '₺' + formatMoney(net));
  setText('cart-sum-vat', '₺' + formatMoney(vatAmount));
  setText('cart-sum-lines', String(cart.length));
  setText('cart-count-badge', cart.length + ' çeşit');

  if (typeof refreshCartIndicators === 'function') refreshCartIndicators();

  ['cart-complete-btn', 'cart-complete-print-btn', 'cart-complete-form-btn'].forEach(id => {
    const b = document.getElementById(id);
    if (b) b.disabled = cart.length === 0 || _cartOrderBusy;
  });
}

// Stok listesindeki karttan tek tıkla sepete ekleme (Trendyol tarzı)
function addStockItemToCart(code) {
  if (currentRole !== 'admin' && currentRole !== 'staff') return;
  const p = productsData[code];
  if (!p) return;
  const inCart = cart.find(i => i.code === code);
  const have = inCart ? Number(inCart.qty) : 0;
  const stock = Number(p.qty) || 0;
  if (stock <= 0) { showToast(`"${p.name}" stokta yok.`); return; }
  if (have + 1 > stock) { showToast(`⚠️ "${p.name}" için stokta sadece ${stock} ${p.unit || 'Adet'} var.`); return; }
  addProductToCartCore(p, 1);
}

// Kartlardaki "Sepete Ekle" butonlarını ve menüdeki sepet rozetini günceller
function refreshCartIndicators() {
  document.querySelectorAll('.card-cart-btn').forEach(b => {
    const code = b.getAttribute('data-code');
    const p = productsData[code];
    if (p && (Number(p.qty) || 0) <= 0) { b.disabled = true; b.textContent = 'Stokta yok'; b.classList.remove('in-cart'); return; }
    const it = cart.find(i => i.code === code);
    b.disabled = false;
    if (it) { b.classList.add('in-cart'); b.textContent = `✓ Sepette (${it.qty}) · Bir tane daha ekle`; }
    else { b.classList.remove('in-cart'); b.textContent = '🛒 Sepete Ekle'; }
  });
  const nav = document.getElementById('nav-siparis-btn');
  if (nav) {
    let badge = nav.querySelector('.cart-nav-badge');
    if (!badge) { badge = document.createElement('span'); badge.className = 'cart-nav-badge'; nav.appendChild(badge); }
    badge.textContent = cart.length;
    badge.style.display = cart.length ? 'inline-block' : 'none';
  }
}

function changeCartQty(index, delta) {
  const it = cart[index];
  if (!it) return;
  const n = Math.round((Number(it.qty) + delta) * 1000) / 1000;
  if (n <= 0) return;
  it.qty = n;
  renderCart();
}

function setCartQty(index, value) {
  const it = cart[index];
  if (!it) return;
  const n = parseFloat(String(value).replace(',', '.'));
  if (!isFinite(n) || n <= 0) {
    showToast('Geçerli bir miktar girin (silmek için çöp kutusunu kullanın).');
    renderCart();
    return;
  }
  it.qty = Math.round(n * 1000) / 1000;
  renderCart();
}

function removeFromCart(index) {
  cart.splice(index, 1);
  renderCart();
}

function clearCart() {
  if (cart.length === 0) return;
  if (!confirm('Sepetteki tüm ürünler çıkarılsın mı?')) return;
  cart = [];
  renderCart();
}

async function completeOrder(withReceipt) {
  if (cart.length === 0 || _cartOrderBusy) return;
  _cartOrderBusy = true;
  renderCart();

  try {
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const timeStr = now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    const orderId = "SATIŞ-" + now.getTime();

    const items = cart.map(i => Object.assign({}, i, { vat: getCartItemVat(i), returnCode: getReturnCodeOf(i.code) }));
    let grandTotal = 0;
    items.forEach(i => grandTotal += i.total);
    grandTotal = Math.round(grandTotal * 100) / 100;

    const customerEl = document.getElementById('cart-customer');
    const customer = customerEl ? customerEl.value.trim() : '';

    // Çakışma korumalı stok düşümü: yetersiz stokta satış İPTAL edilir, hiçbir stok değişmez.
    const stockRes = await adjustStockBatch(
      items.filter(i => productsData[i.code]).map(i => ({ code: i.code, name: i.name, delta: -Number(i.qty) })),
      { strict: true, reason: 'SATIŞ YAPILDI (SEPET)' }
    );
    if (!stockRes.ok) { alert(stockRes.message); return; }

    const orderData = { time: timeStr, items: items, total: grandTotal, processedBy: getActorLabel() };
    if (customer) orderData.customer = customer;

    const err = await new Promise(resolve => {
      dbOrders.child(dateStr).child(orderId).set(orderData, e => resolve(e || null));
    });

    if (err) {
      // Satış kaydı yazılamadıysa az önce düşülen stoğu geri ekle
      try {
        await adjustStockBatch(
          items.filter(i => productsData[i.code]).map(i => ({ code: i.code, name: i.name, delta: Number(i.qty) })),
          { reason: 'SATIŞ KAYDEDİLEMEDİ - STOK İADE' }
        );
      } catch (rollbackErr) { console.error(rollbackErr); }
      alert("Satış kaydedilemedi, stok geri yüklendi: " + (err.message || err));
      return;
    }

    const excelCheck = document.getElementById('cart-excel-check');
    if (excelCheck && excelCheck.checked) {
      try { await generateOrderExcel(orderData, orderId, dateStr); } catch (xe) { console.error(xe); }
    }

    const __rno = orderId.replace('SATIŞ-', '').slice(-8);
    if (withReceipt === 'form') printSaleForm(items, grandTotal, customer, { receiptNo: __rno });
    else if (withReceipt) printThermalReceipt(items, grandTotal, customer, { receiptNo: __rno });

    const __doneSale = { orderId: orderId, date: dateStr, time: timeStr, items: items, total: grandTotal, customer: customer };
    cart = [];
    if (customerEl) customerEl.value = '';
    renderCart();
    if (typeof renderGrid === 'function') renderGrid();
    showToast("Satış başarıyla tamamlandı!");
    // Satış bitince: A5 fiş kağıdı / fiş yazdır / "Borç Olarak Kaydet" penceresi
    if (typeof openSaleActions === 'function') openSaleActions(__doneSale);
  } finally {
    _cartOrderBusy = false;
    renderCart();
  }
}

async function generateOrderExcel(order, orderId, dateStr) {
  const dataRow = [["Sıra", "Ürün Kodu", "Ürün Adı", "Birim Fiyat", "Miktar", "Toplam"]];
  order.items.forEach((item, idx) => {
    dataRow.push([idx+1, item.code, item.name, item.price, item.qty, item.total]);
  });
  dataRow.push(["", "", "", "", "GENEL TOPLAM:", order.total]);
  if (order.customer) dataRow.push(["", "", "", "", "MÜŞTERİ:", order.customer]);

  const ws = XLSX.utils.aoa_to_sheet(dataRow);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Satis");
  
  await saveExcelFile(wb, `Reyhani_Satis_${dateStr}_${orderId}.xlsx`);
}

async function downloadOrderById(orderId) {
  const target = globalPastOrders[orderId];
  if(target) {
    if(confirm("Bu geçmiş satış için Excel raporu tekrar indirilsin mi?")) {
      await generateOrderExcel(target.orderData, orderId, target.date);
    }
  } else {
    alert("Bu satışın detayları bulunamadı.");
  }
}

let _fisMatchDebounce = null;
function checkFisProductMatch() {
  const inputVal = document.getElementById('fis-product').value.trim();
  const possibleCode = inputVal.split(' - ')[0].trim();
  const p = productsData[possibleCode] || fisFindProductByBarcode(possibleCode);
  const exists = !!p;

  const newFields = document.getElementById('fis-new-fields');
  const priceFields = document.getElementById('fis-price-fields');
  const priceNote = document.getElementById('fis-price-note');
  const existingUpdateWrap = document.getElementById('fis-existing-update-check-wrap');

  if(!inputVal) {
    if(newFields) newFields.style.display = 'none';
    if(priceFields) priceFields.style.display = 'none';
    if(existingUpdateWrap) existingUpdateWrap.style.display = 'none';
  } else if(exists) {
    if(newFields) newFields.style.display = 'none';
    if(priceFields) priceFields.style.display = 'block';
    if(existingUpdateWrap) existingUpdateWrap.style.display = 'flex';
    if(priceNote) {
      priceNote.innerHTML = `<span style="display:flex; align-items:center; gap:10px;">${prodThumbHtml(p.code, 64)}<span>✏️ Bu ürün stokta kayıtlı — şu anki: Geliş ₺${formatMoney(p.costPrice||0)} · Satış ₺${formatMoney(p.price||0)}${p.vat!=null?' · KDV %'+p.vat:''}${p.targetProfit!=null?' · Kâr %'+p.targetProfit:''}. Piyasa fiyatı değiştiyse KDV/kâr oranını girip aşağıdan güncelleyebilirsiniz.</span></span>`;
      hydrateFisThumbs(priceNote);
    }
    const vatInput = document.getElementById('fis-vat');
    const profitInput = document.getElementById('fis-profit');
    const priceInput = document.getElementById('fis-price');
    const brandInput = document.getElementById('fis-brand');
    if(vatInput && !vatInput.value && p.vat != null) vatInput.value = p.vat;
    if(profitInput && !profitInput.value && p.targetProfit != null) profitInput.value = p.targetProfit;
    if(priceInput && !priceInput.value) priceInput.value = p.price != null ? p.price : '';
    if(brandInput && !brandInput.value) brandInput.value = p.brand || '';
    updateFisProfit();
  } else {
    if(priceFields) priceFields.style.display = 'block';
    if(existingUpdateWrap) existingUpdateWrap.style.display = 'none';
    if(priceNote) priceNote.innerHTML = `ℹ️ Bu malzeme sistemde bulunamadı, <b>YENİ ÜRÜN</b> olarak stoğa eklenecek. Barkod/birim/kategori bilgilerini de girin, aşağıdan satış fiyatını belirleyin:`;
    if(newFields) {
      newFields.style.display = 'block';
      const nb = document.getElementById('fis-new-barcode');
      const pending = document.getElementById('fis-barcode-pending-code').value;
      if(nb && !nb.value && pending) nb.value = pending;
    }
  }

  const warnBox = document.getElementById('fis-duplicate-warning');
  if(!warnBox) return;

  if(_fisMatchDebounce) clearTimeout(_fisMatchDebounce);
  if(!inputVal || exists) { warnBox.innerHTML = ''; warnBox.style.display = 'none'; return; }

  // Debounce the fuzzy search itself so it runs once after the user pauses typing,
  // not on every keystroke — this is what was making name search feel slow.
  _fisMatchDebounce = setTimeout(() => {
    const matches = findSimilarProducts(inputVal);
    if(matches.length === 0) { warnBox.innerHTML = ''; warnBox.style.display = 'none'; return; }

    warnBox.style.display = 'block';
    warnBox.innerHTML = `
      <div style="font-weight:600; margin-bottom:6px;">⚠️ Bu malzeme sistemde zaten kayıtlı olabilir. Gerçekten yeni bir ürün mü, yoksa aşağıdakinin üstüne mi ekleyelim?</div>
      ${matches.map(m => `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:5px 0; border-top:1px dashed var(--steel-line);">
          <span style="display:flex; align-items:center; gap:8px;">${prodThumbHtml(m.product.code, 56)}<span>${m.product.name} <small style="color:var(--steel); font-family:'IBM Plex Mono';">(${m.product.code}, stok: ${m.product.qty ?? 0})</small></span></span>
          <button type="button" class="sm-btn" style="flex-shrink:0;" onclick="selectFisSuggestion('${m.product.code}')">Üstüne Ekle</button>
        </div>
      `).join('')}
    `;
    hydrateFisThumbs(warnBox);
  }, 250);
}

function selectFisSuggestion(code) {
  const p = productsData[code];
  if(!p) return;
  document.getElementById('fis-product').value = `${p.code} - ${p.name}`;
  checkFisProductMatch();
}

async function createNewProductRecord(item, sourceLabel, extraUsedCodes) {
  let code = item.code;

  if (code) {
    if (productsData[code] || (extraUsedCodes && extraUsedCodes.has(code))) {
      throw new Error(`'${code}' kodu/barkodu zaten sistemde kayıtlı bir üründe kullanılıyor!`);
    }
  } else {
    do {
      code = "RYH-" + Math.floor(100000 + Math.random() * 900000);
    } while (productsData[code] || (extraUsedCodes && extraUsedCodes.has(code)));
  }

  await db.child(code).set({
    name: item.name, qty: 0, price: item.price || 0, unit: item.unit,
    category: item.category || 'Diğer', productType: item.productType || null, brand: item.brand || null, costPrice: item.cost || 0, vat: item.vat || 0,
    targetProfit: item.targetProfit || null, code, lastPriceUpdate: new Date().toISOString(),
    barcode: code.startsWith('RYH-') ? null : code,
    lastUpdatedBy: sourceLabel
  });

  if (!code.startsWith('RYH-')) {
    dbBarcodeCache.child(code).set({ name: item.name, source: 'manuel', savedAt: new Date().toISOString() });
  }
  productsData[code] = {
    code, name: item.name, qty: 0, unit: item.unit, price: item.price || 0,
    category: item.category || 'Diğer', productType: item.productType || null, brand: item.brand || null, costPrice: item.cost || 0, vat: item.vat || 0, targetProfit: item.targetProfit || null
  };
  return code;
}

async function addToGoodsReceipt() {
  try {
    await addToGoodsReceiptCore();
  } catch (err) {
    console.error(err);
    alert("Kalem kaydedilemedi: " + (err && err.message ? err.message : err));
  }
}

async function addToGoodsReceiptCore() {
  if(currentRole !== 'admin') return;
  const inputVal = document.getElementById('fis-product').value.trim();
  const qty = parseFloat(document.getElementById('fis-qty').value);
  const costRaw = document.getElementById('fis-cost').value;
  const costEntered = costRaw === '' ? null : parseFloat(costRaw);

  if(!inputVal || isNaN(qty) || qty <= 0) {
    alert("Lütfen geçerli bir malzeme adı/kodu ve miktar girin.");
    return;
  }

  const possibleCode = inputVal.split(' - ')[0].trim();
  // Barkod: "Barkod Tanımla" kutusu, gizli alan ya da üstteki barkod arama kutusu (Bul'a basılmamış olsa bile) — hangisine yazıldıysa
  const typedBarcode = fisNormBarcode(document.getElementById('fis-barcode-pending-code')?.value)
    || fisNormBarcode(document.getElementById('fis-new-barcode')?.value)
    || fisNormBarcode(document.getElementById('fis-barcode-lookup')?.value);
  let p = productsData[possibleCode] || fisFindProductByBarcode(possibleCode);
  if (!p && typedBarcode) {
    const byBc = fisFindProductByBarcode(typedBarcode);
    if (byBc) { p = byBc; showToast(`Bu barkod zaten "${byBc.name}" ürününe ait — mevcut ürüne eklendi, yeni ürün açılmadı.`); }
  }
  // Mevcut ürünün gerçek barkodu yoksa (RYH- kodlu) girilen barkodu ürüne kalıcı kaydet
  if (p && typedBarcode && !p.barcode && p.code !== typedBarcode && !fisBarcodeHasBadChars(typedBarcode) && !fisFindProductByBarcode(typedBarcode)) {
    db.child(p.code).update({ barcode: typedBarcode });
    p.barcode = typedBarcode;
    showToast(`🔗 "${typedBarcode}" barkodu "${p.name}" ürününe kaydedildi.`);
  }

  // Düzenleme modunda ürün adı değiştirildiyse (örn. AI'ın yanlış okuduğu adı düzeltme) bunu stoktaki ürüne işle.
  // Önceden ad kutusundaki değişiklik sessizce yok sayılıyordu.
  if (p && fisEditingIndex !== null) {
    const sepIdx = inputVal.indexOf(' - ');
    const typedName = sepIdx > -1 ? inputVal.slice(sepIdx + 3).trim() : '';
    const prevItem = goodsReceiptCart[fisEditingIndex];
    if (typedName && typedName !== p.name) {
      const createdHere = !!(prevItem && prevItem.justCreated);
      if (createdHere || confirm(`Stoktaki ürünün adı\n"${p.name}"\n→ "${typedName}"\nolarak değiştirilsin mi?`)) {
        await db.child(p.code).update({ name: typedName });
        p.name = typedName;
        if (productsData[p.code]) productsData[p.code].name = typedName;
      }
    }
  }

  let item;
  if(p) {
    const cost = (costEntered !== null && !isNaN(costEntered)) ? costEntered : Number(p.costPrice || 0);
    const updatePrices = document.getElementById('fis-update-existing-price').checked;
    const vatRaw = document.getElementById('fis-vat').value;
    const profitRaw = document.getElementById('fis-profit').value;
    const newPriceRaw = document.getElementById('fis-price').value;

    item = { code: p.code, name: p.name, unit: p.unit || 'Adet', qty: qty, cost: cost, isNew: false, updatePrices: updatePrices };
    if(updatePrices) {
      const brandRaw = document.getElementById('fis-brand').value;
      item.brand = brandRaw || null;
      if(vatRaw !== '') item.vat = parseFloat(vatRaw) || 0;
      if(profitRaw !== '') item.targetProfit = parseFloat(profitRaw) || 0;
      if(newPriceRaw !== '') item.newPrice = Math.max(0, parseFloat(newPriceRaw) || 0);
    }
  } else {
    const cost = (costEntered !== null && !isNaN(costEntered)) ? costEntered : 0;
    const salePriceRaw = document.getElementById('fis-price').value;
    const salePrice = salePriceRaw === '' ? 0 : (parseFloat(salePriceRaw) || 0);
    const unit = document.getElementById('fis-unit').value || 'Adet';
    const category = document.getElementById('fis-category').value || 'Diğer';
    const brand = document.getElementById('fis-brand').value || null;
    const vat = parseFloat(document.getElementById('fis-vat').value) || 0;
    const profit = parseFloat(document.getElementById('fis-profit').value) || 0;
    const pendingBarcode = typedBarcode;
    if (pendingBarcode && fisBarcodeHasBadChars(pendingBarcode)) {
      alert('Barkodda ürün kodu olamayacak karakter var (. # $ [ ] /): ' + pendingBarcode + '\n\nBarkodu kontrol edin.');
      return;
    }
    item = { code: pendingBarcode || null, name: inputVal, unit: unit, category: category, brand: brand, price: salePrice, vat: vat, targetProfit: profit || null, qty: qty, cost: cost, isNew: true };

    const createNow = document.getElementById('fis-create-now').checked;
    if (createNow) {
      const wKeyNow = document.getElementById('fis-wholesaler').value;
      const wholesalerNameNow = (wKeyNow && wholesalersData[wKeyNow]) ? wholesalersData[wKeyNow].name : 'Malzeme Fişi';
      try {
        const assignedCode = await createNewProductRecord(item, 'Malzeme Fişi (' + wholesalerNameNow + ')');
        item.code = assignedCode;
        item.isNew = false;
        item.justCreated = true;
      } catch (err) {
        alert("Ürün stoğa hemen eklenemedi: " + (err.message || err));
        return;
      }
    }
  }
  item.discount = Math.max(0, parseFloat(document.getElementById('fis-discount').value) || 0);
  item.total = Math.max(0, item.qty * item.cost - item.discount);
  // Toptancı fiyat paneli doluysa (KDV/İskonto/Kâr) girilen fiyat liste fiyatı sayılıp oranlar uygulanır
  const __wsCfg = readFisWsPricing();
  if (__wsCfg) applyFisWsPricingToItem(item, __wsCfg);

  const wasEditing = fisEditingIndex !== null;
  pushFisUndo(wasEditing ? 'Kalem düzenleme (' + item.name + ')' : 'Kalem ekleme (' + item.name + ')');
  if (wasEditing) {
    // Düzenleme modu: yeni bir kalem eklemek yerine, düzenlenen kalemin yerine koy.
    goodsReceiptCart[fisEditingIndex] = item;
    fisEditingIndex = null;
  } else {
    goodsReceiptCart.push(item);
  }

  const banner = document.getElementById('fis-edit-banner');
  if (banner) banner.style.display = 'none';
  const addBtn = document.getElementById('fis-add-btn');
  if (addBtn) addBtn.textContent = '+ Fişe Malzeme Ekle';

  document.getElementById('fis-product').value = '';
  document.getElementById('fis-qty').value = '1';
  document.getElementById('fis-cost').value = '';
  document.getElementById('fis-discount').value = '';
  document.getElementById('fis-price').value = '';
  document.getElementById('fis-unit').value = 'Adet';
  document.getElementById('fis-category').value = 'Diğer';
  document.getElementById('fis-brand').value = '';
  document.getElementById('fis-cost-calc').innerHTML = '';
  document.getElementById('fis-cost-calc').classList.remove('active');
  document.getElementById('fis-vat').value = '';
  document.getElementById('fis-profit').value = '';
  document.getElementById('fis-suggested-price').value = '';
  document.getElementById('fis-suggested-price').dataset.value = '';
  document.getElementById('fis-new-fields').style.display = 'none';
  document.getElementById('fis-price-fields').style.display = 'none';
  document.getElementById('fis-existing-update-check-wrap').style.display = 'none';
  document.getElementById('fis-update-existing-price').checked = true;
  document.getElementById('fis-duplicate-warning').innerHTML = '';
  document.getElementById('fis-duplicate-warning').style.display = 'none';
  document.getElementById('fis-barcode-lookup').value = '';
  document.getElementById('fis-barcode-lookup-status').innerHTML = '';
  document.getElementById('fis-barcode-pending-code').value = '';
  document.getElementById('fis-new-barcode').value = '';
  renderGoodsReceiptCart();
  showToast(wasEditing ? "Malzeme kalemi güncellendi." : (item.isNew ? "Sistemde bulunmayan yeni malzeme fişe eklendi." : "Malzeme fişe eklendi."));
}

// ============================================================
// TOPTANCI FİYAT AYARI (KDV / İSKONTO / KÂR)
// Toptancı seçilince açılan panelden girilen oranlar fişteki TÜM kalemleri günceller.
//   Geliş fiyatı  = fişteki fiyat × (1 − iskonto)
//   Satış fiyatı  = geliş × (1 + KDV) × (1 + kâr)        (sistemdeki mevcut formül)
// Fişteki orijinal fiyat item.wsBase içinde saklanır; böylece oranları defalarca
// değiştirmek fiyatı üst üste indirmez ve alanlar boşaltılınca eski hale dönülür.
// Fiş okunmadan ÖNCE de, SONRA da toptancı seçilebilir; sonradan eklenen kalemlere de uygulanır.
// ============================================================
function fisRound(n, d) {
  const f = Math.pow(10, d);
  return Math.round((Number(n) + Number.EPSILON) * f) / f;
}

// Panelde en az bir oran girilmiş ve toptancı seçilmişse {vat, discount, profit} döner (boş alan = null), yoksa null.
function readFisWsPricing() {
  const wKey = document.getElementById('fis-wholesaler')?.value;
  if (!wKey || !wholesalersData[wKey]) return null;
  const rd = (id) => {
    const raw = String(document.getElementById(id)?.value ?? '').trim();
    if (raw === '') return null;
    const n = parseFloat(raw.replace(',', '.'));
    return isNaN(n) ? null : Math.max(0, n);
  };
  const vat = rd('fis-ws-vat');
  let discount = rd('fis-ws-discount');
  const profit = rd('fis-ws-profit');
  if (discount !== null) discount = Math.min(100, discount);
  if (vat === null && discount === null && profit === null) return null;
  return { vat, discount, profit };
}

// Tek kalemi günceller. Dönüş: 'priced' | 'costOnly' | 'noCost' | 'restored'
function applyFisWsPricingToItem(item, cfg) {
  const BASE_KEYS = ['price', 'newPrice', 'updatePrices', 'vat', 'targetProfit'];

  if (!cfg) {
    if (!item.wsBase) return 'restored';
    // Oranlar boşaltıldı: kalemi fişteki ilk haline döndür
    item.cost = item.wsBase.cost;
    BASE_KEYS.forEach(k => { if (item.wsBase[k] !== undefined) item[k] = item.wsBase[k]; else delete item[k]; });
    delete item.listCost; delete item.wsDiscount; delete item.wsPriced; delete item.wsBase;
    item.total = fisRound(Math.max(0, item.qty * item.cost - (item.discount || 0)), 2);
    return 'restored';
  }

  if (!item.wsBase) {
    item.wsBase = { cost: Number(item.cost) || 0 };
    BASE_KEYS.forEach(k => { if (item[k] !== undefined && item[k] !== null) item.wsBase[k] = item[k]; });
  }
  const product = item.code ? productsData[item.code] : null;
  const listCost = item.wsBase.cost;
  const disc = cfg.discount || 0;
  const vat = cfg.vat || 0;
  let result = 'noCost';

  if (listCost > 0) {
    item.listCost = listCost;
    item.wsDiscount = disc;
    item.cost = fisRound(listCost * (1 - disc / 100), 4);
    result = 'costOnly';
  }

  if (cfg.vat !== null) {
    item.vat = vat;
    if (!item.isNew) item.updatePrices = true;
  }

  if (cfg.profit !== null) {
    // Fişte fiyat yoksa mevcut ürünün kayıtlı geliş fiyatı kullanılır
    const costForPrice = listCost > 0 ? item.cost : Number(product?.costPrice || 0);
    if (costForPrice > 0) {
      const sale = fisRound(costForPrice * (1 + vat / 100) * (1 + cfg.profit / 100), 2);
      item.price = sale;
      item.targetProfit = cfg.profit;
      item.vat = vat;
      if (!item.isNew) { item.newPrice = sale; item.updatePrices = true; } // justCreated (stoğa hemen açılmış) ürünler de dahil
      item.wsPriced = true;
      result = 'priced';
    } else if (result !== 'costOnly') {
      result = 'noCost';
    }
  }

  item.total = fisRound(Math.max(0, item.qty * item.cost - (item.discount || 0)), 2);
  return result;
}

// Paneldeki değerleri fişteki tüm kalemlere uygular ve listeyi yeniden çizer.
function applyFisWholesalerPricing() {
  const cfg = readFisWsPricing();
  const statusEl = document.getElementById('fis-ws-status');
  const counts = { priced: 0, costOnly: 0, noCost: 0, restored: 0 };
  let discountSum = 0;

  goodsReceiptCart.forEach(item => {
    const r = applyFisWsPricingToItem(item, cfg);
    counts[r] = (counts[r] || 0) + 1;
    if (cfg && item.listCost) discountSum += item.qty * (item.listCost - item.cost);
  });

  renderGoodsReceiptCart();

  if (!statusEl) return;
  if (!cfg) {
    statusEl.style.color = '#475569';
    statusEl.textContent = goodsReceiptCart.length
      ? 'Oran girilmedi — fiyatlar fişteki haliyle duruyor.'
      : 'Oranları girin; fişe eklenen tüm kalemlere otomatik uygulanır.';
    return;
  }
  if (goodsReceiptCart.length === 0) {
    statusEl.style.color = '#047857';
    statusEl.textContent = '✅ Oranlar hazır. Fiş okutulunca / malzeme eklenince otomatik uygulanacak.';
    return;
  }
  const parts = [];
  if (cfg.discount) parts.push(`geliş fiyatından %${cfg.discount} iskonto (toplam −₺${formatMoney(discountSum)})`);
  if (cfg.profit !== null) parts.push(`satış = geliş + KDV %${cfg.vat || 0} + kâr %${cfg.profit}`);
  else if (cfg.vat !== null) parts.push(`KDV %${cfg.vat} kaydedilecek (satış fiyatı için Kâr % girin)`);
  const updated = counts.priced + counts.costOnly;
  let msg = `✅ ${updated} kalem güncellendi` + (parts.length ? ': ' + parts.join('; ') + '.' : '.');
  if (counts.noCost) msg += ` ⚠️ ${counts.noCost} kalemde fiyat olmadığı için hesaplanamadı (✏️ Düzenle ile geliş fiyatı girin).`;
  statusEl.style.color = counts.noCost ? '#B45309' : '#047857';
  statusEl.textContent = msg;
}

// Toptancı seçilince: panel açılır, o toptancı için kayıtlı oranlar varsa otomatik dolar, fişe uygulanır.
function onFisWholesalerChange() {
  const sel = document.getElementById('fis-wholesaler');
  const key = sel ? sel.value : '';
  const w = key ? wholesalersData[key] : null;
  const panel = document.getElementById('fis-ws-pricing-box');
  if (panel) panel.style.display = w ? 'block' : 'none';
  const nameEl = document.getElementById('fis-ws-name');
  if (nameEl) nameEl.textContent = w ? w.name : '';

  const saved = (w && w.fisPricing) || {};
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = (v === undefined || v === null) ? '' : v; };
  setVal('fis-ws-vat', saved.vat);
  setVal('fis-ws-discount', saved.discount);
  setVal('fis-ws-profit', saved.profit);
  const rem = document.getElementById('fis-ws-remember'); if (rem) rem.checked = true;

  applyFisWholesalerPricing();
  updateFisSlipSummary();
}

function renderGoodsReceiptCart() {
  const container = document.getElementById('fis-container');
  const tbody = document.getElementById('fis-items');
  if(!container || !tbody) return;

  if(goodsReceiptCart.length === 0) { container.style.display = 'none'; return; }

  container.style.display = 'block';
  let grandTotal = 0;
  const __fisParts = [];

  goodsReceiptCart.forEach((item, index) => {
    grandTotal += item.total;
    const tickIcon = item.isNew
      ? '<span title="Stokta kayıtlı bulunamadı, YENİ ürün olarak eklenecek" style="color:#2563EB;">🔵</span>'
      : '<span title="Mevcut stoktaki bir ürünle eşleşti, stok bunun üzerine eklenecek" style="color:#DC2626;">🔴</span>';
    const overrideLink = (!item.isNew && item.matched)
      ? ` <a href="javascript:void(0)" onclick="markFisItemAsNew(${index})" style="font-size:10px; color:var(--rust); text-decoration:underline;">yanlış eşleşme mi? yeni ürün yap</a>`
      : (item.isNew && item.aiOriginalName)
        ? ` <a href="javascript:void(0)" onclick="editFisItem(${index})" style="font-size:10px; color:var(--info); text-decoration:underline;">aslında kayıtlı mı? elle eşleştir</a>`
        : '';
    const isBeingEdited = (fisEditingIndex === index);
    const rowStyle = isBeingEdited
      ? 'border-bottom:1px dashed var(--steel-line); background:#FEF3C7;'
      : 'border-bottom:1px dashed var(--steel-line);';
    const editBtnLabel = isBeingEdited ? '✏️ Düzenleniyor…' : '✏️ Düzenle';
    __fisParts.push(`
      <tr style="${rowStyle}">
        <td style="padding:10px 0; line-height:1.3;">
          <div style="display:flex; gap:10px; align-items:flex-start;">
          ${(!item.isNew && item.code) ? prodThumbHtml(item.code, 56) : ''}
          <div style="min-width:0;">
          ${tickIcon} <strong>${item.name}</strong>${item.isNew ? ' <span style="color:var(--info); font-size:10px;">(YENİ ÜRÜN' + (item.category ? ' — ' + item.category : '') + ')</span>' : ''}${item.justCreated ? ' <span style="color:var(--success); font-size:10px;">(✅ STOĞA DÜŞTÜ)</span>' : ''}${isBeingEdited ? ' <span style="color:#B45309; font-size:10px; font-weight:700;">(DÜZENLENİYOR)</span>' : ''}${overrideLink}<br>
          <small style="color:var(--steel); font-family:'IBM Plex Mono';">${item.code ? ((item.isNew || item.justCreated) ? 'Kod: ' + item.code : item.code) : 'Kod otomatik atanacak'}</small>
          ${typeof priceCmpCartBadge === 'function' ? priceCmpCartBadge(item) : ''}
          ${(item.price || item.newPrice) ? `<br><small style="color:var(--steel);">Satış Fiyatı: ₺${formatMoney(item.price || item.newPrice)}${item.vat !== undefined ? ' (KDV %' + item.vat + ')' : ''}${item.targetProfit !== undefined && item.targetProfit !== null ? ' · Kâr %' + item.targetProfit : ''}</small>` : ''}
          ${(!item.isNew && item.matched && item.aiOriginalName && item.aiOriginalName !== item.name) ? `<br><small style="color:var(--steel);">Fişte yazan: "${item.aiOriginalName}"</small>` : ''}
          ${fisSimilarForItem(item).map(sm => `<div style="margin-top:6px; display:flex; align-items:center; gap:8px; font-size:11px; color:var(--rust);">${prodThumbHtml(sm.product.code, 44)}<span>⚠️ Stokta benzer kayıtlı ürün var: <b>${sm.product.name}</b> <small>(stok: ${sm.product.qty ?? 0} ${sm.product.unit || 'Adet'})</small><br><span style="color:var(--steel);">Aynı ürünse ✏️ Düzenle ile eşleştirin.</span></span></div>`).join('')}
          </div>
          </div>
        </td>
        <td>₺${formatMoney(item.cost)}${(item.listCost && Math.abs(item.listCost - item.cost) > 0.00001) ? `<br><small style="color:var(--steel); text-decoration:line-through;">₺${formatMoney(item.listCost)}</small> <small style="color:var(--success); font-weight:700;">-%${item.wsDiscount}</small>` : ''}</td>
        <td style="font-weight:bold;">${item.qty} ${item.unit}</td>
        <td style="font-weight:bold; color:var(--rust);">₺${formatMoney(item.total)}${item.discount ? `<br><small style="color:var(--success); font-weight:normal;">-₺${formatMoney(item.discount)} iskonto</small>` : ''}</td>
        <td style="display:flex; gap:4px; flex-wrap:wrap;">
          <button class="btn btn-info btn-sm" style="width:auto;" onclick="editFisItem(${index})">${editBtnLabel}</button>
          <button class="btn btn-dark btn-sm" style="width:auto;" onclick="removeFromGoodsReceipt(${index})">Çıkar</button>
        </td>
      </tr>
    `);
  });
  tbody.innerHTML = __fisParts.join('');
  hydrateFisThumbs(tbody);

  document.getElementById('fis-total').textContent = "₺" + formatMoney(grandTotal);
  updateFisSlipSummary();
}

// "2.115,00" / "2,115.00" / 2115 / "38.714" -> sayı. Okunamazsa null.
function parseTrNumber(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  let t = String(v).replace(/[^0-9.,\-]/g, '');
  if (!t) return null;
  const lastDot = t.lastIndexOf('.'), lastComma = t.lastIndexOf(',');
  if (lastDot > -1 && lastComma > -1) {
    if (lastComma > lastDot) t = t.replace(/\./g, '').replace(',', '.');
    else t = t.replace(/,/g, '');
  } else if (lastComma > -1) {
    t = /,\d{1,2}$/.test(t) ? t.replace(',', '.') : t.replace(/,/g, '');
  } else if (lastDot > -1) {
    if (!/\.\d{1,2}$/.test(t)) t = t.replace(/\./g, '');
  }
  const n = parseFloat(t);
  return isNaN(n) ? null : n;
}

// Fiş altındaki cari hesap kutusunu (eski bakiye + yeni mallar = yeni borç) günceller
function updateFisSlipSummary() {
  const box = document.getElementById('fis-slip-summary');
  if (!box) return;
  const items = goodsReceiptCart.reduce((a, i) => a + (Number(i.total) || 0), 0);
  // Fişteki (iskontosuz) liste tutarı: kâğıttaki rakamlarla kıyaslamak için
  const itemsListed = goodsReceiptCart.reduce((a, i) => a + (i.listCost ? Math.max(0, i.qty * i.listCost - (i.discount || 0)) : (Number(i.total) || 0)), 0);
  const wsDiscountAmt = Math.max(0, itemsListed - items);
  const prev = parseTrNumber(document.getElementById('fis-prev-balance')?.value);
  const slipGrand = parseTrNumber(document.getElementById('fis-slip-grand')?.value);
  const sync = !!document.getElementById('fis-sync-balance')?.checked;
  const addDebt = !!document.getElementById('fis-add-debt')?.checked;
  const wKey = document.getElementById('fis-wholesaler')?.value;
  const w = wKey ? wholesalersData[wKey] : null;
  const sysDebt = w ? -(Number(w.balance) || 0) : null;
  const m = (x) => '₺' + formatMoney(x);
  const rows = [];

  if (prev !== null && sync) {
    rows.push(`<div>Eski bakiye (fişte): <b>${m(prev)}</b></div>`);
    rows.push(`<div>+ Bu fişteki mallar: <b>${m(items)}</b></div>`);
    rows.push(`<div>= Yeni borç olacak: <b style="color:var(--rust); font-size:16px;">${m(prev + items)}</b></div>`);
  } else if (w) {
    rows.push(`<div>Sistemdeki mevcut borç: <b>${m(sysDebt)}</b></div>`);
    rows.push(`<div>+ Bu fişteki mallar: <b>${m(items)}</b></div>`);
    rows.push(`<div>= Yeni borç olacak: <b style="color:var(--rust); font-size:16px;">${m(sysDebt + items)}</b></div>`);
  } else {
    rows.push(`<div>Bu fişteki mallar: <b>${m(items)}</b> <span style="color:var(--steel);">(toptancı seçilince yeni borç hesaplanır)</span></div>`);
  }

  const warn = (t) => rows.push(`<div style="color:#B45309; font-weight:700; font-family:inherit;">⚠️ ${t}</div>`);
  const info = (t) => rows.push(`<div style="color:#1D4ED8; font-family:inherit;">ℹ️ ${t}</div>`);

  if (wsDiscountAmt > 0.005) {
    info(`Toptancı iskontosu uygulandı: fiş tutarı ${m(itemsListed)} − iskonto ${m(wsDiscountAmt)} = ${m(items)} (borca bu net tutar işlenir).`);
  }
  if (fisSlipInfo && fisSlipInfo.subtotal !== null && Math.abs(fisSlipInfo.subtotal - itemsListed) > 0.5) {
    warn(`Fişteki mal ara toplamı ${m(fisSlipInfo.subtotal)}, kalemlerin fiş tutarı ${m(itemsListed)}. Okuma hatası olabilir; miktar/fiyatları kontrol edin.`);
  }
  if (slipGrand !== null && prev !== null) {
    if (Math.abs(slipGrand - (prev + itemsListed)) > 0.5) warn(`Fişteki genel toplam ${m(slipGrand)}, hesaplanan ${m(prev + itemsListed)}. Rakamlardan biri yanlış okunmuş olabilir.`);
    else rows.push(`<div style="color:#15803D; font-family:inherit;">✅ Fişteki genel toplamla (${m(slipGrand)}) uyuşuyor.</div>`);
  }
  if (w && prev !== null && Math.abs(sysDebt - prev) > 0.5) {
    if (sync) info(`Sistemde bu toptancının borcu ${m(sysDebt)}, fişte eski bakiye ${m(prev)}. Onaylayınca sistem fişteki rakama eşitlenir (fark ${m(prev - sysDebt)}) ve hesap ekstresine düzeltme kaydı düşülür.`);
    else warn(`Sistemdeki borç (${m(sysDebt)}) ile fişteki eski bakiye (${m(prev)}) farklı. Eşitleme kapalı: yalnızca bu fişin tutarı mevcut sistem borcuna eklenecek.`);
  }
  if (!addDebt) info('"Tutarı toptancı cari hesabına borç olarak işle" kutusu kapalı: bakiye değişmeyecek.');
  box.innerHTML = rows.join('');
}

// ---------- GERİ ALMA (UNDO) ----------
// Kalem listesinde yapılan her değişiklikten önce listenin kopyası saklanır.
function pushFisUndo(label) {
  const now = Date.now();
  const top = fisUndoStack[fisUndoStack.length - 1];
  fisUndoStack.push({ label, t: now, cart: JSON.parse(JSON.stringify(goodsReceiptCart)) });
  if (fisUndoStack.length > 30) fisUndoStack.shift();
  updateFisUndoBar();
}

function updateFisUndoBar() {
  const bar = document.getElementById('fis-undo-bar');
  if (!bar) return;
  const top = fisUndoStack[fisUndoStack.length - 1];
  bar.style.display = top ? 'flex' : 'none';
  const info = document.getElementById('fis-undo-info');
  if (info && top) info.textContent = 'Son işlem: ' + top.label + (fisUndoStack.length > 1 ? ' · geri alınabilir işlem: ' + fisUndoStack.length : '');
}

function fisUndo() {
  const snap = fisUndoStack.pop();
  if (!snap) return;
  // Bu fişte stoğa hemen kaydedilmiş ürünler geri alınan listeden çıkıyorsa kullanıcıyı bilgilendir
  const keep = new Set(snap.cart.map(i => i.code).filter(Boolean));
  const orphans = goodsReceiptCart.filter(i => i.justCreated && i.code && !keep.has(i.code)).length;
  goodsReceiptCart = snap.cart;
  cancelFisEdit(); // düzenleme modunu kapatır, formu temizler ve listeyi yeniden çizer
  applyFisWholesalerPricing(); // geri alınan kalemleri paneldeki güncel oranlarla eşitle
  updateFisUndoBar();
  showToast('↩️ Geri alındı: ' + snap.label + (orphans ? ` (Not: ${orphans} ürün stokta 0 adetlik kayıt olarak kaldı)` : ''));
}

function markFisItemAsNew(index) {
  const item = goodsReceiptCart[index];
  if (!item) return;
  pushFisUndo('Yeni ürün olarak işaretleme (' + item.name + ')');
  item.code = null;
  item.isNew = true;
  item.matched = false;
  item.category = item.category || 'Diğer';
  item.price = item.price || 0;
  renderGoodsReceiptCart();
  showToast('Bu kalem "Yeni Ürün" olarak işaretlendi. Fişi tamamlamadan önce ✏️ Düzenle ile fiyat/kategori bilgisini girin.');
}

function removeFromGoodsReceipt(index) {
  if (goodsReceiptCart[index]) pushFisUndo('Kalem silme (' + goodsReceiptCart[index].name + ')');
  goodsReceiptCart.splice(index, 1);

  // Silinen kalem şu an düzenlenen kalemse, düzenleme modunu iptal et.
  if (fisEditingIndex === index) {
    cancelFisEdit();
    return; // cancelFisEdit() zaten renderGoodsReceiptCart() çağırıyor
  } else if (fisEditingIndex !== null && index < fisEditingIndex) {
    // Aradan bir kalem silindiği için düzenlenen kalemin index'i bir azaldı.
    fisEditingIndex -= 1;
  }

  renderGoodsReceiptCart();
}

function editFisItem(index) {
  const item = goodsReceiptCart[index];
  if (!item) return;

  // ÖNEMLİ: Kalemi burada listeden SİLMİYORUZ. Sadece "düzenleme modu"na alıyoruz.
  // Böylece kullanıcı formu doldururken vazgeçip başka bir kalemi düzenlemeye
  // basarsa veya sayfadan ayrılırsa, ilk kalem fişten kaybolmuyor.
  fisEditingIndex = index;

  document.getElementById('fis-product').value = item.isNew ? item.name : `${item.code} - ${item.name}`;
  document.getElementById('fis-qty').value = item.qty;
  document.getElementById('fis-cost').value = item.wsBase ? item.wsBase.cost : item.cost; // fişteki liste fiyatı
  document.getElementById('fis-discount').value = item.discount || '';

  checkFisProductMatch();

  if (item.isNew) {
    const __b = item.wsBase || {};
    document.getElementById('fis-price').value = (item.wsBase ? __b.price : item.price) || '';
    document.getElementById('fis-unit').value = item.unit || 'Adet';
    document.getElementById('fis-category').value = item.category || 'Diğer';
    document.getElementById('fis-brand').value = item.brand || '';
    document.getElementById('fis-vat').value = (item.wsBase ? __b.vat : item.vat) || '';
    document.getElementById('fis-profit').value = (item.wsBase ? __b.targetProfit : item.targetProfit) || '';
    updateFisProfit();
    updateCostCalc('fis', 'fis-cost');
    setFisPendingBarcode(item.code || '');
  }

  const banner = document.getElementById('fis-edit-banner');
  if (banner) banner.style.display = 'flex';
  const addBtn = document.getElementById('fis-add-btn');
  if (addBtn) addBtn.textContent = '💾 Düzenlemeyi Kaydet';

  renderGoodsReceiptCart(); // düzenlenen satırı vurgulamak için yeniden çiz

  document.getElementById('fis-product').scrollIntoView({ behavior: 'smooth', block: 'center' });
  document.getElementById('fis-product').focus();
  showToast("Malzeme düzenlemeniz için forma yüklendi. Değişiklik yapıp '💾 Düzenlemeyi Kaydet' butonuna basın — kalem siz kaydedene kadar fişte kalmaya devam edecek.");
}

function cancelFisEdit() {
  fisEditingIndex = null;
  const banner = document.getElementById('fis-edit-banner');
  if (banner) banner.style.display = 'none';
  const addBtn = document.getElementById('fis-add-btn');
  if (addBtn) addBtn.textContent = '+ Fişe Malzeme Ekle';

  document.getElementById('fis-product').value = '';
  document.getElementById('fis-qty').value = '1';
  document.getElementById('fis-cost').value = '';
  document.getElementById('fis-discount').value = '';
  document.getElementById('fis-price').value = '';
  document.getElementById('fis-unit').value = 'Adet';
  document.getElementById('fis-category').value = 'Diğer';
  document.getElementById('fis-vat').value = '';
  document.getElementById('fis-profit').value = '';
  const spEl = document.getElementById('fis-suggested-price');
  if (spEl) { spEl.value = ''; spEl.dataset.value = ''; }
  document.getElementById('fis-new-fields').style.display = 'none';
  document.getElementById('fis-price-fields').style.display = 'none';
  document.getElementById('fis-existing-update-check-wrap').style.display = 'none';
  document.getElementById('fis-duplicate-warning').innerHTML = '';
  document.getElementById('fis-duplicate-warning').style.display = 'none';
  document.getElementById('fis-barcode-lookup').value = '';
  document.getElementById('fis-barcode-lookup-status').innerHTML = '';
  document.getElementById('fis-barcode-pending-code').value = '';
  document.getElementById('fis-new-barcode').value = '';

  renderGoodsReceiptCart();
}

// Fişin borcunu toptancı bakiyesine ve ekstresine işler. Hata olursa fırlatır (artık sessiz kalmaz).
function postReceiptDebtToWholesaler(p) {
  return new Promise((resolve, reject) => {
    let seenCur = 0, syncDiff = 0;
    dbWholesalers.child(p.wKey).child('balance').transaction(cur => {
      seenCur = Number(cur || 0);
      let base = seenCur;
      syncDiff = 0;
      if (p.syncBalance) { base = -p.slipPrev; syncDiff = base - seenCur; }   // sistem borcunu fişteki eski bakiyeye eşitle
      return Math.round((base - p.grandTotal) * 100) / 100;                    // + bu fişin mallarını borç olarak ekle
    }, async (err2, committed) => {
      if (err2) return reject(new Error('Bakiye güncellenemedi: ' + (err2.message || err2)));
      if (!committed) return reject(new Error('Bakiye güncellemesi onaylanmadı (bağlantı/yetki sorunu olabilir).'));
      const tDate = new Date().toLocaleString('tr-TR');
      try {
        if (p.syncBalance && Math.abs(syncDiff) > 0.005) {
          await dbWholesalers.child(p.wKey).child('transactions').push({
            desc: `Fiş eski bakiye mutabakatı (sistem ₺${formatMoney(-seenCur)} → fiş ₺${formatMoney(p.slipPrev)})`,
            amount: Math.abs(syncDiff),
            type: syncDiff < 0 ? 'borc' : 'odeme',
            date: tDate
          });
        }
        if (p.grandTotal > 0) {
          await dbWholesalers.child(p.wKey).child('transactions').push({
            desc: 'Malzeme Fişi: ' + (p.fisNo || p.receiptId),
            amount: p.grandTotal,
            type: 'borc',
            date: tDate
          });
        }
        resolve();
      } catch (e) {
        reject(new Error('Bakiye güncellendi ama ekstre satırı yazılamadı: ' + ((e && e.message) || e)));
      }
    });
  });
}

async function completeGoodsReceipt() {
  try {
    await completeGoodsReceiptCore();
  } catch (err) {
    console.error(err);
    alert("Fiş kaydedilirken hata oluştu: " + (err && err.message ? err.message : err));
  }
}

async function completeGoodsReceiptCore() {
  if(currentRole !== 'admin') return;
  // Bir kalem düzenleme modundaysa ve "💾 Düzenlemeyi Kaydet"e basılmadıysa değişiklikler kaybolmasın
  if (fisEditingIndex !== null) {
    if (!confirm("Düzenlemekte olduğunuz kalem henüz kaydedilmedi.\n\nTamam: düzenlemeyi kaydet ve fişe devam et\nİptal: işlemi durdur")) return;
    await addToGoodsReceiptCore();
    if (fisEditingIndex !== null) return; // kaydedilemediyse durdur
  }
  if(goodsReceiptCart.length === 0) return;

  const wKey = document.getElementById('fis-wholesaler').value;
  if(!wKey || !wholesalersData[wKey]) { alert("Lütfen fişin ait olduğu toptancıyı seçin."); return; }
  const wholesaler = wholesalersData[wKey];

  const noBarcodeNew = goodsReceiptCart.filter(i => i.isNew && !i.code);
  if (noBarcodeNew.length) {
    const names = noBarcodeNew.slice(0, 8).map(i => '• ' + i.name).join('\n') + (noBarcodeNew.length > 8 ? '\n… ve ' + (noBarcodeNew.length - 8) + ' kalem daha' : '');
    if (!confirm(`⚠️ ${noBarcodeNew.length} YENİ ürünün barkodu girilmemiş; sistem bunlara otomatik "RYH-" kodu atayacak:\n\n${names}\n\nBarkod girmek için İptal'e basıp kalemde ✏️ Düzenle → "Barkod Tanımla" alanını kullanın.\n\nBarkodsuz haliyle kaydedilsin mi?`)) return;
  }

  const fisNo = document.getElementById('fis-no').value.trim();
  const note = document.getElementById('fis-note').value.trim();
  const addDebt = document.getElementById('fis-add-debt').checked;

  // Fişteki eski bakiye (varsa) ve eşitleme tercihi
  const slipPrev = parseTrNumber(document.getElementById('fis-prev-balance')?.value);
  const slipGrandVal = parseTrNumber(document.getElementById('fis-slip-grand')?.value);
  const syncBalance = addDebt && slipPrev !== null && !!document.getElementById('fis-sync-balance')?.checked;
  if (syncBalance) {
    const sysDebtNow = -(Number(wholesaler.balance) || 0);
    const itemsSum = goodsReceiptCart.reduce((a, i) => a + (Number(i.total) || 0), 0);
    if (Math.abs(sysDebtNow - slipPrev) > 0.005) {
      if (!confirm(`${wholesaler.name} için sistemde kayıtlı borç: ₺${formatMoney(sysDebtNow)}\nFişteki eski bakiye: ₺${formatMoney(slipPrev)}\n\nSistem borcu fişteki rakama eşitlenip bu fişin ₺${formatMoney(itemsSum)} tutarı eklenecek.\nYeni borç: ₺${formatMoney(slipPrev + itemsSum)}\n\nOnaylıyor musunuz?`)) return;
    }
  }

  const wsCfgForSave = readFisWsPricing();
  const wsRemember = !!document.getElementById('fis-ws-remember')?.checked;
  const dateStr = new Date().toISOString().slice(0, 10);
  const timeStr = new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  const receiptId = "FIS-" + new Date().getTime();

  let grandTotal = 0;
  goodsReceiptCart.forEach(i => grandTotal += i.total);

  if (addDebt && !(grandTotal > 0) && !syncBalance) {
    if (!confirm("Bu fişin mal toplamı ₺0 görünüyor (alış fiyatları girilmemiş olabilir).\n\nBu durumda toptancı ekstresine HİÇBİR borç satırı yazılmaz.\n\nYine de devam edilsin mi? (İptal: fişe dönüp fiyatları kontrol edin)")) return;
  }

  const usedCodes = new Set();
  const finalItems = [];

  try {
    for(const item of goodsReceiptCart) {
      if(item.isNew) {
        let code = item.code;

        if(code) {
          if(productsData[code] || usedCodes.has(code)) {
            alert(`HATA: '${code}' barkodu zaten sistemde kayıtlı bir üründe kullanılıyor! Lütfen "${item.name}" kalemini fişten çıkarıp barkodu tekrar arayın.`);
            return;
          }
        } else {
          do {
            code = "RYH-" + Math.floor(100000 + Math.random() * 900000);
          } while (productsData[code] || usedCodes.has(code));
        }
        usedCodes.add(code);

        await db.child(code).set({
          name: item.name, qty: 0, price: item.price || 0, unit: item.unit,
          category: item.category || 'Diğer', brand: item.brand || null, costPrice: item.cost || 0, vat: item.vat || 0,
          targetProfit: item.targetProfit || null, code, lastPriceUpdate: new Date().toISOString(),
          barcode: code.startsWith('RYH-') ? null : code,
          lastUpdatedBy: 'Malzeme Fişi (' + wholesaler.name + ')'
        });
        if(!code.startsWith('RYH-')) {
          dbBarcodeCache.child(code).set({ name: item.name, source: 'manuel', savedAt: new Date().toISOString() });
        }
        productsData[code] = { code, name: item.name, qty: 0, unit: item.unit, brand: item.brand || null };
        finalItems.push(Object.assign({}, item, { code }));
      } else {
        finalItems.push(item);
      }
    }
  } catch(err) {
    alert("Yeni malzeme(ler) sisteme kaydedilirken hata oluştu: " + (err.message || err));
    return;
  }

  finalItems.forEach(item => {
    db.child(item.code).child('qty').transaction((currentQty) => {
      return Number(currentQty || 0) + Number(item.qty);
    }, (error, committed) => {
      if(error) { console.error(error); return; }
      if(committed) {
        logMovement(item.code, item.name, item.qty, 'TOPTANCI MAL GİRİŞİ: ' + wholesaler.name);
      }
    });
    if(item.cost && item.cost > 0) {
      db.child(item.code).child('costPrice').set(item.cost);
    }

    // Sadece zaten stokta kayıtlı olan (bu fişte yeni oluşturulmamış) ürünler için,
    // ve admin/çalışan bunu açıkça onayladıysa (fis-update-existing-price kutucuğu),
    // yeni KDV/kâr oranını ve hesaplanan satış fiyatını da stoğa işle.
    if((!item.isNew && !item.justCreated && item.updatePrices) || (item.justCreated && (item.wsPriced || item.updatePrices))) {
      const priceUpdates = {
        lastPriceUpdate: new Date().toISOString(),
        lastUpdatedBy: (getActorLabel()) + ' (Malzeme Fişi: ' + wholesaler.name + ')'
      };
      let hasChange = false;
      if(item.vat !== undefined) { priceUpdates.vat = item.vat; hasChange = true; }
      if(item.targetProfit !== undefined) { priceUpdates.targetProfit = item.targetProfit; hasChange = true; }
      if(item.newPrice !== undefined) { priceUpdates.price = item.newPrice; hasChange = true; }
      if(item.brand !== undefined) { priceUpdates.brand = item.brand; hasChange = true; }
      if(hasChange) {
        db.child(item.code).update(priceUpdates);
      }
    }
  });

  const receiptData = {
    wholesalerKey: wKey,
    wholesalerName: wholesaler.name,
    fisNo: fisNo || null,
    note: note || null,
    date: dateStr,
    time: timeStr,
    items: finalItems.map(it => { const c = JSON.parse(JSON.stringify(it)); delete c.wsBase; return c; }),
    total: grandTotal,
    pricing: wsCfgForSave ? { vat: wsCfgForSave.vat, discount: wsCfgForSave.discount, profit: wsCfgForSave.profit } : null,
    addedToDebt: addDebt,
    previousBalanceOnSlip: slipPrev !== null ? slipPrev : null,
    slipGrandTotal: slipGrandVal !== null ? slipGrandVal : null,
    processedBy: getActorLabel() // hangi cihazdan/kim tarafından girildiği
  };

  dbGoodsReceipts.child(dateStr).child(receiptId).set(receiptData, (err) => {
    if(!err) {
      if (wsCfgForSave && wsRemember) {
        dbWholesalers.child(wKey).child('fisPricing').set({
          vat: wsCfgForSave.vat, discount: wsCfgForSave.discount, profit: wsCfgForSave.profit,
          updatedAt: new Date().toISOString()
        });
      }
      if(addDebt && (grandTotal > 0 || syncBalance)) {
        postReceiptDebtToWholesaler({ wKey, receiptId, fisNo, grandTotal, syncBalance, slipPrev })
          .catch(e => {
            console.error(e);
            alert("⚠️ Fiş ve stok kaydedildi ama toptancı ekstresine/borcuna işlenirken sorun oldu:\n" + ((e && e.message) || e) +
                  "\n\nToptancılar > Ekstre ekranındaki \"🛠 Eksik fişleri ekstreye işle\" düğmesiyle tamamlayabilirsiniz.");
          });
      }
      dbNotifications.push({
        text: `Malzeme Fişi: ${wholesaler.name} firmasından ${finalItems.length} kalem malzeme girişi yapıldı (₺${formatMoney(grandTotal)}).`,
        time: new Date().toLocaleTimeString('tr-TR', {hour:'2-digit', minute:'2-digit'}),
        by: getActorLabel() // hangi cihazdan/kim tarafından girildiği
      });

      goodsReceiptCart = [];
      fisUndoStack = [];
      updateFisUndoBar();
      fisEditingIndex = null;
      const editBanner = document.getElementById('fis-edit-banner');
      if (editBanner) editBanner.style.display = 'none';
      const fisAddBtn = document.getElementById('fis-add-btn');
      if (fisAddBtn) fisAddBtn.textContent = '+ Fişe Malzeme Ekle';
      renderGoodsReceiptCart();
      document.getElementById('fis-wholesaler').value = '';
      onFisWholesalerChange(); // paneli kapat ve oranları temizle
      document.getElementById('fis-no').value = '';
      document.getElementById('fis-note').value = '';
      fisSlipInfo = null;
      const prevBalEl = document.getElementById('fis-prev-balance'); if (prevBalEl) prevBalEl.value = '';
      const slipGrandEl = document.getElementById('fis-slip-grand'); if (slipGrandEl) slipGrandEl.value = '';
      const syncEl = document.getElementById('fis-sync-balance'); if (syncEl) syncEl.checked = true;
      showToast("Malzeme fişi başarıyla işlendi, stok güncellendi!");
    } else {
      alert("Fiş kaydedilemedi: " + err.message);
    }
  });
}

async function generateReceiptExcel(receipt, receiptId, dateStr) {
  const dataRow = [["Sıra", "Ürün Kodu", "Malzeme Adı", "Birim Alış Fiyatı", "Miktar", "Toplam"]];
  (receipt.items || []).forEach((item, idx) => {
    dataRow.push([idx+1, item.code, item.name, item.cost, item.qty, item.total]);
  });
  dataRow.push(["", "", "", "", "GENEL TOPLAM:", receipt.total]);
  dataRow.push(["", "", "", "", "", ""]);
  dataRow.push(["Toptancı:", receipt.wholesalerName, "", "İrsaliye No:", receipt.fisNo || '-', ""]);

  const ws = XLSX.utils.aoa_to_sheet(dataRow);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Malzeme Fisi");

  await saveExcelFile(wb, `Reyhani_Malzeme_Fisi_${dateStr}_${receiptId}.xlsx`);
}

async function downloadReceiptById(receiptId) {
  if(currentRole !== 'admin') return;
  const target = globalPastReceipts[receiptId];
  if(target) {
    await generateReceiptExcel(target.receiptData, receiptId, target.date);
  } else {
    alert("Bu fişin detayları bulunamadı.");
  }
}

// ============================================================
// KAYDEDİLMİŞ MALZEME FİŞİNİ SONRADAN DÜZENLEME
// (eksik/hatalı eklenen kalemler için — fiş kapandıktan sonra da
// miktar/fiyat düzeltme, kalem ekleme/çıkarma, hatta o gün eklenmesi
// unutulmuş TAMAMEN YENİ bir ürünü tanımlayıp fişe işleme imkanı)
// ============================================================
let receiptEditItems = [];
let receiptEditTarget = null;
let reEditingIndex = null; // null = yeni kalem ekleme modu; sayı ise o index'teki kalem düzenleniyor demektir
let _reAddMatchDebounce = null;

function openReceiptEditModal(receiptId) {
  if(currentRole !== 'admin') return;
  const target = globalPastReceipts[receiptId];
  if(!target) { alert("Bu fişin detayları bulunamadı."); return; }

  receiptEditTarget = { receiptId, date: target.date, original: target.receiptData };
  receiptEditItems = (target.receiptData.items || []).map(it => Object.assign({}, it));

  const header = document.getElementById('re-header');
  if(header) {
    header.textContent = `${target.receiptData.wholesalerName || 'Bilinmeyen Toptancı'} — ${target.date}${target.receiptData.fisNo ? ' (İrsaliye: ' + target.receiptData.fisNo + ')' : ''}`;
  }

  resetReceiptAddForm();
  populateReceiptEditProductList();
  renderReceiptEditItems();
  document.getElementById('receipt-edit-modal').style.display = 'flex';
}

function closeReceiptEditModal() {
  document.getElementById('receipt-edit-modal').style.display = 'none';
  receiptEditItems = [];
  receiptEditTarget = null;
  reEditingIndex = null;
}

// ============================================================
// MÜKERRER ÜRÜN BİRLEŞTİRME (aynı ürünün yanlışlıkla birden fazla
// barkotla/kayıtla oluşturulduğu durumları düzeltmek için — örn. aynı
// malzeme fişi AI'a birden fazla kez gönderilip her seferinde "yeni ürün"
// olarak kaydedilmişse)
// ============================================================
let mergeSelectedCodes = new Set();
let mergeCanonicalCode = null;

function normalizeProductNameForMerge(name) {
  return (name || '').toLocaleLowerCase('tr-TR').trim().replace(/\s+/g, ' ');
}

function openMergeProductsModal() {
  if(currentRole !== 'admin') { alert("Yetkiniz yok!"); return; }
  mergeSelectedCodes = new Set();
  mergeCanonicalCode = null;
  document.getElementById('merge-search').value = '';
  renderBulkMerge();
  renderMergeSuggestions();
  renderMergeProductList();
  renderMergeSummary();
  document.getElementById('merge-products-modal').style.display = 'flex';
}

function closeMergeProductsModal() {
  document.getElementById('merge-products-modal').style.display = 'none';
  mergeSelectedCodes = new Set();
  mergeCanonicalCode = null;
}

// Aynı isimdeki ürünleri otomatik grupla ve "muhtemel mükerrer" olarak öner.
function renderMergeSuggestions() {
  const box = document.getElementById('merge-suggestions-box');
  if(!box) return;
  const groups = {};
  Object.values(productsData).forEach(p => {
    const key = normalizeProductNameForMerge(p.name);
    if(!key) return;
    if(!groups[key]) groups[key] = [];
    groups[key].push(p);
  });
  const dupGroups = Object.values(groups).filter(g => g.length > 1);

  if(dupGroups.length === 0) {
    box.innerHTML = `<p style="font-size:12px; color:var(--steel);">Aynı isimle kayıtlı, otomatik tespit edilen mükerrer ürün grubu bulunamadı. Aşağıdaki arama kutusundan elle seçebilirsiniz.</p>`;
    return;
  }

  box.innerHTML = `<div style="font-size:11px; font-weight:600; text-transform:uppercase; color:var(--steel); margin-bottom:6px;">⚠️ Aynı isimle kayıtlı olası mükerrer gruplar (${dupGroups.length})</div>` +
    dupGroups.map(g => {
      const codes = g.map(p => p.code);
      const totalQty = g.reduce((s,p) => s + (Number(p.qty)||0), 0);
      return `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; background:#FFF7E0; border:1px solid #F5C542; border-radius:6px; padding:8px 10px; margin-bottom:6px; flex-wrap:wrap;">
          <div style="font-size:12px;"><strong>${g[0].name}</strong> — ${g.length} farklı kayıt, toplam ${totalQty} adet <br><small style="color:var(--steel); font-family:'IBM Plex Mono';">${codes.join(', ')}</small></div>
          <button type="button" class="btn btn-warning btn-sm" style="width:auto;" onclick='loadMergeGroup(${JSON.stringify(codes)})'>Bu Grubu Seç</button>
        </div>
      `;
    }).join('');
}

function loadMergeGroup(codes) {
  mergeSelectedCodes = new Set(codes.filter(c => productsData[c]));
  // Miktarı en çok olanı varsayılan "ana ürün" yap (genelde en çok işlem gören/asıl kayıt budur).
  let best = null;
  mergeSelectedCodes.forEach(c => {
    const p = productsData[c];
    if(!best || (Number(p.qty)||0) > (Number(productsData[best].qty)||0)) best = c;
  });
  mergeCanonicalCode = best;
  renderMergeProductList();
  renderMergeSummary();
}

function renderMergeProductList() {
  const listBox = document.getElementById('merge-product-list');
  if(!listBox) return;
  const term = (document.getElementById('merge-search').value || '').toLocaleLowerCase('tr-TR').trim();
  const all = Object.values(productsData)
    .filter(p => !term || productMatchesQuery(p, term))
    .sort((a,b) => a.name.localeCompare(b.name, 'tr-TR'));

  if(all.length === 0) {
    listBox.innerHTML = `<p style="font-size:12px; color:var(--steel); text-align:center; margin:10px 0;">Ürün bulunamadı.</p>`;
    return;
  }

  listBox.innerHTML = all.map(p => `
    <label style="display:flex; align-items:center; gap:8px; padding:5px 4px; cursor:pointer; ${mergeSelectedCodes.has(p.code) ? 'background:#FFF7E0;' : ''}">
      <input type="checkbox" ${mergeSelectedCodes.has(p.code) ? 'checked' : ''} onchange="toggleMergeCode('${p.code}')">
      <span style="flex:1; font-size:13px;">${p.name} <small style="color:var(--steel); font-family:'IBM Plex Mono';">(${p.code}, ${p.qty||0} ${p.unit||'Adet'}, ₺${formatMoney(p.price||0)})</small></span>
    </label>
  `).join('');
}

function toggleMergeCode(code) {
  if(mergeSelectedCodes.has(code)) {
    mergeSelectedCodes.delete(code);
    if(mergeCanonicalCode === code) mergeCanonicalCode = mergeSelectedCodes.size ? Array.from(mergeSelectedCodes)[0] : null;
  } else {
    mergeSelectedCodes.add(code);
    if(!mergeCanonicalCode) mergeCanonicalCode = code;
  }
  renderMergeSummary();
}

function setMergeCanonical(code) {
  mergeCanonicalCode = code;
  renderMergeSummary();
}

function renderMergeSummary() {
  const box = document.getElementById('merge-summary-box');
  const execBtn = document.getElementById('merge-execute-btn');
  if(!box) return;

  const selected = Array.from(mergeSelectedCodes).map(c => productsData[c]).filter(Boolean);
  if(selected.length < 2) {
    box.innerHTML = `<p style="font-size:12px; color:var(--steel);">Birleştirmek için en az 2 ürün seçin.</p>`;
    if(execBtn) execBtn.disabled = true;
    return;
  }

  const totalQty = selected.reduce((s,p) => s + (Number(p.qty)||0), 0);

  box.innerHTML = `
    <div style="border:1px solid var(--steel-line); border-radius:6px; padding:10px;">
      <div style="font-size:11px; font-weight:600; text-transform:uppercase; color:var(--steel); margin-bottom:8px;">Ana ürün olarak kalacak kayıt:</div>
      ${selected.map(p => `
        <label style="display:flex; align-items:center; gap:8px; padding:4px 0; cursor:pointer;">
          <input type="radio" name="merge-canonical" value="${p.code}" ${mergeCanonicalCode === p.code ? 'checked' : ''} onchange="setMergeCanonical('${p.code}')">
          <span style="font-size:13px;">${p.name} <small style="color:var(--steel); font-family:'IBM Plex Mono';">(${p.code}, ${p.qty||0} ${p.unit||'Adet'})</small></span>
        </label>
      `).join('')}
      <div style="margin-top:8px; padding-top:8px; border-top:1px solid var(--steel-line); font-size:13px;">
        Birleştirmeden sonra <strong>${totalQty} ${selected[0].unit || 'Adet'}</strong> olarak tek kayıtta toplanacak. Diğer ${selected.length - 1} kayıt silinecek ve geçmiş fiş kayıtlarındaki ürün kodları ana ürüne güncellenecek.
      </div>
    </div>
  `;
  if(execBtn) execBtn.disabled = !mergeCanonicalCode;
}

async function executeMergeProducts() {
  const selectedCodes = Array.from(mergeSelectedCodes);
  if(selectedCodes.length < 2 || !mergeCanonicalCode || !productsData[mergeCanonicalCode]) {
    alert("Lütfen en az 2 ürün ve bir ana ürün seçin.");
    return;
  }
  const duplicateCodes = selectedCodes.filter(c => c !== mergeCanonicalCode);
  const canonical = productsData[mergeCanonicalCode];
  const duplicates = duplicateCodes.map(c => productsData[c]).filter(Boolean);
  const addedQty = duplicates.reduce((s,p) => s + (Number(p.qty)||0), 0);
  const newTotalQty = (Number(canonical.qty)||0) + addedQty;

  if(!confirm(`"${canonical.name}" (${mergeCanonicalCode}) ana ürün olarak kalacak.\n\n${duplicates.map(p => `- ${p.name} (${p.code}, ${p.qty||0} ${p.unit||'Adet'})`).join('\n')}\n\nBu ${duplicates.length} kayıt silinecek, toplam miktar ${newTotalQty} ${canonical.unit||'Adet'} olacak ve geçmiş fiş kayıtlarında bu kodlar ana ürüne güncellenecek.\n\nBu işlem GERİ ALINAMAZ. Onaylıyor musunuz?`)) {
    return;
  }

  const execBtn = document.getElementById('merge-execute-btn');
  if(execBtn) { execBtn.disabled = true; execBtn.textContent = '⏳ Birleştiriliyor...'; }

  try {
    const dupSet = new Set(duplicateCodes);

    // 1) Geçmiş fiş kayıtlarında bu kodlara referans veren kalemleri ana ürüne güncelle.
    const receiptUpdates = [];
    Object.entries(globalPastReceipts).forEach(([receiptId, entry]) => {
      const rec = entry.receiptData;
      if(!rec || !Array.isArray(rec.items)) return;
      let changed = false;
      const newItems = rec.items.map(it => {
        if(it.code && dupSet.has(it.code)) {
          changed = true;
          return Object.assign({}, it, { code: mergeCanonicalCode, name: canonical.name });
        }
        return it;
      });
      if(changed) {
        receiptUpdates.push(
          dbGoodsReceipts.child(entry.date).child(receiptId).update({
            items: newItems,
            lastEditedAt: new Date().toISOString(),
            lastEditedBy: (getActorLabel()) + ' (Ürün Birleştirme)'
          })
        );
      }
    });
    await Promise.all(receiptUpdates);

    // 2) Ana üründe miktarı topla.
    await db.child(mergeCanonicalCode).update({
      qty: newTotalQty,
      lastPriceUpdate: new Date().toISOString(),
      lastUpdatedBy: (getActorLabel()) + ' (Ürün Birleştirme)'
    });
    productsData[mergeCanonicalCode].qty = newTotalQty;

    // 3) Mükerrer kayıtları sil.
    for(const code of duplicateCodes) {
      await db.child(code).remove();
      await dbProductImages.child(code).remove();
      await dbBarcodeCache.child(code).remove();
      delete productsData[code];
    }

    // 4) Denetim izi için stok hareketine not düş.
    if(addedQty !== 0) {
      logMovement(mergeCanonicalCode, canonical.name, addedQty, 'ÜRÜN BİRLEŞTİRME: ' + duplicateCodes.join(', ') + ' kodlarından taşındı');
    }

    showToast(`✅ Birleştirme tamamlandı: "${canonical.name}" artık tek kayıt (${mergeCanonicalCode}, ${newTotalQty} ${canonical.unit||'Adet'}). ${duplicateCodes.length} mükerrer kayıt silindi, ${receiptUpdates.length} geçmiş fiş kaydı güncellendi.`);
    closeMergeProductsModal();
    if(typeof renderGrid === 'function') renderGrid();
  } catch(err) {
    alert("Birleştirme sırasında bir hata oluştu: " + (err.message || err) + "\n\nBazı adımlar uygulanmış olabilir, lütfen stok listesini kontrol edin.");
  } finally {
    if(execBtn) { execBtn.disabled = false; execBtn.textContent = '🔗 Seçilenleri Birleştir'; }
  }
}

// ============================================================
// TOPLU MÜKERRER ÜRÜN BİRLEŞTİRME
// Aynı (veya yazım farkıyla aynı) isimli tüm grupları tek seferde, her grubun
// ana ürününü seçerek birleştirir. Tek tek birleştirmeye gerek kalmaz.
// ============================================================
let bulkMergeGroups = [];

// "AKFİX Silikon 280 ml" ile "Akfix silikon 280ml" aynı anahtar: büyük/küçük harf, Türkçe karakter,
// boşluk ve noktalama farkları yok sayılır (benzer isimleri tahmin etmez, sadece yazım farkı).
function looseNameKey(name) {
  return String(name || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/i̇/g, 'i')
    .replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u')
    .replace(/[^a-z0-9]+/g, '');
}

function buildBulkMergeGroups() {
  const loose = !!(document.getElementById('bulk-merge-loose') && document.getElementById('bulk-merge-loose').checked);
  const buckets = {};
  Object.values(productsData).forEach(p => {
    if (!p || !p.code) return;
    const key = loose ? looseNameKey(p.name) : normalizeProductNameForMerge(p.name);
    if (!key) return;
    if (!buckets[key]) buckets[key] = [];
    buckets[key].push(p);
  });
  bulkMergeGroups = Object.keys(buckets)
    .filter(k => buckets[k].length > 1)
    .map((k, i) => {
      const g = buckets[k];
      // Ana ürün: stok adedi en çok olan (eşitse ilk kayıt)
      const best = g.reduce((a, b) => ((Number(b.qty) || 0) > (Number(a.qty) || 0) ? b : a));
      const units = new Set(g.map(p => String(p.unit || 'Adet').toLocaleLowerCase('tr-TR')));
      const prices = g.map(p => Number(p.price) || 0).filter(x => x > 0);
      const spread = prices.length > 1 ? Math.max.apply(null, prices) / Math.min.apply(null, prices) : 1;
      const warn = units.size > 1 || spread > 1.25;   // birim ya da fiyat çok farklıysa farklı ürün olabilir
      return { id: i, name: best.name, codes: g.map(p => p.code), canonical: best.code, checked: !warn, warn: warn ? (units.size > 1 ? 'birimler farklı' : 'fiyatlar çok farklı') : '' };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'tr-TR'));
}

function renderBulkMerge(keepState) {
  const box = document.getElementById('bulk-merge-box');
  if (!box) return;
  if (keepState !== true) buildBulkMergeGroups();
  if (!bulkMergeGroups.length) {
    box.innerHTML = '<p style="font-size:12px; color:var(--steel); margin:8px 0 0 0;">Mükerrer ürün grubu bulunamadı. 🎉</p>';
    updateBulkMergeButton();
    return;
  }
  box.innerHTML = `
    <div style="display:flex; gap:8px; margin:8px 0; flex-wrap:wrap;">
      <button type="button" class="btn btn-dark btn-sm" style="width:auto;" onclick="bulkMergeSelectAll(true)">Tümünü Seç</button>
      <button type="button" class="btn btn-dark btn-sm" style="width:auto;" onclick="bulkMergeSelectAll(false)">Seçimi Kaldır</button>
      <span style="font-size:12px; color:var(--steel); align-self:center;">${bulkMergeGroups.length} grup bulundu</span>
    </div>
    <div style="max-height:260px; overflow-y:auto; border:1px solid var(--steel-line); border-radius:6px; background:#fff;">
      ${bulkMergeGroups.map(g => {
        const members = g.codes.map(c => productsData[c]).filter(Boolean);
        const totalQty = members.reduce((s, p) => s + (Number(p.qty) || 0), 0);
        return `
        <div style="display:flex; gap:8px; align-items:flex-start; padding:8px; border-bottom:1px solid #EEF0F3; ${g.warn ? 'background:#FFF4F4;' : ''}">
          <input type="checkbox" style="width:auto; margin-top:3px;" ${g.checked ? 'checked' : ''} onchange="bulkMergeToggle(${g.id})">
          <div style="flex:1; min-width:0;">
            <div style="font-size:13px; font-weight:700;">${String(g.name).replace(/&/g,'&amp;').replace(/</g,'&lt;')} <span style="font-weight:500; color:var(--steel);">— ${members.length} kayıt → toplam ${totalQty}</span></div>
            ${g.warn ? `<div style="font-size:11px; color:var(--rust);">⚠️ ${g.warn}: farklı ürünler olabilir, kontrol edip işaretleyin.</div>` : ''}
            <div style="font-size:11px; color:var(--steel); margin-top:3px;">Ana ürün (kalacak):
              <select style="width:auto; max-width:100%; padding:2px 4px; font-size:11px;" onchange="bulkMergeSetCanonical(${g.id}, this.value)">
                ${members.map(p => `<option value="${p.code}" ${p.code === g.canonical ? 'selected' : ''}>${p.code} · ${p.qty || 0} ${p.unit || 'Adet'} · ₺${formatMoney(p.price || 0)}</option>`).join('')}
              </select>
            </div>
          </div>
        </div>`;
      }).join('')}
    </div>`;
  updateBulkMergeButton();
}

function bulkMergeToggle(id) { const g = bulkMergeGroups.find(x => x.id === id); if (g) { g.checked = !g.checked; updateBulkMergeButton(); } }
function bulkMergeSelectAll(v) { bulkMergeGroups.forEach(g => g.checked = v); renderBulkMerge(true); }
function bulkMergeSetCanonical(id, code) { const g = bulkMergeGroups.find(x => x.id === id); if (g) g.canonical = code; }
function updateBulkMergeButton() {
  const btn = document.getElementById('bulk-merge-exec-btn');
  if (!btn) return;
  const sel = bulkMergeGroups.filter(g => g.checked);
  const dupCount = sel.reduce((s, g) => s + g.codes.length - 1, 0);
  btn.disabled = sel.length === 0;
  btn.textContent = sel.length ? `⚡ ${sel.length} Grubu Toplu Birleştir (${dupCount} kayıt silinecek)` : '⚡ Toplu Birleştir';
}

async function executeBulkMerge() {
  if (currentRole !== 'admin') { alert('Yetkiniz yok!'); return; }
  const sel = bulkMergeGroups.filter(g => g.checked && g.codes.length > 1 && g.codes.every(c => productsData[c]));
  if (!sel.length) { alert('Birleştirilecek grup seçin.'); return; }
  const dupTotal = sel.reduce((s, g) => s + g.codes.length - 1, 0);
  if (!confirm(`${sel.length} grup birleştirilecek.\n\n• ${dupTotal} mükerrer kayıt silinecek\n• Her grupta seçtiğiniz ana ürün kalacak, stok adetleri ana ürüne toplanacak\n• Geçmiş fişlerdeki ürün kodları ana ürüne güncellenecek\n\nBu işlem geri alınamaz. Devam edilsin mi?`)) return;

  const btn = document.getElementById('bulk-merge-exec-btn');
  const setProgress = (t) => { if (btn) { btn.disabled = true; btn.textContent = t; } };
  const failed = [];
  let receiptCount = 0, mergedGroups = 0, deleted = 0;

  try {
    // Silinecek kod -> ana ürün eşlemesi
    const map = {};
    sel.forEach(g => {
      const canon = productsData[g.canonical];
      g.codes.filter(c => c !== g.canonical).forEach(c => { map[c] = { code: g.canonical, name: canon.name }; });
    });

    // 1) Geçmiş fişleri TEK geçişte güncelle (her fiş en fazla bir kez yazılır)
    setProgress('⏳ Geçmiş fişler güncelleniyor...');
    const receiptUpdates = [];
    Object.entries(globalPastReceipts).forEach(([receiptId, entry]) => {
      const rec = entry.receiptData;
      if (!rec || !Array.isArray(rec.items)) return;
      let changed = false;
      const newItems = rec.items.map(it => {
        if (it.code && map[it.code]) { changed = true; return Object.assign({}, it, { code: map[it.code].code, name: map[it.code].name }); }
        return it;
      });
      if (changed) {
        receiptUpdates.push(dbGoodsReceipts.child(entry.date).child(receiptId).update({
          items: newItems, lastEditedAt: new Date().toISOString(), lastEditedBy: getActorLabel() + ' (Toplu Ürün Birleştirme)'
        }));
      }
    });
    await Promise.all(receiptUpdates);
    receiptCount = receiptUpdates.length;

    // 2) Her grup: miktarları ana ürüne topla, mükerrerleri sil
    for (let i = 0; i < sel.length; i++) {
      const g = sel[i];
      setProgress(`⏳ Birleştiriliyor ${i + 1}/${sel.length}...`);
      try {
        const canonical = productsData[g.canonical];
        const dupCodes = g.codes.filter(c => c !== g.canonical && productsData[c]);
        const addedQty = dupCodes.reduce((s, c) => s + (Number(productsData[c].qty) || 0), 0);
        const newTotal = (Number(canonical.qty) || 0) + addedQty;
        await db.child(g.canonical).update({ lastPriceUpdate: new Date().toISOString(), lastUpdatedBy: getActorLabel() + ' (Toplu Ürün Birleştirme)' });
        await adjustStockTx(g.canonical, addedQty, { strict: false }).done; // üzerine yazmak yerine transaction ile ekle
        productsData[g.canonical].qty = newTotal;
        await Promise.all(dupCodes.map(async c => {
          await db.child(c).remove();
          await dbProductImages.child(c).remove();
          await dbBarcodeCache.child(c).remove();
          delete productsData[c];
        }));
        deleted += dupCodes.length;
        mergedGroups++;
        if (addedQty !== 0) logMovement(g.canonical, canonical.name, addedQty, 'TOPLU ÜRÜN BİRLEŞTİRME: ' + dupCodes.join(', ') + ' kodlarından taşındı');
      } catch (e) {
        failed.push(g.name + ' (' + (e.message || e) + ')');
      }
    }
  } catch (err) {
    alert('Toplu birleştirme sırasında hata: ' + (err.message || err) + '\n\nBazı adımlar uygulanmış olabilir, stok listesini kontrol edin.');
  }

  showToast(`✅ Toplu birleştirme: ${mergedGroups} grup birleşti, ${deleted} mükerrer kayıt silindi, ${receiptCount} geçmiş fiş güncellendi.` + (failed.length ? ` ⚠️ ${failed.length} grup hata verdi.` : ''));
  if (failed.length) alert('Şu gruplar birleştirilemedi:\n\n' + failed.join('\n'));
  renderBulkMerge();
  renderMergeSuggestions();
  renderMergeProductList();
  if (typeof renderGrid === 'function') renderGrid();
}

// ============================================================
// MÜKERRER FİŞ TESPİTİ (Malzeme Fişi geçmişi ekranında otomatik) —
// aynı toptancı + aynı ürünler + aynı miktar/fiyat + aynı toplamla
// kaydedilmiş (yani gerçekten bire bir aynı) fişleri bulur.
// ============================================================
let duplicateReceiptGroups = [];
let activeDuplicateGroupIndex = null;
let duplicateReceiptCanonicalId = null;

function buildReceiptFingerprint(rec) {
  const itemsSig = (rec.items || [])
    .map(it => `${normalizeProductNameForMerge(it.name)}|${Number(it.qty)||0}|${Number(it.cost)||0}`)
    .sort()
    .join(';');
  return `${rec.wholesalerKey || ''}::${(Number(rec.total)||0).toFixed(2)}::${itemsSig}`;
}

function detectDuplicateReceiptGroups() {
  const groups = {};
  Object.entries(globalPastReceipts).forEach(([receiptId, entry]) => {
    const rec = entry.receiptData;
    if(!rec || !Array.isArray(rec.items) || rec.items.length === 0) return;
    const fp = buildReceiptFingerprint(rec);
    if(!groups[fp]) groups[fp] = [];
    groups[fp].push({ receiptId, date: entry.date, rec });
  });
  return Object.values(groups)
    .filter(g => g.length > 1)
    .sort((a,b) => b.length - a.length);
}

function renderDuplicateReceiptsBox() {
  const box = document.getElementById('duplicate-receipts-box');
  if(!box) return;
  duplicateReceiptGroups = detectDuplicateReceiptGroups();

  if(duplicateReceiptGroups.length === 0) {
    box.innerHTML = '';
    return;
  }

  box.innerHTML = duplicateReceiptGroups.map((group, idx) => {
    const rec = group[0].rec;
    const dates = group.map(g => `${g.date} ${g.rec.time || ''}`).join(' / ');
    return `
      <div style="background:#FEE2E2; border:1px solid #DC2626; border-radius:8px; padding:12px; margin-bottom:10px;">
        <div style="font-weight:700; color:#991B1B; font-size:13px; margin-bottom:4px;">🚨 ${group.length} kere kaydedilmiş, birbirinin aynısı bir fiş bulundu</div>
        <div style="font-size:12px; color:#7F1D1D;">🚚 ${rec.wholesalerName || 'Bilinmeyen Toptancı'} · 📦 ${(rec.items||[]).length} kalem · ₺${formatMoney(rec.total)}<br>🕒 ${dates}</div>
        <button type="button" class="btn btn-danger btn-sm" style="width:auto; margin-top:8px;" onclick="openDuplicateReceiptModal(${idx})">🔍 İncele ve Mükerrerleri İptal Et</button>
      </div>
    `;
  }).join('');
}

function openDuplicateReceiptModal(idx) {
  if(currentRole !== 'admin') { alert("Yetkiniz yok!"); return; }
  activeDuplicateGroupIndex = idx;
  const group = duplicateReceiptGroups[idx];
  if(!group) return;
  // Varsayılan olarak en eski (ilk girilen) fişi "gerçek/tutulacak" fiş kabul et.
  duplicateReceiptCanonicalId = group.slice().sort((a,b) => (a.date+  (a.rec.time||'')).localeCompare(b.date + (b.rec.time||'')))[0].receiptId;
  renderDuplicateReceiptDetail();
  document.getElementById('duplicate-receipt-modal').style.display = 'flex';
}

function closeDuplicateReceiptModal() {
  document.getElementById('duplicate-receipt-modal').style.display = 'none';
  activeDuplicateGroupIndex = null;
  duplicateReceiptCanonicalId = null;
}

function setDuplicateReceiptCanonical(receiptId) {
  duplicateReceiptCanonicalId = receiptId;
  renderDuplicateReceiptDetail();
}

function renderDuplicateReceiptDetail() {
  const box = document.getElementById('duplicate-receipt-detail');
  if(!box) return;
  const group = duplicateReceiptGroups[activeDuplicateGroupIndex];
  if(!group) return;

  const rec0 = group[0].rec;
  const itemsTable = `
    <div style="font-size:11px; font-weight:600; text-transform:uppercase; color:var(--steel); margin:10px 0 4px;">Fişteki ürünler (tümünde birebir aynı)</div>
    <table style="width:100%; font-size:12px; border-collapse:collapse;">
      <tr style="border-bottom:1px solid var(--steel-line); text-align:left;"><th style="padding:4px;">Ürün</th><th style="padding:4px;">Miktar</th><th style="padding:4px;">Alış Fiyatı</th></tr>
      ${(rec0.items||[]).map(it => `<tr style="border-bottom:1px solid var(--steel-line);"><td style="padding:4px;">${it.name}</td><td style="padding:4px;">${it.qty} ${it.unit||'Adet'}</td><td style="padding:4px;">₺${formatMoney(it.cost||0)}</td></tr>`).join('')}
    </table>
  `;

  const receiptChoices = `
    <div style="font-size:11px; font-weight:600; text-transform:uppercase; color:var(--steel); margin:14px 0 4px;">Hangisi tutulsun? (diğerleri iptal edilecek)</div>
    ${group.map(g => `
      <label style="display:flex; align-items:center; gap:8px; padding:6px; border:1px solid var(--steel-line); border-radius:6px; margin-bottom:6px; cursor:pointer; ${duplicateReceiptCanonicalId === g.receiptId ? 'background:#ECFDF5; border-color:#10B981;' : ''}">
        <input type="radio" name="dup-canonical" value="${g.receiptId}" ${duplicateReceiptCanonicalId === g.receiptId ? 'checked' : ''} onchange="setDuplicateReceiptCanonical('${g.receiptId}')">
        <span style="font-size:12px;">📄 ${g.rec.fisNo || g.receiptId} — ${g.date} ${g.rec.time||''}${duplicateReceiptCanonicalId === g.receiptId ? ' <strong style=\"color:#10B981;\">(tutulacak)</strong>' : ' <span style=\"color:#DC2626;\">(iptal edilecek)</span>'}</span>
      </label>
    `).join('')}
  `;

  box.innerHTML = itemsTable + receiptChoices;
}

async function reverseWholesalerDebtForReceipt(rec, receiptId, reverseLabel) {
  if(!rec.addedToDebt || !rec.wholesalerKey || !rec.total) return;
  const wKey = rec.wholesalerKey;
  await dbWholesalers.child(wKey).child('balance').transaction(cur => (cur || 0) + (Number(rec.total)||0));
  try {
    const snap = await dbWholesalers.child(wKey).child('transactions').once('value');
    const txs = snap.val() || {};
    const matchKey = Object.keys(txs).find(tid => {
      const t = txs[tid];
      return t.type === 'borc' && Math.abs((Number(t.amount)||0) - (Number(rec.total)||0)) < 0.01 &&
             t.desc && (t.desc.includes(receiptId) || (rec.fisNo && t.desc.includes(rec.fisNo)));
    });
    if(matchKey) {
      await dbWholesalers.child(wKey).child('transactions').child(matchKey).remove();
    } else {
      await dbWholesalers.child(wKey).child('transactions').push({
        desc: (reverseLabel || 'Mükerrer Fiş İptali (Düzeltme)') + ': ' + (rec.fisNo || receiptId),
        amount: Number(rec.total)||0,
        type: 'odeme',
        date: new Date().toLocaleString('tr-TR')
      });
    }
  } catch(e) { console.error(e); }
}


// ============================================================
// KAYITLI MALZEME FİŞİNİ SİLME (sadece yönetici)
// Seçenekler: stok miktarlarını geri al · toptancı borcunu/ekstre satırını düzelt · sadece bu fişle açılmış yeni ürün kartlarını sil.
// Not: fişle güncellenmiş geliş/satış fiyatları, KDV ve kâr oranları geri alınmaz (önceki değerler fişte tutulmuyor).
// ============================================================
const __deletingReceipts = {};

function deleteGoodsReceipt(receiptId) {
  if (currentRole !== 'admin') { alert('Yetkiniz yok!'); return; }
  const entry = globalPastReceipts[receiptId];
  if (!entry) { alert('Fiş bulunamadı. Sayfayı yenileyip tekrar deneyin.'); return; }
  if (__deletingReceipts[receiptId]) return;
  const rec = entry.receiptData || {};
  const items = rec.items || [];

  // Bu fişte yeni açılmış ve başka hiçbir fişte geçmeyen, stoğu hâlâ bu fişin miktarına eşit olan ürün kartları
  const usedElsewhere = new Set();
  Object.keys(allGoodsReceiptsRaw || {}).forEach(d => {
    const day = allGoodsReceiptsRaw[d] || {};
    Object.keys(day).forEach(rid => {
      if (rid === receiptId) return;
      ((day[rid] && day[rid].items) || []).forEach(it => { if (it && it.code) usedElsewhere.add(it.code); });
    });
  });
  const seen = new Set();
  const newCards = items.filter(it => {
    if (!it || !it.code || seen.has(it.code)) return false;
    seen.add(it.code);
    const p = productsData[it.code];
    return (it.isNew || it.justCreated) && p && !usedElsewhere.has(it.code) &&
      Math.abs((Number(p.qty) || 0) - items.filter(x => x && x.code === it.code).reduce((s, x) => s + (Number(x.qty) || 0), 0)) < 0.001;
  });

  const canDebt = !!(rec.addedToDebt && rec.wholesalerKey && Number(rec.total) > 0);
  const old = document.getElementById('receipt-delete-modal'); if (old) old.remove();
  const m = document.createElement('div');
  m.id = 'receipt-delete-modal';
  m.className = 'modal-overlay';
  m.style.display = 'flex';
  m.innerHTML = `
    <div class="modal-content">
      <button class="modal-close" onclick="closeReceiptDeleteModal()">X</button>
      <h3 style="margin-top:0; font-family:'Oswald';">🗑️ Malzeme Fişini Sil</h3>
      <div style="font-size:13px; margin-bottom:10px; padding:10px; background:#F8FAFC; border-radius:8px;">
        <b>${wsFilterEsc(rec.wholesalerName || 'Toptancı')}</b> — ${wsFilterEsc(entry.date)} ${wsFilterEsc(rec.time || '')}<br>
        ${rec.fisNo ? '📄 ' + wsFilterEsc(rec.fisNo) + ' · ' : ''}${items.length} kalem · <b>₺${formatMoney(rec.total || 0)}</b>
      </div>
      <label style="display:flex; gap:8px; align-items:flex-start; text-transform:none; margin:0 0 10px; font-size:13px;">
        <input type="checkbox" id="rd-stock" checked style="width:auto; margin-top:3px;">
        <span><b>Stok miktarlarını geri al</b><br><small style="color:var(--steel);">Her kalemin miktarı stoktan düşülür (stok 0'ın altına inmez). İşaretlemezseniz sadece fiş kaydı silinir, stoğa dokunulmaz.</small></span>
      </label>
      ${canDebt ? `
      <label style="display:flex; gap:8px; align-items:flex-start; text-transform:none; margin:0 0 10px; font-size:13px;">
        <input type="checkbox" id="rd-debt" checked style="width:auto; margin-top:3px;">
        <span><b>Toptancı borcunu düzelt (₺${formatMoney(rec.total)})</b><br><small style="color:var(--steel);">Bu fiş borç olarak işlenmişti: bakiyeden düşülür ve ekstredeki "Malzeme Fişi" satırı kaldırılır.${rec.previousBalanceOnSlip != null ? ' Fişteki eski bakiye mutabakatı yapılmışsa o ekstre satırı kalır.' : ''}</small></span>
      </label>` : `<div style="font-size:12px; color:var(--steel); margin-bottom:10px;">ℹ️ Bu fiş toptancı borcuna işlenmemiş; borca dokunulmaz.</div>`}
      ${newCards.length ? `
      <label style="display:flex; gap:8px; align-items:flex-start; text-transform:none; margin:0 0 10px; font-size:13px;">
        <input type="checkbox" id="rd-cards" checked style="width:auto; margin-top:3px;">
        <span><b>Bu fişle açılan ${newCards.length} yeni ürün kartını da sil</b><br><small style="color:var(--steel);">Sadece bu fişte geçen ve stoğu hâlâ fişteki miktara eşit ürünler: ${newCards.slice(0, 6).map(i => wsFilterEsc(i.name)).join(', ')}${newCards.length > 6 ? '…' : ''}</small></span>
      </label>` : ''}
      <div style="font-size:12px; color:#B45309; background:#FFFBEB; border:1px solid #FCD34D; border-radius:6px; padding:8px 10px; margin-bottom:12px;">
        ⚠️ Fişle güncellenmiş geliş/satış fiyatı, KDV ve kâr oranları <b>geri alınmaz</b>. Bu işlem geri alınamaz.
      </div>
      <div style="display:flex; gap:10px; flex-wrap:wrap;">
        <button class="btn btn-danger" id="rd-confirm-btn" style="width:auto;" onclick="confirmReceiptDelete('${wsFilterEsc(receiptId)}')">🗑️ Fişi Sil</button>
        <button class="btn btn-dark" style="width:auto;" onclick="closeReceiptDeleteModal()">Vazgeç</button>
      </div>
    </div>`;
  document.body.appendChild(m);
  m.__newCards = newCards.map(i => i.code);
}

function closeReceiptDeleteModal() {
  const m = document.getElementById('receipt-delete-modal');
  if (m) m.remove();
}

async function confirmReceiptDelete(receiptId) {
  if (currentRole !== 'admin') return;
  const m = document.getElementById('receipt-delete-modal');
  const entry = globalPastReceipts[receiptId];
  if (!m || !entry || __deletingReceipts[receiptId]) return;
  const rec = entry.receiptData || {};
  const date = entry.date;
  const opt = {
    stock: !!(document.getElementById('rd-stock') || {}).checked,
    debt: !!(document.getElementById('rd-debt') || {}).checked,
    cards: !!(document.getElementById('rd-cards') || {}).checked
  };
  const cardCodes = new Set(opt.cards ? (m.__newCards || []) : []);
  __deletingReceipts[receiptId] = true;
  const btn = document.getElementById('rd-confirm-btn');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Siliniyor...'; }

  const problems = [];
  const clamped = [];
  let removedCards = 0, reversedItems = 0;
  try {
    // 1) Silinen fişin yedeği (veritabanı kuralı izin vermezse sessizce atlanır)
    try {
      await dbRoot.child('deleted_goods_receipts').child(receiptId).set({
        deletedAt: new Date().toISOString(), deletedBy: getActorLabel(), date: date, receipt: JSON.parse(JSON.stringify(rec))
      });
    } catch (e) { console.warn('Silinen fiş yedeği yazılamadı:', e && e.message); }

    // 2) Fiş kaydını ÖNCE sil: ara adımda hata olsa bile tekrar deneyince çifte geri alma olmaz
    await dbGoodsReceipts.child(date).child(receiptId).remove();

    // 3) Stok geri alma / ürün kartı silme
    const qtyByCode = {};
    (rec.items || []).forEach(it => {
      if (!it || !it.code) return;
      const q = Number(it.qty) || 0;
      if (!qtyByCode[it.code]) qtyByCode[it.code] = { name: it.name, qty: 0 };
      qtyByCode[it.code].qty += q;
    });
    for (const code of Object.keys(qtyByCode)) {
      const info = qtyByCode[code];
      try {
        if (cardCodes.has(code)) {
          await db.child(code).remove();
          await dbProductImages.child(code).remove();
          delete productsData[code];
          removedCards++;
          continue;
        }
        if (!opt.stock || !(info.qty > 0) || !productsData[code]) continue;
        let applied = 0, was = 0;
        const res = await db.child(code).child('qty').transaction(cur => {
          if (cur === null) return cur;
          was = Number(cur) || 0;
          const next = Math.max(0, was - info.qty);
          applied = was - next;
          return next;
        });
        if (res && res.committed && applied > 0) {
          if (productsData[code]) productsData[code].qty = (Number(productsData[code].qty) || 0) - applied;
          logMovement(code, info.name, -applied, 'FİŞ SİLİNDİ: stok geri alındı (' + (rec.wholesalerName || 'toptancı') + ')');
          reversedItems++;
          if (applied + 0.0001 < info.qty) clamped.push(`${info.name} (fişte ${info.qty}, stokta ${was})`);
        }
      } catch (e) { problems.push(`${info.name}: ${(e && e.message) || e}`); }
    }

    // 4) Toptancı borcu / ekstre satırı
    if (opt.debt) {
      try { await reverseWholesalerDebtForReceipt(rec, receiptId, 'Fiş Silindi (Düzeltme)'); }
      catch (e) { problems.push('Toptancı borcu düzeltilemedi: ' + ((e && e.message) || e)); }
    }

    dbNotifications.push({
      text: `Malzeme Fişi SİLİNDİ: ${rec.wholesalerName || 'Toptancı'} (${date}${rec.fisNo ? ', ' + rec.fisNo : ''}, ₺${formatMoney(rec.total || 0)}).`,
      time: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
      by: getActorLabel()
    });

    closeReceiptDeleteModal();
    let msg = '🗑️ Fiş silindi.';
    if (opt.stock) msg += ` ${reversedItems} kalemin stoğu geri alındı.`;
    if (removedCards) msg += ` ${removedCards} yeni ürün kartı silindi.`;
    showToast(msg);
    if (clamped.length) alert('Bazı kalemlerde stok fişteki miktardan az olduğu için (arada satış yapılmış olabilir) stok 0\'a çekildi:\n\n' + clamped.join('\n'));
    if (problems.length) alert('⚠️ Fiş silindi ancak bazı adımlar tamamlanamadı, lütfen kontrol edin:\n\n' + problems.join('\n'));
    if (typeof renderGrid === 'function') renderGrid();
  } catch (err) {
    console.error(err);
    alert('Fiş silinirken hata oluştu: ' + ((err && err.message) || err) + '\n\nBazı adımlar uygulanmış olabilir; lütfen fişler, stok ve toptancı bakiyesini kontrol edin.');
    closeReceiptDeleteModal();
  } finally {
    delete __deletingReceipts[receiptId];
  }
}

async function executeDuplicateReceiptMerge() {
  const group = duplicateReceiptGroups[activeDuplicateGroupIndex];
  if(!group || !duplicateReceiptCanonicalId) return;
  const canonical = group.find(g => g.receiptId === duplicateReceiptCanonicalId);
  const duplicates = group.filter(g => g.receiptId !== duplicateReceiptCanonicalId);
  if(!canonical || duplicates.length === 0) return;

  if(!confirm(`"${canonical.rec.fisNo || canonical.receiptId}" (${canonical.date}) tutulacak.\n\n${duplicates.length} mükerrer fiş iptal edilecek: stok miktarları geri alınacak, toptancı borcu düzeltilecek ve sadece bu mükerrer kayıtlar için oluşturulmuş ürün kartları silinecek.\n\nBu işlem GERİ ALINAMAZ. Onaylıyor musunuz?`)) {
    return;
  }

  const btn = document.getElementById('duplicate-receipt-execute-btn');
  if(btn) { btn.disabled = true; btn.textContent = '⏳ İşleniyor...'; }

  let removedProductCount = 0;
  let partialReversalCount = 0;

  try {
    // Bu grup dışındaki tüm fişlerde hangi ürün kodlarının kullanıldığını
    // önceden çıkaralım — bir ürün kartını tamamen silmek güvenli mi diye
    // kontrol etmek için (başka bir fişte / harekette geçmiyor olmalı).
    const codesUsedElsewhere = new Set();
    Object.entries(globalPastReceipts).forEach(([rid, entry]) => {
      if(group.some(g => g.receiptId === rid)) return; // bu grubun kendisini sayma
      (entry.receiptData.items || []).forEach(it => { if(it.code) codesUsedElsewhere.add(it.code); });
    });

    for(const dup of duplicates) {
      const rec = dup.rec;

      for(const item of (rec.items || [])) {
        if(!item.code) continue;
        const canonicalItem = (canonical.rec.items || []).find(ci => normalizeProductNameForMerge(ci.name) === normalizeProductNameForMerge(item.name));
        const isSharedWithCanonical = canonicalItem && canonicalItem.code === item.code;

        if(isSharedWithCanonical) {
          // Aynı ürün kodu canonical fişte de kullanılmış — bu mükerrer fişin eklediği
          // miktarı geri al, ürün kaydını SİLME (canonical hâlâ ona ihtiyaç duyuyor).
          await db.child(item.code).child('qty').transaction(cur => Number(cur||0) - (Number(item.qty)||0));
          if(productsData[item.code]) productsData[item.code].qty = (Number(productsData[item.code].qty)||0) - (Number(item.qty)||0);
          logMovement(item.code, item.name, -(Number(item.qty)||0), 'MÜKERRER FİŞ İPTALİ: geri alındı');
        } else if(productsData[item.code]) {
          // Bu ürün kodu büyük olasılıkla sadece bu mükerrer fiş yüzünden oluşturuldu.
          const safeToDelete = !codesUsedElsewhere.has(item.code) &&
            Math.abs((Number(productsData[item.code].qty)||0) - (Number(item.qty)||0)) < 0.001;
          if(safeToDelete) {
            await db.child(item.code).remove();
            await dbProductImages.child(item.code).remove();
            await dbBarcodeCache.child(item.code).remove();
            delete productsData[item.code];
            removedProductCount++;
          } else {
            // Bu kod başka yerde de kullanılmış veya miktarı sonradan değişmiş —
            // güvenli olması için sadece bu fişin eklediği miktarı geri alıyoruz,
            // kartı silmiyoruz; admin isterse Stok Listesi'ndeki "Mükerrer Ürünleri
            // Birleştir" aracıyla elle inceleyebilir.
            await db.child(item.code).child('qty').transaction(cur => Number(cur||0) - (Number(item.qty)||0));
            if(productsData[item.code]) productsData[item.code].qty = (Number(productsData[item.code].qty)||0) - (Number(item.qty)||0);
            logMovement(item.code, item.name, -(Number(item.qty)||0), 'MÜKERRER FİŞ İPTALİ: kısmi geri alım (kart korundu)');
            partialReversalCount++;
          }
        }
      }

      await reverseWholesalerDebtForReceipt(rec, dup.receiptId);
      await dbGoodsReceipts.child(dup.date).child(dup.receiptId).remove();
    }

    let msg = `✅ ${duplicates.length} mükerrer fiş iptal edildi. ${removedProductCount} sadece bu kayıtlar için oluşmuş ürün kartı silindi.`;
    if(partialReversalCount > 0) msg += ` ⚠️ ${partialReversalCount} kalemde kart korunup sadece miktar geri alındı (başka hareketi olduğu için) — "Mükerrer Ürünleri Birleştir" aracından kontrol edin.`;
    showToast(msg);
    closeDuplicateReceiptModal();
    if(typeof renderGrid === 'function') renderGrid();
  } catch(err) {
    alert("Mükerrer fiş iptali sırasında bir hata oluştu: " + (err.message || err) + "\n\nBazı adımlar uygulanmış olabilir, lütfen stok ve toptancı bakiyesini kontrol edin.");
  } finally {
    if(btn) { btn.disabled = false; btn.textContent = '🔗 Seçileni Tut, Diğerlerini İptal Et'; }
  }
}

// ============================================================
// TOPLU İÇE AKTARIMI GERİ ALMA — Excel ile toplu yüklenmiş, o zamandan
// beri fiyatı/bilgisi elle değiştirilmemiş ürünleri tespit edip toplu
// silmek için (finalizeBulkImport() sırasında kaydedilen lastUpdatedBy
// etiketi "Toplu Aktarım" bilgisini taşımaya devam ediyorsa yakalanır).
// ============================================================
// ============================================================
// TOPLU/OTOMATİK EKLENENLERİ GERİ ALMA — Excel ile toplu içe aktarılan VEYA
// Kataloglar modülünden (boru tipi/boyut senkronizasyonu, "Katalogdan Eklendi")
// otomatik oluşturulmuş, o zamandan beri fiyatı/bilgisi elle değiştirilmemiş
// ürünleri tespit edip toplu silmek için (lastUpdatedBy etiketi bu kaynaklardan
// birini taşıyorsa yakalanır).
// ============================================================
let importCleanupSelected = new Set();

const AUTO_CREATED_SOURCE_TAGS = ['Toplu Aktarım', 'Boru Tipi:', 'Katalogdan Eklendi'];

function detectBulkImportProducts() {
  return Object.values(productsData).filter(p => AUTO_CREATED_SOURCE_TAGS.some(tag => (p.lastUpdatedBy || '').includes(tag)));
}

function openImportCleanupModal() {
  if(currentRole !== 'admin') { alert("Yetkiniz yok!"); return; }
  const candidates = detectBulkImportProducts();
  // Varsayılan olarak "yeni ürün olarak eklenen" tüm kayıtları işaretli getir
  // (Excel'den yeni gelenler, boru tipi boyutları, katalogdan eklenenler);
  // sadece Excel'de MEVCUT bir ürünün üzerine yazılmış olanları admin bilerek seçsin.
  importCleanupSelected = new Set(candidates.filter(p => !(p.lastUpdatedBy || '').includes('Güncellendi')).map(p => p.code));
  document.getElementById('import-cleanup-search').value = '';
  renderImportCleanupList();
  document.getElementById('import-cleanup-modal').style.display = 'flex';
}

function closeImportCleanupModal() {
  document.getElementById('import-cleanup-modal').style.display = 'none';
  importCleanupSelected = new Set();
}

function toggleImportCleanupCode(code) {
  if(importCleanupSelected.has(code)) importCleanupSelected.delete(code);
  else importCleanupSelected.add(code);
  renderImportCleanupSummary();
  const btn = document.getElementById('import-cleanup-execute-btn');
  if(btn) btn.disabled = importCleanupSelected.size === 0;
}

function toggleAllImportCleanup(select) {
  const term = (document.getElementById('import-cleanup-search').value || '').toLocaleLowerCase('tr-TR').trim();
  const visible = detectBulkImportProducts().filter(p => !term || productMatchesQuery(p, term));
  visible.forEach(p => { if(select) importCleanupSelected.add(p.code); else importCleanupSelected.delete(p.code); });
  renderImportCleanupList();
}

function renderImportCleanupSummary() {
  const box = document.getElementById('import-cleanup-summary');
  const all = detectBulkImportProducts();
  if(!box) return;
  if(all.length === 0) {
    box.innerHTML = `<p style="font-size:12px; color:var(--steel);">Excel'den veya Kataloglar modülünden otomatik eklenmiş, hâlâ dokunulmamış görünen bir ürün bulunamadı.</p>`;
    return;
  }
  box.innerHTML = `<div style="font-size:12px;"><strong>${all.length}</strong> ürün otomatik eklenmiş görünüyor (Excel toplu aktarım / Kataloglar - Boru Tipi / Kataloglar - Yeni Ürün). <strong>${importCleanupSelected.size}</strong> tanesi seçili.</div>`;
}

function renderImportCleanupList() {
  const listBox = document.getElementById('import-cleanup-list');
  if(!listBox) return;
  renderImportCleanupSummary();

  const term = (document.getElementById('import-cleanup-search').value || '').toLocaleLowerCase('tr-TR').trim();
  const all = detectBulkImportProducts()
    .filter(p => !term || productMatchesQuery(p, term))
    .sort((a,b) => a.name.localeCompare(b.name, 'tr-TR'));

  if(all.length === 0) {
    listBox.innerHTML = `<p style="font-size:12px; color:var(--steel); text-align:center; margin:10px 0;">Ürün bulunamadı.</p>`;
    document.getElementById('import-cleanup-execute-btn').disabled = importCleanupSelected.size === 0;
    return;
  }

  listBox.innerHTML = all.map(p => {
    const isOverwrite = (p.lastUpdatedBy || '').includes('Güncellendi');
    const sourceTag = AUTO_CREATED_SOURCE_TAGS.find(tag => (p.lastUpdatedBy || '').includes(tag)) || '';
    return `
      <label style="display:flex; align-items:center; gap:8px; padding:5px 4px; cursor:pointer; ${importCleanupSelected.has(p.code) ? 'background:#FEE2E2;' : ''}">
        <input type="checkbox" ${importCleanupSelected.has(p.code) ? 'checked' : ''} onchange="toggleImportCleanupCode('${p.code}')">
        <span style="flex:1; font-size:13px;">${p.name} <small style="color:var(--steel); font-family:'IBM Plex Mono';">(${p.code}, ${p.qty||0} ${p.unit||'Adet'}, ₺${formatMoney(p.price||0)})</small> <small style="color:var(--info);">[${sourceTag}]</small>${isOverwrite ? ' <small style="color:#DC2626; font-weight:600;">— mevcut kaydın üzerine yazılmış!</small>' : ''}</span>
      </label>
    `;
  }).join('');
  document.getElementById('import-cleanup-execute-btn').disabled = importCleanupSelected.size === 0;
}

async function executeImportCleanup() {
  const codes = Array.from(importCleanupSelected).filter(c => productsData[c]);
  if(codes.length === 0) return;

  const confirmWord = prompt(`${codes.length} ürün KALICI OLARAK silinecek. Bu işlem geri alınamaz.\n\nOnaylamak için kutuya büyük harflerle "SİL" yazın:`);
  if(confirmWord !== 'SİL') { showToast("İptal edildi, hiçbir şey silinmedi."); return; }

  const btn = document.getElementById('import-cleanup-execute-btn');
  if(btn) { btn.disabled = true; btn.textContent = '⏳ Siliniyor...'; }

  try {
    const productUpdates = {};
    const imageUpdates = {};
    const barcodeUpdates = {};
    codes.forEach(c => { productUpdates[c] = null; imageUpdates[c] = null; barcodeUpdates[c] = null; });

    await db.update(productUpdates);
    await dbProductImages.update(imageUpdates);
    await dbBarcodeCache.update(barcodeUpdates);
    codes.forEach(c => delete productsData[c]);

    // PIPE-... kodlu (Kataloglar > Boru Tipi) ürünler siliniyorsa, ilişkili
    // pipe_types boyut kaydını da temizle ki "Boru Tipleri" listesinde
    // artık var olmayan bir stok kaydına işaret eden yetim bir satır kalmasın.
    const pipeUpdates = {};
    codes.forEach(code => {
      if (!code.startsWith('PIPE-')) return;
      for (const [tipId, t] of Object.entries(pipeTypesData)) {
        for (const boyutId of Object.keys(t)) {
          if (boyutId === 'name') continue;
          if (`PIPE-${tipId}-${boyutId}` === code) {
            pipeUpdates[`${tipId}/${boyutId}`] = null;
          }
        }
      }
    });
    if (Object.keys(pipeUpdates).length > 0) {
      await dbPipeTypes.update(pipeUpdates);
      Object.keys(pipeUpdates).forEach(path => {
        const [tipId, boyutId] = path.split('/');
        if (pipeTypesData[tipId]) delete pipeTypesData[tipId][boyutId];
      });
      if (typeof renderPipeTypesList === 'function') renderPipeTypesList();
    }

    showToast(`✅ ${codes.length} otomatik eklenmiş kayıt kalıcı olarak silindi.`);
    closeImportCleanupModal();
    if(typeof renderGrid === 'function') renderGrid();
  } catch(err) {
    alert("Silme sırasında bir hata oluştu: " + (err.message || err) + "\n\nBazı ürünler silinmiş olabilir, lütfen stok listesini kontrol edin.");
  } finally {
    if(btn) { btn.disabled = false; btn.textContent = '🗑️ Seçilenleri Kalıcı Olarak Sil'; }
  }
}

// ============================================================
// CİHAZLAR — hangi cihazın ne zaman, hangi rolle kullanıldığını gösteren ve
// gerekirse admin'in uzaktan yeniden adlandırabildiği liste.
// ============================================================
function openDevicesModal() {
  if (currentRole !== 'admin') { alert("Yetkiniz yok!"); return; }
  renderDevicesList();
  document.getElementById('devices-modal').style.display = 'flex';
}

function closeDevicesModal() {
  document.getElementById('devices-modal').style.display = 'none';
}

// Yapay zeka destekli Sorun/Hata Bildirim sisteminin yönetici listesi.
// En yeni talep en üstte; açık olanlar vurgulu, çözülenler soluk görünür.
function renderIssueAdminList() {
  const box = document.getElementById('issue-admin-list');
  if (!box) return;

  // Firebase'den veri henüz hiç gelmediyse "boş" değil "yükleniyor" göster —
  // aksi hâlde yavaş bağlantılarda "talepler kayboldu" izlenimi verebiliyordu.
  if (!issueReportsLoaded) {
    box.innerHTML = `<p style="font-size:12px; color:var(--steel); text-align:center; padding:10px 0;">⏳ Bildirimler yükleniyor...</p>`;
    return;
  }

  const entries = Object.entries(issueReportsData).sort((a, b) => new Date(b[1].reportedAt || 0) - new Date(a[1].reportedAt || 0));

  if (entries.length === 0) {
    box.innerHTML = `<p style="font-size:12px; color:var(--steel); text-align:center; padding:10px 0;">Henüz bir bildirim yok.</p>`;
    return;
  }

  const openCount = entries.filter(([, r]) => r.status !== 'Çözüldü').length;
  const resolvedCount = entries.length - openCount;
  const summaryHtml = `<div style="font-size:11px; color:var(--steel); margin-bottom:10px; padding-bottom:8px; border-bottom:1px solid var(--steel-line);">Toplam <b>${entries.length}</b> bildirim · 🚨 <b>${openCount}</b> açık · ✅ <b>${resolvedCount}</b> çözülmüş</div>`;

  box.innerHTML = summaryHtml + entries.map(([id, r]) => {
    const isOpen = r.status !== 'Çözüldü';
    const mainText = (r.aiText || r.rawText || '').replace(/</g, '&lt;');
    const showOriginal = r.rawText && r.aiText && r.rawText !== r.aiText;
    return `
      <div style="padding:12px; border-top:1px dashed var(--steel-line); ${isOpen ? 'background:rgba(239,68,68,0.06); border-radius:6px;' : 'opacity:0.7;'}">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap;">
          <div style="font-size:11px; color:var(--steel);">
            📱 ${r.reportedBy || '-'}<br>🕒 ${r.reportedAt ? new Date(r.reportedAt).toLocaleString('tr-TR') : '-'}
          </div>
          <span style="font-size:11px; font-weight:700; padding:2px 10px; border-radius:10px; flex-shrink:0; ${isOpen ? 'background:var(--rust); color:#fff;' : 'background:var(--success); color:#fff;'}">${isOpen ? '🚨 Açık' : '✅ Çözüldü'}</span>
        </div>
        <div style="font-size:13px; margin-top:8px; white-space:pre-wrap; line-height:1.4;">${mainText}</div>
        ${showOriginal ? `<details style="margin-top:6px;"><summary style="font-size:10px; color:var(--steel); cursor:pointer;">Orijinal mesajı gör</summary><div style="font-size:11px; color:var(--steel); margin-top:4px; white-space:pre-wrap;">${r.rawText.replace(/</g, '&lt;')}</div></details>` : ''}
        ${!isOpen && r.resolvedBy ? `<div style="font-size:10px; color:var(--success); margin-top:6px;">✅ ${r.resolvedBy} tarafından çözüldü (${r.resolvedAt ? new Date(r.resolvedAt).toLocaleString('tr-TR') : ''})${r.resolutionNote ? ' — "' + r.resolutionNote.replace(/</g, '&lt;') + '"' : ''}</div>` : ''}
        <div style="display:flex; gap:8px; margin-top:8px; flex-wrap:wrap;">
          <button type="button" class="btn btn-dark btn-sm" style="width:auto;" onclick="copyIssueReportText('${id}')">📋 Metni Kopyala (Geliştiriciye İlet)</button>
          ${isOpen ? `<button type="button" class="btn btn-success btn-sm" style="width:auto;" onclick="resolveIssueReport('${id}')">✅ Çözüldü Olarak İşaretle</button>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

function renderDevicesList() {
  const box = document.getElementById('devices-list');
  if (!box) return;
  const entries = Object.entries(devicesData).sort((a, b) => new Date(b[1].lastSeenAt || 0) - new Date(a[1].lastSeenAt || 0));

  if (entries.length === 0) {
    box.innerHTML = `<p style="font-size:12px; color:var(--steel); text-align:center; padding:10px 0;">Henüz kayıtlı cihaz yok.</p>`;
    return;
  }

  box.innerHTML = entries.map(([id, d]) => {
    const isThisDevice = id === currentDeviceId;
    const roleLabel = d.lastRole === 'admin' ? 'Yönetici' : (d.lastRole === 'staff' ? 'Çalışan' : d.lastRole || '');
    return `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:10px 4px; border-top:1px dashed var(--steel-line);">
        <div style="font-size:12px;">
          <strong>📱 ${d.name || 'İsimsiz Cihaz'}</strong> ${isThisDevice ? '<span style="color:var(--success); font-weight:600;">(bu cihaz)</span>' : ''}
          <br><small style="color:var(--steel);">Son kullanım: ${d.lastSeenAt ? new Date(d.lastSeenAt).toLocaleString('tr-TR') : '-'} · ${roleLabel}</small>
          <br><small style="color:var(--steel);">İlk görülme: ${d.firstSeenAt ? new Date(d.firstSeenAt).toLocaleString('tr-TR') : '-'}</small>
          ${d.lastIP ? `<br><small style="color:var(--info); font-weight:600;">🌐 Son IP: ${d.lastIP}${d.env ? ' · ' + d.env : ''}</small>` : ''}
        </div>
        <button type="button" class="btn btn-info btn-sm" style="width:auto; flex-shrink:0;" onclick="renameDeviceById('${id}')">✏️ Adı Değiştir</button>
      </div>
    `;
  }).join('');
}

function renameDeviceById(deviceId) {
  if (currentRole !== 'admin') { alert("Yetkiniz yok!"); return; }
  const d = devicesData[deviceId];
  if (!d) return;
  const name = prompt("Bu cihazın adını değiştirin:", d.name || '');
  if (name === null) return;
  const newName = name.trim() || 'İsimsiz Cihaz';
  dbDevices.child(deviceId).update({ name: newName }, (err) => {
    if (err) { alert("Güncellenemedi: " + err.message); return; }
    if (deviceId === currentDeviceId) {
      currentDeviceName = newName;
      try { localStorage.setItem('reyhani_device_name', newName); } catch (e) {}
      updateDeviceBadge();
    }
    showToast("Cihaz adı güncellendi: " + newName);
  });
}

function populateReceiptEditProductList() {
  const dl = document.getElementById('receipt-edit-product-list');
  if(!dl) return;
  dl.innerHTML = '';
  Object.values(productsData).forEach(p => {
    const opt = document.createElement('option');
    opt.value = `${p.code} - ${p.name}`;
    dl.appendChild(opt);
  });
}

function resetReceiptAddForm() {
  ['re-add-product','re-add-qty','re-add-cost','re-add-discount','re-add-vat','re-add-profit','re-add-price','re-add-suggested-price','re-add-barcode','re-add-barcode-pending'].forEach(id => {
    const el = document.getElementById(id);
    if(el) el.value = '';
  });
  const unitEl = document.getElementById('re-add-unit'); if(unitEl) unitEl.value = 'Adet';
  const catEl = document.getElementById('re-add-category'); if(catEl) catEl.value = 'Diğer';
  const priceFields = document.getElementById('re-add-price-fields'); if(priceFields) priceFields.style.display = 'none';
  const newFields = document.getElementById('re-add-new-fields'); if(newFields) newFields.style.display = 'none';
  const warnBox = document.getElementById('re-add-duplicate-warning'); if(warnBox) { warnBox.innerHTML = ''; warnBox.style.display = 'none'; }
  const updateCheck = document.getElementById('re-add-update-existing-price'); if(updateCheck) updateCheck.checked = true;

  // Düzenleme modundan çıkılıyorsa (iptal / kaydetme sonrası) formu ve butonu eski haline döndür.
  reEditingIndex = null;
  const banner = document.getElementById('re-add-edit-banner'); if(banner) banner.style.display = 'none';
  const addBtn = document.getElementById('re-add-btn'); if(addBtn) addBtn.textContent = '+ Listeye Ekle';
}

function cancelReceiptEditItemEdit() {
  resetReceiptAddForm();
  renderReceiptEditItems();
}

// Fişteki mevcut bir kalemin GELİŞ FİYATI, SATIŞ FİYATI, KDV/KÂR YÜZDESİ, MİKTARI,
// BİRİMİ ve SINIFI dahil tüm özelliklerini düzenlemek için "Kaleme Ekle" formuna yükler.
// editFisItem'ın (yeni fiş ekranındaki) bu modaldaki karşılığıdır.
function editReceiptEditItem(idx) {
  const item = receiptEditItems[idx];
  if(!item) return;

  reEditingIndex = idx;

  document.getElementById('re-add-product').value = item.isNew ? item.name : `${item.code} - ${item.name}`;
  document.getElementById('re-add-qty').value = item.qty;
  document.getElementById('re-add-cost').value = item.cost;
  document.getElementById('re-add-discount').value = item.discount || '';

  checkReceiptEditProductMatch();

  // checkReceiptEditProductMatch() sadece boş alanları stoktaki mevcut değerlerle doldurur;
  // bu kalemde daha önce girilmiş kendi değerleri varsa (isNew ya da updatePrices ile
  // kaydedilmiş) onların üzerine yazıp gösteriyoruz ki gerçekten düzenlediğiniz şey bu olsun.
  if(item.isNew) {
    document.getElementById('re-add-price').value = item.price || '';
    document.getElementById('re-add-unit').value = item.unit || 'Adet';
    document.getElementById('re-add-category').value = item.category || 'Diğer';
    document.getElementById('re-add-vat').value = (item.vat != null) ? item.vat : '';
    document.getElementById('re-add-profit').value = (item.targetProfit != null) ? item.targetProfit : '';
    updateFisProfit('re-add');
    const barcodeEl = document.getElementById('re-add-barcode'); if(barcodeEl) barcodeEl.value = item.code || '';
    const barcodePendingEl = document.getElementById('re-add-barcode-pending'); if(barcodePendingEl) barcodePendingEl.value = item.code || '';
  } else if(item.updatePrices) {
    if(item.vat != null) document.getElementById('re-add-vat').value = item.vat;
    if(item.targetProfit != null) document.getElementById('re-add-profit').value = item.targetProfit;
    if(item.newPrice != null) document.getElementById('re-add-price').value = item.newPrice;
    const updateCheck = document.getElementById('re-add-update-existing-price'); if(updateCheck) updateCheck.checked = true;
    updateFisProfit('re-add');
  }

  const banner = document.getElementById('re-add-edit-banner'); if(banner) banner.style.display = 'flex';
  const addBtn = document.getElementById('re-add-btn'); if(addBtn) addBtn.textContent = '💾 Düzenlemeyi Kaydet';

  renderReceiptEditItems(); // düzenlenen satırı vurgulamak için yeniden çiz

  const productInput = document.getElementById('re-add-product');
  if(productInput) { productInput.scrollIntoView({ behavior: 'smooth', block: 'center' }); productInput.focus(); }
  showToast("Kalem düzenlemeniz için forma yüklendi. Geliş/satış fiyatı, yüzde, miktar — ne değiştirdiyseniz '💾 Düzenlemeyi Kaydet' butonuna basın.");
}

// checkFisProductMatch'in aynısı — sadece 're-add-' alanlarına ve bu modalın
// kendi tekrarlama uyarı kutusuna hitap edecek şekilde uyarlanmış hali.
function checkReceiptEditProductMatch() {
  const inputVal = document.getElementById('re-add-product').value.trim();
  const possibleCode = inputVal.split(' - ')[0].trim();
  const p = productsData[possibleCode];
  const exists = !!p;

  const priceFields = document.getElementById('re-add-price-fields');
  const priceNote = document.getElementById('re-add-price-note');
  const newFields = document.getElementById('re-add-new-fields');
  const existingUpdateWrap = document.getElementById('re-add-existing-update-check-wrap');

  if(!inputVal) {
    if(priceFields) priceFields.style.display = 'none';
    if(newFields) newFields.style.display = 'none';
    if(existingUpdateWrap) existingUpdateWrap.style.display = 'none';
  } else if(exists) {
    if(priceFields) priceFields.style.display = 'block';
    if(newFields) newFields.style.display = 'none';
    if(existingUpdateWrap) existingUpdateWrap.style.display = 'flex';
    if(priceNote) {
      priceNote.innerHTML = `<span style="display:flex; align-items:center; gap:10px;">${prodThumbHtml(p.code, 64)}<span>✏️ Bu ürün stokta kayıtlı — şu anki: Geliş ₺${formatMoney(p.costPrice||0)} · Satış ₺${formatMoney(p.price||0)}${p.vat!=null?' · KDV %'+p.vat:''}${p.targetProfit!=null?' · Kâr %'+p.targetProfit:''}. Piyasa fiyatı değiştiyse KDV/kâr oranını girip güncelleyebilirsiniz.</span></span>`;
      hydrateFisThumbs(priceNote);
    }
    const vatInput = document.getElementById('re-add-vat');
    const profitInput = document.getElementById('re-add-profit');
    const priceInput = document.getElementById('re-add-price');
    if(vatInput && !vatInput.value && p.vat != null) vatInput.value = p.vat;
    if(profitInput && !profitInput.value && p.targetProfit != null) profitInput.value = p.targetProfit;
    if(priceInput && !priceInput.value) priceInput.value = p.price != null ? p.price : '';
    updateFisProfit('re-add');
  } else {
    if(priceFields) priceFields.style.display = 'block';
    if(existingUpdateWrap) existingUpdateWrap.style.display = 'none';
    if(priceNote) priceNote.innerHTML = `ℹ️ Bu malzeme sistemde bulunamadı, <b>YENİ ÜRÜN</b> olarak sisteme kaydedilip bu fişe işlenecek. Barkod/birim/kategori bilgilerini de girin, satış fiyatını belirleyin:`;
    if(newFields) newFields.style.display = 'block';
  }

  const warnBox = document.getElementById('re-add-duplicate-warning');
  if(!warnBox) return;
  if(_reAddMatchDebounce) clearTimeout(_reAddMatchDebounce);
  if(!inputVal || exists) { warnBox.innerHTML = ''; warnBox.style.display = 'none'; return; }

  _reAddMatchDebounce = setTimeout(() => {
    const matches = findSimilarProducts(inputVal);
    if(matches.length === 0) { warnBox.innerHTML = ''; warnBox.style.display = 'none'; return; }
    warnBox.style.display = 'block';
    warnBox.innerHTML = `
      <div style="font-weight:600; margin-bottom:6px;">⚠️ Bu malzeme sistemde zaten kayıtlı olabilir. Gerçekten yeni bir ürün mü, yoksa aşağıdakinin üstüne mi ekleyelim?</div>
      ${matches.map(m => `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:5px 0; border-top:1px dashed var(--steel-line);">
          <span style="display:flex; align-items:center; gap:8px;">${prodThumbHtml(m.product.code, 56)}<span>${m.product.name} <small style="color:var(--steel); font-family:'IBM Plex Mono';">(${m.product.code}, stok: ${m.product.qty ?? 0})</small></span></span>
          <button type="button" class="sm-btn" style="flex-shrink:0;" onclick="selectReceiptEditSuggestion('${m.product.code}')">Üstüne Ekle</button>
        </div>
      `).join('')}
    `;
    hydrateFisThumbs(warnBox);
  }, 250);
}

function selectReceiptEditSuggestion(code) {
  const p = productsData[code];
  if(!p) return;
  document.getElementById('re-add-product').value = `${p.code} - ${p.name}`;
  checkReceiptEditProductMatch();
}

function renderReceiptEditItems() {
  const box = document.getElementById('re-items-list');
  if(!box) return;

  if(receiptEditItems.length === 0) {
    box.innerHTML = '<p style="color:var(--steel); font-size:12px; text-align:center; padding:10px 0;">Listede hiç kalem yok. Aşağıdan ekleyebilirsiniz.</p>';
  } else {
    box.innerHTML = receiptEditItems.map((it, idx) => `
      <div style="display:flex; align-items:center; gap:8px; padding:8px; border-bottom:1px solid var(--steel-line); flex-wrap:wrap; ${idx === reEditingIndex ? 'background:#FFF7E0; border-radius:6px; outline:2px solid var(--warning, #E0A800);' : ''}">
        <div style="flex:2; min-width:160px;">
          <strong>${it.name}</strong>${it.isNew ? ' <span style="color:var(--info); font-size:10px; font-weight:600;">(YENİ ÜRÜN' + (it.category ? ' — ' + it.category : '') + ')</span>' : ''}${idx === reEditingIndex ? ' <span style="color:#E0A800; font-size:10px; font-weight:600;">(DÜZENLENİYOR)</span>' : ''}<br>
          <small style="color:var(--steel); font-family:'IBM Plex Mono';">${it.isNew ? (it.code || 'Kod otomatik atanacak') : (it.code || '-')} ${it.unit ? '· ' + it.unit : ''}</small>
          ${it.isNew && it.price ? `<br><small style="color:var(--steel);">Satış: ₺${formatMoney(it.price)}${it.vat?' · KDV %'+it.vat:''}${it.targetProfit!=null && it.targetProfit!==''?' · Kâr %'+it.targetProfit:''}</small>` : ''}
          ${!it.isNew && it.updatePrices ? `<br><small style="color:var(--success);">↻ Geliş ₺${formatMoney(it.cost||0)}${it.newPrice!=null?' · Satış ₺'+formatMoney(it.newPrice):''}${it.vat!=null?' · KDV %'+it.vat:''}${it.targetProfit!=null?' · Kâr %'+it.targetProfit:''} stokta güncellenecek</small>` : ''}
        </div>
        <div style="width:90px;">
          <label style="font-size:9px; text-transform:uppercase; color:var(--steel);">Miktar</label>
          <input type="number" step="0.01" value="${it.qty}" oninput="updateReceiptEditItem(${idx}, 'qty', this.value)">
        </div>
        <div style="width:120px;">
          <label style="font-size:9px; text-transform:uppercase; color:var(--steel);">Alış Fiyatı</label>
          <input type="number" step="0.01" value="${it.cost || 0}" oninput="updateReceiptEditItem(${idx}, 'cost', this.value)">
        </div>
        <div style="width:100px;">
          <label style="font-size:9px; text-transform:uppercase; color:var(--steel);">İskonto (₺)</label>
          <input type="number" step="0.01" value="${it.discount || 0}" oninput="updateReceiptEditItem(${idx}, 'discount', this.value)">
        </div>
        <div id="re-line-total-${idx}" style="width:90px; text-align:right; font-family:'IBM Plex Mono'; font-weight:bold;">₺${formatMoney(Math.max(0, (Number(it.qty)||0) * (Number(it.cost)||0) - (Number(it.discount)||0)))}</div>
        <button type="button" class="btn btn-info btn-sm" style="width:auto; flex-shrink:0;" title="Geliş/satış fiyatı, yüzde, birim gibi tüm özellikleri düzenle" onclick="editReceiptEditItem(${idx})">✏️ Düzenle</button>
        <button type="button" class="btn btn-danger btn-sm" style="width:auto; flex-shrink:0;" onclick="removeReceiptEditItem(${idx})">🗑</button>
      </div>
    `).join('');
  }
  updateReceiptEditTotal();
}

function updateReceiptEditItem(idx, field, val) {
  if(!receiptEditItems[idx]) return;
  receiptEditItems[idx][field] = parseFloat(val) || 0;
  const lineTotal = Math.max(0, (Number(receiptEditItems[idx].qty)||0) * (Number(receiptEditItems[idx].cost)||0) - (Number(receiptEditItems[idx].discount)||0));
  receiptEditItems[idx].total = lineTotal;

  // Sadece ilgili satırın toplamını güncelle — tüm listeyi yeniden çizmiyoruz
  // ki kullanıcı yazarken input'un odağı (focus) kaybolmasın.
  const cell = document.getElementById(`re-line-total-${idx}`);
  if(cell) cell.textContent = '₺' + formatMoney(lineTotal);
  updateReceiptEditTotal();
}

function addReceiptEditItem() {
  const inputEl = document.getElementById('re-add-product');
  const inputVal = inputEl.value.trim();
  const qty = parseFloat(document.getElementById('re-add-qty').value);
  const costRaw = document.getElementById('re-add-cost').value;
  const costEntered = costRaw === '' ? null : parseFloat(costRaw);
  const discount = Math.max(0, parseFloat(document.getElementById('re-add-discount').value) || 0);

  if(!inputVal || isNaN(qty) || qty <= 0) {
    alert("Lütfen geçerli bir malzeme adı/kodu ve miktar girin.");
    return;
  }

  const possibleCode = inputVal.split(' - ')[0].trim();
  const p = productsData[possibleCode];

  let newEntry;
  if(p) {
    // Mevcut ürün
    const cost = (costEntered !== null && !isNaN(costEntered)) ? costEntered : Number(p.costPrice || 0);
    const updateCheckbox = document.getElementById('re-add-update-existing-price');
    const updatePrices = updateCheckbox ? updateCheckbox.checked : false;
    const vatRaw = document.getElementById('re-add-vat').value;
    const profitRaw = document.getElementById('re-add-profit').value;
    const newPriceRaw = document.getElementById('re-add-price').value;

    newEntry = { code: p.code, name: p.name, unit: p.unit || 'Adet', qty, cost, discount, isNew: false };
    if(updatePrices) {
      newEntry.updatePrices = true;
      if(vatRaw !== '') newEntry.vat = parseFloat(vatRaw) || 0;
      if(profitRaw !== '') newEntry.targetProfit = parseFloat(profitRaw) || 0;
      if(newPriceRaw !== '') newEntry.newPrice = Math.max(0, parseFloat(newPriceRaw) || 0);
    }

    // Düzenleme modundaysak (bir kalemin ✏️ Düzenle'sine basılmışsa), yeni bir satır
    // açmak yerine düzenlenen kalemin yerine koyuyoruz — kod farklı bir ürüne
    // değiştirilmiş olsa bile bu geçerli, çünkü "elle eşleştir" ile ürün de değişebilir.
    if(reEditingIndex !== null && receiptEditItems[reEditingIndex]) {
      receiptEditItems[reEditingIndex] = newEntry;
      resetReceiptAddForm();
      renderReceiptEditItems();
      return;
    }

    // Aynı mevcut üründen fişte zaten varsa ayrı satır açmak yerine miktarını artır.
    const existingIdx = receiptEditItems.findIndex(it => !it.isNew && it.code === p.code);
    if(existingIdx > -1) {
      receiptEditItems[existingIdx].qty = (Number(receiptEditItems[existingIdx].qty)||0) + qty;
      receiptEditItems[existingIdx].discount = (Number(receiptEditItems[existingIdx].discount)||0) + discount;
      if(updatePrices) Object.assign(receiptEditItems[existingIdx], newEntry, { qty: receiptEditItems[existingIdx].qty, discount: receiptEditItems[existingIdx].discount });
      resetReceiptAddForm();
      renderReceiptEditItems();
      return;
    }
  } else {
    // Tamamen yeni ürün — kaydedildiğinde sisteme tanımlanıp bu fişe işlenecek.
    const cost = (costEntered !== null && !isNaN(costEntered)) ? costEntered : 0;
    const rawBarcode = document.getElementById('re-add-barcode').value.trim();
    const vat = parseFloat(document.getElementById('re-add-vat').value) || 0;
    const profit = parseFloat(document.getElementById('re-add-profit').value) || 0;
    const price = parseFloat(document.getElementById('re-add-price').value) || 0;
    const unit = document.getElementById('re-add-unit').value;
    const category = document.getElementById('re-add-category').value;

    if(rawBarcode) {
      const usedElsewhere = receiptEditItems.some((it, i) => it.code === rawBarcode && i !== reEditingIndex);
      if(productsData[rawBarcode] || usedElsewhere) {
        alert(`'${rawBarcode}' barkodu zaten kullanılıyor. Lütfen kontrol edin.`);
        return;
      }
    }

    newEntry = {
      code: rawBarcode || null, name: inputVal, unit, category,
      qty, cost, discount, vat, targetProfit: profit, price, isNew: true
    };
  }

  if(reEditingIndex !== null && receiptEditItems[reEditingIndex]) {
    receiptEditItems[reEditingIndex] = newEntry;
  } else {
    receiptEditItems.push(newEntry);
  }
  resetReceiptAddForm();
  renderReceiptEditItems();
}

function removeReceiptEditItem(idx) {
  if(!confirm("Bu kalemi fişten kaldırmak istediğinize emin misiniz? Kaydettiğinizde bu kadar miktar stoktan geri düşülecek.")) return;
  receiptEditItems.splice(idx, 1);
  renderReceiptEditItems();
}

function updateReceiptEditTotal() {
  const total = receiptEditItems.reduce((sum, it) => sum + Math.max(0, (Number(it.qty)||0) * (Number(it.cost)||0) - (Number(it.discount)||0)), 0);
  const el = document.getElementById('re-total');
  if(el) el.textContent = formatMoney(total);
}

async function saveReceiptEdit() {
  if(currentRole !== 'admin') return;
  if(!receiptEditTarget) return;

  const { receiptId, date, original } = receiptEditTarget;
  const wholesalerName = original.wholesalerName || 'Bilinmeyen Toptancı';
  const editedBy = (getActorLabel());

  // 0) Listede "YENİ ÜRÜN" olarak eklenmiş kalemler varsa, önce bunları
  // gerçekten sisteme kaydet (barkod/kod çakışması varsa burada durur).
  const usedCodes = new Set(receiptEditItems.filter(it => it.code).map(it => it.code));
  const resolvedItems = [];
  try {
    for(const it of receiptEditItems) {
      if(it.isNew) {
        const code = await createNewProductRecord(it, editedBy + ' (Fiş Düzenleme: ' + wholesalerName + ')', usedCodes);
        usedCodes.add(code);
        resolvedItems.push(Object.assign({}, it, { code, isNew: false }));
      } else {
        resolvedItems.push(it);
      }
    }
  } catch(err) {
    alert("Yeni malzeme(ler) sisteme kaydedilirken hata oluştu: " + (err.message || err));
    return;
  }

  const newItems = resolvedItems.map(it => {
    const clean = Object.assign({}, it);
    clean.qty = Number(it.qty) || 0;
    clean.cost = Number(it.cost) || 0;
    clean.discount = Math.max(0, Number(it.discount) || 0);
    clean.total = Math.max(0, clean.qty * clean.cost - clean.discount);
    return clean;
  }).filter(it => it.qty > 0 && it.code);

  if(newItems.length === 0) {
    if(!confirm("Listede hiç kalem kalmadı. Bu fişi tamamen boşaltmak (tüm ürünleri stoktan geri düşmek) istediğinize emin misiniz?")) return;
  }

  const oldItems = original.items || [];
  const oldByCode = {};
  oldItems.forEach(it => { if(it.code) oldByCode[it.code] = (oldByCode[it.code]||0) + (Number(it.qty)||0); });
  const newByCode = {};
  newItems.forEach(it => { newByCode[it.code] = (newByCode[it.code]||0) + (Number(it.qty)||0); });

  const allCodes = new Set([...Object.keys(oldByCode), ...Object.keys(newByCode)]);
  const deltas = [];
  allCodes.forEach(code => {
    const delta = (newByCode[code]||0) - (oldByCode[code]||0);
    if(Math.abs(delta) > 0.0001) deltas.push({ code, delta });
  });

  // Kodlardan biri artık sistemde kayıtlı değilse (ürün silinmiş), stok
  // düzeltmesi güvenli yapılamayacağından işlemi başlatmadan durduruyoruz.
  for(const d of deltas) {
    if(!productsData[d.code]) {
      alert(`'${d.code}' kodlu ürün artık sistemde kayıtlı değil, stok düzeltmesi yapılamıyor. Değişikliği iptal edip tekrar deneyin.`);
      return;
    }
  }

  const newTotal = newItems.reduce((s,it) => s + it.total, 0);
  const oldTotal = Number(original.total) || 0;
  const totalDelta = newTotal - oldTotal;

  try {
    // 1) Stok miktarlarını eski/yeni fark üzerinden güncelle + hareket kaydı düş.
    for(const d of deltas) {
      await new Promise((resolve, reject) => {
        db.child(d.code).child('qty').transaction(cur => Number(cur||0) + d.delta, (error, committed) => {
          if(error) { reject(error); return; }
          if(committed) {
            logMovement(d.code, productsData[d.code].name, d.delta, 'MALZEME FİŞİ DÜZENLEME: ' + wholesalerName);
          }
          resolve();
        });
      });
    }

    // 2) Değişen/eklenen alış fiyatlarını güncel maliyet olarak stoğa yansıt.
    // Koruma: stoktaki geliş fiyatı bu fişin ESKİ fiyatından farklıysa (sonradan başka fişle/elle güncellenmiş)
    // daha yeni bilgiyi ezmeyiz.
    let skippedCost = 0;
    newItems.forEach(it => {
      if(!(it.cost > 0)) return;
      const cur = Number(productsData[it.code] && productsData[it.code].costPrice) || 0;
      const oldIt = oldItems.find(o => o.code === it.code);
      const oldCost = oldIt ? (Number(oldIt.cost) || 0) : 0;
      if(cur > 0 && oldIt && Math.abs(cur - oldCost) > 0.005 && Math.abs(cur - it.cost) > 0.005) { skippedCost++; return; }
      db.child(it.code).child('costPrice').set(it.cost);
    });

    // 2b) "Fiyat/kâr güncelle" işaretlenmiş mevcut ürünler için KDV/kâr/satış fiyatını da stoğa yansıt.
    newItems.forEach(item => {
      if(item.updatePrices) {
        const priceUpdates = {
          lastPriceUpdate: new Date().toISOString(),
          lastUpdatedBy: editedBy + ' (Fiş Düzenleme: ' + wholesalerName + ')'
        };
        let hasChange = false;
        if(item.vat !== undefined) { priceUpdates.vat = item.vat; hasChange = true; }
        if(item.targetProfit !== undefined) { priceUpdates.targetProfit = item.targetProfit; hasChange = true; }
        if(item.newPrice !== undefined) { priceUpdates.price = item.newPrice; hasChange = true; }
        if(item.brand !== undefined) { priceUpdates.brand = item.brand; hasChange = true; }
        if(hasChange) db.child(item.code).update(priceUpdates);
      }
    });

    // 3) Fiş kaydının kendisini güncelle.
    await dbGoodsReceipts.child(date).child(receiptId).update({
      items: newItems,
      total: newTotal,
      lastEditedAt: new Date().toISOString(),
      lastEditedBy: editedBy
    });

    // 4) Bu fiş toptancı borcuna işlenmişse, toplam farkını bakiyeye de yansıt.
    if(original.addedToDebt && Math.abs(totalDelta) > 0.0001 && original.wholesalerKey) {
      await new Promise((resolve) => {
        dbWholesalers.child(original.wholesalerKey).child('balance').transaction(cur => (cur||0) - totalDelta, (err2) => {
          if(!err2) {
            dbWholesalers.child(original.wholesalerKey).child('transactions').push({
              desc: 'Malzeme Fişi Düzenleme: ' + (original.fisNo || receiptId),
              amount: Math.abs(totalDelta),
              type: totalDelta > 0 ? 'borc' : 'odeme',
              date: new Date().toLocaleString('tr-TR')
            });
          }
          resolve();
        });
      });
    }

    dbNotifications.push({
      text: `Malzeme fişi düzenlendi: ${wholesalerName} (${date}) — ${editedBy} tarafından güncellendi.`,
      time: new Date().toLocaleTimeString('tr-TR', {hour:'2-digit', minute:'2-digit'}),
      by: editedBy // hangi cihazdan/kim tarafından yapıldığı
    });

    showToast("Fiş güncellendi, stok ve bakiye farka göre düzeltildi!" + (skippedCost ? " (" + skippedCost + " ürünün stoktaki geliş fiyatı daha yeni olduğu için ezilmedi)" : ""));
    closeReceiptEditModal();
  } catch(err) {
    alert("Fiş güncellenirken hata oluştu: " + (err.message || err));
  }
}


function openWholesalerEdit(key) {
  if(currentRole !== 'admin') return;
  const w = wholesalersData[key];
  if(!w) return;
  document.getElementById('we-key').value = key;
  document.getElementById('we-name').value = w.name || '';
  document.getElementById('we-contact').value = w.contact || '';
  document.getElementById('we-phone').value = w.phone || '';
  document.getElementById('we-whatsapp').value = w.whatsapp || '';
  document.getElementById('we-category').value = w.category || 'Genel';
  document.getElementById('we-day').value = w.day || 'Belirsiz';
  document.getElementById('we-payment-term').value = w.paymentTerm || 'Peşin';
  document.getElementById('we-tax').value = w.tax || '';
  document.getElementById('we-iban').value = w.iban || '';
  document.getElementById('we-address').value = w.address || '';
  document.getElementById('we-notes').value = w.notes || '';
  document.getElementById('we-status').value = w.status || 'aktif';
  document.getElementById('wholesaler-edit-modal').style.display = 'flex';
}

function closeWholesalerEdit() {
  document.getElementById('wholesaler-edit-modal').style.display = 'none';
}

function saveWholesalerEdit() {
  if(currentRole !== 'admin') return;
  const key = document.getElementById('we-key').value;
  const name = document.getElementById('we-name').value.trim();
  const contact = document.getElementById('we-contact').value.trim();
  const phone = document.getElementById('we-phone').value.trim();
  const whatsapp = document.getElementById('we-whatsapp').value.trim();
  const category = document.getElementById('we-category').value;
  const day = document.getElementById('we-day').value;
  const paymentTerm = document.getElementById('we-payment-term').value;
  const tax = document.getElementById('we-tax').value.trim();
  const iban = document.getElementById('we-iban').value.trim();
  const address = document.getElementById('we-address').value.trim();
  const notes = document.getElementById('we-notes').value.trim();
  const status = document.getElementById('we-status').value;

  if(!key) return;
  if(!name) { alert("Firma adı boş olamaz."); return; }

  dbWholesalers.child(key).update({
    name, contact, phone, whatsapp, category, day, paymentTerm, tax, iban, address, notes, status
  }, (err) => {
    if(!err) {
      showToast("Toptancı bilgileri güncellendi.");
      closeWholesalerEdit();
    } else {
      alert("Güncellenemedi: " + err.message);
    }
  });
}

// ============================================================
// ÜRÜN GRUPLAMA MOTORU — "Dirsek 50", "Dirsek 70", "Dirsek 100" gibi aynı
// ana isme sahip, sadece ölçüsü/ebadı farklı ürünleri tek bir "Dirsek"
// başlığı altında toplayıp açılıp kapanabilir hâle getirir. Hem Ana Stok
// ızgarasında hem de Kataloglar > Hızlı Ara sonuçlarında AYNI motor
// kullanılır (tek dişli sistemi).
// ============================================================
let gridGroupExpanded = new Set();

// Bir ürün adının son kelimesi rakam içeriyorsa (50, 70, 1/2, 280ml, XL-200 vb.)
// bunu "ölçü/ebat" olarak, geri kalanını da "ana isim" olarak ayırır.
function extractProductSizeSuffix(name) {
  const tokens = (name || '').toString().trim().split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return null;
  const last = tokens[tokens.length - 1];
  if (!/\d/.test(last)) return null;
  const baseLabel = tokens.slice(0, -1).join(' ');
  const baseKey = normalizeProductName(baseLabel);
  if (!baseKey) return null;
  return { baseLabel, baseKey, sizeLabel: last };
}

// "50", "1/2", "70mm" gibi ölçüleri sayısal olarak (küçükten büyüğe) sıralar.
function naturalSizeCompare(a, b) {
  const numOf = (s) => {
    const m = (s || '').replace(',', '.').match(/[\d.]+/);
    return m ? parseFloat(m[0]) : NaN;
  };
  const na = numOf(a), nb = numOf(b);
  if (!isNaN(na) && !isNaN(nb) && na !== nb) return na - nb;
  return (a || '').localeCompare(b || '', 'tr');
}

// Verilen ürün listesini { type:'single', product } veya
// { type:'group', baseKey, baseLabel, items:[...] } girdilerine dönüştürür.
// Bir ana isim altında EN AZ 2 farklı ölçü varsa grup oluşturulur; tek başına
// kalan ürünler normal kart olarak görünmeye devam eder.
function groupProductsForDisplay(products) {
  const buckets = {};
  const suffixByCode = new Map();

  products.forEach(p => {
    const info = extractProductSizeSuffix(p.name);
    suffixByCode.set(p.code, info);
    if (info) {
      if (!buckets[info.baseKey]) buckets[info.baseKey] = { baseLabel: info.baseLabel, items: [] };
      buckets[info.baseKey].items.push(p);
    }
  });

  const usedCodes = new Set();
  const entries = [];

  products.forEach(p => {
    if (usedCodes.has(p.code)) return;
    const info = suffixByCode.get(p.code);
    const bucket = info ? buckets[info.baseKey] : null;

    if (bucket && bucket.items.length >= 2) {
      bucket.items.forEach(it => usedCodes.add(it.code));
      const sortedItems = bucket.items.slice().sort((a, b) => {
        const sa = suffixByCode.get(a.code)?.sizeLabel || '';
        const sb = suffixByCode.get(b.code)?.sizeLabel || '';
        return naturalSizeCompare(sa, sb);
      });
      entries.push({ type: 'group', baseKey: info.baseKey, baseLabel: bucket.baseLabel, items: sortedItems });
    } else {
      usedCodes.add(p.code);
      entries.push({ type: 'single', product: p });
    }
  });

  return entries;
}

// Tek bir ürün kartının HTML'ini üretir (hem tekil ürünler hem de bir grubun
// içindeki her ölçü için AYNI fonksiyon kullanılır — kod tekrarını önler).
// Sayıya güvenli çevirme: "12,5" / boş / bozuk değer → sayı ya da 0 (tek bir bozuk kayıt tüm toplamı NaN yapmasın)
function safeNum(v) {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  if (v === null || v === undefined || v === '') return 0;
  const n = parseTrNumber(v);
  return (n !== null && isFinite(n)) ? n : 0;
}
// Envanter maliyeti: geliş fiyatı varsa o, yoksa (boş/0) satış fiyatı — kart ve toplam aynı kuralı kullanır
function getEffectiveCost(p) {
  const c = safeNum(p.costPrice);
  return c > 0 ? c : safeNum(p.price);
}

function renderProductCard(p, canEdit, isAdmin) {
  const isLow = p.qty <= 5;
  const hasCostPrice = safeNum(p.costPrice) > 0;
  const effectiveCost = getEffectiveCost(p);
  const itemInventoryValue = safeNum(p.qty) * effectiveCost;

  let editActions = '';
  if (canEdit) {
    editActions = `
      <div style="display:flex; justify-content:space-between; margin-top:10px; border-top:1px solid var(--steel-line); padding-top:8px;">
        <button class="sm-btn" onclick="openEditModal('${p.code}')">✏️ Düzenle</button>
        ${isAdmin ? `<button class="sm-btn" onclick="deleteProduct('${p.code}')" style="color:var(--rust);">🗑️ Sil</button>` : ''}
      </div>
    `;
  }

  return `
    <div class="tag ${isLow ? 'low' : ''}" id="card-${p.code}">
      <div class="tag-header">
        <div>
          <div class="tag-title">${p.name}</div>
          <div class="tag-code">${p.code}</div>
          ${p.returnCode ? `<div class="tag-code" style="margin-top:2px;">🔁 İade Kodu: <b style="color:var(--charcoal); letter-spacing:1px;">${p.returnCode}</b></div>` : ''}
          <div class="tag-code" style="margin-top:2px;">${p.category || 'Belirtilmedi'}${p.brand ? ` • <span style="color:var(--charcoal-soft, var(--charcoal)); font-weight:600;">${p.brand}</span>` : ''}${p.location ? ` <span class="location-badge" onclick="goToLocation('${p.location}')">📍 ${p.location}</span>` : ''}</div>
        </div>
        <div style="display:flex; flex-direction:column; gap:4px; align-items:flex-end; flex-shrink:0;">
          <button class="sm-btn" onclick="printQR('${p.code}')" ${!canEdit ? 'style="display:none;"' : ''}>🖨️ Yazdır</button>
          <button class="sm-btn" onclick="printBarcodeLabel('${p.code}')" ${!canEdit ? 'style="display:none;"' : ''}>🏷️ Barkod Yazıcı</button>
        </div>
      </div>

      <div class="product-photo" id="photo-${p.code}"><span class="photo-placeholder">📷</span></div>
      <button class="qr-toggle-link" onclick="toggleQR('${p.code}')">🔳 Karekodu Görüntüle</button>
      <div class="qr-box-mini hidden" id="grid-qr-${p.code}"></div>

      <div class="price-info-box">
         <span>Birim Fiyatı: <strong style="color:var(--charcoal);font-size:13px;">₺${formatMoney(p.price || 0)}</strong></span>
         <button class="sm-btn" onclick="updatePrice('${p.code}')" ${!isAdmin ? 'style="display:none;"' : ''}>Güncelle</button>
      </div>
      ${isAdmin ? `
      <div style="font-size:10px; color:var(--steel); margin:-6px 0 8px; display:flex; justify-content:space-between; align-items:center;">
        <span>Envanter Değeri: <b style="color:var(--charcoal);">₺${formatMoney(itemInventoryValue)}</b></span>
        ${!hasCostPrice && p.qty > 0 ? `<span style="color:var(--rust); font-weight:600;" title="Bu üründe geliş/maliyet fiyatı girilmemiş, hesaplamada satış fiyatı kullanılıyor.">⚠️ Maliyet girilmemiş</span>` : ''}
      </div>` : ''}

      <div class="qty-control">
        <button class="qty-btn" onclick="updateQty('${p.code}', -1)" ${!canEdit ? 'disabled' : ''}>-</button>
        <div class="qty-val">${p.qty} <span style="font-size:10px;font-family:'Inter';color:var(--steel);">${p.unit || 'Adet'}</span></div>
        <button class="qty-btn" onclick="updateQty('${p.code}', 1)" ${!canEdit ? 'disabled' : ''}>+</button>
      </div>
      ${(typeof currentRole !== 'undefined' && (currentRole === 'admin' || currentRole === 'staff')) ? `
      <button type="button" class="card-cart-btn" data-code="${p.code}" onclick="addStockItemToCart('${p.code}')" ${safeNum(p.qty) <= 0 ? 'disabled' : ''}>${safeNum(p.qty) <= 0 ? 'Stokta yok' : '🛒 Sepete Ekle'}</button>` : ''}
      ${editActions}
    </div>
  `;
}

// Bir grup başlığının (örn. "Dirsek") kapalı/açık HTML'ini üretir.
function renderProductGroupCard(entry, canEdit, isAdmin) {
  const { baseKey, baseLabel, items } = entry;
  const isOpen = gridGroupExpanded.has(baseKey);
  const totalQty = items.reduce((s, p) => s + (parseFloat(p.qty) || 0), 0);
  const prices = items.map(p => parseFloat(p.price) || 0);
  const minPrice = Math.min(...prices), maxPrice = Math.max(...prices);
  const priceRange = minPrice === maxPrice ? `₺${formatMoney(minPrice)}` : `₺${formatMoney(minPrice)} – ₺${formatMoney(maxPrice)}`;
  const anyLow = items.some(p => p.qty <= 5);

  return `
    <div class="group-card ${anyLow ? 'low' : ''}" id="group-${baseKey}">
      <div class="group-header" onclick="toggleGridGroup('${baseKey}')">
        <div>
          <div class="group-title">📦 ${baseLabel} <span style="font-weight:600; color:var(--steel); font-size:12px;">(${items.length} ölçü)</span></div>
          <div class="group-meta">Toplam Stok: <b>${totalQty}</b> ${items[0]?.unit || 'Adet'} • Fiyat Aralığı: <b>${priceRange}</b>${items[0]?.brand ? ` • ${items[0].brand}` : ''}</div>
        </div>
        <div class="group-caret ${isOpen ? 'open' : ''}">▶</div>
      </div>
      ${isOpen ? `<div class="group-items">${items.map(p => renderProductCard(p, canEdit, isAdmin)).join('')}</div>` : ''}
    </div>
  `;
}

function renderGrid() {
  const grid = document.getElementById('grid');
  const search = document.getElementById('search').value.toLowerCase();
  const sortBy = document.getElementById('sort-select').value;
  const brandFilterEl = document.getElementById('brand-filter');
  const brandFilter = brandFilterEl ? brandFilterEl.value : '';
  const groupFilterEl = document.getElementById('group-filter');
  const groupFilter = groupFilterEl ? groupFilterEl.value : '';

  // "🗂️ Tüm Ana Gruplar" filtresini stoktaki ürünlerde gerçekten kullanılan
  // kategorilerden (Ana Grup) canlı olarak doldur — seçili değeri korur.
  if (groupFilterEl) {
    const distinctGroups = Array.from(new Set(Object.values(productsData).map(p => p.category).filter(c => c && c !== 'Diğer'))).sort((a, b) => a.localeCompare(b, 'tr-TR'));
    const currentGroupVal = groupFilterEl.value;
    groupFilterEl.innerHTML = '<option value="">🗂️ Tüm Ana Gruplar</option>' + distinctGroups.map(g => `<option value="${g}">${g}</option>`).join('');
    groupFilterEl.value = currentGroupVal;
  }

  if (search !== lastGridSearch) {
    gridCurrentPage = 1;
    lastGridSearch = search;
  }

  let count = 0, units = 0, value = 0;
  const badRecords = [];
  const canEdit = (currentRole === 'admin' || currentRole === 'staff');
  const isAdmin = (currentRole === 'admin');

  let matchedProducts = [];
  Object.values(productsData).forEach(p => {
    const pName = p.name ? p.name.toLowerCase() : '';
    const pCat = p.category ? p.category.toLowerCase() : '';
    const pCode = p.code ? p.code.toLowerCase() : '';
    const pLoc = p.location ? p.location.toLowerCase() : '';
    const pBrand = p.brand ? p.brand.toLowerCase() : '';

    if (brandFilter && p.brand !== brandFilter) return;
    if (groupFilter && p.category !== groupFilter) return;
    if (!productPassesWholesalerFilter(p)) return;
    if (productMatchesQuery(p, search)) {
      count++;
      units += safeNum(p.qty);
      value += safeNum(p.qty) * getEffectiveCost(p);
      // Sayı olarak okunamayan miktar/fiyat alanı olan kayıtları tespit et (toplamlara 0 olarak katılır)
      const unreadable = (v) => v !== null && v !== undefined && v !== '' && !(typeof v === 'number' ? isFinite(v) : parseTrNumber(v) !== null);
      if (unreadable(p.qty) || unreadable(p.costPrice) || unreadable(p.price)) badRecords.push(p);
      matchedProducts.push(p);
    }
  });

  // ÖZET KUTULARI: kart çiziminden önce yazılır; böylece tek bir bozuk kayıt çizimi bozsa bile toplamlar görünür
  document.getElementById('sum-count').textContent = count;
  document.getElementById('sum-units').textContent = units.toFixed(1);
  document.getElementById('sum-value').textContent = isAdmin ? ("₺" + formatMoney(value)) : "***";
  const warnEl = document.getElementById('sum-warn');
  const setGridWarn = (lines) => {
    if (!warnEl) return;
    if (isAdmin && lines.length) { warnEl.innerHTML = lines.join('<br>'); warnEl.style.display = 'block'; }
    else { warnEl.innerHTML = ''; warnEl.style.display = 'none'; }
  };
  const warnLines = [];
  if (badRecords.length) {
    const esc = (t) => String(t).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
    const names = badRecords.slice(0, 5).map(p => `${esc(p.name || '?')} (${esc(p.code)})`).join(', ');
    warnLines.push(`⚠️ ${badRecords.length} üründe miktar/fiyat sayı olarak okunamıyor, toplamlara 0 olarak katıldı: ${names}${badRecords.length > 5 ? ' ...' : ''}. Bu ürünleri ✏️ Düzenle ile düzeltin.`);
  }
  setGridWarn(warnLines);

  // Sıralama
  switch(sortBy) {
    case 'name-asc': matchedProducts.sort((a,b) => (a.name || '').localeCompare(b.name || '', 'tr')); break;
    case 'name-desc': matchedProducts.sort((a,b) => (b.name || '').localeCompare(a.name || '', 'tr')); break;
    case 'price-asc': matchedProducts.sort((a,b) => (a.price || 0) - (b.price || 0)); break;
    case 'price-desc': matchedProducts.sort((a,b) => (b.price || 0) - (a.price || 0)); break;
    case 'qty-asc': matchedProducts.sort((a,b) => (a.qty || 0) - (b.qty || 0)); break;
    case 'qty-desc': matchedProducts.sort((a,b) => (b.qty || 0) - (a.qty || 0)); break;
    case 'value-desc': matchedProducts.sort((a,b) => (safeNum(b.qty) * getEffectiveCost(b)) - (safeNum(a.qty) * getEffectiveCost(a))); break;
    case 'category-asc': matchedProducts.sort((a,b) => (a.category || '').localeCompare(b.category || '', 'tr')); break;
    default: break;
  }

  // Aynı ana isme sahip, sadece ölçüsü farklı ürünleri (Dirsek 50/70/100 gibi)
  // tek bir açılır/kapanır başlık altında topluyoruz. Gruplama, sayfalama
  // uygulanmadan ÖNCE tüm filtrelenmiş listede yapılır — böylece bir grubun
  // ölçüleri sayfa sınırında ikiye bölünmez.
  let displayEntries;
  try {
    displayEntries = groupProductsForDisplay(matchedProducts);
  } catch (e) {
    console.error('Ürün gruplama hatası, düz liste gösteriliyor:', e);
    displayEntries = matchedProducts.map(p => ({ type: 'single', product: p }));
  }
  const renderFailures = [];

  const visibleCount = Math.min(displayEntries.length, gridCurrentPage * GRID_PAGE_SIZE);
  const pageEntries = displayEntries.slice(0, visibleCount);
  const matchedCodes = [];

  const htmlParts = [];

  pageEntries.forEach(entry => {
    try {
      if (entry.type === 'group') {
        const html = renderProductGroupCard(entry, canEdit, isAdmin);
        entry.items.forEach(p => { if (p && p.code) matchedCodes.push(p.code); });
        htmlParts.push(html);
      } else {
        const html = renderProductCard(entry.product, canEdit, isAdmin);
        if (entry.product && entry.product.code) matchedCodes.push(entry.product.code);
        htmlParts.push(html);
      }
    } catch (e) {
      console.error('Ürün kartı çizilemedi:', entry, e);
      const bad = entry.type === 'group' ? entry.baseLabel : (entry.product && (entry.product.name || entry.product.code));
      renderFailures.push(String(bad || '?'));
    }
  });

  grid.innerHTML = htmlParts.join('');

  const moreWrap = document.getElementById('grid-load-more-wrap');
  if (moreWrap) {
    const remaining = displayEntries.length - visibleCount;
    if (remaining > 0) {
      moreWrap.innerHTML = `<button class="btn btn-dark" style="width:auto; padding:10px 24px;" onclick="gridCurrentPage++; renderGrid();">⬇️ Daha Fazla Göster (${remaining} kalem daha)</button>`;
    } else {
      moreWrap.innerHTML = '';
    }
  }

  matchedCodes.forEach(code => {
    try { loadProductImageIntoCard(code); } catch (e) { console.error('Ürün fotoğrafı yüklenemedi:', code, e); }
  });

  if (renderFailures.length) {
    warnLines.push(`⚠️ ${renderFailures.length} ürün ekranda çizilemedi (tarayıcı konsolunda ayrıntı var): ${renderFailures.slice(0, 5).join(', ')}${renderFailures.length > 5 ? ' ...' : ''}. Bu kayıtlar bozuk olabilir.`);
    setGridWarn(warnLines);
  }
}


// ============================================================
// KATALOG MODÜLÜ — Marka katalogları (PDF), tekil ürün fişleri,
// boru tipi/boyut sistemi, katalogdan hızlı arama ve fiyatlandırma paneli.
// ============================================================

// Firebase anahtarı olarak yasak olan karakterleri (. # $ [ ] /) temizler;
// marka adının kendisini (Türkçe karakterler dahil) bozmadan sadece bunu yapar.
function sanitizeFirebaseKey(str) {
  return (str || '').toString().replace(/[.#$\[\]\/]/g, '-').trim() || 'diger';
}

// Katalog sekmesi her açıldığında listeleri ve dropdown'ları tazeler.
function initKatalogTab() {
  populateBrandSelect('katalog-single-brand');
  populateBrandSelect('kp-brand');
  populateBrandSelect('pipe-size-brand');
  renderBrandCatalogList();
  renderSingleReceipts();
  renderPipeTypesList();
  renderAiHistoryList();
  const searchEl = document.getElementById('katalog-search');
  if (searchEl) searchEl.value = '';
  renderKatalogSearchResults();
}

function populateProductDatalist(datalistId) {
  const dl = document.getElementById(datalistId);
  if (!dl) return;
  dl.innerHTML = '';
  Object.values(productsData).forEach(p => {
    const opt = document.createElement('option');
    opt.value = `${p.code} - ${p.name}`;
    dl.appendChild(opt);
  });
}

// ---------- 1) MARKA KATALOGLARI (PDF) ----------

function renderBrandCatalogList() {
  const box = document.getElementById('katalog-brand-list');
  if (!box) return;
  const brands = currentBrandList();
  if (brands.length === 0) {
    box.innerHTML = `<p style="font-size:12px; color:var(--steel); text-align:center; padding:14px 0;">Henüz marka tanımlanmadı — "Marka İskonto/KDV Ayarları" panelinden marka ekleyin.</p>`;
    return;
  }
  box.innerHTML = brands.map(brand => {
    const brandKey = sanitizeFirebaseKey(brand);
    const pdfs = catalogPdfsData[brandKey] || {};
    const pdfEntries = Object.entries(pdfs);
    return `
      <div style="border:1px solid var(--steel-line); border-radius:8px; padding:10px; margin-bottom:10px;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <strong>${brand}</strong>
          <button type="button" class="btn btn-primary btn-sm" style="width:auto;" onclick="openKatalogPdfUploadModal('${brand.replace(/'/g, "\\'")}')">+ PDF Yükle</button>
        </div>
        ${pdfEntries.length === 0
          ? `<p style="font-size:11px; color:var(--steel); margin:6px 0 0;">Bu markaya henüz katalog yüklenmedi.</p>`
          : pdfEntries.map(([pdfId, p]) => `
              <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 0; border-top:1px dashed var(--steel-line); font-size:12px; gap:6px; flex-wrap:wrap;">
                <span style="cursor:pointer; color:var(--info); text-decoration:underline;" onclick="openKatalogPdfPreview('${brandKey}','${pdfId}')">📄 ${p.name} <small style="color:var(--steel);">(${p.sizeKB||0} KB · ${new Date(p.uploadedAt).toLocaleDateString('tr-TR')}${p.uploadedBy ? ' · 📱 ' + p.uploadedBy : ''})</small></span>
                <span style="display:flex; gap:6px;">
                  <button type="button" class="btn btn-success btn-sm" style="width:auto;" onclick="readCatalogPdfWithAI('${brandKey}','${pdfId}')">🤖 AI ile Oku</button>
                  <button type="button" class="btn btn-danger btn-sm" style="width:auto;" onclick="deleteCatalogPdf('${brandKey}','${pdfId}')">🗑</button>
                </span>
              </div>
            `).join('')
        }
      </div>
    `;
  }).join('');
}

let katalogPdfUploadBrand = null;

function openKatalogPdfUploadModal(brand) {
  if (currentRole !== 'admin' && currentRole !== 'staff') { alert("Yetkiniz yok!"); return; }
  katalogPdfUploadBrand = brand;
  document.getElementById('katalog-pdf-upload-brand-label').textContent = brand;
  document.getElementById('katalog-pdf-name').value = '';
  document.getElementById('katalog-pdf-file').value = '';
  const statusEl = document.getElementById('katalog-pdf-upload-status');
  statusEl.style.display = 'none';
  document.getElementById('katalog-pdf-upload-modal').style.display = 'flex';
}

function closeKatalogPdfUploadModal() {
  document.getElementById('katalog-pdf-upload-modal').style.display = 'none';
  katalogPdfUploadBrand = null;
}

async function uploadCatalogPdf(event) {
  const file = event.target.files[0];
  if (!file) return;
  const nameInput = document.getElementById('katalog-pdf-name');
  const name = nameInput.value.trim() || file.name.replace(/\.pdf$/i, '');
  const statusEl = document.getElementById('katalog-pdf-upload-status');
  const sizeKB = Math.round(file.size / 1024);

  if (sizeKB > 2048) {
    if (!confirm(`Bu PDF ${sizeKB} KB (2 MB üzeri). Firebase'e base64 olarak kaydetmek yavaş olabilir ve veritabanı boyutunu hızla büyütür. Mümkünse dosyayı sıkıştırıp küçültmenizi öneririz. Yine de devam etmek istiyor musunuz?`)) {
      event.target.value = '';
      return;
    }
  }

  statusEl.style.display = 'block';
  statusEl.style.color = '#F59E0B';
  statusEl.textContent = "Yükleniyor, lütfen bekleyin...";

  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = e => reject(e);
      reader.readAsDataURL(file);
    });

    const brandKey = sanitizeFirebaseKey(katalogPdfUploadBrand);
    const newRef = dbCatalogPdfs.child(brandKey).push();
    await newRef.set({
      name, brand: katalogPdfUploadBrand, data: dataUrl, sizeKB,
      uploadedAt: new Date().toISOString(),
      uploadedBy: getActorLabel()
    });

    statusEl.style.color = '#10B981';
    statusEl.textContent = "✅ Katalog kaydedildi.";
    showToast(`"${name}" kataloğu ${katalogPdfUploadBrand} markasına eklendi.`);
    setTimeout(() => closeKatalogPdfUploadModal(), 800);
  } catch (err) {
    statusEl.style.color = '#EF4444';
    statusEl.textContent = "❌ Yüklenemedi: " + err.message;
  } finally {
    event.target.value = '';
  }
}

function deleteCatalogPdf(brandKey, pdfId) {
  if (currentRole !== 'admin') { alert("Yetkiniz yok!"); return; }
  if (!confirm("Bu katalog PDF'ini kalıcı olarak silmek istiyor musunuz?")) return;
  dbCatalogPdfs.child(brandKey).child(pdfId).remove(() => showToast("Katalog silindi."));
}

function openKatalogPdfPreview(brandKey, pdfId) {
  const p = (catalogPdfsData[brandKey] || {})[pdfId];
  if (!p) return;
  document.getElementById('katalog-pdf-preview-title').textContent = `${p.brand} — ${p.name}`;
  document.getElementById('katalog-pdf-preview-frame').src = p.data;
  document.getElementById('katalog-pdf-preview-modal').style.display = 'flex';
}

function closeKatalogPdfPreview() {
  document.getElementById('katalog-pdf-preview-modal').style.display = 'none';
  document.getElementById('katalog-pdf-preview-frame').src = '';
}

// ---------- 2) TEKİL ÜRÜN FİŞLERİ ----------

async function uploadSingleReceipt(event) {
  if (currentRole !== 'admin' && currentRole !== 'staff') { alert("Yetkiniz yok!"); event.target.value = ''; return; }
  const file = event.target.files[0];
  if (!file) return;

  const name = document.getElementById('katalog-single-name').value.trim();
  if (!name) { alert("Lütfen önce ürün adını girin."); event.target.value = ''; return; }

  const brand = document.getElementById('katalog-single-brand').value;
  const barcode = document.getElementById('katalog-single-barcode').value.trim();
  const catalogPrice = parseFloat(document.getElementById('katalog-single-price').value) || 0;
  const note = document.getElementById('katalog-single-note').value.trim();
  const statusEl = document.getElementById('katalog-single-status');
  statusEl.style.display = 'block';
  statusEl.style.color = '#F59E0B';
  statusEl.textContent = "Kaydediliyor...";

  try {
    let fileData;
    if (file.type === 'application/pdf') {
      const sizeKB = Math.round(file.size / 1024);
      if (sizeKB > 2048 && !confirm(`Bu PDF ${sizeKB} KB (2 MB üzeri). Devam edilsin mi?`)) {
        event.target.value = ''; statusEl.style.display = 'none'; return;
      }
      fileData = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = e => reject(e);
        reader.readAsDataURL(file);
      });
    } else {
      fileData = await compressImageFile(file, 900, 0.7);
    }

    const newRef = dbCatalogMeta.push();
    await newRef.set({
      name, brand: brand || null, barcode: barcode || null, catalogPrice,
      note: note || null, photo: fileData, fileType: file.type,
      createdAt: new Date().toISOString(),
      createdBy: getActorLabel()
    });

    statusEl.style.color = '#10B981';
    statusEl.textContent = "✅ Fiş kaydedildi.";
    ['katalog-single-name', 'katalog-single-barcode', 'katalog-single-price', 'katalog-single-note'].forEach(id => document.getElementById(id).value = '');
    showToast(`"${name}" fişi kaydedildi.`);
  } catch (err) {
    statusEl.style.color = '#EF4444';
    statusEl.textContent = "❌ Kaydedilemedi: " + err.message;
  } finally {
    event.target.value = '';
  }
}

function renderSingleReceipts() {
  const box = document.getElementById('katalog-single-list');
  if (!box) return;
  const entries = Object.entries(catalogMetaData).sort((a, b) => new Date(b[1].createdAt) - new Date(a[1].createdAt));
  if (entries.length === 0) {
    box.innerHTML = `<p style="font-size:12px; color:var(--steel); text-align:center; padding:10px 0;">Henüz tekil ürün fişi kaydedilmedi.</p>`;
    return;
  }
  box.innerHTML = entries.map(([id, m]) => `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 0; border-top:1px dashed var(--steel-line); font-size:12px;">
      <span>
        <strong>${m.name}</strong> ${m.brand ? `<small style="color:var(--steel);">(${m.brand})</small>` : ''}
        ${m.catalogPrice ? `<br><small style="color:var(--steel);">Katalog Fiyatı: ₺${formatMoney(m.catalogPrice)}</small>` : ''}
        ${m.createdBy ? `<br><small style="color:var(--info);">📱 ${m.createdBy}</small>` : ''}
      </span>
      <span style="display:flex; gap:6px; flex-shrink:0;">
        <button type="button" class="btn btn-info btn-sm" style="width:auto;" onclick="viewSingleReceiptFile('${id}')">👁</button>
        <button type="button" class="btn btn-success btn-sm" style="width:auto;" onclick="openKatalogPricingModalFromMeta('${id}')">💰</button>
        <button type="button" class="btn btn-danger btn-sm" style="width:auto;" onclick="deleteSingleReceipt('${id}')">🗑</button>
      </span>
    </div>
  `).join('');
}

function viewSingleReceiptFile(id) {
  const m = catalogMetaData[id];
  if (!m) return;
  if (m.fileType === 'application/pdf') {
    document.getElementById('katalog-pdf-preview-title').textContent = m.name;
    document.getElementById('katalog-pdf-preview-frame').src = m.photo;
    document.getElementById('katalog-pdf-preview-modal').style.display = 'flex';
  } else {
    openImageModal(m.photo);
  }
}

function deleteSingleReceipt(id) {
  if (currentRole !== 'admin') { alert("Yetkiniz yok!"); return; }
  if (!confirm("Bu fişi kalıcı olarak silmek istiyor musunuz?")) return;
  dbCatalogMeta.child(id).remove(() => showToast("Fiş silindi."));
}

// ---------- 3) FİYATLANDIRMA PANELİ ----------

let katalogPricingContext = null; // { sourceType: 'meta'|'existing'|'search', name, brand, cost, existingCode? }

function openKatalogPricingModal(ctx) {
  if (currentRole !== 'admin' && currentRole !== 'staff') { alert("Yetkiniz yok!"); return; }
  katalogPricingContext = ctx;
  document.getElementById('kp-product-name').textContent = ctx.name || '';
  populateBrandSelect('kp-brand', ctx.brand || '');
  document.getElementById('kp-cost').value = ctx.cost || '';
  const discEl = document.getElementById('kp-discount'); discEl.value = ''; discEl.dataset.auto = '';
  const vatEl = document.getElementById('kp-vat'); vatEl.value = ''; vatEl.dataset.auto = '';
  const profitEl = document.getElementById('kp-profit'); profitEl.value = ''; profitEl.dataset.auto = '';
  document.getElementById('kp-unit').value = 'Adet';
  document.getElementById('kp-existing-search').value = ctx.existingCode ? `${ctx.existingCode} - ${ctx.name}` : '';
  populateProductDatalist('katalog-existing-product-list');
  updateKatalogPricing();
  document.getElementById('katalog-pricing-modal').style.display = 'flex';
}

function openKatalogPricingModalFromMeta(id) {
  const m = catalogMetaData[id];
  if (!m) return;
  openKatalogPricingModal({ sourceType: 'meta', sourceId: id, name: m.name, brand: m.brand, cost: m.catalogPrice });
}

function openKatalogPricingModalFromProduct(code) {
  const p = productsData[code];
  if (!p) return;
  openKatalogPricingModal({ sourceType: 'existing', name: p.name, brand: p.brand, cost: p.costPrice, existingCode: code });
}

function closeKatalogPricingModal() {
  document.getElementById('katalog-pricing-modal').style.display = 'none';
  katalogPricingContext = null;
}

function updateKatalogPricing() {
  const brand = document.getElementById('kp-brand').value;
  const box = document.getElementById('kp-calc-box');

  // Marka seçilince, kullanıcı henüz elle değiştirmediyse iskonto/KDV/kâr'ı marka
  // varsayılanından otomatik doldur (üzerine yazılabilir).
  if (brand && brandSettingsData[brand]) {
    const s = brandSettingsData[brand];
    const discEl = document.getElementById('kp-discount');
    const vatEl = document.getElementById('kp-vat');
    const profitEl = document.getElementById('kp-profit');
    if (discEl.value === '' || discEl.dataset.auto === '1') { discEl.value = s.discount || 0; discEl.dataset.auto = '1'; }
    if (vatEl.value === '' || vatEl.dataset.auto === '1') { vatEl.value = s.vat || 0; vatEl.dataset.auto = '1'; }
    if (profitEl.value === '' || profitEl.dataset.auto === '1') { profitEl.value = s.profit || 0; profitEl.dataset.auto = '1'; }
  }

  const cost = parseFloat(document.getElementById('kp-cost').value);
  const discount = parseFloat(document.getElementById('kp-discount').value) || 0;
  const vat = parseFloat(document.getElementById('kp-vat').value) || 0;
  const profit = parseFloat(document.getElementById('kp-profit').value) || 0;

  if (isNaN(cost) || cost <= 0) { box.classList.remove('active'); box.innerHTML = ''; delete box.dataset.salePrice; return; }

  const afterDiscount = cost * (1 - discount / 100);
  const netCost = afterDiscount * (1 + vat / 100);
  const salePrice = netCost * (1 + profit / 100);

  box.classList.add('active');
  box.innerHTML = `
    Katalog Fiyatı: <b>₺${cost.toFixed(2)}</b> → İskonto (%${discount}) sonrası: <b>₺${afterDiscount.toFixed(2)}</b> →
    + KDV (%${vat}) = Net Maliyet: <b>₺${netCost.toFixed(2)}</b> → + Kâr (%${profit}) =
    <b style="color:var(--success); font-size:13px;">Önerilen Satış: ₺${salePrice.toFixed(2)}</b>
  `;
  box.dataset.salePrice = salePrice.toFixed(2);
}

async function applyToExistingProduct() {
  if (currentRole !== 'admin' && currentRole !== 'staff') { alert("Yetkiniz yok!"); return; }
  const box = document.getElementById('kp-calc-box');
  if (!box.dataset.salePrice) { alert("Önce geçerli bir katalog (geliş) fiyatı girin."); return; }

  const inputVal = document.getElementById('kp-existing-search').value.trim();
  const code = inputVal.split(' - ')[0].trim();
  const p = productsData[code];
  if (!p) { alert("Lütfen listeden geçerli bir ürün seçin."); return; }

  const brand = document.getElementById('kp-brand').value;
  const vat = parseFloat(document.getElementById('kp-vat').value) || 0;
  const profit = parseFloat(document.getElementById('kp-profit').value) || 0;
  const cost = parseFloat(document.getElementById('kp-cost').value) || 0;
  const price = parseFloat(box.dataset.salePrice);

  if (!confirm(`"${p.name}" (${code}) ürününün fiyat bilgileri güncellenecek:\n\nGeliş: ₺${cost.toFixed(2)}\nKDV: %${vat}\nKâr: %${profit}\nSatış: ₺${price.toFixed(2)}\n\nOnaylıyor musunuz?`)) return;

  try {
    await db.child(code).update({
      costPrice: cost, vat, targetProfit: profit, price, brand: brand || p.brand || null,
      lastPriceUpdate: new Date().toISOString(),
      lastUpdatedBy: (getActorLabel()) + ' (Katalog Fiyatlandırma)'
    });
    productsData[code] = Object.assign({}, p, { costPrice: cost, vat, targetProfit: profit, price, brand: brand || p.brand || null });

    showToast(`"${p.name}" fiyatı katalogdan güncellendi.`);
    closeKatalogPricingModal();
    if (typeof renderGrid === 'function') renderGrid();
  } catch (err) {
    alert("Güncellenemedi: " + err.message);
  }
}

async function addAsNewProductFromKatalog() {
  if (currentRole !== 'admin' && currentRole !== 'staff') { alert("Yetkiniz yok!"); return; }
  const box = document.getElementById('kp-calc-box');
  if (!box.dataset.salePrice) { alert("Önce geçerli bir katalog (geliş) fiyatı girin."); return; }
  if (!katalogPricingContext || !katalogPricingContext.name) { alert("Ürün bilgisi bulunamadı."); return; }

  const brand = document.getElementById('kp-brand').value;
  const vat = parseFloat(document.getElementById('kp-vat').value) || 0;
  const profit = parseFloat(document.getElementById('kp-profit').value) || 0;
  const cost = parseFloat(document.getElementById('kp-cost').value) || 0;
  const price = parseFloat(box.dataset.salePrice);
  const unit = document.getElementById('kp-unit').value.trim() || 'Adet';

  try {
    const code = await createNewProductRecord({
      name: katalogPricingContext.name, unit, category: 'Diğer', brand: brand || null,
      cost, vat, targetProfit: profit, price
    }, (getActorLabel()) + ' (Katalogdan Eklendi)');

    showToast(`"${katalogPricingContext.name}" yeni ürün olarak eklendi (${code}). Stok miktarı 0 — malzeme fişiyle veya "🔢 Stok Gir" ile stok girin.`);
    closeKatalogPricingModal();
    if (typeof renderGrid === 'function') renderGrid();
  } catch (err) {
    alert("Eklenemedi: " + err.message);
  }
}

// ---------- 3b) AI İLE KATALOG OKUMA (Marka + Ürün + Ölçü + Fiyat) ----------
// Malzeme fişi / toplu ürün yükleme ile BİREBİR AYNI yapay zeka motorunu
// (aynı model, aynı istek yapısı, aynı ürün eşleştirme fonksiyonu) kullanır.
// Fark: burada girdi bir PDF katalogdur ve çıktı olarak sadece ürün adı değil,
// marka, ölçü/ebat ve katalog fiyatı da tek seferde okunur. Fiyatlandırma ise
// Fiyatlandırma Paneli / Boru Boyutu ekranıyla AYNI formülü (İskonto → +KDV →
// +Kâr) kullanarak, markanın "İskonto/KDV Ayarları"ndan otomatik beslenir —
// tüm katalog modülü tek bir dişli sistemi gibi birbirine bağlıdır.

let katalogAiCart = [];
let katalogAiContext = null; // { brand, brandKey, pdfId }

// ---------- KATALOG: AI İLE ÜRÜN GRUPLAMA (Ana Grup / Malzeme Sınıfı) ----------
// Karışık içerikli kataloglarda AI her ürünü kendi grubuna (Boru ve Tesisat, Elektrik, Boya ...) ayırır.
const CATALOG_DEFAULT_GROUPS = [
  'Boru ve Tesisat', 'Elektrik', 'Boya ve Boya Malzemeleri', 'El Aletleri', 'Elektrikli El Aletleri',
  'Vida ve Civata', 'Kilit ve Kapı Donanımı', 'Cam ve Aksesuar', 'Silikon ve Yapıştırıcı',
  'Banyo', 'Mutfak', 'Bahçe', 'İnşaat ve Yapı Malzemeleri', 'İş Güvenliği', 'Diğer'
];

function catalogKnownGroups() {
  const out = [];
  const seen = new Set();
  // Önce sistemde zaten kullanılan sınıflar (aynı isimle devam edilsin), sonra varsayılan liste
  [...brandCategorySuggestions(), ...CATALOG_DEFAULT_GROUPS].forEach(g => {
    const k = normalizeGroupKey(g);
    if (k && !seen.has(k)) { seen.add(k); out.push(g); }
  });
  return out;
}

// "Vida & Civata" ile "vida ve civata" aynı grup sayılsın
function normalizeGroupKey(g) {
  return String(g || '').toLocaleLowerCase('tr-TR').replace(/&/g, ' ve ').replace(/[^a-z0-9çğıöşü]+/g, '');
}

function resolveCatalogGroup(raw) {
  const g = String(raw || '').trim();
  if (!g) return '';
  const key = normalizeGroupKey(g);
  const hit = catalogKnownGroups().find(k => normalizeGroupKey(k) === key);
  if (hit) return hit;
  // Yeni grup: her kelimenin ilk harfi büyük
  return g.split(/\s+/).map(w => w.charAt(0).toLocaleUpperCase('tr-TR') + w.slice(1)).join(' ');
}

function catalogGroupPromptPart() {
  const groups = catalogKnownGroups().join(', ');
  return " Her ürün için ayrıca bir ana grup (group) belirle: ürünün hangi malzeme sınıfına ait olduğu. PDF birden çok farklı malzeme türü içerebilir (örneğin boru/tesisat, elektrik, boya, el aletleri); her ürünü kendi türüne göre ayrı grupla. Önce şu mevcut gruplardan uygun olanı AYNEN yazarak seç: [" + groups + "]. Hiçbiri uymuyorsa kısa, genel bir Türkçe grup adı üret (en fazla 3 kelime, örn. \"Isıtma ve Soğutma\"). Aynı türdeki ürünlere HER ZAMAN aynı grup adını ver, her ürün için farklı ad uydurma. Emin olamazsan \"Diğer\" yaz.";
}

async function readCatalogPdfWithAI(brandKey, pdfId) {
  if (currentRole !== 'admin' && currentRole !== 'staff') { alert("Yetkiniz yok!"); return; }
  const pdfMeta = (catalogPdfsData[brandKey] || {})[pdfId];
  if (!pdfMeta) { alert("Katalog bulunamadı."); return; }

  let apiKey = getGeminiApiKey();
  if (!apiKey) {
    apiKey = prompt("Kataloğu okuyabilmek için Google API Anahtarınızı girmelisiniz:");
    if (!apiKey) return;
    saveGeminiApiKey(apiKey);
  }

  const card = document.getElementById('katalog-ai-result-card');
  const statusMsg = document.getElementById('katalog-ai-status');
  if (card) card.style.display = 'block';
  if (statusMsg) {
    statusMsg.style.display = 'block';
    statusMsg.style.color = '#F59E0B';
    statusMsg.innerHTML = `⏳ "${pdfMeta.name}" (${pdfMeta.brand || brandKey}) inceleniyor, sayfa sayısına göre biraz sürebilir...`;
  }
  katalogAiCart = [];
  renderKatalogAiCart();
  if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });

  try {
    const pureBase64 = (pdfMeta.data || '').split(',')[1];
    if (!pureBase64) throw new Error("Katalog dosyası okunamadı.");

    const apiUrl = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=" + encodeURIComponent(apiKey.trim());

    const response = await geminiFetchRetry(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: "Sen bir hırdavat/nalburiye/cam mağazası için marka fiyat kataloğu (PDF) okuyan bir yapay zekasın. Bu PDF'teki HER ürünü tek tek tespit et: ürün adı (name), varsa ölçüsü/ebadı/boyutu (size — yoksa boş string \"\" yaz, ürün adının içine YAZMA), ve katalog/liste fiyatı (price — KDV hariç görünüyorsa o haliyle, sadece sayı, para birimi simgesi ekleme). Ayrıca PDF'in ait olduğu marka adını da tespit et (brand). SADECE geçerli bir JSON nesnesi döndür, başka hiçbir açıklama veya markdown işareti ekleme. Format tam olarak şu şekilde olmalı: {\"brand\": \"Marka Adı\", \"items\": [{\"name\": \"Ürün Adı\", \"size\": \"60x40 cm\", \"price\": 245.50, \"group\": \"Ana Grup\"}]}. Fiyatı hiç görünmeyen veya net okunamayan satırları listeye ekleme." + catalogGroupPromptPart() },
            { inlineData: { mimeType: "application/pdf", data: pureBase64 } }
          ]
        }]
      })
    });

    const data = await response.json();
    if (data.error) throw new Error(data.error.message);
    if (!data.candidates || !data.candidates[0]?.content?.parts[0]?.text) {
      throw new Error("Yapay zeka katalogdan veri okuyamadı.");
    }

    let textResult = data.candidates[0].content.parts[0].text
      .replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
    const parsed = JSON.parse(textResult);

    const items = Array.isArray(parsed) ? parsed : (parsed.items || []);
    if (!Array.isArray(items) || items.length === 0) throw new Error("Katalogda geçerli fiyatlı ürün bulunamadı.");

    // Marka: önce PDF'in kayıtlı olduğu marka (kullanıcı zaten o markanın altına
    // yüklemişti), yoksa AI'ın tespit ettiği marka adı kullanılır — tek başlık.
    const brandName = pdfMeta.brand || parsed.brand || brandKey;
    katalogAiContext = { brand: brandName, brandKey, pdfId };

    // Markanın "İskonto/KDV Ayarları" panelinde kayıtlı değerlerini otomatik
    // uygula — Fiyatlandırma Paneli ve Boru Boyutu ekranıyla AYNI kaynak.
    const settings = brandSettingsData[brandName] || { discount: 0, vat: 0, profit: 0 };
    const gDisc = document.getElementById('katalog-ai-global-discount');
    const gVat = document.getElementById('katalog-ai-global-vat');
    const gProfit = document.getElementById('katalog-ai-global-profit');
    const gGroup = document.getElementById('katalog-ai-global-group');
    if (gDisc) gDisc.value = settings.discount || 0;
    if (gVat) gVat.value = settings.vat || 0;
    if (gProfit) gProfit.value = settings.profit || 0;
    // Ana Grup için markanın "Malzeme Sınıfı" alanı varsayılan önerilir (örn.
    // "Tesisat Malzemeleri") — admin isterse üzerine yazabilir.
    if (gGroup) { gGroup.value = ''; gGroup.placeholder = "Boş bırakın: AI'ın ayırdığı gruplar korunur"; }

    let newCount = 0, matchedCount = 0, skippedNoPrice = 0;
    items.forEach(item => {
      const aiName = (item.name || '').trim();
      if (!aiName) return;
      const cost = parseFloat(item.price);
      if (isNaN(cost) || cost <= 0) { skippedNoPrice++; return; }
      const size = (item.size || '').trim();
      const fullName = size ? `${aiName} ${size}` : aiName;

      // Fiş okuma ve toplu ürün yüklemede kullanılan AYNI eşleştirme motoru —
      // sistemde zaten kayıtlı ürünlerle karışmasın diye.
      const { product: matchedProduct, score } = findBestProductMatch(fullName);
      const isMatch = !!(matchedProduct && score >= FIS_MATCH_THRESHOLD);
      const matchedQty = isMatch ? (parseFloat(matchedProduct.qty) || 0) : 0;
      if (isMatch) matchedCount++; else newCount++;

      const discount = settings.discount || 0;
      const vat = settings.vat || 0;
      const profit = settings.profit || 0;
      const afterDiscount = cost * (1 - discount / 100);
      const netCost = afterDiscount * (1 + vat / 100);
      const salePrice = netCost * (1 + profit / 100);

      katalogAiCart.push({
        name: fullName, size, brand: brandName, cost,
        discount, vat, profit,
        // Alt Grup = ölçüsüz ürün adı (örn. "Dirsek") — aynı katalogdaki 10-12
        // farklı ölçü otomatik olarak bu ortak başlık altında toplanır. Ana Grup
        // (örn. "Tesisat Malzemeleri") ise yukarıdaki tek kutudan tüm satırlara uygulanır.
        mainGroup: resolveCatalogGroup(item.group) || settings.category || 'Diğer', subGroup: aiName,
        price: Math.round(salePrice * 100) / 100,
        matched: isMatch, matchedCode: isMatch ? matchedProduct.code : null,
        matchedQty,
        include: !isMatch // zaten kaydı olanlar varsayılan olarak işaretsiz
      });
    });

    // Aynı gruptaki ürünler yan yana dursun
    katalogAiCart.sort((a, b) => (a.mainGroup || '').localeCompare(b.mainGroup || '', 'tr-TR') || (a.name || '').localeCompare(b.name || '', 'tr-TR'));
    renderKatalogAiCart();
    const groupCounts = {};
    katalogAiCart.forEach(it => { groupCounts[it.mainGroup] = (groupCounts[it.mainGroup] || 0) + 1; });
    const groupSummary = Object.entries(groupCounts).map(([g, n]) => `${g} (${n})`).join(' · ');

    if (statusMsg) {
      statusMsg.style.color = '#10B981';
      statusMsg.innerHTML = `✅ "${pdfMeta.name}" okundu → <b>${brandName}</b> markası altında ${katalogAiCart.length} ürün listelendi (🆕 ${newCount} yeni, ⚠️ ${matchedCount} sistemde zaten kayıtlı — bunların stok adedi 0 da olabilir, listede satır satır görebilirsiniz` + (skippedNoPrice > 0 ? `, ${skippedNoPrice} tanesi fiyat okunamadığı için atlandı` : '') + `). Fiyatlar "${brandName}" markasının kayıtlı iskonto/KDV/kâr oranına göre otomatik hesaplandı — sisteme işlemeden önce listeyi kontrol edin!<br>📁 <b>Gruplar:</b> ${groupSummary}`;
    }
  } catch (err) {
    if (statusMsg) {
      statusMsg.style.color = '#EF4444';
      statusMsg.innerHTML = '❌ Katalog okunamadı.';
    }
    alert(typeof friendlyAIErrorMessage === 'function' ? friendlyAIErrorMessage(err) : ("Hata: " + err.message));
  }
}

// AI okuma sonucu kartını (ve içindeki geçici sepeti) kapatır — "pdf açık
// kalıyor, geri gidemiyorum" sorununu çözmek için: okuma bitince/kullanıcı
// vazgeçtiğinde bu kartı açıkça kapatabilsin.
function closeKatalogAiResultCard() {
  if (katalogAiCart.length > 0 && !confirm("Sisteme henüz işlenmemiş " + katalogAiCart.length + " ürün var. Kapatırsanız bu liste kaybolacak (veritabanına hiçbir şey yazılmadı). Kapatmak istiyor musunuz?")) {
    return;
  }
  katalogAiCart = [];
  katalogAiContext = null;
  const card = document.getElementById('katalog-ai-result-card');
  if (card) card.style.display = 'none';
  const statusMsg = document.getElementById('katalog-ai-status');
  if (statusMsg) statusMsg.style.display = 'none';
}

function renderKatalogAiCart() {
  const tbody = document.getElementById('katalog-ai-items');
  if (!tbody) return;
  if (katalogAiCart.length === 0) { tbody.innerHTML = ''; return; }

  const groupTotals = {};
  katalogAiCart.forEach(it => { const g = it.mainGroup || 'Grupsuz'; groupTotals[g] = (groupTotals[g] || 0) + 1; });
  let prevGroup = null;
  tbody.innerHTML = katalogAiCart.map((item, i) => {
    const g = item.mainGroup || 'Grupsuz';
    let header = '';
    if (g !== prevGroup) {
      prevGroup = g;
      header = `<tr><td colspan="10" style="background:#EEF2F7; padding:8px 6px; font-weight:800; color:var(--charcoal);">📁 ${g.replace(/</g, '&lt;')} <span style="font-weight:600; color:var(--steel);">— ${groupTotals[g]} ürün</span> <button type="button" class="btn btn-dark btn-sm" style="width:auto; margin-left:8px; padding:2px 8px; font-size:11px;" onclick="renameKatalogAiGroup(${i})">✏️ Grubu yeniden adlandır</button></td></tr>`;
    }
    return header + `
    <tr style="border-bottom:1px dashed var(--steel-line); ${item.matched ? 'opacity:0.65;' : ''}">
      <td style="padding:6px 4px; text-align:center;"><input type="checkbox" ${item.include ? 'checked' : ''} onchange="katalogAiCart[${i}].include=this.checked"></td>
      <td style="padding:6px 4px;"><input type="text" value="${(item.name || '').replace(/"/g, '&quot;')}" style="min-width:170px;" oninput="katalogAiCart[${i}].name=this.value"></td>
      <td style="padding:6px 4px;"><input type="text" list="brand-category-suggestions" value="${(item.mainGroup || '').replace(/"/g, '&quot;')}" style="min-width:120px;" oninput="katalogAiCart[${i}].mainGroup=this.value" onchange="katalogAiCart[${i}].mainGroup=resolveCatalogGroup(this.value)||'Diğer'; renderKatalogAiCart()" placeholder="Ana Grup"></td>
      <td style="padding:6px 4px;"><input type="text" value="${(item.subGroup || '').replace(/"/g, '&quot;')}" style="min-width:100px;" oninput="katalogAiCart[${i}].subGroup=this.value" placeholder="Alt Grup"></td>
      <td style="padding:6px 4px;"><input type="number" step="0.01" value="${item.cost}" style="width:80px;" oninput="katalogAiCart[${i}].cost=parseFloat(this.value)||0; recalcKatalogAiRow(${i})"></td>
      <td style="padding:6px 4px;"><input type="number" step="0.01" value="${item.discount}" style="width:60px;" oninput="katalogAiCart[${i}].discount=parseFloat(this.value)||0; recalcKatalogAiRow(${i})"></td>
      <td style="padding:6px 4px;"><input type="number" step="0.01" value="${item.vat}" style="width:60px;" oninput="katalogAiCart[${i}].vat=parseFloat(this.value)||0; recalcKatalogAiRow(${i})"></td>
      <td style="padding:6px 4px;"><input type="number" step="0.01" value="${item.profit}" style="width:60px;" oninput="katalogAiCart[${i}].profit=parseFloat(this.value)||0; recalcKatalogAiRow(${i})"></td>
      <td style="padding:6px 4px; font-weight:bold; color:var(--success);" id="katalog-ai-price-${i}">₺${item.price.toFixed(2)}</td>
      <td style="padding:6px 4px; font-size:11px; white-space:nowrap;">${item.matched ? (item.matchedQty > 0 ? `⚠️ Stokta var (${item.matchedQty} adet)<br><small style="color:var(--steel);">${item.matchedCode}</small>` : `ℹ️ Kaydı var, stok 0<br><small style="color:var(--steel);">${item.matchedCode}</small>`) : '🆕 Yeni ürün'}</td>
    </tr>
  `;
  }).join('');
}

// Bir grubun adını tek seferde değiştirir (AI yanlış/yakın isim verdiyse tüm gruba uygulanır)
function renameKatalogAiGroup(i) {
  const item = katalogAiCart[i];
  if (!item) return;
  const oldName = item.mainGroup || '';
  const input = prompt(`"${oldName || 'Grupsuz'}" grubunun yeni adı:`, oldName);
  if (input === null) return;
  const newName = resolveCatalogGroup(input) || 'Diğer';
  katalogAiCart.forEach(it => { if ((it.mainGroup || '') === oldName) it.mainGroup = newName; });
  katalogAiCart.sort((a, b) => (a.mainGroup || '').localeCompare(b.mainGroup || '', 'tr-TR') || (a.name || '').localeCompare(b.name || '', 'tr-TR'));
  renderKatalogAiCart();
}

function recalcKatalogAiRow(i) {
  const item = katalogAiCart[i];
  if (!item) return;
  const afterDiscount = item.cost * (1 - item.discount / 100);
  const netCost = afterDiscount * (1 + item.vat / 100);
  const salePrice = netCost * (1 + item.profit / 100);
  item.price = Math.round(salePrice * 100) / 100;
  const cell = document.getElementById(`katalog-ai-price-${i}`);
  if (cell) cell.textContent = `₺${item.price.toFixed(2)}`;
}

// Üstteki genel İskonto/KDV/Kâr kutularını tüm satırlara uygular ve markanın
// kalıcı ayarını da günceller — bir sonraki katalogda/Fiyatlandırma panelinde
// de otomatik gelsin diye (aynı dişli sistemin bir parçası).
function applyGlobalKatalogAiSettings() {
  const discount = parseFloat(document.getElementById('katalog-ai-global-discount').value) || 0;
  const vat = parseFloat(document.getElementById('katalog-ai-global-vat').value) || 0;
  const profit = parseFloat(document.getElementById('katalog-ai-global-profit').value) || 0;
  const mainGroup = document.getElementById('katalog-ai-global-group').value.trim();

  katalogAiCart.forEach((item) => { item.discount = discount; item.vat = vat; item.profit = profit; if (mainGroup) item.mainGroup = mainGroup; });
  katalogAiCart.forEach((_, i) => recalcKatalogAiRow(i));
  renderKatalogAiCart();

  if (katalogAiContext && katalogAiContext.brand) {
    dbBrandSettings.child(katalogAiContext.brand).update(Object.assign({ discount, vat, profit }, mainGroup ? { category: mainGroup } : {}), (err) => {
      if (!err) showToast(`"${katalogAiContext.brand}" markasının varsayılan iskonto/KDV/kâr oranı ve malzeme sınıfı da güncellendi.`);
    });
  }
}

async function completeKatalogAiImport() {
  if (currentRole !== 'admin' && currentRole !== 'staff') { alert("Yetkiniz yok!"); return; }
  const selected = katalogAiCart.filter(i => i.include);
  if (selected.length === 0) { alert("Sisteme işlemek için en az bir ürün işaretleyin."); return; }
  if (!confirm(`${selected.length} ürün, "${katalogAiContext?.brand || ''}" markasıyla sisteme işlenecek (yeni olanlar eklenecek, sistemde zaten kayıtlı olup işaretlediğiniz ürünlerin sadece fiyat/maliyet bilgisi güncellenecek, stok adedine dokunulmayacak). Onaylıyor musunuz?`)) return;

  const usedCodes = new Set();
  let successCount = 0;
  const failed = [];
  const createdCodes = [];
  const updatedCodes = [];

  for (const item of katalogAiCart) {
    if (!item.include) continue;
    try {
      if (item.matched && item.matchedCode && productsData[item.matchedCode]) {
        // Fiyatlandırma panelindeki "Mevcut Ürüne İşle" ile AYNI merkezi mantık.
        await db.child(item.matchedCode).update({
          costPrice: item.cost, vat: item.vat, targetProfit: item.profit, price: item.price,
          brand: item.brand || productsData[item.matchedCode].brand || null,
          category: item.mainGroup || productsData[item.matchedCode].category || 'Diğer',
          productType: item.subGroup || productsData[item.matchedCode].productType || null,
          lastPriceUpdate: new Date().toISOString(),
          lastUpdatedBy: (getActorLabel()) + ' (Katalog AI: ' + (katalogAiContext?.brand || '') + ')'
        });
        productsData[item.matchedCode] = Object.assign({}, productsData[item.matchedCode], {
          costPrice: item.cost, vat: item.vat, targetProfit: item.profit, price: item.price,
          brand: item.brand || productsData[item.matchedCode].brand || null,
          category: item.mainGroup || productsData[item.matchedCode].category || 'Diğer',
          productType: item.subGroup || productsData[item.matchedCode].productType || null
        });
        updatedCodes.push(item.matchedCode);
      } else {
        // Yeni ürün kaydını, fiş/toplu yükleme akışıyla AYNI merkezi fonksiyonla oluşturuyoruz.
        const code = await createNewProductRecord({
          name: item.name, unit: 'Adet', category: item.mainGroup || 'Diğer', productType: item.subGroup || null, brand: item.brand,
          cost: item.cost, vat: item.vat, targetProfit: item.profit, price: item.price
        }, (getActorLabel()) + ' (Katalog AI: ' + (katalogAiContext?.brand || '') + ')', usedCodes);
        usedCodes.add(code);
        createdCodes.push(code);
      }
      successCount++;
    } catch (err) {
      failed.push(`${item.name} (${err.message})`);
    }
  }

  // "Geçmiş Yüklenen PDF'ler" listesi için bu işlemi kaydet — özellikle YENİ
  // OLUŞTURULAN ürünler, hatalı/test amaçlı bir yüklemeyse toplu geri alınabilsin diye.
  if (createdCodes.length > 0 || updatedCodes.length > 0) {
    await dbCatalogAiHistory.push({
      brand: katalogAiContext?.brand || null,
      pdfName: katalogAiContext ? ((catalogPdfsData[katalogAiContext.brandKey] || {})[katalogAiContext.pdfId] || {}).name : null,
      processedAt: new Date().toISOString(),
      processedBy: (getActorLabel()),
      createdCodes, updatedCodes
    });
  }

  katalogAiCart = katalogAiCart.filter(i => !i.include);
  renderKatalogAiCart();
  if (typeof renderGrid === 'function') renderGrid();

  showToast(`${successCount} ürün sisteme işlendi.` + (failed.length ? ` ⚠️ ${failed.length} tanesi eklenemedi.` : ''));
  if (failed.length) alert("Eklenemeyenler:\n" + failed.join('\n'));
}

// ---------- 4) BORU TİPLERİ (BOYUT BAZLI) ----------

function addPipeType() {
  if (currentRole !== 'admin' && currentRole !== 'staff') { alert("Yetkiniz yok!"); return; }
  const input = document.getElementById('pipe-type-name');
  const name = input.value.trim();
  if (!name) { alert("Tip adı girin."); return; }
  const exists = Object.values(pipeTypesData).some(t => (t.name || '').toLocaleLowerCase('tr-TR') === name.toLocaleLowerCase('tr-TR'));
  if (exists) { alert("Bu isimde bir boru tipi zaten var: " + name); return; }

  const newRef = dbPipeTypes.push();
  newRef.child('name').set(name, (err) => {
    if (err) { alert("Eklenemedi: " + err.message); return; }
    input.value = '';
    pipeTypeExpanded.add(newRef.key);
    showToast("Boru tipi eklendi: " + name);
  });
}

function deletePipeType(tipId) {
  if (currentRole !== 'admin') { alert("Yetkiniz yok!"); return; }
  const t = pipeTypesData[tipId];
  if (!t) return;
  const sizeCount = Object.keys(t).filter(k => k !== 'name').length;
  if (!confirm(`"${t.name}" tipini ve altındaki ${sizeCount} boyutu bu listeden silmek istiyor musunuz? Stoktaki karşılık gelen ürün kayıtları (PIPE-... kodlu) otomatik silinmez, Stok Listesi'nden ayrıca silebilirsiniz.`)) return;
  dbPipeTypes.child(tipId).remove(() => showToast("Boru tipi silindi."));
}

let pipeTypeExpanded = new Set(); // açık (genişletilmiş) boru tiplerinin id'leri

function togglePipeTypeExpand(tipId) {
  if (pipeTypeExpanded.has(tipId)) pipeTypeExpanded.delete(tipId);
  else pipeTypeExpanded.add(tipId);
  renderPipeTypesList();
}

function renderPipeTypesList() {
  const box = document.getElementById('pipe-types-list');
  if (!box) return;
  const tips = Object.entries(pipeTypesData);
  if (tips.length === 0) {
    box.innerHTML = `<p style="font-size:12px; color:var(--steel); text-align:center; padding:10px 0;">Henüz boru tipi tanımlanmadı.</p>`;
    return;
  }
  box.innerHTML = tips.map(([tipId, t]) => {
    const sizes = Object.entries(t).filter(([k]) => k !== 'name');
    const isOpen = pipeTypeExpanded.has(tipId);
    return `
      <div style="border:1px solid var(--steel-line); border-radius:8px; margin-bottom:10px; overflow:hidden;">
        <div style="display:flex; justify-content:space-between; align-items:center; padding:10px; cursor:pointer; background:${isOpen ? '#F1F5F9' : 'transparent'};" onclick="togglePipeTypeExpand('${tipId}')">
          <span style="display:flex; align-items:center; gap:8px;">
            <span style="display:inline-block; transition:transform 0.15s; transform:rotate(${isOpen ? '90' : '0'}deg);">▶</span>
            <strong>${t.name}</strong>
            <small style="color:var(--steel);">(${sizes.length} boyut)</small>
          </span>
          <span style="display:flex; gap:6px;" onclick="event.stopPropagation();">
            <button type="button" class="btn btn-primary btn-sm" style="width:auto;" onclick="openPipeSizeModal('${tipId}')">+ Boyut Ekle</button>
            <button type="button" class="btn btn-danger btn-sm" style="width:auto;" onclick="deletePipeType('${tipId}')">🗑 Tipi Sil</button>
          </span>
        </div>
        <div style="padding:${isOpen ? '0 10px 10px' : '0'}; max-height:${isOpen ? '2000px' : '0'}; overflow:hidden; transition:max-height 0.2s ease;">
          ${sizes.length === 0
            ? `<p style="font-size:11px; color:var(--steel); margin:6px 0 0;">Bu tipe henüz boyut eklenmedi.</p>`
            : sizes.map(([boyutId, s]) => `
                <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 0; border-top:1px dashed var(--steel-line); font-size:12px;">
                  <span>${s.size} ${s.brand ? `<small style="color:var(--steel);">(${s.brand})</small>` : ''} — Satış: <b>₺${formatMoney(s.price||0)}</b> · Stok: ${s.stock||0}</span>
                  <span style="display:flex; gap:6px; flex-shrink:0;">
                    <button type="button" class="btn btn-info btn-sm" style="width:auto;" onclick="openPipeSizeModal('${tipId}','${boyutId}')">✏️</button>
                    <button type="button" class="btn btn-danger btn-sm" style="width:auto;" onclick="deletePipeSize('${tipId}','${boyutId}')">🗑</button>
                  </span>
                </div>
              `).join('')
          }
        </div>
      </div>
    `;
  }).join('');
}

let pipeSizeContext = null; // { tipId, boyutId (null = yeni boyut) }

function openPipeSizeModal(tipId, boyutId) {
  if (currentRole !== 'admin' && currentRole !== 'staff') { alert("Yetkiniz yok!"); return; }
  const t = pipeTypesData[tipId];
  if (!t) return;
  pipeSizeContext = { tipId, boyutId: boyutId || null };
  document.getElementById('pipe-size-type-label').textContent = t.name;
  populateBrandSelect('pipe-size-brand');

  const existing = boyutId ? t[boyutId] : null;
  document.getElementById('pipe-size-value').value = existing ? existing.size : '';
  document.getElementById('pipe-size-brand').value = existing ? (existing.brand || '') : '';
  document.getElementById('pipe-size-cost').value = existing ? (existing.cost || '') : '';
  document.getElementById('pipe-size-stock').value = existing ? (existing.stock || 0) : 0;
  const discEl = document.getElementById('pipe-size-discount'); discEl.value = existing ? (existing.discount || 0) : ''; discEl.dataset.auto = existing ? '' : '';
  const vatEl = document.getElementById('pipe-size-vat'); vatEl.value = existing ? (existing.vat || 0) : ''; vatEl.dataset.auto = '';
  const profitEl2 = document.getElementById('pipe-size-profit'); profitEl2.value = existing ? (existing.profit || 0) : ''; profitEl2.dataset.auto = '';
  const priceEl = document.getElementById('pipe-size-price');
  priceEl.value = existing ? (existing.price || '') : '';
  priceEl.dataset.manual = '';

  updatePipeSizeCalc();
  document.getElementById('pipe-size-modal').style.display = 'flex';
}

function closePipeSizeModal() {
  document.getElementById('pipe-size-modal').style.display = 'none';
  pipeSizeContext = null;
}

function updatePipeSizeCalc() {
  const box = document.getElementById('pipe-size-calc-box');
  const brand = document.getElementById('pipe-size-brand').value;

  // Marka seçilince, kullanıcı henüz elle değiştirmediyse iskonto/KDV/kâr'ı o
  // markanın "Marka İskonto/KDV Ayarları" panelinde bir kere kaydedilen
  // değerlerinden otomatik doldur — böylece her boyut için tekrar tekrar
  // girmeye gerek kalmaz.
  if (brand && brandSettingsData[brand]) {
    const s = brandSettingsData[brand];
    const discEl = document.getElementById('pipe-size-discount');
    const vatEl = document.getElementById('pipe-size-vat');
    const profitEl = document.getElementById('pipe-size-profit');
    if (discEl.value === '' || discEl.dataset.auto === '1') { discEl.value = s.discount || 0; discEl.dataset.auto = '1'; }
    if (vatEl.value === '' || vatEl.dataset.auto === '1') { vatEl.value = s.vat || 0; vatEl.dataset.auto = '1'; }
    if (profitEl.value === '' || profitEl.dataset.auto === '1') { profitEl.value = s.profit || 0; profitEl.dataset.auto = '1'; }
  }

  const cost = parseFloat(document.getElementById('pipe-size-cost').value);
  const discount = parseFloat(document.getElementById('pipe-size-discount').value) || 0;
  const vat = parseFloat(document.getElementById('pipe-size-vat').value) || 0;
  const profit = parseFloat(document.getElementById('pipe-size-profit').value) || 0;

  if (isNaN(cost) || cost <= 0) { box.classList.remove('active'); box.innerHTML = ''; return; }

  const afterDiscount = cost * (1 - discount / 100);
  const netCost = afterDiscount * (1 + vat / 100);
  const suggested = netCost * (1 + profit / 100);

  box.classList.add('active');
  box.innerHTML = `Katalog Fiyatı: <b>₺${cost.toFixed(2)}</b> → İskonto (%${discount}) + KDV (%${vat}) sonrası Net Maliyet: <b>₺${netCost.toFixed(2)}</b> → + Kâr (%${profit}) = <b style="color:var(--success);">Tavsiye Edilen Satış: ₺${suggested.toFixed(2)}</b>`;

  const priceEl = document.getElementById('pipe-size-price');
  if (!priceEl.dataset.manual) priceEl.value = suggested.toFixed(2);
}

async function saveCurrentPipeSize() {
  if (currentRole !== 'admin' && currentRole !== 'staff') { alert("Yetkiniz yok!"); return; }
  if (!pipeSizeContext) return;
  const { tipId } = pipeSizeContext;
  const t = pipeTypesData[tipId];
  if (!t) return;

  const size = document.getElementById('pipe-size-value').value.trim();
  if (!size) { alert("Boyut/ölçü girin."); return; }

  const brand = document.getElementById('pipe-size-brand').value;
  const cost = parseFloat(document.getElementById('pipe-size-cost').value) || 0;
  const stock = parseFloat(document.getElementById('pipe-size-stock').value) || 0;
  const discount = parseFloat(document.getElementById('pipe-size-discount').value) || 0;
  const vat = parseFloat(document.getElementById('pipe-size-vat').value) || 0;
  const profit = parseFloat(document.getElementById('pipe-size-profit').value) || 0;
  const price = parseFloat(document.getElementById('pipe-size-price').value) || 0;

  // boyutId: düzenlemede mevcut id kullanılır; yeni eklemede aynı isimde boyut zaten
  // varsa onun üzerine yazılır, yoksa yeni bir push id üretilir.
  let boyutId = pipeSizeContext.boyutId;
  if (!boyutId) {
    const existingEntry = Object.entries(t).find(([k, v]) => k !== 'name' && v.size === size);
    boyutId = existingEntry ? existingEntry[0] : dbPipeTypes.child(tipId).push().key;
  }

  const sizeData = { size, price, cost, vat, profit, discount, stock, brand: brand || null, updatedAt: new Date().toISOString() };

  try {
    await persistPipeSize(tipId, t.name, boyutId, sizeData);
    pipeTypesData[tipId][boyutId] = sizeData;

    showToast(`"${t.name} ${size}" boyutu kaydedildi ve stokta güncellendi.`);
    closePipeSizeModal();
    if (typeof renderGrid === 'function') renderGrid();
  } catch (err) {
    alert("Kaydedilemedi: " + err.message);
  }
}

function deletePipeSize(tipId, boyutId) {
  if (currentRole !== 'admin') { alert("Yetkiniz yok!"); return; }
  if (!confirm("Bu boyutu bu listeden silmek istiyor musunuz? (Stoktaki karşılık gelen ürün kaydı otomatik silinmez, Stok Listesi'nden ayrıca silebilirsiniz.)")) return;
  dbPipeTypes.child(tipId).child(boyutId).remove(() => showToast("Boyut silindi."));
}

// Bir boru boyutunu hem pipe_types altına hem de normal stok (products) düğümüne
// yazan ortak fonksiyon — hem manuel "Boyut Kaydet" hem de AI ile toplu katalog
// aktarımı bunu kullanır ki iki yol da her zaman birbirinden farksız, tutarlı bir
// stok kaydı üretsin.
async function persistPipeSize(tipId, tipName, boyutId, sizeData) {
  await dbPipeTypes.child(tipId).child(boyutId).set(sizeData);

  const productCode = `PIPE-${tipId}-${boyutId}`;
  const productName = `${tipName} ${sizeData.size}`;
  const productRecord = {
    code: productCode, name: productName, unit: 'Adet', qty: sizeData.stock || 0,
    price: sizeData.price || 0, costPrice: sizeData.cost || 0,
    vat: sizeData.vat || 0, targetProfit: sizeData.profit || 0,
    category: 'Boru/Fitings', brand: sizeData.brand || null,
    lastPriceUpdate: new Date().toISOString(),
    lastUpdatedBy: (getActorLabel()) + ' (Boru Tipi: ' + tipName + ')'
  };
  await db.child(productCode).set(productRecord);
  productsData[productCode] = productRecord;
  return productCode;
}

// ---------- 4.7) GEÇMİŞ YÜKLENEN PDF'LER (AI) — TOPLU GERİ ALMA ----------
// "🤖 AI ile Oku" ile bir katalog PDF'i okutup "✅ İşaretli Ürünleri Sisteme
// İşle" ile onaylandığında, o işlemde YENİ OLUŞTURULAN ürün kodları burada
// kayıt altına alınır. Sadece test amaçlı yükleme yaptıysanız ya da yanlış
// bir katalog okuttuysanız, o işlemin oluşturduğu ürünleri toplu geri
// alabilirsiniz. Zaten var olan bir ürünün sadece fiyatı güncellenmişse
// (createdCodes'ta değil, updatedCodes'ta görünür) güvenli bir "geri alma"
// mümkün olmadığı için o ürünler silinmez, sadece bilgi olarak gösterilir.
let aiHistorySelected = new Set();

function renderAiHistoryList() {
  const box = document.getElementById('ai-history-list');
  if (!box) return;
  const entries = Object.entries(catalogAiHistoryData).sort((a, b) => new Date(b[1].processedAt) - new Date(a[1].processedAt));

  if (entries.length === 0) {
    box.innerHTML = `<p style="font-size:12px; color:var(--steel); text-align:center; padding:10px 0;">Henüz AI ile okutulup sisteme işlenmiş bir katalog yok.</p>`;
    const btn = document.getElementById('ai-history-undo-btn');
    if (btn) btn.disabled = true;
    return;
  }

  box.innerHTML = entries.map(([id, h]) => {
    const createdCount = (h.createdCodes || []).length;
    const updatedCount = (h.updatedCodes || []).length;
    return `
      <label style="display:flex; align-items:center; gap:8px; padding:8px 4px; border-top:1px dashed var(--steel-line); cursor:pointer; ${aiHistorySelected.has(id) ? 'background:#FEE2E2;' : ''}">
        <input type="checkbox" ${aiHistorySelected.has(id) ? 'checked' : ''} onchange="toggleAiHistorySelect('${id}')" ${createdCount === 0 ? 'disabled title="Bu işlemde yeni ürün oluşturulmadı, sadece mevcut ürünler güncellendi — geri alınacak bir şey yok"' : ''}>
        <span style="flex:1; font-size:12px;">
          📄 ${h.pdfName || 'İsimsiz katalog'} ${h.brand ? `<small style="color:var(--steel);">(${h.brand})</small>` : ''}
          <br><small style="color:var(--steel);">${new Date(h.processedAt).toLocaleString('tr-TR')} · 🆕 ${createdCount} yeni ürün ${updatedCount ? `· ✏️ ${updatedCount} mevcut ürün fiyatı güncellendi (geri alınamaz)` : ''}</small>
        </span>
      </label>
    `;
  }).join('');

  const btn = document.getElementById('ai-history-undo-btn');
  if (btn) btn.disabled = aiHistorySelected.size === 0;
}

function toggleAiHistorySelect(id) {
  if (aiHistorySelected.has(id)) aiHistorySelected.delete(id);
  else aiHistorySelected.add(id);
  renderAiHistoryList();
}

function toggleAllAiHistory(select) {
  aiHistorySelected = select ? new Set(Object.keys(catalogAiHistoryData).filter(id => (catalogAiHistoryData[id].createdCodes || []).length > 0)) : new Set();
  renderAiHistoryList();
}

async function undoSelectedAiHistory() {
  const ids = Array.from(aiHistorySelected).filter(id => catalogAiHistoryData[id]);
  if (ids.length === 0) return;

  const totalCreated = ids.reduce((s, id) => s + (catalogAiHistoryData[id].createdCodes || []).length, 0);
  if (totalCreated === 0) { showToast("Seçilen yüklemelerde geri alınacak yeni ürün yok."); return; }

  const confirmWord = prompt(
    `${ids.length} yükleme geri alınacak — bu yüklemelerin OLUŞTURDUĞU toplam ${totalCreated} ürün KALICI OLARAK silinecek.\n` +
    `(Zaten var olup sadece fiyatı güncellenen ürünlere dokunulmayacak.)\n\n` +
    `Bu işlem geri alınamaz. Onaylamak için kutuya büyük harflerle "SİL" yazın:`
  );
  if (confirmWord !== 'SİL') { showToast("İptal edildi, hiçbir şey silinmedi."); return; }

  const btn = document.getElementById('ai-history-undo-btn');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Geri alınıyor...'; }

  try {
    const productUpdates = {};
    const imageUpdates = {};
    const barcodeUpdates = {};

    ids.forEach(id => {
      (catalogAiHistoryData[id].createdCodes || []).forEach(code => {
        productUpdates[code] = null;
        imageUpdates[code] = null;
        barcodeUpdates[code] = null;
      });
    });

    if (Object.keys(productUpdates).length > 0) await db.update(productUpdates);
    if (Object.keys(imageUpdates).length > 0) await dbProductImages.update(imageUpdates);
    if (Object.keys(barcodeUpdates).length > 0) await dbBarcodeCache.update(barcodeUpdates);
    Object.keys(productUpdates).forEach(code => delete productsData[code]);

    const historyUpdates = {};
    ids.forEach(id => { historyUpdates[id] = null; });
    await dbCatalogAiHistory.update(historyUpdates);
    ids.forEach(id => delete catalogAiHistoryData[id]);

    aiHistorySelected = new Set();
    renderAiHistoryList();
    if (typeof renderGrid === 'function') renderGrid();
    showToast(`✅ ${ids.length} yükleme geri alındı, ${totalCreated} ürün silindi.`);
  } catch (err) {
    alert("Geri alma sırasında bir hata oluştu: " + (err.message || err) + "\n\nBazı kayıtlar silinmiş olabilir, lütfen Stok Listesi'ni kontrol edin.");
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🗑️ Seçilenleri Geri Al'; }
  }
}

// ---------- 5) SAYIM OLMADAN SATIŞ İÇİN MANUEL STOK GİRİŞİ ----------

function openManualStockOverride(code) {
  if (currentRole !== 'admin' && currentRole !== 'staff') { alert("Yetkiniz yok!"); return; }
  const p = productsData[code];
  if (!p) return;
  const val = prompt(`"${p.name}" için GERÇEK stok miktarını girin (henüz sayım yapılmadıysa buradan düzeltebilirsiniz):`, p.qty || 0);
  if (val === null) return;
  const qty = parseFloat(val);
  if (isNaN(qty) || qty < 0) { alert("Geçerli bir miktar girin."); return; }

  db.child(code).child('qty').set(qty, (err) => {
    if (err) { alert("Güncellenemedi: " + err.message); return; }
    const oldQty = productsData[code].qty || 0;
    productsData[code].qty = qty;
    logMovement(code, p.name, qty - oldQty, 'SAYIM/ELLE STOK GİRİŞİ (Katalog)');
    showToast(`"${p.name}" stoğu ${qty} olarak güncellendi.`);
    if (typeof renderGrid === 'function') renderGrid();
    renderKatalogSearchResults();
  });
}

// ---------- 6) KATALOGDAN HIZLI ARAMA ----------

// toggleGridGroup hem Ana Stok Izgarası'ndan hem Kataloglar > Hızlı Ara'dan
// çağrılır; "ks-" ön ekiyle gelen anahtarlar arama kutusuna, diğerleri ana
// ızgaraya aittir — hangi ekran açıksa sadece o yeniden çizilir.
function toggleGridGroup(baseKey) {
  if (gridGroupExpanded.has(baseKey)) gridGroupExpanded.delete(baseKey);
  else gridGroupExpanded.add(baseKey);
  if (baseKey.startsWith('ks-')) {
    if (typeof renderKatalogSearchResults === 'function') renderKatalogSearchResults();
  } else {
    renderGrid();
  }
}

function renderKatalogSearchResults() {
  const box = document.getElementById('katalog-search-results');
  if (!box) return;
  const term = (document.getElementById('katalog-search').value || '').trim();
  if (term.length < 2) { box.innerHTML = ''; return; }

  const termNorm = normalizeTr(term);

  // 1) Stoktaki ürünler: doğrudan kod eşleşmesi + akıllı isim eşleştirme.
  const stokProducts = [];
  const directCodeMatch = productsData[term.toUpperCase()];
  if (directCodeMatch) stokProducts.push(directCodeMatch);
  findSimilarProducts(term, 8).forEach(m => {
    if (!stokProducts.some(p => p.code === m.product.code)) stokProducts.push(m.product);
  });

  // 2) Tekil ürün fişleri
  const fisResults = [];
  Object.entries(catalogMetaData).forEach(([id, m]) => {
    if (normalizeTr(m.name).includes(termNorm) || (m.brand && normalizeTr(m.brand).includes(termNorm))) {
      fisResults.push({ id, meta: m });
    }
  });

  // 3) Boru tipi/boyutları — pseudo bir "ürün" nesnesine çevirip Ana Stok
  // Izgarası'ndaki İLE AYNI gruplama motorunu (groupProductsForDisplay)
  // kullanıyoruz, böylece "Dirsek" tek başlık altında, 50/70/100 açılıp
  // kapanan bir liste olarak görünür.
  const pipeProducts = [];
  Object.entries(pipeTypesData).forEach(([tipId, t]) => {
    if (!normalizeTr(t.name).includes(termNorm)) return;
    Object.entries(t).forEach(([k, s]) => {
      if (k === 'name') return;
      pipeProducts.push({
        code: `PIPE-${tipId}-${k}`, name: `${t.name} ${s.size}`, qty: s.stock || 0,
        price: s.price || 0, unit: 'Adet', brand: s.brand || null,
        __pipe: { tipId, boyutId: k }
      });
    });
  });

  if (stokProducts.length === 0 && fisResults.length === 0 && pipeProducts.length === 0) {
    box.innerHTML = `<p style="font-size:12px; color:var(--steel); text-align:center; padding:10px 0;">Sonuç bulunamadı.</p>`;
    return;
  }

  const parts = [];

  groupProductsForDisplay(stokProducts.slice(0, 30)).forEach(entry => {
    if (entry.type === 'group') parts.push(renderKatalogSearchGroup(entry.baseKey, entry.baseLabel, entry.items, 'stok'));
    else parts.push(renderKatalogSearchRow(entry.product, 'stok'));
  });

  fisResults.forEach(r => {
    const m = r.meta;
    parts.push(`
      <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 0; border-top:1px dashed var(--steel-line); font-size:12px;">
        <span>🧾 <strong>${m.name}</strong> ${m.brand ? `<small style="color:var(--steel);">(${m.brand})</small>` : ''}${m.catalogPrice ? `<br><small style="color:var(--steel);">Katalog Fiyatı: ₺${formatMoney(m.catalogPrice)}</small>` : ''}</span>
        <button type="button" class="btn btn-success btn-sm" style="width:auto;" onclick="openKatalogPricingModalFromMeta('${r.id}')">💰 Fiyatlandır</button>
      </div>
    `);
  });

  groupProductsForDisplay(pipeProducts).forEach(entry => {
    if (entry.type === 'group') parts.push(renderKatalogSearchGroup(entry.baseKey, entry.baseLabel, entry.items, 'boru'));
    else parts.push(renderKatalogSearchRow(entry.product, 'boru'));
  });

  box.innerHTML = parts.join('');
}

// Tek bir arama sonucu satırı (grup içinde ya da tek başına gösterilebilir).
function renderKatalogSearchRow(p, kind) {
  if (kind === 'boru') {
    const { tipId, boyutId } = p.__pipe;
    return `
      <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 0; border-top:1px dashed var(--steel-line); font-size:12px;">
        <span>🔧 <strong>${p.name}</strong> ${p.brand ? `<small style="color:var(--steel);">(${p.brand})</small>` : ''}<br><small style="color:var(--steel);">Stok: ${p.qty || 0} · Satış: ₺${formatMoney(p.price || 0)}</small></span>
        <button type="button" class="btn btn-info btn-sm" style="width:auto;" onclick="openPipeSizeModal('${tipId}','${boyutId}')">✏️ Düzenle</button>
      </div>
    `;
  }
  return `
    <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 0; border-top:1px dashed var(--steel-line); font-size:12px;">
      <span>📦 <strong>${p.name}</strong> <small style="color:var(--steel); font-family:'IBM Plex Mono';">(${p.code}${p.brand ? ', ' + p.brand : ''})</small><br><small style="color:var(--steel);">Stok: ${p.qty || 0} · Satış: ₺${formatMoney(p.price || 0)}</small></span>
      <span style="display:flex; gap:6px; flex-shrink:0;">
        <button type="button" class="btn btn-info btn-sm" style="width:auto;" onclick="openManualStockOverride('${p.code}')">🔢 Stok</button>
        <button type="button" class="btn btn-success btn-sm" style="width:auto;" onclick="openKatalogPricingModalFromProduct('${p.code}')">💰</button>
      </span>
    </div>
  `;
}

// Ana Stok Izgarası'ndaki grup başlığıyla AYNI görünüm (açılıp kapanan
// "📦 Dirsek (3 ölçü)" başlığı), sadece arama kutusuna uygun daha kompakt.
function renderKatalogSearchGroup(baseKey, baseLabel, items, kind) {
  const groupKey = 'ks-' + kind + '-' + baseKey;
  const isOpen = gridGroupExpanded.has(groupKey);
  const totalQty = items.reduce((s, p) => s + (parseFloat(p.qty) || 0), 0);
  const prices = items.map(p => parseFloat(p.price) || 0);
  const minPrice = Math.min(...prices), maxPrice = Math.max(...prices);
  const priceRange = minPrice === maxPrice ? `₺${formatMoney(minPrice)}` : `₺${formatMoney(minPrice)} – ₺${formatMoney(maxPrice)}`;
  return `
    <div class="group-card" style="padding:10px 12px; margin-top:8px;">
      <div class="group-header" onclick="toggleGridGroup('${groupKey}')">
        <div>
          <div class="group-title" style="font-size:13px;">${kind === 'boru' ? '🔧' : '📦'} ${baseLabel} <span style="font-weight:600; color:var(--steel); font-size:11px;">(${items.length} ölçü)</span></div>
          <div class="group-meta">Toplam Stok: <b>${totalQty}</b> • Fiyat Aralığı: <b>${priceRange}</b></div>
        </div>
        <div class="group-caret ${isOpen ? 'open' : ''}">▶</div>
      </div>
      ${isOpen ? `<div style="margin-top:4px;">${items.map(p => renderKatalogSearchRow(p, kind)).join('')}</div>` : ''}
    </div>
  `;
}


// ============================================================
// FİŞ DÜZENLEME — TOPLU FİYAT DÜZELTME
// Eski listeden girilmiş fiyatları: (1) yeni fiyat listesi (Excel/CSV) ile eşleştirerek ya da
// (2) % zam/indirimle düzeltir; satış fiyatını alış + KDV + kâr ile yeniden hesaplar.
// Sadece receiptEditItems'ı değiştirir; stoğa/borca yazma işi mevcut saveReceiptEdit()'te kalır.
// ============================================================
let reBulkFileRows = null;
let reBulkPlan = [];

function reBulkEsc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function reBulkNum(id) { const el = document.getElementById(id); return el ? parseTrNumber(el.value) : null; }

function reBulkLoadFile(input) {
  const f = input.files && input.files[0];
  const st = document.getElementById('re-bulk-file-status');
  const mapBox = document.getElementById('re-bulk-map');
  reBulkFileRows = null; mapBox.style.display = 'none'; mapBox.innerHTML = ''; st.textContent = '';
  if (!f) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
      if (!rows.length) { st.style.color = 'var(--rust)'; st.textContent = 'Dosyada okunacak satır bulunamadı.'; return; }
      reBulkFileRows = rows;
      const headers = Object.keys(rows[0]);
      const g = (arr) => guessColumnForField(headers, arr);
      const bSel = g(['barkod', 'barcode', 'ean', 'stok kodu', 'ürün kodu', 'urun kodu', 'kod']);
      const nSel = g(['ürün adı', 'urun adi', 'ürün ismi', 'urun ismi', 'stok adı', 'stok adi', 'malzeme', 'açıklama', 'aciklama', 'isim', 'ad']);
      const pSel = g(['alış fiyat', 'alis fiyat', 'liste fiyat', 'birim fiyat', 'geliş', 'gelis', 'fiyat', 'price']);
      const opts = (sel) => '<option value="">— yok —</option>' + headers.map(h => `<option value="${reBulkEsc(h)}" ${h === sel ? 'selected' : ''}>${reBulkEsc(h)}</option>`).join('');
      mapBox.innerHTML = `<div class="form-row" style="grid-template-columns:repeat(3,1fr); margin-bottom:0;">
        <div><label>Barkod / Kod sütunu</label><select id="re-bulk-col-barcode">${opts(bSel)}</select></div>
        <div><label>Ürün adı sütunu</label><select id="re-bulk-col-name">${opts(nSel)}</select></div>
        <div><label>Yeni alış fiyatı sütunu *</label><select id="re-bulk-col-price">${opts(pSel)}</select></div>
      </div>`;
      mapBox.style.display = 'block';
      st.style.color = 'var(--success)'; st.textContent = `✔ ${rows.length} satır okundu. Sütunları kontrol edip Önizle'ye basın.`;
    } catch (err) { st.style.color = 'var(--rust)'; st.textContent = 'Dosya okunamadı: ' + (err.message || err); }
  };
  reader.readAsArrayBuffer(f);
}

function reBulkBuildPlan() {
  const colV = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
  const bc = colV('re-bulk-col-barcode'), nc = colV('re-bulk-col-name'), pc = colV('re-bulk-col-price');
  const useFile = !!(reBulkFileRows && pc && (bc || nc));
  const disc = Math.min(100, Math.max(0, reBulkNum('re-bulk-disc') || 0));
  const adj = reBulkNum('re-bulk-adj');
  const vatIn = reBulkNum('re-bulk-vat');
  const profIn = reBulkNum('re-bulk-profit');
  const doSale = !!document.getElementById('re-bulk-sale').checked;

  const byBar = {}, byName = {};
  if (useFile) {
    reBulkFileRows.forEach(r => {
      const price = parseTrNumber(r[pc]);
      if (price === null || price <= 0) return;
      if (bc) { const b = fisNormBarcode(r[bc]).toUpperCase(); if (b) { byBar[b] = price; byBar[b.replace(/^0+/, '')] = price; } }
      if (nc) { const n = normalizeTr(String(r[nc] || '')); if (n) byName[n] = price; }
    });
  }

  return receiptEditItems.map((it, idx) => {
    const p = it.code ? productsData[it.code] : null;
    const oldCost = Number(it.cost) || 0;
    let newCost = oldCost, note = '', matched = false;
    let listPrice = null;
    if (useFile) {
      const keys = [it.code, p && p.barcode].filter(Boolean).map(k => fisNormBarcode(k).toUpperCase());
      for (const k of keys) {
        if (byBar[k] !== undefined) { listPrice = byBar[k]; break; }
        const sk = k.replace(/^0+/, '');
        if (sk && byBar[sk] !== undefined) { listPrice = byBar[sk]; break; }
      }
      if (listPrice === null) { const n = normalizeTr(it.name || ''); if (n && byName[n] !== undefined) listPrice = byName[n]; }
    }
    if (listPrice !== null) { newCost = fisRound(listPrice * (1 - disc / 100), 4); matched = true; note = 'listeden'; }
    else if (adj !== null && adj !== 0 && oldCost > 0) { newCost = fisRound(oldCost * (1 + adj / 100), 4); matched = true; note = '% değişim'; }
    else if (useFile) note = '⚠ listede eşleşmedi';

    const vat = vatIn !== null ? vatIn : ((it.vat != null && it.vat !== '') ? Number(it.vat) : ((p && p.vat != null && p.vat !== '') ? Number(p.vat) : 0));
    const prof = profIn !== null ? profIn : ((it.targetProfit != null && it.targetProfit !== '') ? Number(it.targetProfit) : ((p && p.targetProfit != null && p.targetProfit !== '') ? Number(p.targetProfit) : null));
    let newSale = null;
    if (doSale && matched && prof !== null && newCost > 0) newSale = fisRound(newCost * (1 + vat / 100) * (1 + prof / 100), 2);
    else if (doSale && matched && prof === null) note += (note ? ' · ' : '') + 'kâr % yok, satış değişmedi';
    if (Number(it.discount) > 0 && matched) note += (note ? ' · ' : '') + '⚠ ₺ iskonto var, kontrol edin';

    const curSale = p ? (Number(p.price) || 0) : (Number(it.price) || 0);
    const changed = matched && (Math.abs(newCost - oldCost) > 0.00001 || (newSale !== null && Math.abs(newSale - curSale) > 0.004));
    return { idx, name: it.name, oldCost, newCost, curSale, newSale, vat, prof, changed, note };
  });
}

function reBulkPreview() {
  const box = document.getElementById('re-bulk-preview');
  const btn = document.getElementById('re-bulk-apply-btn');
  if (!receiptEditItems.length) { box.innerHTML = '<p style="font-size:12px; color:var(--rust);">Fişte kalem yok.</p>'; btn.style.display = 'none'; return; }
  const noFileChosen = reBulkFileRows && !document.getElementById('re-bulk-col-price')?.value;
  if (noFileChosen) { box.innerHTML = '<p style="font-size:12px; color:var(--rust);">Lütfen yeni alış fiyatı sütununu seçin.</p>'; btn.style.display = 'none'; return; }

  reBulkPlan = reBulkBuildPlan();
  const changed = reBulkPlan.filter(x => x.changed);
  if (!changed.length) {
    box.innerHTML = '<p style="font-size:12px; color:var(--rust);">Değişecek kalem bulunamadı. Fiyat listesi yükleyin veya % zam/indirim girin.</p>' +
      (reBulkPlan.some(x => x.note.includes('eşleşmedi')) ? '<p style="font-size:11px; color:var(--steel);">Eşleşmeyen kalemler için barkod/ad sütunlarını kontrol edin.</p>' : '');
    btn.style.display = 'none'; return;
  }
  let oldSum = 0, newSum = 0;
  reBulkPlan.forEach(x => {
    const it = receiptEditItems[x.idx], q = Number(it.qty) || 0, d = Number(it.discount) || 0;
    oldSum += Math.max(0, q * x.oldCost - d);
    newSum += Math.max(0, q * (x.changed ? x.newCost : x.oldCost) - d);
  });
  const unmatched = reBulkPlan.filter(x => x.note.includes('eşleşmedi')).length;
  const rowsHtml = reBulkPlan.map(x => {
    const col = x.changed ? '' : 'opacity:.55;';
    const costTxt = x.changed ? `₺${formatMoney(x.oldCost)} → <b>₺${formatMoney(x.newCost)}</b>` : `₺${formatMoney(x.oldCost)}`;
    const saleTxt = x.newSale !== null ? `₺${formatMoney(x.curSale)} → <b>₺${formatMoney(x.newSale)}</b>` : `₺${formatMoney(x.curSale)}`;
    return `<tr style="border-top:1px solid var(--steel-line); ${col}">
      <td style="padding:4px;"><input type="checkbox" id="re-bulk-chk-${x.idx}" ${x.changed ? 'checked' : 'disabled'} style="width:auto;"></td>
      <td style="padding:4px;">${reBulkEsc(x.name)}</td>
      <td style="padding:4px; font-family:'IBM Plex Mono'; white-space:nowrap;">${costTxt}</td>
      <td style="padding:4px; font-family:'IBM Plex Mono'; white-space:nowrap;">${saleTxt}</td>
      <td style="padding:4px; font-size:10px; color:var(--steel);">${reBulkEsc(x.note)}</td></tr>`;
  }).join('');
  box.innerHTML = `<p style="font-size:12px; margin:0 0 6px;"><b>${changed.length}</b> kalem değişecek${unmatched ? `, <span style="color:var(--rust);">${unmatched} kalem eşleşmedi</span>` : ''}.
      Fiş toplamı: ₺${formatMoney(oldSum)} → <b>₺${formatMoney(newSum)}</b> (fark ${newSum - oldSum >= 0 ? '+' : '−'}₺${formatMoney(Math.abs(newSum - oldSum))}).</p>
    <div style="overflow-x:auto;"><table style="width:100%; border-collapse:collapse; font-size:11px;">
      <tr style="text-align:left; background:var(--bg);"><th style="padding:4px;"></th><th style="padding:4px;">Ürün</th><th style="padding:4px;">Alış (fiş)</th><th style="padding:4px;">Satış (stokta)</th><th style="padding:4px;">Not</th></tr>${rowsHtml}</table></div>`;
  btn.style.display = 'inline-block';
}

function reBulkApply() {
  if (!reBulkPlan.length) return;
  let n = 0;
  reBulkPlan.forEach(pl => {
    const chk = document.getElementById('re-bulk-chk-' + pl.idx);
    if (!pl.changed || !chk || !chk.checked) return;
    const it = receiptEditItems[pl.idx]; if (!it) return;
    it.cost = pl.newCost;
    it.total = fisRound(Math.max(0, (Number(it.qty) || 0) * it.cost - (Number(it.discount) || 0)), 2);
    if (pl.newSale !== null) {
      it.vat = pl.vat; it.targetProfit = pl.prof;
      if (it.isNew) { it.price = pl.newSale; }
      else { it.newPrice = pl.newSale; it.updatePrices = true; }
    }
    n++;
  });
  reBulkPlan = [];
  document.getElementById('re-bulk-preview').innerHTML = '';
  document.getElementById('re-bulk-apply-btn').style.display = 'none';
  renderReceiptEditItems();
  showToast(`${n} kalem listeye işlendi. Stoğa ve borca yazmak için en alttaki "Değişiklikleri Kaydet"e basın.`);
}



// ============================================================
// 4 HANELİ İADE KODLARI
// Her ürüne benzersiz, 4 haneli bir kod verilir (yönetici oturumunda otomatik).
// Müşteri iade ederken kağıda sadece bu kodu yazar.
// ============================================================
var _rcBusy = false;

function getReturnCodeOf(code) {
  const p = productsData[code];
  return (p && p.returnCode) ? String(p.returnCode) : '';
}

function buildReturnCodeIndex() {
  const m = {};
  Object.values(productsData).forEach(p => { if (p && p.returnCode) m[String(p.returnCode)] = p; });
  return m;
}

function ensureReturnCodes() {
  if (currentRole !== 'admin' || _rcBusy) return;
  const used = new Set();
  const missing = [];
  Object.keys(productsData).sort().forEach(k => {
    const p = productsData[k];
    if (!p || !p.code) return;
    const rc = String(p.returnCode || '');
    if (/^\d{4}$/.test(rc) && !used.has(rc)) used.add(rc); else missing.push(p.code);
  });
  if (!missing.length || used.size + missing.length > 9000) return;

  _rcBusy = true;
  const updates = {};
  missing.forEach(code => {
    let n;
    do { n = String(1000 + Math.floor(Math.random() * 9000)); } while (used.has(n));
    used.add(n);
    updates[code + '/returnCode'] = n;
  });

  const keys = Object.keys(updates);
  const chunks = [];
  for (let i = 0; i < keys.length; i += 300) {
    const part = {};
    keys.slice(i, i + 300).forEach(k => part[k] = updates[k]);
    chunks.push(part);
  }
  chunks.reduce((p, part) => p.then(() => db.update(part)), Promise.resolve())
    .then(() => { _rcBusy = false; showToast(`🔁 ${missing.length} ürüne 4 haneli iade kodu atandı.`); })
    .catch(err => {
      console.error('İade kodu atanamadı:', err);
      setTimeout(() => { _rcBusy = false; }, 60000);
    });
}

// ============================================================
// SATIŞ FİŞ KAĞIDI (A5) — iade bölümlü
// Üstteki sabit bilgileri buradan değiştirebilirsiniz.
// ============================================================
var SALE_FORM_INFO = {
  brand: 'REYHANİ',
  sub: 'CAM VE İNŞAAT MALZ. TİC.',
  phones: 'Hüseyin 0532 316 01 33 &nbsp;&nbsp; Edhan 0535 877 72 60',
  address: 'Gözcüler Mah. Prof İskender Sayek Cad. No: 9 Arsuz/HATAY',
  footerText: 'Yukarıda kayıtlı malları tamamen sağlam ve eksiksiz teslim aldım.'
};

function printSaleForm(items, total, customer, meta) {
  meta = meta || {};
  const area = document.getElementById('form-print-area');
  if (!area) { alert('Fiş kağıdı şablonu bulunamadı.'); return; }
  const esc = cartEsc;
  const now = new Date();
  const dateStr = meta.date || now.toLocaleDateString('tr-TR');
  const no = meta.receiptNo || String(now.getTime()).slice(-8);
  const MIN_ROWS = 10;

  let grand = 0;
  const rows = items.map(it => {
    const qty = Number(it.qty) || 0;
    const price = Number(it.price) || 0;
    const line = Math.round(qty * price * 100) / 100;
    grand += line;
    const rc = it.returnCode || getReturnCodeOf(it.code);
    return `<tr>
      <td><div class="sf-name"><span>${esc(it.name)}</span>${rc ? `<b class="sf-rc">${esc(rc)}</b>` : ''}</div></td>
      <td class="sf-c">${esc(qty)} ${esc(it.unit || 'Adet')}</td>
      <td class="sf-r">${formatMoney(price)}</td>
      <td class="sf-r">${formatMoney(line)}</td></tr>`;
  });
  while (rows.length < MIN_ROWS) rows.push('<tr><td>&nbsp;</td><td></td><td></td><td></td></tr>');

  const boxes = '<span class="sf-box"></span>'.repeat(4);
  const retRow = `<tr><td>${boxes}</td><td class="sf-adet"></td><td>${boxes}</td><td class="sf-adet"></td></tr>`;
  const shownTotal = (total != null) ? total : Math.round(grand * 100) / 100;
  const I = SALE_FORM_INFO;

  area.innerHTML = `
    <div class="sf-page">
      <div class="sf-head">
        <div class="sf-logo"></div>
        <div class="sf-title">
          <div class="sf-brand">${I.brand}</div>
          <div class="sf-sub">${I.sub}</div>
          <div class="sf-contact">${I.phones}</div>
          <div class="sf-contact">${I.address}</div>
        </div>
        <div class="sf-no"><div>SATIŞ FİŞİ${meta.debt ? ' (BORÇ)' : ''}</div><div>No: ${esc(no)}</div></div>
      </div>
      <div class="sf-meta">
        <div>Sayın, <span class="sf-line">${esc(customer || '')}</span></div>
        <div>Tarih: <span class="sf-line sm">${esc(dateStr)}</span></div>
      </div>
      <table class="sf-table">
        <thead><tr><th>C İ N S İ</th><th>MİKTARI</th><th>FİYATI</th><th>TUTARI</th></tr></thead>
        <tbody>${rows.join('')}</tbody>
      </table>
      <div class="sf-total">TOPLAM (KDV dahil): ₺${formatMoney(shownTotal)}</div>
      ${meta.debt ? `<div class="sf-debt">${meta.debt.paid > 0 ? `PEŞİN ÖDENEN: ₺${formatMoney(meta.debt.paid)} &nbsp;|&nbsp; ` : ''}KALAN BORÇ: ₺${formatMoney(meta.debt.remaining)}${meta.debt.due ? ` &nbsp;|&nbsp; VADE: ${esc(meta.debt.due)}` : ''}</div>` : ''}
      <div class="sf-foot">
        <div style="max-width:52mm;">${I.footerText}</div>
        <div class="sf-sign"><div>TESLİM EDEN</div><div>TESLİM ALAN</div></div>
      </div>
      <div class="sf-return">
        <h4>İ A D E &nbsp; B Ö L Ü M Ü</h4>
        <p>İade edilen ürünün yanındaki 4 haneli kodu kutulara, adedini yanındaki kutuya yazınız.</p>
        <table class="sf-rtable">
          <thead><tr><th>İade Kodu</th><th>Adet</th><th>İade Kodu</th><th>Adet</th></tr></thead>
          <tbody>${retRow}${retRow}${retRow}${retRow}</tbody>
        </table>
        <div class="sf-rsign"><span>İade Tarihi: ......../......../........</span><span>Teslim Eden (İmza): ................................</span></div>
      </div>
    </div>`;

  let st = document.getElementById('dyn-page-size');
  if (!st) { st = document.createElement('style'); st.id = 'dyn-page-size'; document.head.appendChild(st); }
  st.textContent = '@page{size:A5 portrait;margin:6mm;}';

  const cleanup = () => {
    document.body.classList.remove('printing-form');
    const s2 = document.getElementById('dyn-page-size');
    if (s2) s2.remove();
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  document.body.classList.add('printing-form');
  setTimeout(() => window.print(), 300);
}

function printOrderFormById(orderId) {
  const target = globalPastOrders[orderId];
  if (!target || !target.orderData || !Array.isArray(target.orderData.items)) {
    alert("Bu satışın detayları bulunamadı.");
    return;
  }
  const o = target.orderData;
  const parts = String(target.date || '').split('-');
  const dateTr = parts.length === 3 ? `${parts[2]}.${parts[1]}.${parts[0]}` : '';
  printSaleForm(o.items, o.total, o.customer || '', {
    date: dateTr || undefined,
    receiptNo: String(orderId).replace('SATIŞ-', '').slice(-8),
    debt: (typeof saleDebtMeta === 'function') ? saleDebtMeta(orderId) : null
  });
}

// ============================================================
// İADE FİŞİ OKUMA — 4 haneli kod → ürün → müşteri bakiyesinden düş
// ============================================================
var retItems = [];
var retOpenBalance = null;
var _retBusy = false;

function closeReturnModal() {
  const m = document.getElementById('return-modal');
  if (m) m.style.display = 'none';
}

function openReturnModal() {
  if (currentRole !== 'admin') { alert('İade işlemi ve müşteri bakiyesi düzeltme için yönetici yetkisi gerekir.'); return; }
  retItems = [];
  retOpenBalance = null;
  const sel = document.getElementById('ret-customer');
  if (sel) {
    const list = Object.keys(customersData || {}).map(k => ({ k, name: customersData[k].name || '' }))
      .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    sel.innerHTML = '<option value="">— Müşteri seçin —</option>' + list.map(c => `<option value="${cartEsc(c.k)}">${cartEsc(c.name)}</option>`).join('');
    sel.value = '';
  }
  const hint = document.getElementById('ret-cust-hint'); if (hint) hint.textContent = '';
  const st = document.getElementById('return-photo-status'); if (st) { st.style.display = 'none'; st.innerHTML = ''; }
  document.getElementById('return-modal').style.display = 'flex';
  renderReturnList();
}

function pushReturnItem(rawCode, qty) {
  const code = String(rawCode || '').replace(/\s/g, '');
  const p = /^\d{4}$/.test(code) ? buildReturnCodeIndex()[code] : null;
  const q = (isFinite(qty) && qty > 0) ? qty : 1;
  if (p) {
    const ex = retItems.find(r => r.productCode === p.code);
    if (ex) { ex.qty = Math.round((ex.qty + q) * 1000) / 1000; return; }
  }
  retItems.push({
    rawCode: code, qty: q, matched: !!p, include: !!p,
    productCode: p ? p.code : null, name: p ? p.name : '', unit: p ? (p.unit || 'Adet') : '',
    price: p ? (Number(p.price) || 0) : 0
  });
}

function addReturnManual() {
  const codeEl = document.getElementById('ret-code');
  const qtyEl = document.getElementById('ret-qty');
  const code = (codeEl.value || '').trim();
  if (!/^\d{4}$/.test(code)) { alert('Lütfen 4 haneli kodu girin.'); return; }
  pushReturnItem(code, parseFloat(String(qtyEl.value).replace(',', '.')) || 1);
  codeEl.value = ''; qtyEl.value = '1';
  codeEl.focus();
  renderReturnList();
}

function retTotal() {
  let t = 0;
  retItems.forEach(r => { if (r.include && r.matched) t += (Number(r.qty) || 0) * (Number(r.price) || 0); });
  return Math.round(t * 100) / 100;
}

function renderReturnList() {
  const box = document.getElementById('ret-list');
  const sumEl = document.getElementById('ret-summary');
  const btn = document.getElementById('ret-confirm-btn');
  if (!box) return;

  if (!retItems.length) {
    box.innerHTML = '<div class="sh-empty">Henüz iade satırı yok. Fotoğraf yükleyin veya yukarıdan kodu elle ekleyin.</div>';
  } else {
    box.innerHTML = retItems.map((r, i) => {
      const amt = Math.round((Number(r.qty) || 0) * (Number(r.price) || 0) * 100) / 100;
      if (!r.matched) {
        return `<div class="ret-row bad">
          <span></span>
          <div><span class="ret-code">${cartEsc(r.rawCode || '?')}</span><div class="ret-name" style="color:#B91C1C;">Bu koda ait ürün bulunamadı</div></div>
          <span class="ret-q"></span><span class="ret-p"></span><span class="ret-amt"></span>
          <button type="button" class="pos-del" onclick="removeReturnItem(${i})" title="Satırı sil">🗑️</button></div>`;
      }
      return `<div class="ret-row">
        <input type="checkbox" ${r.include ? 'checked' : ''} onchange="toggleReturnItem(${i}, this.checked)">
        <div><span class="ret-code">🔁 ${cartEsc(r.rawCode)}</span><div class="ret-name">${cartEsc(r.name)}</div></div>
        <input class="ret-q" type="number" min="0.001" step="any" value="${r.qty}" onchange="setReturnQty(${i}, this.value)" title="Adet (${cartEsc(r.unit)})">
        <input class="ret-p" type="number" min="0" step="any" value="${r.price}" onchange="setReturnPrice(${i}, this.value)" title="Birim fiyat">
        <div class="ret-amt">₺${formatMoney(amt)}</div>
        <button type="button" class="pos-del" onclick="removeReturnItem(${i})" title="Satırı sil">🗑️</button></div>`;
    }).join('');
  }

  const total = retTotal();
  let txt = `İade tutarı: ₺${formatMoney(total)}`;
  if (retOpenBalance !== null) {
    txt += ` · Güncel bakiye: ₺${formatMoney(retOpenBalance)} → İade sonrası: ₺${formatMoney(Math.max(0, Math.round((retOpenBalance - total) * 100) / 100))}`;
    if (total > retOpenBalance + 0.004) txt += ` · ⚠️ Bakiyeyi aşan ₺${formatMoney(Math.round((total - retOpenBalance) * 100) / 100)} bakiyeden düşülemez`;
  }
  if (sumEl) sumEl.textContent = txt;
  const sel = document.getElementById('ret-customer');
  if (btn) btn.disabled = !(total > 0 && sel && sel.value) || _retBusy;
}

function toggleReturnItem(i, v) { if (retItems[i]) { retItems[i].include = !!v; renderReturnList(); } }
function removeReturnItem(i) { retItems.splice(i, 1); renderReturnList(); }
function setReturnQty(i, v) {
  const n = parseFloat(String(v).replace(',', '.'));
  if (retItems[i] && isFinite(n) && n > 0) retItems[i].qty = Math.round(n * 1000) / 1000;
  renderReturnList();
}
function setReturnPrice(i, v) {
  const n = parseFloat(String(v).replace(',', '.'));
  if (retItems[i] && isFinite(n) && n >= 0) retItems[i].price = n;
  renderReturnList();
}

function onReturnCustomerChange() {
  const sel = document.getElementById('ret-customer');
  retOpenBalance = null;
  if (!sel || !sel.value) { renderReturnList(); return; }
  const c = customersData[sel.value];
  if (!c) { renderReturnList(); return; }
  dbCustomerDebts.once('value', snap => {
    const debts = snap.val() || {};
    let sum = 0;
    Object.keys(debts).forEach(k => {
      const d = debts[k];
      if (!matchesCustomer(d, c.name, c.phone) || d.status === 'Kapalı') return;
      sum += d.remaining != null ? Number(d.remaining) : Number(d.amount) || 0;
    });
    if (sel.value) { retOpenBalance = Math.round(sum * 100) / 100; renderReturnList(); }
  });
  renderReturnList();
}

async function processReturnPhoto(event) {
  const file = event.target.files[0];
  if (!file) return;
  if (currentRole !== 'admin') { alert('Bu işlem için yönetici yetkisi gerekir.'); event.target.value = ''; return; }

  let apiKey = getGeminiApiKey();
  if (!apiKey) {
    apiKey = prompt("Bu özelliği kullanabilmek için Google API Anahtarınızı girmelisiniz:");
    if (!apiKey) { event.target.value = ''; return; }
    saveGeminiApiKey(apiKey);
  }

  const statusEl = document.getElementById('return-photo-status');
  statusEl.style.display = 'block';
  statusEl.style.color = '#F59E0B';
  statusEl.innerHTML = '⏳ İade bölümü okunuyor...';

  try {
    const base64Data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result);
      reader.onerror = e => reject(e);
    });
    const pureBase64 = base64Data.split(',')[1];

    const prompt1 = "Görsel, bir cam/inşaat malzemeleri mağazasının SATIŞ FİŞİ kağıdıdır. Kağıdın alt kısmında 'İADE BÖLÜMÜ' başlıklı bir kutu vardır; müşteri iade ettiği ürünleri burada, her satıra 4 haneli bir ürün KODU (kutucuklara veya düz yazı) ve yanına ADET yazarak belirtir. " +
      "SADECE İADE BÖLÜMÜNDEKİ el yazısı satırları oku; yukarıdaki satış kalemlerini ve ürün adlarının yanındaki BASILI kodları ASLA alma. Ayrıca kağıdın üstündeki 'Sayın' satırındaki müşteri adını oku. " +
      "Cevabı SADECE şu JSON olarak ver, başka hiçbir açıklama yazma: {\"customer\":\"müşteri adı veya boş\",\"returns\":[{\"code\":\"4821\",\"qty\":1}]}. " +
      "code mutlaka 4 karakter olsun; okuyamadığın bir rakam yerine ? yaz. Adet yazılmamışsa qty 1 olsun. İade bölümü boşsa returns boş dizi olsun.";

    const apiUrl = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=" + encodeURIComponent(apiKey.trim());
    const response = await fetch(apiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt1 }, { inlineData: { mimeType: file.type || "image/jpeg", data: pureBase64 } }] }] })
    });
    const data = await response.json();
    if (data.error) throw new Error(data.error.message);
    if (!data.candidates || !data.candidates[0]?.content?.parts[0]?.text) throw new Error("Yapay zeka görselden veri okuyamadı.");

    const textResult = data.candidates[0].content.parts[0].text.replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
    const parsed = JSON.parse(textResult);
    const rets = Array.isArray(parsed.returns) ? parsed.returns : [];
    if (!rets.length) throw new Error("İade bölümünde yazılı kod bulunamadı.");

    retItems = [];
    rets.forEach(r => pushReturnItem(String(r.code || ''), parseFloat(r.qty) || 1));

    // Slipteki müşteri adını kayıtlı müşterilerle eşleştirmeye çalış
    const hint = document.getElementById('ret-cust-hint');
    const sel = document.getElementById('ret-customer');
    const readName = String(parsed.customer || '').trim();
    let guessed = false;
    if (readName && sel) {
      let bestKey = null, bestS = 0;
      Object.keys(customersData || {}).forEach(k => {
        const s = custNameSimilarity(readName, customersData[k].name);
        if (s > bestS) { bestS = s; bestKey = k; }
      });
      if (bestKey && bestS >= 0.75) { sel.value = bestKey; guessed = true; onReturnCustomerChange(); }
    }
    if (hint) {
      hint.textContent = readName
        ? (guessed ? `Kağıtta okunan isim: "${readName}" — eşleşen müşteri seçildi, lütfen doğrulayın.` : `Kağıtta okunan isim: "${readName}" — kayıtlı müşterilerle eşleşmedi, listeden seçin.`)
        : 'Kağıtta müşteri adı okunamadı, listeden seçin.';
    }

    renderReturnList();
    const okCount = retItems.filter(r => r.matched).length;
    statusEl.style.color = '#10B981';
    statusEl.innerHTML = `✅ ${retItems.length} iade satırı okundu (${okCount} ürünle eşleşti${retItems.length - okCount ? `, ${retItems.length - okCount} kod bulunamadı` : ''}). Onaylamadan önce kontrol edin!`;
  } catch (err) {
    statusEl.style.color = '#EF4444';
    statusEl.innerHTML = '❌ İade okunamadı: ' + (typeof friendlyAIErrorMessage === 'function' ? friendlyAIErrorMessage(err) : err.message);
  } finally {
    event.target.value = '';
  }
}

async function confirmReturn() {
  if (currentRole !== 'admin' || _retBusy) return;
  const sel = document.getElementById('ret-customer');
  const key = sel ? sel.value : '';
  const c = key ? customersData[key] : null;
  const chosen = retItems.filter(r => r.include && r.matched && r.qty > 0);
  if (!c) { alert('Lütfen müşteriyi seçin.'); return; }
  if (!chosen.length) { alert('İade edilecek en az bir ürün seçili olmalı.'); return; }
  const total = retTotal();
  if (total <= 0) { alert('İade tutarı 0 görünüyor, fiyatları kontrol edin.'); return; }

  const snap = await dbCustomerDebts.once('value');
  const debts = snap.val() || {};
  const remOf = x => x.remaining != null ? Number(x.remaining) : Number(x.amount) || 0;
  const open = Object.keys(debts)
    .filter(k => matchesCustomer(debts[k], c.name, c.phone) && debts[k].status !== 'Kapalı' && remOf(debts[k]) > 0.004)
    .map(k => ({ k, d: debts[k] }))
    .sort((a, b) => (a.d.createdAt || '').localeCompare(b.d.createdAt || ''));
  const totalOpen = Math.round(open.reduce((s, x) => s + remOf(x.d), 0) * 100) / 100;
  const applied = Math.min(total, totalOpen);
  const leftover = Math.round((total - applied) * 100) / 100;
  const restock = document.getElementById('ret-restock').checked;

  let msg = `${c.name}\n\nİade tutarı: ₺${formatMoney(total)}\nGüncel bakiye: ₺${formatMoney(totalOpen)} → ₺${formatMoney(totalOpen - applied)}`;
  if (leftover > 0.004) msg += `\n\n⚠️ Bakiyeyi aşan ₺${formatMoney(leftover)} bakiyeden düşülemez (müşteriye ayrıca ödenmeli).`;
  msg += restock ? '\n\nÜrünler stoğa geri eklenecek.' : '\n\nÜrünler stoğa eklenmeyecek.';
  msg += '\n\nOnaylıyor musunuz?';
  if (!confirm(msg)) return;

  _retBusy = true;
  renderReturnList();
  try {
    const now = new Date();
    const itemsSummary = chosen.map(r => ({ code: String(r.productCode), rc: String(r.rawCode), name: String(r.name), qty: Number(r.qty), price: Number(r.price) }));
    const noteText = '↩️ İADE: ' + chosen.map(r => `${r.name} x${r.qty} (${r.rawCode})`).join(', ');

    let left = applied;
    for (const x of open) {
      if (left <= 0.004) break;
      const rem = remOf(x.d);
      const use = Math.min(rem, left);
      const newRem = Math.round((rem - use) * 100) / 100;
      await dbCustomerDebts.child(x.k).update({ remaining: newRem <= 0.004 ? 0 : newRem, status: newRem <= 0.004 ? 'Kapalı' : 'Kısmi', lastUpdatedBy: getActorLabel() });
      await dbCustomerDebts.child(x.k).child('payments').push({
        amount: Math.round(use * 100) / 100,
        date: now.toISOString().slice(0, 10),
        time: now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
        createdAt: now.toISOString(),
        by: getActorLabel(),
        note: noteText,
        kind: 'iade',
        returnItems: itemsSummary
      });
      left = Math.round((left - use) * 100) / 100;
    }

    let stockMsg = '';
    if (restock) {
      const res = await adjustStockBatch(
        chosen.map(r => ({ code: r.productCode, name: r.name, delta: Number(r.qty) })),
        { reason: 'MÜŞTERİ İADESİ: ' + c.name }
      );
      if (!res || !res.ok) stockMsg = ' (Dikkat: stok güncellenemedi' + (res && res.message ? ': ' + res.message : '') + ')';
    }

    showToast(`↩️ ₺${formatMoney(applied)} iade ${c.name} bakiyesinden düşüldü.${stockMsg}`);
    closeReturnModal();
    if (typeof renderCustomerDebts === 'function') renderCustomerDebts();
    if (typeof renderCustomerAccounts === 'function') renderCustomerAccounts();
  } catch (e) {
    console.error(e);
    alert('İade işlenirken hata oluştu: ' + ((e && e.message) || e) + '\nLütfen müşteri ekstresini kontrol edin.');
  } finally {
    _retBusy = false;
    renderReturnList();
  }
}

// Stok listesi her yeniden çizildiğinde kartlardaki sepet durumunu tazele
(function(){ const _rg = renderGrid; renderGrid = function(){ const r = _rg.apply(this, arguments); try { refreshCartIndicators(); } catch(e){} try { ensureReturnCodes(); } catch(e){} return r; }; })();

// ============================================================
// SATIŞ GEÇMİŞİ PANELİ — kim adına, kim yaptı, ne kadar
// ============================================================
var salesHistRange = 'all';
var salesHistType = 'all';
var salesHistCust = '';        // '' = tüm müşteriler, aksi halde müşteri anahtarı
var shCustDebts = {};          // "Müşteri Borç" sekmesinden (customer_debts) gelen borçlar
var shOpenRows = {};

function shKey(name) { return String(name || '').toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ').trim(); }
function shNum(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function shMk(date, time) { return String(date || '1970-01-01') + 'T' + (/^\d{1,2}:\d{2}/.test(time || '') ? String(time).padStart(5, '0') : '00:00'); }

function openSalesHistory() {
  const m = document.getElementById('sales-history-modal');
  if (!m) return;
  m.style.display = 'flex';
  const sel = document.getElementById('sales-hist-range');
  if (sel) sel.value = salesHistRange;
  const ts = document.getElementById('sales-hist-type');
  if (ts) ts.value = salesHistType;
  renderSalesHistoryPanel();
  // Müşteri Borç sekmesindeki borçları da ekstreye kat (yetki yoksa sessizce atla)
  try {
    if (typeof dbCustomerDebts !== 'undefined') {
      dbCustomerDebts.once('value').then(s => { shCustDebts = s.val() || {}; renderSalesHistoryPanel(); }).catch(() => {});
    }
  } catch (e) {}
}

function closeSalesHistory() {
  const m = document.getElementById('sales-history-modal');
  if (m) m.style.display = 'none';
}

function setSalesHistRange(v) { salesHistRange = v; renderSalesHistoryPanel(); }
function setSalesHistType(v) { salesHistType = v; renderSalesHistoryPanel(); }

// Tüm satış + borç + ödeme hareketlerini tek bir kronolojik listeye çevirir
function shBuildEvents() {
  const ev = [];
  let seq = 0;
  const cleanBy = s => String(s || '').replace(/\s*\[IP:[^\]]*\]/, '').trim();
  const seen = {};

  Object.keys(globalPastOrders || {}).forEach(id => {
    const o = globalPastOrders[id].orderData || {};
    const date = globalPastOrders[id].date;
    const d = saleDebtsData[id];
    const cust = (d && d.customer) || o.customer || '';
    const items = Array.isArray(o.items) ? o.items : [];
    seen[id] = true;
    ev.push({
      seq: seq++, ts: shMk(date, o.time), date: date, time: o.time || '', cust: cust, orderId: id,
      type: d ? 'borc_satis' : 'satis', items: items, by: cleanBy(o.processedBy),
      total: shNum(o.total), borc: d ? shNum(d.total != null ? d.total : o.total) : 0, alacak: 0,
      desc: items.map(i => `${i.name} x${i.qty}`).join(', '), actions: true,
      dueDate: d && d.dueDate ? d.dueDate : '', note: d && d.note ? d.note : ''
    });
    if (d && d.payments) {
      Object.keys(d.payments).forEach(k => {
        const p = d.payments[k];
        ev.push({ seq: seq++, ts: shMk(p.date, p.time) , date: p.date, time: p.time || '', cust: cust, type: 'odeme',
          items: [], total: 0, borc: 0, alacak: shNum(p.amount), desc: (p.note || 'Ödeme'), orderId: id, by: p.by || '' });
      });
    }
  });

  // Satış geçmişi 40 günle sınırlı: eski satış kayıtları silinse de borç kaydı ekstrede kalsın
  Object.keys(saleDebtsData || {}).forEach(id => {
    if (seen[id]) return;
    const d = saleDebtsData[id];
    const items = Array.isArray(d.items) ? d.items : [];
    ev.push({ seq: seq++, ts: shMk(d.date, d.time), date: d.date, time: d.time || '', cust: d.customer || '', orderId: id,
      type: 'borc_satis', items: items, by: '', total: shNum(d.total), borc: shNum(d.total), alacak: 0,
      desc: items.map(i => `${i.name} x${i.qty}`).join(', '), actions: false, dueDate: d.dueDate || '', note: d.note || '' });
    Object.keys(d.payments || {}).forEach(k => {
      const p = d.payments[k];
      ev.push({ seq: seq++, ts: shMk(p.date, p.time), date: p.date, time: p.time || '', cust: d.customer || '', type: 'odeme',
        items: [], total: 0, borc: 0, alacak: shNum(p.amount), desc: (p.note || 'Ödeme'), orderId: id, by: p.by || '' });
    });
  });

  // "Müşteri Borç" sekmesinden verilen borçlar (borç satışı dahil)
  Object.keys(shCustDebts || {}).forEach(k => {
    const x = shCustDebts[k] || {};
    const items = Array.isArray(x.items) ? x.items : [];
    const desc = (x.description || (items.length ? items.map(i => `${i.name} x${i.qty}`).join(', ') : 'Borç')).replace(/^Satış:\s*/, '');
    ev.push({ seq: seq++, ts: shMk(x.date, x.time), date: x.date, time: x.time || '', cust: x.customer || '', type: 'borc_satis',
      items: items, by: String(x.lastUpdatedBy || ''), total: shNum(x.amount), borc: shNum(x.amount), alacak: 0, desc: desc,
      actions: false, dueDate: x.dueDate || '', note: x.note || '', fromDebtTab: true });
    let logged = 0;
    Object.keys(x.payments || {}).forEach(pk => {
      const p = x.payments[pk]; const a = shNum(p.amount); logged += a;
      ev.push({ seq: seq++, ts: shMk(p.date || x.date, p.time), date: p.date || x.date, time: p.time || '', cust: x.customer || '', type: 'odeme',
        items: [], total: 0, borc: 0, alacak: a, desc: (p.note || 'Ödeme'), fromDebtTab: true, by: p.by || '' });
    });
    const remaining = x.remaining != null ? Number(x.remaining) : Number(x.amount) || 0;
    const missing = shNum((Number(x.amount) || 0) - remaining - logged);
    if (missing > 0.004) {
      ev.push({ seq: seq++, ts: shMk(x.date, x.time) + '~', date: x.date, time: x.time || '', cust: x.customer || '', type: 'odeme',
        items: [], total: 0, borc: 0, alacak: missing, desc: 'Ödeme / kapatma (tarih kaydı yok)', fromDebtTab: true, by: '' });
    }
  });

  ev.sort((a, b) => a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : a.seq - b.seq);
  return ev;
}

function shTypeLabel(t) { return t === 'borc_satis' ? 'Borç Satış' : t === 'odeme' ? 'Ödeme' : 'Satış (Peşin)'; }

function shStep(dir) {
  const ev = shBuildEvents();
  const map = {};
  ev.forEach(e => { const k = shKey(e.cust); if (k && !map[k]) map[k] = e.cust; });
  const keys = [''].concat(Object.keys(map).sort((a, b) => a.localeCompare(b, 'tr')));
  let i = keys.indexOf(salesHistCust); if (i < 0) i = 0;
  i = (i + dir + keys.length) % keys.length;
  salesHistCust = keys[i];
  shOpenRows = {};
  renderSalesHistoryPanel();
}

function shToggleRow(i) { shOpenRows[i] = !shOpenRows[i]; renderSalesHistoryPanel(); }

var _shLastHtml = '';
function renderSalesHistoryPanel() {
  const m = document.getElementById('sales-history-modal');
  if (!m || m.style.display === 'none') return;
  const bodyEl = document.getElementById('sales-hist-body');
  const nameEl = document.getElementById('sales-hist-name');
  const sumEl = document.getElementById('sales-hist-summary');
  const searchEl = document.getElementById('sales-hist-search');
  if (!bodyEl || !sumEl) return;

  const all = shBuildEvents();
  const names = {};
  all.forEach(e => { const k = shKey(e.cust); if (k && !names[k]) names[k] = e.cust; });
  if (salesHistCust && !names[salesHistCust]) salesHistCust = '';
  if (nameEl) nameEl.textContent = salesHistCust ? names[salesHistCust].toLocaleUpperCase('tr-TR') : 'TÜM MÜŞTERİLER';

  // Seçili müşterinin yürüyen bakiyesi, filtrelerden bağımsız olarak tüm geçmişten hesaplanır
  let run = 0;
  const scoped = all.filter(e => !salesHistCust || shKey(e.cust) === salesHistCust);
  scoped.forEach(e => { run = shNum(run + e.borc - e.alacak); e.bal = run; });

  const todayStr = new Date().toISOString().slice(0, 10);
  let minDate = '';
  if (salesHistRange === 'today') minDate = todayStr;
  else if (salesHistRange === '7') minDate = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
  else if (salesHistRange === '40') minDate = new Date(Date.now() - 39 * 86400000).toISOString().slice(0, 10);

  const q = ((searchEl && searchEl.value) || '').trim().toLocaleLowerCase('tr-TR');
  const trDate = d => { const p = String(d || '').split('-'); return p.length === 3 ? `${p[2]}.${p[1]}.${p[0]}` : (d || ''); };
  const money = n => '₺' + formatMoney(n);

  const rows = scoped.filter(e => {
    if (minDate && String(e.date) < minDate) return false;
    if (salesHistType === 'satis' && e.type !== 'satis') return false;
    if (salesHistType === 'borc' && e.type !== 'borc_satis') return false;
    if (salesHistType === 'odeme' && e.type !== 'odeme') return false;
    if (!q) return true;
    const hay = [trDate(e.date), shTypeLabel(e.type), e.cust, e.desc, e.by, formatMoney(e.total || e.borc || e.alacak), String(e.total || e.borc || e.alacak)]
      .concat(e.items.map(i => i.name)).join(' ').toLocaleLowerCase('tr-TR');
    return hay.includes(q);
  });

  let tSatis = 0, tBorc = 0, tAlacak = 0;
  rows.forEach(e => { if (e.type !== 'odeme') tSatis += e.total; tBorc += e.borc; tAlacak += e.alacak; });
  tSatis = shNum(tSatis); tBorc = shNum(tBorc); tAlacak = shNum(tAlacak);
  const bal = shNum(scoped.length ? scoped[scoped.length - 1].bal : 0);
  const balHtml = !salesHistCust ? '' :
    (bal > 0 ? `<span style="color:var(--rust);font-weight:800;">${money(bal)} (Borçlu)</span>` :
     bal < 0 ? `<span style="color:var(--success);font-weight:800;">${money(-bal)} (Alacaklı)</span>` :
     `<span style="color:var(--success);font-weight:800;">₺0,00</span>`);
  sumEl.innerHTML = `<span>T. Satış = <b>${money(tSatis)}</b></span><span>T. Borç = <b>${money(tBorc)}</b></span><span>T. Alacak = <b>${money(tAlacak)}</b></span>` +
    (salesHistCust ? `<span>Bakiye = ${balHtml}</span>` : '') + `<span>Bulunan Kayıt = <b>${rows.length}</b></span>`;

  if (!rows.length) {
    bodyEl.innerHTML = '<tr><td colspan="7" class="sh-empty">Bu görünümde kayıt bulunamadı.</td></tr>';
    return;
  }

  const showBal = !!salesHistCust;
  bodyEl.innerHTML = rows.map((e, idx) => {
    const idAttr = cartEsc(e.orderId || '');
    const open = !!shOpenRows[e.ts + '|' + e.seq];
    const custTag = !salesHistCust && e.cust ? `<b>${cartEsc(e.cust)}</b> — ` : (!salesHistCust ? '<i style="color:var(--steel)">Müşteri adı yok</i> — ' : '');
    const balCell = !showBal ? '' : (e.bal > 0 ? `${formatMoney(e.bal)} TL` : e.bal < 0 ? `${formatMoney(-e.bal)} TL (Alacak)` : '0,00 TL');
    const tcls = e.type === 'borc_satis' ? 'sh-t-borc' : e.type === 'odeme' ? 'sh-t-odeme' : 'sh-t-satis';
    let main = `
      <tr class="sh-row ${tcls}" onclick="shToggleRow('${cartEsc(e.ts + '|' + e.seq)}')" title="Detay için tıklayın">
        <td>${cartEsc(trDate(e.date))}</td>
        <td>${cartEsc(shTypeLabel(e.type))}</td>
        <td class="sh-desc">${custTag}${cartEsc(e.desc)}</td>
        <td class="n">${e.type === 'satis' ? formatMoney(e.total) + ' TL' : ''}</td>
        <td class="n">${e.borc ? formatMoney(e.borc) + ' TL' : ''}</td>
        <td class="n">${e.alacak ? formatMoney(e.alacak) + ' TL' : ''}</td>
        <td class="n">${balCell}</td>
      </tr>`;
    if (open) {
      const itemRows = e.items.map(i => `
        <tr><td>${cartEsc(i.name)}</td><td class="n">${cartEsc(i.qty)} ${cartEsc(i.unit || 'Adet')}</td>
        <td class="n">₺${formatMoney(Number(i.price) || 0)}</td><td class="n">₺${formatMoney(Number(i.total) || 0)}</td></tr>`).join('');
      main += `
      <tr class="sh-detail"><td colspan="7">
        <div class="sh-meta">🕒 ${cartEsc(e.time || '')}${e.by ? ' · 🧑‍💼 ' + cartEsc(String(e.by)) : ''}${e.dueDate ? ' · ⏳ Vade: ' + cartEsc(trDate(e.dueDate)) : ''}${e.note ? ' · 📝 ' + cartEsc(e.note) : ''}</div>
        ${itemRows ? `<table class="sh-table"><thead><tr><th>Ürün</th><th class="n">Miktar</th><th class="n">B.Fiyat</th><th class="n">Tutar</th></tr></thead><tbody>${itemRows}</tbody></table>` : ''}
        ${e.actions ? `<div class="sh-actions">
          <button type="button" class="btn btn-dark btn-sm" style="width:auto;" onclick="event.stopPropagation();printOrderReceiptById('${idAttr}')">🧾 Fiş Yazdır</button>
          <button type="button" class="btn btn-warning btn-sm" style="width:auto;" onclick="event.stopPropagation();printOrderFormById('${idAttr}')">📄 Fiş Kağıdı (A5)</button>
          <button type="button" class="btn btn-info btn-sm" style="width:auto;" onclick="event.stopPropagation();downloadOrderById('${idAttr}')">İndir (Excel)</button>
          <button type="button" class="btn btn-danger btn-sm" style="width:auto;" onclick="event.stopPropagation();openSaleActionsById('${idAttr}')">💳 Borç / Fiş İşlemleri</button>
        </div>` : ''}
      </td></tr>`;
    }
    return main;
  }).join('');
  _shLastHtml = bodyEl.parentNode.outerHTML;
}

function printSalesHistory() {
  const title = (document.getElementById('sales-hist-name') || {}).textContent || 'Satış Geçmişi';
  const w = window.open('', '_blank');
  if (!w) { alert('Yazdırma penceresi engellendi. Lütfen açılır pencerelere izin verin.'); return; }
  const sum = (document.getElementById('sales-hist-summary') || {}).innerHTML || '';
  const tbl = (document.getElementById('sales-hist-table') || {}).outerHTML || '';
  w.document.write(`<html><head><meta charset="utf-8"><title>Satış Geçmişi — ${title}</title>
    <style>body{font-family:Arial,sans-serif;font-size:12px;padding:16px}h2{margin:0 0 10px}table{width:100%;border-collapse:collapse}
    th,td{border-bottom:1px solid #ccc;padding:5px 6px;text-align:left}td.n,th.n{text-align:right;white-space:nowrap}
    .sh-summary span{margin-right:18px}.sh-detail{display:none}</style></head>
    <body><h2>Satış Geçmişi — ${title}</h2><div class="sh-summary">${sum}</div><br>${tbl}</body></html>`);
  w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
}

// ============================================================
// SATIŞ SONRASI İŞLEMLER + SATIŞ BORÇ TAKİBİ
// - Satış bitince açılan pencere: A5 fiş kağıdı, fiş yazdır, "Borç Olarak Kaydet"
// - Borçlar Firebase'de "sale_debts" düğümünde tutulur (satış geçmişi temizlense de silinmez,
//   ürün listesi kayda gömülü olduğu için A5 kağıdı her zaman yeniden basılabilir).
// - Soldaki "Borç" bölümünden BAĞIMSIZDIR; o bölüm düzelene kadar borçlar buradan takip edilir.
// ============================================================
const dbSaleDebts = dbRoot.child('sale_debts');
var saleDebtsData = {};
var saCurrent = null;      // şu an "satış işlemleri" penceresinde açık olan satış
var sdFilter = 'open';

function sdTrDate(d) {
  const p = String(d || '').split('-');
  return p.length === 3 ? `${p[2]}.${p[1]}.${p[0]}` : (d || '');
}
function sdRound(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function sdParseMoney(v) {
  let s = String(v == null ? '' : v).trim().replace(/[₺\s]/g, '');
  if (!s) return 0;
  if (s.indexOf(',') !== -1) s = s.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(s);
  return isFinite(n) ? n : NaN;
}
function sdPaid(d) {
  let s = 0;
  const p = d && d.payments;
  if (p) Object.keys(p).forEach(k => { s += Number(p[k] && p[k].amount) || 0; });
  return sdRound(s);
}
function sdRemaining(d) { return Math.max(0, sdRound((Number(d && d.total) || 0) - sdPaid(d))); }
function sdIsOverdue(d) {
  if (!d || !d.dueDate || sdRemaining(d) <= 0) return false;
  return d.dueDate < new Date().toISOString().slice(0, 10);
}
function sdCanUse() { return currentRole === 'admin' || currentRole === 'staff'; }

// Bir satışın A5 kağıdına basılacak borç bilgisi (borç yoksa null)
function saleDebtMeta(orderId) {
  const d = saleDebtsData[orderId];
  if (!d) return null;
  return { paid: sdPaid(d), remaining: sdRemaining(d), due: d.dueDate ? sdTrDate(d.dueDate) : '' };
}

// Geçmiş bir satışı "satış işlemleri" penceresi için hazırlar
function saleFromPastOrder(orderId) {
  const t = globalPastOrders[orderId];
  if (!t || !t.orderData || !Array.isArray(t.orderData.items)) return null;
  const o = t.orderData;
  return { orderId: orderId, date: t.date, time: o.time || '', items: o.items, total: Number(o.total) || 0, customer: o.customer || '' };
}
function openSaleActionsById(orderId) {
  const s = saleFromPastOrder(orderId);
  if (!s) { alert('Bu satışın detayları bulunamadı.'); return; }
  openSaleActions(s);
}

// ---------- Satış işlemleri penceresi ----------
function openSaleActions(sale) {
  if (!sale) return;
  saCurrent = sale;
  const m = document.getElementById('sale-actions-modal');
  if (!m) return;
  const form = document.getElementById('sa-debt-form');
  if (form) form.style.display = 'none';
  renderSaleActions();
  m.style.display = 'flex';
}

function closeSaleActions() {
  const m = document.getElementById('sale-actions-modal');
  if (m) m.style.display = 'none';
}

function renderSaleActions() {
  const s = saCurrent;
  if (!s) return;
  const info = document.getElementById('sa-info');
  const stat = document.getElementById('sa-debt-status');
  const btn = document.getElementById('sa-debt-btn');
  const no = String(s.orderId).replace('SATIŞ-', '').slice(-8);
  if (info) {
    info.innerHTML = `
      <div><span>Müşteri</span><b>${s.customer ? cartEsc(s.customer) : '<i>Girilmedi</i>'}</b></div>
      <div><span>Tarih</span><b>${cartEsc(sdTrDate(s.date))} ${cartEsc(s.time || '')}</b></div>
      <div><span>Fiş No</span><b>${cartEsc(no)}</b></div>
      <div><span>Ürün</span><b>${s.items.length} çeşit</b></div>
      <div class="sd-info-total"><span>Toplam</span><b>₺${formatMoney(s.total)}</b></div>`;
  }
  const d = saleDebtsData[s.orderId];
  if (stat) {
    if (d) {
      const rem = sdRemaining(d);
      stat.innerHTML = rem > 0
        ? `<div class="sd-note warn">💳 <b>Borç olarak kayıtlı.</b> Ödenen: ₺${formatMoney(sdPaid(d))} · <b>Kalan: ₺${formatMoney(rem)}</b>${d.dueDate ? ' · Vade: ' + cartEsc(sdTrDate(d.dueDate)) : ''}
             <div style="margin-top:6px;"><button type="button" class="btn btn-sm btn-dark" onclick="closeSaleActions();openSaleDebts('${cartEsc(s.orderId)}')">Ödeme Al / Borç Detayı</button></div></div>`
        : `<div class="sd-note ok">✅ Bu satışın borcu tamamen ödendi.</div>`;
    } else {
      stat.innerHTML = '';
    }
  }
  if (btn) {
    btn.style.display = d ? 'none' : '';
    btn.disabled = !sdCanUse();
  }
}

function saPrintA5() {
  const s = saCurrent;
  if (!s) return;
  printSaleForm(s.items, s.total, s.customer || '', {
    date: sdTrDate(s.date) || undefined,
    receiptNo: String(s.orderId).replace('SATIŞ-', '').slice(-8),
    debt: saleDebtMeta(s.orderId)
  });
}

function saPrintThermal() {
  const s = saCurrent;
  if (!s) return;
  printThermalReceipt(s.items, s.total, s.customer || '', {
    date: sdTrDate(s.date) || undefined,
    time: s.time,
    receiptNo: String(s.orderId).replace('SATIŞ-', '').slice(-8)
  });
}

// ---------- "Borç Olarak Kaydet" formu ----------
function saToggleDebtForm() {
  const s = saCurrent;
  const form = document.getElementById('sa-debt-form');
  if (!s || !form) return;
  if (!sdCanUse()) { alert('Borç kaydı için giriş yapmış olmanız gerekir.'); return; }
  const show = form.style.display === 'none';
  form.style.display = show ? 'block' : 'none';
  if (show) {
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    set('sa-d-customer', s.customer || '');
    set('sa-d-phone', '');
    set('sa-d-paid', '');
    set('sa-d-due', '');
    set('sa-d-note', '');
    saUpdateDebtPreview();
    const c = document.getElementById(s.customer ? 'sa-d-paid' : 'sa-d-customer');
    if (c) c.focus();
  }
}

function saSetDue(days) {
  const el = document.getElementById('sa-d-due');
  if (!el) return;
  if (!days) { el.value = ''; return; }
  const d = new Date(); d.setDate(d.getDate() + days);
  el.value = d.toISOString().slice(0, 10);
}

function saUpdateDebtPreview() {
  const s = saCurrent;
  const out = document.getElementById('sa-d-preview');
  const inp = document.getElementById('sa-d-paid');
  if (!s || !out || !inp) return;
  const paid = sdParseMoney(inp.value);
  if (isNaN(paid) || paid < 0) { out.innerHTML = '<span style="color:var(--rust);">Geçerli bir tutar girin.</span>'; return; }
  if (paid > s.total) { out.innerHTML = '<span style="color:var(--rust);">Peşin tutar toplamdan büyük olamaz.</span>'; return; }
  out.innerHTML = `Borç olarak yazılacak: <b>₺${formatMoney(sdRound(s.total - paid))}</b>`;
}

var _saSaving = false;
function saSaveDebt() {
  const s = saCurrent;
  if (!s || _saSaving) return;
  if (!sdCanUse()) { alert('Borç kaydı için giriş yapmış olmanız gerekir.'); return; }
  if (saleDebtsData[s.orderId]) { showToast('Bu satış için zaten borç kaydı var.'); return; }

  const val = id => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
  const customer = val('sa-d-customer');
  if (!customer) { alert('Borç kaydı için müşteri adı yazmalısınız.'); document.getElementById('sa-d-customer').focus(); return; }
  const paid = sdParseMoney(val('sa-d-paid'));
  if (isNaN(paid) || paid < 0 || paid > s.total) { alert('Peşin ödenen tutar geçersiz.'); return; }
  if (sdRound(s.total - paid) <= 0) { alert('Peşin tutar toplama eşit; borç kalmıyor. Borç kaydı gerekmez.'); return; }

  const now = new Date();
  const actor = getActorLabel();
  const record = {
    orderId: s.orderId,
    date: s.date,
    time: s.time || '',
    customer: customer,
    phone: val('sa-d-phone'),
    note: val('sa-d-note'),
    dueDate: val('sa-d-due'),
    total: sdRound(s.total),
    createdBy: actor,
    createdAt: now.getTime(),
    // Firebase "undefined" kabul etmez: her alan açıkça dolduruluyor
    items: s.items.map(i => ({
      code: String(i.code || ''),
      name: String(i.name || ''),
      qty: Number(i.qty) || 0,
      unit: String(i.unit || 'Adet'),
      price: Number(i.price) || 0,
      total: Number(i.total) || 0,
      returnCode: String(i.returnCode || '')
    }))
  };
  if (paid > 0) {
    record.payments = {
      p0: { amount: sdRound(paid), date: now.toISOString().slice(0, 10), time: now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }), by: actor, note: 'Peşinat (satış anında)' }
    };
  }

  _saSaving = true;
  dbSaleDebts.child(s.orderId).set(record, err => {
    _saSaving = false;
    if (err) {
      console.error('Borç kaydedilemedi:', err);
      alert('Borç kaydedilemedi: ' + (err.message || err) + '\n\nNot: Firebase veritabanı kurallarında "sale_debts" yolu için okuma/yazma izni tanımlı olmalıdır.');
      return;
    }
    saleDebtsData[s.orderId] = record; // dinleyici gelene kadar ekranda hemen görünsün
    s.customer = customer;
    const form = document.getElementById('sa-debt-form');
    if (form) form.style.display = 'none';
    renderSaleActions();
    renderSaleDebts();
    sdUpdateBadge();
    showToast('💳 Borç kaydedildi. A5 kağıdında kalan borç görünecek.');
  });
}

// ---------- Satış Borçları paneli ----------
function openSaleDebts(focusId) {
  if (!sdCanUse()) { alert('Bu bölüm için giriş yapmış olmanız gerekir.'); return; }
  const m = document.getElementById('sale-debt-modal');
  if (!m) return;
  m.style.display = 'flex';
  sdFilter = 'open';
  const sel = document.getElementById('sd-filter'); if (sel) sel.value = 'open';
  const q = document.getElementById('sd-search'); if (q) q.value = '';
  renderSaleDebts(focusId);
}
function closeSaleDebts() {
  const m = document.getElementById('sale-debt-modal');
  if (m) m.style.display = 'none';
}
function setSdFilter(v) { sdFilter = v; renderSaleDebts(); }

function sdUpdateBadge() {
  let total = 0, count = 0;
  Object.keys(saleDebtsData).forEach(k => { const r = sdRemaining(saleDebtsData[k]); if (r > 0) { total += r; count++; } });
  const b = document.getElementById('sale-debt-badge');
  if (b) {
    b.textContent = count ? `${count} · ₺${formatMoney(sdRound(total))}` : '';
    b.style.display = count ? 'inline-block' : 'none';
  }
}

function renderSaleDebts(focusId) {
  sdUpdateBadge();
  const m = document.getElementById('sale-debt-modal');
  if (!m || m.style.display === 'none') return;
  const listEl = document.getElementById('sd-list');
  const sumEl = document.getElementById('sd-summary');
  const qEl = document.getElementById('sd-search');
  if (!listEl || !sumEl) return;
  // Kullanıcı bir ödeme kutusuna yazarken liste yenilenirse yazdığı kaybolmasın
  const typing = {};
  listEl.querySelectorAll('input[data-sdid]').forEach(i => { typing[i.getAttribute('data-sdid') + ':' + i.getAttribute('data-f')] = i.value; });
  const openIds = {};
  listEl.querySelectorAll('details[open]').forEach(d => { openIds[d.getAttribute('data-id')] = true; });
  if (focusId) openIds[focusId] = true;

  const q = ((qEl && qEl.value) || '').trim().toLocaleLowerCase('tr-TR');
  const rows = Object.keys(saleDebtsData).map(id => Object.assign({ id: id }, saleDebtsData[id])).filter(d => {
    const rem = sdRemaining(d);
    if (sdFilter === 'open' && rem <= 0) return false;
    if (sdFilter === 'paid' && rem > 0) return false;
    if (sdFilter === 'overdue' && !sdIsOverdue(d)) return false;
    if (!q) return true;
    return [d.customer, d.phone, d.note].join(' ').toLocaleLowerCase('tr-TR').includes(q);
  }).sort((a, b) => {
    // vadesi geçenler, sonra en eski borç üstte
    const oa = sdIsOverdue(a) ? 0 : 1, ob = sdIsOverdue(b) ? 0 : 1;
    if (oa !== ob) return oa - ob;
    return (a.createdAt || 0) - (b.createdAt || 0);
  });

  let remSum = 0, totSum = 0;
  rows.forEach(d => { remSum += sdRemaining(d); totSum += Number(d.total) || 0; });
  sumEl.innerHTML = `${rows.length} kayıt · Satış toplamı ₺${formatMoney(sdRound(totSum))} · <span style="color:var(--rust);">Kalan borç ₺${formatMoney(sdRound(remSum))}</span>`;

  if (!rows.length) {
    listEl.innerHTML = '<div class="sh-empty">Bu görünümde borç kaydı yok.</div>';
    return;
  }

  listEl.innerHTML = rows.map(d => {
    const rem = sdRemaining(d), paid = sdPaid(d);
    const overdue = sdIsOverdue(d);
    const idA = cartEsc(d.id);
    const items = Array.isArray(d.items) ? d.items : [];
    const itemRows = items.map(i => `
      <tr><td>${cartEsc(i.name)}</td><td class="n">${cartEsc(i.qty)} ${cartEsc(i.unit || 'Adet')}</td>
      <td class="n">₺${formatMoney(Number(i.price) || 0)}</td><td class="n">₺${formatMoney(Number(i.total) || 0)}</td></tr>`).join('');
    const pays = d.payments ? Object.keys(d.payments).map(k => Object.assign({ k: k }, d.payments[k])).sort((a, b) => String(a.date + a.time).localeCompare(String(b.date + b.time))) : [];
    const payRows = pays.length ? pays.map(p => `
      <div class="sd-pay"><span>${cartEsc(sdTrDate(p.date))} ${cartEsc(p.time || '')}${p.note ? ' · ' + cartEsc(p.note) : ''}</span><b>₺${formatMoney(Number(p.amount) || 0)}</b></div>`).join('')
      : '<div class="sd-pay"><span style="color:var(--steel);">Henüz ödeme alınmadı.</span></div>';
    const tAmt = typing[d.id + ':amt'] || '', tNote = typing[d.id + ':note'] || '';
    const status = rem <= 0 ? '<span class="sd-pill ok">ÖDENDİ</span>' : (overdue ? '<span class="sd-pill late">VADESİ GEÇTİ</span>' : '<span class="sd-pill open">AÇIK</span>');
    return `
      <details class="sh-card" data-id="${idA}" ${openIds[d.id] ? 'open' : ''}>
        <summary>
          <div>
            <div class="sh-cust">👤 ${cartEsc(d.customer)} ${status}</div>
            <div class="sh-meta">🗓 ${cartEsc(sdTrDate(d.date))} ${cartEsc(d.time || '')}${d.phone ? ' · 📞 ' + cartEsc(d.phone) : ''}${d.dueDate ? ' · ⏳ Vade: ' + cartEsc(sdTrDate(d.dueDate)) : ''}</div>
            <div class="sh-meta">Toplam ₺${formatMoney(Number(d.total) || 0)} · Ödenen ₺${formatMoney(paid)}</div>
          </div>
          <div class="sh-total" style="color:${rem > 0 ? 'var(--rust)' : 'var(--success)'};">₺${formatMoney(rem)}</div>
        </summary>
        <div class="sh-body">
          ${d.note ? `<div class="sd-note">📝 ${cartEsc(d.note)}</div>` : ''}
          <table class="sh-table">
            <thead><tr><th>Ürün</th><th class="n">Miktar</th><th class="n">B.Fiyat</th><th class="n">Tutar</th></tr></thead>
            <tbody>${itemRows}</tbody>
          </table>
          <div class="sd-pays"><div class="sd-pays-title">Ödemeler</div>${payRows}</div>
          ${rem > 0 ? `
          <div class="sd-payform">
            <input type="text" inputmode="decimal" placeholder="Ödenen tutar ₺" data-sdid="${idA}" data-f="amt" value="${cartEsc(tAmt)}">
            <input type="text" placeholder="Not (opsiyonel)" data-sdid="${idA}" data-f="note" value="${cartEsc(tNote)}">
            <button type="button" class="btn btn-success btn-sm" onclick="sdAddPayment('${idA}')">💰 Ödeme Al</button>
            <button type="button" class="btn btn-info btn-sm" onclick="sdPayFull('${idA}')">✅ Kalanın Tamamı Ödendi</button>
          </div>` : ''}
          <div class="sh-actions">
            <button type="button" class="btn btn-warning btn-sm" onclick="sdPrintA5('${idA}')">📄 A5 Fiş Kağıdı</button>
            ${currentRole === 'admin' ? `<button type="button" class="btn btn-danger btn-sm" onclick="sdDelete('${idA}')">🗑️ Borç Kaydını Sil</button>` : ''}
          </div>
        </div>
      </details>`;
  }).join('');
}

function sdPaymentInputs(id) {
  const q = f => document.querySelector(`#sd-list input[data-sdid="${id}"][data-f="${f}"]`);
  return { amt: q('amt'), note: q('note') };
}

function sdPush(id, amount, note) {
  const d = saleDebtsData[id];
  if (!d) return;
  const now = new Date();
  const pay = {
    amount: sdRound(amount),
    date: now.toISOString().slice(0, 10),
    time: now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
    by: getActorLabel(),
    note: note || ''
  };
  dbSaleDebts.child(id).child('payments').push(pay, err => {
    if (err) { alert('Ödeme kaydedilemedi: ' + (err.message || err)); return; }
    showToast(`💰 ₺${formatMoney(pay.amount)} ödeme kaydedildi.`);
  });
}

function sdAddPayment(id) {
  if (!sdCanUse()) return;
  const d = saleDebtsData[id];
  if (!d) return;
  const inp = sdPaymentInputs(id);
  const amount = sdParseMoney(inp.amt ? inp.amt.value : '');
  const rem = sdRemaining(d);
  if (isNaN(amount) || amount <= 0) { alert('Geçerli bir ödeme tutarı girin.'); return; }
  if (amount > rem + 0.001) { alert(`Ödeme kalan borçtan (₺${formatMoney(rem)}) fazla olamaz.`); return; }
  sdPush(id, amount, inp.note ? inp.note.value.trim() : '');
  if (inp.amt) inp.amt.value = '';
  if (inp.note) inp.note.value = '';
}

function sdPayFull(id) {
  if (!sdCanUse()) return;
  const d = saleDebtsData[id];
  if (!d) return;
  const rem = sdRemaining(d);
  if (rem <= 0) return;
  if (!confirm(`${d.customer} — kalan ₺${formatMoney(rem)} tamamen ödendi olarak işaretlensin mi?`)) return;
  const inp = sdPaymentInputs(id);
  sdPush(id, rem, (inp.note && inp.note.value.trim()) || 'Kalan borcun tamamı ödendi');
}

function sdDelete(id) {
  if (currentRole !== 'admin') { alert('Borç kaydını silmek için yönetici yetkisi gerekir.'); return; }
  const d = saleDebtsData[id];
  if (!d) return;
  if (!confirm(`${d.customer} adına ₺${formatMoney(Number(d.total) || 0)} tutarındaki borç kaydı (ödemeleriyle birlikte) silinsin mi? Satışın kendisi silinmez.`)) return;
  dbSaleDebts.child(id).remove(err => {
    if (err) { alert('Silinemedi: ' + (err.message || err)); return; }
    showToast('Borç kaydı silindi.');
  });
}

function sdPrintA5(id) {
  const d = saleDebtsData[id];
  if (!d || !Array.isArray(d.items)) { alert('Kayıt bulunamadı.'); return; }
  printSaleForm(d.items, Number(d.total) || 0, d.customer || '', {
    date: sdTrDate(d.date) || undefined,
    receiptNo: String(d.orderId || id).replace('SATIŞ-', '').slice(-8),
    debt: saleDebtMeta(id)
  });
}

registerDbListener('private', dbSaleDebts, snapshot => {
  saleDebtsData = snapshot.val() || {};
  sdUpdateBadge();
  renderSaleDebts();
  if (saCurrent && document.getElementById('sale-actions-modal') && document.getElementById('sale-actions-modal').style.display !== 'none') renderSaleActions();
  if (typeof renderSalesHistoryPanel === 'function') renderSalesHistoryPanel();
});
