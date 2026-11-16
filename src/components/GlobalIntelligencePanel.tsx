import {
  Activity,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Database,
  Earth,
  Globe2,
  LoaderCircle,
  Radio,
  RefreshCw,
  ShieldCheck,
  ShieldHalf,
} from "lucide-react";
import { memo, useState } from "react";
import { clock, download, number, relativeTime, useApi } from "../lib/api";
import type { Earthquake, NaturalEvent } from "../types";
import "./GlobalIntelligencePanel.css";

interface Summary {
  windowDays: number;
  totals: {
    events: number | null;
    distinctIps: number | null;
    kevHits: number | null;
    countries: number | null;
    honeytokens: number | null;
    kevCves: number | null;
  };
  severityBreakdown: Array<{ severity: string; hits: number }>;
}
interface Observation {
  id: string;
  observedAt: string;
  kind: string;
  severity: string;
  product?: string;
  service?: string;
  kev: boolean;
  techniques: string[];
  country?: string;
  network?: string;
  lat?: number;
  lon?: number;
  locationPrecision?: "country-centroid";
}
interface PipelineHealth {
  ok: boolean;
  degraded: boolean;
  stale: string[];
  observedAt: string | null;
  dataAgeSeconds: number | null;
  feed: { day: string | null; ageSeconds: number | null };
}
interface Country {
  country: string;
  hits: number;
}
const SEVERITIES: Record<string, { name: string; color: string }> = {
  critical: { name: "Crítica", color: "#ec8f97" },
  high: { name: "Alta", color: "#e9ab7b" },
  medium: { name: "Média", color: "#d8c789" },
  low: { name: "Baixa", color: "#8fc8aa" },
  info: { name: "Informativa", color: "#85b4ca" },
};

