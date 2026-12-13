import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { colorPuntera, hexDeColor, itemAparato, itemGabinete } from '../../core/catalogo/catalogo.ts';
import { colocacion, geometriaGabinete, huellaFondo, posicionAparato, Z_FONDO_MM, type Colocacion, type GeometriaGabinete } from '../../core/catalogo/gabinete.ts';
import { esBornera, type ItemAparato } from '../../core/catalogo/tipos.ts';
import { aplicarEstilo3D } from '../../core/estilos/estado.ts';
import { estadoVisible, filtrarProyecto } from '../../core/model/filtroVista.ts';
import type { Circuito, Dispositivo, Ducto, ExtremoConductor, Funcion, Id, MontajeFondo, Proyecto, Tablero } from '../../core/model/tipos.ts';
import { colorPorFuncion } from '../../core/norma/consultas.ts';
import { NORMA_UTE } from '../../core/norma/ute.ts';
import { colorDeConductor, contextoDeTablero, largoPeineSugerido, motivoPeine } from '../../core/tablero/cableado.ts';
import { ajustarAlFondo, motivoNoEntraFondo } from '../../core/tablero/fondo.ts';
import { coexisten, modulosDe, motivoNoEntra } from '../../core/tablero/riel.ts';
import { useProyectoStore } from '../../store/proyecto.ts';
import { mostrarMensaje, useUIStore, type Arrastre, type VistaCamara } from '../../store/ui.ts';
import { agregarAparato, agregarBorneraEnFondo, colocarBorneraEnFondo, elegirBorneParaCable, estadoNuevo, moverAparato, ponerPeine } from './acciones.ts';
import { Aparato3D } from './Aparato3D.tsx';
import { Bornera3D } from './Bornera3D.tsx';
import { Bornes3D } from './Bornes3D.tsx';
import { Cable3D } from './Cable3D.tsx';
import { Ductos3D } from './Ductos3D.tsx';
import { Gabinete3D } from './Gabinete3D.tsx';
import { posicionBorne, radioCable, rutaCable, type ExtremoRuta } from './geometria/cables.ts';
import { bocasDeDuctos, bocasPorCircuito, circuitoDeEntrada } from './geometria/ductos.ts';
import { Peine3D } from './Peine3D.tsx';
import { problemasPorBorne, useRevision } from './revision.ts';

const FOV = 35;

/**
 * Clic sobre un elemento pendiente de decidir si es selección o arrastre.
 * `mover`: solo los aparatos se arrastran; cables y peines solo se seleccionan.
 */
const gesto: { pendiente: { id: Id; x: number; y: number; sumar: boolean; mover: boolean } | null } = { pendiente: null };

type Destino =
  | {
      tipo: 'aparato' | 'peine';
      rielId: Id;
      fila: number;
      modulo: number;
      catalogoId: string;
      /** Módulos que cubre un peine. */
      largo: number;
      /** null si entra. */
      motivo: string | null;
    }
  | { tipo: 'fondo'; fondo: MontajeFondo; catalogoId: string; motivo: string | null };

/**
 * Medio alto de la banda de un riel: una bornera soltada dentro va al riel;
 * fuera (en la zona de cables o en los márgenes) va contra el fondo.
 */
const BANDA_RIEL = 45;

type Controles = { enabled: boolean; target: THREE.Vector3; update: () => void };

/**
 * Acceso a los controles de órbita en el momento de usarlos (no como valor de
 * un hook, que no se puede modificar).
 */
function useControles(): () => Controles | null {
  const get = useThree((s) => s.get);
  return useCallback(() => get().controls as unknown as Controles | null, [get]);
}

function useHayControles(): boolean {
  return useThree((s) => s.controls !== null);
}

