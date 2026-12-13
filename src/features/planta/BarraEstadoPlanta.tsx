/** Barra de estado de la planta: coordenadas, snap, qué espera la herramienta y la última medición. */
import { useState } from 'react';
import { fmt } from '../../core/norma/dato.ts';
import { distancia } from '../../core/planta/geometria.ts';
import { usePlantaUI } from '../../store/planta.ts';
import { mostrarMensaje } from '../../store/ui.ts';
import { corregirEscala } from './acciones.ts';
import { useCursorPlanta } from './estado.ts';

const NOMBRE_SNAP = { extremo: 'Extremo', medio: 'Punto medio', centro: 'Centro', interseccion: 'Intersección', cercano: 'Cercano', grilla: 'Grilla' } as const;

export function BarraEstadoPlanta() {
  const c = useCursorPlanta();
  const orto = usePlantaUI((s) => s.orto);
  const herramienta = usePlantaUI((s) => s.herramienta);
  const [corrigiendo, setCorrigiendo] = useState(false);
  const medido = c.medida ? distancia(c.medida.a, c.medida.b) : null;

  return (
    <div className="barra-estado-planta">
      <span className="coordenadas">
        X {fmt(c.x, 2)} · Y {fmt(c.y, 2)} m
      </span>
      {c.snap && <span className="etiqueta-snap">{NOMBRE_SNAP[c.snap]}</span>}
      {orto && <span className="etiqueta-snap">Orto</span>}
      <span className="ayuda-herramienta" title={c.ayuda}>
        {c.ayuda}
      </span>
      {c.largo !== '' && <span className="largo-tecleado">Largo: {c.largo.replace('.', ',')} m (Enter)</span>}
      {herramienta === 'medir' && medido !== null && (
        <span className="medicion" role="status">
          Distancia: <strong>{fmt(medido, 3)} m</strong>
          {!corrigiendo ? (
            <button type="button" className="boton chico" onClick={() => setCorrigiendo(true)}>
              Corregir escala…
            </button>
          ) : (
            <label className="barra-3d-campo">
              Mide en realidad
              <input
                type="number"
                className="campo-chico"
                autoFocus
                min={0.001}
                step={0.01}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setCorrigiendo(false);
                  if (e.key !== 'Enter' || !c.medida || !medido) return;
                  const real = Number(e.currentTarget.value);
                  if (!(real > 0)) return;
                  if (corregirEscala(real / medido, c.medida.a)) {
                    mostrarMensaje(`Escala corregida: toda la planta se multiplicó por ${fmt(real / medido, 4)}.`);
                    useCursorPlanta.setState({ medida: { a: c.medida.a, b: [c.medida.a[0] + ((c.medida.b[0] - c.medida.a[0]) * real) / medido, c.medida.a[1] + ((c.medida.b[1] - c.medida.a[1]) * real) / medido] } });
                  }
                  setCorrigiendo(false);
                }}
                onBlur={() => setCorrigiendo(false)}
              />
              m y Enter
            </label>
          )}
        </span>
      )}
    </div>
  );
}
