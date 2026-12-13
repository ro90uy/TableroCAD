/**
 * Visor y editor 2D de la planta (Fase 5). WebGL (cámara ortográfica, en
 * metros) dibuja las entidades; encima, un lienzo 2D dibuja los textos, la
 * grilla, los snaps, la vista previa de la herramienta y la ventana de
 * selección. El mouse y el teclado se manejan con referencias: moverse por el
 * dibujo no re-renderiza React.
 *
 * Controles: rueda = zoom al cursor; botón del medio o espacio + arrastre =
 * desplazar; clic derecho o Enter = terminar; Esc = cancelar; F3 = snaps;
 * F8 = ortogonal; Supr = borrar lo elegido; R = girar el símbolo. Con un
 * punto marcado, tipear un número y Enter pone el siguiente a esa distancia.
 * Lo eléctrico (Fase 6) se dibuja en el lienzo 2D (electricoVista.ts); los
 * agarres de lo elegido se arrastran para mover símbolos (los trazados que
 * llegan al símbolo lo siguen) y estirar trazados.
 */
import { Canvas, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type * as THREE from 'three';
import { focoEnCampo } from '../../app/atajos.ts';
import type { CapaPlanta, EntidadPlanta, Id, Punto2 } from '../../core/model/tipos.ts';
import { fmt } from '../../core/norma/dato.ts';
import { arcoPorTresPuntos, cajaDeTodas, cajaVacia, distancia, esquinasMuro, geometriaCota, puntosArco, textoDe, type TextoUbicado } from '../../core/planta/geometria.ts';
import { crearIndice, entidadEnVarios, entidadesEnVentana, type IndicePlanta } from '../../core/planta/indice.ts';
import { TOLERANCIA_UNION_M } from '../../core/planta/longitud.ts';
import { aDistancia, buscarSnap, orto, type Snap } from '../../core/planta/snaps.ts';
import { useProyectoStore } from '../../store/proyecto.ts';
import { usePlantaUI, type HerramientaPlanta } from '../../store/planta.ts';
import { mostrarMensaje, useUIStore } from '../../store/ui.ts';
import { useCalculo } from '../circuitos/calculo.ts';
import { borrarSeleccionPlanta, dibujar, editarSimbolo, estirarTrazado, girarSimbolosElegidos, ponerSimbolo, trazar } from './acciones.ts';
import {
  agarreEn,
  colorDeCircuito,
  COLOR_SIN_CIRCUITO,
  datosElectricos,
  dibujarElectrico,
  dibujarSimbolo,
  electricoEn,
  estiloEnPantalla,
  largoPolilinea,
  tramosElectrico,
  trazarPolilinea,
  type Agarre,
} from './electricoVista.ts';
import { EscenaPlanta } from './EscenaPlanta.tsx';
import { COLOR_ELEGIDO, GRIS_PLANTA, ponerCamara, tramosDe } from './vista.ts';
import { useCursorPlanta } from './estado.ts';

interface Tres {
  camera: THREE.OrthographicCamera;
  invalidate: () => void;
}

/** Pasa la cámara de R3F para manejarla desde afuera del Canvas. */
function Captura({ alCapturar }: { alCapturar: (t: Tres) => void }) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => alCapturar({ camera: camera as THREE.OrthographicCamera, invalidate }), [camera, invalidate, alCapturar]);
  return null;
}

// ---- Cachés por lista de entidades de una capa (si la capa no cambia, no se rehace nada) ----

const cacheIndice = new WeakMap<readonly EntidadPlanta[], IndicePlanta>();
function indiceDe(lista: readonly EntidadPlanta[]): IndicePlanta {
  let i = cacheIndice.get(lista);
  if (!i) {
    i = crearIndice(lista);
    cacheIndice.set(lista, i);
  }
  return i;
}
const cacheTextos = new WeakMap<readonly EntidadPlanta[], (TextoUbicado & { id: Id })[]>();
function textosDe(lista: readonly EntidadPlanta[]): (TextoUbicado & { id: Id })[] {
  let t = cacheTextos.get(lista);
  if (!t) {
    t = [];
    for (const e of lista) {
      const x = textoDe(e);
      if (x) t.push({ ...x, id: e.id });
    }
    cacheTextos.set(lista, t);
  }
  return t;
}

/** Agrupa por capa reusando la lista anterior de cada capa si no cambió. */
function crearAgrupador() {
  let anterior = new Map<Id, EntidadPlanta[]>();
  let entrada: readonly EntidadPlanta[] | null = null;
  return (entidades: readonly EntidadPlanta[]): Map<Id, EntidadPlanta[]> => {
    if (entidades === entrada) return anterior;
    const nuevo = new Map<Id, EntidadPlanta[]>();
    for (const e of entidades) {
      const l = nuevo.get(e.capaId);
      if (l) l.push(e);
      else nuevo.set(e.capaId, [e]);
    }
    for (const [id, l] of nuevo) {
      const prev = anterior.get(id);
      if (prev && prev.length === l.length && prev.every((x, i) => x === l[i])) nuevo.set(id, prev);
    }
    anterior = nuevo;
    entrada = entidades;
    return nuevo;
  };
}
const agrupar = crearAgrupador();

