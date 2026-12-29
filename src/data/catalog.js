// Catálogo oficial preservado íntegramente desde Relevamiento_Pericial_-_San_Luis_259_(5_Hojas).html

export const SECTORS = [
  { id: 'A', sheet: 2, title: 'Sector A — Hornos, Zorras y Cocción', subtitle: 'Ítems 1 al 5 · Equipos térmicos principales y carros' },
  { id: 'B', sheet: 2, title: 'Sector B — Sobadoras y Amasadoras', subtitle: 'Ítems 6 al 10 · Laminación y amasado de masa' },
  { id: 'C', sheet: 2, title: 'Sector C — Armadoras, Batidoras y Rebolladoras', subtitle: 'Ítems 11 al 14 · Armado, batido y división' },
  { id: 'D', sheet: 3, title: 'Sector D — Equipos de Frío, Cámaras y Exhibición', subtitle: 'Ítems 15 al 17 · Refrigeración y conservación' },
  { id: 'E', sheet: 3, title: 'Sector E — Cortadoras, Ralladoras, Balanzas y Térmicos', subtitle: 'Ítems 18 al 23 · Corte, pesaje y agua caliente' },
  { id: 'F', sheet: 3, title: 'Sector F — Equipos Menores, Seguridad y Tableros Eléctricos', subtitle: 'Ítems 24 al 26 · Gastronomía menor, matafuegos e instalación' },
  {
    id: 'ADICIONAL',
    sheet: 3,
    title: 'Equipos Adicionales — No enlistados en inventario base',
    subtitle: 'Ítems incorporados durante la inspección de campo',
    isAdditionalSector: true
  }
];

