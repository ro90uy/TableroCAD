/**
 * Ductos (RBT cap. IV): con los conductores de todos sus circuitos se
 * verifica la ocupación (Tablas I a V) y la cantidad de circuitos (Tabla VI),
 * y sale el diámetro mínimo. También se revisan los extremos del ducto de la
 * línea general (ICP → tablero general) y de los alimentadores (tablero →
 * seccional), y el agrupamiento de cada circuito para su Iz.
 *
 * Ocupación con secciones distintas: cada conductor ocupa 1/N del conducto
 * (N = los que entran de su sección en ese diámetro, según la tabla) y la suma
 * no puede pasar de 1. Con una sola sección da exactamente la tabla
 * (interpretación decidida por Rodrigo; ver conductos.json).
 */
import type { Circuito, Ducto, ExtremoDucto, Id, Proyecto } from '../model/tipos.ts';
import { circuitosPorConducto, tablaConducto } from '../norma/consultas.ts';
import { fmt } from '../norma/dato.ts';
import type { NormaUte } from '../norma/tipos.ts';
import { estadoSegunAvisos } from './circuito.ts';
import type { Aviso, CodigoAviso, ResultadoCircuito, ResultadoDucto } from './tipos.ts';

/** Conductores cargados de un circuito: 3 en trifásico, 2 en monofásico (sin el neutro de un trifásico ni el PE). */
export function cargadosDe(c: Pick<Circuito, 'conductoresCargados' | 'fases'>): number {
  return c.conductoresCargados ?? (c.fases.length === 3 ? 3 : 2);
}

/**
 * Agrupamiento de cada circuito que pasa por algún ducto: los conductores
 * cargados de todos los circuitos del ducto más lleno por donde pasa (RBT
 * Anexo II num. 5.1).
 */
export function agrupamientoPorDuctos(p: Proyecto): Map<Id, { valor: number; detalle: string }> {
  const porId = new Map(p.circuitos.map((c) => [c.id, c]));
  const out = new Map<Id, { valor: number; detalle: string }>();
  for (const d of p.ductos) {
    const circuitos = d.circuitoIds.map((id) => porId.get(id)).filter((c): c is Circuito => c !== undefined);
    const total = circuitos.reduce((s, c) => s + cargadosDe(c), 0);
    for (const c of circuitos) {
      const ya = out.get(c.id);
      if (!ya || total > ya.valor) {
        out.set(c.id, { valor: total, detalle: `del ducto ${d.nombre} (${circuitos.length} circuito${circuitos.length === 1 ? '' : 's'})` });
      }
    }
  }
  return out;
}

const textoExtremo = (e: ExtremoDucto, nombres: ReadonlyMap<Id, string>) =>
  e.tipo === 'icp' ? 'el ICP' : e.tipo === 'instalacion' ? 'la instalación' : (nombres.get(e.tableroId) ?? '?');

/** Si el ducto une estos dos lugares (en cualquier orden). */
function une(d: Ducto, a: ExtremoDucto, b: ExtremoDucto): boolean {
  const igual = (x: ExtremoDucto, y: ExtremoDucto) => x.tipo === y.tipo && (x.tipo !== 'tablero' || (y.tipo === 'tablero' && x.tableroId === y.tableroId));
  return (igual(d.desde, a) && igual(d.hasta, b)) || (igual(d.desde, b) && igual(d.hasta, a));
}

const tablero = (tableroId: Id): ExtremoDucto => ({ tipo: 'tablero', tableroId, entrada: null });

