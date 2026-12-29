import Dexie from 'dexie';
import {
  EQUIPMENT_CATALOG,
  DEFAULT_META,
  DEFAULT_ENV,
  DEFAULT_CLOSING,
  buildDefaultClausesMap
} from '../data/catalog.js';
import { ESC371_CATALOG, ESC371_SECTIONS } from '../data/esc371Catalog.js';

export const db = new Dexie('PeritajeSanLuis259DB');

db.version(1).stores({
  relevamientos: 'id',
  equipos: 'id, relevamientoId, sector, isAdditional, dirty',
  fotos: 'id, relevamientoId, equipoId, syncStatus, capturedAt',
  config: 'key'
});

db.version(2).stores({
  relevamientos: 'id',
  equipos: 'id, relevamientoId, sector, isAdditional, dirty',
  fotos: 'id, relevamientoId, equipoId, syncStatus, capturedAt',
  config: 'key',
  esc371Items: 'id, relevamientoId, sectionId, cotejo, estadoFisico, dirty'
});

function generateRelId() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `REL-${y}${m}${day}-${rand}`;
}

function buildDefaultCollapsedEsc371() {
  const map = {};
  for (const s of ESC371_SECTIONS) {
    map[s.id] = s.num !== 1;
  }
  return map;
}

function buildDefaultRelevamiento(id = generateRelId()) {
  const now = new Date().toISOString();
  return {
    id,
    createdAt: now,
    updatedAt: now,
    activeSheet: 1,
    collapsedSectors: { A: false, B: true, C: true, D: false, E: true, F: true, ADICIONAL: false },
    collapsedEsc371Sections: buildDefaultCollapsedEsc371(),
    filters: { 2: 'all', 3: 'all' },
    esc371Filter: 'all',
    meta: { ...DEFAULT_META },
    env: { ...DEFAULT_ENV, indicios: [] },
    clauses: buildDefaultClausesMap(),
    closing: { ...DEFAULT_CLOSING },
    driveFolderId: '',
    driveFolderUrl: '',
    driveReportFileId: '',
    driveReportUrl: '',
    spreadsheetUrl: '',
    syncStatus: 'local', // 'local' | 'pending' | 'synced' | 'error'
    lastSyncedAt: null,
    dirty: false
  };
}

function buildBaseEquipos(relevamientoId) {
  const now = new Date().toISOString();
  return EQUIPMENT_CATALOG.map((item, idx) => ({
    id: item.id,
    relevamientoId,
    num: item.num,
    sector: item.sector,
    name: item.name,
    antecedent: item.antecedent,
    detail: item.detail,
    isAdditional: false,
    presence: '',
    physicalState: '',
    signs: [],
    missing: [],
    funcTest: '',
    serialInfo: '',
    photoRef: '',
    observations: '',
    isOpen: idx === 0,
    dirty: false,
    updatedAt: now
  }));
}

function buildBaseEsc371Items(relevamientoId) {
  const now = new Date().toISOString();
  return ESC371_CATALOG.map((item) => ({
    id: item.id,
    relevamientoId,
    num: item.num,
    sectionId: item.sectionId,
    section: item.section,
    subsector: item.subsector || '',
    qty: item.qty || '',
    description: item.description || '',
    brandModel: item.brandModel || '',
    preObservation: item.preObservation || '',
    cotejo: 'Pendiente',
    estadoFisico: 'Sin relevar',
    notas: '',
    isOpen: false,
    dirty: false,
    updatedAt: now
  }));
}

