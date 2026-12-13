/**
 * Los ductos que llegan al tablero, como un tramo de caño que sale del gabinete
 * por el lado elegido (arriba, abajo, izquierda o derecha). Los de un mismo
 * lado se reparten a lo largo de ese lado, a media profundidad. Diámetro: el
 * del ducto (20 mm si no está cargado). Color: gris el aislante, metálico el
 * de acero, con el estilo de su estado.
 */
import type { GeometriaGabinete } from '../../core/catalogo/gabinete.ts';
import { aplicarEstilo3D } from '../../core/estilos/estado.ts';
import type { Ducto, EntradaDucto, Id } from '../../core/model/tipos.ts';
import { material } from './geometria/recursos.ts';

/** Largo del tramo de caño que se dibuja afuera del gabinete, en mm. */
const LARGO = 90;

interface Props {
  ductos: readonly Ducto[];
  tableroId: Id;
  geo: GeometriaGabinete;
  semitransparente: boolean;
}

export function Ductos3D({ ductos, tableroId, geo, semitransparente }: Props) {
  // Cada ducto con una punta en este tablero y su entrada elegida, agrupados por lado.
  const porLado = new Map<EntradaDucto, Ducto[]>();
  for (const d of ductos) {
    for (const e of [d.desde, d.hasta]) {
      if (e.tipo === 'tablero' && e.tableroId === tableroId && e.entrada) porLado.set(e.entrada, [...(porLado.get(e.entrada) ?? []), d]);
    }
  }
  const { ancho, alto, prof } = geo;
  const z = prof / 2;
  const tubos: { d: Ducto; pos: [number, number, number]; rot: [number, number, number] }[] = [];
  for (const [lado, lista] of porLado) {
    lista.forEach((d, k) => {
      const f = (k + 1) / (lista.length + 1);
      if (lado === 'superior') tubos.push({ d, pos: [ancho * f, alto + LARGO / 2, z], rot: [0, 0, 0] });
      else if (lado === 'inferior') tubos.push({ d, pos: [ancho * f, -LARGO / 2, z], rot: [0, 0, 0] });
      else if (lado === 'izquierda') tubos.push({ d, pos: [-LARGO / 2, alto * f, z], rot: [0, 0, Math.PI / 2] });
      else tubos.push({ d, pos: [ancho + LARGO / 2, alto * f, z], rot: [0, 0, Math.PI / 2] });
    });
  }
  return (
    <group>
      {tubos.map(({ d, pos, rot }, i) => {
        const metalico = d.tipo === 'metalico_liviano' || d.tipo === 'metalico_pesado';
        const e = aplicarEstilo3D(metalico ? '#9aa1a8' : '#7d8288', d.estado, semitransparente && d.estado === 'existente');
        const r = (d.diametroMm ?? 20) / 2;
        return (
          <mesh key={`${d.id}-${i}`} position={pos} rotation={rot} material={material(e.color, e.opacidad, metalico ? 0.35 : 0.8, metalico ? 0.6 : 0)}>
            <cylinderGeometry args={[r, r, LARGO, 24, 1, true]} />
          </mesh>
        );
      })}
    </group>
  );
}