export function calcularDuctos(p: Proyecto, circuitos: Readonly<Record<Id, ResultadoCircuito>>, n: NormaUte): Record<Id, ResultadoDucto> {
  const porId = new Map(p.circuitos.map((c) => [c.id, c]));
  const nombres = new Map(p.tableros.map((t) => [t.id, t.nombre]));
  const out: Record<Id, ResultadoDucto> = {};

  for (const d of p.ductos) {
    const avisos: Aviso[] = [];
    const faltan: string[] = [];
    const existente = d.estado === 'existente';
    let noConforme = false;
    /** Algo que no cumple: en un ducto existente, advertencia ("existente no conforme"). */
    const noCumple = (codigo: CodigoAviso, mensaje: string) => {
      noConforme = true;
      avisos.push({ nivel: existente ? 'advertencia' : 'error', codigo, mensaje });
    };
    const lista = d.circuitoIds.map((id) => porId.get(id)).filter((c): c is Circuito => c !== undefined);
    const r: ResultadoDucto = {
      ductoId: d.id,
      estadoElemento: d.estado,
      conductores: [],
      circuitos: lista.length,
      cargados: lista.reduce((s, c) => s + cargadosDe(c), 0),
      ocupacion: null,
      maxCircuitos: null,
      minimo: null,
      estado: 'ok',
      avisos,
    };

    // Extremos: la línea general va del ICP a su tablero; un alimentador, de su tablero al seccional.
    for (const c of lista) {
      if (c.tipo === 'linea_general' && !une(d, { tipo: 'icp' }, tablero(c.tableroId))) {
        avisos.push({
          nivel: 'advertencia',
          codigo: 'ducto_extremos',
          mensaje: `El ducto ${d.nombre} lleva la línea general: tiene que ir del ICP a ${nombres.get(c.tableroId) ?? 'el tablero general'} (hoy va de ${textoExtremo(d.desde, nombres)} a ${textoExtremo(d.hasta, nombres)}).`,
        });
      } else if (c.tipo === 'alimentador' && c.alimentaTableroId && !une(d, tablero(c.tableroId), tablero(c.alimentaTableroId))) {
        avisos.push({
          nivel: 'advertencia',
          codigo: 'ducto_extremos',
          mensaje: `El ducto ${d.nombre} lleva el alimentador "${c.nombre}": tiene que ir de ${nombres.get(c.tableroId) ?? '?'} a ${nombres.get(c.alimentaTableroId) ?? '?'} (hoy va de ${textoExtremo(d.desde, nombres)} a ${textoExtremo(d.hasta, nombres)}).`,
        });
      }
    }

    // Conductores: fases, neutro si lleva y el de protección (cap. IX 2 d; la línea general no lleva).
    const porSeccion = new Map<number, number>();
    const sumar = (s: number, k: number) => porSeccion.set(s, (porSeccion.get(s) ?? 0) + k);
    for (const c of lista) {
      const rc = circuitos[c.id];
      if (!rc || rc.seccion === null) {
        faltan.push(`sección del circuito "${c.nombre}" (para el ducto ${d.nombre})`);
        continue;
      }
      sumar(rc.seccion, c.fases.length);
      if (rc.seccionNeutro !== null) sumar(rc.seccionNeutro, 1);
      // Sin la regla del PE, se cuenta con la sección de la fase (el PE no es más grueso).
      if (c.tipo !== 'linea_general') sumar(rc.seccionPE ?? rc.seccion, 1);
    }
    r.conductores = [...porSeccion].map(([seccion, cantidad]) => ({ seccion, cantidad })).sort((a, b) => a.seccion - b.seccion);

    if (lista.length === 0) {
      avisos.push({ nivel: 'info', codigo: 'ducto_vacio', mensaje: `El ducto ${d.nombre} no lleva circuitos.` });
    } else if (d.tipo === null) {
      avisos.push({ nivel: 'info', codigo: 'ducto_sin_tipo', mensaje: `Elegí el tipo de conducto de ${d.nombre} para verificar su ocupación (RBT cap. IV).` });
    } else if (faltan.length === 0) {
      const t = tablaConducto(n, d.tipo);
      if (t.tipo === 'sin_dato') faltan.push(...t.faltan);
      else {
        const tabla = t.valor;
        // Fila de cada sección: la suya o la siguiente (más gruesa).
        const filas = r.conductores.map((x) => ({ ...x, fila: tabla.conductores.find((f) => f.seccion >= x.seccion - 1e-9) }));
        for (const x of filas) {
          if (!x.fila) faltan.push(`conductos.json: conductores de ${fmt(x.seccion)} mm² en la ${tabla.tabla}`);
          else if (x.fila.valores.some((v) => v === null)) faltan.push(`conductos.json: fila de ${fmt(x.fila.seccion)} mm² de la ${tabla.tabla}`);
        }
        const limites = tabla.diametros.map((dm) => circuitosPorConducto(n, dm.mm));
        for (const l of limites) if (l.tipo === 'sin_dato') faltan.push(...l.faltan);
        if (faltan.length === 0) {
          const ocupacion = (i: number) => filas.reduce((s, x) => s + x.cantidad / ((x.fila?.valores[i] as number) || 0), 0);
          const limite = (i: number) => {
            const l = limites[i];
            return l && l.tipo === 'valor' ? l.valor : null;
          };
          const cabe = (i: number) => ocupacion(i) <= 1 + 1e-9 && (limite(i) === null || lista.length <= (limite(i) as number));
          const iMin = tabla.diametros.findIndex((_, i) => cabe(i));
          r.minimo = iMin >= 0 ? (tabla.diametros[iMin] ?? null) : null;
          const necesario = r.minimo ? `hace falta uno de ${r.minimo.texto} como mínimo` : 'ningún diámetro de la tabla alcanza';
          if (d.diametroMm === null) {
            if (!r.minimo) noCumple('ducto_lleno', `Para lo que lleva el ducto ${d.nombre}, ${necesario} (${tabla.tabla}).`);
          } else {
            // El diámetro elegido, o el inmediato inferior de la tabla.
            let i = -1;
            tabla.diametros.forEach((dm, k) => {
              if (dm.mm <= (d.diametroMm as number) + 1e-9) i = k;
            });
            const texto = i >= 0 ? (tabla.diametros[i] as { texto: string }).texto : `${fmt(d.diametroMm)} mm`;
            r.ocupacion = i >= 0 ? ocupacion(i) : Infinity;
            r.maxCircuitos = i >= 0 ? limite(i) : null;
            if (r.ocupacion > 1 + 1e-9) {
              noCumple(
                'ducto_lleno',
                i >= 0
                  ? `El ducto ${d.nombre} (${texto}) está lleno: sus conductores ocupan el ${fmt(Math.round(r.ocupacion * 100))} % de lo que admite la ${tabla.tabla}; ${necesario}.`
                  : `El ducto ${d.nombre} (${texto}) es más chico que el menor de la ${tabla.tabla}; ${necesario}.`,
              );
            }
            if (r.maxCircuitos !== null && lista.length > r.maxCircuitos) {
              noCumple(
                'ducto_circuitos',
                `En un conducto de ${texto} van hasta ${r.maxCircuitos} circuitos (RBT cap. IV, Tabla VI) y el ducto ${d.nombre} lleva ${lista.length}; ${necesario}.`,
              );
            }
          }
        }
      }
    }

    if (existente && noConforme) {
      avisos.push({ nivel: 'advertencia', codigo: 'existente_no_conforme', mensaje: `Ducto existente no conforme: no cumple con la norma (ver avisos).` });
    }
    for (const f of faltan) avisos.push({ nivel: 'sin_dato', codigo: 'sin_dato', mensaje: `Falta: ${f}` });
    r.estado = estadoSegunAvisos(avisos);
    out[d.id] = r;
  }
  return out;
}
