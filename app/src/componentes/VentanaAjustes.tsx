// Ajustes del estudio. Todo con un valor por defecto razonable: aquí solo se cambia si molesta algo.
// Una sola ventana para todo el estudio, con los apartados a la izquierda (la luz se desliza al de ahora)
// y, a la derecha, cada ajuste enseñando cómo queda: temas en pequeño, el logo moviéndose, interruptores.
import { type CSSProperties, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { contexto, despertar, ponerVolumen, salida, sonarAviso } from "../audio/motor";
import { type Ajustes, type Letra, useAjustes } from "../estado/ajustes";
import { type SeccionAjustes, useVentanaAjustes } from "../estado/ventanaAjustes";
import { ENTRADAS } from "../pantallas/montaje/PanelTrozo";
import { enApp, pedir, useVentana } from "../ventana";
import { Deslizador, Ventana } from "./comunes";
import { Desplegable } from "./Desplegable";
import { Espacio } from "./Espacio";
import { Logo } from "./Logo";
import { ElegirMotor } from "./Motor";
import css from "./VentanaAjustes.module.css";

const SECCIONES: { id: SeccionAjustes; texto: string; resumen: string; icono: ReactNode }[] = [
	{ id: "general", texto: "General", resumen: "Al abrir y avisos", icono: <IcoGeneral /> },
	{ id: "aspecto", texto: "Aspecto", resumen: "Colores y tamaños", icono: <IcoAspecto /> },
	{ id: "animacion", texto: "Animación", resumen: "Lo que se mueve", icono: <IcoAnimacion /> },
	{ id: "sonido", texto: "Sonido", resumen: "Cómo lo oyes tú", icono: <IcoSonido /> },
	{ id: "montaje", texto: "Montaje", resumen: "Imán, raya y trozos", icono: <IcoMontaje /> },
	{ id: "directo", texto: "Directo", resumen: "Teclas y retraso", icono: <IcoDirecto /> },
	{ id: "exportar", texto: "Exportar", resumen: "Canción y vídeo", icono: <IcoExportar /> },
	{ id: "descargas", texto: "Descargas", resumen: "Versión y espacio", icono: <IcoDescargas /> },
];

/** Colores de cada tema para su muestra en pequeño (los de verdad están en global.css y tema-denobo.css). */
const TEMAS: {
	id: Ajustes["tema"];
	nombre: string;
	dice: string;
	c: { bg: string; p1: string; p2: string; acento: string; piezas: [string, string, string, string] };
}[] = [
	{
		id: "denobo",
		nombre: "Denobo",
		dice: "Gris carbón y verde lima. El de Denobo Studio.",
		c: {
			bg: "#1b1d1f",
			p1: "#2a2d31",
			p2: "#363a3f",
			acento: "#d4f53c",
			piezas: ["#ff82ba", "#ffad3b", "#8c8cff", "#39cfdb"],
		},
	},
	{
		id: "grafito",
		nombre: "Clásico",
		dice: "Gris azulado y naranja, como al principio.",
		c: {
			bg: "#2b353b",
			p1: "#3d4b52",
			p2: "#4e5d64",
			acento: "#ff9a2e",
			piezas: ["#e491bd", "#eba55a", "#9a99ee", "#6fcba3"],
		},
	},
	{
		id: "medianoche",
		nombre: "Medianoche",
		dice: "El Clásico, más azul y más oscuro.",
		c: {
			bg: "#1d2533",
			p1: "#2e3a4d",
			p2: "#3c4960",
			acento: "#ff9a2e",
			piezas: ["#e491bd", "#eba55a", "#9a99ee", "#6fcba3"],
		},
	},
	{
		id: "ebano",
		nombre: "Ébano",
		dice: "El Clásico, en marrón cálido.",
		c: {
			bg: "#2b2927",
			p1: "#3e3a37",
			p2: "#4e4945",
			acento: "#ff9a2e",
			piezas: ["#e491bd", "#eba55a", "#9a99ee", "#6fcba3"],
		},
	},
];

/** Dónde empieza y cuánto mide cada trozo de la muestra (en % del ancho), fila a fila. */
const TROZOS_MUESTRA: [number, number][][] = [
	[
		[4, 34],
		[56, 40],
	],
	[[4, 92]],
	[
		[4, 50],
		[62, 34],
	],
	[
		[20, 44],
		[70, 26],
	],
];

export function VentanaAjustes() {
	const abierta = useVentanaAjustes((s) => s.abierta);
	const seccion = useVentanaAjustes((s) => s.seccion);
	const ir = useVentanaAjustes((s) => s.ir);
	const cerrar = useVentanaAjustes((s) => s.cerrar);
	const n = SECCIONES.findIndex((s) => s.id === seccion);
	const menu = useRef<HTMLDivElement>(null);

	const teclas = (e: KeyboardEvent) => {
		const ultimo = SECCIONES.length - 1;
		const sig =
			e.key === "ArrowDown" || e.key === "ArrowRight"
				? (n + 1) % SECCIONES.length
				: e.key === "ArrowUp" || e.key === "ArrowLeft"
					? (n + ultimo) % SECCIONES.length
					: e.key === "Home"
						? 0
						: e.key === "End"
							? ultimo
							: -1;
		if (sig < 0) return;
		e.preventDefault();
		ir(SECCIONES[sig]!.id);
		menu.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[sig]?.focus();
	};

	return (
		<Ventana abierta={abierta} alCerrar={cerrar} titulo="Ajustes" ancho={900}>
			<div className={css.cuerpo}>
				<div
					ref={menu}
					className={css.menu}
					role="tablist"
					aria-orientation="vertical"
					aria-label="Apartados de los ajustes"
					onKeyDown={teclas}
					style={{ "--n": n } as CSSProperties}
				>
					<span className={css.luz} aria-hidden="true" />
					{SECCIONES.map((s) => (
						<button
							key={s.id}
							type="button"
							role="tab"
							id={`ajustes-${s.id}`}
							aria-selected={s.id === seccion}
							aria-controls="ajustes-panel"
							tabIndex={s.id === seccion ? 0 : -1}
							className={css.apartado}
							onClick={() => ir(s.id)}
						>
							<span className={css.icoApartado}>{s.icono}</span>
							<span className={css.textoApartado}>
								<span>{s.texto}</span>
								<span className={css.resumen}>{s.resumen}</span>
							</span>
						</button>
					))}
				</div>
				<div
					key={seccion}
					id="ajustes-panel"
					className={css.panel}
					role="tabpanel"
					aria-labelledby={`ajustes-${seccion}`}
				>
					{seccion === "general" && <General />}
					{seccion === "aspecto" && <Aspecto />}
					{seccion === "animacion" && <Animacion />}
					{seccion === "sonido" && <Sonido />}
					{seccion === "montaje" && <Montaje />}
					{seccion === "directo" && <Directo />}
					{seccion === "exportar" && <Exportar />}
					{seccion === "descargas" && <Descargas />}
				</div>
			</div>
			<div className={css.pie}>
				<span className="suave">Se guarda solo, al momento.</span>
				<button type="button" className="primario" onClick={cerrar}>
					Hecho
				</button>
			</div>
		</Ventana>
	);
}

// ------------------------------------------------------------------ piezas comunes

function Bloque({ titulo, ayuda, children }: { titulo: string; ayuda?: string; children?: ReactNode }) {
	return (
		<section className={css.bloque}>
			<h3 className={css.tituloBloque}>{titulo}</h3>
			{ayuda && <p className={css.ayuda}>{ayuda}</p>}
			{children}
		</section>
	);
}

/** Interruptor de sí o no, con su nombre y lo que hace. */
function Interruptor({
	titulo,
	explica,
	valor,
	alCambiar,
}: {
	titulo: string;
	explica: string;
	valor: boolean;
	alCambiar: (v: boolean) => void;
}) {
	return (
		<button type="button" role="switch" aria-checked={valor} className={css.fila} onClick={() => alCambiar(!valor)}>
			<span className={css.filaTexto}>
				<span className={css.filaTitulo}>{titulo}</span>
				<span className={css.ayuda}>{explica}</span>
			</span>
			<span className={css.interruptor} aria-hidden="true">
				<span className={css.bola} />
			</span>
		</button>
	);
}

/** Elegir una entre pocas: una pastilla encendida se desliza a la elegida. */
export function Segmentos<T extends string>({
	etiqueta,
	valor,
	opciones,
	alCambiar,
}: {
	etiqueta: string;
	valor: T;
	opciones: { v: T; texto: string; dibujo?: ReactNode }[];
	alCambiar: (v: T) => void;
}) {
	const i = Math.max(
		0,
		opciones.findIndex((o) => o.v === valor),
	);
	return (
		<div
			role="radiogroup"
			aria-label={etiqueta}
			className={css.segmentos}
			style={{ "--cuantos": opciones.length, "--i": i } as CSSProperties}
		>
			<span className={css.pastilla} aria-hidden="true" />
			{opciones.map((o, k) => (
				<button
					key={o.v}
					type="button"
					role="radio"
					aria-checked={o.v === valor}
					tabIndex={k === i ? 0 : -1}
					className={css.segmento}
					onClick={() => alCambiar(o.v)}
					onKeyDown={(e) => {
						const d =
							e.key === "ArrowRight" || e.key === "ArrowDown"
								? 1
								: e.key === "ArrowLeft" || e.key === "ArrowUp"
									? -1
									: 0;
						if (!d) return;
						e.preventDefault();
						const sig = (k + d + opciones.length) % opciones.length;
						alCambiar(opciones[sig]!.v);
						e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("[role=radio]")[sig]?.focus();
					}}
				>
					{o.dibujo}
					{o.texto}
				</button>
			))}
		</div>
	);
}

/** Marca de «elegido» en las tarjetas: salta al aparecer. */
function Elegido() {
	return (
		<span className={css.elegido} aria-hidden="true">
			<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
				<path d="M2.5 6.2l2.4 2.4 4.6-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
			</svg>
		</span>
	);
}

// ------------------------------------------------------------------ apartados

const LETRAS: { id: Letra; nombre: string; dice: string }[] = [
	{ id: "inter", nombre: "Inter", dice: "La de siempre" },
	{ id: "windows", nombre: "Segoe", dice: "La de Windows" },
	{ id: "figtree", nombre: "Figtree", dice: "Limpia y simpática" },
	{ id: "nunito", nombre: "Nunito", dice: "Redondeada" },
	{ id: "rubik", nombre: "Rubik", dice: "Gordita y cuadrada" },
	{ id: "outfit", nombre: "Outfit", dice: "Geométrica" },
	{ id: "lexend", nombre: "Lexend", dice: "Ancha, fácil de leer" },
	{ id: "pixel", nombre: "Píxel", dice: "Como el logo" },
];

/** Agranda o encoge todo a la vez. Se aplica al soltar: si no, el deslizador se movería bajo el ratón. */
function TamanoInterfaz() {
	const zoom = useVentana((s) => s.zoom);
	const [moviendo, setMoviendo] = useState<number | null>(null);
	const porCien = moviendo ?? Math.round(zoom * 100);
	const poner = (v: number) => {
		setMoviendo(null);
		pedir(`zoom:${v / 100}`);
	};
	if (!enApp)
		return <Bloque titulo="Tamaño de la interfaz" ayuda="En el navegador se cambia con Ctrl y + o Ctrl y −." />;
	return (
		<Bloque titulo="Tamaño de la interfaz" ayuda="Agranda o encoge todo: botones, letra y trozos. Se aplica al soltar.">
			<div className={css.caja}>
				<Deslizador
					etiqueta="Tamaño de todo"
					valor={porCien}
					min={50}
					max={150}
					paso={5}
					alCambiar={setMoviendo}
					alTerminar={poner}
					formato={(v) => `${v} %`}
				/>
				{porCien !== 100 && (
					<button type="button" className="mini" onClick={() => poner(100)}>
						Dejarlo normal
					</button>
				)}
			</div>
		</Bloque>
	);
}

function Aa({ tam }: { tam: number }) {
	return (
		<span className={css.aa} style={{ fontSize: tam }} aria-hidden="true">
			Aa
		</span>
	);
}

function Descargas() {
	return (
		<>
			<Bloque
				titulo="Tu versión de Denobo"
				ayuda="Las dos hacen lo mismo. Solo cambia lo que tarda en preparar cada canción nueva, una vez por canción."
			>
				<ElegirMotor />
			</Bloque>
			<Bloque titulo="Qué ocupa cada cosa">
				<Espacio />
			</Bloque>
			<Bloque titulo="Hecho con piezas de otros">
				<p className="suave" style={{ margin: 0 }}>
					Denobo separa las canciones con modelos de IA que sus autores, de Meta, publicaron para investigar. La lista
					completa de lo que usa y sus licencias está en la carpeta «licencias», donde se instala Denobo.
				</p>
			</Bloque>
		</>
	);
}

function General() {
	const alAbrir = useAjustes((s) => s.alAbrir);
	const aviso = useAjustes((s) => s.avisoSonido);
	const cambiar = useAjustes((s) => s.cambiar);
	return (
		<>
			<Bloque titulo="Al abrir Denobo">
				<Segmentos
					etiqueta="Al abrir Denobo"
					valor={alAbrir}
					alCambiar={(v) => cambiar({ alAbrir: v })}
					opciones={[
						{ v: "inicio", texto: "Inicio" },
						{ v: "ultimo", texto: "El último mashup" },
					]}
				/>
			</Bloque>
			<Bloque titulo="Avisos">
				<Interruptor
					titulo="Sonido al terminar"
					explica="Dos notas cortas cuando acaba de exportar o de preparar una canción, por si estás a otra cosa."
					valor={aviso}
					alCambiar={(v) => {
						cambiar({ avisoSonido: v });
						if (v) despertar().then(sonarAviso);
					}}
				/>
			</Bloque>
		</>
	);
}

function Aspecto() {
	const tema = useAjustes((s) => s.tema);
	const tamano = useAjustes((s) => s.tamano);
	const letra = useAjustes((s) => s.letra);
	const cambiar = useAjustes((s) => s.cambiar);
	return (
		<>
			<Bloque titulo="Colores" ayuda="Cambia al momento: elige y mira el estudio detrás de esta ventana.">
				<div className={css.temas}>
					{TEMAS.map((t) => (
						<button
							key={t.id}
							type="button"
							className={css.tarjeta}
							aria-pressed={tema === t.id}
							onClick={() => cambiar({ tema: t.id })}
						>
							<MuestraTema c={t.c} />
							<span className={css.tarjetaNombre}>
								{t.nombre}
								{tema === t.id && <Elegido />}
							</span>
							<span className={css.ayuda}>{t.dice}</span>
						</button>
					))}
				</div>
			</Bloque>
			<TamanoInterfaz />
			<Bloque titulo="Tamaño de la letra">
				<Segmentos
					etiqueta="Tamaño de la letra"
					valor={tamano}
					alCambiar={(v) => cambiar({ tamano: v })}
					opciones={[
						{ v: "pequena", texto: "Pequeña", dibujo: <Aa tam={15} /> },
						{ v: "normal", texto: "Normal", dibujo: <Aa tam={19} /> },
						{ v: "grande", texto: "Grande", dibujo: <Aa tam={23} /> },
						{ v: "enorme", texto: "Enorme", dibujo: <Aa tam={27} /> },
					]}
				/>
			</Bloque>
			<Bloque titulo="Tipo de letra" ayuda="El nombre «Denobo» de arriba se queda siempre con la suya.">
				<div className={css.letras} role="radiogroup" aria-label="Tipo de letra">
					{LETRAS.map((l) => (
						<button
							key={l.id}
							type="button"
							role="radio"
							aria-checked={letra === l.id}
							className={`${css.tarjeta} ${css.letra} letra-${l.id}`}
							onClick={() => cambiar({ letra: l.id })}
						>
							<span className={css.letraGrande} aria-hidden="true">
								Aa
							</span>
							<span className={css.letraNombre}>
								{l.nombre}
								{letra === l.id && <Elegido />}
							</span>
							<span className={css.ayuda}>{l.dice}</span>
						</button>
					))}
				</div>
			</Bloque>
		</>
	);
}

/** El Montaje en pequeño con los colores de un tema: cabecera, cuatro filas de trozos y la raya. */
function MuestraTema({ c }: { c: (typeof TEMAS)[number]["c"] }) {
	return (
		<span
			className={css.muestra}
			aria-hidden="true"
			style={
				{
					"--m-bg": c.bg,
					"--m-p1": c.p1,
					"--m-p2": c.p2,
					"--m-acento": c.acento,
				} as CSSProperties
			}
		>
			<span className={css.muestraCab}>
				<span className={css.muestraLogo} />
				<span className={css.muestraNombre} />
				<span className={css.muestraBoton} />
			</span>
			<span className={css.muestraPistas}>
				{TROZOS_MUESTRA.map((fila, i) => (
					<span key={i} className={css.muestraFila}>
						{fila.map(([x, w], j) => (
							<span
								key={j}
								className={css.muestraTrozo}
								style={
									{
										"--c": c.piezas[i],
										left: `${x}%`,
										width: `${w}%`,
										"--r": `${(i + j) * 70}ms`,
									} as CSSProperties
								}
							/>
						))}
					</span>
				))}
			</span>
			<span className={css.muestraRaya} />
		</span>
	);
}

function Animacion() {
	const animacion = useAjustes((s) => s.animacion);
	const logo = useAjustes((s) => s.logoAnimacion);
	const cambiar = useAjustes((s) => s.cambiar);
	const LOGOS: { v: Ajustes["logoAnimacion"]; texto: string; dice: string }[] = [
		{ v: "ondas", texto: "Ondas", dice: "En cada golpe la D se aprieta y suelta una onda." },
		{ v: "disco", texto: "Disco", dice: "Una luz salta de lado en cada golpe: una vuelta por compás." },
	];
	return (
		<>
			<Bloque titulo="Movimiento">
				<Interruptor
					titulo="Con animación"
					explica="Los botones, el logo y los cambios de pantalla se mueven. Apágalo si te distrae o si el ordenador va justo: la raya, las luces del pulso y el medidor siguen, porque te dicen lo que suena."
					valor={animacion === "normal"}
					alCambiar={(v) => cambiar({ animacion: v ? "normal" : "menos" })}
				/>
			</Bloque>
			<Bloque titulo="El logo con la música" ayuda="Cómo se mueve la D de arriba mientras suena algo.">
				<div className={css.dos}>
					{LOGOS.map((l) => (
						<button
							key={l.v}
							type="button"
							className={css.tarjeta}
							aria-pressed={logo === l.v}
							onClick={() => cambiar({ logoAnimacion: l.v })}
						>
							<span className={css.escenario}>
								<Logo tam={46} muestra={l.v} />
							</span>
							<span className={css.tarjetaNombre}>
								{l.texto}
								{logo === l.v && <Elegido />}
							</span>
							<span className={css.ayuda}>{l.dice}</span>
						</button>
					))}
				</div>
			</Bloque>
		</>
	);
}

/** «+3», «−2» o «Normal». */
const masMenos = (v: number) => (v === 0 ? "Normal" : `${v > 0 ? "+" : "−"}${Math.abs(v)}`);

function Sonido() {
	const volumen = useAjustes((s) => s.volumen);
	const graves = useAjustes((s) => s.oirGraves);
	const agudos = useAjustes((s) => s.oirAgudos);
	const mono = useAjustes((s) => s.oirMono);
	const cambiar = useAjustes((s) => s.cambiar);
	return (
		<>
			<Bloque
				titulo="Volumen general"
				ayuda="Solo lo que oyes tú: no cambia la mezcla ni lo que exportas. Es el mismo que el del altavoz de arriba."
			>
				<div className={css.volumen}>
					<span className={css.cifra} aria-hidden="true">
						{Math.round(volumen * 100)}
						<small>%</small>
					</span>
					<div className={css.volumenBarra}>
						<Deslizador
							etiqueta="Volumen general"
							valor={volumen}
							alCambiar={(v) => {
								cambiar({ volumen: v });
								ponerVolumen(v);
							}}
							formato={(v) => `${Math.round(v * 100)} %`}
						/>
					</div>
				</div>
			</Bloque>
			<Bloque
				titulo="Tus altavoces"
				ayuda="Si tus altavoces o cascos suenan flojos de algo, súbelo aquí. Solo cambia lo que oyes tú: la canción se exporta igual."
			>
				<div className={css.caja}>
					<Deslizador
						etiqueta="Graves (bombo y bajo)"
						valor={graves}
						min={-6}
						max={6}
						paso={1}
						alCambiar={(v) => cambiar({ oirGraves: v })}
						formato={masMenos}
					/>
					<Deslizador
						etiqueta="Agudos (platillos y brillo de la voz)"
						valor={agudos}
						min={-6}
						max={6}
						paso={1}
						alCambiar={(v) => cambiar({ oirAgudos: v })}
						formato={masMenos}
					/>
					{(graves !== 0 || agudos !== 0) && (
						<button type="button" className="mini" onClick={() => cambiar({ oirGraves: 0, oirAgudos: 0 })}>
							Dejarlo normal
						</button>
					)}
				</div>
			</Bloque>
			<Bloque titulo="Prueba de móvil">
				<Interruptor
					titulo="Oírlo como en un móvil"
					explica="Junta el lado izquierdo y el derecho en uno, como hacen muchos móviles y altavoces pequeños. Sirve para comprobar que no se pierde nada."
					valor={mono}
					alCambiar={(v) => cambiar({ oirMono: v })}
				/>
			</Bloque>
		</>
	);
}

function Montaje() {
	const a = useAjustes();
	const { cambiar } = a;
	return (
		<>
			<Bloque titulo="Imán">
				<Interruptor
					titulo="Imán puesto"
					explica="Los trozos se pegan solos a su sitio al moverlos o cortarlos. Sin él, se mueven golpe a golpe. También se cambia con el botón «Imán» de la barra."
					valor={a.iman}
					alCambiar={(v) => cambiar({ iman: v })}
				/>
				{a.iman && (
					<Segmentos
						etiqueta="A qué se pega el imán"
						valor={a.imanA}
						alCambiar={(v) => cambiar({ imanA: v })}
						opciones={[
							{ v: "frase", texto: "A donde empieza cada parte" },
							{ v: "compas", texto: "Al compás más cercano" },
						]}
					/>
				)}
			</Bloque>
			<Bloque titulo="Mientras suena">
				<p className={css.pregunta}>La vista sigue a la raya…</p>
				<Segmentos
					etiqueta="La vista sigue a la raya"
					valor={a.seguir}
					alCambiar={(v) => cambiar({ seguir: v })}
					opciones={[
						{ v: "pagina", texto: "Pasando página", dibujo: <DibujoSeguir como="pagina" /> },
						{ v: "centro", texto: "Siempre en medio", dibujo: <DibujoSeguir como="centro" /> },
						{ v: "no", texto: "No la sigue", dibujo: <DibujoSeguir como="no" /> },
					]}
				/>
				<p className={css.pregunta}>Al darle a Pausa, la raya…</p>
				<Segmentos
					etiqueta="Al darle a Pausa"
					valor={a.alPausar}
					alCambiar={(v) => cambiar({ alPausar: v })}
					opciones={[
						{ v: "quedarse", texto: "Se queda ahí" },
						{ v: "volver", texto: "Vuelve a donde empezó" },
					]}
				/>
				<Interruptor
					titulo="Clic en cada golpe"
					explica="Un «tic» que marca el ritmo, para oír si algo va a destiempo. No sale en lo que exportas."
					valor={a.clic}
					alCambiar={(v) => cambiar({ clic: v })}
				/>
				{a.clic && (
					<div className={css.caja}>
						<Deslizador
							etiqueta="Volumen del clic"
							valor={a.clicVolumen}
							min={0.1}
							paso={0.05}
							alCambiar={(v) => cambiar({ clicVolumen: v })}
							formato={(v) => `${Math.round(v * 100)} %`}
						/>
					</div>
				)}
			</Bloque>
			<Bloque titulo="Los trozos">
				<p className={css.pregunta}>De qué color son</p>
				<Segmentos
					etiqueta="Color de los trozos"
					valor={a.colorTrozos}
					alCambiar={(v) => cambiar({ colorTrozos: v })}
					opciones={[
						{ v: "pieza", texto: "Según la pieza", dibujo: <DibujoColores de="pieza" /> },
						{ v: "cancion", texto: "Según la canción", dibujo: <DibujoColores de="cancion" /> },
					]}
				/>
				<p className={css.pregunta}>Alto de las filas</p>
				<Segmentos
					etiqueta="Alto de las filas"
					valor={a.altoFilas}
					alCambiar={(v) => cambiar({ altoFilas: v })}
					opciones={[
						{ v: "bajas", texto: "Bajas: caben más" },
						{ v: "normales", texto: "Normales" },
						{ v: "altas", texto: "Altas: se ve mejor" },
					]}
				/>
				<div className={css.linea}>
					<span className={css.filaTexto}>
						<span className={css.filaTitulo}>Cómo entra un trozo nuevo</span>
						<span className={css.ayuda}>Luego se cambia en cada uno, como siempre.</span>
					</span>
					<div className={css.lineaControl}>
						<Desplegable
							etiqueta="Cómo entra un trozo nuevo"
							valor={a.entradaNueva}
							opciones={ENTRADAS.map((e) => ({ valor: e.id, nombre: e.nombre, explica: e.explica }))}
							alCambiar={(v) => cambiar({ entradaNueva: v })}
						/>
					</div>
				</div>
				<Interruptor
					titulo="Avisar de los choques"
					explica="Marca en rojo donde suenan a la vez dos voces o dos bajos."
					valor={a.verChoques}
					alCambiar={(v) => cambiar({ verChoques: v })}
				/>
			</Bloque>
		</>
	);
}

/** La línea de tiempo en pequeño: qué se mueve mientras suena, la raya o lo de debajo. */
function DibujoSeguir({ como }: { como: Ajustes["seguir"] }) {
	return (
		<svg className={css.dibujo} width="58" height="24" viewBox="0 0 58 24" aria-hidden="true" data-seguir={como}>
			<g className={css.seguirTrozos} opacity="0.45">
				<rect x="4" y="4" width="20" height="6" rx="1.5" />
				<rect x="28" y="4" width="26" height="6" rx="1.5" />
				<rect x="12" y="14" width="30" height="6" rx="1.5" />
			</g>
			<rect className={css.seguirRaya} x={como === "centro" ? 28 : 8} y="0" width="2" height="24" rx="1" />
		</svg>
	);
}

function DibujoColores({ de }: { de: Ajustes["colorTrozos"] }) {
	const c =
		de === "pieza"
			? ["var(--pieza-voz)", "var(--pieza-bateria)", "var(--pieza-voz)", "var(--pieza-bateria)"]
			: ["var(--cancion-1)", "var(--cancion-1)", "var(--cancion-2)", "var(--cancion-2)"];
	return (
		<svg width="64" height="26" viewBox="0 0 64 26" aria-hidden="true">
			{c.map((color, i) => (
				<rect key={i} x={i % 2 ? 14 : 2} y={i * 6.5 + 0.5} width={i % 2 ? 46 : 38} height="5" rx="1.5" fill={color} />
			))}
		</svg>
	);
}

function Exportar() {
	const formato = useAjustes((s) => s.formatoExportar);
	const kbps = useAjustes((s) => s.calidadMp3);
	const abrir = useAjustes((s) => s.abrirCarpeta);
	const calidad = useAjustes((s) => s.calidadVideo);
	const enlace = useAjustes((s) => s.enlaceVideo);
	const cambiar = useAjustes((s) => s.cambiar);
	return (
		<>
			<Bloque titulo="Canción">
				<Segmentos
					etiqueta="Formato de la canción"
					valor={formato}
					alCambiar={(v) => cambiar({ formatoExportar: v })}
					opciones={[
						{ v: "mp3", texto: "MP3: para escuchar y mandar" },
						{ v: "wav", texto: "WAV: sin perder nada, pesa mucho" },
					]}
				/>
				{formato === "mp3" && (
					<Segmentos
						etiqueta="Calidad del MP3"
						valor={kbps === 320 ? "alta" : "ligera"}
						alCambiar={(v) => cambiar({ calidadMp3: v === "alta" ? 320 : 192 })}
						opciones={[
							{ v: "alta", texto: "La mejor calidad" },
							{ v: "ligera", texto: "Pesa casi la mitad" },
						]}
					/>
				)}
			</Bloque>
			<Bloque titulo="Vídeo">
				<Segmentos
					etiqueta="Calidad del vídeo"
					valor={calidad}
					alCambiar={(v) => cambiar({ calidadVideo: v })}
					opciones={[
						{ v: "alta", texto: "Alta (1080)" },
						{ v: "ligera", texto: "Ligera (720): pesa un tercio menos" },
					]}
				/>
				<label className={css.linea}>
					<span className={css.filaTexto}>
						<span className={css.filaTitulo}>Enlace que sale en el vídeo</span>
						<span className={css.ayuda}>Déjalo vacío para que no salga ninguno.</span>
					</span>
					<input
						className={`campo ${css.lineaControl}`}
						value={enlace}
						maxLength={60}
						spellCheck={false}
						onChange={(e) => cambiar({ enlaceVideo: e.target.value })}
					/>
				</label>
			</Bloque>
			<Bloque titulo="Al terminar">
				<Interruptor
					titulo="Abrir la carpeta"
					explica="Se abre sola con lo que acabas de exportar ya marcado."
					valor={abrir}
					alCambiar={(v) => cambiar({ abrirCarpeta: v })}
				/>
			</Bloque>
		</>
	);
}

function Directo() {
	const entra = useAjustes((s) => s.entra);
	const platos = useAjustes((s) => s.platos);
	const compensar = useAjustes((s) => s.compensar);
	const cambiar = useAjustes((s) => s.cambiar);
	return (
		<>
			<Bloque
				titulo="Cuándo entra lo que tocas"
				ayuda="«En el siguiente pulso» espera al próximo golpe, para que todo quede a tiempo aunque pulses un poco antes o después. «Al momento» no espera nada."
			>
				<Segmentos
					etiqueta="Cuándo entra"
					valor={entra}
					alCambiar={(v) => cambiar({ entra: v })}
					opciones={[
						{ v: "momento", texto: "Al momento", dibujo: <DibujoEntra cuando="momento" /> },
						{ v: "pulso", texto: "En el pulso", dibujo: <DibujoEntra cuando="pulso" /> },
						{ v: "compas", texto: "En el compás", dibujo: <DibujoEntra cuando="compas" /> },
					]}
				/>
			</Bloque>
			<Bloque titulo="Los dos platos">
				<Segmentos
					etiqueta="Platos"
					valor={platos}
					alCambiar={(v) => cambiar({ platos: v })}
					opciones={[
						{ v: "lado", texto: "Uno al lado del otro", dibujo: <DibujoPlatos encima={false} /> },
						{ v: "encima", texto: "Uno encima del otro", dibujo: <DibujoPlatos encima /> },
					]}
				/>
			</Bloque>
			<Bloque titulo="Retraso">
				<Interruptor
					titulo="Corregir el retraso al grabar"
					explica="Entre que pulsas una tecla y la oyes pasa un poquito de tiempo (más si el ordenador va cargado). Al grabar se corrige solo, para que todo quede donde lo tocaste."
					valor={compensar}
					alCambiar={(v) => cambiar({ compensar: v })}
				/>
				<MedirRetraso />
			</Bloque>
		</>
	);
}

/** Un compás de cuatro golpes: el punto tenue es cuando pulsas y el encendido, cuando entra de verdad. */
function DibujoEntra({ cuando }: { cuando: Ajustes["entra"] }) {
	const x = cuando === "momento" ? 10 : cuando === "pulso" ? 17 : 53;
	return (
		<svg className={css.dibujo} width="58" height="22" viewBox="0 0 58 22" aria-hidden="true">
			{[3, 17, 29, 41, 53].map((p, i) => (
				<rect
					key={p}
					x={p - 1}
					y={i === 0 || i === 4 ? 3 : 7}
					width="2"
					height={i === 0 || i === 4 ? 16 : 8}
					rx="1"
					opacity="0.4"
				/>
			))}
			<circle cx="10" cy="11" r="2.4" opacity="0.45" />
			<circle className={css.dibujoPunto} cx={x} cy="11" r="4" />
		</svg>
	);
}

function DibujoPlatos({ encima }: { encima: boolean }) {
	return (
		<svg className={css.dibujo} width="40" height="26" viewBox="0 0 30 20" aria-hidden="true">
			{(encima
				? [
						[15, 5],
						[15, 15],
					]
				: [
						[8, 10],
						[22, 10],
					]
			).map(([cx, cy]) => (
				<g key={`${cx}-${cy}`} className={css.plato} style={{ transformOrigin: `${cx}px ${cy}px` }}>
					<circle cx={cx} cy={cy} r={encima ? 4.2 : 6} fill="none" stroke="currentColor" strokeWidth="1.5" />
					<circle cx={cx} cy={(cy ?? 0) - (encima ? 2.2 : 3.4)} r="1" />
				</g>
			))}
		</svg>
	);
}

/** Prueba de retraso: suenan clics y pulsas Espacio con cada uno. La media de la diferencia es el retraso. */
function MedirRetraso() {
	const latenciaMs = useAjustes((s) => s.latenciaMs);
	const cambiar = useAjustes((s) => s.cambiar);
	const [estado, setEstado] = useState<"quieto" | "midiendo">("quieto");
	const [pulsados, setPulsados] = useState(0);
	const clics = useRef<number[]>([]);
	const toques = useRef<number[]>([]);
	const N = 10;

	useEffect(() => {
		if (estado !== "midiendo") return;
		const c = contexto();
		const t0 = c.currentTime + 0.6;
		const intervalo = 0.6;
		clics.current = [];
		toques.current = [];
		setPulsados(0);
		const osciladores: OscillatorNode[] = [];
		for (let i = 0; i < N; i++) {
			const t = t0 + i * intervalo;
			const o = c.createOscillator();
			const g = c.createGain();
			o.frequency.value = i % 4 === 0 ? 1500 : 1000;
			g.gain.setValueAtTime(0, t);
			g.gain.linearRampToValueAtTime(0.6, t + 0.002);
			g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
			o.connect(g).connect(salida());
			o.start(t);
			o.stop(t + 0.08);
			osciladores.push(o);
			clics.current.push(t);
		}
		const tecla = (e: globalThis.KeyboardEvent) => {
			if (e.code !== "Space" || e.repeat) return;
			e.preventDefault();
			e.stopPropagation();
			toques.current.push(c.currentTime);
			setPulsados(toques.current.length);
		};
		window.addEventListener("keydown", tecla, true);
		const fin = setTimeout(
			() => {
				window.removeEventListener("keydown", tecla, true);
				// Cada toque con su clic más cercano; se ignoran los dos primeros (cuesta pillar el ritmo)
				const difs = toques.current
					.map((t) => {
						const clic = clics.current.reduce((m, x) => (Math.abs(x - t) < Math.abs(m - t) ? x : m), clics.current[0]!);
						return { clic, d: t - clic };
					})
					.filter((x) => x.clic >= clics.current[2]! && Math.abs(x.d) < 0.3)
					.map((x) => x.d)
					.sort((a, b) => a - b);
				if (difs.length >= 4) {
					const mediana = difs[Math.floor(difs.length / 2)]!;
					cambiar({ latenciaMs: Math.max(0, Math.round(mediana * 1000)) });
				}
				setEstado("quieto");
			},
			(0.6 + N * intervalo + 0.5) * 1000,
		);
		return () => {
			clearTimeout(fin);
			window.removeEventListener("keydown", tecla, true);
			// Si se sale a medias (otro apartado, ventana cerrada), que no sigan sonando los clics que faltaban
			for (const o of osciladores) {
				try {
					o.stop();
				} catch {
					// ya había acabado
				}
			}
		};
	}, [estado, cambiar]);

	return (
		<div className={css.medir} data-midiendo={estado === "midiendo" || undefined}>
			<span className={css.medirTexto}>
				{estado === "midiendo" ? (
					<>
						Pulsa <span className="tecla">Espacio</span> con cada clic…
						<span className={css.puntos} aria-hidden="true">
							{Array.from({ length: N }, (_, i) => (
								<span key={i} data-hecho={i < pulsados || undefined} />
							))}
						</span>
						<span className="oculto">
							{pulsados} de {N}
						</span>
					</>
				) : latenciaMs == null ? (
					"Retraso sin medir: se usa lo que dice el navegador."
				) : (
					<>
						Retraso medido: <strong className="numeros">{latenciaMs} ms</strong>
					</>
				)}
			</span>
			<button
				type="button"
				className="boton"
				disabled={estado === "midiendo"}
				onClick={async () => {
					await despertar();
					setEstado("midiendo");
				}}
			>
				{latenciaMs == null ? "Medirlo" : "Medir otra vez"}
			</button>
			{latenciaMs != null && estado === "quieto" && (
				<button type="button" className="mini" onClick={() => cambiar({ latenciaMs: null })}>
					Olvidar la medida
				</button>
			)}
		</div>
	);
}

// ------------------------------------------------------------------ iconos de los apartados

const trazo = {
	width: 18,
	height: 18,
	viewBox: "0 0 18 18",
	fill: "none",
	stroke: "currentColor",
	strokeWidth: 1.6,
	strokeLinecap: "round" as const,
	strokeLinejoin: "round" as const,
};

function IcoGeneral() {
	return (
		<svg {...trazo} aria-hidden="true">
			<path d="M3 5.5h5M12.5 5.5H15M3 12.5h2.5M10 12.5h5" />
			<circle className={css.gota} cx="10.2" cy="5.5" r="2" />
			<circle className={css.gota} cx="7.7" cy="12.5" r="2" />
		</svg>
	);
}
function IcoDescargas() {
	return (
		<svg {...trazo} aria-hidden="true">
			<path d="M9 2.5v8M5.8 7.6L9 10.8l3.2-3.2M3 12.5V15h12v-2.5" />
		</svg>
	);
}
function IcoExportar() {
	return (
		<svg {...trazo} aria-hidden="true">
			<path d="M3 11.5v2.3c0 .7.5 1.2 1.2 1.2h9.6c.7 0 1.2-.5 1.2-1.2v-2.3" />
			<path className={css.bote} d="M9 11V3M5.8 6.2L9 3l3.2 3.2" />
		</svg>
	);
}
function IcoAspecto() {
	return (
		<svg {...trazo} aria-hidden="true">
			<path d="M9 2a7 7 0 1 0 0 14c1 0 1.5-.7 1.5-1.5 0-1.2-1-1.3-1-2.3 0-.8.6-1.4 1.4-1.4H13a3 3 0 0 0 3-3C16 4.7 12.9 2 9 2z" />
			<circle className={css.gota} cx="5.6" cy="8" r="1.1" fill="currentColor" stroke="none" />
			<circle className={css.gota} cx="8.4" cy="5.2" r="1.1" fill="currentColor" stroke="none" />
			<circle className={css.gota} cx="12" cy="6" r="1.1" fill="currentColor" stroke="none" />
		</svg>
	);
}
function IcoAnimacion() {
	return (
		<svg {...trazo} aria-hidden="true">
			<path className={css.estela} d="M2 13h3M3 9.5h3" />
			<circle className={css.bote} cx="11.5" cy="9" r="4" />
		</svg>
	);
}
function IcoSonido() {
	return (
		<svg {...trazo} aria-hidden="true">
			<path d="M3 7h3l4-3v10l-4-3H3z" />
			<path className={css.ola1} d="M12.5 6.5a3.5 3.5 0 0 1 0 5" />
			<path className={css.ola2} d="M14.5 4.5a6.4 6.4 0 0 1 0 9" />
		</svg>
	);
}
function IcoMontaje() {
	return (
		<svg {...trazo} aria-hidden="true">
			<path d="M4 2v6a5 5 0 0 0 10 0V2M4 5h3M11 5h3" />
		</svg>
	);
}
function IcoDirecto() {
	return (
		<svg {...trazo} aria-hidden="true">
			<g className={css.disco}>
				<circle cx="9" cy="9" r="6.5" />
				<circle cx="9" cy="9" r="1.3" fill="currentColor" />
				<path d="M9 3.6v1.6" />
			</g>
		</svg>
	);
}
