import { useState } from 'react';
import { etiquetaEstado, letraEstado } from '../../core/estilos/estado.ts';
import type { Id, Tablero } from '../../core/model/tipos.ts';
import { renombrarTablero } from '../../core/tablero/operaciones.ts';
import { confirmar } from '../../app/archivo.ts';
import { useProyectoStore } from '../../store/proyecto.ts';
import { useUIStore } from '../../store/ui.ts';
import { eliminarTablero, ejecutar, nuevoSeccional } from './acciones.ts';

interface Nodo {
  tablero: Tablero;
  hijos: Nodo[];
}

/** General en la raíz y cada seccional debajo del tablero que lo alimenta. */
function armarArbol(tableros: readonly Tablero[]): { raices: Nodo[]; sueltos: Tablero[] } {
  const nodos = new Map<Id, Nodo>(tableros.map((t) => [t.id, { tablero: t, hijos: [] }]));
  const raices: Nodo[] = [];
  const sueltos: Tablero[] = [];
  for (const t of tableros) {
    const nodo = nodos.get(t.id) as Nodo;
    const padre = t.alimentacion ? nodos.get(t.alimentacion.desdeTableroId) : undefined;
    if (t.tipo === 'general') raices.push(nodo);
    else if (padre && padre !== nodo) padre.hijos.push(nodo);
    else sueltos.push(t);
  }
  return { raices, sueltos };
}

function FilaTablero({ tablero, nivel, suelto }: { tablero: Tablero; nivel: number; suelto?: boolean }) {
  const activo = useUIStore((s) => s.tableroActivoId === tablero.id);
  const [editando, setEditando] = useState(false);

  const confirmarNombre = (nombre: string) => {
    setEditando(false);
    if (nombre !== tablero.nombre) ejecutar((p) => renombrarTablero(p, tablero.id, nombre));
  };

  return (
    <li>
      <div
        className={`arbol-fila${activo ? ' activo' : ''}`}
        style={{ paddingInlineStart: 8 + nivel * 14 }}
        onClick={() => useUIStore.getState().set({ tableroActivoId: tablero.id, seleccion: [] })}
        onDoubleClick={() => setEditando(true)}
        title={suelto ? 'Seccional sin alimentación: se vincula a una salida en la Fase 4' : 'Doble clic para renombrar'}
      >
        <span className={`letra-estado estado-${tablero.estado}`} title={etiquetaEstado(tablero.estado)}>
          {letraEstado(tablero.estado)}
        </span>
        {editando ? (
          <input
            className="arbol-renombrar"
            defaultValue={tablero.nombre}
            autoFocus
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') confirmarNombre(e.currentTarget.value);
              if (e.key === 'Escape') setEditando(false);
            }}
            onBlur={(e) => confirmarNombre(e.currentTarget.value)}
          />
        ) : (
          <span className="arbol-nombre">{tablero.nombre}</span>
        )}
        {suelto && <span className="arbol-aviso" aria-label="sin alimentación">⚠</span>}
      </div>
    </li>
  );
}

function Rama({ nodo, nivel }: { nodo: Nodo; nivel: number }) {
  return (
    <>
      <FilaTablero tablero={nodo.tablero} nivel={nivel} />
      {nodo.hijos.map((h) => (
        <Rama key={h.tablero.id} nodo={h} nivel={nivel + 1} />
      ))}
    </>
  );
}

export function ArbolTableros() {
  const tableros = useProyectoStore((s) => s.proyecto?.tableros);
  const activoId = useUIStore((s) => s.tableroActivoId);
  if (!tableros) return null;
  const { raices, sueltos } = armarArbol(tableros);
  const activo = tableros.find((t) => t.id === activoId);

  const borrar = async () => {
    if (!activo || activo.tipo === 'general') return;
    const ok = await confirmar(`¿Borrar el tablero "${activo.nombre}" con sus aparatos y circuitos?`, 'Borrar');
    if (ok) eliminarTablero(activo.id);
  };

  return (
    <section className="panel" aria-labelledby="titulo-arbol">
      <h3 id="titulo-arbol">Tableros</h3>
      <ul className="arbol" role="list">
        {raices.map((n) => (
          <Rama key={n.tablero.id} nodo={n} nivel={0} />
        ))}
        {sueltos.map((t) => (
          <FilaTablero key={t.id} tablero={t} nivel={1} suelto />
        ))}
      </ul>
      <div className="panel-botones">
        <button type="button" className="boton chico" onClick={nuevoSeccional}>
          + Seccional
        </button>
        <button type="button" className="boton chico" onClick={() => void borrar()} disabled={!activo || activo.tipo === 'general'}>
          Borrar
        </button>
      </div>
    </section>
  );
}
