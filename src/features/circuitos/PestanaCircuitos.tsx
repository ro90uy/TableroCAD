/**
 * Pestaña "Circuitos y cálculo" (Fase 4): datos de la instalación, un bloque
 * por tablero con su tabla de circuitos editable y los resultados, y a la
 * derecha el circuito elegido con su traza. Todo se recalcula solo: el cálculo
 * se deriva del modelo.
 */
import { useState } from 'react';
import type { Id } from '../../core/model/tipos.ts';
import { NORMA_UTE } from '../../core/norma/ute.ts';
import { construirArbol } from '../../core/topologia/distribucion.ts';
import { useProyectoStore } from '../../store/proyecto.ts';
import { useAsociaciones, useCalculo } from './calculo.ts';
import { CampoDestino, CamposSuministroUte } from './CamposInstalacion.tsx';
import { DetalleCircuito } from './DetalleCircuito.tsx';
import { SeccionTablero } from './SeccionTablero.tsx';

export function PestanaCircuitos() {
  const p = useProyectoStore((s) => s.proyecto);
  const res = useCalculo();
  const aso = useAsociaciones();
  const [elegido, setElegido] = useState<Id | null>(null);

  if (!p) return null;
  if (!res || !aso) {
    return (
      <div className="pestana-vacia">
        <h2>Circuitos y cálculo</h2>
        <p>No se pudo cargar la norma (src/data/norma-ute):</p>
        <ul>
          {NORMA_UTE.diagnostico.errores.slice(0, 10).map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </div>
    );
  }

  const { arbol } = construirArbol(p);
  const orden = [...arbol.descendente, ...arbol.noConectados];
  const tableros = orden.map((id) => p.tableros.find((t) => t.id === id)).filter((t) => t !== undefined);
  const elegidoC = p.circuitos.find((c) => c.id === elegido);
  const numero = (() => {
    if (!elegidoC) return '';
    if (elegidoC.tipo === 'linea_general') return 'LG';
    const i = (aso.orden.get(elegidoC.tableroId) ?? []).indexOf(elegidoC.id);
    return i >= 0 ? `C${i + 1}` : '';
  })();
  const pendientes = NORMA_UTE.diagnostico.archivosPendientesVerificar.length;

  return (
    <div className="circuitos">
      <div className="circuitos-principal">
        <section className="datos-instalacion" aria-label="Datos de la instalación">
          <CampoDestino p={p} />
          <CamposSuministroUte p={p} />
          <p className="panel-ayuda datos-instalacion-nota">
            El destino decide el diferencial de 30 mA (viviendas, cap. VIII) y la regla del PE (cap. XXIII num. 4); la potencia contratada, el desequilibrio admitido entre fases. Tipo, esquema y tensiones del suministro: en el panel del tablero general (Tablero 3D).
            {pendientes > 0 && ` Las tablas del RBT están cargadas a verificar (${pendientes} archivos).`}
          </p>
        </section>
        {tableros.map((t) => (
          <SeccionTablero key={t.id} p={p} t={t} res={res} aso={aso} seleccionado={elegido} onSeleccionar={setElegido} />
        ))}
        {res.problemas.length > 0 && (
          <section className="seccion-tablero">
            <h2>Problemas del árbol de tableros</h2>
            <ul className="avisos-tablero">
              {res.problemas.map((x, i) => (
                <li key={i} className={`aviso-item nivel-${x.nivel}`}>
                  {x.mensaje}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <aside className="circuitos-detalle panel" aria-label="Circuito elegido">
        {elegido ? (
          <DetalleCircuito p={p} id={elegido} r={res.circuitos[elegido]} numero={numero} onBorrado={() => setElegido(null)} />
        ) : (
          <p className="panel-ayuda">Elegí un circuito de la tabla para ver todos sus datos, sus avisos y cómo se calculó.</p>
        )}
      </aside>
    </div>
  );
}
