/**
 * Lo que dibuja WebGL en la planta: las líneas de cada capa visible (un solo
 * LineSegments por capa, para que un DXF grande ande fluido), el relleno de
 * los muros y de los sombreados, y lo elegido resaltado. Los textos van en el
 * lienzo 2D de encima.
 */
import { useEffect, useLayoutEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { CapaPlanta, EntidadPlanta, Id } from '../../core/model/tipos.ts';
import { anidarContornos, esquinasMuro } from '../../core/planta/geometria.ts';
import { COLOR_ELEGIDO, GRIS_PLANTA, tramosDe } from './vista.ts';

type Muro = Extract<EntidadPlanta, { tipo: 'muro' }>;
/** Muros de una capa, cacheados por la lista (si la capa no cambió, no se rehace su relleno). */
const cacheMuros = new WeakMap<readonly EntidadPlanta[], Muro[]>();
function murosDe(lista: readonly EntidadPlanta[]): Muro[] {
  let m = cacheMuros.get(lista);
  if (!m) {
    m = lista.filter((e): e is Muro => e.tipo === 'muro');
    cacheMuros.set(lista, m);
  }
  return m;
}

type Sombreado = Extract<EntidadPlanta, { tipo: 'sombreado' }>;
const cacheSombreados = new WeakMap<readonly EntidadPlanta[], Sombreado[]>();
function sombreadosDe(lista: readonly EntidadPlanta[]): Sombreado[] {
  let m = cacheSombreados.get(lista);
  if (!m) {
    m = lista.filter((e): e is Sombreado => e.tipo === 'sombreado');
    cacheSombreados.set(lista, m);
  }
  return m;
}

/** Triángulos del relleno de los sombreados (con sus huecos, regla par-impar). */
function geometriaSombreados(sombreados: readonly Sombreado[]): THREE.BufferGeometry {
  const pos: number[] = [];
  for (const s of sombreados) {
    for (const { exterior, huecos } of anidarContornos(s.contornos)) {
      const v = (q: readonly [number, number]) => new THREE.Vector2(q[0], q[1]);
      const ext = exterior.map(v);
      const hs = huecos.map((h) => h.map(v));
      const todos = [...ext, ...hs.flat()];
      for (const tri of THREE.ShapeUtils.triangulateShape(ext, hs)) {
        for (const i of tri) {
          const q = todos[i];
          if (q) pos.push(q.x, q.y, -0.02);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  return g;
}

/** `conSombreados`: también el contorno de los sombreados (para resaltar lo elegido; si no, se ve su relleno). */
function geometriaLineas(entidades: readonly EntidadPlanta[], conSombreados: boolean): THREE.BufferGeometry {
  const lista = conSombreados ? entidades : entidades.filter((e) => e.tipo !== 'sombreado');
  let n = 0;
  for (const e of lista) n += tramosDe(e).length;
  const pos = new Float32Array((n / 2) * 3);
  let k = 0;
  for (const e of lista) {
    const t = tramosDe(e);
    for (let i = 0; i < t.length; i += 2) {
      pos[k++] = t[i] as number;
      pos[k++] = t[i + 1] as number;
      pos[k++] = 0;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return g;
}

function geometriaMuros(muros: readonly Extract<EntidadPlanta, { tipo: 'muro' }>[]): THREE.BufferGeometry {
  const pos = new Float32Array(muros.length * 18);
  let k = 0;
  for (const m of muros) {
    const [p1, p2, p3, p4] = esquinasMuro(m.a, m.b, m.espesor);
    for (const p of [p1, p2, p3, p1, p3, p4]) {
      pos[k++] = p[0];
      pos[k++] = p[1];
      pos[k++] = -0.01;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return g;
}

function Lineas({ entidades, color, orden = 0, conSombreados = false }: { entidades: readonly EntidadPlanta[]; color: string; orden?: number; conSombreados?: boolean }) {
  const g = useMemo(() => geometriaLineas(entidades, conSombreados), [entidades, conSombreados]);
  useEffect(() => () => g.dispose(), [g]);
  return (
    <lineSegments geometry={g} renderOrder={orden} frustumCulled={false}>
      <lineBasicMaterial color={color} />
    </lineSegments>
  );
}

function RellenoMuros({ muros, color }: { muros: readonly Extract<EntidadPlanta, { tipo: 'muro' }>[]; color: string }) {
  const g = useMemo(() => geometriaMuros(muros), [muros]);
  useEffect(() => () => g.dispose(), [g]);
  return (
    <mesh geometry={g} frustumCulled={false}>
      <meshBasicMaterial color={color} transparent opacity={0.28} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  );
}

function RellenoSombreados({ sombreados, color, opacidad }: { sombreados: readonly Sombreado[]; color: string; opacidad: number }) {
  const g = useMemo(() => geometriaSombreados(sombreados), [sombreados]);
  useEffect(() => () => g.dispose(), [g]);
  return (
    <mesh geometry={g} frustumCulled={false} renderOrder={-1}>
      <meshBasicMaterial color={color} transparent opacity={opacidad} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  );
}

export interface PropsEscena {
  porCapa: ReadonlyMap<Id, readonly EntidadPlanta[]>;
  capas: readonly CapaPlanta[];
  gris: boolean;
  elegidas: readonly EntidadPlanta[];
}

export function EscenaPlanta({ porCapa, capas, gris, elegidas }: PropsEscena) {
  const invalidate = useThree((s) => s.invalidate);
  // Con frameloop "demand", cada cambio de lo dibujado pide un cuadro.
  useLayoutEffect(() => invalidate(), [porCapa, capas, gris, elegidas, invalidate]);
  const murosPorCapa = useMemo(() => {
    const m = new Map<Id, Muro[]>();
    for (const [id, lista] of porCapa) m.set(id, murosDe(lista));
    return m;
  }, [porCapa]);
  // Sombreados de cada capa, separados en sólidos y tramas (las tramas, más suaves).
  const sombreadosPorCapa = useMemo(() => {
    const m = new Map<Id, { solidos: Sombreado[]; tramas: Sombreado[] }>();
    for (const [id, lista] of porCapa) {
      const todos = sombreadosDe(lista);
      if (todos.length > 0) m.set(id, { solidos: todos.filter((x) => x.solido), tramas: todos.filter((x) => !x.solido) });
    }
    return m;
  }, [porCapa]);
  return (
    <>
      {capas.map((c) => {
        const lista = porCapa.get(c.id);
        if (!c.visible || !lista || lista.length === 0) return null;
        const color = gris ? GRIS_PLANTA : c.color;
        const muros = murosPorCapa.get(c.id) ?? [];
        const somb = sombreadosPorCapa.get(c.id);
        return (
          <group key={c.id}>
            {somb && somb.solidos.length > 0 && <RellenoSombreados sombreados={somb.solidos} color={color} opacidad={0.35} />}
            {somb && somb.tramas.length > 0 && <RellenoSombreados sombreados={somb.tramas} color={color} opacidad={0.14} />}
            {muros.length > 0 && <RellenoMuros muros={muros} color={color} />}
            <Lineas entidades={lista} color={color} />
          </group>
        );
      })}
      {elegidas.length > 0 && <Lineas entidades={elegidas} color={COLOR_ELEGIDO} orden={10} conSombreados />}
    </>
  );
}
