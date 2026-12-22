import { describe, expect, it } from "vitest";
import { AJUSTES_POR_DEFECTO, ponerAlDia } from "./ajustes";

describe("ajustes guardados", () => {
	it("el enlace viejo de los vídeos pasa al de la web del estudio", () => {
		expect(ponerAlDia({ enlaceVideo: "bernat.lol" }).enlaceVideo).toBe("denobo.bernat.lol");
		expect(AJUSTES_POR_DEFECTO.enlaceVideo).toBe("denobo.bernat.lol");
	});

	it("respeta un enlace propio o vacío", () => {
		expect(ponerAlDia({ enlaceVideo: "mi-web.com" }).enlaceVideo).toBe("mi-web.com");
		expect(ponerAlDia({ enlaceVideo: "" }).enlaceVideo).toBe("");
	});

	it("quita lo que ya no existe", () => {
		expect(ponerAlDia({ tema: "ebano", viejo: 1 })).toEqual({ tema: "ebano" });
	});

	it("el tema Denobo viene puesto y se guardan el tema y el interruptor de menos animación", () => {
		expect(ponerAlDia({ tema: "denobo", animacion: "menos" })).toEqual({ tema: "denobo", animacion: "menos" });
		expect(AJUSTES_POR_DEFECTO.tema).toBe("denobo");
		expect(AJUSTES_POR_DEFECTO.animacion).toBe("normal");
	});

	it("guarda cómo se mueve el logo", () => {
		expect(ponerAlDia({ logoAnimacion: "disco" })).toEqual({ logoAnimacion: "disco" });
		expect(AJUSTES_POR_DEFECTO.logoAnimacion).toBe("ondas");
	});

	it("quien tenía la animación «pantallita», que ya no existe, pasa a las ondas", () => {
		expect(ponerAlDia({ logoAnimacion: "pantalla" })).toEqual({ logoAnimacion: "ondas" });
	});
});
