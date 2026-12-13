import { useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import { rotuloFrente } from '../../core/catalogo/catalogo.ts';
import type { ItemAparato } from '../../core/catalogo/tipos.ts';
import { aplicarEstilo3D } from '../../core/estilos/estado.ts';
import type { Dispositivo } from '../../core/model/tipos.ts';
import { contornoCaja, GEOMETRIA_TORNILLO, geometriaCuerpo, MATERIAL_SELECCION, material, rotulo } from './geometria/recursos.ts';

/** Plástico blanco mate de los aparatos (docs/04-COMPONENTES.md). */
const PLASTICO = '#f3f3ef';
const RANURA = '#3b3b3b';
const TORNILLO = '#8d9094';


interface Props {
  dispositivo: Dispositivo;
  item: ItemAparato;
  posicion: [number, number, number];
  seleccionado?: boolean;
  semitransparente?: boolean;
  /** Fantasma del arrastre: verde si entra, rojo si no. */
  fantasma?: { valido: boolean };
  onPointerDown?: (e: ThreeEvent<PointerEvent>) => void;
}

/** Rótulo como plano: entra en el ancho disponible, achicando el alto si hace falta. */
export function Rotulo(props: { texto: string; x: number; y: number; z: number; anchoMax: number; alto: number; fondo?: string | null }) {
  const r = rotulo(props.texto, '#202020', props.fondo ?? null);
  const alto = Math.min(props.alto, props.anchoMax / r.aspecto);
  return (
    <mesh position={[props.x, props.y, props.z]} material={r.material}>
      <planeGeometry args={[alto * r.aspecto, alto]} />
    </mesh>
  );
}

export function Aparato3D({ dispositivo: d, item, posicion, seleccionado, semitransparente, fantasma, onPointerDown }: Props) {
  const dim = item.dimMm;
  const transparente = Boolean(semitransparente) && d.estado === 'existente';
  const cuerpo = fantasma
    ? { color: fantasma.valido ? '#43a047' : '#e53935', opacidad: 0.45 }
    : aplicarEstilo3D(PLASTICO, d.estado, transparente);
  const palanca = aplicarEstilo3D(item.colorPalanca, d.estado, transparente);

  const yInf = (dim.alto - dim.altoFrente) / 2;
  const ySup = yInf + dim.altoFrente;
  const zFrente = dim.prof + 0.05;
  const xc = dim.ancho / 2;
  const esDiferencial = item.tipo === 'diferencial';
  // Los protectores no tienen palanca: el de transitorias trae cartuchos enchufables; el de tensión, una pantalla.
  const conPalanca = item.tipo === 'termica' || item.tipo === 'diferencial' || item.tipo === 'general';
  const anchoPoloFrente = dim.ancho / item.polos.length;
  // La palanca ocupa todo el ancho en térmicas y generales; en el diferencial, la mitad izquierda.
  const anchoPalanca = esDiferencial ? dim.ancho / 2 - 4 : Math.min(dim.ancho - 5, item.modulos === 1 ? 8 : dim.ancho - 5);
  const xPalanca = esDiferencial ? dim.ancho / 4 : xc;
  const altoPalanca = item.tipo === 'general' ? 12 : 9;
  const rotuloTexto = useMemo(() => rotuloFrente(d, item), [d, item]);

  return (
    <group position={posicion} onPointerDown={onPointerDown} dispose={null}>
      <mesh geometry={geometriaCuerpo(dim)} material={material(cuerpo.color, cuerpo.opacidad)} />

      {!fantasma && (
        <>
          {conPalanca && (
            <>
              {/* Ranura y palanca (arriba = cerrado). */}
              <mesh position={[xPalanca, ySup - 13, zFrente]} material={material(RANURA, cuerpo.opacidad)}>
                <planeGeometry args={[anchoPalanca + 2, 20]} />
              </mesh>
              <mesh position={[xPalanca, ySup - 8.5, dim.prof + 3]} material={material(palanca.color, palanca.opacidad, 0.5)}>
                <boxGeometry args={[anchoPalanca, altoPalanca, 6]} />
              </mesh>
            </>
          )}

          {item.tipo === 'protector_transitorias' &&
            item.polos.map((_, i) => (
              <group key={i}>
                {/* Cartucho enchufable por polo, con su ventanita verde (en servicio). */}
                <mesh position={[anchoPoloFrente * (i + 0.5), ySup - 11, dim.prof + 2]} material={material('#e9e9e4', cuerpo.opacidad, 0.6)}>
                  <boxGeometry args={[anchoPoloFrente - 2.2, 20, 4]} />
                </mesh>
                <mesh position={[anchoPoloFrente * (i + 0.5), ySup - 6, dim.prof + 4.05]} material={material('#2e9d4a', cuerpo.opacidad, 0.4)}>
                  <planeGeometry args={[Math.min(7, anchoPoloFrente - 6), 3.5]} />
                </mesh>
              </group>
            ))}

          {item.tipo === 'protector_tension' && (
            <>
              {/* Pantalla y luz de "en servicio". */}
              <mesh position={[xc, ySup - 10, zFrente + 0.02]} material={material('#1d2b22', cuerpo.opacidad, 0.3)}>
                <planeGeometry args={[Math.min(dim.ancho - 8, 26), 10]} />
              </mesh>
              <Rotulo texto="230V" x={xc} y={ySup - 10} z={zFrente + 0.04} anchoMax={Math.min(dim.ancho - 10, 22)} alto={5} fondo="#9fe3b0" />
              <mesh position={[dim.ancho - 5, ySup - 19, zFrente + 0.03]} material={material('#2e9d4a', cuerpo.opacidad, 0.3)}>
                <circleGeometry args={[1.3, 16]} />
              </mesh>
            </>
          )}

          {esDiferencial && (
            <>
              <mesh position={[(dim.ancho * 3) / 4, ySup - 12, dim.prof + 1]} material={material('#f2c200', cuerpo.opacidad, 0.5)}>
                <boxGeometry args={[6, 6, 2]} />
              </mesh>
              <Rotulo texto="T" x={(dim.ancho * 3) / 4} y={ySup - 12} z={dim.prof + 2.05} anchoMax={5} alto={4.5} />
            </>
          )}

          <Rotulo texto={rotuloTexto} x={xc} y={yInf + 14} z={zFrente + 0.01} anchoMax={dim.ancho - 3} alto={6} />
          {d.etiqueta && (
            <Rotulo texto={d.etiqueta} x={xc} y={yInf + 5.5} z={zFrente + 0.01} anchoMax={dim.ancho - 2} alto={4.5} fondo="#ffffff" />
          )}

          {item.bornes.map((b) => (
            <mesh
              key={b.id}
              geometry={GEOMETRIA_TORNILLO}
              material={material(TORNILLO, cuerpo.opacidad, 0.35, 0.6)}
              position={[b.posMm[0], b.posMm[1], b.posMm[2] + 0.5]}
            />
          ))}

          {seleccionado && (
            <lineSegments
              geometry={contornoCaja(dim.ancho, dim.alto, dim.prof)}
              material={MATERIAL_SELECCION}
              position={[xc, dim.alto / 2, dim.prof / 2]}
            />
          )}
        </>
      )}
    </group>
  );
}