/** Handler de pointerdown para elementos seleccionables (y arrastrables si `mover`). */
function usePresionar() {
  const controlesAhora = useControles();
  return (id: Id, mover: boolean) => (e: ThreeEvent<PointerEvent>) => {
    if (e.nativeEvent.button !== 0) return;
    e.stopPropagation();
    gesto.pendiente = { id, x: e.nativeEvent.clientX, y: e.nativeEvent.clientY, sumar: e.nativeEvent.ctrlKey || e.nativeEvent.shiftKey, mover };
    const controles = controlesAhora();
    if (controles) controles.enabled = false;
  };
}

/** Vistas rápidas: frontal, isométrica y lateral, encuadrando el gabinete. */
function ControladorVistas({ geo, tableroId }: { geo: GeometriaGabinete; tableroId: Id }) {
  const camera = useThree((s) => s.camera);
  const controlesAhora = useControles();
  const hayControles = useHayControles();
  const vista = useUIStore((s) => s.vista);

  const encuadrar = useEffectEvent((tipo: VistaCamara) => {
    const controles = controlesAhora();
    if (!controles) return;
    const tamaño = Math.max(geo.ancho, geo.alto * 1.25);
    const distancia = (tamaño / 2 / Math.tan(((FOV / 2) * Math.PI) / 180)) * 1.2 + geo.prof;
    const direccion = {
      frontal: new THREE.Vector3(0, 0, 1),
      isometrica: new THREE.Vector3(0.55, 0.4, 1).normalize(),
      lateral: new THREE.Vector3(1, 0.05, 0.12).normalize(),
    }[tipo];
    controles.target.set(0, 0, 0);
    camera.position.copy(direccion.multiplyScalar(distancia));
    camera.lookAt(0, 0, 0);
    controles.update();
  });

  useEffect(() => {
    encuadrar(vista.tipo);
  }, [vista, tableroId, hayControles]);

  return null;
}

/**
 * Arrastre con snap a módulos: aparato nuevo o peine desde el catálogo, o un
 * aparato existente (mover). Muestra el fantasma en verde si entra, en rojo si no.
 */
