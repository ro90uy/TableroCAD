import { useProyectoStore } from '../store/proyecto.ts';
import { useHayCambiosSinGuardar, useSesionStore } from '../store/sesion.ts';

export function BarraEstado() {
  const hayProyecto = useProyectoStore((s) => s.proyecto !== null);
  const ruta = useSesionStore((s) => s.ruta);
  const sinGuardar = useHayCambiosSinGuardar();

  return (
    <footer className="barra-estado">
      {hayProyecto ? (
        <>
          <span className="ruta" title={ruta ?? undefined}>
            {ruta ?? 'Todavía no se guardó'}
          </span>
          {sinGuardar && <span className="cambios">Cambios sin guardar</span>}
        </>
      ) : (
        <span>Ningún proyecto abierto</span>
      )}
    </footer>
  );
}
