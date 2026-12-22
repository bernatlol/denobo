// Oído común de la interfaz: sabe si algo suena y por qué pulso va, para que el logo y otros adornos
// se muevan con la música.

interface Fuente {
	suena: () => boolean;
	pulso: () => number | null;
}
const fuentes = new Set<Fuente>();

/** Una pantalla dice cómo saber si está sonando y por qué pulso va. Devuelve la función para quitarse. */
export function registrarSonando(suena: () => boolean, pulso: () => number | null = () => null): () => void {
	const f = { suena, pulso };
	fuentes.add(f);
	return () => {
		fuentes.delete(f);
	};
}

export function algoSuena(): boolean {
	for (const f of fuentes) if (f.suena()) return true;
	return false;
}

/** Pulso de lo que suena (con decimales), o null si no suena nada o no se sabe el tempo. */
export function pulsoSonando(): number | null {
	for (const f of fuentes) if (f.suena()) return f.pulso();
	return null;
}

/** Menos movimiento: lo pide el sistema o los ajustes del estudio. */
export function pocoMovimiento(): boolean {
	return (
		document.documentElement.classList.contains("menos-animacion") ||
		matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}
