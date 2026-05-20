import {
  CreateSessionResponseSchema,
  ErrorEnvelopeSchema,
  JoinSessionResponseSchema
} from '@impostor/shared';
import type {
  CreateSessionRequest,
  CreateSessionResponse,
  JoinSessionRequest,
  JoinSessionResponse,
  Locale,
  QuestionCategory
} from '@impostor/shared';

export class SessionClientError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'SessionClientError';
    this.code = code;
    this.status = status;
  }
}

function getBaseUrl(): string {
  try {
    const env: unknown = import.meta.env;
    if (env !== null && typeof env === 'object' && 'VITE_API_BASE_URL' in env) {
      const fromEnv: unknown = (env as Record<string, unknown>).VITE_API_BASE_URL;
      if (typeof fromEnv === 'string') return fromEnv;
    }
  } catch {
    // Vite env is not always available (e.g. some test environments). Fall through.
  }
  return '';
}

function buildUrl(path: string): string {
  const base = getBaseUrl();
  if (base === '') return path;
  const trimmedBase = base.endsWith('/') ? base.slice(0, -1) : base;
  const normalisedPath = path.startsWith('/') ? path : `/${path}`;
  return `${trimmedBase}${normalisedPath}`;
}

async function readErrorEnvelope(response: Response): Promise<{ code: string; message: string }> {
  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    return {
      code: 'http_error',
      message: `Request failed with status ${String(response.status)}`
    };
  }
  const parsed = ErrorEnvelopeSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  return {
    code: 'http_error',
    message: `Request failed with status ${String(response.status)}`
  };
}

async function postJson<TBody>(path: string, body: TBody): Promise<Response> {
  try {
    return await fetch(buildUrl(path), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    });
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : 'Network request failed';
    throw new SessionClientError('network_error', message, 0);
  }
}

export async function createSession(
  hostName: string,
  language?: Locale,
  categories?: readonly QuestionCategory[]
): Promise<CreateSessionResponse> {
  const body: CreateSessionRequest = { hostName };
  if (language !== undefined) body.language = language;
  if (categories !== undefined && categories.length > 0) {
    body.categories = [...categories];
  }
  const response = await postJson('/sessions', body);
  if (!response.ok) {
    const envelope = await readErrorEnvelope(response);
    throw new SessionClientError(envelope.code, envelope.message, response.status);
  }
  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    throw new SessionClientError(
      'invalid_response',
      'Server returned a response that was not JSON',
      response.status
    );
  }
  const parsed = CreateSessionResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new SessionClientError(
      'invalid_response',
      'Server response did not match the expected shape',
      response.status
    );
  }
  return parsed.data;
}

export async function joinSession(code: string, name: string): Promise<JoinSessionResponse> {
  const body: JoinSessionRequest = { name };
  const response = await postJson(`/sessions/${encodeURIComponent(code)}/join`, body);
  if (!response.ok) {
    const envelope = await readErrorEnvelope(response);
    throw new SessionClientError(envelope.code, envelope.message, response.status);
  }
  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    throw new SessionClientError(
      'invalid_response',
      'Server returned a response that was not JSON',
      response.status
    );
  }
  const parsed = JoinSessionResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new SessionClientError(
      'invalid_response',
      'Server response did not match the expected shape',
      response.status
    );
  }
  return parsed.data;
}
