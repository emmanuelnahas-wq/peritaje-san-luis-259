import { INMUEBLE_PHOTO_ID } from '../data/catalog.js';
import { blobToBase64, stringToBase64 } from '../utils/imageCompressor.js';
import {
  formatCondicionesGenerales,
  formatClausulasText,
  formatNotasCierreText,
  generatePrintableHtmlReport,
  generateJsonBackup
} from '../utils/reportGenerator.js';
import { markPhotosSynced, markRelevamientoSynced } from '../db/database.js';

/**
 * Envío CORS-safe hacia Google Apps Script Web App.
 * Content-Type: text/plain;charset=utf-8 evita el preflight OPTIONS.
 */
export async function callGasApi(gasUrl, payload) {
  if (!gasUrl || !gasUrl.startsWith('https://')) {
    throw new Error('La URL del Web App de Google Apps Script no es válida (debe empezar con https://).');
  }

  let response;
  try {
    response = await fetch(gasUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      redirect: 'follow',
      body: JSON.stringify(payload)
    });
  } catch (_networkErr) {
    throw new Error(
      'No se pudo contactar al servidor de Google Apps Script. Verifique la conexión a internet, la URL del Web App y que esté implementado con acceso "Cualquier persona".'
    );
  }

  const rawText = await response.text();
  let json;
  try {
    json = JSON.parse(rawText);
  } catch (_parseErr) {
    throw new Error(
      `Respuesta inesperada del servidor GAS (HTTP ${response.status}). Verifique que la URL sea la del Web App (/exec) y que el acceso sea "Cualquier persona".`
    );
  }

  if (!response.ok || !json.ok) {
    throw new Error(json.error || `Error en el backend GAS (HTTP ${response.status}).`);
  }
  return json;
}

export async function testGasConnection(gasUrl, authToken) {
  return callGasApi(gasUrl, {
    action: 'ping',
    token: authToken
  });
}

function buildDrivePhotoFilename(eq, photo) {
  const safeLabel = String(photo.label || 'General')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_');
  const code = String(photo.code || 'F').replace(/[^a-zA-Z0-9._-]+/g, '');
  if (!eq && photo.equipoId === INMUEBLE_PHOTO_ID) {
    return `SL259_INMUEBLE_${code}_${safeLabel}.jpg`;
  }
  const eqNum = String(eq ? eq.num : 0).padStart(2, '0');
  return `SL259_EQ${eqNum}_${code}_${safeLabel}.jpg`;
}

