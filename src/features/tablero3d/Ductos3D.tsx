/**
 * Los ductos que llegan al tablero, como un tramo de caño que sale del gabinete
 * por el lado elegido (arriba, abajo, izquierda o derecha). Las bocas salen de
 * geometria/ductos.ts, las mismas por donde entran los cables. Diámetro: el
 * del ducto (20 mm si no está cargado). Color: gris el aislante, metálico el
 * de acero, con el estilo de su estado.
 */
import type { GeometriaGabinete } from '../../core/catalogo/gabinete.ts';
import { aplicarEstilo3D } from '../../core/estilos/estado.ts';
import type { Ducto, Id } from '../../core/model/tipos.ts';
import { bocasDeDuctos } from './geometria/ductos.ts';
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
  return (
    <group>
      {bocasDeDuctos(ductos, tableroId, geo).map(({ ducto: d, lado, pos, radio }, i) => {
        const [x, y, z] = pos;
        // El caño arranca en la boca y sigue hacia afuera.
        const centro: [number, number, number] =
          lado === 'superior' ? [x, y + LARGO / 2, z] : lado === 'inferior' ? [x, y - LARGO / 2, z] : lado === 'izquierda' ? [x - LARGO / 2, y, z] : [x + LARGO / 2, y, z];
        const vertical = lado === 'superior' || lado === 'inferior';
        const metalico = d.tipo === 'metalico_liviano' || d.tipo === 'metalico_pesado';
        const e = aplicarEstilo3D(metalico ? '#9aa1a8' : '#7d8288', d.estado, semitransparente && d.estado === 'existente');
        return (
          <mesh
            key={`${d.id}-${i}`}
            position={centro}
            rotation={[0, 0, vertical ? 0 : Math.PI / 2]}
            material={material(e.color, e.opacidad, metalico ? 0.35 : 0.8, metalico ? 0.6 : 0)}
          >
            <cylinderGeometry args={[radio, radio, LARGO, 24, 1, true]} />
          </mesh>
        );
      })}
    </group>
  );
}
