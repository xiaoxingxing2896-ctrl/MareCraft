export type ErrorCode =
  | 'invalid_input'
  | 'invalid_credentials'
  | 'email_taken'
  | 'username_taken'
  | 'email_not_verified'
  | 'unauthorized'
  | 'forbidden'
  | 'conflict'
  | 'rate_limited'
  | 'payload_too_large'
  | 'unsupported_media_type'
  | 'csrf'
  | 'not_found'
  | 'method_not_allowed'
  | 'server_error';

export function isHtmlRequest(request: Request, contentType = ''): boolean {
  const accept = request.headers.get('accept') ?? '';
  const isForm =
    contentType.includes('application/x-www-form-urlencoded') ||
    contentType.includes('multipart/form-data');
  return isForm && accept.includes('text/html');
}

export async function readFields(request: Request): Promise<Record<string, string | File>> {
  const contentType = request.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    const body = (await request.json()) as Record<string, unknown>;
    const fields: Record<string, string | File> = {};
    for (const [key, value] of Object.entries(body)) {
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        fields[key] = String(value);
      } else if (value instanceof File) {
        fields[key] = value;
      }
    }
    return fields;
  }
  if (
    contentType.includes('application/x-www-form-urlencoded') ||
    contentType.includes('multipart/form-data')
  ) {
    const data = await request.formData();
    const fields: Record<string, string | File> = {};
    for (const [key, value] of data.entries()) fields[key] = value;
    return fields;
  }
  return {};
}

export function stringField(fields: Record<string, string | File>, key: string): string {
  const value = fields[key];
  return typeof value === 'string' ? value : '';
}

export function json(data: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers,
    },
  });
}

export function errorResponse(
  status: number,
  code: ErrorCode,
  message: string,
  fields?: Record<string, string>,
): Response {
  return json(
    {
      error: {
        code,
        message,
        ...(fields && Object.keys(fields).length > 0 ? { fields } : {}),
      },
    },
    status,
  );
}

export function safeNextPath(value: string, fallback = '/account'): string {
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
  try {
    const url = new URL(value, 'https://marecraft.invalid');
    if (url.origin !== 'https://marecraft.invalid') return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

export function errorMessage(code: string | null): string {
  switch (code) {
    case 'invalid_credentials':
      return '邮箱或密码不正确。';
    case 'email_not_verified':
      return '这个账号的邮箱还没有验证。';
    case 'invalid_input':
      return '请检查填写的内容，密码需至少 8 位且同时包含大小写字母和数字。';
    case 'email_taken':
      return '这个邮箱已经注册过了。';
    case 'username_taken':
      return '这个用户名已被使用。';
    case 'csrf':
      return '操作已过期，请刷新页面后再试。';
    case 'rate_limited':
      return '操作过于频繁，请稍后再试。';
    case 'payload_too_large':
      return '文件超过大小限制。';
    case 'unsupported_media_type':
      return '不支持这种文件类型。';
    default:
      return '操作没有成功，请稍后重试。';
  }
}
