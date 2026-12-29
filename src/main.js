import './styles.css';
import {
  SECTORS,
  ENV_INDICIOS_OPTIONS,
  SIGNS_OPTIONS,
  MISSING_OPTIONS,
  QUICK_OBS_CHIPS,
  PHOTO_LABELS,
  INMUEBLE_PHOTO_ID,
  INMUEBLE_PHOTO_LABELS,
  DEFAULT_CLAUSES
} from './data/catalog.js';
import {
  ESC371_SECTIONS,
  ESC371_COTEJO_OPTIONS,
  ESC371_ESTADO_OPTIONS,
  ESC371_QUICK_CHIPS
} from './data/esc371Catalog.js';
import {
  initDatabase,
  loadFullState,
  saveRelevamiento,
  saveEquipo,
  saveEsc371Item,
  addCustomEquipo,
  deleteCustomEquipo,
  addPhotoRecord,
  updatePhotoLabel,
  deletePhotoRecord,
  countPendingSync,
  saveConfig,
  resetRelevamientoData
} from './db/database.js';
import { compressImageFile } from './utils/imageCompressor.js';
import {
  escapeHtml,
  isEquipmentRelevado,
  computeStats,
  generateFullReportText,
  generateCsvReport,
  generatePrintableHtmlReport,
  generatePhotoAnnexHtml,
  generateJsonBackup,
  isEsc371Relevado,
  computeEsc371Stats,
  generateEsc371ReportText,
  generateEsc371Csv,
  generateEsc371PrintableHtml,
  downloadBlobFile
} from './utils/reportGenerator.js';
import { syncAllToGoogle, testGasConnection } from './services/syncService.js';

let appState = null;
let isSyncing = false;
let pendingSetupNotice = '';
const photoObjectUrls = new Map();
const activePhotoLabelByTarget = new Map();
let activeRecognition = null;
let activeVoiceBtn = null;
let relSaveTimer = null;
let autoSyncTimer = null;
let autoSyncInterval = null;
let lastUserEditAt = Date.now();

function getSelectedPhotoLabel(targetId) {
  if (activePhotoLabelByTarget.has(targetId)) {
    return activePhotoLabelByTarget.get(targetId);
  }
  return targetId === INMUEBLE_PHOTO_ID ? INMUEBLE_PHOTO_LABELS[0] : PHOTO_LABELS[0];
}

function getLabelOptionsForTarget(targetId) {
  return targetId === INMUEBLE_PHOTO_ID ? INMUEBLE_PHOTO_LABELS : PHOTO_LABELS;
}

function updateMetaThemeColor() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const isModern = document.documentElement.getAttribute('data-style') === 'modern';
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (!metaTheme) return;
  if (isModern) {
    metaTheme.setAttribute('content', isDark ? '#090d10' : '#0f5c5c');
  } else {
    metaTheme.setAttribute('content', isDark ? '#070a0d' : '#162e51');
  }
}

function applyTheme(theme) {
  const isDark = theme === 'dark';
  if (isDark) {
    document.documentElement.setAttribute('data-theme', 'dark');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
  const btn = document.getElementById('btn-theme-toggle');
  if (btn) {
    btn.textContent = isDark ? '☀️' : '🌙';
    btn.title = isDark ? 'Cambiar a modo claro' : 'Cambiar a modo galpón oscuro';
  }
  updateMetaThemeColor();
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  const next = current === 'dark' ? 'light' : 'dark';
  try {
    localStorage.setItem('peritaje-theme', next);
  } catch (_e) {}
  applyTheme(next);
}

function applyVisualStyle(style) {
  const isModern = style === 'modern';
  if (isModern) {
    document.documentElement.setAttribute('data-style', 'modern');
  } else {
    document.documentElement.removeAttribute('data-style');
  }
  const btn = document.getElementById('btn-style-toggle');
  if (btn) {
    btn.classList.toggle('is-modern', isModern);
    btn.title = isModern
      ? 'Estilo actual: Moderno (clic para volver al Clásico)'
      : 'Estilo actual: Clásico (clic para probar Moderno)';
  }
  updateMetaThemeColor();
}

function toggleVisualStyle() {
  const current = document.documentElement.getAttribute('data-style') === 'modern' ? 'modern' : 'classic';
  const next = current === 'modern' ? 'classic' : 'modern';
  try {
    localStorage.setItem('peritaje-style', next);
  } catch (_e) {}
  applyVisualStyle(next);
}

function stopVoiceDictation() {
  if (activeRecognition) {
    try {
      activeRecognition.stop();
    } catch (_e) {}
    activeRecognition = null;
  }
  if (activeVoiceBtn) {
    activeVoiceBtn.classList.remove('is-recording');
    activeVoiceBtn.textContent = '🎙️ Dictar';
    activeVoiceBtn = null;
  }
}

function toggleVoiceDictation(btn, targetInputId, kind) {
  if (activeVoiceBtn === btn) {
    stopVoiceDictation();
    return;
  }
  stopVoiceDictation();

  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    setSaveStatus('SIN DICTADO NAVEGADOR (USÁ MICRÓFONO TECLADO)', 'error');
    return;
  }

  const textarea = document.getElementById(targetInputId);
  if (!textarea) return;

  try {
    const rec = new SpeechRec();
    rec.lang = 'es-AR';
    rec.interimResults = false;
    rec.continuous = false;

    activeRecognition = rec;
    activeVoiceBtn = btn;
    btn.classList.add('is-recording');
    btn.textContent = '⏹ Detener';

    rec.onresult = async (event) => {
      let transcript = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      transcript = transcript.trim();
      if (!transcript) return;

      const current = textarea.value.trim();
      textarea.value = current ? `${current} ${transcript}` : transcript;

      if (kind === 'env') {
        appState.relevamiento.env.observaciones = textarea.value;
        scheduleRelevamientoSave(true);
      } else if (kind === 'esc371') {
        const itemId = textarea.dataset.esc371Notas;
        const it = getEsc371ItemById(itemId);
        if (it) {
          it.notas = textarea.value;
          refreshEsc371CardHeaderOnly(itemId);
          updateEsc371Counters();
          await persistEsc371ItemNow(it);
        }
      } else {
        const eqId = textarea.dataset.eqObs;
        const eq = getEquipoById(eqId);
        if (eq) {
          eq.observations = textarea.value;
          refreshCardHeaderOnly(eqId);
          updateHeaderMetrics();
          await persistEquipoNow(eq);
        }
      }
    };

    rec.onerror = (ev) => {
      if (ev && ev.error === 'network') {
        setSaveStatus('DICTADO REQUIERE RED (USÁ MICRÓFONO TECLADO)', 'error');
      } else if (ev && ev.error !== 'aborted') {
        setSaveStatus('ERROR DICTADO DE VOZ', 'error');
      }
      stopVoiceDictation();
    };

    rec.onend = () => {
      stopVoiceDictation();
    };

    rec.start();
  } catch (_err) {
    stopVoiceDictation();
    setSaveStatus('NO SE PUDO INICIAR DICTADO', 'error');
  }
}

function getPhotoUrl(photo) {
  if (!photo || !photo.blob) return '';
  if (!photoObjectUrls.has(photo.id)) {
    photoObjectUrls.set(photo.id, URL.createObjectURL(photo.blob));
  }
  return photoObjectUrls.get(photo.id);
}

function revokePhotoUrl(photoId) {
  const url = photoObjectUrls.get(photoId);
  if (url) {
    URL.revokeObjectURL(url);
    photoObjectUrls.delete(photoId);
  }
}

function clearAllPhotoUrls() {
  for (const url of photoObjectUrls.values()) {
    URL.revokeObjectURL(url);
  }
  photoObjectUrls.clear();
}

function setSaveStatus(text, variant = 'saved') {
  const el = document.getElementById('save-status');
  if (!el) return;
  el.textContent = text;
  el.classList.remove('is-saved', 'is-error');
  if (variant === 'saved') el.classList.add('is-saved');
  if (variant === 'error') el.classList.add('is-error');
}

function markSavedNow() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  setSaveStatus(`OK ${hh}:${mm}`, 'saved');
}

function updateConnectivityIndicator() {
  const pill = document.getElementById('conn-pill');
  const label = document.getElementById('conn-label');
  if (!pill || !label) return;
  const online = navigator.onLine;
  pill.classList.toggle('is-online', online);
  pill.classList.toggle('is-offline', !online);
  label.textContent = online ? 'Online' : 'Offline (Guardado local)';
}

async function updatePendingIndicator() {
  const pill = document.getElementById('pending-pill');
  if (!pill) return;
  const counts = await countPendingSync();
  if (counts.total === 0) {
    if (appState && appState.relevamiento && appState.relevamiento.lastSyncedAt) {
      pill.textContent = 'Sync ✓';
      pill.classList.add('is-clean');
    } else {
      pill.textContent = 'Pend: 0';
      pill.classList.remove('is-clean');
    }
  } else {
    pill.textContent = `Pend: ${counts.total}`;
    pill.classList.remove('is-clean');
  }
}

function scheduleRelevamientoSave(markDirty = true) {
  setSaveStatus('GUARDANDO…', 'saving');
  if (relSaveTimer) clearTimeout(relSaveTimer);
  relSaveTimer = setTimeout(async () => {
    try {
      const updated = await saveRelevamiento(
        {
          activeSheet: appState.relevamiento.activeSheet,
          collapsedSectors: appState.relevamiento.collapsedSectors,
          collapsedEsc371Sections: appState.relevamiento.collapsedEsc371Sections,
          filters: appState.relevamiento.filters,
          esc371Filter: appState.relevamiento.esc371Filter,
          meta: appState.relevamiento.meta,
          env: appState.relevamiento.env,
          clauses: appState.relevamiento.clauses,
          closing: appState.relevamiento.closing
        },
        markDirty
      );
      if (updated) appState.relevamiento = updated;
      markSavedNow();
      await updatePendingIndicator();
      if (markDirty) scheduleAutoSync(20000);
    } catch (_err) {
      setSaveStatus('ERROR AL GUARDAR', 'error');
    }
  }, 180);
}

async function persistEquipoNow(eq) {
  setSaveStatus('GUARDANDO…', 'saving');
  try {
    const saved = await saveEquipo(eq, true);
    const idx = appState.equipos.findIndex((x) => x.id === saved.id);
    if (idx >= 0) appState.equipos[idx] = saved;
    markSavedNow();
    await updatePendingIndicator();
    scheduleAutoSync(20000);
  } catch (_err) {
    setSaveStatus('ERROR AL GUARDAR', 'error');
  }
}

function getEquipoById(eqId) {
  return appState.equipos.find((x) => x.id === eqId);
}

function getFotosForEquipo(eqId) {
  return appState.fotosByEquipo[eqId] || [];
}

function updateHeaderMetrics() {
  const stats = computeStats(appState.equipos, appState.fotosByEquipo);
  const elRel = document.getElementById('hdr-relevados');
  const elImp = document.getElementById('hdr-imposible');
  const elFot = document.getElementById('hdr-fotos');
  if (elRel) elRel.textContent = `${stats.relevados} / ${stats.total}`;
  if (elImp) elImp.textContent = String(stats.imposibleFunc);
  if (elFot) elFot.textContent = String(stats.totalFotos);

  // Actualizar subtítulos dinámicos de pestañas Hoja 2 y Hoja 3
  const s2Count = appState.equipos.filter((e) => ['A', 'B', 'C'].includes(e.sector)).length;
  const s3Count = appState.equipos.filter((e) => ['D', 'E', 'F', 'ADICIONAL'].includes(e.sector)).length;
  const sub2 = document.getElementById('tab-sub-2');
  const sub3 = document.getElementById('tab-sub-3');
  if (sub2) sub2.textContent = `Sectores A–C (${s2Count})`;
  if (sub3) sub3.textContent = `Sectores D–F (${s3Count})`;

  const f2All = document.querySelector('#filter-s2 option[value="all"]');
  const f3All = document.querySelector('#filter-s3 option[value="all"]');
  if (f2All) f2All.textContent = `Mostrar todos (${s2Count} ítems)`;
  if (f3All) f3All.textContent = `Mostrar todos (${s3Count} ítems)`;
}

function getEsc371ItemById(itemId) {
  return (appState.esc371Items || []).find((x) => x.id === itemId);
}

async function persistEsc371ItemNow(it) {
  setSaveStatus('GUARDANDO…', 'saving');
  try {
    const saved = await saveEsc371Item(it, true);
    const idx = (appState.esc371Items || []).findIndex((x) => x.id === saved.id);
    if (idx >= 0) appState.esc371Items[idx] = saved;
    markSavedNow();
    await updatePendingIndicator();
    scheduleAutoSync(20000);
  } catch (_err) {
    setSaveStatus('ERROR AL GUARDAR', 'error');
  }
}

