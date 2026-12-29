import { DEFAULT_CLAUSES, INMUEBLE_PHOTO_ID } from '../data/catalog.js';
import { ESC371_SECTIONS } from '../data/esc371Catalog.js';
import { blobToBase64 } from './imageCompressor.js';

export function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function isEquipmentRelevado(eq, fotos = []) {
  if (!eq) return false;
  return Boolean(
    eq.presence ||
    eq.physicalState ||
    eq.funcTest ||
    (eq.signs && eq.signs.length > 0) ||
    (eq.missing && eq.missing.length > 0) ||
    (fotos && fotos.length > 0) ||
    (eq.observations && eq.observations.trim().length > 0)
  );
}

export function computeStats(equipos, fotosByEquipo) {
  let relevados = 0;
  let presentes = 0;
  let noHallados = 0;
  let maloInservible = 0;
  let regular = 0;
  let bueno = 0;
  let imposibleFunc = 0;
  let noFunc = 0;
  let siFunc = 0;
  let conSignosAbandono = 0;
  let totalFotos = 0;
  let fotosSynced = 0;
  let adicionales = 0;

  for (const eq of equipos) {
    const fotos = fotosByEquipo[eq.id] || [];
    if (eq.isAdditional) adicionales++;
    if (isEquipmentRelevado(eq, fotos)) relevados++;
    if (eq.presence === 'Presente completo' || eq.presence === 'Presente parcial / desmantelado') presentes++;
    if (eq.presence === 'No hallado en el local') noHallados++;
    if (eq.physicalState === 'Malo' || eq.physicalState === 'Inservible / Chatarra') maloInservible++;
    if (eq.physicalState === 'Regular') regular++;
    if (eq.physicalState === 'Bueno') bueno++;
    if (
      eq.funcTest === 'Imposible verificar (sin energía/gas)' ||
      eq.funcTest === 'Imposible verificar (desarmado/faltantes)'
    ) {
      imposibleFunc++;
    }
    if (eq.funcTest === 'No funciona') noFunc++;
    if (eq.funcTest === 'Funciona') siFunc++;
    if (eq.signs && eq.signs.length > 0) conSignosAbandono++;
    totalFotos += fotos.length;
    fotosSynced += fotos.filter((f) => f.syncStatus === 'synced').length;
  }

  const inmuebleFotosList = fotosByEquipo[INMUEBLE_PHOTO_ID] || [];
  totalFotos += inmuebleFotosList.length;
  fotosSynced += inmuebleFotosList.filter((f) => f.syncStatus === 'synced').length;

  return {
    total: equipos.length,
    baseCount: equipos.length - adicionales,
    adicionales,
    relevados,
    pendientes: equipos.length - relevados,
    presentes,
    noHallados,
    maloInservible,
    regular,
    bueno,
    imposibleFunc,
    noFunc,
    siFunc,
    conSignosAbandono,
    totalFotos,
    fotosSynced,
    inmuebleFotos: inmuebleFotosList.length
  };
}

export function formatCondicionesGenerales(env) {
  const e = env || {};
  const parts = [
    `Suministro eléctrico: ${e.electricidad || 'No registrado'}`,
    `Gas industrial: ${e.gas || 'No registrado'}`,
    `Agua corriente: ${e.agua || 'No registrado'}`,
    `Iluminación interior: ${e.iluminacion || 'No registrado'}`,
    `Indicios ambientales: ${e.indicios && e.indicios.length ? e.indicios.join('; ') : 'Ninguno marcado'}`
  ];
  if (e.observaciones) parts.push(`Observaciones de ingreso: ${e.observaciones}`);
  return parts.join(' | ');
}

export function formatClausulasText(clausesMap) {
  const parts = [];
  for (const defC of DEFAULT_CLAUSES) {
    const stC = clausesMap && clausesMap[defC.id];
    if (stC && stC.included) {
      parts.push(`${defC.title}: ${stC.text}`);
    }
  }
  return parts.join('\n\n');
}

export function formatNotasCierreText(closing) {
  const c = closing || {};
  const parts = [];
  if (c.reparacionNota) parts.push(`Reparación vs. Reposición: ${c.reparacionNota}`);
  if (c.peritoObs) parts.push(`Perito Oficial: ${c.peritoObs}`);
  if (c.notasCierre) parts.push(`Notas de cierre: ${c.notasCierre}`);
  return parts.join('\n\n');
}

