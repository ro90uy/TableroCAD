import { lazy, Suspense, useId, useRef, useState, type ElementType, type KeyboardEvent } from 'react';
import { PestanaCircuitos } from '../features/circuitos/PestanaCircuitos.tsx';
import { PestanaMateriales } from '../features/materiales/PestanaMateriales.tsx';
import { PestanaUnifilar } from '../features/unifilar/PestanaUnifilar.tsx';

// El editor 3D (three.js) se carga recién cuando se abre la pestaña: la app arranca más rápido.
const PestanaTablero3D = lazy(() => import('../features/tablero3d/PestanaTablero3D.tsx'));
const PestanaPlanta = lazy(() => import('../features/planta/PestanaPlanta.tsx'));

type IdPestana = 'tablero3d' | 'circuitos' | 'unifilar' | 'planta' | 'materiales';

const PESTANAS: { id: IdPestana; titulo: string; Contenido: ElementType }[] = [
  { id: 'tablero3d', titulo: 'Tablero 3D', Contenido: PestanaTablero3D },
  { id: 'circuitos', titulo: 'Circuitos y cálculo', Contenido: PestanaCircuitos },
  { id: 'unifilar', titulo: 'Unifilar', Contenido: PestanaUnifilar },
  { id: 'planta', titulo: 'Planta', Contenido: PestanaPlanta },
  { id: 'materiales', titulo: 'Materiales', Contenido: PestanaMateriales },
];

/** Pestañas accesibles: flechas, Inicio y Fin mueven entre pestañas. */
export function Pestanas() {
  const [activa, setActiva] = useState<IdPestana>('tablero3d');
  const botones = useRef(new Map<IdPestana, HTMLButtonElement>());
  const idBase = useId();

  function irA(indice: number) {
    const destino = PESTANAS[(indice + PESTANAS.length) % PESTANAS.length];
    if (!destino) return;
    setActiva(destino.id);
    botones.current.get(destino.id)?.focus();
  }

  function alPresionarTecla(e: KeyboardEvent<HTMLDivElement>) {
    const actual = PESTANAS.findIndex((p) => p.id === activa);
    if (e.key === 'ArrowRight') irA(actual + 1);
    else if (e.key === 'ArrowLeft') irA(actual - 1);
    else if (e.key === 'Home') irA(0);
    else if (e.key === 'End') irA(PESTANAS.length - 1);
    else return;
    e.preventDefault();
  }

  return (
    <main className="area-trabajo">
      <div role="tablist" aria-label="Vistas del proyecto" className="pestanas" onKeyDown={alPresionarTecla}>
        {PESTANAS.map((p) => (
          <button
            key={p.id}
            ref={(el) => {
              if (el) botones.current.set(p.id, el);
              else botones.current.delete(p.id);
            }}
            type="button"
            role="tab"
            id={`${idBase}-pestana-${p.id}`}
            aria-selected={p.id === activa}
            aria-controls={`${idBase}-panel-${p.id}`}
            tabIndex={p.id === activa ? 0 : -1}
            className="pestana"
            onClick={() => setActiva(p.id)}
          >
            {p.titulo}
          </button>
        ))}
      </div>

      {PESTANAS.map((p) => (
        <section
          key={p.id}
          role="tabpanel"
          id={`${idBase}-panel-${p.id}`}
          aria-labelledby={`${idBase}-pestana-${p.id}`}
          hidden={p.id !== activa}
          className={`panel-pestana panel-${p.id}`}
        >
          {p.id === activa && (
            <Suspense fallback={<div className="cargando">Cargando…</div>}>
              <p.Contenido />
            </Suspense>
          )}
        </section>
      ))}
    </main>
  );
}