function goToSheet(num, skipSave = false) {
  appState.relevamiento.activeSheet = num;
  for (let i = 1; i <= 6; i++) {
    const tab = document.getElementById(`tab-${i}`);
    const panel = document.getElementById(`sheet-${i}`);
    if (tab) tab.classList.toggle('is-active', i === num);
    if (panel) panel.classList.toggle('is-visible', i === num);
  }
  if (num === 5) updateEsc371Counters();
  if (num === 6) renderSummarySheet();
  window.scrollTo({ top: 0, behavior: 'auto' });
  if (!skipSave) scheduleRelevamientoSave(false);
}

// ==================== HOJA 1 ====================
function renderEnvIndicios() {
  const grid = document.getElementById('env-indicios-grid');
  if (!grid) return;
  const selected = appState.relevamiento.env.indicios || [];
  grid.innerHTML = ENV_INDICIOS_OPTIONS.map((opt) => {
    const checked = selected.includes(opt);
    return `<label class="choice-item ${checked ? 'is-checked' : ''}">
      <input type="checkbox" data-env-indicio="${escapeHtml(opt)}" ${checked ? 'checked' : ''}>
      <span>${escapeHtml(opt)}</span>
    </label>`;
  }).join('');
}

function hydrateSheet1() {
  const m = appState.relevamiento.meta || {};
  const e = appState.relevamiento.env || {};
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val || '';
  };
  setVal('meta-expediente', m.expediente);
  setVal('meta-domicilio', m.domicilio);
  setVal('meta-fecha', m.fecha);
  setVal('meta-hora-inicio', m.horaInicio);
  setVal('meta-consultor', m.consultor);
  setVal('meta-perito', m.peritoOficial);
  setVal('meta-asistentes', m.asistentes);

  setVal('env-luz', e.electricidad);
  setVal('env-gas', e.gas);
  setVal('env-agua', e.agua);
  setVal('env-ilum', e.iluminacion);
  setVal('env-obs', e.observaciones);
  renderEnvIndicios();
  renderInmueblePhotos();
}

function renderInmueblePhotos() {
  const container = document.getElementById('inmueble-photos-container');
  if (!container) return;
  const fotos = getFotosForEquipo(INMUEBLE_PHOTO_ID);
  const selectedLabel = getSelectedPhotoLabel(INMUEBLE_PHOTO_ID);
  const labelChips = INMUEBLE_PHOTO_LABELS.map(
    (lbl) => `<button type="button" class="prelabel-chip ${selectedLabel === lbl ? 'is-active' : ''}" data-prelabel-target="${INMUEBLE_PHOTO_ID}" data-prelabel-val="${escapeHtml(lbl)}">${escapeHtml(lbl)}</button>`
  ).join('');

  container.innerHTML = `<div class="photo-prelabel-bar photo-prelabel-bar--wrap">
      <span class="prelabel-caption">Etiqueta:</span>
      ${labelChips}
    </div>
    <div class="photo-controls">
      <label class="file-label-btn file-label-btn--primary">
        <span>Sacar foto (Cámara)</span>
        <input type="file" accept="image/*" capture="environment" class="sr-only-input" data-photo-input="${INMUEBLE_PHOTO_ID}">
      </label>
      <label class="file-label-btn">
        <span>Subir fotos (Galería)</span>
        <input type="file" accept="image/*" multiple class="sr-only-input" data-photo-input="${INMUEBLE_PHOTO_ID}">
      </label>
    </div>
    <div id="photo-status-${INMUEBLE_PHOTO_ID}" class="field-hint" style="display:none;color:var(--primary);font-weight:700;"></div>
    ${
      fotos.length > 0
        ? `<div class="photo-grid">${fotos.map((p) => renderPhotoCardHtml(null, p)).join('')}</div>`
        : `<p class="field-hint">Sin fotografías generales del inmueble aún.</p>`
    }`;
}

// ==================== HOJAS 2 y 3 ====================
function getStatusBadgeHtml(eq, fotos) {
  if (!isEquipmentRelevado(eq, fotos)) {
    return `<span class="tag tag--neutral">Pendiente</span>`;
  }
  if (eq.presence === 'No hallado en el local') {
    return `<span class="tag tag--warning">No hallado</span>`;
  }
  if (eq.physicalState === 'Inservible / Chatarra' || eq.physicalState === 'Malo') {
    return `<span class="tag tag--error">${escapeHtml(eq.physicalState)}</span>`;
  }
  if (eq.physicalState) {
    return `<span class="tag tag--positive">${escapeHtml(eq.physicalState)}</span>`;
  }
  return `<span class="tag">Relevado</span>`;
}

function buildCardSummaryLine(eq, fotos) {
  const parts = [];
  if (eq.serialInfo) parts.push(`Serie: ${eq.serialInfo}`);
  if (eq.presence) parts.push(eq.presence);
  if (eq.physicalState) parts.push(`Estado: ${eq.physicalState}`);
  if (eq.funcTest) parts.push(eq.funcTest);
  if (fotos.length > 0) parts.push(`${fotos.length} foto(s)`);
  return parts.join(' · ');
}

function getCardAccentClass(eq, fotos) {
  if (!isEquipmentRelevado(eq, fotos)) return '';
  if (eq.presence === 'No hallado en el local') return 'is-absent';
  if (eq.physicalState === 'Inservible / Chatarra' || eq.physicalState === 'Malo') return 'is-critical';
  return 'is-done';
}

function renderPhotoCardHtml(eq, p) {
  const url = getPhotoUrl(p);
  const targetId = eq ? eq.id : INMUEBLE_PHOTO_ID;
  const availableLabels = getLabelOptionsForTarget(targetId);
  const labelOptions = availableLabels
    .map((lbl) => `<option value="${escapeHtml(lbl)}" ${p.label === lbl ? 'selected' : ''}>${escapeHtml(lbl)}</option>`)
    .join('');
  const zoomTitle = eq ? eq.name : 'Inmueble — San Luis 259';

  const syncTag =
    p.syncStatus === 'synced' && p.driveUrl
      ? `<a class="photo-sync-tag is-synced" data-photo-sync-id="${escapeHtml(p.id)}" href="${escapeHtml(p.driveUrl)}" target="_blank" rel="noopener">En Drive ↗</a>`
      : p.syncStatus === 'error'
        ? `<span class="photo-sync-tag is-error" data-photo-sync-id="${escapeHtml(p.id)}" title="${escapeHtml(p.syncError || '')}">Error</span>`
        : `<span class="photo-sync-tag" data-photo-sync-id="${escapeHtml(p.id)}">Local</span>`;

  const timeStr = p.capturedAt
    ? new Date(p.capturedAt).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
    : '';

  return `<div class="photo-card">
    <button type="button" class="photo-thumb-btn" data-zoom-photo="${escapeHtml(p.id)}" data-zoom-caption="${escapeHtml(`${p.code} · ${zoomTitle} (${p.label || availableLabels[0]})`)}">
      ${url ? `<img class="photo-thumb" src="${url}" alt="Foto ${escapeHtml(p.code)}" loading="lazy">` : `<div class="photo-thumb" style="display:flex;align-items:center;justify-content:center;font-weight:700;font-size:0.75rem;">${escapeHtml(p.code)}</div>`}
    </button>
    <select class="photo-label-select" data-photo-label="${escapeHtml(p.id)}" data-eq-id="${escapeHtml(targetId)}" aria-label="Etiqueta de foto ${escapeHtml(p.code)}">
      ${labelOptions}
    </select>
    <span class="photo-meta"><strong>${escapeHtml(p.code)}</strong> · ${p.sizeKB || '?'} KB${p.width && p.height ? ` · ${p.width}×${p.height}` : ''}${timeStr ? ` · ${timeStr}` : ''}</span>
    <div class="photo-footer-row">
      ${syncTag}
      <button type="button" class="btn btn--secondary btn--sm" style="min-height:30px;padding:2px 8px;font-size:0.75rem;" data-delete-photo="${escapeHtml(p.id)}" data-eq-id="${escapeHtml(targetId)}">Eliminar</button>
    </div>
  </div>`;
}

