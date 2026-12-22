// Tonos en español, rueda Camelot y la sugerencia de «afinar» (subir o bajar semitonos).

export const NOTAS = ["Do", "Do♯", "Re", "Mi♭", "Mi", "Fa", "Fa♯", "Sol", "La♭", "La", "Si♭", "Si"] as const;

const CAMELOT_MAYOR = [8, 3, 10, 5, 12, 7, 2, 9, 4, 11, 6, 1]; // por tónica (0 = Do)
const CAMELOT_MENOR = [5, 12, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10];

export interface Clave {
	tonica: number; // 0..11
	menor: boolean;
}

export function camelot(c: Clave): string {
	const n = (c.menor ? CAMELOT_MENOR : CAMELOT_MAYOR)[((c.tonica % 12) + 12) % 12]!;
	return `${n}${c.menor ? "A" : "B"}`;
}

export function nombre(c: Clave): string {
	return `${NOTAS[((c.tonica % 12) + 12) % 12]} ${c.menor ? "menor" : "mayor"}`;
}

export function transponer(c: Clave, semitonos: number): Clave {
	return { tonica: (((c.tonica + semitonos) % 12) + 12) % 12, menor: c.menor };
}

export type Encaje = "igual" | "relativo" | "vecino";

/** Si dos tonos suenan bien juntos según la rueda Camelot. */
export function encaje(a: Clave, b: Clave): Encaje | null {
	const ca = camelot(a);
	const cb = camelot(b);
	const na = Number.parseInt(ca, 10);
	const nb = Number.parseInt(cb, 10);
	const la = ca.at(-1);
	const lb = cb.at(-1);
	if (na === nb && la === lb) return "igual";
	if (na === nb) return "relativo";
	const d = Math.abs(na - nb);
	if (la === lb && (d === 1 || d === 11)) return "vecino";
	return null;
}

const COSTE: Record<Encaje, number> = { igual: 0, relativo: 0.4, vecino: 1 };

/** Cuántos semitonos mover `otro` para que encaje con `base`. Prefiere moverlo poco. */
export function mejorAfinado(base: Clave, otro: Clave): { semitonos: number; encaje: Encaje } | null {
	let mejor: { semitonos: number; encaje: Encaje; coste: number } | null = null;
	for (let s = -5; s <= 6; s++) {
		const e = encaje(base, transponer(otro, s));
		if (!e) continue;
		const coste = COSTE[e] + Math.abs(s) * 0.8;
		if (!mejor || coste < mejor.coste) mejor = { semitonos: s, encaje: e, coste };
	}
	return mejor ? { semitonos: mejor.semitonos, encaje: mejor.encaje } : null;
}

/** «8A» → La menor */
export function claveDeCamelot(c: string | null | undefined): Clave | null {
	const m = c?.match(/^(\d{1,2})([AB])$/);
	if (!m) return null;
	const n = Number(m[1]);
	const menor = m[2] === "A";
	const tonica = (menor ? CAMELOT_MENOR : CAMELOT_MAYOR).indexOf(n);
	return tonica >= 0 ? { tonica, menor } : null;
}