const AYUDA: Record<HerramientaPlanta, [string, string]> = {
  seleccionar: ['Clic para elegir; arrastrar para elegir por ventana (de izquierda a derecha: entera; al revés: cruzando).', ''],
  linea: ['Clic en el primer punto.', 'Clic en el siguiente punto, o tipeá el largo y Enter. Esc termina.'],
  polilinea: ['Clic en el primer punto.', 'Clic en el siguiente punto o tipeá el largo. Enter o clic derecho termina; clic en el primero la cierra.'],
  rectangulo: ['Clic en una esquina.', 'Clic en la esquina opuesta.'],
  arco: ['Clic en el inicio del arco.', 'Clic en un punto por donde pasa el arco.'],
  muro: ['Clic en el inicio del eje del muro.', 'Clic en el siguiente punto del eje, o tipeá el largo y Enter. Esc termina.'],
  texto: ['Clic donde va el texto.', ''],
  cota: ['Clic en el primer punto a acotar.', 'Clic en el segundo punto.'],
  medir: ['Clic en el primer punto.', 'Clic en el segundo punto.'],
  simbolo: ['Clic donde va el símbolo (R lo gira). Esc o Seleccionar para terminar.', ''],
  trazado: ['Clic en el inicio del recorrido (en el tablero).', 'Clic en el siguiente punto o tipeá el largo. Enter, doble clic o clic derecho termina.'],
};

const RADIO_SNAP_PX = 10;

/** Prioridad de un snap: los puntos notables antes que "cercano", y la grilla al final. */
const rangoSnap = (s: Snap) => (s.tipo === 'grilla' ? 2 : s.tipo === 'cercano' ? 1 : 0);
function mejorSnap(a: Snap | null, b: Snap | null, p: Punto2): Snap | null {
  if (!a) return b;
  if (!b) return a;
  if (rangoSnap(a) !== rangoSnap(b)) return rangoSnap(a) < rangoSnap(b) ? a : b;
  return distancia(a.punto, p) <= distancia(b.punto, p) ? a : b;
}
const MOVIMIENTO_CLIC_PX = 4;

