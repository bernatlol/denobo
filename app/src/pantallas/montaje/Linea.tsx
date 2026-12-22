// Línea de tiempo: regla de compases, partes de la base y una fila por pieza con sus trozos.
import {
	type PointerEvent as EventoPuntero,
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { PIEZAS, type Pieza } from "../../api/tipos";
import { reproductor } from "../../audio/montaje";
import { formas } from "../../audio/plan";
import { COLOR_PIEZA, NOMBRE_PIEZA } from "../../componentes/comunes";
import { type EntradaMenu, MenuContextual } from "../../componentes/MenuContextual";
import { Onda } from "../../componentes/Onda";
import { useAjustes } from "../../estado/ajustes";
import { usePortapapeles } from "../../estado/portapapeles";
import { useProyecto } from "../../estado/proyecto";
import { type Choque, choques, compasesDe } from "../../musica/choques";
import { pasoDeCompas, segundosDeCompas } from "../../musica/rejilla";
import { partesEnProyecto } from "../../musica/sugerencias";
import {
	capasDe,
	colocarParte,
	duracionProyecto,
	EFECTOS,
	efectoDe,
	finDe,
	grupoDe,
	nuevaCapa,
	type Pista,
	partirTrozo,
	quitarCapa,
	quitarLado,
	quitarTrozo,
	recolocarTrozo,
	type Trozo,
	volumenEn,
} from "../../proyecto/modelo";
import { type Accion as AccionCorte, Corte } from "./Corte";
import ccss from "./Corte.module.css";
import { arrastre, imantar, TIPO_PARTE, useMontaje } from "./contexto";
import { copiarTrozo, duplicarTrozo, pegarEn } from "./copiarPegar";
import { Bolita, enPalabras, FormaFundido } from "./Fundidos";
import { LineaVolumen, ponerPunto, volDeY } from "./LineaVolumen";
import css from "./Montaje.module.css";
import { FilaTransiciones } from "./Transiciones";

const ETIQUETAS = 170; // ancho de la columna de nombres
const COLA = 64; // pulsos de margen al final

type FormaTrozo = Partial<Pick<Trozo, "entrada" | "largoEntrada" | "salida" | "largoSalida">>;

interface Arrastre {
	id: string;
	/** izq y der cambian el tamaño; entrada y salida, cuánto duran (las bolitas). */
	modo: "mover" | "izq" | "der" | "entrada" | "salida";
	x0: number;
	orig: Trozo;
	paso: number;
	maxCompas: number;
	cambio: { inicio: number; duracion: number; desdeCompas: number };
	forma: FormaTrozo;
	movido: boolean;
}

/** Nueva entrada o salida al arrastrar su bolita hasta `largo` pulsos. */
function formaArrastrada(orig: Trozo, lado: "entrada" | "salida", largo: number): FormaTrozo {
	if (lado === "entrada") {
		if (largo <= 0) return { entrada: "golpe", largoEntrada: undefined };
		return { entrada: orig.entrada === "golpe" ? "limpia" : orig.entrada, largoEntrada: largo };
	}
	if (largo <= 0) return { salida: "golpe", largoSalida: undefined };
	const actual = orig.salida ?? "golpe";
	return { salida: actual === "golpe" ? "largo" : actual, largoSalida: largo };
}

/** Alto de la cabecera de un trozo (su nombre), encima del cuerpo con la onda */
const CABEZA_TROZO = 16;
/** Alto del cuerpo de un trozo, según el alto de las filas */
const CUERPO = { bajas: 24, normales: 36, altas: 66 } as const;
const CUERPO_VOLUMEN = 54;
/** Lo que ocupa una fila además del cuerpo de sus trozos: la cabecera y los bordes */
const RESTO_FILA = 22;

export function Linea({ zona }: { zona: { desde: number; hasta: number } | null }) {
	const proyecto = useProyecto((s) => s.proyecto)!;
	const seleccion = useProyecto((s) => s.seleccion);
	const { analisis, nombres, colores, zoom, cabezal, buscar, frases } = useMontaje();
	const iman = useAjustes((s) => s.iman);
	const lienzo = useRef<HTMLDivElement>(null);
	const linea = useRef<HTMLDivElement>(null);
	const [vista, setVista] = useState({ desde: 0, hasta: 400 });
	const [arr, setArr] = useState<Arrastre | null>(null);
	const arrRef = useRef<Arrastre | null>(null);
	const [soltarEn, setSoltarEn] = useState<number | null>(null);
	const { cortar } = useMontaje();
	// Tijeras: dónde se cortaría (trozo y pulso). «fijo» mientras el ratón está sobre el menú
	const [corte, setCorte] = useState<{ trozo: string; pulso: number; fijo: boolean } | null>(null);
	useEffect(() => {
		if (!cortar) setCorte(null);
	}, [cortar]);
	const arrastrandoRegla = useRef(false);
	const ultimoPulsoRegla = useRef(-1);
	const verChoques = useAjustes((s) => s.verChoques);
	const avisos = useMemo(() => (verChoques ? choques(proyecto) : []), [proyecto, verChoques]);
	const seguir = useAjustes((s) => s.seguir);

	const base = analisis[proyecto.base];
	const total =
		Math.max(
			duracionProyecto(proyecto),
			base ? ((base.compases.length - 1) * 4) / pasoDeCompas(base.tempo, proyecto.tempo) : 0,
		) + COLA;
	const ancho = total * zoom;

	// Qué parte se ve (para dibujar solo lo visible)
	const medirVista = useCallback(() => {
		const el = lienzo.current;
		if (!el) return;
		const desde = Math.max(0, (el.scrollLeft - 200) / zoom);
		const hasta = (el.scrollLeft + el.clientWidth + 200) / zoom;
		setVista((v) =>
			Math.abs(v.desde - desde) * zoom < 120 && Math.abs(v.hasta - hasta) * zoom < 120 ? v : { desde, hasta },
		);
	}, [zoom]);
	useLayoutEffect(() => {
		medirVista();
		const el = lienzo.current;
		if (!el) return;
		const obs = new ResizeObserver(medirVista);
		obs.observe(el);
		return () => obs.disconnect();
	}, [medirVista]);

	// Mantener el cabezal en el mismo sitio de la pantalla al hacer zoom
	const zoomAntes = useRef(zoom);
	useLayoutEffect(() => {
		const el = lienzo.current;
		if (!el || zoomAntes.current === zoom) return;
		const p = cabezal();
		const xAntes = p * zoomAntes.current - el.scrollLeft;
		el.scrollLeft = Math.max(0, p * zoom - xAntes);
		zoomAntes.current = zoom;
		medirVista();
	}, [zoom, cabezal, medirVista]);

	// Al elegir un trozo sale el panel de abajo y la línea encoge: que el trozo siga a la vista
	useEffect(() => {
		if (!seleccion) return;
		const id = requestAnimationFrame(() => {
			const el = lienzo.current;
			const t = el?.querySelector<HTMLElement>(`[data-trozo="${seleccion}"]`);
			if (!el || !t) return;
			const r = el.getBoundingClientRect();
			const rt = t.getBoundingClientRect();
			const arriba = r.top + 92; // la regla, las partes y las transiciones no se mueven
			if (rt.top < arriba) el.scrollTop -= arriba - rt.top + 8;
			else if (rt.bottom > r.bottom - 14) el.scrollTop += rt.bottom - r.bottom + 22;
		});
		return () => cancelAnimationFrame(id);
	}, [seleccion]);

	// Cabezal: se mueve con requestAnimationFrame, sin repintar React
	useEffect(() => {
		let id = 0;
		let antes = -1;
		const mover = () => {
			const p = cabezal();
			const x = ETIQUETAS + p * zoom;
			if (linea.current) linea.current.style.transform = `translateX(${x}px)`;
			const el = lienzo.current;
			// Seguir al cabezal mientras suena, o cuando salta (Inicio, flechas, clic en la regla)
			const suena = reproductor.sonando;
			const salto = !suena && Math.abs(p - antes) > 0.01;
			antes = p;
			if (el && suena && seguir === "centro" && !arrRef.current) {
				// La raya se queda en medio y lo que se mueve es la línea de tiempo
				el.scrollLeft = Math.max(0, x - ETIQUETAS - (el.clientWidth - ETIQUETAS) / 2);
			} else if (el && ((suena && seguir === "pagina") || salto) && !arrRef.current) {
				const visibleDesde = el.scrollLeft + ETIQUETAS;
				const visibleHasta = el.scrollLeft + el.clientWidth - 40;
				if (x < visibleDesde || x > visibleHasta) el.scrollLeft = Math.max(0, x - ETIQUETAS - el.clientWidth * 0.2);
			}
			id = requestAnimationFrame(mover);
		};
		id = requestAnimationFrame(mover);
		return () => cancelAnimationFrame(id);
	}, [cabezal, zoom, seguir]);

	function pulsoDeX(clientX: number): number {
		const el = lienzo.current!;
		const r = el.getBoundingClientRect();
		return Math.max(0, (clientX - r.left + el.scrollLeft - ETIQUETAS) / zoom);
	}

	// ---- mover y estirar trozos
	function empezar(e: EventoPuntero, pista: Pista, t: Trozo, modo: Arrastre["modo"]) {
		if (e.button !== 0) return;
		e.stopPropagation();
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		const a = analisis[pista.cancion];
		const paso = a ? pasoDeCompas(a.tempo, proyecto.tempo) : 1;
		const nuevo: Arrastre = {
			id: t.id,
			modo,
			x0: e.clientX,
			orig: t,
			paso,
			maxCompas: a ? a.compases.length - 1 : Number.POSITIVE_INFINITY,
			cambio: { inicio: t.inicio, duracion: t.duracion, desdeCompas: t.desdeCompas },
			forma: {},
			movido: false,
		};
		arrRef.current = nuevo;
		setArr(nuevo);
		useProyecto.getState().seleccionar(t.id);
	}
	function mover(e: EventoPuntero) {
		const a = arrRef.current;
		if (!a) return;
		const dx = e.clientX - a.x0;
		if (!a.movido && Math.abs(dx) < 4) return;
		const d = dx / zoom;
		const { orig, paso } = a;
		const fin = orig.inicio + orig.duracion;
		const minimo = iman ? 4 : 1;
		if (a.modo === "entrada" || a.modo === "salida") {
			const f = formas(orig);
			const desde = a.modo === "entrada" ? f.entrada : f.salida;
			const otro = a.modo === "entrada" ? f.salida : f.entrada;
			const fino = e.shiftKey ? 0.25 : 1;
			const crudo = a.modo === "entrada" ? desde + d : desde - d;
			const largo = Math.min(orig.duracion - otro, Math.max(0, Math.round(crudo / fino) * fino));
			const nuevo = { ...a, forma: formaArrastrada(orig, a.modo, largo), movido: true };
			arrRef.current = nuevo;
			setArr(nuevo);
			return;
		}
		let cambio = a.cambio;
		if (a.modo === "mover") {
			cambio = { ...cambio, inicio: imantar(orig.inicio + d, frases, iman) };
		} else if (a.modo === "der") {
			const maxDur = ((a.maxCompas - orig.desdeCompas) / paso) * 4;
			const nuevoFin = imantar(fin + d, frases, iman);
			cambio = { ...cambio, duracion: Math.min(maxDur, Math.max(minimo, nuevoFin - orig.inicio)) };
		} else {
			const minInicio = orig.inicio - (orig.desdeCompas / paso) * 4;
			const ini = Math.min(fin - minimo, Math.max(minInicio, 0, imantar(orig.inicio + d, frases, iman)));
			cambio = { inicio: ini, duracion: fin - ini, desdeCompas: orig.desdeCompas + ((ini - orig.inicio) / 4) * paso };
		}
		const nuevo = { ...a, cambio, movido: true };
		arrRef.current = nuevo;
		setArr(nuevo);
	}
	function soltar() {
		const a = arrRef.current;
		arrRef.current = null;
		setArr(null);
		if (!a?.movido) return;
		if (a.modo === "entrada" || a.modo === "salida") {
			const lado = a.modo;
			const largo = lado === "entrada" ? a.forma.largoEntrada : a.forma.largoSalida;
			const antes = formas(a.orig)[lado];
			if ((largo ?? 0) === antes) return;
			const nombre = `${lado === "entrada" ? "Entrada" : "Salida"}: ${largo ? enPalabras(largo) : "de golpe"}`;
			useProyecto.getState().cambiar(nombre, (d) => {
				const t = d.pistas.flatMap((p) => p.trozos).find((x) => x.id === a.id);
				if (t) Object.assign(t, a.forma);
			});
			return;
		}
		const c = a.cambio;
		if (c.inicio === a.orig.inicio && c.duracion === a.orig.duracion) return;
		const nombre =
			a.modo === "mover"
				? `Mover a compás ${Math.round(c.inicio / 4) + 1}`
				: c.duracion > a.orig.duracion
					? "Alargar trozo"
					: "Acortar trozo";
		useProyecto.getState().cambiar(nombre, (d) => recolocarTrozo(d, a.id, c, a.paso));
	}

	// ---- tijeras
	function pasarCorte(e: EventoPuntero, t: Trozo) {
		if (corte?.fijo) return;
		const p = imantar(pulsoDeX(e.clientX), frases, iman);
		const dentro = p > t.inicio + 1e-6 && p < t.inicio + t.duracion - 1e-6;
		if (!dentro) {
			if (corte?.trozo === t.id) setCorte(null);
			return;
		}
		if (corte?.trozo !== t.id || corte.pulso !== p) setCorte({ trozo: t.id, pulso: p, fijo: false });
	}
	function hacerCorte(pista: Pista, t: Trozo, accion: AccionCorte) {
		const c = corte;
		if (!c || c.trozo !== t.id) return;
		aplicarCorte(pista, t, c.pulso, accion);
		setCorte(null);
	}
	function aplicarCorte(pista: Pista, t: Trozo, pulso: number, accion: AccionCorte) {
		const a = analisis[pista.cancion];
		const paso = a ? pasoDeCompas(a.tempo, proyecto.tempo) : 1;
		const compas = Math.floor(pulso / 4) + 1;
		const nombre =
			accion === "cortar" ? `Cortar en el compás ${compas}` : `Quitar lo de la ${accion} del compás ${compas}`;
		useProyecto.getState().cambiar(nombre, (d) => {
			if (accion === "cortar") {
				const x = d.pistas.find((y) => y.id === pista.id);
				if (x) partirTrozo(x, t.id, pulso, paso);
			} else quitarLado(d, t.id, pulso, accion, paso);
		});
	}

	// ---- clic derecho
	const [menu, setMenu] = useState<{ x: number; y: number; titulo: string; entradas: EntradaMenu[] } | null>(null);
	const hayCopia = usePortapapeles((s) => s.copia !== null);
	const cerrarMenu = useCallback(() => setMenu(null), []);
	function abrirMenu(e: React.MouseEvent, pista: Pista, t: Trozo | null) {
		e.preventDefault();
		e.stopPropagation();
		const pulso = imantar(pulsoDeX(e.clientX), frases, iman);
		const compas = Math.floor(pulso / 4) + 1;
		const pegar: EntradaMenu = {
			texto: `Pegar aquí (compás ${compas})`,
			tecla: "Ctrl V",
			desactivada: !hayCopia,
			explica: hayCopia
				? "Pega lo último que copiaste, empezando en este compás"
				: "Primero copia un trozo: clic derecho en él › Copiar, o Ctrl C",
			accion: () => pegarEn(pulso, analisis, pista.id),
		};
		if (!t) {
			setMenu({
				x: e.clientX,
				y: e.clientY,
				titulo: `${NOMBRE_PIEZA[pista.pieza]} de ${nombres[pista.cancion] ?? "la canción"}`,
				entradas: [pegar],
			});
			return;
		}
		useProyecto.getState().seleccionar(t.id);
		const dentro = pulso > t.inicio + 1e-6 && pulso < finDe(t) - 1e-6;
		const fuera = dentro ? undefined : "Haz clic derecho más dentro del trozo, no en el borde";
		setMenu({
			x: e.clientX,
			y: e.clientY,
			titulo: `${t.nombre ?? "Trozo"} · ${NOMBRE_PIEZA[pista.pieza]} · compás ${compas}`,
			entradas: [
				{
					texto: `Cortar aquí (compás ${compas})`,
					desactivada: !dentro,
					explica: fuera ?? "Parte el trozo en dos en este compás",
					accion: () => aplicarCorte(pista, t, pulso, "cortar"),
				},
				{
					texto: "Quitar lo de la izquierda",
					desactivada: !dentro,
					quita: true,
					explica: fuera ?? `Quita la parte del trozo que va antes del compás ${compas}`,
					accion: () => aplicarCorte(pista, t, pulso, "izquierda"),
				},
				{
					texto: "Quitar lo de la derecha",
					desactivada: !dentro,
					quita: true,
					explica: fuera ?? `Quita la parte del trozo que va desde el compás ${compas}`,
					accion: () => aplicarCorte(pista, t, pulso, "derecha"),
				},
				"raya",
				{
					texto: "Copiar",
					tecla: "Ctrl C",
					explica: "Copia el trozo (con las piezas que pusiste con él) para pegarlo en otro sitio",
					accion: () => copiarTrozo(t.id),
				},
				pegar,
				{
					texto: "Duplicar",
					tecla: "Ctrl D",
					explica: "Pone otra vez el mismo trozo justo detrás",
					accion: () => duplicarTrozo(t.id, analisis),
				},
				"raya",
				{
					texto: "Poner un punto de volumen",
					desactivada: !dentro,
					explica: fuera ?? "Pone un punto aquí para que el trozo suba o baje. Luego se arrastra arriba o abajo",
					accion: () => ponerPunto(t, pulso - t.inicio, volumenEn(t.puntos, pulso - t.inicio), true),
				},
				{
					texto: "Quitar el trozo",
					tecla: "Supr",
					quita: true,
					explica: "Quita el trozo (y las piezas que van con él). Se deshace con Ctrl Z",
					accion: () => {
						const s = useProyecto.getState();
						const grupo = grupoDe(s.proyecto!, t.id);
						s.cambiar(`Quitar ${t.nombre ?? "trozo"}`, (d) => {
							for (const g of grupo) quitarTrozo(d, g.trozo.id);
						});
						s.seleccionar(null);
					},
				},
			],
		});
	}

	// ---- soltar partes que vienen del panel de canciones
	function sobre(e: React.DragEvent) {
		if (!e.dataTransfer.types.includes(TIPO_PARTE) || !arrastre.parte) return;
		e.preventDefault();
		e.dataTransfer.dropEffect = "copy";
		setSoltarEn(imantar(pulsoDeX(e.clientX), frases, iman));
	}
	function soltarParte(e: React.DragEvent) {
		const parte = arrastre.parte;
		setSoltarEn(null);
		if (!parte) return;
		e.preventDefault();
		const inicio = imantar(pulsoDeX(e.clientX), frases, iman);
		const fila = (e.target as HTMLElement).closest<HTMLElement>("[data-pista]")?.dataset.pista;
		const a = analisis[parte.cancion];
		if (!a) return;
		const paso = pasoDeCompas(a.tempo, proyecto.tempo);
		const piezas = arrastre.piezas as Pieza[];
		let ids: string[] = [];
		useProyecto.getState().cambiar(`Poner ${parte.nombre}`, (d) => {
			ids = colocarParte(d, {
				cancion: parte.cancion,
				piezas,
				desdeCompas: parte.desdeCompas,
				hastaCompas: parte.hastaCompas,
				inicio,
				paso,
				nombre: parte.nombre,
				pista: fila,
				entrada: useAjustes.getState().entradaNueva,
			});
		});
		if (ids[0]) useProyecto.getState().seleccionar(ids[0]);
		arrastre.parte = null;
	}

	// ---- marcas de la regla
	const cada = [1, 2, 4, 8, 16, 32].find((n) => n * 4 * zoom >= 46) ?? 64;
	const marcas: number[] = [];
	for (let c = Math.floor(vista.desde / 4 / cada) * cada; c * 4 < Math.min(total, vista.hasta); c += cada)
		marcas.push(c);

	const grupoSel = useMemo(
		() => new Set(seleccion ? grupoDe(proyecto, seleccion).map((g) => g.trozo.id) : []),
		[proyecto, seleccion],
	);
	const partesBase = useMemo(() => partesEnProyecto(proyecto, analisis), [proyecto, analisis]);

	// Pistas agrupadas por canción, en el orden del proyecto
	const grupos = proyecto.canciones
		.map((c) => ({
			cancion: c,
			pistas: proyecto.pistas
				.filter((p) => p.cancion === c)
				.sort((a, b) => PIEZAS.indexOf(a.pieza) - PIEZAS.indexOf(b.pieza)),
		}))
		.filter((g) => g.pistas.length);

	return (
		<div
			ref={lienzo}
			className={css.lienzo}
			onScroll={medirVista}
			onDragOver={sobre}
			onDragLeave={(e) => {
				if (!e.currentTarget.contains(e.relatedTarget as Node)) setSoltarEn(null);
			}}
			onDrop={soltarParte}
		>
			<div
				className={css.contenido}
				style={{
					width: ETIQUETAS + ancho,
					["--pulso" as string]: `${zoom}px`,
					["--compas" as string]: `${zoom * 4}px`,
					["--linea-pulso" as string]: zoom >= 5 ? "#ffffff0d" : "transparent",
				}}
			>
				{zona && (
					<div
						className={css.zonaFondo}
						style={{ left: ETIQUETAS + zona.desde * zoom, width: (zona.hasta - zona.desde) * zoom }}
						aria-hidden="true"
					/>
				)}
				{/* Regla */}
				<div className={`${css.fila} ${css.filaFija}`} style={{ height: 30, top: 0 }}>
					<div className={css.etiqueta}>Compás</div>
					<div
						className={css.regla}
						style={{ width: ancho, userSelect: "none", touchAction: "none" }}
						onPointerDown={(e) => {
							if (e.button !== 0) return;
							e.preventDefault();
							e.currentTarget.setPointerCapture(e.pointerId);
							arrastrandoRegla.current = true;
							ultimoPulsoRegla.current = Math.round(pulsoDeX(e.clientX));
							buscar(ultimoPulsoRegla.current);
						}}
						onPointerMove={(e) => {
							if (!arrastrandoRegla.current) return;
							const p = Math.round(pulsoDeX(e.clientX));
							if (p !== ultimoPulsoRegla.current) {
								ultimoPulsoRegla.current = p;
								buscar(p);
							}
						}}
						onPointerUp={() => {
							arrastrandoRegla.current = false;
						}}
						onPointerCancel={() => {
							arrastrandoRegla.current = false;
						}}
						title="Haz clic o arrastra para mover el cabezal"
					>
						{zona && (
							<span
								className={css.zonaRegla}
								style={{ left: zona.desde * zoom, width: (zona.hasta - zona.desde) * zoom }}
								title="Esta zona se repite"
							/>
						)}
						{avisos.map((c) => (
							<button
								key={`${c.pieza}|${c.desde}`}
								type="button"
								className={css.choque}
								style={{ left: c.desde * zoom, width: Math.max(6, (c.hasta - c.desde) * zoom) }}
								aria-label={`Choque: ${c.pieza === "voz" ? "dos voces" : "dos bajos"} a la vez, ${compasesDe(c)}`}
								title={`Aquí suenan ${c.pieza === "voz" ? "dos voces" : "dos bajos"} a la vez (${c.canciones
									.map((id) => nombres[id] ?? "una canción")
									.join(" y ")}), ${compasesDe(c)}: se ensucia. Haz clic para ir allí y ver cómo arreglarlo`}
								onPointerDown={(e) => e.stopPropagation()}
								onClick={() => {
									useProyecto.getState().seleccionar(c.trozos.at(-1) ?? null);
									buscar(c.desde);
								}}
							/>
						))}
						{marcas.map((c) => (
							<span key={c} className={css.marca} style={{ left: c * 4 * zoom }}>
								{c + 1}
							</span>
						))}
					</div>
				</div>
				{/* Partes de la base */}
				{base && (
					<div className={`${css.fila} ${css.filaFija}`} style={{ height: 32, top: 30 }}>
						<div className={css.etiqueta} title={`Las partes de ${nombres[proyecto.base] ?? "la base"}, donde suenan`}>
							Partes
						</div>
						<div
							className={css.pista}
							style={{ width: ancho }}
							onPointerDown={(e) => buscar(Math.round(pulsoDeX(e.clientX)))}
						>
							{partesBase.map(({ parte: p, inicio, fin }) => {
								const x = inicio * zoom;
								const w = (fin - inicio) * zoom;
								if (x > vista.hasta * zoom || x + w < vista.desde * zoom) return null;
								return (
									<span
										key={`${inicio}|${p.desde_compas}`}
										className={`${css.parte} ${css[`parte-${p.tipo}`] ?? ""}`}
										style={{ left: x, width: Math.max(2, w - 2) }}
										title={`${p.nombre}: compases ${p.desde_compas + 1} a ${p.hasta_compas}`}
									>
										{p.nombre}
									</span>
								);
							})}
						</div>
					</div>
				)}
				<div className={`${css.fila} ${css.filaFija}`} style={{ height: 28, top: base ? 62 : 30 }}>
					<div
						className={css.etiqueta}
						title="Transiciones: donde se juntan dos trozos hay un botón para que el cambio suene mejor. Lo oyes al elegirla"
					>
						Transiciones
					</div>
					<FilaTransiciones ancho={ancho} vista={vista} />
				</div>
				{grupos.map((g) => (
					<div key={g.cancion}>
						<div className={css.grupo}>
							<div className={css.etiquetaGrupo}>
								<span className={css.punto} style={{ background: colores[g.cancion] }} />
								<span className={css.recortar}>{nombres[g.cancion]}</span>
								{g.cancion === proyecto.base && <span className="etq">Base</span>}
							</div>
						</div>
						{g.pistas.map((pista) => (
							<FilaPista
								key={pista.id}
								pista={pista}
								ancho={ancho}
								vista={vista}
								arr={arr}
								seleccion={seleccion}
								grupoSel={grupoSel}
								alEmpezar={empezar}
								alMover={mover}
								alSoltar={soltar}
								cortar={cortar}
								corte={corte?.trozo && pista.trozos.some((t) => t.id === corte.trozo) ? corte : null}
								alPasarCorte={pasarCorte}
								alSalirCorte={(t) => {
									if (corte?.trozo === t.id && !corte.fijo) setCorte(null);
								}}
								alFijarCorte={(fijo) => setCorte((c) => (c ? { ...c, fijo } : c))}
								alCortar={hacerCorte}
								avisos={avisos}
								alMenu={abrirMenu}
								alPulsarVacio={(e) => {
									useProyecto.getState().seleccionar(null);
									buscar(Math.round(pulsoDeX(e.clientX)));
								}}
							/>
						))}
					</div>
				))}
				{soltarEn !== null && <div className={css.soltarAqui} style={{ left: ETIQUETAS + soltarEn * zoom }} />}
				{menu && (
					<MenuContextual x={menu.x} y={menu.y} titulo={menu.titulo} entradas={menu.entradas} alCerrar={cerrarMenu} />
				)}
				<div ref={linea} className={css.cabezal} aria-hidden="true" />
			</div>
		</div>
	);
}

function FilaPista({
	pista,
	ancho,
	vista,
	arr,
	seleccion,
	grupoSel,
	alEmpezar,
	alMover,
	alSoltar,
	cortar,
	corte,
	alPasarCorte,
	alSalirCorte,
	alFijarCorte,
	alCortar,
	alPulsarVacio,
	avisos,
	alMenu,
}: {
	pista: Pista;
	ancho: number;
	vista: { desde: number; hasta: number };
	arr: Arrastre | null;
	seleccion: string | null;
	grupoSel: Set<string>;
	alEmpezar: (e: EventoPuntero, pista: Pista, t: Trozo, modo: Arrastre["modo"]) => void;
	alMover: (e: EventoPuntero) => void;
	alSoltar: () => void;
	cortar: boolean;
	corte: { trozo: string; pulso: number; fijo: boolean } | null;
	alPasarCorte: (e: EventoPuntero, t: Trozo) => void;
	alSalirCorte: (t: Trozo) => void;
	alFijarCorte: (fijo: boolean) => void;
	alCortar: (pista: Pista, t: Trozo, accion: AccionCorte) => void;
	alPulsarVacio: (e: EventoPuntero) => void;
	avisos: Choque[];
	alMenu: (e: React.MouseEvent, pista: Pista, t: Trozo | null) => void;
}) {
	const { analisis, picos, colores, nombres, zoom, volumenes } = useMontaje();
	const finoPuntos = !useAjustes((s) => s.iman);
	const colorCancion = colores[pista.cancion] ?? "var(--mu)";
	const porCancion = useAjustes((s) => s.colorTrozos) === "cancion";
	const cuerpo = CUERPO[useAjustes((s) => s.altoFilas)];
	// Con el modo «Volumen» las filas bajas crecen, para que haya sitio donde arrastrar
	const alto = volumenes ? Math.max(cuerpo, CUERPO_VOLUMEN) : cuerpo;
	const proyecto = useProyecto((s) => s.proyecto)!;
	const a = analisis[pista.cancion];
	const pk = picos[pista.cancion];
	const color = porCancion ? colorCancion : COLOR_PIEZA[pista.pieza];
	const paso = a ? pasoDeCompas(a.tempo, proyecto.tempo) : 1;
	const capas = capasDe(proyecto, pista);
	const silenciar = () =>
		useProyecto
			.getState()
			.cambiar(
				pista.silenciada ? `Activar ${NOMBRE_PIEZA[pista.pieza]}` : `Silenciar ${NOMBRE_PIEZA[pista.pieza]}`,
				(d) => {
					const p = d.pistas.find((x) => x.id === pista.id);
					if (p) p.silenciada = !p.silenciada;
				},
			);

	return (
		<div className={css.fila} style={{ height: alto + RESTO_FILA, ["--color" as string]: color }} data-pista={pista.id}>
			<div className={css.etiqueta}>
				<span style={{ fontWeight: 600, whiteSpace: "nowrap" }}>
					{NOMBRE_PIEZA[pista.pieza]}
					{capas.length > 1 && ` ${capas.indexOf(pista) + 1}`}
				</span>
				<span className={ccss.capas}>
					{pista.trozos.length === 0 && capas.length > 1 ? (
						<button
							type="button"
							className={ccss.botonCapa}
							onClick={() =>
								useProyecto.getState().cambiar(`Quitar capa de ${NOMBRE_PIEZA[pista.pieza].toLowerCase()}`, (d) => {
									quitarCapa(d, pista.id);
								})
							}
							aria-label={`Quitar esta capa vacía de ${NOMBRE_PIEZA[pista.pieza].toLowerCase()}`}
							title="Quitar esta capa vacía"
						>
							×
						</button>
					) : null}
					<button
						type="button"
						className={ccss.botonCapa}
						onClick={() =>
							useProyecto.getState().cambiar(`Otra capa de ${NOMBRE_PIEZA[pista.pieza].toLowerCase()}`, (d) => {
								nuevaCapa(d, pista.id);
							})
						}
						aria-label={`Añadir otra capa de ${NOMBRE_PIEZA[pista.pieza].toLowerCase()} de ${nombres[pista.cancion]}`}
						title={`Otra capa de ${NOMBRE_PIEZA[pista.pieza].toLowerCase()}: para que suenen dos trozos a la vez (p. ej. dos voces). Arrastra una parte encima de la capa que quieras`}
					>
						+
					</button>
				</span>
				<button
					type="button"
					className="mini"
					aria-pressed={pista.silenciada}
					onClick={silenciar}
					aria-label={`${pista.silenciada ? "Activar" : "Silenciar"} ${NOMBRE_PIEZA[pista.pieza]} de ${nombres[pista.cancion]}`}
				>
					<span className="led" data-encendida={!pista.silenciada} aria-hidden="true" />
					{pista.silenciada ? "Callada" : "Callar"}
				</button>
			</div>
			<div
				className={css.pista}
				style={{ width: ancho, opacity: pista.silenciada ? 0.4 : 1 }}
				onPointerDown={(e) => e.button === 0 && alPulsarVacio(e)}
				onContextMenu={(e) => alMenu(e, pista, null)}
			>
				{pista.trozos.length === 0 && (
					<div
						className={css.vacia}
						style={{ left: vista.desde * zoom + 8, width: Math.min(560, (vista.hasta - vista.desde) * zoom - 16) }}
					>
						Arrastra aquí un trozo de {nombres[pista.cancion]}
					</div>
				)}
				{avisos
					.filter((c) => c.pieza === pista.pieza && c.trozos.some((id) => pista.trozos.some((t) => t.id === id)))
					.map((c) => (
						<div
							key={`${c.pieza}|${c.desde}`}
							className={css.choqueFila}
							style={{ left: c.desde * zoom, width: (c.hasta - c.desde) * zoom }}
							aria-hidden="true"
						/>
					))}
				{pista.trozos.map((t0) => {
					const t = arr?.id === t0.id ? { ...t0, ...arr.cambio, ...arr.forma } : t0;
					const x = t.inicio * zoom;
					const w = t.duracion * zoom;
					if (x > vista.hasta * zoom || x + w < vista.desde * zoom) return null;
					// Trozo de onda visible
					const p1 = Math.max(t.inicio, vista.desde);
					const p2 = Math.min(t.inicio + t.duracion, vista.hasta);
					const s1 = a ? segundosDeCompas(a.compases, t.desdeCompas + ((p1 - t.inicio) / 4) * paso) : 0;
					const s2 = a ? segundosDeCompas(a.compases, t.desdeCompas + ((p2 - t.inicio) / 4) * paso) : 0;
					const sel = seleccion === t.id;
					const f = formas(t);
					const entrada = f.entrada * zoom;
					const salida = f.salida * zoom;
					const anchoTrozo = Math.max(4, w - 1);
					// Las bolitas no se meten en los bordes, que sirven para estirar el trozo
					const bolitas = anchoTrozo >= 48;
					return (
						<div
							key={t.id}
							data-trozo={t.id}
							data-elegido={sel}
							className={`${css.trozo} ${sel ? css.elegido : grupoSel.has(t.id) ? css.enGrupo : ""} ${arr?.id === t.id ? css.arrastrando : ""}`}
							style={{
								left: x,
								width: anchoTrozo,
								["--color-cancion" as string]: colorCancion,
							}}
							onPointerDown={(e) => {
								if (!cortar) return alEmpezar(e, pista, t0, "mover");
								// Con las tijeras, un clic en el trozo corta donde está la raya
								if (e.button !== 0) return;
								e.stopPropagation();
								alCortar(pista, t0, "cortar");
							}}
							onContextMenu={(e) => alMenu(e, pista, t0)}
							onPointerMove={cortar ? (e) => alPasarCorte(e, t0) : alMover}
							onPointerLeave={cortar ? () => alSalirCorte(t0) : undefined}
							onPointerUp={cortar ? undefined : alSoltar}
							onPointerCancel={cortar ? undefined : alSoltar}
							onDoubleClick={
								sel && !cortar && !volumenes
									? (e) => {
											// Doble clic en el cuerpo del trozo elegido: un punto de volumen ahí
											const r = e.currentTarget.getBoundingClientRect();
											const y = e.clientY - r.top - CABEZA_TROZO;
											if (y < 0) return;
											const en = Math.min(t0.duracion, Math.max(0, Math.round((e.clientX - r.left) / zoom)));
											ponerPunto(t0, en, volDeY(y, alto));
										}
									: undefined
							}
							data-cortar={cortar || undefined}
							title={
								cortar
									? "Clic para cortar aquí, o elige en el menú quitar lo de un lado"
									: `${t.nombre ?? "Trozo"} · compases ${Math.round(t.inicio / 4) + 1} a ${Math.round((t.inicio + t.duracion) / 4)}${sel ? ". Doble clic dentro para poner un punto de volumen y arrastrarlo" : ""}`
							}
						>
							<FormaFundido lado="entrada" tipo={t.entrada} ancho={entrada} />
							<FormaFundido lado="salida" tipo={t.salida ?? "golpe"} ancho={salida} />
							<div className={css.onda} style={{ left: (p1 - t.inicio) * zoom, width: (p2 - p1) * zoom }}>
								<Onda
									picos={pk?.piezas[pista.pieza]}
									porSegundo={pk?.por_segundo}
									desde={s1}
									hasta={s2}
									color={color}
									alto={alto}
									opacidad={volumenes ? 0.5 : 0.9}
								/>
							</div>
							{!cortar && (
								<div className={css.cuerpoLinea}>
									<LineaVolumen
										trozo={t}
										zoom={zoom}
										ancho={anchoTrozo}
										alto={alto}
										elegido={sel}
										fino={finoPuntos}
										activo={volumenes}
									/>
								</div>
							)}
							{w > 40 && (
								<span className={css.nombreTrozo} style={{ left: Math.max(0, vista.desde * zoom - x) + 6 }}>
									{t.nombre ?? ""}
									{t.tono !== 0 && ` · ${t.tono > 0 ? "+" : ""}${t.tono}`}
									{Math.abs(t.volumen - 1) > 0.01 && ` · ${Math.round(t.volumen * 100)} %`}
									{EFECTOS.filter((e) => efectoDe(t, e) > 0).map(
										(e) => ` · ${e === "eco" ? "Eco" : e === "sala" ? "Sala" : "Radio"}`,
									)}
								</span>
							)}
							{corte?.trozo === t0.id && (
								<Corte
									x={(corte.pulso - t.inicio) * zoom}
									ancho={anchoTrozo}
									compas={Math.floor(corte.pulso / 4) + 1}
									alFijar={alFijarCorte}
									alElegir={(accion) => alCortar(pista, t0, accion)}
								/>
							)}
							{!cortar && !volumenes && (
								<>
									<div
										className={`${css.asa} ${css.asaIzq}`}
										onPointerDown={(e) => alEmpezar(e, pista, t0, "izq")}
										onPointerMove={alMover}
										onPointerUp={alSoltar}
										aria-hidden="true"
									/>
									<div
										className={`${css.asa} ${css.asaDer}`}
										onPointerDown={(e) => alEmpezar(e, pista, t0, "der")}
										onPointerMove={alMover}
										onPointerUp={alSoltar}
										aria-hidden="true"
									/>
								</>
							)}
							{bolitas && !cortar && !volumenes && (
								<>
									<Bolita
										lado="entrada"
										x={Math.min(anchoTrozo - 16, Math.max(16, entrada))}
										alEmpezar={(e) => alEmpezar(e, pista, t0, "entrada")}
										alMover={alMover}
										alSoltar={alSoltar}
									/>
									<Bolita
										lado="salida"
										x={Math.max(16, Math.min(anchoTrozo - 16, anchoTrozo - salida))}
										alEmpezar={(e) => alEmpezar(e, pista, t0, "salida")}
										alMover={alMover}
										alSoltar={alSoltar}
									/>
								</>
							)}
						</div>
					);
				})}
			</div>
		</div>
	);
}