function renderEquipmentCardInnerHtml(eq) {
  const fotos = getFotosForEquipo(eq.id);
  const badgeHtml = getStatusBadgeHtml(eq, fotos);
  const summaryLine = buildCardSummaryLine(eq, fotos);

  const presOpts = ['Presente completo', 'Presente parcial / desmantelado', 'No hallado en el local'];
  const stateOpts = [
    { val: 'Bueno', cls: 'is-selected-positive' },
    { val: 'Regular', cls: 'is-selected-warning' },
    { val: 'Malo', cls: 'is-selected-error' },
    { val: 'Inservible / Chatarra', cls: 'is-selected-error' }
  ];
  const funcOpts = [
    { val: 'Funciona', cls: 'is-selected-positive' },
    { val: 'No funciona', cls: 'is-selected-error' },
    { val: 'Imposible verificar (sin energía/gas)', cls: 'is-selected-warning' },
    { val: 'Imposible verificar (desarmado/faltantes)', cls: 'is-selected-warning' }
  ];

  const adicBadge = eq.isAdditional ? `<span class="tag tag--additional">Adicional</span>` : '';

  return `<button type="button" class="eq-header" data-toggle-card="${escapeHtml(eq.id)}" aria-expanded="${eq.isOpen ? 'true' : 'false'}">
      <div class="eq-header-main">
        <span class="eq-title"><span class="eq-num">#${String(eq.num).padStart(2, '0')}</span><span id="eqtitle-${escapeHtml(eq.id)}">${escapeHtml(eq.name)}</span></span>
        <span class="eq-antecedent">${escapeHtml(eq.antecedent || '')}</span>
        <span class="eq-summary-line" id="sumline-${escapeHtml(eq.id)}">${escapeHtml(summaryLine)}</span>
      </div>
      <div class="eq-header-badges" id="badges-${escapeHtml(eq.id)}">${adicBadge}${badgeHtml}</div>
    </button>
    <div class="eq-body">
      <p class="field-hint" style="margin-bottom: var(--space-sm);"><strong>Guía de inspección:</strong> ${escapeHtml(eq.detail || '')}</p>

      <div class="form-grid" style="margin-bottom: var(--space-md);">
        <div class="field-group">
          <label class="field-label" for="eqname-${escapeHtml(eq.id)}" style="font-size:0.875rem;">Nombre del equipo</label>
          <input class="input-control" type="text" id="eqname-${escapeHtml(eq.id)}" data-eq-name="${escapeHtml(eq.id)}" value="${escapeHtml(eq.name)}">
        </div>
        <div class="field-group">
          <label class="field-label" for="serial-${escapeHtml(eq.id)}" style="font-size:0.875rem;">Marca / Modelo / N.° de Serie constatado</label>
          <input class="input-control" type="text" id="serial-${escapeHtml(eq.id)}" data-eq-serial="${escapeHtml(eq.id)}" value="${escapeHtml(eq.serialInfo || '')}" placeholder="Ej. PIT N.° 1.228.533 · o 'Sin placa legible'">
        </div>
      </div>

      <div class="preset-bar" aria-label="Atajos rápidos de carga">
        <span class="preset-label">Atajos rápidos</span>
        <div class="preset-grid">
          <button type="button" class="preset-btn" data-eq-preset="${escapeHtml(eq.id)}" data-preset="abandon">Abandono sin energía</button>
          <button type="button" class="preset-btn" data-eq-preset="${escapeHtml(eq.id)}" data-preset="disassembled">Desarmado / faltantes</button>
          <button type="button" class="preset-btn" data-eq-preset="${escapeHtml(eq.id)}" data-preset="absent">No hallado</button>
          <button type="button" class="preset-btn preset-btn--danger" data-eq-preset="${escapeHtml(eq.id)}" data-preset="clear">Limpiar ficha</button>
        </div>
      </div>

      <div class="eq-section">
        <p class="eq-section-title">1. Constatación de existencia física</p>
        <div class="seg-group">
          ${presOpts
            .map((opt) => {
              const sel = eq.presence === opt;
              const cls = sel ? (opt === 'No hallado en el local' ? 'is-selected-warning' : 'is-selected') : '';
              return `<button type="button" class="seg-btn ${cls}" data-eq-set="${escapeHtml(eq.id)}" data-field="presence" data-val="${escapeHtml(opt)}">${escapeHtml(opt)}</button>`;
            })
            .join('')}
        </div>
      </div>

      <div class="eq-section">
        <p class="eq-section-title">2. Estado físico general</p>
        <div class="seg-group">
          ${stateOpts
            .map((opt) => {
              const sel = eq.physicalState === opt.val;
              return `<button type="button" class="seg-btn ${sel ? opt.cls : ''}" data-eq-set="${escapeHtml(eq.id)}" data-field="physicalState" data-val="${escapeHtml(opt.val)}">${escapeHtml(opt.val)}</button>`;
            })
            .join('')}
        </div>
      </div>

      <div class="eq-section">
        <p class="eq-section-title">3. Signos de antigüedad o abandono observados</p>
        <div class="choice-grid">
          ${SIGNS_OPTIONS.map((opt) => {
            const checked = (eq.signs || []).includes(opt);
            return `<label class="choice-item ${checked ? 'is-checked' : ''}">
              <input type="checkbox" data-eq-toggle="${escapeHtml(eq.id)}" data-field="signs" data-val="${escapeHtml(opt)}" ${checked ? 'checked' : ''}>
              <span>${escapeHtml(opt)}</span>
            </label>`;
          }).join('')}
        </div>
      </div>

      <div class="eq-section">
        <p class="eq-section-title">4. Faltantes o daños mecánicos / eléctricos visibles</p>
        <div class="choice-grid">
          ${MISSING_OPTIONS.map((opt) => {
            const checked = (eq.missing || []).includes(opt);
            return `<label class="choice-item ${checked ? 'is-checked' : ''}">
              <input type="checkbox" data-eq-toggle="${escapeHtml(eq.id)}" data-field="missing" data-val="${escapeHtml(opt)}" ${checked ? 'checked' : ''}>
              <span>${escapeHtml(opt)}</span>
            </label>`;
          }).join('')}
        </div>
      </div>

      <div class="eq-section">
        <p class="eq-section-title">5. Resultado de prueba de funcionamiento</p>
        <div class="seg-group">
          ${funcOpts
            .map((opt) => {
              const sel = eq.funcTest === opt.val;
              return `<button type="button" class="seg-btn ${sel ? opt.cls : ''}" data-eq-set="${escapeHtml(eq.id)}" data-field="funcTest" data-val="${escapeHtml(opt.val)}">${escapeHtml(opt.val)}</button>`;
            })
            .join('')}
        </div>
      </div>

      <div class="eq-section">
        <p class="eq-section-title">6. Galería fotográfica de la máquina (${fotos.length})</p>
        <div class="photo-prelabel-bar">
          <span class="prelabel-caption">Etiqueta:</span>
          ${PHOTO_LABELS.map((lbl) => {
            const active = getSelectedPhotoLabel(eq.id) === lbl;
            return `<button type="button" class="prelabel-chip ${active ? 'is-active' : ''}" data-prelabel-target="${escapeHtml(eq.id)}" data-prelabel-val="${escapeHtml(lbl)}">${escapeHtml(lbl)}</button>`;
          }).join('')}
        </div>
        <div class="photo-controls">
          <label class="file-label-btn file-label-btn--primary">
            <span>Sacar foto (Cámara)</span>
            <input type="file" accept="image/*" capture="environment" class="sr-only-input" data-photo-input="${escapeHtml(eq.id)}">
          </label>
          <label class="file-label-btn">
            <span>Subir fotos (Galería)</span>
            <input type="file" accept="image/*" multiple class="sr-only-input" data-photo-input="${escapeHtml(eq.id)}">
          </label>
          <div class="field-group" style="flex: 1; min-width: 180px;">
            <label class="field-label" for="photoref-${escapeHtml(eq.id)}">Ref. cámara externa / secuencia</label>
            <input class="input-control" type="text" id="photoref-${escapeHtml(eq.id)}" data-eq-photoref="${escapeHtml(eq.id)}" value="${escapeHtml(eq.photoRef || '')}">
          </div>
        </div>
        <div id="photo-status-${escapeHtml(eq.id)}" class="field-hint" style="display:none;color:var(--primary);font-weight:700;"></div>
        ${
          fotos.length > 0
            ? `<div class="photo-grid">${fotos.map((p) => renderPhotoCardHtml(eq, p)).join('')}</div>`
            : `<p class="field-hint">Sin fotografías adjuntadas aún para este equipo.</p>`
        }
      </div>

      <div class="eq-section">
        <div class="obs-header-row">
          <label class="field-label" for="obs-${escapeHtml(eq.id)}">7. Observaciones técnicas puntuales</label>
          <button type="button" class="voice-btn" data-voice-target="obs-${escapeHtml(eq.id)}" data-voice-kind="eq" title="Dictar por voz">🎙️ Dictar</button>
        </div>
        <p class="field-hint" style="margin-bottom: var(--space-xs);">Inserción rápida de notas técnicas frecuentes:</p>
        <div class="chip-row">
          ${QUICK_OBS_CHIPS.map(
            (chip) => `<button type="button" class="quick-chip" data-quick-obs="${escapeHtml(eq.id)}" data-chip="${escapeHtml(chip)}">+ ${escapeHtml(chip)}</button>`
          ).join('')}
        </div>
        <textarea class="textarea-control" id="obs-${escapeHtml(eq.id)}" data-eq-obs="${escapeHtml(eq.id)}">${escapeHtml(eq.observations || '')}</textarea>
      </div>

      ${
        eq.isAdditional
          ? `<div class="eq-section" style="border-bottom:0;padding-bottom:0;">
              <button type="button" class="btn btn--danger btn--sm" data-delete-eq="${escapeHtml(eq.id)}">Eliminar equipo adicional</button>
            </div>`
          : ''
      }
    </div>`;
}

function updateSectorCounter(sectorId) {
  const sectorItems = appState.equipos.filter((x) => x.sector === sectorId);
  const doneCount = sectorItems.filter((x) => isEquipmentRelevado(x, getFotosForEquipo(x.id))).length;
  const badge = document.getElementById(`sector-badge-${sectorId}`);
  if (badge) {
    badge.textContent = `${doneCount} / ${sectorItems.length} relevados`;
    badge.className = `tag ${sectorItems.length > 0 && doneCount === sectorItems.length ? 'tag--positive' : ''}`;
  }
}

function refreshCardHeaderOnly(eqId) {
  const eq = getEquipoById(eqId);
  if (!eq) return;
  const fotos = getFotosForEquipo(eqId);
  const card = document.getElementById(`card-${eqId}`);
  if (card) {
    card.className = `eq-card ${getCardAccentClass(eq, fotos)}${eq.isOpen ? ' is-open' : ''}`;
  }
  const sumline = document.getElementById(`sumline-${eqId}`);
  if (sumline) sumline.textContent = buildCardSummaryLine(eq, fotos);
  const badges = document.getElementById(`badges-${eqId}`);
  if (badges) {
    badges.innerHTML = `${eq.isAdditional ? '<span class="tag tag--additional">Adicional</span>' : ''}${getStatusBadgeHtml(eq, fotos)}`;
  }
  updateSectorCounter(eq.sector);
}

function refreshSingleEquipmentCard(eqId) {
  const eq = getEquipoById(eqId);
  const card = document.getElementById(`card-${eqId}`);
  if (!eq || !card) return;
  const fotos = getFotosForEquipo(eqId);
  card.className = `eq-card ${getCardAccentClass(eq, fotos)}${eq.isOpen ? ' is-open' : ''}`;
  card.innerHTML = renderEquipmentCardInnerHtml(eq);
  updateSectorCounter(eq.sector);
}

function renderEquipmentSheet(sheetNum) {
  const container = document.getElementById(`sectors-sheet-${sheetNum}`);
  if (!container) return;

  const sectorsForSheet = SECTORS.filter((s) => s.sheet === sheetNum);
  const activeFilter = (appState.relevamiento.filters && appState.relevamiento.filters[sheetNum]) || 'all';
  const filterSelect = document.getElementById(`filter-s${sheetNum}`);
  if (filterSelect) filterSelect.value = activeFilter;

  const html = sectorsForSheet
    .map((sec) => {
      const allItems = appState.equipos.filter((x) => x.sector === sec.id);
      if (sec.isAdditionalSector && allItems.length === 0) {
        return `<div class="sector-block sector-block--additional ${appState.relevamiento.collapsedSectors[sec.id] ? 'is-collapsed' : ''}" id="sector-block-${sec.id}">
          <button type="button" class="sector-header" data-toggle-sector="${sec.id}" aria-expanded="${appState.relevamiento.collapsedSectors[sec.id] ? 'false' : 'true'}">
            <div class="sector-title-wrap">
              <span class="sector-title">${escapeHtml(sec.title)}</span>
              <span class="sector-sub">${escapeHtml(sec.subtitle)}</span>
            </div>
            <div class="sector-right">
              <span class="tag tag--neutral" id="sector-badge-${sec.id}">0 ítems</span>
              <span class="sector-chevron" aria-hidden="true">▼</span>
            </div>
          </button>
          <div class="sector-body">
            <p class="field-hint" style="padding: var(--space-sm);">Aún no se agregaron equipos adicionales. Use el botón <strong>+ Agregar equipo adicional</strong> para registrar maquinaria no incluida en el inventario base.</p>
          </div>
        </div>`;
      }

      const doneCount = allItems.filter((x) => isEquipmentRelevado(x, getFotosForEquipo(x.id))).length;
      const filteredItems = allItems.filter((x) => {
        const done = isEquipmentRelevado(x, getFotosForEquipo(x.id));
        if (activeFilter === 'pending') return !done;
        if (activeFilter === 'done') return done;
        return true;
      });
      const collapsed = Boolean(appState.relevamiento.collapsedSectors[sec.id]);

      return `<div class="sector-block ${sec.isAdditionalSector ? 'sector-block--additional' : ''} ${collapsed ? 'is-collapsed' : ''}" id="sector-block-${sec.id}">
        <button type="button" class="sector-header" data-toggle-sector="${sec.id}" aria-expanded="${collapsed ? 'false' : 'true'}">
          <div class="sector-title-wrap">
            <span class="sector-title">${escapeHtml(sec.title)}</span>
            <span class="sector-sub">${escapeHtml(sec.subtitle)}</span>
          </div>
          <div class="sector-right">
            <span class="tag ${allItems.length > 0 && doneCount === allItems.length ? 'tag--positive' : ''}" id="sector-badge-${sec.id}">${doneCount} / ${allItems.length} relevados</span>
            <span class="sector-chevron" aria-hidden="true">▼</span>
          </div>
        </button>
        <div class="sector-body">
          ${
            filteredItems.length === 0
              ? `<p class="field-hint" style="padding: var(--space-sm);">No hay ítems que coincidan con el filtro seleccionado en este sector.</p>`
              : filteredItems
                  .map((eq) => {
                    const fotos = getFotosForEquipo(eq.id);
                    return `<div class="eq-card ${getCardAccentClass(eq, fotos)}${eq.isOpen ? ' is-open' : ''}" id="card-${escapeHtml(eq.id)}">${renderEquipmentCardInnerHtml(eq)}</div>`;
                  })
                  .join('')
          }
        </div>
      </div>`;
    })
    .join('');

  container.innerHTML = html;
}

// ==================== HOJA 4 ====================
function renderSheet4() {
  const container = document.getElementById('clauses-container');
  if (container) {
    container.innerHTML = DEFAULT_CLAUSES.map((defC) => {
      const stC = (appState.relevamiento.clauses && appState.relevamiento.clauses[defC.id]) || {
        included: true,
        text: defC.text
      };
      return `<div class="clause-card">
        <label class="clause-header">
          <input type="checkbox" data-clause-toggle="${defC.id}" ${stC.included ? 'checked' : ''}>
          <span class="clause-title">${escapeHtml(defC.title)}</span>
        </label>
        <div class="field-group">
          <label class="field-label" for="cl-text-${defC.id}">Redacción para el informe técnico</label>
          <textarea class="textarea-control" id="cl-text-${defC.id}" data-clause-text="${defC.id}">${escapeHtml(stC.text)}</textarea>
        </div>
      </div>`;
    }).join('');
  }
  const c = appState.relevamiento.closing || {};
  const rep = document.getElementById('closing-reparacion');
  const per = document.getElementById('closing-perito');
  const not = document.getElementById('closing-notas');
  if (rep) rep.value = c.reparacionNota || '';
  if (per) per.value = c.peritoObs || '';
  if (not) not.value = c.notasCierre || '';
}

// ==================== HOJA 5: INVENTARIO COMPLETO ESCRITURA 371 ====================
let esc371SearchQuery = '';

