/** Public source registry. API access conditions are distinct from data licenses. */
export const SOURCES = Object.freeze([
  {
    id: "mirage",
    name: "OffSeq Mirage · Inteligência pública",
    url: "https://mirage.offseq.com/developers",
    license:
      "CC BY 4.0; atribuição OffSeq Cybersecurity. API anônima com dados redigidos e até sete dias de histórico.",
    refreshSeconds: 60,
    description:
      "Observações públicas de honeypots, agregados e saúde do pipeline. Não identifica sensores, pessoas ou autoria de ataques.",
  },
  {
    id: "brazil-cameras",
    name: "Brazil Cameras · Fontes brasileiras",
    url: "/api/brazil/cameras/sources",
    license:
      "Diretório de portais públicos com evidências institucionais. Cada provedor mantém seus termos; incorporação de mídia não autorizada por este catálogo.",
    refreshSeconds: 0,
    description:
      "Portais municipais, trânsito, rodovias e turismo. Verificação das páginas não confirma transmissão ou captura atual de imagens.",
  },
  {
    id: "satellites",
    name: "CelesTrak · OMM",
    url: "https://celestrak.org/NORAD/documentation/gp-data-formats.php",
    license:
      "Elementos orbitais públicos CelesTrak/Space-Track; atribuir a fonte e respeitar a política de uma consulta por atualização.",
    refreshSeconds: 7200,
    description:
      "Elementos OMM com posição estimada por SGP4; não são telemetria direta nem imagens do satélite. Cache de duas horas, inclusive entre reinícios.",
  },
  {
    id: "aircraft",
    name: "ADSB.lol · Aeronaves",
    url: "https://www.adsb.lol/docs/open-data/api/",
    license:
      "ODbL 1.0; atribuição ADSB.lol. API pública com limites dinâmicos e cobertura dependente dos receptores.",
    refreshSeconds: 15,
    description:
      "Leituras regionais de aeronaves com no máximo dois minutos. Consulta por região, com até 250 registros.",
  },
  {
    id: "cameras",
    name: "TfL · Câmeras públicas",
    url: "https://tfl.gov.uk/corporate/terms-and-conditions/transport-data-service",
    license:
      "Transport for London, serviço público de dados; imagens e vídeos sujeitos às condições e disponibilidade da TfL.",
    refreshSeconds: 300,
    description:
      "Catálogo de câmeras públicas de trânsito em Londres; apenas imagens e vídeos publicados pela TfL.",
  },
  {
    id: "traffic-london",
    name: "TfL · Ocorrências viárias",
    url: "https://tfl.gov.uk/traffic/status/",
    license:
      "Transport for London; atribuir TfL e observar os termos de uso dos dados de transporte.",
    refreshSeconds: 60,
    description:
      "Ocorrências viárias ativas em Londres, com severidade, descrição e datas publicadas. Não representa medição de velocidade.",
  },
  {
    id: "traffic-nyc",
    name: "NYC DOT · Trânsito",
    url: "https://data.cityofnewyork.us/d/i4gi-tjb9",
    license:
      "NYC Open Data / Department of Transportation; atribuir NYC DOT e consultar as condições do portal.",
    refreshSeconds: 60,
    description:
      "Leituras de trechos de Nova York com até 30 minutos. Valores com unidade não confirmada são mantidos sem conversão; não simula veículos.",
  },
  {
    id: "earthquakes",
    name: "USGS · Terremotos",
    url: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php",
    license: "Dados públicos do USGS; atribuição à fonte.",
    refreshSeconds: 60,
    description:
      "Sismos registrados nas últimas 24 horas. Eventos podem ser revisados.",
  },
  {
    id: "events",
    name: "NASA · EONET",
    url: "https://eonet.gsfc.nasa.gov/docs/v3",
    license:
      "Dados públicos; atribuição à NASA e às fontes originais dos eventos.",
    refreshSeconds: 300,
    description:
      "Catálogo curado de eventos naturais em aberto. A última geometria disponível não representa um rastreamento contínuo.",
  },
  {
    id: "iss",
    name: "Where the ISS at?",
    url: "https://wheretheiss.at/w/developer",
    license: "API pública sem chave, sujeita aos limites e termos do provedor.",
    refreshSeconds: 10,
    description:
      "Posição estimada da Estação Espacial Internacional, em km e km/h.",
  },
  {
    id: "weather",
    name: "Open-Meteo · Clima",
    url: "https://open-meteo.com/en/docs",
    license:
      "CC BY 4.0; API gratuita para uso não comercial, sujeita aos limites do provedor.",
    refreshSeconds: 600,
    description:
      "Previsões de modelos meteorológicos. Não são medições de uma estação no ponto selecionado.",
  },
  {
    id: "air-quality",
    name: "Open-Meteo · Qualidade do ar",
    url: "https://open-meteo.com/en/docs/air-quality-api",
    license:
      "CC BY 4.0; atribuir Open-Meteo e CAMS. API gratuita para uso não comercial.",
    refreshSeconds: 1800,
    description:
      "Estimativas do Copernicus Atmosphere Monitoring Service (CAMS). Índice US AQI.",
  },
  {
    id: "geocode",
    name: "Open-Meteo · GeoNames",
    url: "https://open-meteo.com/en/docs/geocoding-api",
    license:
      "CC BY 4.0; atribuir Open-Meteo e GeoNames. API gratuita para uso não comercial.",
    refreshSeconds: 86400,
    description:
      "Busca de cidades e localidades em bases geográficas públicas.",
  },
  {
    id: "infrastructure",
    name: "OpenStreetMap · Overpass",
    url: "https://wiki.openstreetmap.org/wiki/Overpass_API",
    license: "ODbL; © OpenStreetMap contributors.",
    refreshSeconds: 900,
    description:
      "Equipamentos públicos e serviços mapeados pela comunidade. Cobertura pode ser incompleta.",
  },
  {
    id: "ibge",
    name: "IBGE · Localidades",
    url: "https://servicodados.ibge.gov.br/api/docs/localidades",
    license: "Dados públicos do IBGE; atribuir a fonte.",
    refreshSeconds: 86400,
    description:
      "Divisões administrativas oficiais de estados e municípios do Brasil.",
  },
]);

export const SOURCE_BY_ID = Object.fromEntries(
  SOURCES.map((source) => [source.id, source]),
);
