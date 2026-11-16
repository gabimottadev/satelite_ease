// Explicit, on-demand public-source check. Orbital downloads use persistent cache.
const requested = process.argv.slice(2);
const names = requested.length
  ? requested
  : ["satellites", "aircraft", "cameras", "traffic-london", "traffic"];
let failed = false;
for (const name of names) {
  const started = Date.now();
  try {
    let result;
    if (name === "satellites") {
      const { createSatelliteService } =
        await import("../server/satellites.js");
      result = await createSatelliteService().satellites({ group: "stations" });
    } else if (name === "aircraft") {
      const { createAirspaceService } = await import("../server/airspace.js");
      result = await createAirspaceService().aircraft({
        lat: "51.5074",
        lon: "-0.1278",
        radius: "150",
      });
    } else if (
      name === "cameras" ||
      name === "traffic" ||
      name === "traffic-london"
    ) {
      const { createMobilityService } = await import("../server/mobility.js");
      const service = createMobilityService();
      result = await service[name === "traffic-london" ? "traffic" : name]({
        region:
          name === "cameras" || name === "traffic-london" ? "london" : "nyc",
      });
    } else if (name === "brazil-cameras") {
      const { createBrazilCameraService } =
        await import("../server/brazil-cameras.js");
      result = createBrazilCameraService().list();
    } else if (name === "mirage") {
      const { createGlobalIntelligenceService } =
        await import("../server/global-intelligence.js");
      const service = createGlobalIntelligenceService();
      const rows = [];
      for (const dataset of ["health", "summary", "recent", "countries"]) {
        const response = await service[dataset](
          dataset === "recent"
            ? { days: "1", limit: "5", country: "BR" }
            : { days: "1" },
        );
        rows.push({
          dataset,
          records: Array.isArray(response.data)
            ? response.data.length
            : undefined,
          healthy: dataset === "health" ? response.data.ok : undefined,
          meta: response.meta,
        });
      }
      result = {
        data: rows,
        meta: { source: "OffSeq Cybersecurity · Mirage", checks: rows },
      };
    } else if (name === "traffic-metadata") {
      const url = "https://data.cityofnewyork.us/api/views/i4gi-tjb9.json";
      const response = await fetch(url, { signal: AbortSignal.timeout(16000) });
      if (!response.ok) throw new Error(`Metadata HTTP ${response.status}`);
      const metadata = await response.json();
      result = {
        data: metadata.columns
          .filter((column) =>
            ["speed", "travel_time", "data_as_of", "link_points"].includes(
              column.fieldName,
            ),
          )
          .map(({ fieldName, name, description }) => ({
            fieldName,
            name,
            description,
          })),
        meta: { name: metadata.name, description: metadata.description, url },
      };
    } else {
      throw new Error(`Unknown source: ${name}`);
    }
    console.log(
      JSON.stringify({
        source: name,
        ok: true,
        records: result.data.length,
        meta: result.meta,
        durationMs: Date.now() - started,
      }),
    );
  } catch (error) {
    failed = true;
    console.log(
      JSON.stringify({
        source: name,
        ok: false,
        error: error.message,
        durationMs: Date.now() - started,
      }),
    );
  }
}
if (failed) process.exitCode = 1;
