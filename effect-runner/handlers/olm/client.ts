import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

import { ChallengeMode, ChallengeType, Stage } from '@blert/common';
import { z } from 'zod';

const gzipAsync = promisify(gzip);

const REQUEST_TIMEOUT_MS = 10_000;
const MODELS_TTL_MS = 10 * 60 * 1000;

const olmModelSchema = z.object({
  name: z.string(),
  version: z.string(),
  challengeTypes: z.array(z.enum(ChallengeType)),
  inputStages: z.array(z.enum(Stage)),
});

const olmModelsSchema = z.object({ models: z.array(olmModelSchema) });

const olmResultSchema = z.union([
  z.object({
    answer: z.union([z.string(), z.array(z.string())]),
    likelihood: z.record(z.string(), z.number()),
  }),
  z.object({ reason: z.string() }),
]);

const olmResultsSchema = z.record(
  z.string(),
  z.union([olmResultSchema, z.array(olmResultSchema)]),
);

const olmAnswersSchema = z.object({
  model: z.string(),
  hash: z.string(),
  challenge: olmResultsSchema,
  stages: z.partialRecord(z.enum(Stage), olmResultsSchema),
});

export type OlmModel = z.infer<typeof olmModelSchema>;
export type OlmResult = z.infer<typeof olmResultSchema>;
export type OlmAnswers = z.infer<typeof olmAnswersSchema>;

export type OlmChallenge = {
  uuid: string;
  type: ChallengeType;
  mode: ChallengeMode;
  stage: Stage;
};

export class OlmApiError extends Error {
  public readonly statusCode: number;

  public constructor(statusCode: number, message: string) {
    super(message);
    this.name = 'OlmApiError';
    this.statusCode = statusCode;
  }
}

export class OlmClient {
  private readonly serverUri: string;
  private cachedModels: {
    models: Promise<OlmModel[]>;
    expiresAt: number;
  } | null;

  public constructor(serverUri: string) {
    this.serverUri = serverUri.replace(/\/$/, '');
    this.cachedModels = null;
  }

  /** Asks the OLM server for all available models. */
  public async listModels(): Promise<OlmModel[]> {
    if (
      this.cachedModels === null ||
      this.cachedModels.expiresAt <= Date.now()
    ) {
      this.cachedModels = {
        models: this.request('/models', olmModelsSchema).then(
          ({ models }) => models,
        ),
        expiresAt: Date.now() + MODELS_TTL_MS,
      };
    }

    const cachedModels = this.cachedModels;
    try {
      return await cachedModels.models;
    } catch (e) {
      if (this.cachedModels === cachedModels) {
        this.cachedModels = null;
      }
      throw e;
    }
  }

  /** Sends a challenge to an OLM model for analysis and returns its results. */
  public async answer(
    modelName: string,
    challenge: OlmChallenge,
    stageData: Uint8Array[],
  ): Promise<OlmAnswers> {
    const body = new FormData();
    body.set('request', JSON.stringify({ model: modelName, challenge }));
    for (const recording of stageData) {
      body.append('files', new Blob([new Uint8Array(recording)]));
    }

    const encodedBody = new Response(body);
    const headers = new Headers(encodedBody.headers);
    headers.set('Content-Encoding', 'gzip');

    return this.request('/answers', olmAnswersSchema, {
      method: 'POST',
      headers,
      body: await gzipAsync(await encodedBody.arrayBuffer()),
    });
  }

  private async request<T>(
    path: string,
    schema: z.ZodType<T>,
    options: RequestInit = {},
  ): Promise<T> {
    const response = await fetch(`${this.serverUri}${path}`, {
      ...options,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new OlmApiError(
        response.status,
        `HTTP ${response.status}: ${await response.text()}`,
      );
    }

    const result = schema.safeParse(await response.json());
    if (!result.success) {
      throw new Error(
        `Invalid response from ${path}: ${z.prettifyError(result.error)}`,
      );
    }
    return result.data;
  }
}
