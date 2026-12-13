import type { RefObject } from 'react';
import type * as THREE from 'three';
import type { GeometriaGabinete } from '../../core/catalogo/gabinete.ts';
import { aplicarEstilo3D } from '../../core/estilos/estado.ts';
import type { Estado, Id, Tablero } from '../../core/model/tipos.ts';
import { geometriaRiel, geometriaTapa, material } from './geometria/recursos.ts';

const CHAPA = '#e4e6e9';
const RIEL = '#b9bdc2';
const TAPA = '#d9dce0';
const PARED = 1.5;
/** Alto del frente de los aparatos que asoma por el troquel (docs/04). */
const ALTO_TROQUEL = 46;
/** Profundidad de los hombros de los aparatos, donde están los bornes. */
const PROF_HOMBRO = 44;
/**
 * Separación de la tapa delante de los hombros. Por detrás pasan el peine
 * (llega a hombro + 5,5) y los cables con puntera de hasta 35 mm² (unos
 * hombro + 5); así no atraviesan la tapa. Los frentes asoman ~19 mm.
 */
const SEPARACION_TAPA = 7;

interface Props {
  geo: GeometriaGabinete;
  gabinete: Tablero['gabinete'];
  rieles: Tablero['rieles'];
  estado: Estado;
  semitransparente: boolean;
  mostrarTapa: boolean;
  mostrarPuerta: boolean;
  /** Planos invisibles por riel, para ubicar el arrastre. */
  planosRiel: RefObject<Map<Id, THREE.Mesh>>;
}

export function Gabinete3D({ geo, gabinete, rieles, estado, semitransparente, mostrarTapa, mostrarPuerta, planosRiel }: Props) {
  const chapa = aplicarEstilo3D(CHAPA, estado, semitransparente && estado === 'existente');
  const mChapa = material(chapa.color, chapa.opacidad, 0.6, 0.1);
  const { ancho, alto, prof } = geo;
  const anchoModulos = gabinete.modulosPorFila * geo.pasoModulo;
  const alturaFila = geo.yFilas.length > 1 ? Math.abs((geo.yFilas[0] ?? 0) - (geo.yFilas[1] ?? 0)) : 125;

  return (
    <group dispose={null}>
      {/* Fondo y paredes */}
      <mesh position={[ancho / 2, alto / 2, PARED / 2]} material={mChapa}>
        <boxGeometry args={[ancho, alto, PARED]} />
      </mesh>
      {[
        { p: [PARED / 2, alto / 2, prof / 2], s: [PARED, alto, prof] },
        { p: [ancho - PARED / 2, alto / 2, prof / 2], s: [PARED, alto, prof] },
        { p: [ancho / 2, PARED / 2, prof / 2], s: [ancho, PARED, prof] },
        { p: [ancho / 2, alto - PARED / 2, prof / 2], s: [ancho, PARED, prof] },
      ].map((w, i) => (
        <mesh key={i} position={w.p as [number, number, number]} material={mChapa}>
          <boxGeometry args={w.s as [number, number, number]} />
        </mesh>
      ))}

      {/* Embutir: marco que apoya contra la pared. */}
      {gabinete.montaje === 'embutir' &&
        [
          { p: [ancho / 2, -10, prof], s: [ancho + 40, 20, 2] },
          { p: [ancho / 2, alto + 10, prof], s: [ancho + 40, 20, 2] },
          { p: [-10, alto / 2, prof], s: [20, alto, 2] },
          { p: [ancho + 10, alto / 2, prof], s: [20, alto, 2] },
        ].map((w, i) => (
          <mesh key={`m${i}`} position={w.p as [number, number, number]} material={mChapa}>
            <boxGeometry args={w.s as [number, number, number]} />
          </mesh>
        ))}

      {/* Rieles TS35 y sus planos invisibles para el arrastre. */}
      {rieles.map((r) => {
        const y = geo.yFilas[r.fila] ?? 0;
        const largoRiel = r.modulos * geo.pasoModulo;
        return (
          <group key={r.id}>
            <mesh
              geometry={geometriaRiel(largoRiel + 20)}
              material={material(RIEL, 1, 0.4, 0.6)}
              position={[geo.xModulo0 - 10, y, geo.riel.zBase]}
            />
            <mesh
              position={[geo.xModulo0 + largoRiel / 2, y, geo.zAparatos + 0.2]}
              userData={{ rielId: r.id }}
              ref={(m) => {
                if (m) planosRiel.current.set(r.id, m);
                else planosRiel.current.delete(r.id);
              }}
            >
              <planeGeometry args={[largoRiel, alturaFila]} />
              <meshBasicMaterial visible={false} />
            </mesh>
          </group>
        );
      })}

      {mostrarTapa && (
        <mesh
          geometry={geometriaTapa(
            ancho - 2 * PARED,
            alto - 2 * PARED,
            geo.yFilas.map((y) => ({
              x: geo.xModulo0 - PARED - 1,
              y: y - ALTO_TROQUEL / 2 - PARED,
              ancho: anchoModulos + 2,
              alto: ALTO_TROQUEL,
            })),
          )}
          material={material(TAPA, chapa.opacidad, 0.55, 0.1)}
          position={[PARED, PARED, geo.zAparatos + PROF_HOMBRO + SEPARACION_TAPA]}
        />
      )}

      {mostrarPuerta && (
        <mesh position={[ancho / 2, alto / 2, prof + 3]} material={material('#9fb4c8', 0.22, 0.1, 0.2)}>
          <boxGeometry args={[ancho, alto, 2]} />
        </mesh>
      )}
    </group>
  );
}