function ControladorArrastre(props: {
  /** Tablero completo, sin filtrar: los choques se verifican contra todo lo que hay. */
  tablero: Tablero;
  geo: GeometriaGabinete;
  planosRiel: React.RefObject<Map<Id, THREE.Mesh>>;
}) {
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const controlesAhora = useControles();
  const arrastre = useUIStore((s) => s.arrastre);
  const [destino, setDestino] = useState<Destino | null>(null);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const planoFondo = useRef<THREE.Mesh>(null);

  /** Bornera contra el fondo, centrada en el puntero. */
  const calcularFondo = (a: Arrastre): Destino | null => {
    const plano = planoFondo.current;
    if (a.tipo === 'peine' || !plano) return null;
    const moviendo = a.tipo === 'mover' ? props.tablero.dispositivos.find((d) => d.id === a.dispositivoId) : undefined;
    const catalogoId = a.tipo === 'nuevo' ? a.catalogoId : moviendo?.catalogoId;
    const item = catalogoId ? itemAparato(catalogoId) : undefined;
    const hit = raycaster.intersectObject(plano, false)[0];
    if (!catalogoId || !item?.montajeFondo || !hit) return null;
    const { geo } = props;
    const p = hit.point.clone().add(new THREE.Vector3(geo.ancho / 2, geo.alto / 2, geo.prof / 2));
    const vertical = moviendo?.fondo?.vertical ?? false;
    const h = huellaFondo({ xMm: 0, yMm: 0, vertical }, item);
    const fondo = ajustarAlFondo(props.tablero, catalogoId, { xMm: Math.round(p.x - h.x1 / 2), yMm: Math.round(p.y - h.y1 / 2), vertical });
    const motivo = motivoNoEntraFondo(props.tablero, catalogoId, fondo, moviendo?.estado ?? estadoNuevo(), new Set(moviendo ? [moviendo.id] : []));
    return { tipo: 'fondo', fondo, catalogoId, motivo };
  };

  const calcular = useEffectEvent((x: number, y: number, a: Arrastre): Destino | null => {
    const rect = gl.domElement.getBoundingClientRect();
    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;
    const ndc = new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects([...props.planosRiel.current.values()], false)[0];
    if (!hit) return calcularFondo(a);
    const rielId = hit.object.userData['rielId'] as Id;
    const riel = props.tablero.rieles.find((r) => r.id === rielId);
    if (!riel) return null;
    const local = hit.object.worldToLocal(hit.point.clone());
    const xDesdeInicio = local.x + (riel.modulos * props.geo.pasoModulo) / 2;
    if (Math.abs(local.y) > BANDA_RIEL) {
      // Fuera de la banda del riel: las borneras van al fondo.
      const fondo = calcularFondo(a);
      if (fondo) return fondo;
    }

    if (a.tipo === 'peine') {
      const modulo = Math.max(0, Math.min(riel.modulos - 1, Math.floor(xDesdeInicio / props.geo.pasoModulo)));
      const largo = largoPeineSugerido(props.tablero, rielId, modulo);
      const motivo = motivoPeine(props.tablero, {
        catalogoId: a.catalogoId,
        rielId,
        modulo,
        largoModulos: largo,
        lado: 'superior',
        seccionEquivalenteMm2: null,
        estado: estadoNuevo(),
      });
      return { tipo: 'peine', rielId, fila: riel.fila, modulo, catalogoId: a.catalogoId, largo, motivo };
    }

    const moviendo = a.tipo === 'mover' ? props.tablero.dispositivos.find((d) => d.id === a.dispositivoId) : undefined;
    const catalogoId = a.tipo === 'nuevo' ? a.catalogoId : moviendo?.catalogoId;
    if (!catalogoId) return null;
    const n = modulosDe(catalogoId);
    const modulo = Math.max(0, Math.min(riel.modulos - n, Math.round(xDesdeInicio / props.geo.pasoModulo - n / 2)));
    const estado = moviendo?.estado ?? estadoNuevo();
    const ignorar = new Set(moviendo ? [moviendo.id] : []);
    return { tipo: 'aparato', rielId, fila: riel.fila, modulo, catalogoId, largo: n, motivo: motivoNoEntra(props.tablero, rielId, modulo, n, estado, ignorar) };
  });

  const alMover = useEffectEvent((e: PointerEvent) => {
    const g = gesto.pendiente;
    const ui = useUIStore.getState();
    if (g && g.mover && !ui.arrastre && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 4) {
      ui.set({ arrastre: { tipo: 'mover', dispositivoId: g.id }, seleccion: [g.id] });
      gesto.pendiente = null;
    }
    const a = useUIStore.getState().arrastre;
    if (a) setDestino(calcular(e.clientX, e.clientY, a));
  });

  const alSoltar = useEffectEvent((e: PointerEvent) => {
    const ui = useUIStore.getState();
    const g = gesto.pendiente;
    if (g) {
      // Fue un clic: seleccionar (Ctrl o Mayús suman o quitan de la selección).
      const sel = ui.seleccion;
      ui.set({ seleccion: g.sumar ? (sel.includes(g.id) ? sel.filter((x) => x !== g.id) : [...sel, g.id]) : [g.id] });
      gesto.pendiente = null;
    }
    const a = ui.arrastre;
    if (a) {
      const d = calcular(e.clientX, e.clientY, a);
      if (d?.motivo) mostrarMensaje(d.motivo, 'error');
      else if (d?.tipo === 'fondo') {
        if (a.tipo === 'nuevo') agregarBorneraEnFondo(a.catalogoId, d.fondo);
        else if (a.tipo === 'mover') colocarBorneraEnFondo(a.dispositivoId, d.fondo);
      } else if (d && a.tipo === 'nuevo') agregarAparato(a.catalogoId, d.rielId, d.modulo);
      else if (d && a.tipo === 'mover') moverAparato(a.dispositivoId, d.rielId, d.modulo);
      else if (d && a.tipo === 'peine') ponerPeine(a.catalogoId, d.rielId, d.modulo, d.largo);
      ui.set({ arrastre: null });
      setDestino(null);
    }
    const controles = controlesAhora();
    if (controles) controles.enabled = true;
  });

  useEffect(() => {
    const mover = (e: PointerEvent) => alMover(e);
    const soltar = (e: PointerEvent) => alSoltar(e);
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
    return () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
    };
  }, []);

  useEffect(() => {
    const controles = controlesAhora();
    if (controles) controles.enabled = arrastre === null;
    document.body.classList.toggle('arrastrando', arrastre !== null);
  }, [arrastre, controlesAhora]);

  const { geo } = props;
  return (
    <>
      {/* Plano invisible del fondo, para ubicar las borneras fuera del riel. */}
      <mesh ref={planoFondo} position={[geo.ancho / 2, geo.alto / 2, Z_FONDO_MM + 0.5]}>
        <planeGeometry args={[geo.ancho, geo.alto]} />
        <meshBasicMaterial visible={false} />
      </mesh>
      {destino && arrastre && <Fantasma destino={destino} geo={geo} />}
    </>
  );
}