export function generateFullReportText(state) {
  const { relevamiento, equipos, fotosByEquipo } = state;
  const stats = computeStats(equipos, fotosByEquipo);
  const m = relevamiento.meta || {};
  const e = relevamiento.env || {};
  const lines = [];

  lines.push('INFORME DE RELEVAMIENTO TÉCNICO PERICIAL EN CAMPO');
  lines.push('================================================================');
  lines.push(`ID Relevamiento: ${relevamiento.id}`);
  lines.push(`Expediente: ${m.expediente || ''}`);
  lines.push(`Domicilio inspeccionado: ${m.domicilio || ''}`);
  lines.push(`Fecha y horario: ${m.fecha || ''} | ${m.horaInicio || ''}`);
  lines.push(`Consultor Técnico de Parte: ${m.consultor || ''}`);
  lines.push(`Perito Oficial interviniente: ${m.peritoOficial || 'No consignado'}`);
  lines.push(`Otros presentes en el acto: ${m.asistentes || 'No consignado'}`);
  if (relevamiento.driveFolderUrl) {
    lines.push(`Carpeta Google Drive: ${relevamiento.driveFolderUrl}`);
  }
  if (relevamiento.driveReportUrl) {
    lines.push(`Reporte en Drive: ${relevamiento.driveReportUrl}`);
  }
  lines.push('');
  lines.push('1. CONDICIONES GENERALES DEL INMUEBLE AL INGRESO');
  lines.push('----------------------------------------------------------------');
  lines.push(`- Suministro eléctrico: ${e.electricidad || 'No registrado'}`);
  lines.push(`- Suministro de gas industrial: ${e.gas || 'No registrado'}`);
  lines.push(`- Suministro de agua: ${e.agua || 'No registrado'}`);
  lines.push(`- Iluminación interior: ${e.iluminacion || 'No registrado'}`);
  lines.push(`- Indicios ambientales: ${e.indicios && e.indicios.length ? e.indicios.join('; ') : 'Ninguno marcado'}`);
  if (e.observaciones) lines.push(`- Observaciones de ingreso: ${e.observaciones}`);
  const inmFotos = fotosByEquipo[INMUEBLE_PHOTO_ID] || [];
  if (inmFotos.length > 0) {
    lines.push(`- Fotos generales del inmueble (${inmFotos.length}): ${inmFotos.map((p) => `${p.code} [${p.label || 'Frente/Acceso'}]${p.driveUrl ? ` -> ${p.driveUrl}` : ''}`).join('; ')}`);
  }
  lines.push('');
  lines.push(`2. SÍNTESIS CUANTITATIVA DEL INVENTARIO (${stats.total} ÍTEMS: ${stats.baseCount} base + ${stats.adicionales} adicionales)`);
  lines.push('----------------------------------------------------------------');
  lines.push(`- Ítems relevados: ${stats.relevados} / ${stats.total}`);
  lines.push(`- Presentes constatados: ${stats.presentes} | No hallados en el local: ${stats.noHallados}`);
  lines.push(`- Estado Malo / Inservible: ${stats.maloInservible} | Regular: ${stats.regular} | Bueno: ${stats.bueno}`);
  lines.push(`- Prueba funcional imposible de verificar (falta energía/gas o desarme): ${stats.imposibleFunc}`);
  lines.push(`- Con signos de antigüedad/abandono: ${stats.conSignosAbandono}`);
  lines.push(`- Registros fotográficos vinculados: ${stats.totalFotos} (${stats.fotosSynced} en Google Drive)`);
  lines.push('');
  lines.push('3. DETALLE POR EQUIPO DEL INVENTARIO');
  lines.push('----------------------------------------------------------------');

  for (const eq of equipos) {
    const fotos = fotosByEquipo[eq.id] || [];
    const tagAdic = eq.isAdditional ? ' [ADICIONAL]' : '';
    lines.push(`[#${String(eq.num).padStart(2, '0')} · Sector ${eq.sector}]${tagAdic} ${eq.name}`);
    lines.push(`   Antecedente: ${eq.antecedent || ''}`);
    if (eq.serialInfo) lines.push(`   Marca / Modelo / N.° Serie constatado: ${eq.serialInfo}`);
    lines.push(`   Presencia: ${eq.presence || 'Pendiente'} | Estado físico: ${eq.physicalState || 'Sin definir'} | Funcionamiento: ${eq.funcTest || 'Sin definir'}`);
    lines.push(`   Signos antigüedad/abandono: ${eq.signs && eq.signs.length ? eq.signs.join(', ') : 'Ninguno consignado'}`);
    lines.push(`   Faltantes/daños visibles: ${eq.missing && eq.missing.length ? eq.missing.join(', ') : 'Ninguno consignado'}`);
    const photoDesc = fotos.length
      ? fotos
          .map((p) => `${p.code} [${p.label || 'General'}] ${p.filename}${p.driveUrl ? ` -> ${p.driveUrl}` : ''}`)
          .join('; ')
      : 'Sin archivos adjuntos';
    lines.push(`   Fotos (${fotos.length}): ${photoDesc}${eq.photoRef ? ` | Ref. cámara externa: ${eq.photoRef}` : ''}`);
    if (eq.observations) lines.push(`   Observaciones técnicas: ${eq.observations}`);
    lines.push('');
  }

  lines.push('4. CLÁUSULAS DE RESGUARDO TÉCNICO');
  lines.push('----------------------------------------------------------------');
  for (const defC of DEFAULT_CLAUSES) {
    const stC = relevamiento.clauses && relevamiento.clauses[defC.id];
    if (stC && stC.included) {
      lines.push(defC.title);
      lines.push(stC.text);
      lines.push('');
    }
  }

  lines.push('5. ANÁLISIS SOBRE PUNTOS DE PERICIA Y CIERRE');
  lines.push('----------------------------------------------------------------');
  lines.push(`- Reparación vs. Reposición: ${(relevamiento.closing && relevamiento.closing.reparacionNota) || '—'}`);
  if (relevamiento.closing && relevamiento.closing.peritoObs) {
    lines.push(`- Observaciones sobre actuación del Perito Oficial: ${relevamiento.closing.peritoObs}`);
  }
  if (relevamiento.closing && relevamiento.closing.notasCierre) {
    lines.push(`- Notas de cierre: ${relevamiento.closing.notasCierre}`);
  }

  return lines.join('\n');
}

