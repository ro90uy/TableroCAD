import { useEffect, useState } from 'react';
import { abrirProyecto, abrirReciente, confirmar, mostrarError, recuperarAutoguardado } from './archivo.ts';
import { borrarAutoguardado, leerAutoguardado, leerRecientes, type Autoguardado } from './autoguardado.ts';

interface Props {
  onNuevo: () => void;
}

const fecha = (iso: string) =>
  new Date(iso).toLocaleString('es-UY', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Nombre del archivo y su carpeta, para la lista de recientes. */
function partesRuta(ruta: string): { archivo: string; carpeta: string } {
  const i = Math.max(ruta.lastIndexOf('\\'), ruta.lastIndexOf('/'));
  return { archivo: ruta.slice(i + 1), carpeta: ruta.slice(0, Math.max(0, i)) };
}

export function Bienvenida({ onNuevo }: Props) {
  const [recientes] = useState(leerRecientes);
  const [copia, setCopia] = useState<Autoguardado | null>(null);

  useEffect(() => {
    let vivo = true;
    void leerAutoguardado().then((a) => {
      if (vivo) setCopia(a);
    });
    return () => {
      vivo = false;
    };
  }, []);

  const recuperar = () => {
    if (!copia) return;
    try {
      recuperarAutoguardado(copia);
    } catch (error) {
      void mostrarError('No se pudo recuperar el proyecto autoguardado', error);
    }
  };
  const descartar = async () => {
    if (await confirmar(`¿Descartar los cambios sin guardar de "${copia?.nombre}"? No se pueden recuperar después.`, 'Descartar')) {
      await borrarAutoguardado();
      setCopia(null);
    }
  };

  return (
    <main className="bienvenida">
      <div className="bienvenida-tarjeta">
        <h1>TableroCAD</h1>
        <p>
          Diseño de tableros eléctricos de baja tensión en 3D, esquema unifilar y cálculo de secciones
          según el Reglamento de Baja Tensión de UTE.
        </p>
        {copia && (
          <div className="aviso-recuperar" role="status">
            <p>
              Quedaron cambios sin guardar de <strong>{copia.nombre}</strong> (autoguardado el {fecha(copia.fecha)}).
            </p>
            <div className="bienvenida-acciones">
              <button type="button" className="boton primario" onClick={recuperar}>
                Recuperar
              </button>
              <button type="button" className="boton" onClick={() => void descartar()}>
                Descartar
              </button>
            </div>
          </div>
        )}
        <div className="bienvenida-acciones">
          <button type="button" className="boton primario" onClick={onNuevo}>
            Nuevo proyecto
          </button>
          <button type="button" className="boton" onClick={() => void abrirProyecto()}>
            Abrir proyecto…
          </button>
        </div>
        {recientes.length > 0 && (
          <section className="recientes" aria-labelledby="titulo-recientes">
            <h2 id="titulo-recientes">Recientes</h2>
            <ul role="list">
              {recientes.map((r) => {
                const { archivo, carpeta } = partesRuta(r.ruta);
                return (
                  <li key={r.ruta}>
                    <button type="button" className="reciente" title={r.ruta} onClick={() => void abrirReciente(r.ruta)}>
                      <span className="reciente-nombre">{r.nombre}</span>
                      <span className="reciente-archivo">
                        {archivo} · {carpeta}
                      </span>
                      <span className="reciente-fecha">{fecha(r.fecha)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        <p className="bienvenida-atajos">
          <kbd>Ctrl</kbd>+<kbd>N</kbd> nuevo · <kbd>Ctrl</kbd>+<kbd>O</kbd> abrir · <kbd>Ctrl</kbd>+
          <kbd>S</kbd> guardar
        </p>
      </div>
    </main>
  );
}
