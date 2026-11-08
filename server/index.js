import express from "express";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createApp } from "./app.js";

const app = createApp();
const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const staticPath = path.join(projectRoot, "dist");
if (existsSync(path.join(staticPath, "index.html"))) {
  app.use(express.static(staticPath, { index: false, maxAge: "1h" }));
  app.get("/{*path}", (req, res) =>
    res.sendFile(path.join(staticPath, "index.html")),
  );
} else {
  app.get("/", (req, res) =>
    res
      .type("text/plain")
      .send("API SateliteEase pronta. Use npm run dev para abrir o painel."),
  );
}
const port = Number(process.env.API_PORT || process.env.PORT || 8787);
const host = process.env.HOST || "127.0.0.1";
const server = app.listen(port, host, () =>
  console.log(`SateliteEase API: http://${host}:${port}`),
);
server.on("error", (error) => {
  console.error(`Não foi possível iniciar a API: ${error.message}`);
  process.exitCode = 1;
});
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => server.close(() => process.exit(0)));
