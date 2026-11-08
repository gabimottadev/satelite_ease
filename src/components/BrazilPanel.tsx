import { useState } from "react";
import {
  ArrowUpRight,
  Building2,
  Search,
  MapPin,
  LoaderCircle,
  Download,
} from "lucide-react";
import { useApi, number, download } from "../lib/api";
import type { State, Municipality } from "../types";

export default function BrazilPanel({
  onLocate,
}: {
  onLocate: (name: string) => void;
}) {
  const [uf, setUf] = useState("BA");
  const [query, setQuery] = useState("");
  const states = useApi<State[]>("/api/brazil/states");
  const cities = useApi<Municipality[]>(
    `/api/brazil/municipalities?state=${uf}`,
  );
  const normalize = (value: string) =>
    value
      .toLocaleLowerCase("pt-BR")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  const list = (cities.data || []).filter((c) =>
    normalize(c.name).includes(normalize(query)),
  );
  const state = states.data?.find((s) => s.code === uf);
  return (
    <section className="brazil-panel panel">
      <div className="section-heading">
        <div>
          <span className="eyebrow">TERRITÓRIO BRASILEIRO</span>
          <h2>Cada cidade, um novo olhar.</h2>
          <p>Divisão territorial oficial, diretamente do IBGE.</p>
        </div>
        <span className="source-pill">IBGE · Localidades</span>
      </div>
      <div className="brazil-controls">
        <label className="select-field">
          Estado
          <select
            value={uf}
            onChange={(e) => {
              setUf(e.target.value);
              setQuery("");
            }}
          >
            {states.data ? (
              states.data.map((s) => (
                <option key={s.id} value={s.code}>
                  {s.name} · {s.code}
                </option>
              ))
            ) : (
              <option value="BA">Bahia · BA</option>
            )}
          </select>
        </label>
        <label className="search-box">
          <Search size={17} />
          <input
            placeholder="Filtrar municípios…"
            aria-label="Filtrar municípios"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <button
          className="button secondary"
          disabled={!cities.data}
          onClick={() =>
            download(
              `municipios-${uf}.json`,
              JSON.stringify(
                { source: cities.meta, municipalities: cities.data },
                null,
                2,
              ),
            )
          }
        >
          <Download size={16} />
          Exportar
        </button>
      </div>
      <div className="brazil-summary">
        <Building2 size={21} />
        <strong>{number(cities.data?.length)}</strong>
        <span>municípios em {state?.name || uf}</span>
        {state && <span className="region-label">Região {state.region}</span>}
      </div>
      {(states.error || cities.error) && (
        <div className="error-box">
          {states.error || cities.error}
          <button
            onClick={() => {
              states.refresh();
              cities.refresh();
            }}
          >
            Tentar novamente
          </button>
        </div>
      )}
      {cities.meta?.stale && (
        <p className="stale-note">
          Exibindo a última consulta em cache. O IBGE está temporariamente
          indisponível.
        </p>
      )}
      {cities.loading && !cities.data ? (
        <div className="empty-state">
          <LoaderCircle className="spin" />
          <p>Consultando municípios no IBGE…</p>
        </div>
      ) : (
        <div className="city-grid">
          {list.map((c) => (
            <div className="city-card" key={c.id}>
              <MapPin size={17} />
              <div>
                <strong>{c.name}</strong>
                <span>Código IBGE {c.id}</span>
              </div>
              <button
                className="icon-button"
                aria-label={`Localizar ${c.name} no mapa`}
                onClick={() => onLocate(`${c.name}, ${state?.name || uf}`)}
              >
                <ArrowUpRight size={18} />
              </button>
            </div>
          ))}
          {!list.length && !cities.error && (
            <div className="empty-state">Nenhum município encontrado.</div>
          )}
        </div>
      )}
      <div className="panel-footer">
        <a
          href="https://servicodados.ibge.gov.br/api/docs/localidades"
          target="_blank"
          rel="noreferrer"
        >
          Fonte: API de Localidades do IBGE <ArrowUpRight size={13} />
        </a>
        <span>{number(list.length)} resultados</span>
      </div>
    </section>
  );
}
