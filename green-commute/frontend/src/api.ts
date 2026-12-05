export type Role = 'resident' | 'merchant' | 'admin';
export interface User {
  id: number;
  username: string;
  display_name: string;
  role: Role;
  balance: number;
  enabled: boolean;
  email: string | null;
}

export interface AuthResult {
  access_token: string;
  user: User;
}

export type Api = <T = unknown>(path: string, method?: 'GET' | 'POST' | 'PATCH', body?: object) => Promise<T>;

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function errorDetail(payload: unknown) {
  if (!payload || typeof payload !== 'object' || !('detail' in payload)) return '';
  const detail = payload.detail;
  if (typeof detail === 'string') return detail;
  return Array.isArray(detail)
    ? detail.flatMap(item => typeof item?.msg === 'string' ? [item.msg] : []).join('；')
    : '';
}

export function createApi(token: string | null, signal: AbortSignal, unauthorized: () => void): Api {
  return async (path, method = 'GET', body) => {
    const headers = new Headers({ Accept: 'application/json' });
    if (token) headers.set('Authorization', 'Bearer ' + token);
    if (body !== undefined) headers.set('Content-Type', 'application/json');

    let response;
    try {
      response = await fetch('/api' + path, { method, headers, signal, cache: 'no-store', body: JSON.stringify(body) });
    } catch {
      signal.throwIfAborted();
      throw new Error('连接失败，请稍后重试');
    }
    const data = await response.json().catch(() => null);
    signal.throwIfAborted();
    if (response.status === 401 && token) {
      unauthorized();
      signal.throwIfAborted();
    }
    if (!response.ok) throw new ApiError(response.status, errorDetail(data) || '请求失败，请稍后重试');
    return data;
  };
}

export function errorMessage(error: unknown) {
  if (error instanceof DOMException && error.name === 'AbortError') return '';
  return error instanceof Error ? error.message : '操作失败，请稍后重试';
}

export function operationId(prefix: string) {
  const random = Array.from(crypto.getRandomValues(new Uint8Array(12)), byte => byte.toString(16).padStart(2, '0'));
  return prefix + '-' + random.join('');
}
