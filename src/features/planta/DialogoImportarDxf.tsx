/**
 * Antes de importar un DXF: unidades (las declaradas en el archivo o las
 * estimadas por su tamaño, que se pueden cambiar), tamaño resultante en
 * metros, qué trae y qué no se importa, y si se acerca al origen.
 */
import { useEffect, useId, useRef, useState } from 'react';
import type { UnidadDxf } from '../../core/model/tipos.ts';
import { fmt } from '../../core/norma/dato.ts';
import { aMetros, FACTOR_UNIDAD, lejosDelOrigen, unidadSugerida, type ConversionDxf } from '../../core/planta/dxf.ts';
import { importarPlanta } from '../../core/planta/operaciones.ts';
import { usePlantaUI } from '../../store/planta.ts';
import { mostrarMensaje } from '../../store/ui.ts';
import { ejecutar } from '../tablero3d/acciones.ts';

const UNIDADES: { valor: UnidadDxf; texto: string }[] = [
  { valor: 'mm', texto: 'Milímetros' },
  { valor: 'cm', texto: 'Centímetros' },
  { valor: 'm', texto: 'Metros' },
  { valor: 'in', texto: 'Pulgadas' },
  { valor: 'ft', texto: 'Pies' },
];
/** Lo que no se importa, en castellano. */
const NOMBRE_OMITIDA: Record<string, string> = {
  HATCH: 'sombreados',
  POINT: 'puntos',
  SOLID: 'sólidos',
  '3DFACE': 'caras 3D',
  '3DSOLID': 'sólidos 3D',
  LEADER: 'directrices',
  MLEADER: 'directrices',
  MULTILEADER: 'directrices',
  IMAGE: 'imágenes',
  WIPEOUT: 'coberturas',
  REGION: 'regiones',
  ACAD_TABLE: 'tablas',
  OLE2FRAME: 'objetos OLE',
  MLINE: 'multilíneas',
  TRACE: 'trazos',
  RAY: 'semirrectas',
  XLINE: 'líneas auxiliares',
  INSERT: 'bloques que no están en el archivo',
  DIMENSION: 'cotas sin su bloque',
};

const NOMBRE_TIPO: Record<string, string> = {
  linea: 'líneas',
  polilinea: 'polilíneas',
  arco: 'arcos',
  circulo: 'círculos',
  texto: 'textos',
  muro: 'muros',
  cota: 'cotas',
  sombreado: 'sombreados',
};

export function DialogoImportarDxf({ nombre, conversion, onCerrar }: { nombre: string; conversion: ConversionDxf; onCerrar: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();
  const [unidad, setUnidad] = useState<UnidadDxf>(() => unidadSugerida(conversion));
  const factor = FACTOR_UNIDAD[unidad];
  const [alOrigen, setAlOrigen] = useState(() => lejosDelOrigen(conversion, FACTOR_UNIDAD[unidadSugerida(conversion)]));

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const c = conversion.caja;
  const ancho = (c.maxX - c.minX) * factor;
  const alto = (c.maxY - c.minY) * factor;
  const lado = Math.max(ancho, alto);
  const raro = Number.isFinite(lado) && (lado < 2 || lado > 500);
  const porTipo = new Map<string, number>();
  for (const e of conversion.entidades) porTipo.set(e.tipo, (porTipo.get(e.tipo) ?? 0) + 1);
  const omitidas = Object.entries(conversion.omitidas);

  const importar = () => {
    const entidades = aMetros(conversion, factor, alOrigen);
    const ids = ejecutar((p) => importarPlanta(p, { capas: conversion.capas, entidades, unidad, factor }));
    if (ids) {
      const ui = usePlantaUI.getState();
      ui.set({ encuadre: ui.encuadre + 1, seleccion: [] });
      mostrarMensaje(`Se importaron ${ids.length} entidades en ${conversion.capas.length} capas.`);
      onCerrar();
    }
  };

  return (
    <dialog
      ref={ref}
      className="dialogo dialogo-dxf"
      aria-labelledby={idTitulo}
      onCancel={(e) => {
        e.preventDefault();
        onCerrar();
      }}
    >
      <h2 id={idTitulo}>Importar {nombre}</h2>
      <div className="dialogo-fila">
        <label className="campo">
          <span className="campo-etiqueta">Unidades del dibujo</span>
          <select value={unidad} onChange={(e) => setUnidad(e.currentTarget.value as UnidadDxf)}>
            {UNIDADES.map((u) => (
              <option key={u.valor} value={u.valor}>
                {u.texto}
              </option>
            ))}
          </select>
        </label>
        <p className="panel-ayuda">
          {conversion.unidadDeclarada ? `El archivo declara ${UNIDADES.find((u) => u.valor === conversion.unidadDeclarada)?.texto.toLowerCase()}.` : 'El archivo no declara unidades: se estimaron por el tamaño del dibujo.'}
        </p>
      </div>
      <p className="panel-dato">
        Tamaño: <strong>{Number.isFinite(ancho) ? `${fmt(ancho, 2)} × ${fmt(alto, 2)} m` : '—'}</strong>
      </p>
      {raro && <p className="aviso">Revisá las unidades: con estas, la planta mide {fmt(lado, 1)} m de lado. Después también se puede corregir la escala midiendo una distancia conocida.</p>}
      <p className="panel-dato">
        {conversion.entidades.length} entidades en {conversion.capas.length} capas:{' '}
        {[...porTipo].map(([t, n]) => `${n} ${NOMBRE_TIPO[t] ?? t}`).join(', ')}.
      </p>
      {omitidas.length > 0 && (
        <p className="panel-ayuda">
          No se importan: {omitidas.map(([t, n]) => `${NOMBRE_OMITIDA[t] ?? t} (${n})`).join(', ')}. La planta lleva líneas, arcos, círculos, textos y sombreados.
        </p>
      )}
      <label className="campo-casilla">
        <input type="checkbox" checked={alOrigen} onChange={(e) => setAlOrigen(e.currentTarget.checked)} />
        Acercar el dibujo al origen (recomendado si está georreferenciado o muy lejos del 0,0)
      </label>
      <div className="dialogo-botones">
        <button type="button" className="boton" onClick={onCerrar}>
          Cancelar
        </button>
        <button type="button" className="boton primario" disabled={conversion.entidades.length === 0} onClick={importar}>
          Importar
        </button>
      </div>
    </dialog>
  );
}