/** Vista previa del arrastre: verde si entra, rojo si no. */
function Fantasma({ destino, geo }: { destino: Destino; geo: GeometriaGabinete }) {
  const fantasma = { valido: destino.motivo === null };
  const item = itemAparato(destino.catalogoId);
  if (destino.tipo === 'fondo') {
    if (!item) return null;
    const d: Dispositivo = { id: '__fantasma', catalogoId: destino.catalogoId, rielId: null, modulo: 0, fondo: destino.fondo, estado: 'nuevo', params: {} };
    return (
      <Bornera3D
        dispositivo={d}
        item={item}
        posicion={[destino.fondo.xMm, destino.fondo.yMm, Z_FONDO_MM]}
        vertical={destino.fondo.vertical}
        coloresPolo={[]}
        fantasma={fantasma}
      />
    );
  }
  if (destino.tipo === 'peine') {
    return (
      <Peine3D geo={geo} fila={destino.fila} modulo={destino.modulo} largo={destino.largo} lado="superior" estado="nuevo" fantasma={fantasma} />
    );
  }
  if (!item) return null;
  const d: Dispositivo = { id: '__fantasma', catalogoId: destino.catalogoId, rielId: destino.rielId, modulo: destino.modulo, estado: 'nuevo', params: {} };
  const posicion = posicionAparato(geo, destino.fila, destino.modulo, item);
  return !esBornera(item.tipo) ? (
    <Aparato3D dispositivo={d} item={item} posicion={posicion} fantasma={fantasma} />
  ) : (
    <Bornera3D dispositivo={d} item={item} posicion={posicion} coloresPolo={[]} fantasma={fantasma} />
  );
}

/** true si dos aparatos ocupan (en parte) el mismo lugar: mismo riel y módulos, o huellas del fondo que se tocan. */
function ocupanMismoLugar(a: Dispositivo, b: Dispositivo): boolean {
  if (a.rielId !== null || b.rielId !== null) {
    return a.rielId === b.rielId && a.modulo < b.modulo + modulosDe(b.catalogoId) && b.modulo < a.modulo + modulosDe(a.catalogoId);
  }
  const ia = itemAparato(a.catalogoId);
  const ib = itemAparato(b.catalogoId);
  if (!a.fondo || !b.fondo || !ia || !ib) return false;
  const ha = huellaFondo(a.fondo, ia);
  const hb = huellaFondo(b.fondo, ib);
  return ha.x0 < hb.x1 && hb.x0 < ha.x1 && ha.y0 < hb.y1 && hb.y0 < ha.y1;
}