export const EQUIPMENT_CATALOG = [
  {
    id: 'eq-01', num: 1, sector: 'A',
    name: 'Horno de mampostería a gas',
    antecedent: 'Estructura fija del inmueble · Acta 2005 / Contrato 2008',
    detail: 'Verificar estado de mampostería refractaria, quemadores, llaves de paso de gas, chimenea y tiraje.'
  },
  {
    id: 'eq-02', num: 2, sector: 'A',
    name: 'Hornos rotativos (ROTAR-Balaguer, RETONDARO, Argental RAB2-4565)',
    antecedent: 'Facturas 1981–1993 / DDJJ Esc. 371/2021',
    detail: 'Identificar marca/modelo real existente, placa de fabricación, motorreductor, quemador, tablero eléctrico, vidrio y burletes.'
  },
  {
    id: 'eq-03', num: 3, sector: 'A',
    name: 'Horno convector Turbo-hot',
    antecedent: 'DDJJ Esc. 371/2021',
    detail: 'Verificar presencia física, turbinas de convección, resistencias o quemador, panel de comando y cierre de puerta.'
  },
  {
    id: 'eq-04', num: 4, sector: 'A',
    name: 'Horno Bumer con fermentador',
    antecedent: 'DDJJ Esc. 371/2021',
    detail: 'Verificar cámara de cocción superior y fermentadora inferior, generador de vapor, tableros y estado de corrosión.'
  },
  {
    id: 'eq-05', num: 5, sector: 'A',
    name: 'Zorras / latas / moldes',
    antecedent: 'Acta 2005 / Anexo I 2008 / DDJJ Esc. 371/2021',
    detail: 'Cuantificar zorras metálicas, estado de ruedas, soldaduras y grado de oxidación/suciedad en latas y moldes.'
  },
  {
    id: 'eq-06', num: 6, sector: 'B',
    name: 'Sobadora PIT N.° 1.228.533',
    antecedent: 'PREEXISTENTE — Anexo I Contrato 2008/2011 (propiedad del local)',
    detail: 'Cotejar placa N.° 1.228.533; relevar cilindros laminadores, engranajes, motor eléctrico, correas y resguardos.'
  },
  {
    id: 'eq-07', num: 7, sector: 'B',
    name: 'Sobadoras Balaguer / Argental / MPZ',
    antecedent: 'Facturas 1981–1993 / DDJJ Esc. 371/2021',
    detail: 'Registrar marca y serie real presente, picaduras en rodillos, caja de reducción, mesas de apoyo y motorización.'
  },
  {
    id: 'eq-08', num: 8, sector: 'B',
    name: 'Amasadoras RG y Borghi',
    antecedent: 'Amasadora RG PREEXISTENTE Anexo I 2008/2011 · Borghi DDJJ',
    detail: 'Diferenciar unidad RG preexistente de Borghi; verificar batea, brazo amasador, corona, sinfín y motor.'
  },
  {
    id: 'eq-09', num: 9, sector: 'B',
    name: 'Amasadora Siam 9 bolsas',
    antecedent: 'Facturas históricas 1981–1993 / DDJJ Esc. 371/2021',
    detail: 'Equipo de gran porte y alta antigüedad; relevar batea, transmisión mecánica, tapa/reja y motor trifásico.'
  },
  {
    id: 'eq-10', num: 10, sector: 'B',
    name: 'Amasadoras Balaguer / Argental MB200 / MPZ',
    antecedent: 'Facturas 1981–1993 / DDJJ Esc. 371/2021',
    detail: 'Identificar unidades existentes (espiral o brazo), temporizadores, tableros de mando, correas y estado de batea.'
  },
  {
    id: 'eq-11', num: 11, sector: 'C',
    name: 'Armadora de pan y GT-38 / Medialunera CIM',
    antecedent: 'DDJJ Esc. 371/2021',
    detail: 'Inspeccionar lonas/paños transportadores (resecamiento o rotura por inactividad), rodillos de armado, tolva y motor.'
  },
  {
    id: 'eq-12', num: 12, sector: 'C',
    name: 'Batidora Haward 25 lts',
    antecedent: 'Facturas históricas / DDJJ Esc. 371/2021',
    detail: 'Verificar existencia de bowl de acero inoxidable, paletas/batidores, caja selectora de marchas y motor.'
  },
  {
    id: 'eq-13', num: 13, sector: 'C',
    name: 'Batidoras MPZ / de pie / de mano',
    antecedent: 'DDJJ Esc. 371/2021',
    detail: 'Consignar cantidad y tipo hallado, estado de carcasa, eje planetario, engranajes, cableado y accesorios.'
  },
  {
    id: 'eq-14', num: 14, sector: 'C',
    name: 'Rebolladoras Argental / cinta / espiral y Cortadora PIT',
    antecedent: 'Anexo I 2008 / DDJJ Esc. 371/2021',
    detail: 'Inspeccionar divisora/cortadora PIT y rebolladora (cinta o espiral Argental), teflón, cuchillas y transmisión.'
  },
  {
    id: 'eq-15', num: 15, sector: 'D',
    name: 'Heladera KIN (Acrmametic N.° 30.194) y Equipo cámara Acrmametic 1 HP',
    antecedent: 'PREEXISTENTE — Heladera KIN Anexo I 2008/2011 · Revisar motor exterior y cables cortados',
    detail: 'Verificar gabinete KIN, motocompresor Acrmametic N.° 30.194 y equipo exterior 1 HP (cables cortados o falta de unidad).'
  },
  {
    id: 'eq-16', num: 16, sector: 'D',
    name: 'Cámaras Costan-Market / inox. 88 latas / puerta batiente',
    antecedent: 'Acta 2005 / DDJJ Esc. 371/2021',
    detail: 'Relevar paneles aislantes, herrajes de puerta batiente, burletes, evaporadores internos y cañerías frigoríficas.'
  },
  {
    id: 'eq-17', num: 17, sector: 'D',
    name: 'Exhibidoras y Freezers (Tecwo, Gafa, Whirlpool, Glaciar / Kayiki)',
    antecedent: 'DDJJ Esc. 371/2021',
    detail: 'Contabilizar equipos hallados por marca, verificar vidrios, compresores, termostatos y corrosión inferior.'
  },
  {
    id: 'eq-18', num: 18, sector: 'E',
    name: 'Cortadora de fiambre Braida N.° 15.824 vs. Marani',
    antecedent: 'Braida PREEXISTENTE Anexo I 2008/2011 vs. Marani DDJJ',
    detail: 'Cotejar placa N.° 15.824 (Braida) o eventual unidad Marani; inspeccionar cuchilla, afilador, carro y motor.'
  },
  {
    id: 'eq-19', num: 19, sector: 'E',
    name: 'Ralladoras de pan PIT',
    antecedent: 'Acta 2005 / DDJJ Esc. 371/2021',
    detail: 'Verificar tambor rallador, tolva, motor eléctrico, ficha/cableado y grado de corrosión estructural.'
  },
  {
    id: 'eq-20', num: 20, sector: 'E',
    name: 'Peladora Argental N.° 264 y Rebanadora Simpa / Descortezadora',
    antecedent: 'Facturas históricas / DDJJ Esc. 371/2021',
    detail: 'Cotejar placa N.° 264; revisar hojas de sierra en rebanadora Simpa, rodillos y motores.'
  },
  {
    id: 'eq-21', num: 21, sector: 'E',
    name: 'Balanza Altamira 15 kg / Kretz Novel 3000',
    antecedent: 'DDJJ Esc. 371/2021',
    detail: 'Constatar presencia en salón de ventas, estado de display, teclado, plato inoxidable y cable de alimentación.'
  },
  {
    id: 'eq-22', num: 22, sector: 'E',
    name: 'Báscula manual sin pesas',
    antecedent: 'Acta 2005 / Inventario histórico',
    detail: 'Verificar plataforma, brazo graduado, mecanismo de palancas y ausencia de juego de pesas.'
  },
  {
    id: 'eq-23', num: 23, sector: 'E',
    name: 'Calefón Longvie 20 lts y Quemadores / Mueble latero PIT',
    antecedent: 'Instalación inmueble / DDJJ Esc. 371/2021',
    detail: 'Inspeccionar calefón en sanitarios/cuadra (conexiones, serpentina), quemadores sueltos y mueble latero PIT.'
  },
  {
    id: 'eq-24', num: 24, sector: 'F',
    name: 'Equipos menores y gastronomía (Imepa, Lipari, Ing. Gastronómica, Micheluzzi, Sol Real, Rilo, Mónaco, Gatti, Anion)',
    antecedent: 'DDJJ Esc. 371/2021',
    detail: 'Detallar en observaciones los artefactos menores hallados (freidoras, anafes, extractores, mesadas, etc.) y su estado.'
  },
  {
    id: 'eq-25', num: 25, sector: 'F',
    name: 'Matafuegos',
    antecedent: 'Seguridad edilicia / Habilitación comercial',
    detail: 'Registrar cantidad de cilindros, clase, lectura de manómetro, oblea/vencimiento de carga y manguera.'
  },
  {
    id: 'eq-26', num: 26, sector: 'F',
    name: 'Tableros eléctricos trifásicos y grupo de capacitores',
    antecedent: 'Instalación eléctrica / Acta 2005 / Acta 2024',
    detail: 'Verificar tablero general, seccionales y banco de capacitores; relevar faltantes de térmicas, disyuntores y cables cortados.'
  }
];

