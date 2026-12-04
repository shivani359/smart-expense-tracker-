const BASE = import.meta.env.VITE_API || "http://localhost:3001";

export function makeApi(token, onUnauthorized) {
  return async (path, opts = {}) => {
    const isForm = opts.body instanceof FormData;
    const r = await fetch(BASE + path, {
      ...opts,
      headers: { ...(isForm ? {} : { "Content-Type": "application/json" }), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(opts.headers || {}) },
    });
    if (r.status === 401 && token) onUnauthorized?.();
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "Request failed");
    return j;
  };
}
