import { FILTROS_VISTA, type FiltroVista } from '../../core/model/filtroVista.ts';
import { useUIStore, type Herramienta, type VistaCamara } from '../../store/ui.ts';

const HERRAMIENTAS: { id: Herramienta; texto: string; ayuda: string }[] = [
  { id: 'seleccionar', texto: 'Seleccionar', ayuda: 'Seleccionar y mover aparatos, cables y peines' },
  { id: 'cablear', texto: 'Cablear', ayuda: 'Clic en un borne de origen y después en el de destino' },
];

const VISTAS: { id: VistaCamara; texto: string }[] = [
  { id: 'frontal', texto: 'Frontal' },
  { id: 'isometrica', texto: 'Isométrica' },
  { id: 'lateral', texto: 'Lateral' },
];

export function BarraHerramientas3D() {
  const filtro = useUIStore((s) => s.filtro);
  const tapa = useUIStore((s) => s.mostrarTapa);
  const puerta = useUIStore((s) => s.mostrarPuerta);
  const semi = useUIStore((s) => s.existenteSemitransparente);
  const set = useUIStore((s) => s.set);
  const herramienta = useUIStore((s) => s.herramienta);

  return (
    <div className="barra-3d" role="toolbar" aria-label="Vista 3D">
      <div className="selector-modo" role="radiogroup" aria-label="Herramienta">
        {HERRAMIENTAS.map((h) => (
          <button
            key={h.id}
            type="button"
            role="radio"
            aria-checked={herramienta === h.id}
            className="modo modo-proyecto"
            title={h.ayuda}
            onClick={() => set({ herramienta: h.id, origenCable: null })}
          >
            {h.texto}
          </button>
        ))}
      </div>
      <div className="grupo-botones" role="group" aria-label="Vistas rápidas">
        {VISTAS.map((v) => (
          <button
            key={v.id}
            type="button"
            className="boton chico"
            onClick={() => set({ vista: { tipo: v.id, n: useUIStore.getState().vista.n + 1 } })}
          >
            {v.texto}
          </button>
        ))}
      </div>
      <label className="barra-3d-campo">
        Mostrar
        <select value={filtro} onChange={(e) => set({ filtro: e.currentTarget.value as FiltroVista, seleccion: [] })}>
          {FILTROS_VISTA.map((f) => (
            <option key={f.id} value={f.id}>
              {f.etiqueta}
            </option>
          ))}
        </select>
      </label>
      <label className="barra-3d-campo">
        <input type="checkbox" checked={tapa} onChange={(e) => set({ mostrarTapa: e.currentTarget.checked })} />
        Tapa
      </label>
      <label className="barra-3d-campo">
        <input type="checkbox" checked={puerta} onChange={(e) => set({ mostrarPuerta: e.currentTarget.checked })} />
        Puerta
      </label>
      <label className="barra-3d-campo">
        <input type="checkbox" checked={semi} onChange={(e) => set({ existenteSemitransparente: e.currentTarget.checked })} />
        Existente semitransparente
      </label>
    </div>
  );
}
