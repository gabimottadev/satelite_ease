# Referências, dados e imagens

O projeto usa a organização visual de [God’s Eye View, de Bilawal Sidhu](https://github.com/bilawalsidhu/gods-eye-view) como referência para o globo e as camadas de sinais. A implementação integra o painel React existente; não foram importados o código, os modelos 3D ou os conjuntos de dados empacotados naquele repositório. O código da referência tem licença MIT, e seus dados e imagens mantêm licenças próprias.

## Textura do globo

`public/earth-blue-marble.png` foi baixado sem edição do [NASA/Goddard Space Flight Center Scientific Visualization Studio, item 2915](https://svs.gsfc.nasa.gov/2915/).

- Arquivo original: [bluemarble-2048.png](https://svs.gsfc.nasa.gov/vis/a000000/a002900/a002915/bluemarble-2048.png), 2048 × 1024.
- Crédito: NASA/Goddard Space Flight Center Scientific Visualization Studio; Blue Marble / Reto Stockli (NASA/GSFC) e NASA Earth Observatory, conforme a página do produto.
- A imagem é um mosaico histórico para visualização, publicado em 2004, com observações de diferentes períodos. Não representa uma imagem atual da Terra.
- O globo usa iluminação ilustrativa e amplia os ícones para torná-los visíveis. A distância orbital usa a razão entre altitude e raio médio terrestre de 6.371 km.
- Condições: [diretrizes de uso de imagens da NASA](https://www.nasa.gov/nasa-brand-center/images-and-media/). Não há endosso da NASA a este projeto.

## Fontes de sinais

| Provedor                | Uso e condições                                                                                                                                                                                                                                                                     |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CelesTrak / Space-Track | Elementos orbitais OMM; posição calculada por SGP4. Atribuição à fonte e [política de consulta](https://celestrak.org/NORAD/documentation/gp-data-formats.php): cache persistente de duas horas, sem repetir uma consulta bem-sucedida antes disso.                                 |
| ADSB.lol                | Posições regionais públicas de aeronaves, sob [ODbL 1.0](https://www.adsb.lol/docs/open-data/api). Preservar atribuição e condições da base de dados ao redistribuir exportações. A API tem limites dinâmicos e cobertura variável.                                                 |
| Transport for London    | Catálogo JamCam, imagens e clipes publicados pela TfL; ocorrências viárias ativas. Atribuição Transport for London, conforme os [termos do serviço de dados](https://tfl.gov.uk/corporate/terms-and-conditions/transport-data-service). As mídias não são arquivadas pelo servidor. |
| NYC DOT / NYC Open Data | [DOT Traffic Speeds, i4gi-tjb9](https://data.cityofnewyork.us/d/i4gi-tjb9). Valores e geometrias normalizados; datas convertidas de Nova York para UTC. Unidades de velocidade não confirmadas são preservadas como desconhecidas, sem conversão.                                   |

Aviso sobre os dados NYC DOT, em tradução adaptada: as informações foram originalmente compiladas pelo Departamento de Transporte de Nova York para finalidades governamentais e podem ter sido modificadas por terceiros, inclusive pela normalização deste painel. O NYC DOT e a cidade de Nova York não asseguram exatidão, utilidade ou adequação desses dados e não assumem responsabilidade por erros ou omissões. O usuário deve observar a sinalização publicada. Consulte o [aviso e os termos oficiais](https://www.nyc.gov/html/dot/html/about/datafeeds.shtml#disclaimer).

As fontes ambientais, de mapas e do IBGE estão relacionadas no README e no catálogo de fontes do painel. Acesso público a uma API não transfere direitos sobre seus dados ou imagens.

## Bibliotecas

Three.js e satellite.js usam licença MIT; React, Leaflet, Lucide, Express e demais dependências conservam suas próprias licenças, incluídas nos pacotes instalados. As licenças das bibliotecas não substituem as condições dos provedores de dados.

## OffSeq Mirage e o catálogo brasileiro

As observações de honeypots e os agregados públicos Mirage são fornecidos pela **OffSeq Cybersecurity**, sob **CC BY 4.0**. A aplicação normaliza a resposta, limita as janelas a sete dias, preserva máscaras de rede `/16` e omite payloads e identidades de sensores. As coordenadas eventualmente publicadas pela fonte representam centroides de países. A consulta do painel não equivale a uma medição completa da internet. [API e licença](https://mirage.offseq.com/developers) · [Metodologia](https://mirage.offseq.com/methodology).

O catálogo **Brazil Cameras** contém links e evidências de publicação institucional. Prefeitura de Praia Grande, CET São Paulo, Prefeitura de Rio Negro, Prefeitura de Paraguaçu Paulista, Prefeitura de Jahu, Prefeitura de Rio Branco, DER-SP, Concer, Sinfra-MT, Macuco Yucumã e seus provedores mantêm os direitos e as condições sobre as imagens. A inclusão de um portal neste catálogo não concede autorização para incorporar, copiar ou redistribuir suas mídias. A verificação documental foi realizada em 15/11/2026; a disponibilidade dos frames não foi validada. A relação exata e os avisos estão em [BRAZIL_CAMERAS.md](BRAZIL_CAMERAS.md).

Os players de Sinfra-MT e Macuco Yucumã foram vinculados a partir das páginas públicas dos próprios operadores. O carregamento é opcional, sem proxy ou arquivamento de vídeo; o player YouTube usa o mesmo identificador publicado pelo operador, em `youtube-nocookie.com`. A publicação do player não constitui confirmação de que o vídeo está disponível ou ao vivo. Fontes: [Sinfra-MT](https://www.sinfra.mt.gov.br/portao-do-inferno), [câmera pública do Portão do Inferno](https://obrasaovivo.sinfra.mt.gov.br/portao1.html), [Macuco Yucumã](https://macucoyucuma.com.br/cameras-ao-vivo/) e [SEMA-RS](https://www.sema.rs.gov.br/parque-estadual-do-turvo).