function getEsc371BadgeHtml(it) {
  if (!isEsc371Relevado(it)) {
    return `<span class="tag tag--neutral">Pendiente</span>`;
  }
  if (it.cotejo === 'No encontrado') {
    return `<span class="tag tag--warning">No encontrado</span>`;
  }
  if (it.cotejo === 'Difiere marca/modelo') {
    return `<span class="tag tag--additional">Difiere</span>`;
  }
  if (it.estadoFisico === 'Malo / Inservible' || it.estadoFisico === 'Desarmado') {
    return `<span class="tag tag--error">${escapeHtml(it.estadoFisico)}</span>`;
  }
  if (it.estadoFisico && it.estadoFisico !== 'Sin relevar') {
    return `<span class="tag tag--positive">${escapeHtml(it.estadoFisico)}</span>`;
  }
  return `<span class="tag tag--positive">${escapeHtml(it.cotejo)}</span>`;
}

function getEsc371AccentClass(it) {
  if (!isEsc371Relevado(it)) return '';
  if (it.cotejo === 'No encontrado') return 'is-absent';
  if (it.cotejo === 'Difiere marca/modelo') return 'is-diff';
  if (it.estadoFisico === 'Malo / Inservible' || it.estadoFisico === 'Desarmado') return 'is-critical';
  return 'is-present';
}

function buildEsc371SummaryLine(it) {
  const parts = [`Cant: ${it.qty}`];
  if (it.brandModel && it.brandModel !== 'No especificada') parts.push(it.brandModel);
  if (it.cotejo && it.cotejo !== 'Pendiente') parts.push(it.cotejo);
  if (it.estadoFisico && it.estadoFisico !== 'Sin relevar') parts.push(it.estadoFisico);
  return parts.join(' · ');
}

function renderEsc371CardInnerHtml(it) {
  const hasPre = Boolean(it.preObservation && it.preObservation !== 'Sin observación');
  const preBadge = hasPre ? `<span class="tag tag--warning">2021</span>` : '';
  const cotejoClsMap = {
    Presente: 'is-selected-positive',
    'No encontrado': 'is-selected-warning',
    'Difiere marca/modelo': 'is-selected',
    Pendiente: 'is-selected'
  };
  const estadoClsMap = {
    Bueno: 'is-selected-positive',
    Regular: 'is-selected-warning',
    'Malo / Inservible': 'is-selected-error',
    Desarmado: 'is-selected-error',
    'Sin relevar': 'is-selected'
  };

  return `<button type="button" class="eq-header" data-toggle-esc371-card="${escapeHtml(it.id)}" aria-expanded="${it.isOpen ? 'true' : 'false'}">
      <div class="eq-header-main">
        <span class="eq-title"><span class="eq-num">#${String(it.num).padStart(3, '0')}</span>${escapeHtml(it.description)}</span>
        ${it.subsector ? `<span class="eq-antecedent">Subsector: ${escapeHtml(it.subsector)}</span>` : ''}
        <span class="eq-summary-line" id="esc-sumline-${escapeHtml(it.id)}">${escapeHtml(buildEsc371SummaryLine(it))}</span>
      </div>
      <div class="eq-header-badges" id="esc-badges-${escapeHtml(it.id)}">${preBadge}${getEsc371BadgeHtml(it)}</div>
    </button>
    <div class="esc371-body">
      ${hasPre ? `<div class="esc371-preobs-box">Observación preexistente (2021): ${escapeHtml(it.preObservation)}</div>` : ''}

      <div class="preset-bar" aria-label="Atajos rápidos de cotejo">
        <span class="preset-label">Atajos rápidos</span>
        <div class="preset-grid">
          <button type="button" class="preset-btn" data-esc371-preset="${escapeHtml(it.id)}" data-preset="present-bad">Presente · Malo</button>
          <button type="button" class="preset-btn" data-esc371-preset="${escapeHtml(it.id)}" data-preset="present-reg">Presente · Regular</button>
          <button type="button" class="preset-btn" data-esc371-preset="${escapeHtml(it.id)}" data-preset="disassembled">Desarmado</button>
          <button type="button" class="preset-btn preset-btn--danger" data-esc371-preset="${escapeHtml(it.id)}" data-preset="absent">No encontrado</button>
        </div>
      </div>

      <div class="form-grid" style="margin-bottom: var(--space-sm);">
        <div class="field-group">
          <label class="field-label" for="esc-qty-${escapeHtml(it.id)}" style="font-size:0.875rem;">Cantidad</label>
          <input class="input-control" type="text" id="esc-qty-${escapeHtml(it.id)}" data-esc371-qty="${escapeHtml(it.id)}" value="${escapeHtml(it.qty || '')}">
        </div>
        <div class="field-group">
          <label class="field-label" for="esc-brand-${escapeHtml(it.id)}" style="font-size:0.875rem;">Marca / Modelo</label>
          <input class="input-control" type="text" id="esc-brand-${escapeHtml(it.id)}" data-esc371-brand="${escapeHtml(it.id)}" value="${escapeHtml(it.brandModel || '')}">
        </div>
      </div>

      <div class="eq-section">
        <p class="eq-section-title">Cotejo en Sitio</p>
        <div class="seg-group">
          ${ESC371_COTEJO_OPTIONS.map((opt) => {
            const sel = (it.cotejo || 'Pendiente') === opt;
            return `<button type="button" class="seg-btn ${sel ? (cotejoClsMap[opt] || 'is-selected') : ''}" data-esc371-set="${escapeHtml(it.id)}" data-field="cotejo" data-val="${escapeHtml(opt)}">${escapeHtml(opt)}</button>`;
          }).join('')}
        </div>
      </div>

      <div class="eq-section">
        <p class="eq-section-title">Estado Físico</p>
        <div class="seg-group">
          ${ESC371_ESTADO_OPTIONS.map((opt) => {
            const sel = (it.estadoFisico || 'Sin relevar') === opt;
            return `<button type="button" class="seg-btn ${sel ? (estadoClsMap[opt] || 'is-selected') : ''}" data-esc371-set="${escapeHtml(it.id)}" data-field="estadoFisico" data-val="${escapeHtml(opt)}">${escapeHtml(opt)}</button>`;
          }).join('')}
        </div>
      </div>

      <div class="eq-section">
        <div class="obs-header-row">
          <label class="field-label" for="esc-notas-${escapeHtml(it.id)}">Notas de Inspección / N.° Foto</label>
          <button type="button" class="voice-btn" data-voice-target="esc-notas-${escapeHtml(it.id)}" data-voice-kind="esc371" title="Dictar por voz">🎙️ Dictar</button>
        </div>
        <div class="chip-row">
          ${ESC371_QUICK_CHIPS.map(
            (chip) => `<button type="button" class="quick-chip" data-esc371-chip="${escapeHtml(it.id)}" data-chip="${escapeHtml(chip)}">+ ${escapeHtml(chip)}</button>`
          ).join('')}
        </div>
        <textarea class="textarea-control" style="min-height:74px;" id="esc-notas-${escapeHtml(it.id)}" data-esc371-notas="${escapeHtml(it.id)}" placeholder="Observaciones puntuales o ref. fotográfica…">${escapeHtml(it.notas || '')}</textarea>
      </div>
    </div>`;
}

function updateEsc371Counters() {
  const stats = computeEsc371Stats(appState.esc371Items || []);
  const elRel = document.getElementById('esc371-hdr-relevados');
  const elPre = document.getElementById('esc371-hdr-presentes');
  const elAva = document.getElementById('esc371-hdr-avance');
  if (elRel) elRel.textContent = `${stats.relevados} / ${stats.total}`;
  if (elPre) elPre.textContent = String(stats.presentes);
  if (elAva) elAva.textContent = `${stats.avancePct}%`;

  for (const sb of stats.bySection) {
    const badge = document.getElementById(`esc-sec-badge-${sb.id}`);
    if (badge) {
      badge.textContent = `${sb.relevados} / ${sb.total} relevados`;
      badge.className = `tag ${sb.total > 0 && sb.relevados === sb.total ? 'tag--positive' : ''}`;
    }
  }
}

function refreshEsc371CardHeaderOnly(itemId) {
  const it = getEsc371ItemById(itemId);
  if (!it) return;
  const card = document.getElementById(`esc-card-${itemId}`);
  if (card) {
    card.className = `esc371-card ${getEsc371AccentClass(it)}${it.isOpen ? ' is-open' : ''}`;
  }
  const sum = document.getElementById(`esc-sumline-${itemId}`);
  if (sum) sum.textContent = buildEsc371SummaryLine(it);
  const badges = document.getElementById(`esc-badges-${itemId}`);
  if (badges) {
    const hasPre = Boolean(it.preObservation && it.preObservation !== 'Sin observación');
    badges.innerHTML = `${hasPre ? '<span class="tag tag--warning">2021</span>' : ''}${getEsc371BadgeHtml(it)}`;
  }
}

function refreshSingleEsc371Card(itemId) {
  const it = getEsc371ItemById(itemId);
  const card = document.getElementById(`esc-card-${itemId}`);
  if (!it || !card) return;
  card.className = `esc371-card ${getEsc371AccentClass(it)}${it.isOpen ? ' is-open' : ''}`;
  card.innerHTML = renderEsc371CardInnerHtml(it);
  updateEsc371Counters();
}