export function generateCsvReport(state) {
  const { equipos, fotosByEquipo } = state;
  const escCsv = (val) => `"${String(val == null ? '' : val).replace(/"/g, '""')}"`;
  const rows = [];
  rows.push(
    [
      'Nro',
      'Sector',
      'Es_Adicional',
      'Equipo',
      'Marca_Modelo_Serie',
      'Antecedente',
      'Presencia',
      'Estado_Fisico',
      'Prueba_Funcionamiento',
      'Signos_Abandono',
      'Faltantes_Danos',
      'Cant_Fotos',
      'Ref_Fotos_y_Drive',
      'Observaciones'
    ]
      .map(escCsv)
      .join(',')
  );

  for (const eq of equipos) {
    const fotos = fotosByEquipo[eq.id] || [];
    const photoRefs = fotos
      .map((p) => `${p.code} (${p.label || 'General'})${p.driveUrl ? ` ${p.driveUrl}` : ''}`)
      .join('; ');
    const refs = [photoRefs, eq.photoRef].filter(Boolean).join(' | ');
    rows.push(
      [
        eq.num,
        eq.sector,
        eq.isAdditional ? 'SI' : 'NO',
        eq.name,
        eq.serialInfo || '',
        eq.antecedent || '',
        eq.presence || '',
        eq.physicalState || '',
        eq.funcTest || '',
        (eq.signs || []).join('; '),
        (eq.missing || []).join('; '),
        fotos.length,
        refs,
        eq.observations || ''
      ]
        .map(escCsv)
        .join(',')
    );
  }
  return rows.join('\n');
}

