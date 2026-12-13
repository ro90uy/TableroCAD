/**
 * Árbol de distribución: el tablero general en la raíz y cada seccional
 * colgando del tablero que lo alimenta. Valida que haya un solo general, que
 * cada alimentación apunte a cosas que existen y sean coherentes, y que no
 * haya ciclos.
 */
import type { Circuito, Id, Proyecto, Tablero } from '../model/tipos.ts';

export interface ProblemaModelo {
  nivel: 'error' | 'advertencia';
  codigo:
    | 'sin_general'
    | 'varios_generales'
    | 'general_con_alimentacion'
    | 'id_repetido'
    | 'seccional_sin_alimentacion'
    | 'origen_inexistente'
    | 'autoalimentado'
    | 'dispositivo_inexistente'
    | 'circuito_alimentador_inconsistente'
    | 'alimentador_sin_destino'
    | 'ciclo'
    | 'circuito_sin_tablero';
  mensaje: string;
  tableroId?: Id;
  circuitoId?: Id;
}

export interface ArbolDistribucion {
  generalId: Id | null;
  /** Seccional → tablero que lo alimenta (solo alimentaciones válidas). */
  padre: ReadonlyMap<Id, Id>;
  hijos: ReadonlyMap<Id, readonly Id[]>;
  /** Tableros conectados al general, de arriba hacia abajo (el general primero). */
  descendente: readonly Id[];
  /** Tableros que no cuelgan del general (sin alimentación, ciclo, etc.). */
  noConectados: readonly Id[];
}

function nombre(t: Tablero | undefined, id: Id): string {
  return t ? `"${t.nombre}"` : `"${id}"`;
}

/** Revisa la alimentación de un seccional. Devuelve el id del tablero de origen si es válida. */
function revisarAlimentacion(
  t: Tablero,
  tableros: ReadonlyMap<Id, Tablero>,
  circuitos: ReadonlyMap<Id, Circuito>,
  problemas: ProblemaModelo[],
): Id | null {
  const a = t.alimentacion;
  if (!a) {
    problemas.push({
      nivel: 'error',
      codigo: 'seccional_sin_alimentacion',
      mensaje: `El seccional ${nombre(t, t.id)} no indica de qué tablero se alimenta.`,
      tableroId: t.id,
    });
    return null;
  }
  if (a.desdeTableroId === t.id) {
    problemas.push({
      nivel: 'error',
      codigo: 'autoalimentado',
      mensaje: `El seccional ${nombre(t, t.id)} figura alimentado desde sí mismo.`,
      tableroId: t.id,
    });
    return null;
  }
  const origen = tableros.get(a.desdeTableroId);
  if (!origen) {
    problemas.push({
      nivel: 'error',
      codigo: 'origen_inexistente',
      mensaje: `El seccional ${nombre(t, t.id)} se alimenta de un tablero que no está en el proyecto.`,
      tableroId: t.id,
    });
    return null;
  }
  let valida = true;
  if (!origen.dispositivos.some((d) => d.id === a.dispositivoId)) {
    problemas.push({
      nivel: 'error',
      codigo: 'dispositivo_inexistente',
      mensaje: `La salida que alimenta a ${nombre(t, t.id)} no está en el tablero ${nombre(origen, origen.id)}.`,
      tableroId: t.id,
    });
    valida = false;
  }
  const c = circuitos.get(a.circuitoId);
  if (!c || c.tipo !== 'alimentador' || c.tableroId !== origen.id || c.alimentaTableroId !== t.id) {
    problemas.push({
      nivel: 'error',
      codigo: 'circuito_alimentador_inconsistente',
      mensaje:
        `El alimentador de ${nombre(t, t.id)} tiene que ser un circuito de tipo "alimentador" ` +
        `del tablero ${nombre(origen, origen.id)} que indique que alimenta a ${nombre(t, t.id)}.`,
      tableroId: t.id,
      circuitoId: a.circuitoId,
    });
    valida = false;
  }
  return valida ? origen.id : null;
}