/** Color de la franja de cada polo de una bornera de distribución (por función y sistema). */
function coloresPolo(p: Proyecto, t: Tablero, item: ItemAparato): string[] {
  const ctx = contextoDeTablero(p, t);
  return item.polos.map((polo) => {
    const funcion: Funcion = polo === 'L' ? ((ctx.fases?.[0] as Funcion | undefined) ?? 'L1') : (polo as Funcion);
    const d = NORMA_UTE.norma ? colorPorFuncion(NORMA_UTE.norma, funcion, ctx) : null;
    return hexDeColor(d?.tipo === 'valor' ? d.valor : null).hex;
  });
}

function Aparatos(props: { proyecto: Proyecto; tablero: Tablero; geo: GeometriaGabinete; cablear: boolean }) {
  const presionar = usePresionar();
  const { geo } = props;

  /** Con Cablear: un clic sobre el aparato elige el borne más cercano al punto del clic. */
  const elegirBorneCercano = (d: Dispositivo, item: ItemAparato, c: Colocacion) => (e: ThreeEvent<PointerEvent>) => {
    if (e.nativeEvent.button !== 0) return;
    e.stopPropagation();
    // El grupo del gabinete está corrido para centrarlo en el origen.
    const local = e.point.clone().add(new THREE.Vector3(geo.ancho / 2, geo.alto / 2, geo.prof / 2));
    let mejor: { id: string; distancia: number } | null = null;
    for (const b of item.bornes) {
      const pos = posicionBorne(c, item, b);
      const distancia = Math.hypot(pos.x - local.x, pos.y - local.y);
      if (!mejor || distancia < mejor.distancia) mejor = { id: b.id, distancia };
    }
    if (mejor && mejor.distancia < 18) elegirBorneParaCable(d.id, mejor.id);
  };
  const seleccion = useUIStore((s) => s.seleccion);
  const semitransparente = useUIStore((s) => s.existenteSemitransparente);
  const filaDe = new Map(props.tablero.rieles.map((r) => [r.id, r.fila]));

  return (
    <>
      {props.tablero.dispositivos.map((d) => {
        const item = itemAparato(d.catalogoId);
        const c = item ? colocacion(geo, d, item, filaDe) : null;
        if (!item || !c) return null;
        const pos = c.origen;
        // En la vista "Todo", lo que se retira y lo nuevo pueden compartir lugar: lo que se retira va un poco adelante.
        const comparte =
          d.estado === 'retirar' && props.tablero.dispositivos.some((o) => o.id !== d.id && !coexisten(o.estado, d.estado) && ocupanMismoLugar(o, d));
        const comun = {
          dispositivo: d,
          item,
          posicion: (comparte ? [pos[0], pos[1], pos[2] + 3] : pos) as [number, number, number],
          seleccionado: seleccion.includes(d.id),
          semitransparente: semitransparente || comparte,
          onPointerDown: props.cablear ? elegirBorneCercano(d, item, c) : presionar(d.id, true),
        };
        return !esBornera(item.tipo) ? (
          <Aparato3D key={d.id} {...comun} />
        ) : (
          <Bornera3D key={d.id} {...comun} vertical={c.vertical} coloresPolo={coloresPolo(props.proyecto, props.tablero, item)} />
        );
      })}
    </>
  );
}

function Peines(props: { tablero: Tablero; geo: GeometriaGabinete }) {
  const presionar = usePresionar();
  const seleccion = useUIStore((s) => s.seleccion);
  const semitransparente = useUIStore((s) => s.existenteSemitransparente);
  const filaDe = new Map(props.tablero.rieles.map((r) => [r.id, r.fila]));
  return (
    <>
      {props.tablero.peines.map((pe) => {
        const fila = filaDe.get(pe.rielId);
        if (fila === undefined) return null;
        return (
          <Peine3D
            key={pe.id}
            geo={props.geo}
            fila={fila}
            modulo={pe.modulo}
            largo={pe.largoModulos}
            lado={pe.lado}
            estado={pe.estado}
            seleccionado={seleccion.includes(pe.id)}
            semitransparente={semitransparente}
            onPointerDown={presionar(pe.id, false)}
          />
        );
      })}
    </>
  );
}

