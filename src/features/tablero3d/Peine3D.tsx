import { useLayoutEffect, useMemo, useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { itemAparato } from '../../core/catalogo/catalogo.ts';
import type { GeometriaGabinete } from '../../core/catalogo/gabinete.ts';
import { aplicarEstilo3D } from '../../core/estilos/estado.ts';
import type { Estado } from '../../core/model/tipos.ts';
import { contornoCaja, MATERIAL_SELECCION, material } from './geometria/recursos.ts';

const AISLACION = '#b8b2a4';
const COBRE = '#c07a3a';
const DIENTE = new THREE.BoxGeometry(3, 1, 2);

/** Medidas de los aparatos que llevan peine (las de la térmica 1P del catálogo). */
function medidasAparato() {
  const dim = itemAparato('termica-1p')?.dimMm;
  return { alto: dim?.alto ?? 85, hombro: dim?.profHombro ?? 44 };
}

interface Props {
  geo: GeometriaGabinete;
  fila: number;
  modulo: number;
  largo: number;
  lado: 'superior' | 'inferior';
  estado: Estado;
  seleccionado?: boolean;
  semitransparente?: boolean;
  /** Fantasma del arrastre: verde si entra, rojo si no. */
  fantasma?: { valido: boolean };
  onPointerDown?: (e: ThreeEvent<PointerEvent>) => void;
}

/** Peine de distribución: barra aislada sobre la fila de bornes, con un diente por módulo. */
export function Peine3D({ geo, fila, modulo, largo, lado, estado, seleccionado, semitransparente, fantasma, onPointerDown }: Props) {
  const { alto, hombro } = medidasAparato();
  const yc = geo.yFilas[fila] ?? 0;
  const arriba = lado === 'superior';
  const yBorne = arriba ? yc + alto / 2 - 7 : yc - alto / 2 + 7;
  const yBarra = yBorne + (arriba ? 7 : -7);
  const x0 = geo.xModulo0 + modulo * geo.pasoModulo;
  const ancho = largo * geo.pasoModulo - 2;
  const z = geo.zAparatos + hombro + 3;
  const estilo = fantasma
    ? { color: fantasma.valido ? '#43a047' : '#e53935', opacidad: 0.5 }
    : aplicarEstilo3D(AISLACION, estado, Boolean(semitransparente) && estado === 'existente');

  const dientes = useRef<THREE.InstancedMesh>(null);
  const altoDiente = Math.abs(yBarra - yBorne);
  const matriz = useMemo(() => new THREE.Matrix4(), []);
  useLayoutEffect(() => {
    const m = dientes.current;
    if (!m) return;
    for (let k = 0; k < largo; k++) {
      matriz.compose(
        new THREE.Vector3(x0 + (k + 0.5) * geo.pasoModulo, (yBarra + yBorne) / 2, z - 1),
        new THREE.Quaternion(),
        new THREE.Vector3(1, altoDiente, 1),
      );
      m.setMatrixAt(k, matriz);
    }
    m.instanceMatrix.needsUpdate = true;
  }, [largo, x0, yBarra, yBorne, z, altoDiente, geo.pasoModulo, matriz]);

  return (
    <group onPointerDown={onPointerDown} dispose={null}>
      <mesh position={[x0 + 1 + ancho / 2, yBarra, z]} material={material(estilo.color, estilo.opacidad, 0.6)}>
        <boxGeometry args={[ancho, 6, 4]} />
      </mesh>
      {!fantasma && (
        <>
          {/* Tapas de los extremos. */}
          {[x0 + 1, x0 + 1 + ancho].map((x) => (
            <mesh key={x} position={[x, yBarra, z]} material={material('#6f6b63', estilo.opacidad)}>
              <boxGeometry args={[1.5, 7, 5]} />
            </mesh>
          ))}
          <instancedMesh key={largo} ref={dientes} args={[DIENTE, material(COBRE, estilo.opacidad, 0.35, 0.7), largo]} />
          {seleccionado && (
            <lineSegments geometry={contornoCaja(ancho, 6, 4)} material={MATERIAL_SELECCION} position={[x0 + 1 + ancho / 2, yBarra, z]} />
          )}
        </>
      )}
    </group>
  );
}
