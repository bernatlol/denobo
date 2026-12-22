// Línea de volumen de un trozo: puntos que se arrastran (arriba más fuerte, abajo más flojo) unidos con rectas.
// Con el modo «Volumen» puesto, un clic en cualquier trozo pone un punto y se arrastra en el mismo gesto; el clic
// derecho lo quita. Sin él, doble clic en el trozo elegido lo pone y doble clic en un punto lo quita.
import { useRef, useState } from "react";
import { useProyecto } from "../../estado/proyecto";
import { limpiarPuntos, type Trozo, VOL_PUNTO_MAX, volumenEn } from "../../proyecto/modelo";
import css from "./Montaje.module.css";

const MARGEN = 4;
/** Cerca del 100 % se queda en el 100 % */
const IMAN_NORMAL = 0.05;

type Puntos = NonNullable<Trozo["puntos"]>;
interface Arrastre {
	i: number;
	x0: number;
	y0: number;
	/** Los puntos como estaban al empezar a arrastrar */
	orig: Puntos;
	puntos: Puntos;
	movido: boolean;
	/** El punto se acaba de poner: se guarda aunque no se mueva */
	nuevo: boolean;
}

/** `alto` es el del cuerpo del trozo (debajo de su nombre), en píxeles. */
function yDeVol(vol: number, alto: number): number {
	return MARGEN + (1 - vol / VOL_PUNTO_MAX) * (alto - 2 * MARGEN);
}

/** Cuánto cambia el volumen por cada píxel que se arrastra un punto (con Mayúsculas, más fino) */
const VOL_POR_PIXEL = 0.015;
const VOL_POR_PIXEL_FINO = 0.004;

function redondearVol(v: number): number {
	const r = Math.min(VOL_PUNTO_MAX, Math.max(0, v));
	return Math.abs(r - 1) < IMAN_NORMAL ? 1 : Math.round(r * 100) / 100;
}

export function volDeY(y: number, alto: number): number {
	return redondearVol((1 - (y - MARGEN) / (alto - 2 * MARGEN)) * VOL_PUNTO_MAX);
}

export function guardarPuntos(id: string, puntos: Puntos, nombre: string, aunqueNoCambie = false): void {
	useProyecto.getState().cambiar(nombre, (d) => {
		const t = d.pistas.flatMap((p) => p.trozos).find((x) => x.id === id);
		if (!t) return;
		const limpios = aunqueNoCambie ? [...puntos].sort((a, b) => a.en - b.en) : limpiarPuntos(puntos);
		if (limpios) t.puntos = limpios;
		else delete t.puntos;
	});
}

/** Pone un punto en `en` pulsos con el volumen `vol`. */
export function ponerPunto(t: Trozo, en: number, vol: number, aunqueNoCambie = false): void {
	const puntos = [...(t.puntos ?? []), { en, vol }];
	guardarPuntos(t.id, puntos, `Punto de volumen ${Math.round(vol * 100)} %`, aunqueNoCambie);
}