export async function syncAllToGoogle({ state, config, onProgress = () => {}, mode = 'full' }) {
  if (!navigator.onLine) {
    throw new Error('Dispositivo sin conexión (Offline). Los datos permanecen guardados localmente en IndexedDB.');
  }
  if (!config || !config.gasUrl) {
    throw new Error('Configure primero la URL del Web App de Google Apps Script.');
  }
  if (!config.authToken) {
    throw new Error('Configure el token compartido de seguridad antes de sincronizar.');
  }

  const { relevamiento, equipos, fotosByEquipo } = state;
  const pendingPhotos = [];
  const eqById = {};
  const inmList = fotosByEquipo[INMUEBLE_PHOTO_ID] || [];
  for (const f of inmList) {
    if (f.syncStatus !== 'synced') {
      pendingPhotos.push(f);
    }
  }
  for (const eq of equipos) {
    eqById[eq.id] = eq;
    const list = fotosByEquipo[eq.id] || [];
    for (const f of list) {
      if (f.syncStatus !== 'synced') {
        pendingPhotos.push(f);
      }
    }
  }

  const batchSize = Math.max(1, Math.min(4, Number(config.batchSize) || 2));
  const totalBatches = Math.ceil(pendingPhotos.length / batchSize);
  const totalSteps = (mode === 'auto' ? 1 : 2) + totalBatches;
  let currentStep = 0;

  // Paso 1: Sincronizar cabecera del relevamiento y tabla de equipos
  currentStep++;
  onProgress({
    step: currentStep,
    totalSteps,
    percent: Math.round((currentStep / totalSteps) * 100),
    message: 'Enviando datos del relevamiento y tabla de equipos a Google Sheets…'
  });

  const relPayload = {
    id_relevamiento: relevamiento.id,
    fecha_hora: `${(relevamiento.meta && relevamiento.meta.fecha) || ''} ${(relevamiento.meta && relevamiento.meta.horaInicio) || ''}`.trim(),
    expediente: (relevamiento.meta && relevamiento.meta.expediente) || '',
    consultor: (relevamiento.meta && relevamiento.meta.consultor) || '',
    perito_oficial: (relevamiento.meta && relevamiento.meta.peritoOficial) || '',
    condiciones_generales: formatCondicionesGenerales(relevamiento.env),
    clausulas: formatClausulasText(relevamiento.clauses),
    notas_cierre: formatNotasCierreText(relevamiento.closing),
    fecha_carpeta: (relevamiento.meta && relevamiento.meta.fecha) || new Date().toISOString().slice(0, 10)
  };

  const equiposPayload = equipos.map((eq) => ({
    id_relevamiento: relevamiento.id,
    id_equipo: eq.id,
    sector: eq.sector,
    nombre_equipo: eq.name,
    es_adicional: eq.isAdditional ? 'SI' : 'NO',
    estado_fisico: eq.physicalState || eq.presence || '',
    signos_abandono: (eq.signs || []).join('; '),
    faltantes: (eq.missing || []).join('; '),
    prueba_funcionamiento: eq.funcTest || '',
    observaciones: [
      eq.serialInfo ? `Serie/Placa: ${eq.serialInfo}` : '',
      eq.presence ? `Presencia: ${eq.presence}` : '',
      eq.observations || ''
    ]
      .filter(Boolean)
      .join(' | '),
    cantidad_fotos: (fotosByEquipo[eq.id] || []).length
  }));

  const step1Res = await callGasApi(config.gasUrl, {
    action: 'sync_relevamiento',
    token: config.authToken,
    relevamiento: relPayload,
    equipos: equiposPayload
  });

  const folderId = step1Res.folderId || relevamiento.driveFolderId || '';
  const folderUrl = step1Res.folderUrl || relevamiento.driveFolderUrl || '';
  const spreadsheetUrl = step1Res.spreadsheetUrl || relevamiento.spreadsheetUrl || '';

  // Paso 2: Subir fotografías pendientes en lotes pequeños
  let uploadedPhotosCount = 0;
  for (let i = 0; i < pendingPhotos.length; i += batchSize) {
    currentStep++;
    const batch = pendingPhotos.slice(i, i + batchSize);
    onProgress({
      step: currentStep,
      totalSteps,
      percent: Math.round((currentStep / totalSteps) * 100),
      message: `Subiendo fotografías a Google Drive (${Math.min(i + batch.length, pendingPhotos.length)} / ${pendingPhotos.length})…`
    });

    const photosPayload = [];
    for (const p of batch) {
      if (!p.blob) continue;
      const base64 = await blobToBase64(p.blob);
      const eq = eqById[p.equipoId];
      photosPayload.push({
        id: p.id,
        id_relevamiento: relevamiento.id,
        id_equipo: p.equipoId,
        nombre_equipo: eq
          ? eq.name
          : p.equipoId === INMUEBLE_PHOTO_ID
            ? 'Inmueble — Condiciones Generales (San Luis 259)'
            : p.equipoId,
        etiqueta_foto: p.label || 'General',
        nombre_archivo: buildDrivePhotoFilename(eq, p),
        fecha_captura: p.capturedAt || new Date().toISOString(),
        mimeType: 'image/jpeg',
        base64
      });
    }

    if (photosPayload.length > 0) {
      const batchRes = await callGasApi(config.gasUrl, {
        action: 'upload_photos_batch',
        token: config.authToken,
        id_relevamiento: relevamiento.id,
        folderId,
        photos: photosPayload
      });

      const results = batchRes.results || [];
      await markPhotosSynced(results);
      uploadedPhotosCount += results.filter((r) => r.ok).length;

      // Actualizar estado en memoria para que el reporte HTML final incluya los links de Drive
      for (const r of results) {
        if (!r.ok) continue;
        const target = pendingPhotos.find((x) => x.id === r.id);
        if (target) {
          target.syncStatus = 'synced';
          target.driveFileId = r.driveFileId;
          target.driveUrl = r.driveUrl;
        }
      }
    }
  }

  // En modo automático en segundo plano no se re-sube el reporte HTML/JSON para no llenar Drive de copias
  if (mode === 'auto') {
    const autoMeta = {
      driveFolderId: folderId,
      driveFolderUrl: folderUrl,
      spreadsheetUrl
    };
    await markRelevamientoSynced(autoMeta);
    onProgress({
      step: totalSteps,
      totalSteps,
      percent: 100,
      message: 'Auto-sincronización completada.'
    });
    return {
      folderUrl: autoMeta.driveFolderUrl,
      reportUrl: relevamiento.driveReportUrl || '',
      spreadsheetUrl: autoMeta.spreadsheetUrl,
      uploadedPhotosCount
    };
  }

  // Paso 3: Generar y archivar reporte HTML + respaldo JSON en Google Drive y cerrar estado_sync
  currentStep++;
  onProgress({
    step: currentStep,
    totalSteps,
    percent: 96,
    message: 'Guardando reporte HTML y respaldo JSON en Google Drive…'
  });

  const updatedStateForReport = {
    ...state,
    relevamiento: {
      ...relevamiento,
      driveFolderId: folderId,
      driveFolderUrl: folderUrl,
      spreadsheetUrl
    }
  };

  const reportHtml = generatePrintableHtmlReport(updatedStateForReport);
  const backupJson = generateJsonBackup(updatedStateForReport);
  const dateTag = (relevamiento.meta && relevamiento.meta.fecha) || new Date().toISOString().slice(0, 10);

  const finalRes = await callGasApi(config.gasUrl, {
    action: 'finalize_relevamiento',
    token: config.authToken,
    id_relevamiento: relevamiento.id,
    folderId,
    reportHtmlBase64: stringToBase64(reportHtml),
    reportFilename: `Reporte_Pericial_SanLuis259_${dateTag}.html`,
    backupJsonBase64: stringToBase64(backupJson),
    backupFilename: `Respaldo_Pericial_SanLuis259_${dateTag}.json`
  });

  const metaUpdates = {
    driveFolderId: folderId,
    driveFolderUrl: finalRes.folderUrl || folderUrl,
    driveReportFileId: finalRes.reportFileId || '',
    driveReportUrl: finalRes.reportUrl || '',
    spreadsheetUrl: finalRes.spreadsheetUrl || spreadsheetUrl
  };

  await markRelevamientoSynced(metaUpdates);

  onProgress({
    step: totalSteps,
    totalSteps,
    percent: 100,
    message: 'Sincronización completada correctamente.'
  });

  return {
    folderUrl: metaUpdates.driveFolderUrl,
    reportUrl: metaUpdates.driveReportUrl,
    spreadsheetUrl: metaUpdates.spreadsheetUrl,
    uploadedPhotosCount
  };
}
