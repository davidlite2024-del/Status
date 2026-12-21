import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const services = [
  { id: "website", name: "Основной сайт", url: "https://dlsdev.site" },
  { id: "api", name: "API Сервер", url: "https://api.dlsdev.site" },
  { id: "drop", name: "DLSDrop", url: "https://dlsdrop.dlsdev.site" },
] as const;

const TIMEOUT_MS = 5_000;
const DEGRADED_THRESHOLD_MS = 1_500;

type ServiceState = "operational" | "degraded" | "down";

async function checkService(service: (typeof services)[number]) {
  const started = performance.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let status: number | null = null;
  let statusText = "";
  let error: string | null = null;

  try {
    let response = await fetch(service.url, {
      method: "HEAD",
      cache: "no-store",
      redirect: "follow",
      signal: controller.signal,
      headers: { "user-agent": "DLSDEV-Status-Monitor/1.0" },
    });

    // Some hosts do not implement HEAD. Retry those with a lightweight GET.
    if (response.status === 405 || response.status === 501) {
      response = await fetch(service.url, {
        method: "GET",
        cache: "no-store",
        redirect: "follow",
        signal: controller.signal,
        headers: { "user-agent": "DLSDEV-Status-Monitor/1.0", range: "bytes=0-0" },
      });
      // Release the response body without downloading a potentially large page.
      void response.body?.cancel().catch(() => undefined);
    }

    status = response.status;
    statusText = response.statusText;
  } catch (cause) {
    error = cause instanceof Error && cause.name === "AbortError" ? "Request timed out" : "Network error";
  } finally {
    clearTimeout(timeout);
  }

  const latency = Math.round(performance.now() - started);
  let state: ServiceState = "down";
  if (status !== null && status >= 200 && status <= 299 && latency <= TIMEOUT_MS) {
    state = latency > DEGRADED_THRESHOLD_MS ? "degraded" : "operational";
  }

  return {
    ...service,
    status,
    statusText,
    latency,
    state,
    error,
    checkedAt: new Date().toISOString(),
  };
}

export async function GET() {
  const results = await Promise.all(services.map(checkService));
  return NextResponse.json(
    { checkedAt: new Date().toISOString(), services: results },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