export function LineaVolumen({
	trozo,
	zoom,
	ancho,
	alto,
	elegido,
	fino,
	activo,
}: {
	trozo: Trozo;
	zoom: number;
	ancho: number;
	alto: number;
	elegido: boolean;
	/** Mover los puntos de cuarto en cuarto de pulso, sin agarrarse a los pulsos */
	fino: boolean;
	/** Modo «Volumen»: todo el trozo sirve para poner puntos */
	activo: boolean;
}) {
	const [arr, setArrEstado] = useState<Arrastre | null>(null);
	// El arrastre también en una referencia: el ratón puede moverse antes de que se vuelva a dibujar
	const arrRef = useRef<Arrastre | null>(null);
	const setArr = (a: Arrastre | null) => {
		arrRef.current = a;
		setArrEstado(a);
	};
	const puntos = arr?.puntos ?? trozo.puntos ?? [];
	const editable = elegido || activo;
	if (!editable && puntos.length === 0) return null;

	const x = (en: number) => en * zoom;
	const y = (vol: number) => yDeVol(vol, alto);
	const plano = puntos.length === 0;
	const camino = plano
		? `M0 ${y(1)} H${ancho}`
		: [
				`M0 ${y(volumenEn(puntos, 0))}`,
				...puntos.map((p) => `L${x(p.en)} ${y(p.vol)}`),
				`L${ancho} ${y(volumenEn(puntos, trozo.duracion))}`,
			].join(" ");

	const paso = fino ? 0.25 : 1;
	function empezar(e: React.PointerEvent<SVGElement>, i: number) {
		if (e.button !== 0) return;
		e.stopPropagation();
		e.currentTarget.setPointerCapture(e.pointerId);
		setArr({ i, x0: e.clientX, y0: e.clientY, orig: puntos, puntos, movido: false, nuevo: false });
	}
	/** Clic en el trozo con el modo puesto: punto nuevo, ya agarrado */
	function poner(e: React.PointerEvent<SVGElement>) {
		if (e.button !== 0) return;
		e.stopPropagation();
		e.currentTarget.setPointerCapture(e.pointerId);
		const r = e.currentTarget.getBoundingClientRect();
		const en = Math.min(trozo.duracion, Math.max(0, Math.round((e.clientX - r.left) / zoom / paso) * paso));
		const punto = { en, vol: volDeY(e.clientY - r.top, alto) };
		// En el mismo golpe no caben dos: se mueve el que había
		const orig = [...puntos.filter((p) => Math.abs(p.en - en) > 1e-6), punto].sort((a, b) => a.en - b.en);
		setArr({ i: orig.indexOf(punto), x0: e.clientX, y0: e.clientY, orig, puntos: orig, movido: false, nuevo: true });
	}
	function mover(e: React.PointerEvent<SVGElement>) {
		e.stopPropagation();
		const arr = arrRef.current;
		if (!arr) return;
		const dx = e.clientX - arr.x0;
		const dy = e.clientY - arr.y0;
		if (!arr.movido && Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
		const orig = arr.orig[arr.i];
		if (!orig) return;
		const antes = arr.orig[arr.i - 1]?.en ?? 0;
		const despues = arr.orig[arr.i + 1]?.en ?? trozo.duracion;
		const en = Math.min(despues, Math.max(antes, Math.round((orig.en + dx / zoom) / paso) * paso));
		// Con las filas bajas el punto va más despacio que el ratón, para afinar; en el modo «Volumen», con él
		const porPixel = activo ? VOL_PUNTO_MAX / (alto - 2 * MARGEN) : VOL_POR_PIXEL;
		const vol = redondearVol(orig.vol - dy * (e.shiftKey ? VOL_POR_PIXEL_FINO : porPixel));
		const nuevos = arr.orig.map((p, j) => (j === arr.i ? { en, vol } : p));
		setArr({ ...arr, puntos: nuevos, movido: true });
	}
	function soltar(e: React.PointerEvent<SVGElement>) {
		e.stopPropagation();
		const a = arrRef.current;
		setArr(null);
		if (!a || (!a.movido && !a.nuevo)) return;
		const p = a.puntos[a.i];
		// Un punto recién puesto se queda aunque esté al 100 %: es donde se agarra la línea
		guardarPuntos(trozo.id, a.puntos, `Volumen ${p ? Math.round(p.vol * 100) : 100} %`, activo);
	}
	function quitar(e: React.MouseEvent, i: number) {
		e.preventDefault();
		e.stopPropagation();
		const quedan = (trozo.puntos ?? []).filter((_, j) => j !== i);
		guardarPuntos(trozo.id, quedan, "Quitar punto de volumen");
	}

	const elegidoAhora = arr ? arr.puntos[arr.i] : null;
	return (
		<svg
			className={css.lineaVolumen}
			data-elegido={editable || undefined}
			data-activo={activo || undefined}
			width={ancho}
			height={alto}
			aria-hidden="true"
		>
			{activo && (
				<rect
					className={css.zonaVolumen}
					width={ancho}
					height={alto}
					data-ayuda="Volumen: haz clic para poner un punto aquí y arrástralo. Arriba suena más fuerte y abajo más flojo"
					onPointerDown={poner}
					onPointerMove={mover}
					onPointerUp={soltar}
					onPointerCancel={soltar}
				/>
			)}
			<path d={camino} className={css.lineaVolumenTrazo} data-plano={plano || undefined} />
			{editable &&
				puntos.map((p, i) => (
					<circle
						key={i}
						cx={x(p.en)}
						cy={y(p.vol)}
						r={activo ? 5.5 : 4.5}
						className={css.puntoVolumen}
						data-arrastrando={arr?.i === i || undefined}
						data-ayuda={`${Math.round(p.vol * 100)} %. Arrastra arriba o abajo para subir o bajar el volumen aquí (con Mayúsculas, más fino), o a los lados para moverlo. Clic derecho para quitarlo`}
						onPointerDown={(e) => empezar(e, i)}
						onPointerMove={mover}
						onPointerUp={soltar}
						onPointerCancel={soltar}
						onDoubleClick={(e) => quitar(e, i)}
						onContextMenu={(e) => quitar(e, i)}
					/>
				))}
			{elegidoAhora && (
				<text
					x={Math.min(ancho - 30, Math.max(4, x(elegidoAhora.en) + 7))}
					y={Math.max(11, y(elegidoAhora.vol) - 5)}
					className={css.valorVolumen}
				>
					{Math.round(elegidoAhora.vol * 100)} %
				</text>
			)}
		</svg>
	);
}