export const ENV_INDICIOS_OPTIONS = [
  'Polvo espeso acumulado en superficies y motores',
  'Telas de araña en máquinas, techos y tableros',
  'Humedad ambiente / filtraciones en techos o muros',
  'Restos secos antiguos / grasa solidificada de larga data',
  'Desorden / abandono evidente sin actividad reciente',
  'Candados reemplazados en inspección judicial 30/11/2026'
];

export const SIGNS_OPTIONS = [
  'Óxido superficial',
  'Corrosión profunda / picaduras',
  'Polvo y telas de araña',
  'Grasa seca / residuos antiguos',
  'Desgaste mecánico prolongado',
  'Humedad / sulfatación'
];

export const MISSING_OPTIONS = [
  'Cables cortados / arrancados',
  'Falta motor / compresor',
  'Sin tablero / térmicas / contactores',
  'Faltan piezas / tapas / correas',
  'Equipo desarmado / desmantelado',
  'Vidrios o burletes rotos/faltantes'
];

export const QUICK_OBS_CHIPS = [
  'Placa ilegible o ausente',
  'Corrosión compatible con >5 años de inactividad',
  'Preexistente Anexo I Contrato 2008',
  'Sin motor / cables cortados',
  'No hallado en el local durante el recorrido',
  'Motor bloqueado / sin giro',
  'Tablero sin térmicas ni contactores',
  'Sin correas / transmisión incompleta',
  'Óxido perforante / picaduras severas'
];