export function construirArbol(p: Proyecto): { arbol: ArbolDistribucion; problemas: ProblemaModelo[] } {
  const problemas: ProblemaModelo[] = [];
  const tableros = new Map<Id, Tablero>();
  for (const t of p.tableros) {
    if (tableros.has(t.id)) {
      problemas.push({ nivel: 'error', codigo: 'id_repetido', mensaje: `Hay dos tableros con el id "${t.id}".`, tableroId: t.id });
    } else {
      tableros.set(t.id, t);
    }
  }
  const circuitos = new Map<Id, Circuito>(p.circuitos.map((c) => [c.id, c]));

  const generales = p.tableros.filter((t) => t.tipo === 'general');
  if (generales.length === 0) {
    problemas.push({ nivel: 'error', codigo: 'sin_general', mensaje: 'El proyecto no tiene tablero general.' });
  } else if (generales.length > 1) {
    problemas.push({
      nivel: 'error',
      codigo: 'varios_generales',
      mensaje: `Hay ${generales.length} tableros generales; tiene que haber uno solo.`,
    });
  }
  const general = generales[0] ?? null;
  if (general?.alimentacion) {
    problemas.push({
      nivel: 'advertencia',
      codigo: 'general_con_alimentacion',
      mensaje: `El tablero general ${nombre(general, general.id)} no debería tener alimentación desde otro tablero; se ignora.`,
      tableroId: general.id,
    });
  }

  const padre = new Map<Id, Id>();
  for (const t of tableros.values()) {
    if (t.tipo !== 'seccional') continue;
    const origen = revisarAlimentacion(t, tableros, circuitos, problemas);
    if (origen !== null) padre.set(t.id, origen);
  }

  // Circuitos alimentadores que no corresponden a ninguna alimentación.
  for (const c of p.circuitos) {
    if (!tableros.has(c.tableroId)) {
      problemas.push({
        nivel: 'error',
        codigo: 'circuito_sin_tablero',
        mensaje: `El circuito "${c.nombre}" pertenece a un tablero que no está en el proyecto.`,
        circuitoId: c.id,
      });
    }
    if (c.tipo !== 'alimentador') continue;
    const destino = c.alimentaTableroId ? tableros.get(c.alimentaTableroId) : undefined;
    if (!destino || destino.alimentacion?.circuitoId !== c.id) {
      problemas.push({
        nivel: 'error',
        codigo: 'alimentador_sin_destino',
        mensaje: `El alimentador "${c.nombre}" no está vinculado a la alimentación de ningún seccional.`,
        circuitoId: c.id,
      });
    }
  }

  // Ciclos: seguir la cadena de padres desde cada tablero.
  const enCiclo = new Set<Id>();
  for (const inicio of padre.keys()) {
    const camino: Id[] = [];
    const vistos = new Set<Id>();
    let actual: Id | undefined = inicio;
    while (actual !== undefined && !vistos.has(actual)) {
      vistos.add(actual);
      camino.push(actual);
      actual = padre.get(actual);
    }
    if (actual !== undefined && !enCiclo.has(actual)) {
      const ciclo = camino.slice(camino.indexOf(actual));
      ciclo.forEach((id) => enCiclo.add(id));
      problemas.push({
        nivel: 'error',
        codigo: 'ciclo',
        mensaje: `Hay un ciclo de alimentación entre ${ciclo.map((id) => nombre(tableros.get(id), id)).join(' → ')}.`,
        tableroId: actual,
      });
    }
  }

  const hijos = new Map<Id, Id[]>();
  for (const [hijo, p0] of padre) {
    if (enCiclo.has(hijo)) continue;
    hijos.set(p0, [...(hijos.get(p0) ?? []), hijo]);
  }

  // Recorrido de arriba hacia abajo desde el general.
  const descendente: Id[] = [];
  if (general) {
    const cola: Id[] = [general.id];
    const alcanzados = new Set<Id>(cola);
    while (cola.length > 0) {
      const id = cola.shift() as Id;
      descendente.push(id);
      for (const h of hijos.get(id) ?? []) {
        if (!alcanzados.has(h)) {
          alcanzados.add(h);
          cola.push(h);
        }
      }
    }
  }
  const conectados = new Set(descendente);
  const noConectados = [...tableros.keys()].filter((id) => !conectados.has(id));

  return {
    arbol: { generalId: general?.id ?? null, padre, hijos, descendente, noConectados },
    problemas,
  };
}
