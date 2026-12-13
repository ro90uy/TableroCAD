import { useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { TipoTerminal } from '../../core/model/tipos.ts';
import { tuboCable } from './geometria/cables.ts';
import { COLOR_SELECCION, material } from './geometria/recursos.ts';

const METAL = '#b7babd';
const EJE_Y = new THREE.Vector3(0, 1, 0);
const CILINDRO = new THREE.CylinderGeometry(1, 1, 1, 12);

interface Terminal {
  tipo: TipoTerminal;
  /** Hex del collar de la puntera (según la sección). */
  colorCollar: string;
}

interface Props {
  puntos: THREE.Vector3[];
  radio: number;
  color: string;
  opacidad: number;
  seleccionado?: boolean;
  terminalDesde?: Terminal;
  terminalHasta?: Terminal;
  onPointerDown?: (e: ThreeEvent<PointerEvent>) => void;
}

/** Puntera (o terminal) en el extremo del cable, apuntando hacia el borne. */
function Punta({ extremo, siguiente, radio, terminal, opacidad }: { extremo: THREE.Vector3; siguiente: THREE.Vector3; radio: number; terminal: Terminal; opacidad: number }) {
  const dir = siguiente.clone().sub(extremo).normalize();
  const giro = new THREE.Quaternion().setFromUnitVectors(EJE_Y, dir);
  const en = (d: number) => extremo.clone().add(dir.clone().multiplyScalar(d));
  return (
    <>
      {/* Caño metálico que entra en el borne. */}
      <mesh geometry={CILINDRO} material={material(METAL, opacidad, 0.3, 0.8)} position={en(1.5)} quaternion={giro} scale={[radio * 0.75, 3, radio * 0.75]} />
      {terminal.tipo === 'puntera' && (
        <mesh geometry={CILINDRO} material={material(terminal.colorCollar, opacidad, 0.5)} position={en(5.5)} quaternion={giro} scale={[radio + 0.7, 5, radio + 0.7]} />
      )}
    </>
  );
}

export function Cable3D({ puntos, radio, color, opacidad, seleccionado, terminalDesde, terminalHasta, onPointerDown }: Props) {
  const geometria = useMemo(() => tuboCable(puntos, radio), [puntos, radio]);
  const resaltado = useMemo(() => (seleccionado ? tuboCable(puntos, radio + 1.2) : null), [puntos, radio, seleccionado]);
  const n = puntos.length;

  return (
    <group dispose={null}>
      <mesh geometry={geometria} material={material(color, opacidad, 0.55)} onPointerDown={onPointerDown} />
      {resaltado && <mesh geometry={resaltado} material={material(COLOR_SELECCION, 0.35)} />}
      {terminalDesde && terminalDesde.tipo !== 'ninguno' && n > 1 && (
        <Punta extremo={puntos[0] as THREE.Vector3} siguiente={puntos[1] as THREE.Vector3} radio={radio} terminal={terminalDesde} opacidad={opacidad} />
      )}
      {terminalHasta && terminalHasta.tipo !== 'ninguno' && n > 1 && (
        <Punta extremo={puntos[n - 1] as THREE.Vector3} siguiente={puntos[n - 2] as THREE.Vector3} radio={radio} terminal={terminalHasta} opacidad={opacidad} />
      )}
    </group>
  );
}
