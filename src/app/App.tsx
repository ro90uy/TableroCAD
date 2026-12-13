import { useCallback, useEffect, useState } from 'react';
import { iniciarAutoguardado } from './autoguardado.ts';
import { deshacer, rehacer, useProyectoStore } from '../store/proyecto.ts';
import {
  abrirProyecto,
  confirmarDescartarCambios,
  crearProyectoNuevo,
  guardarProyecto,
  guardarProyectoComo,
  mostrarError,
} from './archivo.ts';
import { useAtajosDeTeclado } from './atajos.ts';
import { BarraEstado } from './BarraEstado.tsx';
import { BarraSuperior } from './BarraSuperior.tsx';
import { Bienvenida } from './Bienvenida.tsx';
import { DialogoNuevoProyecto } from './DialogoNuevoProyecto.tsx';
import { Pestanas } from './Pestanas.tsx';
import { useTituloVentana } from './tituloVentana.ts';

export function App() {
  const hayProyecto = useProyectoStore((s) => s.proyecto !== null);
  const [dialogoNuevo, setDialogoNuevo] = useState(false);

  const pedirNuevo = useCallback(async () => {
    try {
      if (await confirmarDescartarCambios()) setDialogoNuevo(true);
    } catch (error) {
      await mostrarError('No se pudo crear el proyecto', error);
    }
  }, []);

  useAtajosDeTeclado({
    nuevo: pedirNuevo,
    abrir: abrirProyecto,
    guardar: guardarProyecto,
    guardarComo: guardarProyectoComo,
    deshacer,
    rehacer,
  });
  useTituloVentana();
  // Copia cada 60 s si hay cambios sin guardar (un fallo no interrumpe el trabajo).
  useEffect(() => iniciarAutoguardado((e) => console.warn('No se pudo autoguardar', e)), []);

  return (
    <div className="app">
      <BarraSuperior onNuevo={pedirNuevo} />
      {hayProyecto ? <Pestanas /> : <Bienvenida onNuevo={pedirNuevo} />}
      <BarraEstado />
      {dialogoNuevo && (
        <DialogoNuevoProyecto
          onCancelar={() => setDialogoNuevo(false)}
          onCrear={(opciones) => {
            crearProyectoNuevo(opciones);
            setDialogoNuevo(false);
          }}
        />
      )}
    </div>
  );
}
