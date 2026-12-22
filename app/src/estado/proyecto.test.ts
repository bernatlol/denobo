import { describe, expect, it, vi } from "vitest";

vi.mock("../api/cliente", () => ({ api: { guardarProyecto: vi.fn(async () => ({ ok: true })) } }));
vi.stubGlobal("history", { replaceState: () => {} });
vi.stubGlobal("location", { hash: "" });

const { guardarYa, useProyecto } = await import("./proyecto");
const { api } = await import("../api/cliente");
const { proyectoNuevo } = await import("../proyecto/modelo");

describe("deshacer y rehacer", () => {
	it("cada cambio es un paso con nombre", () => {
		useProyecto.setState({
			id: null,
			proyecto: proyectoNuevo({ id: "a", nombre: "A", tempo: 100, compases: 8 }),
			historia: [],
			futuro: [],
		});
		const s = useProyecto.getState();
		s.cambiar("Cambiar tempo a 98", (p) => {
			p.tempo = 98;
		});
		s.cambiar("Silenciar voz", (p) => {
			p.pistas[0]!.silenciada = true;
		});
		expect(useProyecto.getState().historia.map((h) => h.nombre)).toEqual(["Cambiar tempo a 98", "Silenciar voz"]);
		useProyecto.getState().deshacer();
		expect(useProyecto.getState().proyecto!.pistas[0]!.silenciada).toBe(false);
		useProyecto.getState().deshacer();
		expect(useProyecto.getState().proyecto!.tempo).toBe(100);
		useProyecto.getState().rehacer();
		expect(useProyecto.getState().proyecto!.tempo).toBe(98);
	});
	it("los cambios del mismo grupo se juntan en un paso", () => {
		useProyecto.setState({
			proyecto: proyectoNuevo({ id: "a", nombre: "A", tempo: 100, compases: 8 }),
			historia: [],
			futuro: [],
		});
		for (const v of [0.9, 0.8, 0.7]) {
			useProyecto.getState().cambiar(
				"Volumen",
				(p) => {
					p.pistas[0]!.volumen = v;
				},
				"vol-p0",
			);
		}
		const { historia } = useProyecto.getState();
		expect(historia).toHaveLength(1);
		expect(historia[0]!.antes.pistas[0]!.volumen).toBe(1);
		expect(historia[0]!.despues.pistas[0]!.volumen).toBe(0.7);
	});
	it("volver a un paso de la historia", () => {
		useProyecto.setState({
			proyecto: proyectoNuevo({ id: "a", nombre: "A", tempo: 100, compases: 8 }),
			historia: [],
			futuro: [],
		});
		for (const t of [101, 102, 103])
			useProyecto.getState().cambiar(`Tempo ${t}`, (p) => {
				p.tempo = t;
			});
		useProyecto.getState().irAPaso(0);
		expect(useProyecto.getState().proyecto!.tempo).toBe(101);
		expect(useProyecto.getState().futuro).toHaveLength(2);
	});
});

describe("guardarYa", () => {
	const abrir = (id: string) =>
		useProyecto.setState({
			id,
			proyecto: proyectoNuevo({ id, nombre: id, tempo: 100, compases: 8 }),
			historia: [],
			futuro: [],
		});
	const tempo = (t: number) =>
		useProyecto.getState().cambiar(`Cambiar tempo a ${t}`, (p) => {
			p.tempo = t;
		});

	it("al cerrar guarda el último cambio sin esperar, y una sola vez", async () => {
		vi.mocked(api.guardarProyecto).mockClear();
		abrir("a");
		tempo(90);
		tempo(91);
		await guardarYa();
		await guardarYa();
		expect(api.guardarProyecto).toHaveBeenCalledTimes(1);
		expect(vi.mocked(api.guardarProyecto).mock.calls[0]).toMatchObject(["a", { tempo: 91 }]);
	});
	it("al pasar a otro mashup no se pierde lo último del anterior", async () => {
		vi.mocked(api.guardarProyecto).mockClear();
		abrir("a");
		tempo(80);
		abrir("b");
		expect(vi.mocked(api.guardarProyecto).mock.calls[0]).toMatchObject(["a", { tempo: 80 }]);
	});
});
