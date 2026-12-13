import type { ThreeEvent } from '@react-three/fiber';
import { rotuloFrente } from '../../core/catalogo/catalogo.ts';
import type { ItemAparato } from '../../core/catalogo/tipos.ts';
import { aplicarEstilo3D } from '../../core/estilos/estado.ts';
import type { Dispositivo } from '../../core/model/tipos.ts';
import { Rotulo } from './Aparato3D.tsx';
import { contornoCaja, GEOMETRIA_TORNILLO, MATERIAL_SELECCION, material } from './geometria/recursos.ts';

const BRONCE = '#c9a24a';
const COBRE = '#c4733b';
const TORNILLO = '#b8b9b4';
const TAPA = '#dfe9ef';
/** Ancho de los soportes de los extremos. */
const SOPORTE = 5;
/** Sección de las barras de la bornera de distribución. */
const BARRA = 8;

interface Props {
  dispositivo: Dispositivo;
  item: ItemAparato;
  posicion: [number, number, number];
  /** Girada 90° (bornera vertical contra el fondo). */
  vertical?: boolean;
  /** Hex de la marca de cada polo (borneras de distribución), en el orden de item.polos. */
  coloresPolo: string[];
  seleccionado?: boolean;
  semitransparente?: boolean;
  /** Vista previa al arrastrar: verde si entra, rojo si no. */
  fantasma?: { valido: boolean };
  onPointerDown?: (e: ThreeEvent<PointerEvent>) => void;
}

/**
 * Borneras como las de las fotos de referencia:
 * - De neutro y de tierra: barra de bronce con los tornillos arriba, sobre una
 *   base aislante del color de la bornera, con soportes en los extremos.
 * - De distribución: barras de cobre escalonadas (una por polo) entre dos
 *   soportes negros, con tapa transparente. Una marca de color por polo.
 * Coordenadas propias: x a lo largo, y hacia arriba, z hacia el frente.
 */
export function Bornera3D(props: Props) {
  const { dispositivo: d, item, posicion, vertical, seleccionado, fantasma, onPointerDown } = props;
  const dim = item.dimMm;
  const transparente = Boolean(props.semitransparente) && d.estado === 'existente';
  const estilo = (hex: string) => (fantasma ? { color: fantasma.valido ? '#43a047' : '#e53935', opacidad: 0.45 } : aplicarEstilo3D(hex, d.estado, transparente));
  const cuerpo = estilo(item.colorCuerpo ?? '#2b2b2b');
  const mCuerpo = material(cuerpo.color, cuerpo.opacidad, 0.7);
  const tornillo = estilo(TORNILLO);
  // Vertical: giro de 90° antihorario alrededor del borde derecho (ver puntoColocado).
  const ubicacion = vertical
    ? { position: [posicion[0] + dim.alto, posicion[1], posicion[2]] as [number, number, number], rotation: [0, 0, Math.PI / 2] as [number, number, number] }
    : { position: posicion };

  const soportes = [SOPORTE / 2, dim.ancho - SOPORTE / 2].map((x) => (
    <mesh key={x} position={[x, dim.alto / 2, dim.prof / 2]} material={mCuerpo}>
      <boxGeometry args={[SOPORTE, dim.alto, dim.prof]} />
    </mesh>
  ));

  const tornillos = item.bornes.map((b) => (
    <mesh
      key={b.id}
      geometry={GEOMETRIA_TORNILLO}
      material={material(tornillo.color, tornillo.opacidad, 0.35, 0.6)}
      position={[b.posMm[0], b.posMm[1], b.posMm[2] + 0.6]}
    />
  ));

  let contenido;
  if (item.tipo === 'bornera_distribucion') {
    const cobre = estilo(COBRE);
    const tapa = estilo(TAPA);
    const barras = item.polos.map((_, p): readonly [number, number, number] => item.bornes.find((b) => b.id === `${p + 1}E`)?.posMm ?? [0, 0, 0]);
    contenido = (
      <>
        {/* Base entre los soportes */}
        <mesh position={[dim.ancho / 2, dim.alto / 2, 3]} material={mCuerpo}>
          <boxGeometry args={[dim.ancho - 2 * SOPORTE, dim.alto, 6]} />
        </mesh>
        {soportes}
        {barras.map(([, y, z], p) => {
          const marca = fantasma ? cuerpo : aplicarEstilo3D(props.coloresPolo[p] ?? '#ffffff', d.estado, transparente);
          return (
            <group key={p}>
              {/* Barra de cobre, apoyada en un pilar de la base */}
              <mesh position={[dim.ancho / 2, y, z - BARRA / 2]} material={material(cobre.color, cobre.opacidad, 0.35, 0.7)}>
                <boxGeometry args={[dim.ancho - 2 * SOPORTE, BARRA, BARRA]} />
              </mesh>
              <mesh position={[dim.ancho / 2, y, (z - BARRA) / 2 + 3]} material={mCuerpo}>
                <boxGeometry args={[12, BARRA - 2, Math.max(1, z - BARRA - 6)]} />
              </mesh>
              {/* Marca de color del polo, en el soporte izquierdo */}
              <mesh position={[SOPORTE / 2, y, dim.prof + 0.05]} material={material(marca.color, marca.opacidad, 0.5)}>
                <planeGeometry args={[SOPORTE - 1, BARRA]} />
              </mesh>
            </group>
          );
        })}
        {tornillos}
        {/* Tapa transparente: no toma clics, para no tapar los bornes al cablear. */}
        <mesh
          position={[dim.ancho / 2, dim.alto / 2, dim.prof + 0.9]}
          material={material(tapa.color, Math.min(tapa.opacidad, 0.28), 0.1)}
          raycast={() => null}
        >
          <boxGeometry args={[dim.ancho, dim.alto, 1.5]} />
        </mesh>
        {!fantasma && <Rotulo texto={rotuloFrente(d, item)} x={dim.ancho / 2} y={dim.alto - 5} z={dim.prof + 1.8} anchoMax={dim.ancho - 12} alto={5} />}
      </>
    );
  } else {
    // Neutro o tierra: base aislante, soportes y barra de bronce.
    const bronce = estilo(BRONCE);
    const zBarra = dim.prof - 4;
    contenido = (
      <>
        <mesh position={[dim.ancho / 2, dim.alto / 2, 5]} material={mCuerpo}>
          <boxGeometry args={[dim.ancho, dim.alto * 0.7, 10]} />
        </mesh>
        {soportes}
        <mesh position={[dim.ancho / 2, dim.alto / 2, (10 + zBarra) / 2]} material={material(bronce.color, bronce.opacidad, 0.3, 0.75)}>
          <boxGeometry args={[dim.ancho - 2 * SOPORTE - 1, 10, zBarra - 10]} />
        </mesh>
        {tornillos}
      </>
    );
  }

  return (
    <group {...ubicacion} onPointerDown={onPointerDown} dispose={null}>
      {contenido}
      {seleccionado && (
        <lineSegments
          geometry={contornoCaja(dim.ancho, dim.alto, dim.prof)}
          material={MATERIAL_SELECCION}
          position={[dim.ancho / 2, dim.alto / 2, dim.prof / 2]}
        />
      )}
    </group>
  );
}
