import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { createSession, joinSession, SessionClientError } from './sessionClient';

type FetchArgs = Parameters<typeof fetch>;
type FetchImpl = (...args: FetchArgs) => Promise<Response>;
type FetchMock = Mock<FetchArgs, Promise<Response>>;

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  });
}

function makeFetchMock(impl: FetchImpl): FetchMock {
  return vi.fn<FetchArgs, Promise<Response>>(impl);
}

function installFetch(impl: FetchMock): void {
  vi.stubGlobal('fetch', impl);
}

beforeEach(() => {
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sessionClient.createSession', () => {
  it('POSTs the hostName and returns the parsed response on 2xx', async () => {
    const responseBody = {
      code: 'ABC123',
      joinUrl: 'https://example.com/play?code=ABC123',
      hostPlayerId: '11111111-1111-1111-1111-111111111111',
      hostToken: 'host-token-value'
    };
    const fetchMock: FetchMock = makeFetchMock(() =>
      Promise.resolve(jsonResponse(200, responseBody))
    );
    installFetch(fetchMock);

    const result = await createSession('Alice');

    expect(result).toEqual(responseBody);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toContain('/sessions');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ hostName: 'Alice' }));
  });

  it('includes language and categories in the body when provided', async () => {
    const responseBody = {
      code: 'ABC123',
      joinUrl: 'https://example.com/play?code=ABC123',
      hostPlayerId: '11111111-1111-1111-1111-111111111111',
      hostToken: 'host-token-value'
    };
    const fetchMock: FetchMock = makeFetchMock(() =>
      Promise.resolve(jsonResponse(200, responseBody))
    );
    installFetch(fetchMock);

    await createSession('Alice', 'es-ES', ['food', 'adult']);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.body).toBe(
      JSON.stringify({ hostName: 'Alice', language: 'es-ES', categories: ['food', 'adult'] })
    );
  });

  it('omits categories when the array is empty', async () => {
    const responseBody = {
      code: 'ABC123',
      joinUrl: 'https://example.com/play?code=ABC123',
      hostPlayerId: '11111111-1111-1111-1111-111111111111',
      hostToken: 'host-token-value'
    };
    const fetchMock: FetchMock = makeFetchMock(() =>
      Promise.resolve(jsonResponse(200, responseBody))
    );
    installFetch(fetchMock);

    await createSession('Alice', 'en-GB', []);

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.body).toBe(JSON.stringify({ hostName: 'Alice', language: 'en-GB' }));
  });

  it('throws SessionClientError with the envelope code on 4xx', async () => {
    const envelope = { code: 'rate_limited', message: 'Too many sessions' };
    installFetch(makeFetchMock(() => Promise.resolve(jsonResponse(429, envelope))));

    await expect(createSession('Alice')).rejects.toMatchObject({
      name: 'SessionClientError',
      code: 'rate_limited',
      message: 'Too many sessions',
      status: 429
    });
  });

  it('throws a network_error SessionClientError when fetch rejects', async () => {
    installFetch(makeFetchMock(() => Promise.reject(new Error('boom'))));

    const promise = createSession('Alice');
    await expect(promise).rejects.toBeInstanceOf(SessionClientError);
    await expect(promise).rejects.toMatchObject({ code: 'network_error', status: 0 });
  });

  it('throws invalid_response when body does not match the schema', async () => {
    installFetch(makeFetchMock(() => Promise.resolve(jsonResponse(200, { code: 'not-six' }))));

    await expect(createSession('Alice')).rejects.toMatchObject({
      code: 'invalid_response',
      status: 200
    });
  });
});

describe('sessionClient.joinSession', () => {
  it('POSTs the name to /sessions/:code/join and returns the parsed response', async () => {
    const responseBody = {
      playerId: '22222222-2222-2222-2222-222222222222',
      token: 'joiner-token'
    };
    const fetchMock: FetchMock = makeFetchMock(() =>
      Promise.resolve(jsonResponse(200, responseBody))
    );
    installFetch(fetchMock);

    const result = await joinSession('ABC123', 'Bob');

    expect(result).toEqual(responseBody);
    const [calledUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toContain('/sessions/ABC123/join');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ name: 'Bob' }));
  });

  it('throws SessionClientError with the envelope code on 4xx', async () => {
    installFetch(
      makeFetchMock(() =>
        Promise.resolve(jsonResponse(404, { code: 'not_found', message: 'No such session' }))
      )
    );

    await expect(joinSession('ZZZZZZ', 'Bob')).rejects.toMatchObject({
      code: 'not_found',
      message: 'No such session',
      status: 404
    });
  });
});
