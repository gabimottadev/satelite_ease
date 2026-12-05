# Global Visual Intelligence Platform · SateliteEase

[English documentation](README.en.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

Central geoespacial em português para explorar dados públicos de ambiente, cidades e infraestrutura. React + TypeScript no painel, Leaflet no mapa e uma API Node/Express com validação, cache e tratamento de indisponibilidade. Não exige cadastro nem chaves de API.

## Executar

Requisito: **Node.js 22.12 ou superior**, npm e conexão com a internet.

```bash
npm install
npm run dev
```

Abra **http://127.0.0.1:5173**. A API atende em **http://127.0.0.1:8787**; o Vite encaminha as chamadas `/api` para ela. `Ctrl+C` encerra os dois processos.

Para executar a versão compilada:

```bash
npm run build
npm start
```

Abra **http://127.0.0.1:8787**. Nesse modo, o mesmo servidor entrega o painel e a API.

O endereço padrão é local, `127.0.0.1`. As variáveis opcionais estão em `.env.example`; `npm start` e `npm run dev` carregam `.env` automaticamente quando o arquivo existe. Para utilizá-lo:

```bash
cp .env.example .env
npm start
```

`HOST` e `PORT` configuram o servidor; `API_PORT`, quando definido, tem prioridade sobre `PORT`. No desenvolvimento, preserve a porta 8787 ou ajuste também o proxy em `vite.config.ts`.

## Brasil + Internacional

A plataforma abre em **Global Intelligence** e mantém **Brazil Cameras** como um segundo espaço principal. Os módulos anteriores de mapa, satélites, aviões, eventos naturais, infraestrutura e IBGE continuam disponíveis no menu.

**Global Intelligence** conecta o pipeline público do OffSeq Mirage a observações de honeypots, resumos de severidade e rankings por país. A interface mantém essas observações separadas dos eventos naturais USGS/NASA. As consultas anônimas usam janelas de um, três ou sete dias, sem chaves ou cookies. Eventos recentes são uma amostra, e o ranking de países é publicado pela fonte; não é inferido a partir dessa amostra. Redes IPv4 permanecem mascaradas em `/16`, sensores e payloads não são disponibilizados. Dados ausentes são mostrados como desconhecidos; falhas e atrasos do provedor permanecem identificados. [Documentação Mirage](https://mirage.offseq.com/developers).

**Brazil Cameras** reúne inicialmente **11 registros públicos em AC, MT, PR, RJ, RS e SP**, com filtros por UF, município, categoria e texto, favoritos locais e exportação JSON/GeoJSON. As categorias são municipais, trânsito, rodovias e turismo. Cada registro informa o operador, a página oficial, a evidência institucional, a data de verificação e eventuais avisos conhecidos.

O catálogo distingue **9 portais/provedores** de **2 vistas com player publicado pelo operador**: Portão do Inferno, pela Sinfra-MT, e Salto do Yucumã, pelo operador Macuco Yucumã. Esses players só são carregados após selecionar a fonte e clicar em **Carregar player público**. O YouTube usa domínio de privacidade aprimorada, sem parâmetro de reprodução automática. A reprodução atual e as restrições de enquadramento dos operadores não foram confirmadas; o link oficial permanece disponível como alternativa. Os demais portais abrem na fonte. O painel não presume disponibilidade ao vivo e não transforma a data de consulta em horário de captura. Alguns portais estavam com aviso de manutenção ou indisponibilidade na verificação de 15/11/2026.

O mapa marca somente centros aproximados de cobertura que estão explicitamente identificados como tal. Fontes sem coordenadas verificadas continuam na lista. O GeoJSON preserva `geometryRole: coverage-center` e `representsIndividualCamera: false` para evitar que um portal seja interpretado como uma câmera posicionada naquele ponto. As duas novas vistas individuais ficam na lista; não foram atribuídas coordenadas de câmera sem verificação.

A relação de fontes e as instruções para ampliar o catálogo estão em [BRAZIL_CAMERAS.md](BRAZIL_CAMERAS.md). O catálogo não promete cobertura nacional completa.

## Globo e sinais ao vivo

No menu lateral, abra **Globo e sinais ao vivo**. A nova central reúne quatro abas:

| Aba              | O que funciona                                                                                                          | Cobertura e atualização                                                                                                                                          |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Satélites        | Globo 3D, mapa 2D, estações espaciais, meteorológicos, GPS e catálogo visível; seleção, altitude e trajetória projetada | Elementos CelesTrak OMM; posições calculadas por SGP4 a cada segundo. Download do catálogo a cada duas horas, com cache persistente. Até 300 objetos por grupo.  |
| Aviões           | Posição ADS-B, indicativo, rumo, velocidade e referência da altitude; consulta por cidade, coordenada ou ponto no mapa  | ADSB.lol, raio de 75 a 250 km na interface, consulta a cada 15 segundos. Posições com mais de dois minutos são ocultadas. Cobertura depende dos receptores.      |
| Câmeras públicas | Mapa e lista da rede JamCam; imagem após seleção e vídeo com reprodução manual                                          | Londres, Transport for London. Catálogo a cada cinco minutos; consulta do quadro selecionado a cada 30 segundos. A API não informa a data de produção do quadro. |
| Trânsito         | Ocorrências ativas, severidade, descrição e datas da TfL; opção de sensores NYC DOT                                     | Londres por padrão, consulta a cada minuto. Nova York descarta leituras acima de 30 minutos e preserva unidades desconhecidas sem conversão.                     |

A central oferece filtro, seleção pelo mapa ou lista e exportação GeoJSON com fonte, horário, referências de altitude e coordenadas. O eixo vertical do GeoJSON usa metros; a interface apresenta altitude em quilômetros. Satélites usam altitude geodética calculada; aeronaves indicam referência barométrica, geométrica ou em solo, conforme a fonte.

No globo, arraste para girar e use a roda para ampliar. O controle de trajetórias exibe o objeto selecionado ou até três trajetórias quando nenhum foi selecionado. A opção **Mapa 2D** funciona também sem WebGL. O mosaico NASA do globo é servido localmente para evitar dependência de CORS; a iluminação e os ícones são ilustrativos. Os satélites são modelos calculados, sem câmera embarcada ou transmissão de imagens.

A atualização automática pode ser pausada. A pausa interrompe as consultas periódicas; o relógio e o cálculo orbital local continuam avançando. Dados ausentes e consultas indisponíveis são identificados, e registros fictícios não são usados como substitutos.

A implementação foi inspirada na apresentação do [God’s Eye View](https://github.com/bilawalsidhu/gods-eye-view), preservando o projeto desta pasta. As condições dos provedores e os créditos da imagem NASA estão em [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## O que explorar

- **Mapa:** navegação global, busca de cidades, seleção de coordenadas, camadas e detalhes dos registros. Bases OpenStreetMap e NASA Blue Marble.
- **Ambiente:** terremotos das últimas 24 horas, eventos naturais em aberto, previsão meteorológica e estimativas de qualidade do ar no local selecionado.
- **ISS no painel ambiental:** posição estimada da Estação Espacial Internacional, altitude e velocidade. A posição exibida vem de uma API; não é uma câmera nem imagem transmitida pela ISS.
- **Infraestrutura:** hospitais, clínicas, escolas, universidades, bombeiros, segurança pública, bibliotecas e prefeituras cadastrados no OpenStreetMap. Consultas de até **10 km**, com até **150 resultados**; a cobertura depende do mapeamento disponível. O resultado é uma amostra da área, ordenada por distância dentro dessa amostra; não garante os 150 equipamentos mais próximos.
- **Brasil:** estados e municípios oficiais do IBGE, filtro por nome, localização no mapa e exportação da consulta.
- **Organização:** favoritos armazenados neste navegador e exportação dos pontos carregados em GeoJSON ou CSV, com identificação das fontes e da consulta. A exportação representa um retrato dos dados carregados.

## Atualização e disponibilidade

O painel consulta periodicamente as APIs: a ISS é atualizada a cada 30 segundos e terremotos a cada minuto e eventos naturais a cada 5 minutos. Cada provedor tem sua própria frequência de publicação. Atualizar o painel não significa que a fonte tenha publicado uma nova observação.

O servidor reutiliza respostas em cache para reduzir chamadas. As respostas incluem fonte, horário da consulta e indicação de cache; quando uma fonte falha, um resultado anterior pode ser apresentado com indicação de desatualização. Sem resultado anterior válido, o painel informa o erro e permite tentar novamente. Dados não são substituídos por registros inventados.

O **Blue Marble é um mosaico estático de referência de 2004**, com resolução limitada; não mostra acontecimentos atuais. O clima e a qualidade do ar são estimativas de modelos, e eventos USGS/EONET podem ser revisados. O catálogo EONET não representa todos os eventos existentes nem um sistema oficial de alertas.

## Fontes e condições de uso

| Fonte                    | Dados                                  | Documentação                                                                                                                   |
| ------------------------ | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| USGS                     | Terremotos nas últimas 24 horas        | [GeoJSON feeds](https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php)                                                 |
| NASA EONET               | Catálogo de eventos naturais em aberto | [API v3](https://eonet.gsfc.nasa.gov/docs/v3)                                                                                  |
| Where the ISS at?        | Posição estimada da ISS                | [API pública](https://wheretheiss.at/w/developer)                                                                              |
| Open-Meteo / GeoNames    | Clima e busca de localidades           | [Clima](https://open-meteo.com/en/docs) · [Geocodificação](https://open-meteo.com/en/docs/geocoding-api)                       |
| Open-Meteo / CAMS        | Qualidade do ar, índice US AQI         | [Air Quality API](https://open-meteo.com/en/docs/air-quality-api)                                                              |
| OpenStreetMap / Overpass | Mapa e equipamentos de infraestrutura  | [Atribuição e licença](https://www.openstreetmap.org/copyright) · [Overpass](https://wiki.openstreetmap.org/wiki/Overpass_API) |
| IBGE                     | Estados e municípios                   | [API de Localidades](https://servicodados.ibge.gov.br/api/docs/localidades)                                                    |
| NASA GIBS                | Mosaico Blue Marble                    | [Uso em mapas](https://nasa-gibs.github.io/gibs-api-docs/map-library-usage/)                                                   |

Acesso público não elimina as condições de uso de cada serviço. A API gratuita Open-Meteo é para **uso não comercial**, com dados sob CC BY 4.0 e limites de menos de 10.000 chamadas/dia, 5.000/hora e 600/minuto; consulte os [termos atuais](https://open-meteo.com/en/terms) antes de outro tipo de utilização. Preserve também as atribuições a GeoNames, CAMS e demais fontes.

O mapa carrega apenas os blocos necessários à visualização. Não faça pré-carregamento em massa ou download de mapas para uso offline pelos servidores públicos do OpenStreetMap; veja a [política de tiles](https://operations.osmfoundation.org/policies/tiles/). Os serviços externos podem limitar requisições ou ficar indisponíveis. Na validação inicial, o Overpass apresentou timeout; o IBGE e as demais APIs responderam. A interface mantém essa falha explícita e permite repetir a consulta.

## Verificar e desenvolver

```bash
npm test
npm run build
```

Os testes do servidor usam respostas controladas para verificar validação, normalização, cache e falhas de fontes. Os testes React em memória cobrem busca de cidades, validade da posição orbital, valores ausentes, camadas e exportação. O build verifica os tipos TypeScript e gera o painel em `dist/`, separando o globo 3D em um módulo carregado sob demanda.

Para executar cada parte separadamente, use `npm run test:api` ou `npm run test:ui`.

## API local

Todas as rotas ficam sob `/api`. Uma resposta bem-sucedida tem o formato `{ data, meta }`; `meta` identifica a fonte, a consulta e o uso de cache. Falhas retornam `{ error: { code, message } }` com status HTTP apropriado.

| Rota                                                        | Consulta                                                         |
| ----------------------------------------------------------- | ---------------------------------------------------------------- |
| `GET /api/health`                                           | Estado do servidor local                                         |
| `GET /api/intelligence/health`                              | Saúde e atualidade do pipeline público Mirage                    |
| `GET /api/intelligence/summary?days=1`                      | Resumo anônimo, janela de 1 a 7 dias                             |
| `GET /api/intelligence/recent?days=1&limit=40&country=BR`   | Amostra pública redigida; limite local até 100                   |
| `GET /api/intelligence/countries?days=1`                    | Ranking publicado dos até 100 países da fonte                    |
| `GET /api/brazil/cameras?uf=SP&category=tourism`            | Catálogo brasileiro; filtros `uf`, `city`, `category`, `q`       |
| `GET /api/brazil/cameras/sources`                           | Catálogo completo, evidências e metadados de verificação         |
| `GET /api/sources`                                          | Fontes, condições de acesso e estado das consultas               |
| `GET /api/earthquakes`                                      | Terremotos nas últimas 24 horas                                  |
| `GET /api/events`                                           | Até 60 eventos EONET em aberto                                   |
| `GET /api/satellites?group=stations`                        | Catálogo OMM; grupos `stations`, `weather`, `gps-ops` e `visual` |
| `GET /api/aircraft?lat=51.5074&lon=-0.1278&radius=150`      | Aeronaves recentes em uma região; raio em km                     |
| `GET /api/cameras?region=london`                            | Catálogo de câmeras públicas TfL, até 1.000 registros            |
| `GET /api/traffic?region=london`                            | Ocorrências viárias ativas TfL                                   |
| `GET /api/traffic?region=nyc`                               | Sensores NYC DOT, com leituras de até 30 minutos                 |
| `GET /api/iss`                                              | Posição orbital estimada e horário da fonte                      |
| `GET /api/weather?lat=-12.97&lon=-38.50`                    | Condições atuais e previsão de sete dias                         |
| `GET /api/air-quality?lat=-12.97&lon=-38.50`                | Índice US AQI e poluentes modelados                              |
| `GET /api/geocode?q=Salvador`                               | Até oito localidades correspondentes                             |
| `GET /api/infrastructure?lat=-12.97&lon=-38.50&radius=3500` | Amostra de equipamentos OSM em um raio, em metros                |
| `GET /api/brazil/states`                                    | Unidades da federação e regiões                                  |
| `GET /api/brazil/municipalities?state=BA`                   | Municípios de uma UF                                             |

Os limites de cache são aplicados pelo servidor mesmo quando o usuário solicita uma atualização manual. A posição da ISS é ocultada quando o horário da fonte ultrapassa dois minutos. Caches ambientais e de mobilidade são descartados ao reiniciar o processo. O catálogo orbital permanece em `.cache/satellites`, ignorado pelo Git, para respeitar os limites do CelesTrak mesmo entre reinícios.

```text
src/                 Painel React, componentes e acesso à API
src/components/      Mapa, painéis e diálogos
server/              API, adaptadores das fontes, cache e testes
public/              Arquivos estáticos
dist/                Saída gerada por npm run build
.env.example         Configuração local opcional
```

As consultas externas ficam concentradas no servidor, com destinos fixos, parâmetros limitados e timeouts. Os favoritos permanecem no armazenamento local do navegador; não há sincronização entre dispositivos.

A inspeção visual automatizada não pôde ser concluída neste ambiente porque o acesso ao navegador estava indisponível. Build, tipos, testes do servidor e consultas HTTP foram verificados.

## Conferir as fontes reais

`npm run check:live` consulta as fontes novas, imprime contagens e metadados e pode consumir a cota dos provedores. Para uma fonte específica:

```bash
node scripts/check-live.mjs satellites
node scripts/check-live.mjs aircraft
node scripts/check-live.mjs cameras traffic-london
node scripts/check-live.mjs traffic
node scripts/check-live.mjs mirage
node scripts/check-live.mjs brazil-cameras
```

O verificador usa o cache orbital persistente. Na validação de 8 de novembro de 2026, o CelesTrak, a ADSB.lol e a TfL responderam com dados válidos. O conjunto NYC DOT estava atrasado e foi mostrado sem pontos atuais. Essa condição é informada pela aplicação; a aba de trânsito usa Londres por padrão. A inspeção visual automatizada depende do acesso ao navegador disponível na sessão.

Validação das novas fontes em 15/11/2026: os quatro endpoints públicos Mirage responderam; a verificação de saúde informou processamento ativo. O catálogo brasileiro foi validado localmente, e as evidências institucionais foram consultadas. Nenhuma verificação de reprodução de vídeo ou inspeção visual em navegador foi concluída nesta sessão.

## License / Licença

Original project code is released under the [MIT License](LICENSE). Third-party code, data, and imagery retain their respective terms; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
