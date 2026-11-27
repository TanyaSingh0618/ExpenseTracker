export async function api(path, { method = 'GET', auth, body } = {}) {
  const headers = {};
  if (body) headers['content-type'] = 'application/json';
  if (auth?.token) headers.authorization = `Bearer ${auth.token}`;
  if (auth?.sessionId) headers['x-session-id'] = auth.sessionId;
  const res = await fetch(path, {
    method,
    headers,
    credentials: 'include',
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.error || 'request failed');
    error.status = res.status;
    throw error;
  }
  return data;
}
