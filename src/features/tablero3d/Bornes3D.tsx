import { useState } from 'react';
import * as THREE from 'three';
import { itemAparato } from '../../core/catalogo/catalogo.ts';
import { colocacion, type GeometriaGabinete } from '../../core/catalogo/gabinete.ts';
import type { Id, Tablero } from '../../core/model/tipos.ts';
import { posicionBorne } from './geometria/cables.ts';
import { material } from './geometria/recursos.ts';

const ESFERA = new THREE.SphereGeometry(3.4, 14, 10);
const MARCA = new THREE.SphereGeometry(2.2, 12, 8);
const COLOR = { normal: '#9aa4ad', encima: '#1f5fae', origen: '#43a047', error: '#e53935', advertencia: '#f9a825' };

interface Props {
  tablero: Tablero;
  geo: GeometriaGabinete;
  /** "idAparato:idBorne" → nivel del problema más grave de ese borne. */
  problemas: ReadonlyMap<string, 'error' | 'advertencia'>;
  cablear: boolean;
  origen: { elementoId: Id; borneId: string } | null;
  onElegir: (elementoId: Id, borneId: string) => void;
}

/**
 * Bornes del tablero. Con la herramienta Cablear, cada borne es una esfera
 * para elegir origen y destino. Siempre se marcan los bornes con errores; los
 * avisos (por ejemplo, borne sin conectar) solo al cablear.
 */
export function Bornes3D({ tablero, geo, problemas, cablear, origen, onElegir }: Props) {
  const [encima, setEncima] = useState<string | null>(null);
  const filaDe = new Map(tablero.rieles.map((r) => [r.id, r.fila]));

  return (
    <group dispose={null}>
      {tablero.dispositivos.flatMap((d) => {
        const item = itemAparato(d.catalogoId);
        const c = item ? colocacion(geo, d, item, filaDe) : null;
        if (!item || !c) return [];
        return item.bornes.map((b) => {
          const clave = `${d.id}:${b.id}`;
          const pos = posicionBorne(c, item, b);
          pos.z += 2;
          const problema = problemas.get(clave);
          if (!cablear) {
            return problema === 'error' ? <mesh key={clave} geometry={MARCA} material={material(COLOR.error)} position={pos} /> : null;
          }
          const esOrigen = origen?.elementoId === d.id && origen.borneId === b.id;
          const color = esOrigen ? COLOR.origen : encima === clave ? COLOR.encima : problema ? COLOR[problema] : COLOR.normal;
          return (
            <mesh
              key={clave}
              geometry={ESFERA}
              material={material(color)}
              position={pos}
              onPointerOver={(e) => {
                e.stopPropagation();
                setEncima(clave);
              }}
              onPointerOut={() => setEncima((x) => (x === clave ? null : x))}
              // Elige al apretar, como el clic sobre el aparato: así un clic elige una sola vez.
              onPointerDown={(e) => {
                if (e.nativeEvent.button !== 0) return;
                e.stopPropagation();
                onElegir(d.id, b.id);
              }}
            />
          );
        });
      })}
    </group>
  );
}
