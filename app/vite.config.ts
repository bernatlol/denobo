import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Aislamiento entre orígenes (igual que el servidor), para que dev y uso diario se comporten igual.
const aislamiento = {
	"Cross-Origin-Opener-Policy": "same-origin",
	"Cross-Origin-Embedder-Policy": "require-corp",
};

// «--mode prueba»: contra un servidor de pruebas con datos copiados (5180), sin tocar los de verdad.
export default defineConfig(({ mode }) => ({
	plugins: [react()],
	server: {
		host: "127.0.0.1",
		port: 5171,
		headers: aislamiento,
		proxy: { "/api": `http://127.0.0.1:${mode === "prueba" ? 5180 : 5170}` },
	},
	preview: { headers: aislamiento },
	build: { target: "es2022", chunkSizeWarningLimit: 1200 },
	test: { environment: "node", include: ["src/**/*.test.ts"] },
}));
