import { NextRequest } from 'next/server';

import {
  BCFVersion,
  parseAndValidate,
  SUPPORTED_VERSIONS,
  ValidationError,
} from '@blert/bcf';

import { withApiRoute } from '@/api/handler';

const MAX_BODY_SIZE = 5 * 1024 * 1024;
const MAX_VALIDATION_ERRORS = 100;

class PayloadTooLargeError extends Error {}

async function readTextWithLimit(
  request: NextRequest,
  maxBytes: number,
): Promise<string> {
  if (request.body === null) {
    return '';
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let totalBytes = 0;
  let text = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new PayloadTooLargeError();
      }

      text += decoder.decode(value, { stream: true });
    }

    text += decoder.decode();
    return text;
  } finally {
    reader.releaseLock();
  }
}

type ValidateResponse =
  | { valid: true; version: string }
  | { valid: false; errors: ValidationError[] };

export const POST = withApiRoute(
  { route: '/api/v1/bcf/validate' },
  async (request: NextRequest) => {
    const contentLength = request.headers.get('content-length');
    if (contentLength !== null) {
      const trimmed = contentLength.trim();
      if (!/^\d+$/.test(trimmed)) {
        return Response.json(
          { error: 'invalid_content_length' },
          { status: 400 },
        );
      }
      if (Number(trimmed) > MAX_BODY_SIZE) {
        return Response.json({ error: 'payload_too_large' }, { status: 413 });
      }
    }

    const searchParams = request.nextUrl.searchParams;

    const versionParam = searchParams.get('version');
    let version: BCFVersion | undefined;
    if (versionParam !== null) {
      if (!SUPPORTED_VERSIONS.includes(versionParam as BCFVersion)) {
        return Response.json(
          {
            error: 'invalid_version',
            supportedVersions: SUPPORTED_VERSIONS,
          },
          { status: 400 },
        );
      }
      version = versionParam as BCFVersion;
    }

    const strictParam = searchParams.get('strict');
    let strict: boolean | undefined;
    if (strictParam !== null) {
      if (strictParam !== 'true' && strictParam !== 'false') {
        return Response.json(
          { error: 'invalid_strict_param' },
          { status: 400 },
        );
      }
      strict = strictParam === 'true';
    }

    let body: string;
    try {
      body = await readTextWithLimit(request, MAX_BODY_SIZE);
    } catch (error) {
      if (error instanceof PayloadTooLargeError) {
        return Response.json({ error: 'payload_too_large' }, { status: 413 });
      }
      return Response.json({ error: 'invalid_body' }, { status: 400 });
    }

    const result = parseAndValidate(body, {
      version,
      strict,
      allErrors: false,
      maxErrors: MAX_VALIDATION_ERRORS,
    });

    let response: ValidateResponse;
    if (result.valid) {
      response = { valid: true, version: result.version };
    } else {
      response = { valid: false, errors: result.errors };
    }

    return Response.json(response);
  },
);