export async function initDatabase() {
  const existing = await db.relevamientos.toArray();
  let rel;
  if (existing.length === 0) {
    rel = buildDefaultRelevamiento();
    await db.relevamientos.put(rel);
  } else {
    rel = existing[0];
    if (!rel.collapsedSectors) {
      rel.collapsedSectors = { A: false, B: true, C: true, D: false, E: true, F: true, ADICIONAL: false };
    } else if (typeof rel.collapsedSectors.ADICIONAL === 'undefined') {
      rel.collapsedSectors.ADICIONAL = false;
    }
    if (!rel.collapsedEsc371Sections) {
      rel.collapsedEsc371Sections = buildDefaultCollapsedEsc371();
    }
    if (!rel.esc371Filter) {
      rel.esc371Filter = 'all';
    }
    await db.relevamientos.put(rel);
  }

  const eqCount = await db.equipos.where('relevamientoId').equals(rel.id).count();
  if (eqCount === 0) {
    await db.equipos.bulkPut(buildBaseEquipos(rel.id));
  } else {
    // Asegurar que los 26 ítems base siempre existan si falta alguno
    const existingIds = new Set(
      (await db.equipos.where('relevamientoId').equals(rel.id).toArray()).map((e) => e.id)
    );
    const missing = buildBaseEquipos(rel.id).filter((e) => !existingIds.has(e.id));
    if (missing.length > 0) {
      await db.equipos.bulkPut(missing);
    }
  }

  const escCount = await db.esc371Items.where('relevamientoId').equals(rel.id).count();
  if (escCount === 0) {
    await db.esc371Items.bulkPut(buildBaseEsc371Items(rel.id));
  } else {
    const existingEscIds = new Set(
      (await db.esc371Items.where('relevamientoId').equals(rel.id).toArray()).map((e) => e.id)
    );
    const missingEsc = buildBaseEsc371Items(rel.id).filter((e) => !existingEscIds.has(e.id));
    if (missingEsc.length > 0) {
      await db.esc371Items.bulkPut(missingEsc);
    }
  }

  const cfg = await db.config.get('gas');
  if (!cfg) {
    await db.config.put({
      key: 'gas',
      gasUrl: '',
      authToken: '',
      batchSize: 2,
      autoSync: true
    });
  } else if (typeof cfg.autoSync === 'undefined') {
    cfg.autoSync = true;
    await db.config.put(cfg);
  }

  return rel;
}

export async function loadFullState() {
  const relevamientos = await db.relevamientos.toArray();
  const relevamiento = relevamientos[0] || (await initDatabase());
  const equipos = await db.equipos.where('relevamientoId').equals(relevamiento.id).toArray();
  equipos.sort((a, b) => (a.num || 0) - (b.num || 0));

  const fotos = await db.fotos.where('relevamientoId').equals(relevamiento.id).toArray();
  fotos.sort((a, b) => (a.capturedAt || '').localeCompare(b.capturedAt || ''));

  const fotosByEquipo = {};
  for (const f of fotos) {
    if (!fotosByEquipo[f.equipoId]) fotosByEquipo[f.equipoId] = [];
    fotosByEquipo[f.equipoId].push(f);
  }

  const config = (await db.config.get('gas')) || {
    key: 'gas',
    gasUrl: '',
    authToken: '',
    batchSize: 2,
    autoSync: true
  };
  if (typeof config.autoSync === 'undefined') config.autoSync = true;

  const esc371Items = await db.esc371Items.where('relevamientoId').equals(relevamiento.id).toArray();
  esc371Items.sort((a, b) => (a.num || 0) - (b.num || 0));

  return { relevamiento, equipos, esc371Items, fotosByEquipo, config };
}

export async function saveRelevamiento(partial, markDirty = true) {
  const relevamientos = await db.relevamientos.toArray();
  const current = relevamientos[0];
  if (!current) return null;
  const updated = {
    ...current,
    ...partial,
    updatedAt: new Date().toISOString()
  };
  if (markDirty) {
    updated.dirty = true;
    updated.syncStatus = 'pending';
  }
  await db.relevamientos.put(updated);
  return updated;
}

export async function saveEquipo(equipoObj, markDirty = true) {
  const updated = {
    ...equipoObj,
    updatedAt: new Date().toISOString()
  };
  if (markDirty) {
    updated.dirty = true;
  }
  await db.equipos.put(updated);
  return updated;
}