export function generatePrintableHtmlReport(state) {
  const { relevamiento, equipos, fotosByEquipo } = state;
  const stats = computeStats(equipos, fotosByEquipo);
  const m = relevamiento.meta || {};
  const e = relevamiento.env || {};

  const eqRows = equipos
    .map((eq) => {
      const fotos = fotosByEquipo[eq.id] || [];
      const detalles = [].concat(eq.signs || [], eq.missing || []);
      const fotosHtml = fotos.length
        ? fotos
            .map((p) =>
              p.driveUrl
                ? `<div><a href="${escapeHtml(p.driveUrl)}" target="_blank">${escapeHtml(p.code)} [${escapeHtml(p.label || 'General')}]</a></div>`
                : `<div>${escapeHtml(p.code)} [${escapeHtml(p.label || 'General')}]</div>`
            )
            .join('')
        : '—';
      return `<tr>
        <td>${String(eq.num).padStart(2, '0')}</td>
        <td><strong>${escapeHtml(eq.sector)}</strong>${eq.isAdditional ? ' <em>(Adic.)</em>' : ''}<br>${escapeHtml(eq.name)}${eq.serialInfo ? `<br><small><strong>Serie/Placa:</strong> ${escapeHtml(eq.serialInfo)}</small>` : ''}</td>
        <td>${escapeHtml(eq.presence || 'Pendiente')}</td>
        <td>${escapeHtml(eq.physicalState || '—')}</td>
        <td>${escapeHtml(eq.funcTest || '—')}</td>
        <td>${escapeHtml(detalles.join('; ') || '—')}${eq.observations ? `<br><em>Obs.: ${escapeHtml(eq.observations)}</em>` : ''}</td>
        <td>${fotos.length}${fotos.length ? `<div style="font-size:11px;margin-top:4px">${fotosHtml}</div>` : ''}</td>
      </tr>`;
    })
    .join('');

  const clausesHtml = DEFAULT_CLAUSES.filter(
    (c) => relevamiento.clauses && relevamiento.clauses[c.id] && relevamiento.clauses[c.id].included
  )
    .map(
      (c) => `<div style="margin-bottom:12px;border-left:4px solid #162e51;padding-left:12px">
        <strong>${escapeHtml(c.title)}</strong>
        <p style="margin:4px 0 0">${escapeHtml(relevamiento.clauses[c.id].text)}</p>
      </div>`
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Informe Relevamiento Pericial — ${escapeHtml(relevamiento.id)}</title>
  <style>
    body { font-family: Arial, Helvetica, sans-serif; color: #0b0c0c; margin: 24px; line-height: 1.45; font-size: 13px; }
    h1 { font-size: 20px; border-top: 6px solid #162e51; border-bottom: 2px solid #0b0c0c; padding: 10px 0; margin: 0 0 12px; }
    h2 { font-size: 15px; margin: 20px 0 8px; border-bottom: 1px solid #0b0c0c; padding-bottom: 4px; color: #162e51; }
    .meta-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px 16px; background: #f3f2f1; padding: 12px; border-left: 4px solid #162e51; }
    .kpis { display: flex; flex-wrap: wrap; gap: 10px; margin: 10px 0; }
    .kpi { border: 1px solid #b1b4b6; border-left: 4px solid #1a569e; padding: 8px 12px; min-width: 120px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 12px; }
    th, td { border: 1px solid #b1b4b6; padding: 6px; text-align: left; vertical-align: top; }
    th { background: #162e51; color: #fff; }
    @media print { body { margin: 12px; } }
  </style>
</head>
<body>
  <h1>INFORME DE RELEVAMIENTO TÉCNICO PERICIAL EN CAMPO</h1>
  <div class="meta-grid">
    <div><strong>ID Relevamiento:</strong> ${escapeHtml(relevamiento.id)}</div>
    <div><strong>Fecha / Horario:</strong> ${escapeHtml(m.fecha)} | ${escapeHtml(m.horaInicio)}</div>
    <div><strong>Expediente:</strong> ${escapeHtml(m.expediente)}</div>
    <div><strong>Domicilio:</strong> ${escapeHtml(m.domicilio)}</div>
    <div><strong>Consultor Técnico:</strong> ${escapeHtml(m.consultor)}</div>
    <div><strong>Perito Oficial:</strong> ${escapeHtml(m.peritoOficial || 'No consignado')}</div>
    <div style="grid-column:1/-1"><strong>Otros asistentes:</strong> ${escapeHtml(m.asistentes || 'No consignado')}</div>
    ${relevamiento.driveFolderUrl ? `<div style="grid-column:1/-1"><strong>Carpeta Google Drive:</strong> <a href="${escapeHtml(relevamiento.driveFolderUrl)}">${escapeHtml(relevamiento.driveFolderUrl)}</a></div>` : ''}
  </div>

  <h2>1. Condiciones Generales del Inmueble</h2>
  <ul>
    <li><strong>Electricidad:</strong> ${escapeHtml(e.electricidad || 'No registrado')}</li>
    <li><strong>Gas industrial:</strong> ${escapeHtml(e.gas || 'No registrado')}</li>
    <li><strong>Agua corriente:</strong> ${escapeHtml(e.agua || 'No registrado')}</li>
    <li><strong>Iluminación:</strong> ${escapeHtml(e.iluminacion || 'No registrado')}</li>
    <li><strong>Indicios ambientales:</strong> ${escapeHtml((e.indicios || []).join('; ') || 'Ninguno marcado')}</li>
    ${e.observaciones ? `<li><strong>Observaciones:</strong> ${escapeHtml(e.observaciones)}</li>` : ''}
    ${(fotosByEquipo[INMUEBLE_PHOTO_ID] || []).length ? `<li><strong>Fotos del inmueble (${fotosByEquipo[INMUEBLE_PHOTO_ID].length}):</strong> ${fotosByEquipo[INMUEBLE_PHOTO_ID].map((p) => p.driveUrl ? `<a href="${escapeHtml(p.driveUrl)}" target="_blank">${escapeHtml(p.code)} [${escapeHtml(p.label)}]</a>` : `${escapeHtml(p.code)} [${escapeHtml(p.label)}]`).join(' · ')}</li>` : ''}
  </ul>

  <h2>2. Síntesis Cuantitativa</h2>
  <div class="kpis">
    <div class="kpi"><strong>Relevados</strong><br>${stats.relevados} / ${stats.total}</div>
    <div class="kpi"><strong>Malo / Inservible</strong><br>${stats.maloInservible}</div>
    <div class="kpi"><strong>Imposible verificar</strong><br>${stats.imposibleFunc}</div>
    <div class="kpi"><strong>No hallados</strong><br>${stats.noHallados}</div>
    <div class="kpi"><strong>Adicionales</strong><br>${stats.adicionales}</div>
    <div class="kpi"><strong>Fotos</strong><br>${stats.totalFotos}</div>
  </div>

  <h2>3. Detalle Consolidado de Equipos</h2>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Sector / Equipo</th>
        <th>Presencia</th>
        <th>Estado</th>
        <th>Prueba func.</th>
        <th>Signos / Faltantes / Obs.</th>
        <th>Fotos</th>
      </tr>
    </thead>
    <tbody>${eqRows}</tbody>
  </table>

  <h2>4. Cláusulas de Resguardo Técnico</h2>
  ${clausesHtml || '<p>Ninguna cláusula seleccionada.</p>'}

  <h2>5. Análisis sobre Puntos de Pericia y Cierre</h2>
  <p><strong>Reparación vs. Reposición:</strong> ${escapeHtml((relevamiento.closing && relevamiento.closing.reparacionNota) || '—')}</p>
  ${relevamiento.closing && relevamiento.closing.peritoObs ? `<p><strong>Actuación Perito Oficial:</strong> ${escapeHtml(relevamiento.closing.peritoObs)}</p>` : ''}
  ${relevamiento.closing && relevamiento.closing.notasCierre ? `<p><strong>Notas de cierre:</strong> ${escapeHtml(relevamiento.closing.notasCierre)}</p>` : ''}
</body>
</html>`;
}

export function generateJsonBackup(state) {
  const { relevamiento, equipos, esc371Items = [], fotosByEquipo } = state;
  const photosMetadata = [];
  for (const eqId of Object.keys(fotosByEquipo)) {
    for (const f of fotosByEquipo[eqId]) {
      photosMetadata.push({
        id: f.id,
        equipoId: f.equipoId,
        code: f.code,
        label: f.label,
        filename: f.filename,
        sizeKB: f.sizeKB,
        width: f.width,
        height: f.height,
        capturedAt: f.capturedAt,
        syncStatus: f.syncStatus,
        driveFileId: f.driveFileId,
        driveUrl: f.driveUrl
      });
    }
  }
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      relevamiento,
      equipos,
      esc371Items,
      fotos: photosMetadata
    },
    null,
    2
  );
}

// ==================== INVENTARIO COMPLETO ESCRITURA N.° 371/2021 (HOJA 5) ====================
export function isEsc371Relevado(item) {
  if (!item) return false;
  return (
    (item.cotejo && item.cotejo !== 'Pendiente') ||
    (item.estadoFisico && item.estadoFisico !== 'Sin relevar') ||
    Boolean(item.notas && item.notas.trim().length > 0)
  );
}

export function computeEsc371Stats(esc371Items = []) {
  let relevados = 0;
  let presentes = 0;
  let noEncontrados = 0;
  let difiere = 0;
  let bueno = 0;
  let regular = 0;
  let maloInservible = 0;
  let desarmado = 0;
  let preexistentes = 0;

  const bySectionMap = {};
  for (const sec of ESC371_SECTIONS) {
    bySectionMap[sec.id] = {
      id: sec.id,
      title: sec.title,
      total: 0,
      relevados: 0,
      presentes: 0,
      noEncontrados: 0,
      preexistentes: 0
    };
  }

  for (const it of esc371Items) {
    const rev = isEsc371Relevado(it);
    const hasPre = Boolean(it.preObservation && it.preObservation !== 'Sin observación');
    if (rev) relevados++;
    if (hasPre) preexistentes++;
    if (it.cotejo === 'Presente') presentes++;
    if (it.cotejo === 'No encontrado') noEncontrados++;
    if (it.cotejo === 'Difiere marca/modelo') difiere++;
    if (it.estadoFisico === 'Bueno') bueno++;
    if (it.estadoFisico === 'Regular') regular++;
    if (it.estadoFisico === 'Malo / Inservible') maloInservible++;
    if (it.estadoFisico === 'Desarmado') desarmado++;

    const sb = bySectionMap[it.sectionId];
    if (sb) {
      sb.total++;
      if (rev) sb.relevados++;
      if (it.cotejo === 'Presente') sb.presentes++;
      if (it.cotejo === 'No encontrado') sb.noEncontrados++;
      if (hasPre) sb.preexistentes++;
    }
  }

  const total = esc371Items.length;
  return {
    total,
    relevados,
    pendientes: total - relevados,
    presentes,
    noEncontrados,
    difiere,
    bueno,
    regular,
    maloInservible,
    desarmado,
    preexistentes,
    avancePct: total > 0 ? Math.round((relevados / total) * 100) : 0,
    bySection: ESC371_SECTIONS.map((s) => bySectionMap[s.id])
  };
}

export function generateEsc371ReportText(state) {
  const { relevamiento, esc371Items = [] } = state;
  const stats = computeEsc371Stats(esc371Items);
  const m = (relevamiento && relevamiento.meta) || {};
  const lines = [];

  lines.push('RELEVAMIENTO DE INVENTARIO COMPLETO — ESCRITURA N.° 371/2021 (EDMUNDO DAVID)');
  lines.push('============================================================================');
  lines.push(`Expediente: ${m.expediente || ''}`);
  lines.push(`Domicilio: ${m.domicilio || ''}`);
  lines.push(`Fecha y horario: ${m.fecha || ''} | ${m.horaInicio || ''}`);
  lines.push(`Consultor Técnico: ${m.consultor || ''}`);
  lines.push(`Perito Oficial: ${m.peritoOficial || 'No consignado'}`);
  lines.push('');
  lines.push('1. SÍNTESIS CUANTITATIVA');
  lines.push('----------------------------------------------------------------------------');
  lines.push(`- Total de ítems: ${stats.total} | Relevados: ${stats.relevados} (${stats.avancePct}%) | Pendientes: ${stats.pendientes}`);
  lines.push(`- Cotejo en sitio -> Presentes: ${stats.presentes} | No encontrados: ${stats.noEncontrados} | Difiere marca/modelo: ${stats.difiere}`);
  lines.push(`- Estado físico -> Bueno: ${stats.bueno} | Regular: ${stats.regular} | Malo / Inservible: ${stats.maloInservible} | Desarmado: ${stats.desarmado}`);
  lines.push(`- Con falla/faltante preexistente en 2021: ${stats.preexistentes}`);
  lines.push('');
  lines.push('2. RESUMEN POR SECCIÓN');
  lines.push('----------------------------------------------------------------------------');
  for (const sb of stats.bySection) {
    lines.push(`- ${sb.title}: ${sb.relevados}/${sb.total} relevados (Presentes: ${sb.presentes} | No enc.: ${sb.noEncontrados} | Preexist.: ${sb.preexistentes})`);
  }
  lines.push('');
  lines.push('3. DETALLE POR ÍTEM (150 ÍTEMS)');
  lines.push('----------------------------------------------------------------------------');
  for (const sec of ESC371_SECTIONS) {
    lines.push(`\n### ${sec.title}`);
    const list = esc371Items.filter((x) => x.sectionId === sec.id);
    for (const it of list) {
      const subTxt = it.subsector ? ` [${it.subsector}]` : '';
      const preTxt = it.preObservation && it.preObservation !== 'Sin observación' ? ` | Obs. 2021: ${it.preObservation}` : '';
      lines.push(`[#${String(it.num).padStart(3, '0')}] Cant: ${it.qty}${subTxt} — ${it.description}`);
      lines.push(`   Marca/Modelo: ${it.brandModel || 'No especificada'}${preTxt}`);
      lines.push(`   Cotejo: ${it.cotejo || 'Pendiente'} | Estado físico: ${it.estadoFisico || 'Sin relevar'}${it.notas ? ` | Notas: ${it.notas}` : ''}`);
    }
  }
  return lines.join('\n');
}

export function generateEsc371Csv(state) {
  const esc371Items = (state && state.esc371Items) || [];
  const escCsv = (val) => `"${String(val == null ? '' : val).replace(/"/g, '""')}"`;
  const rows = [];
  rows.push(
    [
      'Ítem N.°',
      'Sección (Esc. 371)',
      'Subsector',
      'Cantidad',
      'Descripción Detallada del Bien / Equipo',
      'Marca / Modelo',
      'Observación Preexistente (2021)',
      'Cotejo en Sitio',
      'Estado Físico',
      'Notas de Inspección / N.° Foto'
    ]
      .map(escCsv)
      .join(',')
  );

  for (const it of esc371Items) {
    rows.push(
      [
        it.num,
        it.section,
        it.subsector || '-',
        it.qty || '',
        it.description || '',
        it.brandModel || 'No especificada',
        it.preObservation || 'Sin observación',
        it.cotejo || 'Pendiente',
        it.estadoFisico || 'Sin relevar',
        it.notas || ''
      ]
        .map(escCsv)
        .join(',')
    );
  }
  return rows.join('\n');
}

export function generateEsc371PrintableHtml(state) {
  const { relevamiento, esc371Items = [] } = state;
  const stats = computeEsc371Stats(esc371Items);
  const m = (relevamiento && relevamiento.meta) || {};

  const secRows = stats.bySection
    .map(
      (sb) => `<tr>
        <td>${escapeHtml(sb.title)}</td>
        <td class="num">${sb.total}</td>
        <td class="num">${sb.relevados}</td>
        <td class="num">${sb.presentes}</td>
        <td class="num">${sb.noEncontrados}</td>
        <td class="num">${sb.preexistentes}</td>
      </tr>`
    )
    .join('');

  const sectionsHtml = ESC371_SECTIONS.map((sec) => {
    const items = esc371Items.filter((x) => x.sectionId === sec.id);
    const rows = items
      .map((it) => {
        const preCls = it.preObservation && it.preObservation !== 'Sin observación' ? ' style="background:#fff3e0"' : '';
        return `<tr>
          <td class="num">${String(it.num).padStart(3, '0')}</td>
          <td>${escapeHtml(it.qty)}</td>
          <td>${it.subsector ? `<strong>[${escapeHtml(it.subsector)}]</strong> ` : ''}${escapeHtml(it.description)}</td>
          <td>${escapeHtml(it.brandModel || 'No especificada')}</td>
          <td${preCls}>${escapeHtml(it.preObservation || 'Sin observación')}</td>
          <td><strong>${escapeHtml(it.cotejo || 'Pendiente')}</strong></td>
          <td>${escapeHtml(it.estadoFisico || 'Sin relevar')}</td>
          <td>${escapeHtml(it.notas || '—')}</td>
        </tr>`;
      })
      .join('');

    return `<h3>${escapeHtml(sec.title)} (${items.length} ítems)</h3>
    <table>
      <thead>
        <tr>
          <th class="num">#</th>
          <th>Cant.</th>
          <th>Descripción del Bien / Equipo</th>
          <th>Marca / Modelo</th>
          <th>Obs. 2021</th>
          <th>Cotejo</th>
          <th>Estado</th>
          <th>Notas / N.° Foto</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
  }).join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Inventario Esc. 371/2021 — ${escapeHtml(relevamiento.id || '')}</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0b0c0c; margin: 0; padding: 18px; font-size: 11px; line-height: 1.3; }
    .print-bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; background: #f3f2f1; border: 1px solid #b1b4b6; padding: 8px 12px; margin-bottom: 12px; }
    .print-btn { background: #162e51; color: #fff; border: 0; padding: 7px 14px; font-weight: 700; cursor: pointer; font-size: 12px; }
    h1 { font-size: 17px; border-top: 6px solid #162e51; border-bottom: 2px solid #0b0c0c; padding: 8px 0; margin: 0 0 8px; color: #162e51; }
    h2 { font-size: 13px; margin: 14px 0 6px; border-bottom: 1px solid #0b0c0c; padding-bottom: 3px; color: #162e51; }
    h3 { font-size: 12px; margin: 14px 0 4px; color: #0b0c0c; page-break-after: avoid; }
    .meta { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px 14px; background: #f3f2f1; padding: 8px 10px; border-left: 4px solid #162e51; margin-bottom: 10px; }
    .kpis { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0 12px; }
    .kpi { border: 1px solid #b1b4b6; border-left: 4px solid #1a569e; padding: 6px 10px; min-width: 110px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 10px; }
    th, td { border: 1px solid #b1b4b6; padding: 4px 5px; text-align: left; vertical-align: top; }
    th { background: #162e51; color: #fff; }
    .num { text-align: right; white-space: nowrap; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    @media print {
      body { padding: 0; }
      .print-bar { display: none; }
    }
  </style>
</head>
<body>
  <div class="print-bar">
    <span><strong>Inventario Completo Escritura N.° 371/2021</strong> — ${stats.total} ítems (${stats.relevados} relevados · ${stats.avancePct}%).</span>
    <button type="button" class="print-btn" onclick="window.print()">Imprimir / Guardar como PDF</button>
  </div>
  <h1>COTEJO DE INVENTARIO COMPLETO — ESCRITURA N.° 371/2021 (EDMUNDO DAVID)</h1>
  <div class="meta">
    <div><strong>Expediente:</strong> ${escapeHtml(m.expediente)}</div>
    <div><strong>Domicilio:</strong> ${escapeHtml(m.domicilio)}</div>
    <div><strong>Fecha / Horario:</strong> ${escapeHtml(m.fecha)} | ${escapeHtml(m.horaInicio)}</div>
    <div><strong>Consultor Técnico:</strong> ${escapeHtml(m.consultor)}</div>
    <div><strong>Perito Oficial:</strong> ${escapeHtml(m.peritoOficial || 'No consignado')}</div>
    <div><strong>ID Relevamiento:</strong> ${escapeHtml(relevamiento.id)}</div>
  </div>
  <div class="kpis">
    <div class="kpi"><strong>Relevados</strong><br>${stats.relevados} / ${stats.total} (${stats.avancePct}%)</div>
    <div class="kpi"><strong>Presentes</strong><br>${stats.presentes}</div>
    <div class="kpi"><strong>No encontrados</strong><br>${stats.noEncontrados}</div>
    <div class="kpi"><strong>Difiere marca/mod.</strong><br>${stats.difiere}</div>
    <div class="kpi"><strong>Malo / Inservible</strong><br>${stats.maloInservible}</div>
    <div class="kpi"><strong>Desarmados</strong><br>${stats.desarmado}</div>
    <div class="kpi"><strong>Preexistentes 2021</strong><br>${stats.preexistentes}</div>
  </div>
  <h2>Resumen por Sección</h2>
  <table>
    <thead>
      <tr>
        <th>Sección (Esc. 371)</th>
        <th class="num">Ítems</th>
        <th class="num">Relevados</th>
        <th class="num">Presentes</th>
        <th class="num">No enc.</th>
        <th class="num">Preexist. 2021</th>
      </tr>
    </thead>
    <tbody>
      ${secRows}
      <tr style="font-weight:700;background:#f3f2f1">
        <td>TOTAL GENERAL</td>
        <td class="num">${stats.total}</td>
        <td class="num">${stats.relevados}</td>
        <td class="num">${stats.presentes}</td>
        <td class="num">${stats.noEncontrados}</td>
        <td class="num">${stats.preexistentes}</td>
      </tr>
    </tbody>
  </table>
  <h2>Inventario Detallado por Sección (150 Ítems)</h2>
  ${sectionsHtml}
</body>
</html>`;
}

export async function generatePhotoAnnexHtml(state) {
  const { relevamiento, equipos, fotosByEquipo } = state;
  const m = relevamiento.meta || {};
  const entries = [];

  const inmFotos = fotosByEquipo[INMUEBLE_PHOTO_ID] || [];
  for (const p of inmFotos) {
    entries.push({
      photo: p,
      title: 'Inmueble — Condiciones Generales (San Luis 259)',
      sector: 'HOJA 1',
      serialInfo: '',
      physicalState: ''
    });
  }

  for (const eq of equipos) {
    const list = fotosByEquipo[eq.id] || [];
    for (const p of list) {
      entries.push({
        photo: p,
        title: `#${String(eq.num).padStart(2, '0')} · ${eq.name}`,
        sector: `Sector ${eq.sector}${eq.isAdditional ? ' (Adicional)' : ''}`,
        serialInfo: eq.serialInfo || '',
        physicalState: eq.physicalState || eq.presence || ''
      });
    }
  }

  const cards = [];
  for (const entry of entries) {
    const p = entry.photo;
    let dataUri = '';
    if (p.blob) {
      const b64 = await blobToBase64(p.blob);
      dataUri = `data:image/jpeg;base64,${b64}`;
    }
    const timeStr = p.capturedAt
      ? new Date(p.capturedAt).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })
      : '';
    cards.push(`<figure class="photo-figure">
      ${dataUri ? `<img src="${dataUri}" alt="${escapeHtml(p.code)} — ${escapeHtml(entry.title)}">` : `<div class="no-img">Imagen no disponible</div>`}
      <figcaption>
        <div class="cap-top"><strong>${escapeHtml(p.code)}</strong> <span class="lbl">${escapeHtml(p.label || 'General')}</span></div>
        <div class="cap-title">${escapeHtml(entry.sector)} · ${escapeHtml(entry.title)}</div>
        ${entry.serialInfo ? `<div class="cap-meta"><strong>Marca/Serie:</strong> ${escapeHtml(entry.serialInfo)}</div>` : ''}
        ${entry.physicalState ? `<div class="cap-meta"><strong>Estado:</strong> ${escapeHtml(entry.physicalState)}</div>` : ''}
        <div class="cap-meta">${escapeHtml(timeStr)} · ${p.sizeKB || '?'} KB${p.driveUrl ? ` · <a href="${escapeHtml(p.driveUrl)}" target="_blank">Drive ↗</a>` : ''}</div>
      </figcaption>
    </figure>`);
  }

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Anexo Fotográfico — ${escapeHtml(relevamiento.id)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0b0c0c; margin: 0; padding: 20px; background: #fff; font-size: 12px; line-height: 1.35; }
    .print-bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; background: #f3f2f1; border: 1px solid #b1b4b6; padding: 10px 14px; margin-bottom: 16px; }
    .print-btn { background: #162e51; color: #fff; border: 0; padding: 8px 16px; font-weight: 700; cursor: pointer; font-size: 13px; }
    header { border-top: 6px solid #162e51; border-bottom: 2px solid #0b0c0c; padding: 10px 0; margin-bottom: 14px; }
    h1 { font-size: 19px; margin: 0 0 6px; color: #162e51; }
    .meta { display: grid; grid-template-columns: repeat(2, 1fr); gap: 4px 16px; font-size: 11.5px; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; }
    .photo-figure { margin: 0; border: 1px solid #0b0c0c; background: #fff; break-inside: avoid; page-break-inside: avoid; display: flex; flex-direction: column; }
    .photo-figure img { width: 100%; height: 225px; object-fit: cover; display: block; background: #e8e7e5; border-bottom: 1px solid #b1b4b6; }
    .no-img { height: 225px; display: flex; align-items: center; justify-content: center; background: #f3f2f1; color: #505a5f; }
    figcaption { padding: 8px; }
    .cap-top { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 4px; font-size: 12px; }
    .lbl { background: #d2e2f1; color: #0c2d4a; padding: 1px 6px; font-weight: 700; font-size: 10px; text-transform: uppercase; }
    .cap-title { font-weight: 700; margin-bottom: 3px; }
    .cap-meta { color: #505a5f; font-size: 10.5px; margin-top: 2px; }
    @media print {
      body { padding: 0; }
      .print-bar { display: none; }
    }
  </style>
</head>
<body>
  <div class="print-bar">
    <span><strong>Anexo Fotográfico listo para PDF</strong> — Total: ${entries.length} fotografía(s).</span>
    <button type="button" class="print-btn" onclick="window.print()">Imprimir / Guardar como PDF</button>
  </div>
  <header>
    <h1>ANEXO FOTOGRÁFICO — RELEVAMIENTO PERICIAL MECÁNICO</h1>
    <div class="meta">
      <div><strong>Expediente:</strong> ${escapeHtml(m.expediente)}</div>
      <div><strong>ID Relevamiento:</strong> ${escapeHtml(relevamiento.id)}</div>
      <div><strong>Domicilio:</strong> ${escapeHtml(m.domicilio)}</div>
      <div><strong>Fecha / Horario:</strong> ${escapeHtml(m.fecha)} | ${escapeHtml(m.horaInicio)}</div>
      <div><strong>Consultor Técnico:</strong> ${escapeHtml(m.consultor)}</div>
      <div><strong>Total de registros:</strong> ${entries.length} fotografía(s)</div>
    </div>
  </header>
  ${entries.length ? `<div class="grid">${cards.join('')}</div>` : `<p>No hay fotografías registradas aún en este relevamiento.</p>`}
</body>
</html>`;
}

export function downloadBlobFile(content, filename, mimeType = 'text/plain;charset=utf-8') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