function renderEsc371Sheet() {
  const container = document.getElementById('esc371-sections-container');
  if (!container) return;

  const filterVal = appState.relevamiento.esc371Filter || 'all';
  const filterSelect = document.getElementById('filter-esc371');
  if (filterSelect) filterSelect.value = filterVal;

  const q = esc371SearchQuery.trim().toLowerCase();
  const collapsedMap = appState.relevamiento.collapsedEsc371Sections || {};
  const allItems = appState.esc371Items || [];

  const matchesItem = (it) => {
    const rev = isEsc371Relevado(it);
    if (filterVal === 'pending' && rev) return false;
    if (filterVal === 'done' && !rev) return false;
    if (filterVal === 'preexistente' && (!it.preObservation || it.preObservation === 'Sin observación')) return false;
    if (filterVal === 'presente' && it.cotejo !== 'Presente') return false;
    if (filterVal === 'noencontrado' && it.cotejo !== 'No encontrado') return false;
    if (filterVal === 'difiere' && it.cotejo !== 'Difiere marca/modelo') return false;
    if (q) {
      const hay = `${it.num} ${it.description} ${it.brandModel} ${it.subsector} ${it.section} ${it.notas}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  };

  container.innerHTML = ESC371_SECTIONS.map((sec) => {
    const secItems = allItems.filter((x) => x.sectionId === sec.id);
    const filtered = secItems.filter(matchesItem);
    if ((q || filterVal !== 'all') && filtered.length === 0) return '';

    const doneCount = secItems.filter(isEsc371Relevado).length;
    const isCollapsed = (q || filterVal !== 'all') ? false : Boolean(collapsedMap[sec.id]);

    return `<div class="sector-block ${isCollapsed ? 'is-collapsed' : ''}" id="esc-sec-block-${sec.id}">
      <button type="button" class="sector-header" data-toggle-esc371-sec="${sec.id}" aria-expanded="${isCollapsed ? 'false' : 'true'}">
        <div class="sector-title-wrap">
          <span class="sector-title">${escapeHtml(sec.title)}</span>
          <span class="sector-sub">Ítems ${sec.startNum} al ${sec.endNum} · ${sec.count} ítems</span>
        </div>
        <div class="sector-right">
          <span class="tag ${secItems.length > 0 && doneCount === secItems.length ? 'tag--positive' : ''}" id="esc-sec-badge-${sec.id}">${doneCount} / ${secItems.length} relevados</span>
          <span class="sector-chevron" aria-hidden="true">▼</span>
        </div>
      </button>
      <div class="sector-body">
        ${filtered
          .map((it) => `<div class="esc371-card ${getEsc371AccentClass(it)}${it.isOpen ? ' is-open' : ''}" id="esc-card-${escapeHtml(it.id)}">${renderEsc371CardInnerHtml(it)}</div>`)
          .join('')}
      </div>
    </div>`;
  }).join('') || `<p class="field-hint" style="padding: var(--space-md);">No hay ítems que coincidan con la búsqueda o filtro seleccionado.</p>`;

  updateEsc371Counters();
}

// ==================== HOJA 6 (RESUMEN, REPORTES Y SYNC) ====================
function hydrateSyncConfig({ autoToggle = true } = {}) {
  const cfg = appState.config || {};
  const urlEl = document.getElementById('cfg-gas-url');
  const tokEl = document.getElementById('cfg-gas-token');
  const batEl = document.getElementById('cfg-batch-size');
  const autoEl = document.getElementById('cfg-auto-sync');
  if (urlEl) urlEl.value = cfg.gasUrl || '';
  if (tokEl) tokEl.value = cfg.authToken || '';
  if (batEl) batEl.value = String(cfg.batchSize || 2);
  if (autoEl) autoEl.checked = cfg.autoSync !== false;

  const isConfigured = Boolean(cfg.gasUrl && cfg.authToken);
  const badge = document.getElementById('gas-config-badge');
  if (badge) {
    badge.textContent = isConfigured ? 'Configurada ✓' : 'Pendiente';
    badge.className = `tag ${isConfigured ? 'tag--positive' : 'tag--warning'}`;
  }
  const details = document.getElementById('gas-config-details');
  if (details && autoToggle) {
    details.open = !isConfigured;
  }
}

function renderSyncLinks() {
  const container = document.getElementById('sync-links');
  if (!container) return;
  const r = appState.relevamiento;
  const links = [];
  if (r.driveFolderUrl) {
    links.push(`<a href="${escapeHtml(r.driveFolderUrl)}" target="_blank" rel="noopener">Abrir carpeta Google Drive ↗</a>`);
  }
  if (r.driveReportUrl) {
    links.push(`<a href="${escapeHtml(r.driveReportUrl)}" target="_blank" rel="noopener">Abrir reporte guardado en Drive ↗</a>`);
  }
  if (r.spreadsheetUrl) {
    links.push(`<a href="${escapeHtml(r.spreadsheetUrl)}" target="_blank" rel="noopener">Abrir Google Sheets ↗</a>`);
  }
  container.innerHTML = links.join('');
}

function renderSummarySheet() {
  const stats = computeStats(appState.equipos, appState.fotosByEquipo);
  const kpisEl = document.getElementById('summary-kpis');
  if (kpisEl) {
    kpisEl.innerHTML =
      `<div class="kpi-tile"><span class="kpi-label">Relevados</span><span class="kpi-num">${stats.relevados} / ${stats.total}</span><span class="kpi-desc">Pendientes: ${stats.pendientes} · Adicionales: ${stats.adicionales}</span></div>` +
      `<div class="kpi-tile"><span class="kpi-label">Estado Malo / Inservible</span><span class="kpi-num">${stats.maloInservible}</span><span class="kpi-desc">Con signos de abandono: ${stats.conSignosAbandono}</span></div>` +
      `<div class="kpi-tile"><span class="kpi-label">Imposible verificar</span><span class="kpi-num">${stats.imposibleFunc}</span><span class="kpi-desc">Sin energía/gas o desarmado</span></div>` +
      `<div class="kpi-tile"><span class="kpi-label">No hallados</span><span class="kpi-num">${stats.noHallados}</span><span class="kpi-desc">Presentes constatados: ${stats.presentes}</span></div>` +
      `<div class="kpi-tile"><span class="kpi-label">Fotos registradas</span><span class="kpi-num">${stats.totalFotos}</span><span class="kpi-desc">Sincronizadas en Drive: ${stats.fotosSynced}</span></div>`;
  }

  const barsEl = document.getElementById('summary-bars');
  if (barsEl) {
    const denom = Math.max(1, stats.total);
    const barData = [
      { label: 'Malo / Inservible', val: stats.maloInservible, cls: 'bar-fill--err' },
      { label: 'Regular', val: stats.regular, cls: 'bar-fill--2' },
      { label: 'Bueno', val: stats.bueno, cls: 'bar-fill--pos' },
      { label: 'Imposible verificar', val: stats.imposibleFunc, cls: '' },
      { label: 'No funciona', val: stats.noFunc, cls: 'bar-fill--4' },
      { label: 'No hallado en local', val: stats.noHallados, cls: 'bar-fill--3' }
    ];
    barsEl.innerHTML = barData
      .map((b) => {
        const pct = Math.round((b.val / denom) * 100);
        return `<div class="bar-row">
          <span class="bar-label">${escapeHtml(b.label)}</span>
          <div class="bar-track"><div class="bar-fill ${b.cls}" style="width:${pct}%;"></div></div>
          <span class="bar-val">${b.val}</span>
        </div>`;
      })
      .join('');
  }

  const tableHeading = document.getElementById('summary-table-heading');
  if (tableHeading) {
    tableHeading.textContent = `Tabla consolidada (${stats.total} equipos: ${stats.baseCount} base + ${stats.adicionales} adicionales)`;
  }

  const tbody = document.getElementById('summary-table-body');
  if (tbody) {
    tbody.innerHTML = appState.equipos
      .map((eq) => {
        const fotos = getFotosForEquipo(eq.id);
        const detalles = [].concat(eq.signs || [], eq.missing || []);
        const detallesTxt = detalles.length > 0 ? detalles.join('; ') : '—';
        return `<tr>
          <td><strong>${String(eq.num).padStart(2, '0')}</strong></td>
          <td><strong>${escapeHtml(eq.sector)}</strong>${eq.isAdditional ? ' <span class="tag tag--additional" style="font-size:0.65rem;">Adic.</span>' : ''} · ${escapeHtml(eq.name)}</td>
          <td>${escapeHtml(eq.presence || 'Pendiente')}</td>
          <td>${escapeHtml(eq.physicalState || '—')}</td>
          <td>${escapeHtml(eq.funcTest || '—')}</td>
          <td>${escapeHtml(detallesTxt)}${eq.observations ? `<br><em>Obs.: ${escapeHtml(eq.observations)}</em>` : ''}</td>
          <td class="num-col">${fotos.length}${eq.photoRef ? `<br><small>${escapeHtml(eq.photoRef)}</small>` : ''}</td>
        </tr>`;
      })
      .join('');
  }

  const preview = document.getElementById('report-preview-box');
  if (preview) {
    preview.textContent = generateFullReportText(appState);
  }

  // Resumen e informe de Inventario Completo Escritura N.° 371/2021 (Hoja 5)
  const escStats = computeEsc371Stats(appState.esc371Items || []);
  const escKpisEl = document.getElementById('esc371-summary-kpis');
  if (escKpisEl) {
    escKpisEl.innerHTML =
      `<div class="kpi-tile"><span class="kpi-label">Relevados</span><span class="kpi-num">${escStats.relevados} / ${escStats.total}</span><span class="kpi-desc">Avance: ${escStats.avancePct}% · Pend.: ${escStats.pendientes}</span></div>` +
      `<div class="kpi-tile"><span class="kpi-label">Presentes</span><span class="kpi-num">${escStats.presentes}</span><span class="kpi-desc">Difiere marca/mod.: ${escStats.difiere}</span></div>` +
      `<div class="kpi-tile"><span class="kpi-label">No encontrados</span><span class="kpi-num">${escStats.noEncontrados}</span><span class="kpi-desc">Preexist. 2021: ${escStats.preexistentes}</span></div>` +
      `<div class="kpi-tile"><span class="kpi-label">Malo / Desarmado</span><span class="kpi-num">${escStats.maloInservible + escStats.desarmado}</span><span class="kpi-desc">Regular: ${escStats.regular} · Bueno: ${escStats.bueno}</span></div>`;
  }
  const escPreview = document.getElementById('esc371-preview-box');
  if (escPreview) {
    escPreview.textContent = generateEsc371ReportText(appState);
  }

  hydrateSyncConfig();
  renderSyncLinks();
  if (pendingSetupNotice) {
    showFeedback('sync-feedback', pendingSetupNotice, 'success');
    pendingSetupNotice = '';
  }
}

function showFeedback(elementId, msg, type = 'success') {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('is-error', 'is-warning');
  if (type === 'error') el.classList.add('is-error');
  if (type === 'warning') el.classList.add('is-warning');
  el.classList.add('is-visible');
}

// ==================== FOTOS ====================
async function handlePhotoFilesSelected(targetId, inputEl) {
  const files = Array.from(inputEl.files || []);
  if (files.length === 0) return;
  const isInmueble = targetId === INMUEBLE_PHOTO_ID;
  const eq = isInmueble ? null : getEquipoById(targetId);
  if (!isInmueble && !eq) return;

  const statusEl = document.getElementById(`photo-status-${targetId}`);
  if (statusEl) {
    statusEl.style.display = 'block';
    statusEl.style.color = 'var(--primary)';
    statusEl.textContent = `Comprimiendo ${files.length} foto(s) y guardando en IndexedDB…`;
  }

  const codePrefix = isInmueble ? 'INM' : String(eq.num).padStart(2, '0');
  const selectedLabel = getSelectedPhotoLabel(targetId);
  if (!appState.fotosByEquipo[targetId]) appState.fotosByEquipo[targetId] = [];

  try {
    let added = 0;
    for (const file of files) {
      const compressed = await compressImageFile(file, { maxSide: 2048, quality: 0.85 });
      const currentList = appState.fotosByEquipo[targetId];
      // Evitar códigos duplicados si hubo eliminaciones previas
      const seq = currentList.reduce((max, p) => {
        const m = String(p.code || '').match(/\.(\d+)$/);
        return Math.max(max, m ? Number(m[1]) : 0);
      }, 0) + 1;

      const code = `F-${codePrefix}.${seq}`;
      const photoId = `foto-${targetId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const record = await addPhotoRecord({
        id: photoId,
        relevamientoId: appState.relevamiento.id,
        equipoId: targetId,
        code,
        label: selectedLabel,
        filename: `${code}_${file.name.replace(/\.[^.]+$/, '')}.jpg`,
        blob: compressed.blob,
        sizeKB: compressed.sizeKB,
        width: compressed.width,
        height: compressed.height,
        capturedAt: new Date().toISOString()
      });
      currentList.push(record);
      added++;
    }
    inputEl.value = '';
    if (isInmueble) {
      appState.relevamiento.dirty = true;
      renderInmueblePhotos();
    } else {
      eq.dirty = true;
      refreshSingleEquipmentCard(targetId);
    }
    updateHeaderMetrics();
    markSavedNow();
    await updatePendingIndicator();
    scheduleAutoSync(5000);
    if (added > 0) {
      const newStatus = document.getElementById(`photo-status-${targetId}`);
      if (newStatus) {
        newStatus.style.display = 'block';
        newStatus.textContent = `${added} foto(s) guardada(s) como "${selectedLabel}".`;
        setTimeout(() => {
          newStatus.style.display = 'none';
        }, 3000);
      }
    }
  } catch (err) {
    inputEl.value = '';
    if (statusEl) {
      statusEl.style.display = 'block';
      statusEl.style.color = 'var(--error)';
      statusEl.textContent = `Error al procesar foto: ${err.message}`;
    }
  }
}

// ==================== MODALES ====================
function openAddEquipmentModal(defaultSheet) {
  const modal = document.getElementById('add-eq-modal');
  const select = document.getElementById('new-eq-sector');
  const nameInput = document.getElementById('new-eq-name');
  if (select) {
    select.value = defaultSheet === 2 ? 'A' : 'ADICIONAL';
  }
  if (modal) modal.hidden = false;
  if (nameInput) setTimeout(() => nameInput.focus(), 50);
}

function closeAddEquipmentModal() {
  const modal = document.getElementById('add-eq-modal');
  const form = document.getElementById('add-eq-form');
  if (modal) modal.hidden = true;
  if (form) form.reset();
}

function openLightbox(photoId, caption) {
  const modal = document.getElementById('photo-lightbox');
  const img = document.getElementById('lightbox-img');
  const cap = document.getElementById('lightbox-caption');
  const url = photoObjectUrls.get(photoId);
  if (!modal || !img || !url) return;
  img.src = url;
  if (cap) cap.textContent = caption || 'Fotografía pericial';
  modal.hidden = false;
}

function closeLightbox() {
  const modal = document.getElementById('photo-lightbox');
  const img = document.getElementById('lightbox-img');
  if (modal) modal.hidden = true;
  if (img) img.src = '';
}

// ==================== SYNC & CONFIG ====================
async function readAndSaveGasConfig() {
  const gasUrl = (document.getElementById('cfg-gas-url')?.value || '').trim();
  const authToken = (document.getElementById('cfg-gas-token')?.value || '').trim();
  const batchSize = Number(document.getElementById('cfg-batch-size')?.value || 2);
  const autoEl = document.getElementById('cfg-auto-sync');
  const autoSync = autoEl ? autoEl.checked : (appState.config?.autoSync !== false);
  const saved = await saveConfig({ gasUrl, authToken, batchSize, autoSync });
  appState.config = saved;
  return saved;
}

function scheduleAutoSync(delayMs = 20000) {
  lastUserEditAt = Date.now();
  if (autoSyncTimer) clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(() => {
    runAutoSyncIfReady();
  }, delayMs);
}

function updatePhotoSyncBadgesInPlace() {
  if (!appState || !appState.fotosByEquipo) return;
  for (const list of Object.values(appState.fotosByEquipo)) {
    for (const p of list) {
      const el = document.querySelector(`[data-photo-sync-id="${CSS.escape(p.id)}"]`);
      if (!el) continue;
      if (p.syncStatus === 'synced' && p.driveUrl) {
        if (el.tagName !== 'A') {
          const a = document.createElement('a');
          a.className = 'photo-sync-tag is-synced';
          a.dataset.photoSyncId = p.id;
          a.href = p.driveUrl;
          a.target = '_blank';
          a.rel = 'noopener';
          a.textContent = 'En Drive ↗';
          el.replaceWith(a);
        } else {
          el.href = p.driveUrl;
        }
      } else if (p.syncStatus === 'error') {
        el.className = 'photo-sync-tag is-error';
        el.textContent = 'Error';
        el.title = p.syncError || '';
      }
    }
  }
}

async function runAutoSyncIfReady() {
  if (isSyncing) return;
  if (!navigator.onLine) return;
  if (!appState || !appState.config) return;
  if (appState.config.autoSync === false) return;
  if (!appState.config.gasUrl || !appState.config.authToken) return;

  const pending = await countPendingSync();
  if (pending.total === 0) return;

  // Si el usuario está escribiendo activamente, posponemos unos segundos para no interrumpir
  if (Date.now() - lastUserEditAt < 4000) {
    scheduleAutoSync(8000);
    return;
  }

  const pill = document.getElementById('pending-pill');
  try {
    isSyncing = true;
    if (pill) pill.textContent = 'Sync…';

    if (relSaveTimer) {
      clearTimeout(relSaveTimer);
      relSaveTimer = null;
      await saveRelevamiento(
        {
          activeSheet: appState.relevamiento.activeSheet,
          collapsedSectors: appState.relevamiento.collapsedSectors,
          collapsedEsc371Sections: appState.relevamiento.collapsedEsc371Sections,
          filters: appState.relevamiento.filters,
          esc371Filter: appState.relevamiento.esc371Filter,
          meta: appState.relevamiento.meta,
          env: appState.relevamiento.env,
          clauses: appState.relevamiento.clauses,
          closing: appState.relevamiento.closing
        },
        true
      );
    }

    const freshState = await loadFullState();
    await syncAllToGoogle({
      state: freshState,
      config: freshState.config,
      mode: 'auto'
    });

    appState = await loadFullState();
    updatePhotoSyncBadgesInPlace();
    if (appState.relevamiento.activeSheet === 6) {
      renderSyncLinks();
    }
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    setSaveStatus(`SYNC ${hh}:${mm}`, 'saved');
    await updatePendingIndicator();
  } catch (_err) {
    // Fallo silencioso en segundo plano (ej. señal débil); reintenta en el próximo ciclo
    appState = await loadFullState();
    await updatePendingIndicator();
  } finally {
    isSyncing = false;
  }
}

async function handleSyncClick() {
  if (isSyncing) return;
  const syncBtn = document.getElementById('btn-sync-google');
  const progressWrap = document.getElementById('sync-progress-wrap');
  const progressFill = document.getElementById('sync-progress-fill');
  const progressText = document.getElementById('sync-progress-text');

  try {
    const cfg = await readAndSaveGasConfig();
    if (!navigator.onLine) {
      showFeedback(
        'sync-feedback',
        'Sin conexión a internet (Offline). Todo permanece guardado en IndexedDB; vuelva a intentar cuando tenga señal.',
        'warning'
      );
      return;
    }

    isSyncing = true;
    if (syncBtn) syncBtn.disabled = true;
    if (progressWrap) progressWrap.hidden = false;
    if (progressFill) progressFill.style.width = '5%';
    if (progressText) progressText.textContent = 'Iniciando sincronización…';

    // Asegurar que cualquier cambio pendiente con debounce ya esté guardado en IndexedDB
    if (relSaveTimer) {
      clearTimeout(relSaveTimer);
      relSaveTimer = null;
      await saveRelevamiento(
        {
          activeSheet: appState.relevamiento.activeSheet,
          collapsedSectors: appState.relevamiento.collapsedSectors,
          collapsedEsc371Sections: appState.relevamiento.collapsedEsc371Sections,
          filters: appState.relevamiento.filters,
          esc371Filter: appState.relevamiento.esc371Filter,
          meta: appState.relevamiento.meta,
          env: appState.relevamiento.env,
          clauses: appState.relevamiento.clauses,
          closing: appState.relevamiento.closing
        },
        true
      );
    }

    // Recargar estado fresco desde IndexedDB
    appState = await loadFullState();

    const result = await syncAllToGoogle({
      state: appState,
      config: cfg,
      mode: 'full',
      onProgress: ({ percent, message }) => {
        if (progressFill) progressFill.style.width = `${percent}%`;
        if (progressText) progressText.textContent = message;
      }
    });

    appState = await loadFullState();
    renderEquipmentSheet(2);
    renderEquipmentSheet(3);
    renderSummarySheet();
    updateHeaderMetrics();
    await updatePendingIndicator();

    showFeedback(
      'sync-feedback',
      `Sincronización exitosa. Fotos subidas en esta tanda: ${result.uploadedPhotosCount}. Datos actualizados en Google Drive y Sheets.`,
      'success'
    );
  } catch (err) {
    // Recargar estado por si algunas fotos sí alcanzaron a sincronizarse
    appState = await loadFullState();
    await updatePendingIndicator();
    showFeedback('sync-feedback', `Error de sincronización: ${err.message}`, 'error');
  } finally {
    isSyncing = false;
    if (syncBtn) syncBtn.disabled = false;
  }
}

// ==================== EVENT DELEGATION ====================
function bindEvents() {
  // Conectividad en tiempo real
  window.addEventListener('online', () => {
    updateConnectivityIndicator();
    scheduleAutoSync(3000);
  });
  window.addEventListener('offline', () => updateConnectivityIndicator());

  document.getElementById('cfg-auto-sync')?.addEventListener('change', async (ev) => {
    const enabled = Boolean(ev.target.checked);
    const saved = await saveConfig({
      ...(appState.config || {}),
      autoSync: enabled
    });
    appState.config = saved;
    if (enabled) {
      scheduleAutoSync(2000);
      showFeedback('sync-feedback', 'Auto-sincronización en segundo plano activada.', 'success');
    } else {
      if (autoSyncTimer) clearTimeout(autoSyncTimer);
      showFeedback('sync-feedback', 'Auto-sincronización pausada. Usá el botón manual cuando quieras subir.', 'warning');
    }
  });

  // Click delegation global
  document.addEventListener('click', async (ev) => {
    const target = ev.target.closest('button, a');
    if (!target) {
      // Cerrar modales si click en backdrop
      if (ev.target.id === 'add-eq-modal') closeAddEquipmentModal();
      if (ev.target.id === 'photo-lightbox') closeLightbox();
      return;
    }

    if (target.id === 'btn-theme-toggle') {
      toggleTheme();
      return;
    }
    if (target.id === 'btn-style-toggle') {
      toggleVisualStyle();
      return;
    }
    if (target.dataset.prelabelTarget) {
      const tId = target.dataset.prelabelTarget;
      const val = target.dataset.prelabelVal;
      activePhotoLabelByTarget.set(tId, val);
      const bar = target.closest('.photo-prelabel-bar');
      if (bar) {
        bar.querySelectorAll('.prelabel-chip').forEach((chip) => {
          chip.classList.toggle('is-active', chip.dataset.prelabelVal === val);
        });
      }
      return;
    }
    if (target.dataset.voiceTarget) {
      toggleVoiceDictation(target, target.dataset.voiceTarget, target.dataset.voiceKind);
      return;
    }
    if (target.dataset.eqPreset) {
      const eq = getEquipoById(target.dataset.eqPreset);
      if (!eq) return;
      const preset = target.dataset.preset;
      if (preset === 'clear') {
        if (target.dataset.armed !== 'true') {
          target.dataset.armed = 'true';
          target.textContent = 'Confirmar limpieza';
          return;
        }
        eq.presence = '';
        eq.physicalState = '';
        eq.signs = [];
        eq.missing = [];
        eq.funcTest = '';
        eq.serialInfo = '';
        eq.observations = '';
      } else if (preset === 'abandon') {
        eq.presence = 'Presente completo';
        eq.physicalState = 'Malo';
        const s = new Set(eq.signs || []);
        s.add('Óxido superficial');
        s.add('Polvo y telas de araña');
        eq.signs = Array.from(s);
        eq.funcTest = 'Imposible verificar (sin energía/gas)';
      } else if (preset === 'disassembled') {
        eq.presence = 'Presente parcial / desmantelado';
        eq.physicalState = 'Inservible / Chatarra';
        const s = new Set(eq.signs || []);
        s.add('Corrosión profunda / picaduras');
        s.add('Polvo y telas de araña');
        eq.signs = Array.from(s);
        const m = new Set(eq.missing || []);
        m.add('Equipo desarmado / desmantelado');
        eq.missing = Array.from(m);
        eq.funcTest = 'Imposible verificar (desarmado/faltantes)';
      } else if (preset === 'absent') {
        eq.presence = 'No hallado en el local';
        eq.physicalState = '';
        eq.signs = [];
        eq.missing = [];
        eq.funcTest = '';
        const note = 'No hallado en el local durante el recorrido.';
        const cur = (eq.observations || '').trim();
        if (!cur.includes('No hallado en el local')) {
          eq.observations = cur ? `${cur} | ${note}` : note;
        }
      }
      refreshSingleEquipmentCard(eq.id);
      updateHeaderMetrics();
      await persistEquipoNow(eq);
      return;
    }
    if (target.dataset.sheet) {
      goToSheet(Number(target.dataset.sheet));
      return;
    }
    if (target.dataset.navSheet) {
      goToSheet(Number(target.dataset.navSheet));
      return;
    }
    if (target.dataset.openAddModal) {
      openAddEquipmentModal(Number(target.dataset.openAddModal));
      return;
    }
    if (target.dataset.toggleEsc371All) {
      const collapse = target.dataset.toggleEsc371All === 'true';
      if (!appState.relevamiento.collapsedEsc371Sections) appState.relevamiento.collapsedEsc371Sections = {};
      for (const sec of ESC371_SECTIONS) {
        appState.relevamiento.collapsedEsc371Sections[sec.id] = collapse;
        const block = document.getElementById(`esc-sec-block-${sec.id}`);
        if (block) {
          block.classList.toggle('is-collapsed', collapse);
          const btn = block.querySelector('.sector-header');
          if (btn) btn.setAttribute('aria-expanded', collapse ? 'false' : 'true');
        }
      }
      scheduleRelevamientoSave(false);
      return;
    }
    if (target.dataset.toggleEsc371Sec) {
      const sid = target.dataset.toggleEsc371Sec;
      if (!appState.relevamiento.collapsedEsc371Sections) appState.relevamiento.collapsedEsc371Sections = {};
      const collapsed = !appState.relevamiento.collapsedEsc371Sections[sid];
      appState.relevamiento.collapsedEsc371Sections[sid] = collapsed;
      const block = document.getElementById(`esc-sec-block-${sid}`);
      if (block) {
        block.classList.toggle('is-collapsed', collapsed);
        target.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      }
      scheduleRelevamientoSave(false);
      return;
    }
    if (target.dataset.toggleEsc371Card) {
      const it = getEsc371ItemById(target.dataset.toggleEsc371Card);
      if (!it) return;
      it.isOpen = !it.isOpen;
      const card = document.getElementById(`esc-card-${it.id}`);
      if (card) {
        card.classList.toggle('is-open', it.isOpen);
        target.setAttribute('aria-expanded', it.isOpen ? 'true' : 'false');
      }
      await saveEsc371Item(it, false);
      return;
    }
    if (target.dataset.esc371Set) {
      const it = getEsc371ItemById(target.dataset.esc371Set);
      if (!it) return;
      it[target.dataset.field] = target.dataset.val;
      refreshSingleEsc371Card(it.id);
      await persistEsc371ItemNow(it);
      return;
    }
    if (target.dataset.esc371Preset) {
      const it = getEsc371ItemById(target.dataset.esc371Preset);
      if (!it) return;
      const preset = target.dataset.preset;
      if (preset === 'present-bad') {
        it.cotejo = 'Presente';
        it.estadoFisico = 'Malo / Inservible';
      } else if (preset === 'present-reg') {
        it.cotejo = 'Presente';
        it.estadoFisico = 'Regular';
      } else if (preset === 'disassembled') {
        it.cotejo = 'Presente';
        it.estadoFisico = 'Desarmado';
      } else if (preset === 'absent') {
        it.cotejo = 'No encontrado';
        it.estadoFisico = 'Sin relevar';
        const cur = (it.notas || '').trim();
        if (!cur.includes('No hallado')) {
          it.notas = cur ? `${cur} | No hallado en sector.` : 'No hallado en sector.';
        }
      }
      refreshSingleEsc371Card(it.id);
      await persistEsc371ItemNow(it);
      return;
    }
    if (target.dataset.esc371Chip) {
      const it = getEsc371ItemById(target.dataset.esc371Chip);
      if (!it) return;
      const snippet = target.dataset.chip;
      const cur = (it.notas || '').trim();
      it.notas = cur ? `${cur} | ${snippet}.` : `${snippet}.`;
      const ta = document.getElementById(`esc-notas-${it.id}`);
      if (ta) ta.value = it.notas;
      refreshEsc371CardHeaderOnly(it.id);
      updateEsc371Counters();
      await persistEsc371ItemNow(it);
      return;
    }
    if (target.dataset.toggleSectors) {
      const ids = target.dataset.toggleSectors.split(',');
      const collapse = target.dataset.collapse === 'true';
      for (const sid of ids) {
        appState.relevamiento.collapsedSectors[sid] = collapse;
        const block = document.getElementById(`sector-block-${sid}`);
        if (block) {
          block.classList.toggle('is-collapsed', collapse);
          const btn = block.querySelector('.sector-header');
          if (btn) btn.setAttribute('aria-expanded', collapse ? 'false' : 'true');
        }
      }
      scheduleRelevamientoSave(false);
      return;
    }
    if (target.dataset.toggleSector) {
      const sid = target.dataset.toggleSector;
      const collapsed = !appState.relevamiento.collapsedSectors[sid];
      appState.relevamiento.collapsedSectors[sid] = collapsed;
      const block = document.getElementById(`sector-block-${sid}`);
      if (block) {
        block.classList.toggle('is-collapsed', collapsed);
        target.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      }
      scheduleRelevamientoSave(false);
      return;
    }
    if (target.dataset.toggleCard) {
      const eq = getEquipoById(target.dataset.toggleCard);
      if (!eq) return;
      eq.isOpen = !eq.isOpen;
      const card = document.getElementById(`card-${eq.id}`);
      if (card) {
        card.classList.toggle('is-open', eq.isOpen);
        target.setAttribute('aria-expanded', eq.isOpen ? 'true' : 'false');
      }
      await saveEquipo(eq, false);
      return;
    }
    if (target.dataset.eqSet) {
      const eq = getEquipoById(target.dataset.eqSet);
      if (!eq) return;
      eq[target.dataset.field] = target.dataset.val;
      refreshSingleEquipmentCard(eq.id);
      updateHeaderMetrics();
      await persistEquipoNow(eq);
      return;
    }
    if (target.dataset.quickObs) {
      const eq = getEquipoById(target.dataset.quickObs);
      if (!eq) return;
      const snippet = target.dataset.chip;
      const current = (eq.observations || '').trim();
      eq.observations = current ? `${current} | ${snippet}.` : `${snippet}.`;
      const ta = document.getElementById(`obs-${eq.id}`);
      if (ta) ta.value = eq.observations;
      refreshCardHeaderOnly(eq.id);
      updateHeaderMetrics();
      await persistEquipoNow(eq);
      return;
    }
    if (target.dataset.deletePhoto) {
      const photoId = target.dataset.deletePhoto;
      const eqId = target.dataset.eqId;
      await deletePhotoRecord(photoId);
      revokePhotoUrl(photoId);
      if (appState.fotosByEquipo[eqId]) {
        appState.fotosByEquipo[eqId] = appState.fotosByEquipo[eqId].filter((p) => p.id !== photoId);
      }
      if (eqId === INMUEBLE_PHOTO_ID) {
        appState.relevamiento.dirty = true;
        renderInmueblePhotos();
      } else {
        const eq = getEquipoById(eqId);
        if (eq) eq.dirty = true;
        refreshSingleEquipmentCard(eqId);
      }
      updateHeaderMetrics();
      markSavedNow();
      await updatePendingIndicator();
      return;
    }
    if (target.dataset.zoomPhoto) {
      openLightbox(target.dataset.zoomPhoto, target.dataset.zoomCaption);
      return;
    }
    if (target.dataset.deleteEq) {
      const eqId = target.dataset.deleteEq;
      if (target.dataset.armed !== 'true') {
        target.dataset.armed = 'true';
        target.textContent = 'Confirmar: eliminar equipo y sus fotos';
        return;
      }
      const eq = getEquipoById(eqId);
      const fotos = getFotosForEquipo(eqId);
      for (const f of fotos) revokePhotoUrl(f.id);
      await deleteCustomEquipo(eqId);
      appState = await loadFullState();
      renderEquipmentSheet(2);
      renderEquipmentSheet(3);
      updateHeaderMetrics();
      markSavedNow();
      await updatePendingIndicator();
      return;
    }
  });

  // Change delegation
  document.addEventListener('change', async (ev) => {
    const t = ev.target;

    if (t.dataset.env) {
      appState.relevamiento.env[t.dataset.env] = t.value;
      scheduleRelevamientoSave(true);
      return;
    }
    if (t.dataset.envIndicio) {
      const opt = t.dataset.envIndicio;
      const arr = appState.relevamiento.env.indicios || [];
      const idx = arr.indexOf(opt);
      if (t.checked && idx === -1) arr.push(opt);
      if (!t.checked && idx >= 0) arr.splice(idx, 1);
      appState.relevamiento.env.indicios = arr;
      renderEnvIndicios();
      scheduleRelevamientoSave(true);
      return;
    }
    if (t.id === 'filter-s2') {
      appState.relevamiento.filters[2] = t.value;
      renderEquipmentSheet(2);
      scheduleRelevamientoSave(false);
      return;
    }
    if (t.id === 'filter-s3') {
      appState.relevamiento.filters[3] = t.value;
      renderEquipmentSheet(3);
      scheduleRelevamientoSave(false);
      return;
    }
    if (t.id === 'filter-esc371') {
      appState.relevamiento.esc371Filter = t.value;
      renderEsc371Sheet();
      scheduleRelevamientoSave(false);
      return;
    }
    if (t.dataset.eqToggle) {
      const eq = getEquipoById(t.dataset.eqToggle);
      if (!eq) return;
      const field = t.dataset.field;
      const val = t.dataset.val;
      const arr = eq[field] || [];
      const idx = arr.indexOf(val);
      if (t.checked && idx === -1) arr.push(val);
      if (!t.checked && idx >= 0) arr.splice(idx, 1);
      eq[field] = arr;
      refreshSingleEquipmentCard(eq.id);
      updateHeaderMetrics();
      await persistEquipoNow(eq);
      return;
    }
    if (t.dataset.photoInput) {
      await handlePhotoFilesSelected(t.dataset.photoInput, t);
      return;
    }
    if (t.dataset.photoLabel) {
      const photoId = t.dataset.photoLabel;
      const eqId = t.dataset.eqId;
      const updated = await updatePhotoLabel(photoId, t.value);
      if (updated && appState.fotosByEquipo[eqId]) {
        const idx = appState.fotosByEquipo[eqId].findIndex((p) => p.id === photoId);
        if (idx >= 0) appState.fotosByEquipo[eqId][idx] = updated;
      }
      if (eqId === INMUEBLE_PHOTO_ID) {
        renderInmueblePhotos();
      } else {
        refreshSingleEquipmentCard(eqId);
      }
      markSavedNow();
      await updatePendingIndicator();
      return;
    }
    if (t.dataset.clauseToggle) {
      const id = t.dataset.clauseToggle;
      if (!appState.relevamiento.clauses[id]) return;
      appState.relevamiento.clauses[id].included = t.checked;
      scheduleRelevamientoSave(true);
      return;
    }
  });

  // Input delegation (auto-guardado continuo en IndexedDB)
  const obsTimers = new Map();
  document.addEventListener('input', (ev) => {
    const t = ev.target;

    if (t.dataset.meta) {
      appState.relevamiento.meta[t.dataset.meta] = t.value;
      scheduleRelevamientoSave(true);
      return;
    }
    if (t.dataset.env && t.tagName === 'TEXTAREA') {
      appState.relevamiento.env[t.dataset.env] = t.value;
      scheduleRelevamientoSave(true);
      return;
    }
    if (t.dataset.clauseText) {
      const id = t.dataset.clauseText;
      if (!appState.relevamiento.clauses[id]) return;
      appState.relevamiento.clauses[id].text = t.value;
      scheduleRelevamientoSave(true);
      return;
    }
    if (t.dataset.closing) {
      appState.relevamiento.closing[t.dataset.closing] = t.value;
      scheduleRelevamientoSave(true);
      return;
    }
    if (t.dataset.eqName) {
      const eqId = t.dataset.eqName;
      const eq = getEquipoById(eqId);
      if (!eq) return;
      eq.name = t.value;
      const titleEl = document.getElementById(`eqtitle-${eqId}`);
      if (titleEl) titleEl.textContent = eq.name;
      if (obsTimers.has(`name-${eqId}`)) clearTimeout(obsTimers.get(`name-${eqId}`));
      obsTimers.set(
        `name-${eqId}`,
        setTimeout(() => {
          eq.name = eq.name.trim() || `Equipo #${String(eq.num).padStart(2, '0')}`;
          if (titleEl) titleEl.textContent = eq.name;
          persistEquipoNow(eq);
        }, 220)
      );
      return;
    }
    if (t.dataset.eqSerial) {
      const eqId = t.dataset.eqSerial;
      const eq = getEquipoById(eqId);
      if (!eq) return;
      eq.serialInfo = t.value;
      refreshCardHeaderOnly(eqId);
      if (obsTimers.has(`ser-${eqId}`)) clearTimeout(obsTimers.get(`ser-${eqId}`));
      obsTimers.set(
        `ser-${eqId}`,
        setTimeout(() => persistEquipoNow(eq), 220)
      );
      return;
    }
    if (t.dataset.eqObs) {
      const eqId = t.dataset.eqObs;
      const eq = getEquipoById(eqId);
      if (!eq) return;
      eq.observations = t.value;
      refreshCardHeaderOnly(eqId);
      updateHeaderMetrics();
      if (obsTimers.has(eqId)) clearTimeout(obsTimers.get(eqId));
      obsTimers.set(
        eqId,
        setTimeout(() => persistEquipoNow(eq), 220)
      );
      return;
    }
    if (t.id === 'esc371-search') {
      esc371SearchQuery = t.value || '';
      if (obsTimers.has('esc-search')) clearTimeout(obsTimers.get('esc-search'));
      obsTimers.set(
        'esc-search',
        setTimeout(() => renderEsc371Sheet(), 140)
      );
      return;
    }
    if (t.dataset.esc371Qty) {
      const itemId = t.dataset.esc371Qty;
      const it = getEsc371ItemById(itemId);
      if (!it) return;
      it.qty = t.value;
      refreshEsc371CardHeaderOnly(itemId);
      if (obsTimers.has(`eqty-${itemId}`)) clearTimeout(obsTimers.get(`eqty-${itemId}`));
      obsTimers.set(`eqty-${itemId}`, setTimeout(() => persistEsc371ItemNow(it), 220));
      return;
    }
    if (t.dataset.esc371Brand) {
      const itemId = t.dataset.esc371Brand;
      const it = getEsc371ItemById(itemId);
      if (!it) return;
      it.brandModel = t.value;
      refreshEsc371CardHeaderOnly(itemId);
      if (obsTimers.has(`ebrand-${itemId}`)) clearTimeout(obsTimers.get(`ebrand-${itemId}`));
      obsTimers.set(`ebrand-${itemId}`, setTimeout(() => persistEsc371ItemNow(it), 220));
      return;
    }
    if (t.dataset.esc371Notas) {
      const itemId = t.dataset.esc371Notas;
      const it = getEsc371ItemById(itemId);
      if (!it) return;
      it.notas = t.value;
      refreshEsc371CardHeaderOnly(itemId);
      updateEsc371Counters();
      if (obsTimers.has(`enotas-${itemId}`)) clearTimeout(obsTimers.get(`enotas-${itemId}`));
      obsTimers.set(`enotas-${itemId}`, setTimeout(() => persistEsc371ItemNow(it), 220));
      return;
    }
    if (t.dataset.eqPhotoref) {
      const eqId = t.dataset.eqPhotoref;
      const eq = getEquipoById(eqId);
      if (!eq) return;
      eq.photoRef = t.value;
      if (obsTimers.has(`ref-${eqId}`)) clearTimeout(obsTimers.get(`ref-${eqId}`));
      obsTimers.set(
        `ref-${eqId}`,
        setTimeout(() => persistEquipoNow(eq), 220)
      );
      return;
    }
  });

  // Botones fijos de modales
  document.getElementById('btn-close-add-modal')?.addEventListener('click', closeAddEquipmentModal);
  document.getElementById('btn-cancel-add-modal')?.addEventListener('click', closeAddEquipmentModal);
  document.getElementById('btn-close-lightbox')?.addEventListener('click', closeLightbox);

  document.getElementById('add-eq-form')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const name = (document.getElementById('new-eq-name')?.value || '').trim();
    const sector = document.getElementById('new-eq-sector')?.value || 'ADICIONAL';
    const antecedent = (document.getElementById('new-eq-antecedent')?.value || '').trim();
    if (!name) return;

    const nuevo = await addCustomEquipo({
      relevamientoId: appState.relevamiento.id,
      name,
      sector,
      antecedent
    });
    appState = await loadFullState();
    appState.relevamiento.collapsedSectors[sector] = false;
    await saveRelevamiento({ collapsedSectors: appState.relevamiento.collapsedSectors }, false);

    const targetSheet = ['A', 'B', 'C'].includes(sector) ? 2 : 3;
    renderEquipmentSheet(2);
    renderEquipmentSheet(3);
    updateHeaderMetrics();
    await updatePendingIndicator();
    markSavedNow();
    closeAddEquipmentModal();
    goToSheet(targetSheet, true);
    setTimeout(() => {
      document.getElementById(`card-${nuevo.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  });

  // Botones de Hoja 5: Sync & Config
  document.getElementById('btn-save-config')?.addEventListener('click', async () => {
    const saved = await readAndSaveGasConfig();
    hydrateSyncConfig({ autoToggle: true });
    if (saved.gasUrl && saved.authToken) {
      showFeedback('sync-feedback', 'Configuración guardada y ocultada. Ya podés sincronizar.', 'success');
    } else {
      showFeedback('sync-feedback', 'Configuración guardada. Completá URL y Token para habilitar la sincronización.', 'warning');
    }
  });

  document.getElementById('btn-copy-setup-link')?.addEventListener('click', async () => {
    const cfg = await readAndSaveGasConfig();
    hydrateSyncConfig({ autoToggle: false });
    if (!cfg.gasUrl || !cfg.gasUrl.startsWith('https://') || !cfg.authToken) {
      showFeedback(
        'sync-feedback',
        'Completá primero la URL (/exec) y el Token antes de generar el enlace de configuración.',
        'warning'
      );
      return;
    }
    const payload = JSON.stringify({ u: cfg.gasUrl, t: cfg.authToken, b: cfg.batchSize || 2 });
    const encoded = encodeURIComponent(btoa(unescape(encodeURIComponent(payload))));
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const setupUrl = `${baseUrl}#setup=${encoded}`;
    try {
      await navigator.clipboard.writeText(setupUrl);
      showFeedback(
        'sync-feedback',
        'Enlace copiado. Envialo a tu celular (por ej. WhatsApp a vos mismo) y abrilo una sola vez: cargará y ocultará la configuración automáticamente.',
        'success'
      );
    } catch (_err) {
      showFeedback(
        'sync-feedback',
        'No se pudo copiar automáticamente al portapapeles. Revisá los permisos del navegador.',
        'warning'
      );
    }
  });

  document.getElementById('btn-test-gas')?.addEventListener('click', async () => {
    try {
      const cfg = await readAndSaveGasConfig();
      if (!navigator.onLine) {
        showFeedback('sync-feedback', 'Sin conexión a internet para probar el servidor GAS.', 'warning');
        return;
      }
      const res = await testGasConnection(cfg.gasUrl, cfg.authToken);
      showFeedback(
        'sync-feedback',
        `Conexión verificada correctamente con Google Apps Script (${res.service || 'OK'}).`,
        'success'
      );
    } catch (err) {
      showFeedback('sync-feedback', `Fallo de prueba: ${err.message}`, 'error');
    }
  });

  document.getElementById('btn-sync-google')?.addEventListener('click', handleSyncClick);

  // Botones de Hoja 5: Exportaciones locales offline
  const dateTag = () => (appState.relevamiento.meta && appState.relevamiento.meta.fecha) || '2026-12-29';

  document.getElementById('btn-export-txt')?.addEventListener('click', () => {
    downloadBlobFile(
      generateFullReportText(appState),
      `Relevamiento_Pericial_SanLuis259_${dateTag()}.txt`,
      'text/plain;charset=utf-8'
    );
    showFeedback('export-feedback', 'Informe técnico (.TXT) descargado localmente.', 'success');
  });

  document.getElementById('btn-export-html')?.addEventListener('click', () => {
    downloadBlobFile(
      generatePrintableHtmlReport(appState),
      `Reporte_Imprimible_SanLuis259_${dateTag()}.html`,
      'text/html;charset=utf-8'
    );
    showFeedback('export-feedback', 'Informe HTML imprimible descargado. Ábralo e imprima como PDF si lo necesita.', 'success');
  });

  document.getElementById('btn-export-photo-annex')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    const stats = computeStats(appState.equipos, appState.fotosByEquipo);
    if (stats.totalFotos === 0) {
      showFeedback('export-feedback', 'Todavía no hay fotografías cargadas para armar el Anexo Fotográfico.', 'warning');
      return;
    }
    btn.disabled = true;
    const origText = btn.textContent;
    btn.textContent = 'Generando Anexo Fotográfico…';
    try {
      const html = await generatePhotoAnnexHtml(appState);
      downloadBlobFile(
        html,
        `Anexo_Fotografico_SanLuis259_${dateTag()}.html`,
        'text/html;charset=utf-8'
      );
      showFeedback(
        'export-feedback',
        `Anexo Fotográfico (.HTML) descargado con ${stats.totalFotos} foto(s) embebida(s). Ábralo y toque "Imprimir / Guardar como PDF".`,
        'success'
      );
    } catch (err) {
      showFeedback('export-feedback', `No se pudo generar el anexo: ${err.message}`, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = origText;
    }
  });

  document.getElementById('btn-export-csv')?.addEventListener('click', () => {
    downloadBlobFile(
      `\uFEFF${generateCsvReport(appState)}`,
      `Inventario_Equipos_SanLuis259_${dateTag()}.csv`,
      'text/csv;charset=utf-8'
    );
    showFeedback('export-feedback', 'Planilla comparativa (.CSV con UTF-8) descargada localmente.', 'success');
  });

  document.getElementById('btn-export-json')?.addEventListener('click', () => {
    downloadBlobFile(
      generateJsonBackup(appState),
      `Respaldo_Relevamiento_SanLuis259_${dateTag()}.json`,
      'application/json;charset=utf-8'
    );
    showFeedback('export-feedback', 'Respaldo completo (.JSON) descargado localmente.', 'success');
  });

  document.getElementById('btn-copy-txt')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(generateFullReportText(appState));
      showFeedback('export-feedback', 'Texto completo del informe copiado al portapapeles.', 'success');
    } catch (_err) {
      showFeedback('export-feedback', 'No se pudo copiar automáticamente; utilice la descarga .TXT.', 'warning');
    }
  });

  // Botones de exportación del Inventario Completo Escritura N.° 371/2021 (Hoja 6)
  document.getElementById('btn-copy-esc371-txt')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(generateEsc371ReportText(appState));
      showFeedback('esc371-export-feedback', 'Informe completo de Escritura N.° 371/2021 copiado al portapapeles.', 'success');
    } catch (_err) {
      showFeedback('esc371-export-feedback', 'No se pudo copiar automáticamente; usá la descarga .TXT.', 'warning');
    }
  });

  document.getElementById('btn-export-esc371-txt')?.addEventListener('click', () => {
    downloadBlobFile(
      generateEsc371ReportText(appState),
      `Inventario_Esc371_SanLuis259_${dateTag()}.txt`,
      'text/plain;charset=utf-8'
    );
    showFeedback('esc371-export-feedback', 'Informe Escritura N.° 371/2021 (.TXT) descargado localmente.', 'success');
  });

  document.getElementById('btn-export-esc371-csv')?.addEventListener('click', () => {
    downloadBlobFile(
      `\uFEFF${generateEsc371Csv(appState)}`,
      `Planilla_Esc371_150_Items_SanLuis259_${dateTag()}.csv`,
      'text/csv;charset=utf-8'
    );
    showFeedback('esc371-export-feedback', 'Planilla Escritura N.° 371/2021 (.CSV para Excel) descargada localmente.', 'success');
  });

  document.getElementById('btn-export-esc371-html')?.addEventListener('click', () => {
    downloadBlobFile(
      generateEsc371PrintableHtml(appState),
      `Reporte_PDF_Esc371_SanLuis259_${dateTag()}.html`,
      'text/html;charset=utf-8'
    );
    showFeedback('esc371-export-feedback', 'Reporte Escritura N.° 371/2021 (.HTML) descargado. Abrilo y tocá "Imprimir / Guardar como PDF".', 'success');
  });

  document.getElementById('btn-reset-all')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    if (btn.dataset.armed !== 'true') {
      btn.dataset.armed = 'true';
      btn.textContent = 'Confirmar: borrar todo el relevamiento';
      return;
    }
    btn.dataset.armed = 'false';
    btn.textContent = 'Reiniciar relevamiento';
    clearAllPhotoUrls();
    appState = await resetRelevamientoData();
    renderAll();
    markSavedNow();
    await updatePendingIndicator();
    showFeedback('export-feedback', 'Planilla restablecida a valores iniciales.', 'success');
    goToSheet(1, true);
  });

  // Atajo Escape para cerrar modales
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      closeAddEquipmentModal();
      closeLightbox();
    }
  });
}