export async function addCustomEquipo({ relevamientoId, name, sector, antecedent, detail }) {
  const existing = await db.equipos.where('relevamientoId').equals(relevamientoId).toArray();
  const maxNum = existing.reduce((max, item) => Math.max(max, Number(item.num) || 0), 26);
  const id = `eq-add-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
  const now = new Date().toISOString();
  const nuevo = {
    id,
    relevamientoId,
    num: maxNum + 1,
    sector: sector || 'ADICIONAL',
    name: name.trim(),
    antecedent: (antecedent || '').trim() || 'Equipo adicional incorporado en campo (no enlistado en inventario base)',
    detail: (detail || '').trim() || 'Relevar placa de identificación, marca/modelo, estado físico, signos de abandono, faltantes y registro fotográfico.',
    isAdditional: true,
    presence: 'Presente completo',
    physicalState: '',
    signs: [],
    missing: [],
    funcTest: '',
    serialInfo: '',
    photoRef: '',
    observations: '',
    isOpen: true,
    dirty: true,
    updatedAt: now
  };
  await db.equipos.put(nuevo);
  await saveRelevamiento({ dirty: true }, true);
  return nuevo;
}

export async function deleteCustomEquipo(eqId) {
  const item = await db.equipos.get(eqId);
  if (!item || !item.isAdditional) {
    throw new Error('Solo se pueden eliminar equipos adicionales creados por el usuario.');
  }
  await db.transaction('rw', db.equipos, db.fotos, db.relevamientos, async () => {
    await db.fotos.where('equipoId').equals(eqId).delete();
    await db.equipos.delete(eqId);
    const rels = await db.relevamientos.toArray();
    if (rels[0]) {
      rels[0].dirty = true;
      rels[0].syncStatus = 'pending';
      rels[0].updatedAt = new Date().toISOString();
      await db.relevamientos.put(rels[0]);
    }
  });
}

export async function addPhotoRecord(photoObj) {
  const record = {
    syncStatus: 'pending',
    driveFileId: '',
    driveUrl: '',
    syncError: '',
    ...photoObj
  };
  await db.fotos.put(record);
  if (record.equipoId === 'INMUEBLE') {
    const rels = await db.relevamientos.toArray();
    if (rels[0]) {
      rels[0].dirty = true;
      rels[0].syncStatus = 'pending';
      rels[0].updatedAt = new Date().toISOString();
      await db.relevamientos.put(rels[0]);
    }
  } else {
    const eq = await db.equipos.get(record.equipoId);
    if (eq) {
      eq.dirty = true;
      eq.updatedAt = new Date().toISOString();
      await db.equipos.put(eq);
    }
  }
  return record;
}

export async function updatePhotoLabel(photoId, label) {
  const p = await db.fotos.get(photoId);
  if (!p) return null;
  p.label = label;
  // Si ya estaba sincronizada y cambia la etiqueta, marcamos pendiente para actualizar metadatos
  if (p.syncStatus === 'synced') {
    p.syncStatus = 'pending';
  }
  await db.fotos.put(p);
  return p;
}

export async function deletePhotoRecord(photoId) {
  const p = await db.fotos.get(photoId);
  if (!p) return;
  await db.fotos.delete(photoId);
  if (p.equipoId === 'INMUEBLE') {
    const rels = await db.relevamientos.toArray();
    if (rels[0]) {
      rels[0].dirty = true;
      rels[0].syncStatus = 'pending';
      rels[0].updatedAt = new Date().toISOString();
      await db.relevamientos.put(rels[0]);
    }
  } else {
    const eq = await db.equipos.get(p.equipoId);
    if (eq) {
      eq.dirty = true;
      eq.updatedAt = new Date().toISOString();
      await db.equipos.put(eq);
    }
  }
}

export async function markPhotosSynced(results) {
  await db.transaction('rw', db.fotos, async () => {
    for (const r of results) {
      const p = await db.fotos.get(r.id);
      if (!p) continue;
      if (r.ok) {
        p.syncStatus = 'synced';
        p.driveFileId = r.driveFileId || p.driveFileId;
        p.driveUrl = r.driveUrl || p.driveUrl;
        p.syncError = '';
      } else {
        p.syncStatus = 'error';
        p.syncError = r.error || 'Error desconocido al subir foto';
      }
      await db.fotos.put(p);
    }
  });
}

export async function saveEsc371Item(itemObj, markDirty = true) {
  const updated = {
    ...itemObj,
    updatedAt: new Date().toISOString()
  };
  if (markDirty) {
    updated.dirty = true;
  }
  await db.esc371Items.put(updated);
  if (markDirty) {
    const rels = await db.relevamientos.toArray();
    if (rels[0]) {
      rels[0].dirty = true;
      rels[0].syncStatus = 'pending';
      rels[0].updatedAt = updated.updatedAt;
      await db.relevamientos.put(rels[0]);
    }
  }
  return updated;
}

export async function markRelevamientoSynced(metaUpdates = {}) {
  const now = new Date().toISOString();
  await db.transaction('rw', db.relevamientos, db.equipos, db.esc371Items, async () => {
    const rels = await db.relevamientos.toArray();
    if (rels[0]) {
      const updated = {
        ...rels[0],
        ...metaUpdates,
        dirty: false,
        syncStatus: 'synced',
        lastSyncedAt: now,
        updatedAt: now
      };
      await db.relevamientos.put(updated);
    }
    const allEq = await db.equipos.toArray();
    for (const eq of allEq) {
      if (eq.dirty) {
        eq.dirty = false;
        await db.equipos.put(eq);
      }
    }
    const allEsc = await db.esc371Items.toArray();
    for (const it of allEsc) {
      if (it.dirty) {
        it.dirty = false;
        await db.esc371Items.put(it);
      }
    }
  });
}

export async function countPendingSync() {
  const rels = await db.relevamientos.toArray();
  const rel = rels[0];
  if (!rel) {
    return { total: 0, relevamientoDirty: 0, equiposDirty: 0, fotosPending: 0 };
  }
  const relevamientoDirty = rel.dirty ? 1 : 0;
  const equipos = await db.equipos.where('relevamientoId').equals(rel.id).toArray();
  const equiposDirty = equipos.filter((e) => e.dirty).length;
  const fotos = await db.fotos.where('relevamientoId').equals(rel.id).toArray();
  const fotosPending = fotos.filter((f) => f.syncStatus !== 'synced').length;
  return {
    total: relevamientoDirty + equiposDirty + fotosPending,
    relevamientoDirty,
    equiposDirty,
    fotosPending
  };
}

export async function getConfig() {
  const cfg = (await db.config.get('gas')) || {
    key: 'gas',
    gasUrl: '',
    authToken: '',
    batchSize: 2,
    autoSync: true
  };
  if (typeof cfg.autoSync === 'undefined') cfg.autoSync = true;
  return cfg;
}

export async function saveConfig(cfg) {
  const record = {
    key: 'gas',
    gasUrl: (cfg.gasUrl || '').trim(),
    authToken: (cfg.authToken || '').trim(),
    batchSize: Math.max(1, Math.min(5, Number(cfg.batchSize) || 2)),
    autoSync: cfg.autoSync !== false
  };
  await db.config.put(record);
  return record;
}

export async function resetRelevamientoData() {
  await db.transaction('rw', db.relevamientos, db.equipos, db.esc371Items, db.fotos, async () => {
    await db.relevamientos.clear();
    await db.equipos.clear();
    await db.esc371Items.clear();
    await db.fotos.clear();
    const freshRel = buildDefaultRelevamiento();
    await db.relevamientos.put(freshRel);
    await db.equipos.bulkPut(buildBaseEquipos(freshRel.id));
    await db.esc371Items.bulkPut(buildBaseEsc371Items(freshRel.id));
  });
  return loadFullState();
}
