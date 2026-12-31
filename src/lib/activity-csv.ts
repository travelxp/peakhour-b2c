import { renewal } from "./api";

/**
 * Activity's file download: fetched with the session cookie. A session that has lapsed is renewed ONCE (POST /v1/auth/refresh, as the api client does) and the file asked for again; only
 * a second refusal reads as "your session expired". Pure over `fetchFn`, so it is tested without a network.
 */
export async function fetchWithOneRefresh(fetchFn: typeof fetch, baseUrl: string, path: string): Promise<Response> {
  const get = () => fetchFn(`${baseUrl}${path}`, { credentials: "include" });
  const first = await get();
  if (first.status !== 401 || renewal.off) return first; // never renew while a sign-out is out
  let renewed = false;
  try {
    const r = await fetchFn(`${baseUrl}/v1/auth/refresh`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" } });
    renewed = r.ok;
  } catch {
    renewed = false;
  }
  return renewed ? get() : first;
}