function renderAll() {
  hydrateSheet1();
  renderEquipmentSheet(2);
  renderEquipmentSheet(3);
  renderSheet4();
  renderEsc371Sheet();
  updateHeaderMetrics();
  goToSheet(appState.relevamiento.activeSheet || 1, true);
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('./sw.js', { scope: './' })
        .catch((err) => console.warn('No se pudo registrar el Service Worker:', err));
    });
  }
}

async function applySetupFromUrlHash() {
  const hash = window.location.hash || '';
  if (!hash.startsWith('#setup=')) return false;
  try {
    const encoded = hash.slice('#setup='.length);
    const decoded = decodeURIComponent(escape(atob(decodeURIComponent(encoded))));
    const data = JSON.parse(decoded);
    if (data && typeof data.u === 'string' && data.u.startsWith('https://') && data.t) {
      await saveConfig({
        gasUrl: data.u,
        authToken: data.t,
        batchSize: Number(data.b) || 2
      });
      pendingSetupNotice = 'Configuración transferida y guardada en este dispositivo automáticamente.';
      return true;
    }
  } catch (err) {
    console.warn('No se pudo leer el enlace de configuración:', err);
  } finally {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  }
  return false;
}

async function initApp() {
  try {
    const savedTheme = localStorage.getItem('peritaje-theme');
    applyTheme(savedTheme === 'dark' ? 'dark' : 'light');
    const savedStyle = localStorage.getItem('peritaje-style');
    applyVisualStyle(savedStyle === 'modern' ? 'modern' : 'classic');
  } catch (_e) {
    applyTheme('light');
    applyVisualStyle('classic');
  }
  updateConnectivityIndicator();
  try {
    await initDatabase();
    const appliedSetup = await applySetupFromUrlHash();
    appState = await loadFullState();
    if (appliedSetup) {
      appState.relevamiento.activeSheet = 6;
    }
    renderAll();
    markSavedNow();
    if (appliedSetup) {
      setSaveStatus('CONEXIÓN CONFIGURADA ✓', 'saved');
    }
    await updatePendingIndicator();
  } catch (err) {
    setSaveStatus('ERROR INDEXEDDB', 'error');
    console.error('Error inicializando IndexedDB:', err);
  }
  bindEvents();
  registerServiceWorker();
  if (!autoSyncInterval) {
    autoSyncInterval = setInterval(() => {
      runAutoSyncIfReady();
    }, 90000);
  }
  scheduleAutoSync(12000);
}

initApp();
