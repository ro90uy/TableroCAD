/** Barra de la planta: herramientas de dibujo, snaps, ortogonal, valores de dibujo y qué estados se muestran. */
import { FILTROS_VISTA, type FiltroVista } from '../../core/model/filtroVista.ts';
import type { TipoSnap } from '../../core/planta/snaps.ts';
import { usePlantaUI, type HerramientaPlanta } from '../../store/planta.ts';
import { useUIStore } from '../../store/ui.ts';

const HERRAMIENTAS: { id: HerramientaPlanta; texto: string; ayuda: string }[] = [
  { id: 'seleccionar', texto: 'Seleccionar', ayuda: 'Elegir entidades (clic o ventana); Supr las borra' },
  { id: 'linea', texto: 'Línea', ayuda: 'Líneas encadenadas' },
  { id: 'polilinea', texto: 'Polilínea', ayuda: 'Una polilínea; Enter o clic derecho termina' },
  { id: 'rectangulo', texto: 'Rectángulo', ayuda: 'Dos esquinas opuestas' },
  { id: 'arco', texto: 'Arco', ayuda: 'Tres puntos: el inicio, un punto por donde pasa y el final' },
  { id: 'muro', texto: 'Muro', ayuda: 'Muros por su eje, con el espesor indicado' },
  { id: 'texto', texto: 'Texto', ayuda: 'Clic donde va y escribirlo' },
  { id: 'cota', texto: 'Cota', ayuda: 'Dos puntos y dónde va la línea de cota' },
  { id: 'medir', texto: 'Medir', ayuda: 'Distancia entre dos puntos (y corregir la escala)' },
  { id: 'simbolo', texto: 'Símbolo', ayuda: 'Poner el símbolo elegido en el panel de la derecha (R lo gira)' },
  { id: 'trazado', texto: 'Trazado', ayuda: 'Recorrido del circuito activo; Enter o clic derecho termina' },
];

const SNAPS: { id: Exclude<TipoSnap, 'interseccion'> | 'interseccion'; texto: string }[] = [
  { id: 'extremo', texto: 'Extremo' },
  { id: 'medio', texto: 'Medio' },
  { id: 'centro', texto: 'Centro' },
  { id: 'interseccion', texto: 'Intersección' },
  { id: 'cercano', texto: 'Cercano' },
  { id: 'grilla', texto: 'Grilla' },
];

function CampoMetros({ etiqueta, valor, onCambiar, titulo }: { etiqueta: string; valor: number; onCambiar: (v: number) => void; titulo: string }) {
  return (
    <label className="barra-3d-campo" title={titulo}>
      {etiqueta}
      <input
        type="number"
        className="campo-chico"
        key={valor}
        defaultValue={valor}
        min={0.001}
        step={0.01}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        onBlur={(e) => {
          const v = Number(e.currentTarget.value);
          if (v > 0 && v !== valor) onCambiar(v);
          else e.currentTarget.value = String(valor);
        }}
      />
      m
    </label>
  );
}

export function BarraPlanta() {
  const ui = usePlantaUI();
  const filtro = useUIStore((s) => s.filtro);
  const setUI = useUIStore((s) => s.set);
  return (
    <div className="barra-3d barra-planta" role="toolbar" aria-label="Dibujo de la planta">
      <div className="selector-modo" role="radiogroup" aria-label="Herramienta">
        {HERRAMIENTAS.map((h) => (
          <button
            key={h.id}
            type="button"
            role="radio"
            aria-checked={ui.herramienta === h.id}
            className="modo modo-proyecto"
            title={h.ayuda}
            onClick={() => ui.set({ herramienta: h.id })}
          >
            {h.texto}
          </button>
        ))}
      </div>
      <div className="grupo-snaps" role="group" aria-label="Snaps">
        <label className="barra-3d-campo" title="Activar o desactivar todos los snaps (F3)">
          <input type="checkbox" checked={ui.conSnaps} onChange={(e) => ui.set({ conSnaps: e.currentTarget.checked })} />
          Snaps
        </label>
        {SNAPS.map((s) => (
          <label key={s.id} className="barra-3d-campo">
            <input
              type="checkbox"
              disabled={!ui.conSnaps}
              checked={ui.snaps[s.id]}
              onChange={(e) => ui.set({ snaps: { ...ui.snaps, [s.id]: e.currentTarget.checked } })}
            />
            {s.texto}
          </label>
        ))}
        <label className="barra-3d-campo" title="Ortogonal: solo horizontal o vertical (F8)">
          <input type="checkbox" checked={ui.orto} onChange={(e) => ui.set({ orto: e.currentTarget.checked })} />
          Orto
        </label>
      </div>
      <div className="grupo-valores">
        {ui.snaps.grilla && ui.conSnaps && (
          <CampoMetros etiqueta="Paso" valor={ui.snaps.pasoGrilla} titulo="Paso de la grilla" onCambiar={(v) => ui.set({ snaps: { ...ui.snaps, pasoGrilla: v } })} />
        )}
        {ui.herramienta === 'muro' && <CampoMetros etiqueta="Espesor" valor={ui.espesorMuro} titulo="Espesor del muro" onCambiar={(v) => ui.set({ espesorMuro: v })} />}
        {(ui.herramienta === 'texto' || ui.herramienta === 'cota') && (
          <CampoMetros etiqueta="Altura de texto" valor={ui.alturaTexto} titulo="Altura del texto (y del número de la cota)" onCambiar={(v) => ui.set({ alturaTexto: v })} />
        )}
        <label className="barra-3d-campo" title="Qué estados de lo eléctrico se ven (existente, nuevo, a retirar)">
          Mostrar
          <select
            value={filtro}
            onChange={(e) => {
              setUI({ filtro: e.currentTarget.value as FiltroVista });
              ui.set({ seleccion: [] });
            }}
          >
            {FILTROS_VISTA.map((f) => (
              <option key={f.id} value={f.id}>
                {f.etiqueta}
              </option>
            ))}
          </select>
        </label>
        <label className="barra-3d-campo">
          <input type="checkbox" checked={ui.plantaGris} onChange={(e) => ui.set({ plantaGris: e.currentTarget.checked })} />
          En gris
        </label>
        <button type="button" className="boton chico" title="Ver todo el dibujo" onClick={() => ui.set({ encuadre: ui.encuadre + 1 })}>
          Encuadrar
        </button>
      </div>
    </div>
  );
}