function GlobalIntelligencePanel({
  autoRefresh,
  onExploreWorld,
  onOpenBrazil,
}: {
  autoRefresh: boolean;
  onExploreWorld: () => void;
  onOpenBrazil: () => void;
}) {
  const [days, setDays] = useState(1);
  const [country, setCountry] = useState("");
  const summary = useApi<Summary>(
    `/api/intelligence/summary?days=${days}`,
    autoRefresh ? 300000 : 0,
  );
  const recent = useApi<Observation[]>(
    `/api/intelligence/recent?days=${days}&limit=40${country ? `&country=${country}` : ""}`,
    autoRefresh ? 60000 : 0,
  );
  const health = useApi<PipelineHealth>(
    "/api/intelligence/health",
    autoRefresh ? 60000 : 0,
  );
  const countries = useApi<Country[]>(
    `/api/intelligence/countries?days=${days}`,
    autoRefresh ? 300000 : 0,
  );
  const earthquakes = useApi<Earthquake[]>(
    "/api/earthquakes",
    autoRefresh ? 60000 : 0,
  );
  const events = useApi<NaturalEvent[]>(
    "/api/events",
    autoRefresh ? 300000 : 0,
  );
  const resources = [
    { name: "Resumo Mirage", ...summary },
    { name: "Observações públicas", ...recent },
    { name: "Saúde do pipeline", ...health },
    { name: "Países", ...countries },
  ];
  const warnings = resources.filter(
    (r) =>
      r.error ||
      r.meta?.stale ||
      r.meta?.sourceStale === true ||
      r.meta?.sourceDegraded === true,
  );
  const worldResources = [
    { name: "USGS", ...earthquakes },
    { name: "NASA EONET", ...events },
  ];
  const worldWarnings = worldResources.filter((r) => r.error || r.meta?.stale);
  const pipelineWarning = Boolean(
    health.error ||
    health.data?.degraded ||
    health.data?.ok === false ||
    health.meta?.stale ||
    health.meta?.sourceStale === true ||
    health.meta?.sourceDegraded === true,
  );
  const pipelineUnknown =
    (!health.data && !health.error) || health.meta?.sourceHealth === "unknown";
  const pending = resources.some((r) => r.loading);
  const severityTotal = (summary.data?.severityBreakdown || []).reduce(
    (total, row) => total + row.hits,
    0,
  );
  const pipelineLabel =
    health.loading && !health.data
      ? "Consultando pipeline"
      : health.error
        ? "Status não disponível"
        : health.data?.ok === false
          ? "Fonte com indisponibilidade"
          : health.data?.degraded ||
              health.meta?.sourceStale === true ||
              health.meta?.sourceDegraded === true
            ? "Pipeline com atraso"
            : health.data
              ? "Pipeline respondeu"
              : "Aguardando a fonte";
  const worldSignals = [
    ...(earthquakes.data || []).slice(0, 4).map((e) => ({
      id: e.id,
      title: e.title,
      date: e.time,
      source: "USGS",
      category: `Magnitude ${number(e.magnitude, 1)}`,
      url: e.url,
    })),
    ...(events.data || []).slice(0, 4).map((e) => ({
      id: e.id,
      title: e.title,
      date: e.date,
      source: "NASA EONET",
      category: e.categories.join(", "),
      url: e.url,
    })),
  ]
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .slice(0, 6);
  function refresh() {
    resources.forEach((r) => r.refresh());
    earthquakes.refresh();
    events.refresh();
  }
  function exportData() {
    download(
      `global-intelligence-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          windowDays: days,
          country: country || null,
          summary: summary.data,
          observations: recent.data,
          countries: countries.data,
          provenance: resources.map((r) => ({ dataset: r.name, ...r.meta })),
          privacy:
            "Observações públicas redigidas; coordenadas, quando fornecidas, têm precisão de país.",
        },
        null,
        2,
      ),
    );
  }
  return (
    <section className="global-intelligence" aria-label="Global Intelligence">
      <div className="global-intro-grid">
        <div className="global-lead panel">
          <div className="global-lead-grid" aria-hidden="true" />
          <span className="eyebrow">
            <Radio size={12} />
            GLOBAL INTELLIGENCE
          </span>
          <h2>
            O mundo em sinais.
            <br />
            <span>Contexto antes de conclusões.</span>
          </h2>
          <p>
            Observações públicas de honeypots, eventos naturais e contexto
            geográfico em uma mesma plataforma.
          </p>
          <div className="global-lead-footer">
            <span
              className={`status-dot ${pipelineWarning ? "amber" : pipelineUnknown ? "neutral" : ""}`}
            />
            <strong>{pipelineLabel}</strong>
            <span>
              {health.meta
                ? `${clock(health.meta.fetchedAt)} BRT`
                : "Sem horário de consulta"}
            </span>
          </div>
        </div>
        <button className="global-brazil-entry panel" onClick={onOpenBrazil}>
          <div className="global-brazil-mark">
            <CameraMark />
          </div>
          <span className="eyebrow">NOVO MÓDULO · BRASIL</span>
          <h2>Brazil Cameras</h2>
          <p>
            Fontes municipais, trânsito, rodovias e turismo. Catálogo com
            procedência e condições de acesso.
          </p>
          <strong>
            Explorar fontes brasileiras <ArrowRight size={15} />
          </strong>
        </button>
      </div>
      <div className="global-toolbar">
        <div>
          <label>
            Janela de observação
            <select
              aria-label="Janela da inteligência global"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            >
              <option value={1}>Último dia</option>
              <option value={3}>Últimos 3 dias</option>
              <option value={7}>Últimos 7 dias</option>
            </select>
          </label>
          <span>OffSeq Mirage · dados públicos anonimizados</span>
        </div>
        <div>
          <button className="button secondary" onClick={refresh}>
            <RefreshCw size={14} className={pending ? "spin" : ""} />
            Atualizar
          </button>
          <button
            className="button primary"
            disabled={!summary.data && !recent.data}
            onClick={exportData}
          >
            <ArrowDownToLine size={14} />
            Exportar
          </button>
        </div>
      </div>
      {warnings.length > 0 && (
        <div className="source-warning">
          <Radio size={15} />
          <span>
            {warnings.map((r) => r.name).join(", ")}:{" "}
            {warnings.some((r) => r.meta?.stale && r.meta.cached)
              ? "há dados da última consulta em cache."
              : warnings.some((r) => r.error)
                ? "consulta temporariamente indisponível."
                : "a fonte informou atraso ou indisponibilidade no processamento."}{" "}
            Cada conjunto mantém sua própria origem e atualização.
          </span>
        </div>
      )}
      <div className="global-stats">
        <Metric
          title="Eventos observados"
          value={summary.data?.totals.events}
          icon={<Activity size={18} />}
          note="Na rede de honeypots da fonte"
        />
        <Metric
          title="Países de origem de rede"
          value={summary.data?.totals.countries}
          icon={<Globe2 size={18} />}
          note="Origem de rede não é atribuição de autoria"
        />
        <Metric
          title="Ocorrências em CVEs KEV"
          value={summary.data?.totals.kevHits}
          icon={<ShieldHalf size={18} />}
          note="Correspondências publicadas pelo Mirage"
        />
        <Metric
          title="CVEs KEV observadas"
          value={summary.data?.totals.kevCves}
          icon={<Database size={18} />}
          note="Vulnerabilidades no período selecionado"
        />
      </div>
      <div className="global-pipeline panel">
        <div>
          <ShieldCheck size={20} />
          <span>
            <strong>Honeypots públicos</strong>
            <small>Telemetria de iscas operadas pelo provedor</small>
          </span>
        </div>
        <ArrowRight size={17} />
        <div>
          <Radio size={20} />
          <span>
            <strong>OffSeq Mirage</strong>
            <small>Enriquecimento e publicação anonimizados</small>
          </span>
        </div>
        <ArrowRight size={17} />
        <div>
          <Earth size={20} />
          <span>
            <strong>Contexto global</strong>
            <small>Observações, classificação e eventos mundiais</small>
          </span>
        </div>
      </div>
      <div className="global-analysis-grid">
        <section className="panel">
          <div className="section-heading">
            <div>
              <div className="heading-with-icon">
                <ShieldHalf size={18} />
                <h2>Distribuição de severidade</h2>
              </div>
              <p>Participação entre os registros classificados no período.</p>
            </div>
          </div>
          <div className="global-severity-list">
            {summary.data?.severityBreakdown.length ? (
              summary.data.severityBreakdown.map((row) => {
                const severity = SEVERITIES[row.severity] || {
                  name: row.severity,
                  color: "#7a9fac",
                };
                return (
                  <div key={row.severity}>
                    <span>
                      <i style={{ background: severity.color }} />
                      {severity.name}
                    </span>
                    <div>
                      <i
                        style={{
                          width: `${severityTotal ? (row.hits / severityTotal) * 100 : 0}%`,
                          background: severity.color,
                        }}
                      />
                    </div>
                    <strong>{number(row.hits)}</strong>
                  </div>
                );
              })
            ) : (
              <div className="empty-state">
                {summary.loading ? (
                  <>
                    <LoaderCircle size={16} className="spin" />
                    Consultando a distribuição…
                  </>
                ) : (
                  summary.error ||
                  "Nenhuma classificação publicada para esta janela."
                )}
              </div>
            )}
          </div>
          <div className="panel-footer">
            <a
              href="https://mirage.offseq.com/methodology"
              target="_blank"
              rel="noreferrer"
            >
              Metodologia da fonte <ArrowUpRight size={12} />
            </a>
            <span>{days} dia(s)</span>
          </div>
        </section>
        <section className="panel">
          <div className="section-heading">
            <div>
              <div className="heading-with-icon">
                <Globe2 size={18} />
                <h2>Origem de rede por país</h2>
              </div>
              <p>Ranking publicado pela fonte; não derivado desta amostra.</p>
            </div>
          </div>
          <div className="global-country-list">
            {countries.data?.slice(0, 7).map((row, index) => (
              <button
                key={row.country}
                className={country === row.country ? "selected" : ""}
                onClick={() =>
                  setCountry((value) =>
                    value === row.country ? "" : row.country,
                  )
                }
                aria-pressed={country === row.country}
              >
                <span>{String(index + 1).padStart(2, "0")}</span>
                <strong>{countryName(row.country)}</strong>
                <small>{row.country}</small>
                <b>{number(row.hits)}</b>
                <ArrowRight size={12} />
              </button>
            ))}
            {!countries.data?.length && (
              <div className="empty-state">
                {countries.loading
                  ? "Consultando países…"
                  : countries.error || "Sem países publicados nesta consulta."}
              </div>
            )}
          </div>
          <div className="panel-footer">
            <span>
              Top {countries.data ? Math.min(100, countries.data.length) : "—"}{" "}
              países da fonte
            </span>
            {country ? (
              <button onClick={() => setCountry("")}>
                Limpar filtro {country}
              </button>
            ) : (
              <span>Selecione para filtrar observações</span>
            )}
          </div>
        </section>
      </div>
      <section className="global-observations panel">
        <div className="section-heading">
          <div>
            <div className="heading-with-icon">
              <Radio size={18} />
              <h2>Observações públicas recentes</h2>
              <span className="count-badge">{number(recent.data?.length)}</span>
            </div>
            <p>
              Registros redigidos da fonte. Sensores, credenciais e endereços
              completos não fazem parte desta visualização.
            </p>
          </div>
          <label className="global-country-filter">
            Origem
            <select
              aria-label="País das observações públicas"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
            >
              <option value="">Todos os países</option>
              <option value="BR">Brasil</option>
              {countries.data
                ?.filter((row) => row.country !== "BR")
                .map((row) => (
                  <option key={row.country} value={row.country}>
                    {countryName(row.country)} · {row.country}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <div className="global-observation-list">
          {recent.data?.map((record) => (
            <div key={record.id}>
              <span
                className="global-event-severity"
                style={{
                  color: (SEVERITIES[record.severity] || SEVERITIES.info).color,
                }}
              >
                <ShieldHalf size={16} />
                {
                  (SEVERITIES[record.severity] || { name: record.severity })
                    .name
                }
              </span>
              <span>
                <strong>
                  {record.service ||
                    record.product ||
                    record.kind ||
                    "Observação pública"}
                </strong>
                <small>
                  {record.techniques?.join(" · ") || "Técnica não informada"}
                  {record.kev ? " · CISA KEV" : ""}
                </small>
              </span>
              <span>
                {record.country
                  ? countryName(record.country)
                  : "Origem não informada"}
                <small>{record.network || "Rede não publicada"}</small>
              </span>
              <time dateTime={record.observedAt}>
                {relativeTime(record.observedAt)}
                <small>{clock(record.observedAt)} BRT</small>
              </time>
            </div>
          ))}
          {!recent.data?.length && (
            <div className="empty-state">
              {recent.loading ? (
                <>
                  <LoaderCircle size={17} className="spin" />
                  Consultando observações…
                </>
              ) : (
                recent.error ||
                "Nenhuma observação publicada para os filtros atuais."
              )}
            </div>
          )}
        </div>
        <div className="panel-footer">
          <a href="https://mirage.offseq.com/" target="_blank" rel="noreferrer">
            OffSeq Cybersecurity · CC BY 4.0 <ArrowUpRight size={12} />
          </a>
          <span>
            Consulta: {clock(recent.meta?.fetchedAt)} BRT
            {recent.meta?.stale || recent.meta?.sourceStale === true
              ? recent.meta?.cached
                ? " · cache antigo"
                : " · fonte atrasada"
              : ""}
          </span>
        </div>
      </section>
      <section className="global-world panel">
        <div className="section-heading">
          <div>
            <div className="heading-with-icon">
              <Earth size={18} />
              <h2>Eventos mundiais</h2>
            </div>
            <p>
              Terremotos USGS e eventos naturais em aberto no catálogo NASA
              EONET.
            </p>
          </div>
          <button className="button secondary" onClick={onExploreWorld}>
            Abrir monitoramento <ArrowUpRight size={14} />
          </button>
        </div>
        {worldWarnings.length > 0 && (
          <div
            className="source-warning"
            role="status"
            aria-label="Avisos dos eventos mundiais"
          >
            <Radio size={15} />
            <span>
              {worldWarnings
                .map((resource) => {
                  const detail = resource.error
                    ? `${resource.error}${resource.data ? " Exibindo a última consulta em cache." : ""}`
                    : resource.meta?.cached
                      ? "Exibindo a última consulta em cache; os dados podem estar desatualizados."
                      : "A fonte informou dados desatualizados.";
                  return `${resource.name}: ${detail}`;
                })
                .join(" ")}
            </span>
          </div>
        )}
        <div className="global-world-grid">
          {worldSignals.map((signal) => (
            <a
              key={signal.id}
              href={signal.url}
              target="_blank"
              rel="noreferrer"
            >
              <span>
                {signal.source}
                <ArrowUpRight size={13} />
              </span>
              <strong>{signal.title}</strong>
              <small>
                {signal.category} · {relativeTime(signal.date)}
              </small>
            </a>
          ))}
          {!worldSignals.length && (
            <div className="empty-state">
              {earthquakes.loading || events.loading
                ? "Consultando eventos mundiais…"
                : earthquakes.error ||
                  events.error ||
                  "Nenhum evento disponível nesta consulta."}
            </div>
          )}
        </div>
        <div className="panel-footer">
          <span>
            Os conjuntos ambientais são independentes da telemetria de
            honeypots.
          </span>
          <span>
            {worldResources
              .map(
                (resource) =>
                  `${resource.name}: ${resource.meta ? `${clock(resource.meta.fetchedAt)} BRT` : "sem consulta concluída"}`,
              )
              .join(" · ")}
          </span>
        </div>
      </section>
      <p className="global-provenance">
        <ShieldCheck size={14} />A telemetria representa o que a rede do
        provedor observou, não uma medição completa da internet. Coordenadas
        eventualmente fornecidas pelo Mirage têm precisão de país.
      </p>
    </section>
  );
}

function Metric({
  title,
  value,
  icon,
  note,
}: {
  title: string;
  value: number | null | undefined;
  icon: React.ReactNode;
  note: string;
}) {
  return (
    <div className="global-metric panel">
      <div>
        <span>{title}</span>
        {icon}
      </div>
      <strong>{number(value)}</strong>
      <small>{note}</small>
    </div>
  );
}
function CameraMark() {
  return (
    <svg viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
      <path
        d="m8 14 25-5 5 16-25 5zM14 30l-3 7h20M24 29v8M37 18l5-2v9l-3-1"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle
        cx="27"
        cy="19"
        r="4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      />
    </svg>
  );
}
function countryName(code: string) {
  try {
    return (
      new Intl.DisplayNames(["pt-BR"], { type: "region" }).of(code) || code
    );
  } catch {
    return code;
  }
}
export default memo(GlobalIntelligencePanel);
