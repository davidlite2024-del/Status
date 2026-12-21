"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type State = "operational" | "degraded" | "down";
type Service = {
  id: string;
  name: string;
  url: string;
  status: number | null;
  statusText: string;
  latency: number;
  state: State;
  error: string | null;
  checkedAt: string;
};
type Snapshot = { state: State; latency: number; checkedAt: string };

const POLL_MS = 60_000;
const HISTORY_LIMIT = 30;
const HISTORY_KEY = "dlsdev-status-history-v1";

const labels: Record<State, string> = {
  operational: "Работает",
  degraded: "Замедление",
  down: "Недоступен",
};

function formatTime(date: string | null) {
  if (!date) return "—";
  return new Intl.DateTimeFormat("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(date));
}

function StatusIcon({ state }: { state: State | "loading" }) {
  if (state === "loading") return <span className="spinner" aria-hidden="true" />;
  return <span className={`status-dot ${state}`} aria-hidden="true" />;
}

export default function Home() {
  const [services, setServices] = useState<Service[]>([]);
  const [history, setHistory] = useState<Record<string, Snapshot[]>>({});
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const refreshing = useRef(false);

  const refresh = useCallback(async () => {
    if (refreshing.current) return;
    refreshing.current = true;
    setError(null);
    try {
      const response = await fetch("/api/status", { cache: "no-store" });
      if (!response.ok) throw new Error("Не удалось получить данные мониторинга");
      const payload: { checkedAt: string; services: Service[] } = await response.json();
      setServices(payload.services);
      setLastUpdated(payload.checkedAt);
      setSecondsLeft(60);
      setHistory((previous) => {
        const next = { ...previous };
        for (const service of payload.services) {
          next[service.id] = [
            ...(previous[service.id] ?? []),
            { state: service.state, latency: service.latency, checkedAt: service.checkedAt },
          ].slice(-HISTORY_LIMIT);
        }
        try {
          window.localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
        } catch {
          // History is best-effort when browser storage is unavailable.
        }
        return next;
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Ошибка соединения");
    } finally {
      setLoading(false);
      refreshing.current = false;
    }
  }, []);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(HISTORY_KEY);
      if (stored) setHistory(JSON.parse(stored) as Record<string, Snapshot[]>);
    } catch {
      // Ignore invalid or unavailable local history.
    }
    void refresh();
    const poll = window.setInterval(() => void refresh(), POLL_MS);
    const clock = window.setInterval(() => setSecondsLeft((n) => Math.max(0, n - 1)), 1_000);
    return () => {
      window.clearInterval(poll);
      window.clearInterval(clock);
    };
  }, [refresh]);

  const downCount = services.filter((service) => service.state === "down").length;
  const degradedCount = services.filter((service) => service.state === "degraded").length;
  const overallState: State = (!services.length && !loading) || downCount ? "down" : degradedCount ? "degraded" : "operational";
  const headline = loading && services.length === 0
    ? "Проверяем системы"
    : !services.length
      ? "Нет данных о состоянии"
      : downCount
      ? `${downCount} ${downCount === 1 ? "сервис недоступен" : "сервиса недоступны"}`
      : degradedCount
        ? "Некоторые сервисы работают медленнее обычного"
        : "Все системы работают исправно";

  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="DLSDEV Status — главная">
          <span className="brand-mark"><span /></span>
          <span>DLSDEV <span className="brand-light">Status</span></span>
        </a>
        <div className="live-label"><span className="live-dot" /> СТАТУС СИСТЕМ</div>
      </header>

      <section className="content">
        <div className={`overview ${overallState}`}>
          <div className="overview-main">
            <div className="overview-icon"><StatusIcon state={loading && !services.length ? "loading" : overallState} /></div>
            <div>
              <p className="eyebrow">ТЕКУЩЕЕ СОСТОЯНИЕ</p>
              <h1>{headline}</h1>
              <p className="overview-note">
                {services.length ? `${services.length} сервиса под наблюдением` : "Получаем первые данные мониторинга"}
              </p>
            </div>
          </div>
          <div className="overview-side">
            <span className="uptime-caption">ДОСТУПНЫ ПРЯМО СЕЙЧАС</span>
            <strong>{services.length ? `${services.filter((s) => s.state !== "down").length} / ${services.length}` : "—"}</strong>
            <span className="uptime-sub">сервисов доступны сейчас</span>
          </div>
        </div>

        <div className="section-heading">
          <div>
            <h2>Сервисы</h2>
            <p>Доступность и время ответа</p>
          </div>
          <button className="refresh-button" type="button" onClick={() => void refresh()} disabled={loading}>
            <svg className={loading ? "refresh-icon spinning" : "refresh-icon"} viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M13.5 5.5A5.75 5.75 0 0 0 3.2 3.3L2 4.5M2 4.5V1.8M2 4.5h2.7M2.5 10.5a5.75 5.75 0 0 0 10.3 2.2l1.2-1.2m0 0v2.7m0-2.7h-2.7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Обновить сейчас
          </button>
        </div>

        <div className="service-list">
          {services.length === 0 && loading ? (
            [0, 1, 2].map((item) => <div className="service-skeleton" key={item} />)
          ) : services.map((service) => {
            const samples = history[service.id] ?? [];
            const paddedHistory: Array<Snapshot | null> = [...Array(Math.max(0, HISTORY_LIMIT - samples.length)).fill(null), ...samples];
            return (
              <article className="service-row" key={service.id}>
                <div className="service-info">
                  <div className="service-title-line">
                    <StatusIcon state={service.state} />
                    <h3>{service.name}</h3>
                  </div>
                  <a className="service-url" href={service.url} target="_blank" rel="noreferrer">
                    {service.url.replace("https://", "")} <span aria-hidden="true">↗</span>
                  </a>
                </div>
                <div className="history-block" aria-label={`История проверок: ${samples.length} из 30`}>
                  <div className="history-bars" role="img" aria-label={`${samples.length} проверок сохранено в этом браузере`}>
                    {paddedHistory.map((sample, index) => (
                      <span
                        className={`history-bar ${sample ? sample.state : "empty"}`}
                        key={`${service.id}-${index}`}
                        title={sample ? `${formatTime(sample.checkedAt)} · ${labels[sample.state]} · ${sample.latency} ms` : "Проверок пока нет"}
                      />
                    ))}
                  </div>
                  <span className="history-label">Последние проверки</span>
                </div>
                <div className="service-metrics">
                  <div className="latency">{service.status === null ? "—" : service.latency}<span>{service.status === null ? "" : " ms"}</span></div>
                  <div className="latency-label">{service.status === null ? service.error ?? "Нет ответа" : service.status ? `HTTP ${service.status}` : "Отклик"}</div>
                </div>
                <div className={`status-badge ${service.state}`}><StatusIcon state={service.state} />{labels[service.state]}</div>
              </article>
            );
          })}
        </div>

        {error && <div className="error-banner" role="alert">{error}. Попробуйте обновить страницу или нажмите «Обновить сейчас».</div>}

        <div className="update-line">
          <span className="update-indicator" />
          <span>Последнее обновление: <strong>{formatTime(lastUpdated)}</strong></span>
          <span className="update-divider">·</span>
          <span>Следующая проверка через <strong>{secondsLeft} сек.</strong></span>
        </div>

        <section className="details-panel">
          <div className="details-heading">
            <div className="details-symbol">i</div>
            <div><h2>О мониторинге</h2><p>Проверки выполняются с сервера каждые 60 секунд.</p></div>
          </div>
          <div className="legend">
            <span><i className="legend-dot operational" /> Работает <small>200–299</small></span>
            <span><i className="legend-dot degraded" /> Замедление <small>ответ дольше 1,5 с</small></span>
            <span><i className="legend-dot down" /> Недоступен <small>ошибка или таймаут</small></span>
          </div>
          <p className="history-disclaimer">История хранится локально в этом браузере. Новые проверки появятся в шкале по мере наблюдения.</p>
        </section>
      </section>

      <footer className="footer"><span>© {new Date().getFullYear()} DLSDEV</span><span>Статус обновляется автоматически · <a href="https://dlsdev.site">dlsdev.site</a></span></footer>
    </main>
  );
}
