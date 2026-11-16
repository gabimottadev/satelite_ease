# Câmeras Brasil

O módulo reúne **11 registros: 9 portais/provedores públicos e 2 câmeras com player publicado pelo operador**, verificados em **15/11/2026**, com fontes em **AC, MT, PR, RJ, RS e SP**. As categorias são municipal, trânsito, rodovias e turismo. A cobertura é parcial: não representa todas as cidades brasileiras nem todas as câmeras das instituições.

Os nove portais/provedores abrem a página pública do responsável e usam `embedPolicy: "external-only-unverified"`. Duas câmeras individuais oferecem carregamento manual de um player publicado pelo operador, com `embedPolicy: "operator-published-player"`. **Player publicado não significa reprodução ou transmissão atual confirmada.** Nenhum endereço de stream foi inferido e não há retransmissão ou download de mídia pelo servidor.

## Fontes cadastradas

| Registro                         | Cidade / UF                          | Categorias                   | Página pública e comprovação                                                                                                                                                                                                                                                                                                                                                                | Situação registrada                                                                                                                                             |
| -------------------------------- | ------------------------------------ | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Praia Grande                     | Praia Grande / SP                    | Municipal, trânsito, turismo | [Portal municipal](https://cameras.praiagrande.sp.gov.br/aovivo/) · [publicação da prefeitura](https://www2.praiagrande.sp.gov.br/noticia/ver/60851/site-da-prefeitura-de-pg-tem-mais-50-c%C3%A2meras-de-monitoramento-dispon%C3%ADveis-para-visualiza%C3%A7%C3%A3o)                                                                                                                        | Página pública verificada; reprodução das imagens não testada. Somente vistas selecionadas pela prefeitura.                                                     |
| CET São Paulo                    | São Paulo / SP                       | Trânsito, municipal          | [Câmeras CET](https://cameras.cetsp.com.br/View/Cam.aspx) · [descrição oficial](https://www.cetsp.com.br/consultas/cameras-cet.aspx)                                                                                                                                                                                                                                                        | A página consultada exibia aviso de serviço indisponível. A CET pode suspender imagens durante atendimentos.                                                    |
| Rio Negro                        | Rio Negro / PR                       | Municipal                    | [Página da prefeitura e evidência](https://rionegro.pr.gov.br/cameras/prefeitura.html)                                                                                                                                                                                                                                                                                                      | Página pública confirmada; direciona ao provedor Simcam. Transmissão atual não confirmada.                                                                      |
| Paraguaçu Paulista               | Paraguaçu Paulista / SP              | Turismo, municipal           | [Portal indicado](https://servicesecurity.com.br/aovivo/10) · [página municipal](https://www.eparaguacu.sp.gov.br/) · [publicação sobre as vistas](https://www.eparaguacu.sp.gov.br/noticia/9996/)                                                                                                                                                                                          | Vínculo institucional confirmado; destino é uma aplicação JavaScript. Reprodução não testada.                                                                   |
| Jaú                              | Jaú / SP                             | Turismo, trânsito, municipal | [CMI Jaú](https://jaucameras.com.br/) · [Secretaria de Governo](https://www.jau.sp.gov.br/secretaria-governo/videomonitoramento)                                                                                                                                                                                                                                                            | Área pública de turismo e vias identificada. Recursos escolares restritos, policiais e de leitura de placas ficam fora deste catálogo.                          |
| Rio Branco — De Olho no Trânsito | Rio Branco / AC                      | Trânsito, municipal          | [Portal](https://deolhonotransito.riobranco.ac.gov.br/) · [comunicado oficial de manutenção](https://www.riobranco.ac.gov.br/sdti/comunicado-oficial-manutencao-temporaria-da-transmissao-das-cameras-dos-portais-de-olho-na-obra-de-olho-no-transito-e-de-olho-no-rio/)                                                                                                                    | Comunicado de 09/11/2026 anunciou suspensão das imagens, com previsão de retorno em 11/11. Retomada não confirmada na verificação.                              |
| Rio Branco — De Olho no Rio      | Rio Branco / AC                      | Municipal                    | [Portal](https://deolhonorio.riobranco.ac.gov.br/) · [publicação de lançamento](https://www.riobranco.ac.gov.br/noticias/prefeitura-de-rio-branco-lanca-portal-de-monitoramento-de-olho-no-rio/) · [manutenção](https://www.riobranco.ac.gov.br/sdti/comunicado-oficial-manutencao-temporaria-da-transmissao-das-cameras-dos-portais-de-olho-na-obra-de-olho-no-transito-e-de-olho-no-rio/) | Origem municipal e acesso sem cadastro documentados; imagens e leituras atuais não confirmadas após o aviso de manutenção.                                      |
| DER-SP                           | São Paulo / SP; cobertura estadual   | Rodovias                     | [Mapa de câmeras](https://www.der.sp.gov.br/WebSite/Servicos/ServicosOnline/CamerasOnlineMapa.aspx) · [Carta de Serviços](https://www.der.sp.gov.br/WebSite/arquivos/Institucional/CARTA_DE_SERVICOS_DO_DER_v_I.pdf)                                                                                                                                                                        | Serviço documentado oficialmente; consulta direta retornou HTTP 403. Disponibilidade de imagens não confirmada.                                                 |
| Concer — BR-040                  | Duque de Caxias / RJ; corredor RJ–MG | Rodovias                     | [Mapa da concessionária e evidência](https://concer.com.br/Mapa.aspx)                                                                                                                                                                                                                                                                                                                       | Página apresenta a categoria “Câmeras ao vivo”, mas a atualização aparecia como “N/D”. Nenhum frame atual confirmado.                                           |
| Sinfra-MT — Portão do Inferno    | Chapada dos Guimarães / MT           | Rodovias, trânsito           | [Página oficial](https://www.sinfra.mt.gov.br/portao-do-inferno) · [player publicado](https://obrasaovivo.sinfra.mt.gov.br/portao1.html)                                                                                                                                                                                                                                                    | O órgão publica o link da câmera da curva. O player respondeu como “Visualização de Câmera”; imagem atual e enquadramento externo não confirmados.              |
| Macuco Yucumã — Salto do Yucumã  | Derrubadas / RS                      | Turismo                      | [Página do operador](https://macucoyucuma.com.br/cameras-ao-vivo/) · [concessionária confirmada pela SEMA-RS](https://www.sema.rs.gov.br/parque-estadual-do-turvo) · [iframe original publicado](https://www.youtube.com/embed/-Ju8wOmwhNs?si=oTNPAlUMAoea3eqh)                                                                                                                             | O operador publica um iframe YouTube. O painel usa o mesmo vídeo `-Ju8wOmwhNs` no domínio de privacidade do YouTube. Reprodução e estado atual não confirmados. |

As situações acima são observações da verificação do catálogo, não testes contínuos de disponibilidade. O acesso público a um diretório não comprova, por si só, um contrato de incorporação. Para os dois players, o catálogo registra o endereço efetivamente publicado pelo responsável e mantém uma lista estrita de URLs revisadas.

## Players sob demanda

O player Sinfra-MT mantém o endereço HTTPS publicado pelo órgão. O player Macuco usa `https://www.youtube-nocookie.com/embed/-Ju8wOmwhNs`, derivado do iframe original pela troca para o domínio de privacidade, preservando o mesmo ID do vídeo. O endereço original permanece em `operatorPublishedUrl` e nas evidências.

As conexões aos players só começam depois de o usuário selecionar a câmera e clicar para carregar. Não há autoplay. Mudar de fonte ou filtro descarrega o player. Sempre existe o link para abrir a página do responsável caso o player esteja indisponível ou não permita enquadramento externo.

A revisão confirma a publicação do player, não o conteúdo de um frame atual. Os dois registros não têm coordenadas inventadas e não devem ser anunciados como “duas câmeras funcionando ao vivo”.

## API e contagens

```text
GET /api/brazil/cameras
GET /api/brazil/cameras?uf=SP&category=traffic
GET /api/brazil/cameras?city=S%C3%A3o%20Paulo
GET /api/brazil/cameras?q=turismo
GET /api/brazil/cameras/sources
```

Os filtros podem ser combinados. `uf` aceita siglas brasileiras válidas; `city` faz comparação completa sem diferença de acentos; `q` busca texto sem diferença de acentos e aceita até 100 caracteres. `category` aceita `municipal`, `traffic`, `highway` ou `tourism`. Arrays, parâmetros desconhecidos e valores inválidos retornam HTTP 400. Uma UF válida sem fonte cadastrada retorna lista vazia; isso não significa que o estado não tenha câmeras públicas.

As respostas seguem `{ data, meta }`:

- `catalogEntryCount`: quantidade total de registros do catálogo, atualmente 11.
- `filteredEntryCount` e `count`: registros que atendem aos filtros; a unidade é `countUnit: "catalog-entries"`.
- `individualCameraCount`: atualmente 2 câmeras individuais com player publicado. `publishedPlayerCount` também é 2. Esses números não indicam players funcionando ao vivo. `filteredIndividualCameraCount` informa a quantidade de câmeras individuais nos resultados filtrados. Portais com várias vistas não são convertidos em um total presumido de câmeras.
- `sourceCheckedAt`: data da verificação manual das fontes, `2026-11-15`.
- `fetchedAt`: horário em que o servidor respondeu à consulta do catálogo. **Não é horário de captura de imagem nem confirmação de disponibilidade do portal.**
- `liveStatusChecked` e `mediaAvailabilityVerified`: `false` neste catálogo.
- `facets`: UFs, cidades e categorias cadastradas, preservadas mesmo quando há filtros.

O endpoint de fontes retorna os registros completos com seus links de comprovação. O serviço é estático e não consulta cada portal remotamente a cada requisição. O status interno `catalog` identifica essa condição; não significa que os provedores estejam online.

## Localização no mapa

Coordenadas opcionais representam somente **centros aproximados de cobertura**, com `coordinatePrecision: "coverage-center"`. Não devem ser exibidas ou exportadas como posição exata de uma câmera.

DER-SP não possui coordenada de câmera neste catálogo. “São Paulo” identifica a sede do provedor de cobertura estadual. Na Concer, “Duque de Caxias” também identifica a sede; o mapa cobre um corredor no RJ e em MG, sem posições individuais verificadas aqui.

## Manutenção do catálogo

Os registros ficam em [server/brazil-camera-catalog.json](server/brazil-camera-catalog.json). A validação e a API ficam em [server/brazil-cameras.js](server/brazil-cameras.js).

Para cadastrar uma nova fonte:

1. Confirme uma página pública do órgão responsável ou um provedor expressamente indicado por ele. Registre as páginas de comprovação em `evidenceUrls` e a data real em `verifiedOn`.
2. Copie o formato de um registro existente: `id`, `title`, `type`, `city`, `uf`, `country`, `categories`, `sourceAuthority`, `sourceUrl`, `evidenceUrls`, `verifiedOn`, `coverage`, `availability`, `access` e `embedPolicy`. Use `directory` ou `provider` quando a página não representar uma câmera individual comprovada. `camera` exige um player efetivamente publicado pelo responsável, com origem e evidência revisadas.
3. Inclua avisos de manutenção, exigência de conta e limitações de acesso na descrição de disponibilidade. Não transforme “página consultada” em “imagem disponível”.
4. Mantenha URLs HTTPS sem credenciais e adicione somente o host exato verificado à lista de origens autorizadas em `server/brazil-cameras.js`. Novas fontes de evidência fora de domínios governamentais também exigem revisão da lista correspondente. Parâmetros de consulta da API nunca adicionam novas origens.
5. Não adicione `imageUrl`, `videoUrl`, `streamUrl`, `embedUrl`, credenciais, endereços de equipamentos privados ou streams deduzidos. Para um player publicado, a única estrutura admitida é `embed: { kind, url, operatorPublished: true }`, com `embedPolicy: "operator-published-player"`, tipo `camera` e o endereço original em `operatorPublishedUrl` e nas evidências. O ID, a origem, o tipo e a URL exata devem entrar na lista `PUBLISHED_PLAYERS` após revisão. A validação rejeita URLs arbitrárias, parâmetros extras, autoplay e sinalização de publicação falsa. Acrescentar um domínio à lista de fontes não libera players desse domínio automaticamente.
6. Só acrescente coordenadas quando seu significado for conhecido e identificado como centro de cobertura. Sem coordenadas verificadas, omita os campos.
7. Atualize as datas do catálogo de forma consistente após revisar todas as fontes e execute `node --test server/brazil-cameras.test.js`.

Não há descoberta de dispositivos, varredura de rede, proxy de mídia arbitrário ou tentativa de contornar autenticação neste módulo.