/** Cables con su ruta, color (automático o elegido) y punteras. */
function Cables(props: { proyecto: Proyecto; tableroCompleto: Tablero; tablero: Tablero; geo: GeometriaGabinete; ductos: readonly Ducto[]; circuitos: readonly Circuito[] }) {
  const presionar = usePresionar();
  const seleccion = useUIStore((s) => s.seleccion);
  const semitransparente = useUIStore((s) => s.existenteSemitransparente);
  const { tablero, geo } = props;
  const filaDe = new Map(tablero.rieles.map((r) => [r.id, r.fila]));
  const dispositivos = new Map(tablero.dispositivos.map((d) => [d.id, d]));
  const anchoModulos = tablero.gabinete.modulosPorFila * geo.pasoModulo;
  // Boca del ducto por donde sale cada circuito (y por donde entra el que alimenta al tablero).
  const bocas = bocasPorCircuito(bocasDeDuctos(props.ductos, tablero.id, geo));
  const deEntrada = circuitoDeEntrada(tablero, props.circuitos);
  const bocaDe = (e: ExtremoConductor) => (e.tipo === 'salida' ? bocas.get(e.circuitoId) : e.tipo === 'entrada' && deEntrada ? bocas.get(deEntrada) : undefined);

  const extremo = (e: ExtremoConductor): ExtremoRuta | null => {
    if (e.tipo !== 'borne') return null;
    const d = dispositivos.get(e.elementoId);
    const item = d ? itemAparato(d.catalogoId) : undefined;
    const b = item?.bornes.find((x) => x.id === e.borneId);
    const c = d && item ? colocacion(geo, d, item, filaDe) : null;
    if (!d || !item || !b || !c) return null;
    return {
      pos: posicionBorne(c, item, b),
      lado: b.lado,
      fila: d.rielId === null ? null : (filaDe.get(d.rielId) ?? null),
      // Barras escalonadas: el cable sale hacia adelante, por delante de las otras barras.
      ...(item.tipo === 'bornera_distribucion' ? { zSalida: c.origen[2] + item.dimMm.prof + 1 } : {}),
    };
  };

  return (
    <>
      {tablero.conductores.map((c, i) => {
        const a = extremo(c.desde);
        const b = extremo(c.hasta);
        let puntos: THREE.Vector3[];
        // Salidas a circuito y entrada del tablero: el cable va del borne al borde del gabinete.
        const afuera = (e: ExtremoConductor) => e.tipo === 'salida' || e.tipo === 'entrada';
        if (a && b) puntos = rutaCable(geo, anchoModulos, a, b, i);
        else if (a && afuera(c.hasta)) puntos = rutaCable(geo, anchoModulos, a, null, i, bocaDe(c.hasta));
        else if (b && afuera(c.desde)) puntos = rutaCable(geo, anchoModulos, b, null, i, bocaDe(c.desde)).reverse();
        else return null;
        const { clave } = colorDeConductor(props.proyecto, props.tableroCompleto, c, NORMA_UTE.norma);
        const estilo = aplicarEstilo3D(hexDeColor(clave).hex, c.estado, semitransparente && c.estado === 'existente');
        const collar = hexDeColor(colorPuntera(c.seccionMm2, props.proyecto.config.esquemaColoresPunteras)).hex;
        return (
          <Cable3D
            key={c.id}
            puntos={puntos}
            radio={radioCable(c.seccionMm2)}
            color={estilo.color}
            opacidad={estilo.opacidad}
            seleccionado={seleccion.includes(c.id)}
            {...(a ? { terminalDesde: { tipo: c.terminalDesde, colorCollar: collar } } : {})}
            {...(b ? { terminalHasta: { tipo: c.terminalHasta, colorCollar: collar } } : {})}
            onPointerDown={presionar(c.id, false)}
          />
        );
      })}
    </>
  );
}