export const PHOTO_LABELS = ['General', 'Placa-Serie', 'Daño-Faltante'];

export const INMUEBLE_PHOTO_ID = 'INMUEBLE';
export const INMUEBLE_PHOTO_LABELS = [
  'Frente/Acceso',
  'Medidores/Servicios',
  'Ambiente/Abandono',
  'Filtraciones/Edilicio'
];

export const DEFAULT_CLAUSES = [
  {
    id: 'cl-1',
    title: '1. Imposibilidad de pruebas dinámicas y operativas',
    text: 'Durante el relevamiento efectuado el 29/12/2026 en calle San Luis N.° 259 se constató la ausencia de suministro eléctrico activo (fuerza motriz trifásica y monofásica) y de suministro de gas natural industrial, sumado a tableros intervenidos, faltantes de térmicas/contactores o cables cortados en distintos sectores. En consecuencia, resulta técnicamente imposible ejecutar pruebas dinámicas de marcha, verificación de motores bajo carga, encendido de quemadores o comprobación de rendimiento frigorífico.'
  },
  {
    id: 'cl-2',
    title: '2. Limitación de atribución causal y temporal',
    text: 'La inspección practicada el 29/12/2026 permite describir el estado físico actual de los equipos, pero no resulta idónea, por sí sola, para determinar con certeza el momento exacto de ocurrencia ni la autoría de los deterioros observados. Ante la ausencia de registros históricos verificables en el acto (actas de entrega detalladas recientes, historial de mantenimientos preventivos, partes de falla), subsiste incertidumbre técnica sobre la secuencia causal.'
  },
  {
    id: 'cl-3',
    title: '3. Hipótesis alternativas e insuficiencia probatoria',
    text: 'Los hallazgos relevados (corrosión superficial y profunda, óxido, polvo acumulado, telas de araña, desgaste mecánico severo y falta de respuesta eléctrica) resultan compatibles con escenarios concurrentes: elevada antigüedad de fabricación (facturas 1981–1993), inactividad prolongada y cese operativo desde 2020/2021, condiciones ambientales del inmueble y deficiencias operativas o de mantenimiento previas. Con los elementos constatados en el acto no es posible descartar fundadamente hipótesis alternativas ni asignar el daño de manera unívoca a una intervención específica.'
  },
  {
    id: 'cl-4',
    title: '4. Referencia al marco contractual (sin juicio jurídico)',
    text: 'Se deja constancia técnica de la existencia de previsiones contractuales relativas al deber de conservación en cabeza del locatario (Contrato del 21/04/2008 y Anexo I), cuyo alcance y exigibilidad jurídica competen exclusivamente a V.S. Desde la óptica estrictamente de ingeniería mecánica, el informe se limita a consignar los indicios físicos compatibles o incompatibles con tareas regulares de resguardo, limpieza y mantenimiento.'
  }
];

export const DEFAULT_META = {
  expediente: 'Expte. N.° 4528/26 — OGA en Documentos y Locaciones N.° 2 (vinculado 1716/24 y 1553/25)',
  domicilio: 'Calle San Luis N.° 259, San Miguel de Tucumán (Padrón 7773 · Mat. S-06286)',
  fecha: '2026-12-29',
  horaInicio: '10:00 hs — En curso',
  consultor: 'Ing. Mec. Carlos Emmanuel Nahas — MP COPIT 11020 (CUIL 20-33971852-1)',
  peritoOficial: '',
  asistentes: ''
};

export const DEFAULT_ENV = {
  electricidad: '',
  gas: '',
  agua: '',
  iluminacion: '',
  indicios: [],
  observaciones: ''
};

export const DEFAULT_CLOSING = {
  reparacionNota: 'Sin suministro de energía eléctrica ni gas y ante equipos desarmados o con 30–45 años de antigüedad, no resulta técnicamente riguroso presupuestar reparaciones funcionales sin previo desarme en taller. En caso de estimar valores de reposición, corresponde considerar maquinaria usada de tecnología y antigüedad equivalente (no equipos nuevos 0 km).',
  peritoObs: '',
  notasCierre: ''
};

export function buildDefaultClausesMap() {
  const map = {};
  for (const c of DEFAULT_CLAUSES) {
    map[c.id] = { included: true, text: c.text };
  }
  return map;
}
