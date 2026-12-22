import { beforeEach, describe, expect, it, vi } from "vitest";
import { proyectoNuevo } from "../proyecto/modelo";

const guardados = new Map<string, unknown>();
const guardarProyecto = vi.fn(async (id: string, p: unknown) => {
	guardados.set(id, p);
	return { ok: true };
});
vi.mock("../api/cliente", () => ({
	api: { guardarProyecto, proyecto: vi.fn(async (id: string) => structuredClone(guardados.get(id))) },
	escucharEventos: () => () => {},
}));
vi.stubGlobal("history", { replaceState: () => {} });
vi.stubGlobal("location", { hash: "" });

const { useProyecto } = await import("./proyecto");
const { useNavegacion } = await import("./navegacion");
const { abrirMashup, cambiadoAMano } = await import("./mezclar");
const { api } = await import("../api/cliente");

const nuevo = (id: string) => proyectoNuevo({ id, nombre: id, tempo: 100, compases: 8 });
const plan = (huella: number) => ({
	semilla: 0,
	deseos: { voz: "repartida" as const, largo: "normal" as const, fuerza: "normal" as const },
	tempo: 100,
	tonos: {},
	abre: "a",
	bloques: [],
	huella,
});

describe("abrir un mashup", () => {
	beforeEach(() => {
		useProyecto.getState().cerrar();
		guardados.clear();
		guardados.set("uno", nuevo("a"));
		guardados.set("dos", nuevo("b"));
		vi.mocked(api.proyecto).mockClear();
	});
	it("el que ya está abierto conserva su historia y lo último", async () => {
		await abrirMashup("uno");
		useProyecto.getState().cambiar("Tempo", (p) => {
			p.tempo = 120;
		});
		useNavegacion.getState().ir("inicio");
		await abrirMashup("uno");
		expect(useProyecto.getState().proyecto!.tempo).toBe(120);
		expect(useProyecto.getState().historia).toHaveLength(1);
		expect(useNavegacion.getState().pantalla).toBe("montaje");
	});
	it("al pasar a otro y volver, no se pierde el último cambio", async () => {
		await abrirMashup("uno");
		useProyecto.getState().cambiar("Tempo", (p) => {
			p.tempo = 130;
		});
		await abrirMashup("dos");
		await abrirMashup("uno");
		expect(useProyecto.getState().proyecto!.tempo).toBe(130);
	});
	it("si no se ha podido guardar, sigue pendiente", async () => {
		await abrirMashup("uno");
		useProyecto.getState().cambiar("Tempo", (p) => {
			p.tempo = 140;
		});
		const { guardarYa } = await import("./proyecto");
		guardarProyecto.mockRejectedValueOnce(new Error("disco lleno"));
		await guardarYa();
		expect(useProyecto.getState().guardado).toBe("error");
		await guardarYa();
		expect((guardados.get("uno") as { tempo: number }).tempo).toBe(140);
	});
	it("uno de Simple retocado a mano se abre en el Montaje", async () => {
		guardados.set("uno", { ...nuevo("a"), origen: "simple", simple: plan(-1) });
		await abrirMashup("uno");
		expect(useNavegacion.getState().pantalla).toBe("montaje");
	});
	it("si lo que ha cambiado es el ritmo, no cuenta como retocado", async () => {
		guardados.set("uno", { ...nuevo("a"), origen: "simple", simple: { ...plan(-1), ritmoCambiado: true } });
		await abrirMashup("uno");
		expect(cambiadoAMano(useProyecto.getState().proyecto!)).toBe(false);
		expect(useNavegacion.getState().pantalla).toBe("simple");
	});
});