/** Vista 3D del tablero activo, con el filtro de vista aplicado. */
export function Escena() {
  const proyecto = useProyectoStore((s) => s.proyecto);
  const tableroActivoId = useUIStore((s) => s.tableroActivoId);
  const filtro = useUIStore((s) => s.filtro);
  const semitransparente = useUIStore((s) => s.existenteSemitransparente);
  const mostrarTapa = useUIStore((s) => s.mostrarTapa);
  const mostrarPuerta = useUIStore((s) => s.mostrarPuerta);
  const cablear = useUIStore((s) => s.herramienta === 'cablear');
  const origenCable = useUIStore((s) => s.origenCable);
  const revision = useRevision();
  const problemasBorne = useMemo(() => problemasPorBorne(revision), [revision]);
  const planosRiel = useRef(new Map<Id, THREE.Mesh>());
  const inicioPuntero = useRef({ x: 0, y: 0 });

  const vista = useMemo(() => (proyecto ? filtrarProyecto(proyecto, filtro) : null), [proyecto, filtro]);
  const tableroCompleto = proyecto?.tableros.find((t) => t.id === tableroActivoId);
  const tablero = vista?.tableros.find((t) => t.id === tableroActivoId);

  if (!proyecto || !tableroCompleto) return <div className="escena-vacia">Elegí un tablero en el panel de la izquierda.</div>;
  if (!tablero || !estadoVisible(tableroCompleto.estado, filtro)) {
    return <div className="escena-vacia">El tablero "{tableroCompleto.nombre}" no aparece en esta vista. Cambiá el filtro a "Todo".</div>;
  }

  const geo = geometriaGabinete(tablero.gabinete, itemGabinete(tablero.gabinete.catalogoId));

  return (
    <div
      className={`escena${cablear ? ' escena-cablear' : ''}`}
      onPointerDownCapture={(e) => {
        inicioPuntero.current = { x: e.clientX, y: e.clientY };
      }}
    >
      <Canvas
        camera={{ fov: FOV, near: 5, far: 20000, position: [0, 0, 1500] }}
        dpr={[1, 2]}
        onPointerMissed={(e) => {
          const movio = Math.hypot(e.clientX - inicioPuntero.current.x, e.clientY - inicioPuntero.current.y) > 4;
          if (!movio && !e.ctrlKey && !e.shiftKey) useUIStore.getState().set({ seleccion: [] });
        }}
      >
        <color attach="background" args={['#eef0f3']} />
        <hemisphereLight args={['#ffffff', '#b7bcc4', 1.1]} />
        <directionalLight position={[300, 600, 900]} intensity={1.5} />
        <directionalLight position={[-600, 200, 300]} intensity={0.5} />
        <group position={[-geo.ancho / 2, -geo.alto / 2, -geo.prof / 2]}>
          <Gabinete3D
            geo={geo}
            gabinete={tablero.gabinete}
            rieles={tablero.rieles}
            estado={tablero.estado}
            semitransparente={semitransparente}
            mostrarTapa={mostrarTapa && !cablear}
            mostrarPuerta={mostrarPuerta && !cablear}
            planosRiel={planosRiel}
          />
          <Aparatos proyecto={proyecto} tablero={tablero} geo={geo} cablear={cablear} />
          <Peines tablero={tablero} geo={geo} />
          <Cables proyecto={proyecto} tableroCompleto={tableroCompleto} tablero={tablero} geo={geo} ductos={vista?.ductos ?? []} circuitos={vista?.circuitos ?? []} />
          <Ductos3D ductos={vista?.ductos ?? []} tableroId={tablero.id} geo={geo} semitransparente={semitransparente} />
          <Bornes3D
            tablero={tablero}
            geo={geo}
            problemas={problemasBorne}
            cablear={cablear}
            origen={origenCable}
            onElegir={elegirBorneParaCable}
          />
          <ControladorArrastre tablero={tableroCompleto} geo={geo} planosRiel={planosRiel} />
        </group>
        <OrbitControls makeDefault enableDamping={false} />
        <ControladorVistas geo={geo} tableroId={tablero.id} />
      </Canvas>
    </div>
  );
}
