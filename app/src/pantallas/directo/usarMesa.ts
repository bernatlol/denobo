import { useEffect, useReducer } from "react";
import { laMesa, type Mesa } from "../../audio/mesa";

/** La mesa del Directo; repinta cuando cambia algo. */
export function useMesa(): Mesa {
	const [, repintar] = useReducer((x: number) => x + 1, 0);
	useEffect(() => laMesa().escuchar(repintar), []);
	return laMesa();
}
