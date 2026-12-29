/**
 * Backend Google Apps Script (Code.gs) — Relevamiento Pericial San Luis 259 (Expte. 4528/26)
 *
 * INSTRUCCIONES RÁPIDAS:
 * 1. Pegue todo este archivo en el editor de Google Apps Script (script.google.com)
 *    vinculado a su Google Sheet (Extensiones -> Apps Script) o como proyecto independiente.
 * 2. Cambie CONFIG.SHARED_TOKEN por una clave secreta propia (y use la misma en la Hoja 5 de la PWA).
 * 3. Si desea usar una planilla de cálculo específica, pegue su ID en CONFIG.SPREADSHEET_ID.
 *    Si lo deja vacío '', se usará la hoja vinculada o se creará automáticamente una nueva.
 * 4. Implemente como Aplicación Web:
 *    - Ejecutar como: Yo
 *    - Quién tiene acceso: Cualquier persona
 * 5. Copie la URL que termina en /exec y péguela en la Hoja 5 de la PWA.
 */

var CONFIG = {
  SHARED_TOKEN: 'CAMBIAR_ESTE_TOKEN_SECRETO_2026',
  SPREADSHEET_ID: '',
  SPREADSHEET_NAME: 'Base_Datos_Peritajes_SanLuis259',
  DRIVE_ROOT_FOLDER_NAME: 'Peritajes_SanLuis259'
};

var SHEETS = {
  RELEVAMIENTOS: {
    name: 'Relevamientos',
    headers: [
      'id_relevamiento',
      'fecha_hora',
      'expediente',
      'consultor',
      'perito_oficial',
      'condiciones_generales',
      'clausulas',
      'notas_cierre',
      'url_carpeta_drive',
      'url_reporte_drive',
      'estado_sync'
    ]
  },
  EQUIPOS: {
    name: 'Equipos',
    headers: [
      'id_relevamiento',
      'id_equipo',
      'sector',
      'nombre_equipo',
      'es_adicional',
      'estado_fisico',
      'signos_abandono',
      'faltantes',
      'prueba_funcionamiento',
      'observaciones',
      'cantidad_fotos'
    ]
  },
  FOTOS: {
    name: 'Fotos_y_Referencias',
    headers: [
      'id_relevamiento',
      'id_equipo',
      'nombre_equipo',
      'etiqueta_foto',
      'nombre_archivo',
      'drive_file_id',
      'drive_url',
      'fecha_captura'
    ]
  }
};

function doGet(e) {
  return jsonResponse({
    ok: true,
    service: 'Peritaje San Luis 259 GAS API',
    timestamp: new Date().toISOString()
  });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  var hasLock = false;

  try {
    if (!e || !e.postData || !e.postData.contents) {
      return jsonResponse({ ok: false, error: 'Solicitud vacía (sin cuerpo JSON).' });
    }

    var payload = JSON.parse(e.postData.contents);
    var expectedToken = getSharedToken_();

    if (!payload.token || String(payload.token) !== String(expectedToken)) {
      return jsonResponse({ ok: false, error: 'Token de seguridad inválido o no configurado.' });
    }

    var action = payload.action;
    if (action === 'ping') {
      return jsonResponse({
        ok: true,
        service: 'Peritaje San Luis 259 GAS API',
        timestamp: new Date().toISOString()
      });
    }

    hasLock = lock.tryLock(30000);
    if (!hasLock) {
      return jsonResponse({ ok: false, error: 'El servidor está ocupado procesando otro lote. Reintente en unos segundos.' });
    }

    if (action === 'sync_relevamiento') {
      return jsonResponse(handleSyncRelevamiento_(payload));
    }

    if (action === 'upload_photos_batch') {
      return jsonResponse(handleUploadPhotosBatch_(payload));
    }

    if (action === 'finalize_relevamiento') {
      return jsonResponse(handleFinalizeRelevamiento_(payload));
    }

    return jsonResponse({ ok: false, error: 'Acción desconocida: ' + action });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : String(err)
    });
  } finally {
    if (hasLock) {
      lock.releaseLock();
    }
  }
}

