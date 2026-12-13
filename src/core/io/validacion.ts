import type { Proyecto } from '../model/tipos.ts';
import { ErrorArchivoProyecto } from './errores.ts';

type Objeto = Record<string, unknown>;

export function esObjeto(valor: unknown): valor is Objeto {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

const ESTADOS = ['existente', 'nuevo', 'retirar'];
const FUNCIONES = ['L1', 'L2', 'L3', 'N', 'PE', 'PEN'];
const ESQUEMAS_TIERRA = [null, 'TT', 'IT', 'TN-S', 'TN-C', 'TN-C-S'];
const FASES = ['L1', 'L2', 'L3'];
const TIPOS_CONDUCTO = ['aislante_liviano', 'aislante_mediano', 'aislante_pesado', 'metalico_liviano', 'metalico_pesado'];
const TIPOS_CIRCUITO = ['iluminacion', 'tomacorrientes', 'uso_especifico', 'motor', 'alimentador', 'otro', 'linea_general'];
const DESTINOS = [null, 'vivienda', 'comercio', 'industria', 'otro'];
const TERMINALES = ['puntera', 'ojal', 'horquilla', 'pin', 'ninguno'];
/** Más errores que esto no ayudan a nadie: se corta la lista. */
const MAX_ERRORES = 25;

/** Junta errores con la ruta del dato ("tableros[0].estado"). */
class Revision {
  readonly errores: string[] = [];

  agregar(ruta: string, problema: string): void {
    if (this.errores.length < MAX_ERRORES) this.errores.push(`"${ruta}" ${problema}.`);
  }

  objeto(valor: unknown, ruta: string): Objeto | null {
    if (esObjeto(valor)) return valor;
    this.agregar(ruta, 'falta o no es un objeto');
    return null;
  }

  lista(valor: unknown, ruta: string): unknown[] {
    if (Array.isArray(valor)) return valor;
    this.agregar(ruta, 'tiene que ser una lista');
    return [];
  }

  texto(valor: unknown, ruta: string): void {
    if (typeof valor !== 'string') this.agregar(ruta, 'tiene que ser texto');
  }

  textoOpcional(valor: unknown, ruta: string): void {
    if (valor !== undefined) this.texto(valor, ruta);
  }

  numero(valor: unknown, ruta: string): void {
    if (typeof valor !== 'number' || !Number.isFinite(valor)) this.agregar(ruta, 'tiene que ser un número');
  }

  numeroOpcional(valor: unknown, ruta: string): void {
    if (valor !== undefined) this.numero(valor, ruta);
  }

  /** Número o null (dato todavía no cargado). */
  numeroONull(valor: unknown, ruta: string): void {
    if (valor !== null) this.numero(valor, ruta);
  }

  opcion(valor: unknown, ruta: string, opciones: readonly unknown[]): void {
    if (!opciones.includes(valor)) {
      this.agregar(ruta, `tiene que ser ${opciones.map((o) => JSON.stringify(o)).join(', ')}`);
    }
  }

  /** CLAUDE.md: todo elemento eléctrico lleva `estado`. */
  estado(elemento: Objeto, ruta: string): void {
    this.opcion(elemento['estado'], `${ruta}.estado`, ESTADOS);
  }
}

function revisarExtremo(r: Revision, valor: unknown, ruta: string): void {
  const e = r.objeto(valor, ruta);
  if (!e) return;
  if (e['tipo'] === 'borne') {
    r.texto(e['elementoId'], `${ruta}.elementoId`);
    r.texto(e['borneId'], `${ruta}.borneId`);
  } else if (e['tipo'] === 'salida') {
    r.texto(e['circuitoId'], `${ruta}.circuitoId`);
  } else if (e['tipo'] !== 'entrada') {
    r.agregar(`${ruta}.tipo`, 'tiene que ser "borne", "salida" o "entrada"');
  }
}

function revisarTablero(r: Revision, valor: unknown, ruta: string): void {
  const t = r.objeto(valor, ruta);
  if (!t) return;
  r.texto(t['id'], `${ruta}.id`);
  r.texto(t['nombre'], `${ruta}.nombre`);
  r.opcion(t['tipo'], `${ruta}.tipo`, ['general', 'seccional']);
  r.estado(t, ruta);
  r.numero(t['factorSimultaneidad'], `${ruta}.factorSimultaneidad`);

  if (t['alimentacion'] !== undefined) {
    const a = r.objeto(t['alimentacion'], `${ruta}.alimentacion`);
    if (a) {
      r.texto(a['desdeTableroId'], `${ruta}.alimentacion.desdeTableroId`);
      r.texto(a['dispositivoId'], `${ruta}.alimentacion.dispositivoId`);
      r.texto(a['circuitoId'], `${ruta}.alimentacion.circuitoId`);
    }
  }
  if (t['ordenManual'] !== undefined) {
    r.lista(t['ordenManual'], `${ruta}.ordenManual`).forEach((v, i) => r.texto(v, `${ruta}.ordenManual[${i}]`));
  }

  const g = r.objeto(t['gabinete'], `${ruta}.gabinete`);
  if (g) {
    r.numero(g['filas'], `${ruta}.gabinete.filas`);
    r.numero(g['modulosPorFila'], `${ruta}.gabinete.modulosPorFila`);
    r.opcion(g['montaje'], `${ruta}.gabinete.montaje`, ['embutir', 'exterior']);
    if (g['dimMm'] !== null) {
      const d = r.objeto(g['dimMm'], `${ruta}.gabinete.dimMm`);
      if (d) for (const k of ['ancho', 'alto', 'prof']) r.numero(d[k], `${ruta}.gabinete.dimMm.${k}`);
    }
  }

  r.lista(t['rieles'], `${ruta}.rieles`).forEach((v, i) => {
    const riel = r.objeto(v, `${ruta}.rieles[${i}]`);
    if (riel) {
      r.texto(riel['id'], `${ruta}.rieles[${i}].id`);
      r.numero(riel['fila'], `${ruta}.rieles[${i}].fila`);
      r.numero(riel['modulos'], `${ruta}.rieles[${i}].modulos`);
    }
  });

  r.lista(t['dispositivos'], `${ruta}.dispositivos`).forEach((v, i) => {
    const rd = `${ruta}.dispositivos[${i}]`;
    const d = r.objeto(v, rd);
    if (!d) return;
    r.texto(d['id'], `${rd}.id`);
    r.texto(d['catalogoId'], `${rd}.catalogoId`);
    r.numero(d['modulo'], `${rd}.modulo`);
    if (d['rielId'] !== null) r.texto(d['rielId'], `${rd}.rielId`);
    else {
      // Fuera del riel: posición contra el fondo del gabinete.
      const f = r.objeto(d['fondo'], `${rd}.fondo`);
      if (f) {
        r.numero(f['xMm'], `${rd}.fondo.xMm`);
        r.numero(f['yMm'], `${rd}.fondo.yMm`);
        r.opcion(f['vertical'], `${rd}.fondo.vertical`, [true, false]);
      }
    }
    r.estado(d, rd);
    r.objeto(d['params'], `${rd}.params`);
  });

  r.lista(t['peines'], `${ruta}.peines`).forEach((v, i) => {
    const rp = `${ruta}.peines[${i}]`;
    const pe = r.objeto(v, rp);
    if (!pe) return;
    r.texto(pe['id'], `${rp}.id`);
    r.texto(pe['catalogoId'], `${rp}.catalogoId`);
    r.texto(pe['rielId'], `${rp}.rielId`);
    r.numero(pe['modulo'], `${rp}.modulo`);
    r.numero(pe['largoModulos'], `${rp}.largoModulos`);
    r.opcion(pe['lado'], `${rp}.lado`, ['superior', 'inferior']);
    r.numeroONull(pe['seccionEquivalenteMm2'], `${rp}.seccionEquivalenteMm2`);
    r.estado(pe, rp);
  });

  r.lista(t['conductores'], `${ruta}.conductores`).forEach((v, i) => {
    const rc = `${ruta}.conductores[${i}]`;
    const c = r.objeto(v, rc);
    if (!c) return;
    r.texto(c['id'], `${rc}.id`);
    revisarExtremo(r, c['desde'], `${rc}.desde`);
    revisarExtremo(r, c['hasta'], `${rc}.hasta`);
    r.opcion(c['funcion'], `${rc}.funcion`, FUNCIONES);
    r.estado(c, rc);
    r.numero(c['seccionMm2'], `${rc}.seccionMm2`);
    if (c['color'] !== null) r.texto(c['color'], `${rc}.color`);
    r.opcion(c['terminalDesde'], `${rc}.terminalDesde`, TERMINALES);
    r.opcion(c['terminalHasta'], `${rc}.terminalHasta`, TERMINALES);
  });
}

function revisarCircuito(r: Revision, valor: unknown, ruta: string): void {
  const c = r.objeto(valor, ruta);
  if (!c) return;
  r.texto(c['id'], `${ruta}.id`);
  r.texto(c['nombre'], `${ruta}.nombre`);
  r.estado(c, ruta);
  r.texto(c['tableroId'], `${ruta}.tableroId`);
  r.opcion(c['tipo'], `${ruta}.tipo`, TIPOS_CIRCUITO);
  r.textoOpcional(c['alimentaTableroId'], `${ruta}.alimentaTableroId`);
  r.lista(c['fases'], `${ruta}.fases`).forEach((f, i) => r.opcion(f, `${ruta}.fases[${i}]`, FASES));
  // Datos eléctricos: null = todavía no cargado.
  for (const k of ['potenciaW', 'cosPhi', 'factorDemanda', 'agrupamiento', 'tempAmbienteC']) {
    r.numeroONull(c[k], `${ruta}.${k}`);
  }
  if (c['metodoInstalacion'] !== null) r.texto(c['metodoInstalacion'], `${ruta}.metodoInstalacion`);
  r.opcion(c['aislacion'], `${ruta}.aislacion`, [null, 'PVC', 'XLPE']);
  r.opcion(c['conductoresCargados'], `${ruta}.conductoresCargados`, [null, 2, 3]);
  r.numeroOpcional(c['seccionForzadaMm2'], `${ruta}.seccionForzadaMm2`);

  const l = r.objeto(c['longitud'], `${ruta}.longitud`);
  if (l) {
    if (l['modo'] === 'manual') r.numeroONull(l['m'], `${ruta}.longitud.m`);
    else if (l['modo'] !== 'planta') r.agregar(`${ruta}.longitud.modo`, 'tiene que ser "manual" o "planta"');
  }

  // Planilla del cap. XXIV (esquema v7).
  r.texto(c['receptores'], `${ruta}.receptores`);
  r.opcion(c['tipoReceptor'], `${ruta}.tipoReceptor`, [null, 'resistivo', 'inductivo', 'capacitivo']);
  r.opcion(c['comando'], `${ruta}.comando`, [null, 'manual', 'automatico']);
  r.texto(c['elementoArranque'], `${ruta}.elementoArranque`);
  const co = r.objeto(c['conducto'], `${ruta}.conducto`);
  if (co) {
    r.texto(co['material'], `${ruta}.conducto.material`);
    r.texto(co['emplazamiento'], `${ruta}.conducto.emplazamiento`);
  }
}

/** Punta de un ducto (esquema v13). */
function revisarExtremoDucto(r: Revision, valor: unknown, ruta: string): void {
  const e = r.objeto(valor, ruta);
  if (!e) return;
  if (e['tipo'] === 'tablero') {
    r.texto(e['tableroId'], `${ruta}.tableroId`);
    r.opcion(e['entrada'], `${ruta}.entrada`, [null, 'superior', 'inferior', 'izquierda', 'derecha']);
  } else if (e['tipo'] !== 'icp' && e['tipo'] !== 'instalacion') {
    r.agregar(`${ruta}.tipo`, 'tiene que ser "icp", "tablero" o "instalacion"');
  }
}

function revisarDucto(r: Revision, valor: unknown, ruta: string): void {
  const d = r.objeto(valor, ruta);
  if (!d) return;
  r.texto(d['id'], `${ruta}.id`);
  r.texto(d['nombre'], `${ruta}.nombre`);
  r.estado(d, ruta);
  revisarExtremoDucto(r, d['desde'], `${ruta}.desde`);
  revisarExtremoDucto(r, d['hasta'], `${ruta}.hasta`);
  if (d['tipo'] !== null) r.opcion(d['tipo'], `${ruta}.tipo`, TIPOS_CONDUCTO);
  r.numeroONull(d['diametroMm'], `${ruta}.diametroMm`);
  r.numeroONull(d['largoM'], `${ruta}.largoM`);
  r.lista(d['circuitoIds'], `${ruta}.circuitoIds`).forEach((x, i) => r.texto(x, `${ruta}.circuitoIds[${i}]`));
}

function revisarPunto(r: Revision, v: unknown, ruta: string): void {
  if (!Array.isArray(v) || v.length !== 2 || !v.every((x) => typeof x === 'number' && Number.isFinite(x))) {
    r.agregar(ruta, 'tiene que ser un punto [x, y]');
  }
}

/** Geometría de una entidad de la planta (esquema v8). */
function revisarEntidad(r: Revision, valor: unknown, ruta: string): void {
  const e = r.objeto(valor, ruta);
  if (!e) return;
  r.texto(e['id'], `${ruta}.id`);
  r.texto(e['capaId'], `${ruta}.capaId`);
  const pos = (k: string) => revisarPunto(r, e[k], `${ruta}.${k}`);
  const num = (k: string) => r.numero(e[k], `${ruta}.${k}`);
  switch (e['tipo']) {
    case 'linea':
      pos('a');
      pos('b');
      break;
    case 'polilinea':
      r.lista(e['puntos'], `${ruta}.puntos`).forEach((x, i) => revisarPunto(r, x, `${ruta}.puntos[${i}]`));
      if (typeof e['cerrada'] !== 'boolean') r.agregar(`${ruta}.cerrada`, 'tiene que ser true o false');
      break;
    case 'arco':
      pos('centro');
      ['radio', 'inicio', 'fin'].forEach(num);
      break;
    case 'circulo':
      pos('centro');
      num('radio');
      break;
    case 'texto':
      pos('pos');
      r.texto(e['texto'], `${ruta}.texto`);
      ['altura', 'rotacion'].forEach(num);
      break;
    case 'muro':
      pos('a');
      pos('b');
      num('espesor');
      break;
    case 'cota':
      pos('a');
      pos('b');
      ['desplazamiento', 'altura'].forEach(num);
      break;
    case 'sombreado':
      r.lista(e['contornos'], `${ruta}.contornos`).forEach((c, i) =>
        r.lista(c, `${ruta}.contornos[${i}]`).forEach((x, j) => revisarPunto(r, x, `${ruta}.contornos[${i}][${j}]`)),
      );
      if (typeof e['solido'] !== 'boolean') r.agregar(`${ruta}.solido`, 'tiene que ser true o false');
      break;
    default:
      r.agregar(`${ruta}.tipo`, 'tiene que ser "linea", "polilinea", "arco", "circulo", "texto", "muro", "cota" o "sombreado"');
  }
}

function revisarPlanta(r: Revision, valor: unknown): void {
  const p = r.objeto(valor, 'planta');
  if (!p) return;
  r.opcion(p['unidadesDxf'], 'planta.unidadesDxf', ['mm', 'cm', 'm', 'in', 'ft']);
  r.numero(p['escalaAMetros'], 'planta.escalaAMetros');
  r.lista(p['capas'], 'planta.capas').forEach((v, i) => {
    const c = r.objeto(v, `planta.capas[${i}]`);
    if (!c) return;
    for (const k of ['id', 'nombre', 'color']) r.texto(c[k], `planta.capas[${i}].${k}`);
    for (const k of ['visible', 'bloqueada']) {
      if (typeof c[k] !== 'boolean') r.agregar(`planta.capas[${i}].${k}`, 'tiene que ser true o false');
    }
  });
  r.lista(p['entidades'], 'planta.entidades').forEach((v, i) => revisarEntidad(r, v, `planta.entidades[${i}]`));
  r.lista(p['simbolos'], 'planta.simbolos').forEach((v, i) => {
    const s = r.objeto(v, `planta.simbolos[${i}]`);
    const ruta = `planta.simbolos[${i}]`;
    if (s) {
      r.texto(s['id'], `${ruta}.id`);
      r.opcion(s['tipo'], `${ruta}.tipo`, ['tablero', 'toma', 'luz', 'llave_1', 'llave_2', 'llave_combinada', 'caja_paso']);
      revisarPunto(r, s['pos'], `${ruta}.pos`);
      r.numero(s['rot'], `${ruta}.rot`);
      r.textoOpcional(s['circuitoId'], `${ruta}.circuitoId`);
      r.textoOpcional(s['tableroId'], `${ruta}.tableroId`);
      r.estado(s, ruta);
    }
  });
  r.lista(p['trazados'], 'planta.trazados').forEach((v, i) => {
    const t = r.objeto(v, `planta.trazados[${i}]`);
    const ruta = `planta.trazados[${i}]`;
    if (t) {
      r.texto(t['id'], `${ruta}.id`);
      r.texto(t['circuitoId'], `${ruta}.circuitoId`);
      const puntos = r.lista(t['puntos'], `${ruta}.puntos`);
      puntos.forEach((x, k) => revisarPunto(r, x, `${ruta}.puntos[${k}]`));
      if (Array.isArray(t['puntos']) && puntos.length < 2) r.agregar(`${ruta}.puntos`, 'tiene que tener al menos dos puntos');
      r.estado(t, ruta);
    }
  });
  r.numero(p['tamanoSimbolosM'], 'planta.tamanoSimbolosM');
  if (typeof p['tamanoSimbolosM'] === 'number' && !(p['tamanoSimbolosM'] > 0)) r.agregar('planta.tamanoSimbolosM', 'tiene que ser mayor que 0');
}

/**
 * Validación estructural de un proyecto ya migrado a la versión actual: forma
 * de los datos y `estado` en cada elemento eléctrico. Las reglas eléctricas
 * (un solo tablero general, sin ciclos, etc.) se revisan aparte, en
 * core/topologia/distribucion.ts, porque el usuario las corrige en la app.
 */
export function validarProyecto(datos: Objeto): Proyecto {
  const r = new Revision();

  const meta = r.objeto(datos['meta'], 'meta');
  if (meta) {
    r.texto(meta['nombre'], 'meta.nombre');
    r.texto(meta['fecha'], 'meta.fecha');
    r.opcion(meta['tipoProyecto'], 'meta.tipoProyecto', ['obra_nueva', 'reforma']);
    for (const k of ['cliente', 'direccion', 'autor']) r.textoOpcional(meta[k], `meta.${k}`);
    r.opcion(meta['destino'], 'meta.destino', DESTINOS);
  }

  const s = r.objeto(datos['suministro'], 'suministro');
  if (s) {
    r.opcion(s['tipo'], 'suministro.tipo', ['monofasico', 'trifasico']);
    r.opcion(s['esquemaTierra'], 'suministro.esquemaTierra', ESQUEMAS_TIERRA);
    r.numero(s['tensionFN'], 'suministro.tensionFN');
    r.numero(s['tensionFF'], 'suministro.tensionFF');
    r.opcion(s['frecuencia'], 'suministro.frecuencia', [50]);
    r.numeroOpcional(s['potenciaContratadaKW'], 'suministro.potenciaContratadaKW');
    r.numeroONull(s['inIcpA'], 'suministro.inIcpA');
    const fases = r.lista(s['fasesMonofasico'], 'suministro.fasesMonofasico');
    fases.forEach((f, i) => r.opcion(f, `suministro.fasesMonofasico[${i}]`, ['L1', 'L2', 'L3']));
    if (Array.isArray(s['fasesMonofasico']) && (fases.length < 1 || fases.length > 2 || new Set(fases).size !== fases.length)) {
      r.agregar('suministro.fasesMonofasico', 'tiene que tener una o dos fases distintas');
    }
  }

  r.lista(datos['tableros'], 'tableros').forEach((t, i) => revisarTablero(r, t, `tableros[${i}]`));
  r.lista(datos['circuitos'], 'circuitos').forEach((c, i) => revisarCircuito(r, c, `circuitos[${i}]`));
  r.lista(datos['ductos'], 'ductos').forEach((d, i) => revisarDucto(r, d, `ductos[${i}]`));
  revisarPlanta(r, datos['planta']);

  const config = r.objeto(datos['config'], 'config');
  if (config) {
    r.numero(config['margenLongitudPct'], 'config.margenLongitudPct');
    r.numero(config['desperdicioCablePct'], 'config.desperdicioCablePct');
    r.opcion(config['esquemaColoresPunteras'], 'config.esquemaColoresPunteras', ['DIN46228', 'FR']);
  }

  if (r.errores.length > 0) {
    const corte = r.errores.length >= MAX_ERRORES ? '\n- (hay más problemas)' : '';
    throw new ErrorArchivoProyecto(`El archivo no es un proyecto válido:\n- ${r.errores.join('\n- ')}${corte}`);
  }
  return datos as unknown as Proyecto;
}
