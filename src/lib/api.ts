import axios from 'axios';

export const TOKEN_KEY = 'll_admin_token';
export const REFRESH_KEY = 'll_admin_refresh';
export const ADMIN_KEY = 'll_admin_user';

// Hosted backend by default; falls back to the Vite dev proxy when unset.
export const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';
const ASSET_HOST = API_BASE.replace(/\/api\/v1$/, '');

/** Builds an absolute URL for a backend asset path (e.g. `/uploads/x.jpg`). */
export const assetUrl = (p?: string | null): string | undefined =>
  !p ? undefined : p.startsWith('http') ? p : `${ASSET_HOST}${p}`;

// No default Content-Type: axios sends plain objects as JSON on its own, and a fixed
// 'application/json' would make it serialize FormData to JSON, dropping any file.
export const api = axios.create({
  baseURL: API_BASE,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

function clearSessionAndRedirect() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(ADMIN_KEY);
  // Load '/', not '/login': '/' serves index.html on any host (no SPA rewrite needed) and the
  // route guard then redirects to /login client-side.
  if (!window.location.pathname.startsWith('/login')) window.location.replace('/');
}

// Shared in-flight refresh so parallel 401s only trigger one /auth/refresh.
let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = localStorage.getItem(REFRESH_KEY);
  if (!refreshToken) return null;
  refreshPromise ??= axios
    .post(`${API_BASE}/auth/refresh`, { refreshToken })
    .then((res) => {
      const newToken = (res.data as { data?: { accessToken?: string } })?.data?.accessToken ?? null;
      if (newToken) localStorage.setItem(TOKEN_KEY, newToken);
      return newToken;
    })
    .catch(() => null)
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config as (typeof error.config & { _retry?: boolean }) | undefined;
    const status = error.response?.status;
    const isRefreshCall = original?.url?.includes('/auth/refresh');

    // On 401, try a one-time silent refresh + retry before forcing re-login.
    if (status === 401 && original && !original._retry && !isRefreshCall) {
      original._retry = true;
      const newToken = await refreshAccessToken();
      if (newToken) {
        original.headers = original.headers ?? {};
        original.headers.Authorization = `Bearer ${newToken}`;
        return api(original);
      }
      clearSessionAndRedirect();
    }
    return Promise.reject(error);
  },
);

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  meta?: PaginationMeta;
}

/** Extracts a human message from an axios error. */
export function apiError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { message?: string; details?: Record<string, string[] | undefined> } | undefined;
    // Prefer the first field-level reason ("Suburb must be at most 100 characters") over a
    // generic "Validation failed".
    const fieldMessage = data?.details && Object.values(data.details).find((v) => v?.length)?.[0];
    return fieldMessage ?? data?.message ?? err.message;
  }
  return 'Unexpected error';
}