export function VisorPlanta() {
  const proyecto = useProyectoStore((s) => s.proyecto);
  const planta = proyecto?.planta;
  const filtro = useUIStore((s) => s.filtro);
  const resultado = useCalculo();
  const elec = useMemo(() => (proyecto ? datosElectricos(proyecto, filtro, resultado) : null), [proyecto, filtro, resultado]);
  const herramienta = usePlantaUI((s) => s.herramienta);
  const seleccion = usePlantaUI((s) => s.seleccion);
  const gris = usePlantaUI((s) => s.plantaGris);
  const encuadre = usePlantaUI((s) => s.encuadre);

  const contenedor = useRef<HTMLDivElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const tres = useRef<Tres | null>(null);
  const [textoNuevo, setTextoNuevo] = useState<{ pos: Punto2; x: number; y: number } | null>(null);

  const capas: readonly CapaPlanta[] = useMemo(() => planta?.capas ?? [], [planta?.capas]);
  const entidades = useMemo(() => planta?.entidades ?? [], [planta?.entidades]);
  const porCapa = useMemo(() => agrupar(entidades), [entidades]);
  const visibles = useMemo(() => capas.filter((c) => c.visible), [capas]);
  const indices = useMemo(() => visibles.map((c) => porCapa.get(c.id)).filter((l): l is EntidadPlanta[] => l !== undefined).map(indiceDe), [visibles, porCapa]);
  const bloqueadas = useMemo(() => new Set(capas.filter((c) => c.bloqueada).map((c) => c.id)), [capas]);
  const elegidas = useMemo(() => {
    const set = new Set(seleccion);
    return set.size === 0 ? [] : entidades.filter((e) => set.has(e.id));
  }, [entidades, seleccion]);

  // ---- Estado de la interacción (referencias: no re-renderiza) ----
  const datos = useRef({ capas, porCapa, visibles, indices, bloqueadas, herramienta, seleccion, gris, entidades, elec });
  /** `mundo`: el punto que se usa (con snap y ortogonal); `crudo`: donde está el mouse. */
  const cursor = useRef<{ px: number; py: number; mundo: Punto2; crudo: Punto2; snap: Snap | null; dentro: boolean }>({ px: 0, py: 0, mundo: [0, 0], crudo: [0, 0], snap: null, dentro: false });
  const puntos = useRef<Punto2[]>([]);
  const arrastre = useRef<{ boton: number; x0: number; y0: number; camX: number; camY: number; movio: boolean; pan: boolean } | null>(null);
  const espacio = useRef(false);
  const tecleado = useRef('');
  /** Lo que está bajo el mouse con Seleccionar: una entidad del dibujo, un símbolo o un trazado. */
  const hover = useRef<{ id: Id; tramos: number[]; electrico: boolean } | null>(null);
  /** Agarre que se está arrastrando (mover un símbolo o estirar un trazado). */
  const agarre = useRef<Agarre | null>(null);
  const pedido = useRef(0);

  // ---- Conversión pantalla ↔ mundo ----
  const tamano = () => {
    const r = contenedor.current?.getBoundingClientRect();
    return { w: r?.width ?? 1, h: r?.height ?? 1, x: r?.left ?? 0, y: r?.top ?? 0 };
  };
  const aMundo = (px: number, py: number): Punto2 => {
    const cam = tres.current?.camera;
    const { w, h } = tamano();
    if (!cam) return [0, 0];
    return [cam.position.x + (px - w / 2) / cam.zoom, cam.position.y - (py - h / 2) / cam.zoom];
  };

  // ---- Dibujo del lienzo de encima ----
  const pintar = useCallback(() => {
    pedido.current = 0;
    const cv = lienzo.current;
    const cam = tres.current?.camera;
    const ctx = cv?.getContext('2d');
    if (!cv || !cam || !ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const { w, h } = tamano();
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const z = cam.zoom;
    const cx = cam.position.x;
    const cy = cam.position.y;
    const sx = (x: number) => (x - cx) * z + w / 2;
    const sy = (y: number) => h / 2 - (y - cy) * z;
    const d = datos.current;
    const ui = usePlantaUI.getState();

    // Grilla (solo si el snap a grilla está activo y no queda demasiado densa).
    if (ui.conSnaps && ui.snaps.grilla && ui.snaps.pasoGrilla > 0) {
      let paso = ui.snaps.pasoGrilla;
      while (paso * z < 8) paso *= 5;
      const x0 = Math.floor((cx - w / 2 / z) / paso) * paso;
      const y0 = Math.floor((cy - h / 2 / z) / paso) * paso;
      ctx.fillStyle = '#c9ced6';
      for (let x = x0; x <= cx + w / 2 / z; x += paso) for (let y = y0; y <= cy + h / 2 / z; y += paso) ctx.fillRect(sx(x) - 0.5, sy(y) - 0.5, 1.5, 1.5);
    }

    // Textos de las capas visibles (los muy chicos o fuera de la vista no se dibujan).
    const elegidos = new Set(d.seleccion);
    for (const c of d.visibles) {
      const lista = d.porCapa.get(c.id);
      if (!lista) continue;
      for (const t of textosDe(lista)) {
        const alto = t.altura * z;
        if (alto < 3) continue;
        const px = sx(t.pos[0]);
        const py = sy(t.pos[1]);
        const largo = t.texto.length * alto;
        if (px < -largo || px > w + largo || py < -largo || py > h + largo) continue;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(-t.rotacion);
        ctx.font = `${alto}px "Segoe UI", Arial, sans-serif`;
        ctx.textAlign = t.centrado ? 'center' : 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = elegidos.has(t.id) ? COLOR_ELEGIDO : d.gris ? GRIS_PLANTA : c.color;
        ctx.fillText(t.texto, 0, 0);
        ctx.restore();
      }
    }

    const trazar = (pts: readonly Punto2[], cerrar = false) => {
      ctx.beginPath();
      pts.forEach((p, i) => (i === 0 ? ctx.moveTo(sx(p[0]), sy(p[1])) : ctx.lineTo(sx(p[0]), sy(p[1]))));
      if (cerrar) ctx.closePath();
      ctx.stroke();
    };

    // Lo que está bajo el cursor con la herramienta de selección.
    // Lo eléctrico, encima del dibujo.
    if (d.elec) {
      dibujarElectrico(ctx, d.elec, { sx, sy, z }, { elegidos, hover: hover.current?.electrico ? hover.current.id : null });
    }

    if (d.herramienta === 'seleccionar' && hover.current && !hover.current.electrico && !arrastre.current?.movio) {
      ctx.strokeStyle = 'rgba(31, 95, 174, 0.55)';
      ctx.lineWidth = 3;
      const t = hover.current.tramos;
      ctx.beginPath();
      for (let i = 0; i < t.length; i += 4) {
        ctx.moveTo(sx(t[i] as number), sy(t[i + 1] as number));
        ctx.lineTo(sx(t[i + 2] as number), sy(t[i + 3] as number));
      }
      ctx.stroke();
    }

    // Vista previa de la herramienta.
    const p = cursor.current.mundo;
    const pts = puntos.current;
    ctx.strokeStyle = COLOR_ELEGIDO;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([]);
    if (pts.length > 0 && cursor.current.dentro) {
      const ult = pts[pts.length - 1] as Punto2;
      switch (d.herramienta) {
        case 'linea':
        case 'polilinea':
          trazar([...pts, p]);
          break;
        case 'trazado':
          if (d.elec) {
            const e = estiloEnPantalla('nuevo', colorDeCircuito(d.elec, ui.circuitoActivoId ?? undefined));
            ctx.save();
            ctx.strokeStyle = e.color;
            ctx.lineWidth = e.anchoPx;
            ctx.globalAlpha = 0.8;
            trazarPolilinea(ctx, [...pts, p], { sx, sy, z });
            ctx.restore();
          }
          break;
        case 'muro':
          trazar(esquinasMuro(ult, p, ui.espesorMuro), true);
          break;
        case 'rectangulo': {
          const a = pts[0] as Punto2;
          trazar([a, [p[0], a[1]], p, [a[0], p[1]]], true);
          break;
        }
        case 'arco': {
          // Con dos puntos marcados, el cursor es el final: el arco pasa por el segundo.
          const arco = pts.length === 2 ? arcoPorTresPuntos(pts[0] as Punto2, pts[1] as Punto2, p) : null;
          if (arco) {
            const puntosA = puntosArco(arco.centro, arco.radio, arco.inicio, arco.fin);
            trazar(puntosA);
            ctx.font = '12px "Segoe UI", Arial, sans-serif';
            ctx.fillStyle = COLOR_ELEGIDO;
            ctx.textAlign = 'left';
            ctx.fillText(`R ${fmt(arco.radio, 2)} m`, cursor.current.px + 14, cursor.current.py + 18);
          } else trazar([...pts, p]);
          break;
        }
        case 'cota':
          if (pts.length === 1) trazar([ult, p]);
          else {
            const a = pts[0] as Punto2;
            const b = pts[1] as Punto2;
            const l = distancia(a, b) || 1;
            const n: Punto2 = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
            const des = (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1];
            const g = geometriaCota({ id: '', capaId: '', tipo: 'cota', a, b, desplazamiento: des, altura: ui.alturaTexto });
            ctx.beginPath();
            for (let i = 0; i < g.segmentos.length; i += 4) {
              ctx.moveTo(sx(g.segmentos[i] as number), sy(g.segmentos[i + 1] as number));
              ctx.lineTo(sx(g.segmentos[i + 2] as number), sy(g.segmentos[i + 3] as number));
            }
            ctx.stroke();
          }
          break;
        case 'medir':
          trazar([ult, p]);
          break;
        default:
          break;
      }
      // Largo del tramo que se está dibujando, junto al cursor.
      if (d.herramienta !== 'rectangulo' && !(d.herramienta === 'arco' && pts.length === 2) && !(d.herramienta === 'cota' && pts.length === 2)) {
        ctx.font = '12px "Segoe UI", Arial, sans-serif';
        ctx.fillStyle = COLOR_ELEGIDO;
        ctx.textAlign = 'left';
        ctx.fillText(`${fmt(distancia(ult, p), 2)} m`, cursor.current.px + 14, cursor.current.py + 18);
      }
    }
    // Vista previa del símbolo que se va a poner.
    if (d.herramienta === 'simbolo' && cursor.current.dentro && d.elec) {
      const color = ui.tipoSimbolo === 'tablero' ? COLOR_SIN_CIRCUITO : colorDeCircuito(d.elec, ui.circuitoActivoId ?? undefined);
      ctx.save();
      ctx.globalAlpha = 0.65;
      dibujarSimbolo(ctx, { tipo: ui.tipoSimbolo, pos: p, rot: ui.rotSimbolo }, d.elec.tamano, { sx, sy, z }, estiloEnPantalla('nuevo', color));
      ctx.restore();
    }

    // Arrastre de un agarre: el trazado estirado (con su largo) o el símbolo en su lugar nuevo.
    const g = agarre.current;
    if (g && arrastre.current?.movio && d.elec) {
      const x = d.elec.porId.get(g.id);
      ctx.save();
      ctx.globalAlpha = 0.85;
      if (x?.tipo === 'trazado' && g.tipo === 'vertice') {
        const nuevos = x.t.puntos.map((q, i) => (i === g.i ? p : q));
        const e = estiloEnPantalla(x.t.estado, colorDeCircuito(d.elec, x.t.circuitoId));
        ctx.strokeStyle = e.color;
        ctx.lineWidth = e.anchoPx;
        ctx.setLineDash([6, 4]);
        trazarPolilinea(ctx, nuevos, { sx, sy, z });
        ctx.font = '12px "Segoe UI", Arial, sans-serif';
        ctx.fillStyle = COLOR_ELEGIDO;
        ctx.fillText(`${fmt(largoPolilinea(nuevos), 2)} m`, cursor.current.px + 14, cursor.current.py + 18);
      } else if (x?.tipo === 'simbolo') {
        // Los trazados que llegan al símbolo lo siguen (como al soltarlo).
        ctx.setLineDash([6, 4]);
        for (const t of d.elec.trazados) {
          if (!t.puntos.some((q) => distancia(q, x.s.pos) <= TOLERANCIA_UNION_M)) continue;
          const e = estiloEnPantalla(t.estado, colorDeCircuito(d.elec, t.circuitoId));
          ctx.strokeStyle = e.color;
          ctx.lineWidth = e.anchoPx;
          trazarPolilinea(ctx, t.puntos.map((q) => (distancia(q, x.s.pos) <= TOLERANCIA_UNION_M ? p : q)), { sx, sy, z });
        }
        ctx.setLineDash([]);
        const color = x.s.tipo === 'tablero' ? COLOR_SIN_CIRCUITO : colorDeCircuito(d.elec, x.s.circuitoId);
        dibujarSimbolo(ctx, { ...x.s, pos: p }, d.elec.tamano, { sx, sy, z }, estiloEnPantalla(x.s.estado, color));
      }
      ctx.restore();
    }

    const medida = useCursorPlanta.getState().medida;
    if (d.herramienta === 'medir' && medida && pts.length === 0) {
      ctx.strokeStyle = '#c75000';
      trazar([medida.a, medida.b]);
    }

    // Marca del snap.
    const s = cursor.current.snap;
    if (s && cursor.current.dentro && (d.herramienta !== 'seleccionar' || agarre.current)) {
      const x = sx(s.punto[0]);
      const y = sy(s.punto[1]);
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (s.tipo === 'extremo') ctx.rect(x - 5, y - 5, 10, 10);
      else if (s.tipo === 'medio') {
        ctx.moveTo(x, y - 6);
        ctx.lineTo(x + 6, y + 5);
        ctx.lineTo(x - 6, y + 5);
        ctx.closePath();
      } else if (s.tipo === 'centro') ctx.arc(x, y, 6, 0, 2 * Math.PI);
      else if (s.tipo === 'cercano') {
        // Reloj de arena.
        ctx.moveTo(x - 5, y - 5);
        ctx.lineTo(x + 5, y - 5);
        ctx.lineTo(x - 5, y + 5);
        ctx.lineTo(x + 5, y + 5);
        ctx.closePath();
      }
      else if (s.tipo === 'interseccion') {
        ctx.moveTo(x - 5, y - 5);
        ctx.lineTo(x + 5, y + 5);
        ctx.moveTo(x - 5, y + 5);
        ctx.lineTo(x + 5, y - 5);
      } else {
        ctx.moveTo(x - 4, y);
        ctx.lineTo(x + 4, y);
        ctx.moveTo(x, y - 4);
        ctx.lineTo(x, y + 4);
      }
      ctx.stroke();
    }

    // Ventana de selección: azul de izquierda a derecha (entera), verde al revés (cruzando).
    const a = arrastre.current;
    if (a && a.boton === 0 && !a.pan && a.movio && d.herramienta === 'seleccionar' && !agarre.current) {
      const { x: ox, y: oy } = tamano();
      const x0 = a.x0 - ox;
      const y0 = a.y0 - oy;
      const cruce = cursor.current.px < x0;
      ctx.setLineDash(cruce ? [5, 4] : []);
      ctx.strokeStyle = cruce ? '#2e7d32' : COLOR_ELEGIDO;
      ctx.fillStyle = cruce ? 'rgba(46, 125, 50, 0.08)' : 'rgba(31, 95, 174, 0.08)';
      ctx.lineWidth = 1;
      ctx.fillRect(x0, y0, cursor.current.px - x0, cursor.current.py - y0);
      ctx.strokeRect(x0, y0, cursor.current.px - x0, cursor.current.py - y0);
      ctx.setLineDash([]);
    }
  }, []);

  const pedirPintar = useCallback(() => {
    if (pedido.current === 0) pedido.current = requestAnimationFrame(pintar);
  }, [pintar]);

  useLayoutEffect(() => {
    datos.current = { capas, porCapa, visibles, indices, bloqueadas, herramienta, seleccion, gris, entidades, elec };
    pedirPintar();
  }, [capas, porCapa, visibles, indices, bloqueadas, herramienta, seleccion, gris, entidades, elec, pedirPintar]);

  // Al cambiar de herramienta se descarta lo que estaba a medio dibujar.
  useEffect(() => {
    puntos.current = [];
    tecleado.current = '';
    hover.current = null;
    useCursorPlanta.setState({ ayuda: AYUDA[herramienta][0], largo: '' });
  }, [herramienta]);

  const camaraCambio = () => {
    tres.current?.invalidate();
    pedirPintar();
  };

  // ---- Encuadre ----
  const encuadrar = useCallback(() => {
    const cam = tres.current?.camera;
    if (!cam) return;
    const visiblesEnt = datos.current.visibles.flatMap((c) => datos.current.porCapa.get(c.id) ?? []);
    const el = datos.current.elec;
    // Lo eléctrico también cuenta (como puntos y polilíneas).
    const c = cajaDeTodas([...visiblesEnt, ...(el?.indice.entidades ?? [])]);
    const { w, h } = tamano();
    if (cajaVacia(c)) ponerCamara(cam, 5, 5, Math.min(w, h) / 12);
    else {
      const dx = Math.max(c.maxX - c.minX, 0.5);
      const dy = Math.max(c.maxY - c.minY, 0.5);
      ponerCamara(cam, (c.minX + c.maxX) / 2, (c.minY + c.maxY) / 2, Math.min(w / (dx * 1.1), h / (dy * 1.1)));
    }
    camaraCambio();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const alCapturar = useCallback(
    (t: Tres) => {
      const primera = tres.current === null;
      tres.current = t;
      if (primera) encuadrar();
    },
    [encuadrar],
  );
  useEffect(() => {
    if (encuadre > 0) encuadrar();
  }, [encuadre, encuadrar]);

  // Repintar al cambiar el tamaño.
  useEffect(() => {
    const el = contenedor.current;
    if (!el) return;
    const obs = new ResizeObserver(() => {
      tres.current?.invalidate();
      pedirPintar();
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [pedirPintar]);

  // ---- Cursor, snaps y herramientas ----
  /** Snap en el dibujo y en lo eléctrico (extremos y medios de trazados, el punto de los símbolos). */
  const buscarSnapTodo = (crudo: Punto2, radio: number): Snap | null => {
    const ui = usePlantaUI.getState();
    const d = datos.current;
    const base = buscarSnap(d.indices, crudo, radio, ui.snaps);
    if (!d.elec) return base;
    // Al trazar (o estirar) vale cualquier punto de otro trazado: así se arma una derivación.
    const cercano = ui.snaps.cercano || d.herramienta === 'trazado' || agarre.current !== null;
    const el = buscarSnap(d.elec.indice, crudo, radio, { ...ui.snaps, centro: false, interseccion: false, grilla: false, cercano });
    return mejorSnap(base, el, crudo);
  };

  const actualizarCursor = (clientX: number, clientY: number) => {
    const { x, y } = tamano();
    const px = clientX - x;
    const py = clientY - y;
    const crudo = aMundo(px, py);
    const cam = tres.current?.camera;
    const ui = usePlantaUI.getState();
    const d = datos.current;
    let punto = crudo;
    let snap: Snap | null = null;
    if (d.herramienta === 'seleccionar' && !agarre.current) {
      const tol = 6 / (cam?.zoom ?? 1);
      const idE = d.elec ? electricoEn(d.elec, crudo, tol) : null;
      if (idE && d.elec) hover.current = { id: idE, tramos: tramosElectrico(d.elec, idE), electrico: true };
      else {
        const id = entidadEnVarios(d.indices, crudo[0], crudo[1], tol, (e) => !d.bloqueadas.has(e.capaId));
        const e = id ? d.entidades.find((x) => x.id === id) : undefined;
        hover.current = e ? { id: e.id, tramos: tramosDe(e), electrico: false } : null;
      }
    } else {
      if (ui.conSnaps) snap = buscarSnapTodo(crudo, RADIO_SNAP_PX / (cam?.zoom ?? 1));
      const ult = puntos.current[puntos.current.length - 1];
      // El ortogonal no aplica a la cota (se ubica a mano) ni al rectángulo (sus lados ya son ortogonales).
      const usaOrto = ui.orto && ult && (!snap || snap.tipo === 'grilla') && d.herramienta !== 'cota' && d.herramienta !== 'rectangulo' && d.herramienta !== 'arco' && !agarre.current;
      punto = usaOrto && ult ? orto(ult, snap?.punto ?? crudo) : (snap?.punto ?? crudo);
      if (usaOrto && snap?.tipo === 'grilla') snap = null;
    }
    cursor.current = { px, py, mundo: punto, crudo, snap, dentro: true };
    useCursorPlanta.setState({ x: punto[0], y: punto[1], snap: snap?.tipo ?? null });
    pedirPintar();
  };

  const reiniciar = (ayuda = 0) => {
    puntos.current = [];
    tecleado.current = '';
    useCursorPlanta.setState({ ayuda: AYUDA[datos.current.herramienta][ayuda], largo: '' });
    pedirPintar();
  };

  const terminarPolilinea = (cerrada: boolean) => {
    const pts = puntos.current;
    if (pts.length >= 2) dibujar([{ tipo: 'polilinea', puntos: [...pts], cerrada: cerrada && pts.length >= 3 }]);
    reiniciar();
  };

  const terminarTrazado = () => {
    const pts = puntos.current;
    if (pts.length >= 2) trazar([...pts]);
    reiniciar();
  };

  /** Enter, doble clic o clic derecho: termina la polilínea o el trazado. */
  const terminar = () => {
    if (datos.current.herramienta === 'polilinea') terminarPolilinea(false);
    else if (datos.current.herramienta === 'trazado') terminarTrazado();
    else reiniciar();
  };

  const alClic = (p: Punto2) => {
    const d = datos.current;
    const ui = usePlantaUI.getState();
    const pts = puntos.current;
    const ult = pts[pts.length - 1];
    const marcar = (lista: Punto2[]) => {
      puntos.current = lista;
      tecleado.current = '';
      useCursorPlanta.setState({ ayuda: AYUDA[d.herramienta][lista.length > 0 ? 1 : 0], largo: '' });
    };
    switch (d.herramienta) {
      case 'linea':
        if (ult && distancia(ult, p) > 1e-9) dibujar([{ tipo: 'linea', a: ult, b: p }]);
        marcar([p]);
        break;
      case 'muro':
        if (ult && distancia(ult, p) > 1e-9) dibujar([{ tipo: 'muro', a: ult, b: p, espesor: ui.espesorMuro }]);
        marcar([p]);
        break;
      case 'polilinea': {
        const primero = pts[0];
        const tol = RADIO_SNAP_PX / (tres.current?.camera.zoom ?? 1);
        if (primero && pts.length >= 3 && distancia(primero, p) <= tol) terminarPolilinea(true);
        else marcar([...pts, p]);
        break;
      }
      case 'rectangulo':
        if (!ult) marcar([p]);
        else {
          if (Math.abs(p[0] - ult[0]) > 1e-9 && Math.abs(p[1] - ult[1]) > 1e-9) {
            dibujar([{ tipo: 'polilinea', puntos: [ult, [p[0], ult[1]], p, [ult[0], p[1]]], cerrada: true }]);
          }
          reiniciar();
        }
        break;
      case 'arco':
        if (pts.length < 2) {
          if (!ult || distancia(ult, p) > 1e-9) marcar([...pts, p]);
          if (puntos.current.length === 2) useCursorPlanta.setState({ ayuda: 'Clic en el final del arco.' });
        } else {
          const arco = arcoPorTresPuntos(pts[0] as Punto2, pts[1] as Punto2, p);
          if (!arco) {
            mostrarMensaje('Los tres puntos están alineados: no forman un arco.', 'error');
            break;
          }
          dibujar([{ tipo: 'arco', ...arco }]);
          reiniciar();
        }
        break;
      case 'cota':
        if (pts.length < 2) {
          if (!ult || distancia(ult, p) > 1e-9) marcar([...pts, p]);
        } else {
          const a = pts[0] as Punto2;
          const b = pts[1] as Punto2;
          const l = distancia(a, b);
          const des = ((p[0] - a[0]) * -(b[1] - a[1])) / l + ((p[1] - a[1]) * (b[0] - a[0])) / l;
          dibujar([{ tipo: 'cota', a, b, desplazamiento: des, altura: ui.alturaTexto }]);
          reiniciar();
        }
        if (puntos.current.length === 2) useCursorPlanta.setState({ ayuda: 'Mové el mouse para ubicar la cota y hacé clic.' });
        break;
      case 'medir':
        if (!ult) {
          useCursorPlanta.setState({ medida: null });
          marcar([p]);
        } else {
          useCursorPlanta.setState({ medida: { a: ult, b: p } });
          reiniciar();
        }
        break;
      case 'simbolo':
        ponerSimbolo(p);
        break;
      case 'trazado':
        if (!ui.circuitoActivoId) {
          mostrarMensaje('Elegí el circuito del trazado en el panel de la derecha.', 'error');
          break;
        }
        if (!ult || distancia(ult, p) > 1e-9) marcar([...pts, p]);
        break;
      case 'texto': {
        const cam = tres.current?.camera;
        const { w, h } = tamano();
        if (cam) setTextoNuevo({ pos: p, x: (p[0] - cam.position.x) * cam.zoom + w / 2, y: h / 2 - (p[1] - cam.position.y) * cam.zoom });
        break;
      }
      default:
        break;
    }
    pedirPintar();
  };

  const elegir = (a: { x0: number; y0: number; movio: boolean }, clientX: number, clientY: number, sumar: boolean) => {
    const d = datos.current;
    const ui = usePlantaUI.getState();
    if (a.movio) {
      const { x, y } = tamano();
      const p1 = aMundo(a.x0 - x, a.y0 - y);
      const p2 = aMundo(clientX - x, clientY - y);
      const caja = { minX: Math.min(p1[0], p2[0]), minY: Math.min(p1[1], p2[1]), maxX: Math.max(p1[0], p2[0]), maxY: Math.max(p1[1], p2[1]) };
      const cruce = clientX < a.x0;
      const ids = [
        ...d.indices.flatMap((idx) => entidadesEnVentana(idx, caja, cruce, (e) => !d.bloqueadas.has(e.capaId))),
        ...(d.elec ? entidadesEnVentana(d.elec.indice, caja, cruce) : []),
      ];
      ui.set({ seleccion: sumar ? [...new Set([...ui.seleccion, ...ids])] : ids });
    } else {
      const id = hover.current?.id ?? null;
      if (!id) {
        if (!sumar) ui.set({ seleccion: [] });
      } else if (sumar) ui.set({ seleccion: ui.seleccion.includes(id) ? ui.seleccion.filter((x) => x !== id) : [...ui.seleccion, id] });
      else ui.set({ seleccion: [id] });
    }
  };

  // ---- Eventos del puntero ----
  const alBajar = (e: React.PointerEvent) => {
    const cam = tres.current?.camera;
    if (!cam || textoNuevo) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const pan = e.button === 1 || (e.button === 0 && espacio.current);
    arrastre.current = { boton: e.button, x0: e.clientX, y0: e.clientY, camX: cam.position.x, camY: cam.position.y, movio: false, pan };
    // Con Seleccionar, apretar sobre un agarre de lo elegido empieza a moverlo.
    const d = datos.current;
    if (e.button === 0 && !pan && d.herramienta === 'seleccionar' && d.elec && d.seleccion.length > 0) {
      const { x, y } = tamano();
      agarre.current = agarreEn(d.elec, new Set(d.seleccion), aMundo(e.clientX - x, e.clientY - y), 7 / cam.zoom);
    }
    if (e.button === 1) e.preventDefault();
  };

  const alMover = (e: React.PointerEvent) => {
    const a = arrastre.current;
    const cam = tres.current?.camera;
    if (a && cam) {
      if (Math.hypot(e.clientX - a.x0, e.clientY - a.y0) > MOVIMIENTO_CLIC_PX) a.movio = true;
      if (a.pan || (a.boton === 2 && a.movio)) {
        a.pan = true;
        ponerCamara(cam, a.camX - (e.clientX - a.x0) / cam.zoom, a.camY + (e.clientY - a.y0) / cam.zoom);
        camaraCambio();
      }
    }
    actualizarCursor(e.clientX, e.clientY);
  };

  const alSubir = (e: React.PointerEvent) => {
    const a = arrastre.current;
    arrastre.current = null;
    if (!a) return;
    if (a.pan) {
      pedirPintar();
      return;
    }
    const d = datos.current;
    if (a.boton === 2) {
      // Clic derecho: termina la polilínea o el trazado; en las demás, corta lo que se estaba dibujando.
      terminar();
      return;
    }
    if (a.boton !== 0) return;
    // El punto sale del lugar del clic (con su snap), no del último movimiento.
    actualizarCursor(e.clientX, e.clientY);
    const g = agarre.current;
    if (g) {
      agarre.current = null;
      if (a.movio) {
        const destino = cursor.current.mundo;
        if (g.tipo === 'vertice') estirarTrazado(g.id, g.i, destino);
        else editarSimbolo(g.id, { pos: destino });
      }
      actualizarCursor(e.clientX, e.clientY);
      return;
    }
    if (d.herramienta === 'seleccionar') elegir(a, e.clientX, e.clientY, e.shiftKey || e.ctrlKey);
    else if (!a.movio) alClic(cursor.current.mundo);
    pedirPintar();
  };

  const alRueda = (e: React.WheelEvent) => {
    const cam = tres.current?.camera;
    if (!cam) return;
    const { x, y, w, h } = tamano();
    const px = e.clientX - x;
    const py = e.clientY - y;
    const antes = aMundo(px, py);
    const zoom = Math.min(20000, Math.max(0.05, cam.zoom * Math.exp(-e.deltaY * 0.0015)));
    ponerCamara(cam, antes[0] - (px - w / 2) / zoom, antes[1] + (py - h / 2) / zoom, zoom);
    camaraCambio();
    actualizarCursor(e.clientX, e.clientY);
  };

  // ---- Teclado ----
  useEffect(() => {
    const abajo = (e: KeyboardEvent) => {
      if (focoEnCampo() || document.querySelector('dialog[open]')) return;
      const ui = usePlantaUI.getState();
      const d = datos.current;
      if (e.key === ' ') {
        espacio.current = true;
        e.preventDefault();
        return;
      }
      if (e.key === 'F8') {
        ui.set({ orto: !ui.orto });
        e.preventDefault();
        return;
      }
      if (e.key === 'F3') {
        ui.set({ conSnaps: !ui.conSnaps });
        e.preventDefault();
        return;
      }
      if (e.key === 'Delete' && d.herramienta === 'seleccionar') {
        borrarSeleccionPlanta();
        e.preventDefault();
        return;
      }
      if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (d.herramienta === 'simbolo') {
          ui.set({ rotSimbolo: (ui.rotSimbolo + Math.PI / 2) % (2 * Math.PI) });
          pedirPintar();
        } else if (d.herramienta === 'seleccionar') girarSimbolosElegidos();
        e.preventDefault();
        return;
      }
      const conPunto = puntos.current.length > 0 && ['linea', 'polilinea', 'muro', 'cota', 'medir', 'trazado'].includes(d.herramienta);
      // Coma o punto decimal (también los del teclado numérico); dígitos de cualquier teclado.
      const decimal = e.key === ',' || e.key === '.' || e.code === 'Comma' || e.code === 'Period' || e.code === 'NumpadDecimal';
      const digito = /^[0-9]$/.test(e.key) ? e.key : /^(Digit|Numpad)[0-9]$/.test(e.code) ? e.code.slice(-1) : null;
      if (conPunto && (decimal || digito !== null)) {
        if (decimal && tecleado.current.includes('.')) return;
        tecleado.current += decimal ? '.' : digito;
        useCursorPlanta.setState({ largo: tecleado.current });
        e.preventDefault();
        return;
      }
      if (e.key === 'Backspace' && tecleado.current !== '') {
        tecleado.current = tecleado.current.slice(0, -1);
        useCursorPlanta.setState({ largo: tecleado.current });
        e.preventDefault();
        return;
      }
      if (e.key === 'Enter') {
        const largo = Number(tecleado.current);
        const ult = puntos.current[puntos.current.length - 1];
        if (tecleado.current !== '' && ult && largo > 0) {
          // La dirección sale del mouse (sin snap); en ortogonal, horizontal o vertical.
          const hacia = ui.orto ? orto(ult, cursor.current.crudo) : cursor.current.crudo;
          alClic(aDistancia(ult, hacia, largo));
        } else terminar();
        e.preventDefault();
        return;
      }
      if (e.key === 'Escape') {
        if (tecleado.current !== '') {
          tecleado.current = '';
          useCursorPlanta.setState({ largo: '' });
        } else if (puntos.current.length > 0) reiniciar();
        else ui.set({ seleccion: [] });
      }
    };
    const arriba = (e: KeyboardEvent) => {
      if (e.key === ' ') espacio.current = false;
    };
    window.addEventListener('keydown', abajo);
    window.addEventListener('keyup', arriba);
    return () => {
      window.removeEventListener('keydown', abajo);
      window.removeEventListener('keyup', arriba);
    };
    // Los manejadores leen todo de referencias.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!planta) return null;
  const cursorCss = herramienta === 'seleccionar' ? 'default' : 'crosshair';

  return (
    <div
      ref={contenedor}
      className="visor-planta"
      style={{ cursor: cursorCss }}
      onPointerDown={alBajar}
      onPointerMove={alMover}
      onPointerUp={alSubir}
      onPointerLeave={() => {
        cursor.current.dentro = false;
        hover.current = null;
        pedirPintar();
      }}
      onWheel={alRueda}
      onDoubleClick={() => (herramienta === 'polilinea' || herramienta === 'trazado') && terminar()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Canvas orthographic frameloop="demand" dpr={[1, 2]} camera={{ position: [0, 0, 100], zoom: 40, near: 0.1, far: 1000 }} className="visor-planta-gl">
        <color attach="background" args={['#ffffff']} />
        <Captura alCapturar={alCapturar} />
        <EscenaPlanta porCapa={porCapa} capas={capas} gris={gris} elegidas={elegidas} />
      </Canvas>
      <canvas ref={lienzo} className="visor-planta-lienzo" aria-hidden="true" />
      {textoNuevo && herramienta === 'texto' && (
        <input
          className="visor-planta-texto"
          style={{ left: textoNuevo.x, top: textoNuevo.y - 24 }}
          autoFocus
          aria-label="Texto"
          placeholder="Texto y Enter"
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              const t = e.currentTarget.value.trim();
              if (t) dibujar([{ tipo: 'texto', pos: textoNuevo.pos, texto: t, altura: usePlantaUI.getState().alturaTexto, rotacion: 0 }]);
              setTextoNuevo(null);
            } else if (e.key === 'Escape') setTextoNuevo(null);
            e.stopPropagation();
          }}
          onBlur={() => setTextoNuevo(null)}
        />
      )}
    </div>
  );
}