function getSharedToken_() {
  var propToken = PropertiesService.getScriptProperties().getProperty('SHARED_TOKEN');
  return propToken || CONFIG.SHARED_TOKEN;
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// ==================== GOOGLE SHEETS ====================
function getOrCreateSpreadsheet_() {
  var props = PropertiesService.getScriptProperties();
  var configuredId = (CONFIG.SPREADSHEET_ID || '').trim();
  if (configuredId) {
    return SpreadsheetApp.openById(configuredId);
  }

  try {
    var active = SpreadsheetApp.getActiveSpreadsheet();
    if (active) return active;
  } catch (_e) {
    // Proyecto standalone
  }

  var savedId = props.getProperty('AUTO_SPREADSHEET_ID');
  if (savedId) {
    try {
      return SpreadsheetApp.openById(savedId);
    } catch (_e2) {
      // Si fue borrado, se vuelve a crear
    }
  }

  var ss = SpreadsheetApp.create(CONFIG.SPREADSHEET_NAME);
  props.setProperty('AUTO_SPREADSHEET_ID', ss.getId());
  return ss;
}

function ensureSheet_(ss, spec) {
  var sheet = ss.getSheetByName(spec.name);
  if (!sheet) {
    sheet = ss.insertSheet(spec.name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(spec.headers);
    sheet.getRange(1, 1, 1, spec.headers.length).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function upsertRelevamientoRow_(sheet, rowValues) {
  var idRel = String(rowValues[0]);
  var lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === idRel) {
        sheet.getRange(i + 2, 1, 1, rowValues.length).setValues([rowValues]);
        return;
      }
    }
  }
  sheet.appendRow(rowValues);
}

function upsertEquiposRows_(sheet, idRelevamiento, equiposList) {
  var lastRow = sheet.getLastRow();
  var indexByKey = {};
  if (lastRow >= 2) {
    var existingKeys = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (var i = 0; i < existingKeys.length; i++) {
      var k = String(existingKeys[i][0]) + '||' + String(existingKeys[i][1]);
      indexByKey[k] = i + 2;
    }
  }

  var rowsToAppend = [];
  for (var j = 0; j < equiposList.length; j++) {
    var eq = equiposList[j];
    var row = [
      String(eq.id_relevamiento || idRelevamiento),
      String(eq.id_equipo || ''),
      String(eq.sector || ''),
      String(eq.nombre_equipo || ''),
      String(eq.es_adicional || 'NO'),
      String(eq.estado_fisico || ''),
      String(eq.signos_abandono || ''),
      String(eq.faltantes || ''),
      String(eq.prueba_funcionamiento || ''),
      String(eq.observaciones || ''),
      Number(eq.cantidad_fotos || 0)
    ];
    var key = row[0] + '||' + row[1];
    if (indexByKey[key]) {
      sheet.getRange(indexByKey[key], 1, 1, row.length).setValues([row]);
    } else {
      rowsToAppend.push(row);
    }
  }

  if (rowsToAppend.length > 0) {
    sheet.getRange(sheet.getLastRow() + 1, 1, rowsToAppend.length, rowsToAppend[0].length).setValues(rowsToAppend);
  }
}

// ==================== GOOGLE DRIVE ====================
function getOrCreateRootFolder_() {
  var iter = DriveApp.getFoldersByName(CONFIG.DRIVE_ROOT_FOLDER_NAME);
  if (iter.hasNext()) {
    return iter.next();
  }
  return DriveApp.createFolder(CONFIG.DRIVE_ROOT_FOLDER_NAME);
}

function getOrCreateInspectionFolder_(idRelevamiento, fechaCarpeta) {
  var root = getOrCreateRootFolder_();
  var datePrefix = (fechaCarpeta || new Date().toISOString().slice(0, 10)).replace(/[^0-9-]/g, '');
  var safeId = String(idRelevamiento || 'REL').replace(/[^a-zA-Z0-9_-]/g, '');
  var folderName = datePrefix + '_' + safeId;

  var iter = root.getFoldersByName(folderName);
  if (iter.hasNext()) {
    return iter.next();
  }
  return root.createFolder(folderName);
}

function getOrCreateSubfolder_(parentFolder, name) {
  var iter = parentFolder.getFoldersByName(name);
  if (iter.hasNext()) return iter.next();
  return parentFolder.createFolder(name);
}

function getFolderByIdOrCreate_(folderId, idRelevamiento) {
  if (folderId) {
    try {
      return DriveApp.getFolderById(folderId);
    } catch (_e) {
      // fallback
    }
  }
  return getOrCreateInspectionFolder_(idRelevamiento, '');
}

// ==================== ACTION HANDLERS ====================
function handleSyncRelevamiento_(payload) {
  var rel = payload.relevamiento || {};
  var equipos = payload.equipos || [];
  var idRel = String(rel.id_relevamiento || '').trim();
  if (!idRel) {
    return { ok: false, error: 'Falta id_relevamiento.' };
  }

  var ss = getOrCreateSpreadsheet_();
  var shRel = ensureSheet_(ss, SHEETS.RELEVAMIENTOS);
  var shEq = ensureSheet_(ss, SHEETS.EQUIPOS);
  ensureSheet_(ss, SHEETS.FOTOS);

  var folder = getOrCreateInspectionFolder_(idRel, rel.fecha_carpeta);
  var folderUrl = folder.getUrl();

  upsertRelevamientoRow_(shRel, [
    idRel,
    String(rel.fecha_hora || ''),
    String(rel.expediente || ''),
    String(rel.consultor || ''),
    String(rel.perito_oficial || ''),
    String(rel.condiciones_generales || ''),
    String(rel.clausulas || ''),
    String(rel.notas_cierre || ''),
    folderUrl,
    '',
    'EN_PROCESO'
  ]);

  upsertEquiposRows_(shEq, idRel, equipos);

  return {
    ok: true,
    folderId: folder.getId(),
    folderUrl: folderUrl,
    spreadsheetUrl: ss.getUrl(),
    equiposProcesados: equipos.length
  };
}

function handleUploadPhotosBatch_(payload) {
  var idRel = String(payload.id_relevamiento || '').trim();
  var photos = payload.photos || [];
  var folder = getFolderByIdOrCreate_(payload.folderId, idRel);
  var photosFolder = getOrCreateSubfolder_(folder, 'Fotos');

  var ss = getOrCreateSpreadsheet_();
  var shFotos = ensureSheet_(ss, SHEETS.FOTOS);

  var results = [];
  for (var i = 0; i < photos.length; i++) {
    var p = photos[i];
    try {
      var bytes = Utilities.base64Decode(String(p.base64 || ''));
      var filename = String(p.nombre_archivo || ('foto_' + (i + 1) + '.jpg'));
      var blob = Utilities.newBlob(bytes, String(p.mimeType || 'image/jpeg'), filename);
      var file = photosFolder.createFile(blob);
      var fileId = file.getId();
      var fileUrl = file.getUrl();

      shFotos.appendRow([
        String(p.id_relevamiento || idRel),
        String(p.id_equipo || ''),
        String(p.nombre_equipo || ''),
        String(p.etiqueta_foto || 'General'),
        filename,
        fileId,
        fileUrl,
        String(p.fecha_captura || new Date().toISOString())
      ]);

      results.push({
        id: p.id,
        ok: true,
        driveFileId: fileId,
        driveUrl: fileUrl
      });
    } catch (err) {
      results.push({
        id: p.id,
        ok: false,
        error: err && err.message ? err.message : String(err)
      });
    }
  }

  return {
    ok: true,
    folderId: folder.getId(),
    folderUrl: folder.getUrl(),
    results: results
  };
}

function handleFinalizeRelevamiento_(payload) {
  var idRel = String(payload.id_relevamiento || '').trim();
  var folder = getFolderByIdOrCreate_(payload.folderId, idRel);
  var reportUrl = '';
  var reportFileId = '';

  if (payload.reportHtmlBase64) {
    var htmlBytes = Utilities.base64Decode(String(payload.reportHtmlBase64));
    var htmlName = String(payload.reportFilename || ('Reporte_' + idRel + '.html'));
    var htmlFile = folder.createFile(Utilities.newBlob(htmlBytes, 'text/html', htmlName));
    reportFileId = htmlFile.getId();
    reportUrl = htmlFile.getUrl();
  }

  if (payload.backupJsonBase64) {
    var jsonBytes = Utilities.base64Decode(String(payload.backupJsonBase64));
    var jsonName = String(payload.backupFilename || ('Respaldo_' + idRel + '.json'));
    folder.createFile(Utilities.newBlob(jsonBytes, 'application/json', jsonName));
  }

  var ss = getOrCreateSpreadsheet_();
  var shRel = ensureSheet_(ss, SHEETS.RELEVAMIENTOS);
  var lastRow = shRel.getLastRow();
  if (lastRow >= 2) {
    var ids = shRel.getRange(2, 1, lastRow - 1, 1).getValues();
    for (var i = 0; i < ids.length; i++) {
      if (String(ids[i][0]) === idRel) {
        shRel.getRange(i + 2, 9, 1, 3).setValues([[folder.getUrl(), reportUrl, 'SINCRONIZADO']]);
        break;
      }
    }
  }

  return {
    ok: true,
    folderId: folder.getId(),
    folderUrl: folder.getUrl(),
    reportFileId: reportFileId,
    reportUrl: reportUrl,
    spreadsheetUrl: ss.getUrl()
  };
}
