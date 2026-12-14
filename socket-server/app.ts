import { S3Client } from '@aws-sdk/client-s3';
import { DataRepository } from '@blert/common';
import cors from 'cors';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import { readFile } from 'fs/promises';
import { RedisClientType, createClient } from 'redis';
import { WebSocket, WebSocketServer } from 'ws';

import {
  ActionDefinitionsRepository,
  ValidationError,
} from './action-definitions';
import ChallengeManager from './challenge-manager';
import Client from './client';
import { ConfigManager } from './config';
import ConnectionManager from './connection-manager';
import { closeDb } from './db';
import logger, { runWithLogContext } from './log';
import MessageHandler from './message-handler';
import {
  AuthFailureReason,
  getMetricsSnapshot,
  metricsContentType,
  recordAuthFailure,
  recordAuthSuccess,
  recordRedisEvent,
} from './metrics';
import { PlayerManager } from './players';
import {
  SUBPROTOCOL_JSON,
  SUBPROTOCOL_JSON_DEFLATE,
  SUBPROTOCOL_PROTOBUF,
  subprotocolToFormat,
} from './protocol';
import { RecordingConfigRepository, VersionError } from './recording-config';
import { RemoteChallengeManager } from './remote-challenge-manager';
import ServerManager, { ServerStatus } from './server-manager';
import { PluginVersions } from './verification';

function asyncHandler(
  fn: (req: Request, res: Response) => Promise<void>,
): (req: Request, res: Response, next: NextFunction) => void {
  return function (req: Request, res: Response, next: NextFunction) {
    Promise.resolve(fn(req, res)).catch(next);
  };
}

type ShutdownRequest = {
  shutdownTime?: number;
  cancel?: boolean;
  force?: boolean;
};

type DrainRequest = {
  gracePeriod?: number;
  settleDelay?: number;
  cancel?: boolean;
};

type RebalanceRequest = {
  target?: number;
  batchSize?: number;
  batchIntervalMs?: number;
};

function setupHttpRoutes(
  app: express.Express,
  serverManager: ServerManager,
  recordingConfigRepository: RecordingConfigRepository,
  definitionsRepository: ActionDefinitionsRepository,
  onDrainComplete: () => void,
) {
  app.get('/ping', (_req, res) => {
    res.send('pong');
  });

  // Load balancer health check.
  // Reports unhealthy once the instance begins draining so the balancer stops
  // routing new connections to it.
  app.get('/health', (_req, res) => {
    const { status } = serverManager.getStatus();
    const healthy =
      status !== ServerStatus.DRAINING && status !== ServerStatus.OFFLINE;
    res.status(healthy ? 200 : 503).json({ status });
  });

  // Public endpoints to get current definitions.
  app.get('/definitions/attacks', (_req, res) => {
    res.json(definitionsRepository.getAttackDefinitionsJson());
  });

  app.get('/definitions/spells', (_req, res) => {
    res.json(definitionsRepository.getSpellDefinitionsJson());
  });

  app.use('/admin', (req, res, next) => {
    if (req.headers.authorization !== process.env.ADMIN_TOKEN) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    next();
  });

  app.get('/admin/status', (_req, res) => {
    res.json(serverManager.getStatus());
  });

  app.post('/admin/shutdown', (req, res) => {
    const {
      shutdownTime,
      cancel = false,
      force = false,
    } = (req.body ?? {}) as ShutdownRequest;
    if (cancel) {
      if (serverManager.hasPendingShutdown()) {
        serverManager.cancelShutdown();
      }
    } else {
      serverManager.scheduleShutdown(shutdownTime, force);
    }
    res.json(serverManager.getStatus());
  });

  app.post('/admin/drain', (req, res) => {
    const {
      gracePeriod,
      settleDelay,
      cancel = false,
    } = (req.body ?? {}) as DrainRequest;
    if (cancel) {
      serverManager.cancelDrain();
    } else {
      serverManager.startDrain(onDrainComplete, { gracePeriod, settleDelay });
    }
    res.json(serverManager.getStatus());
  });

  app.post('/admin/rebalance', (req, res) => {
    const { target, batchSize, batchIntervalMs } = req.body as RebalanceRequest;
    if (typeof target !== 'number' || !Number.isFinite(target) || target < 0) {
      res.status(400).json({ error: 'target must be a nonnegative number' });
      return;
    }
    if (
      batchSize !== undefined &&
      (!Number.isInteger(batchSize) || batchSize < 1)
    ) {
      res.status(400).json({ error: 'batchSize must be a positive integer' });
      return;
    }
    if (
      batchIntervalMs !== undefined &&
      (typeof batchIntervalMs !== 'number' ||
        !Number.isFinite(batchIntervalMs) ||
        batchIntervalMs < 0)
    ) {
      res
        .status(400)
        .json({ error: 'batchIntervalMs must be a nonnegative number' });
      return;
    }
    const result = serverManager.startRebalance({
      target,
      batchSize,
      batchIntervalMs,
    });
    res.json(result);
  });

  // Admin endpoint to upload a new recording config version.
  app.post(
    '/admin/recording-config',
    asyncHandler(async (req, res) => {
      try {
        const uploaded = await recordingConfigRepository.upload(req.body);
        res.json({ success: true, version: uploaded.version });
      } catch (e) {
        if (e instanceof ValidationError) {
          res.status(400).json({ error: e.message });
          return;
        }
        if (e instanceof VersionError) {
          res.status(409).json({ error: e.message });
          return;
        }
        logger.error('recording_config_upload_failed', {
          error: e instanceof Error ? e.message : String(e),
        });
        res.status(500).json({
          error: e instanceof Error ? e.message : 'Upload failed',
        });
      }
    }),
  );

  // Admin endpoint to set the current recording config version.
  app.put(
    '/admin/recording-config/current',
    asyncHandler(async (req, res) => {
      const body = req.body as { version?: unknown };
      if (
        typeof body.version !== 'number' ||
        !Number.isInteger(body.version) ||
        body.version < 0
      ) {
        res
          .status(400)
          .json({ error: 'version must be a nonnegative integer' });
        return;
      }
      try {
        await recordingConfigRepository.setCurrentVersion(body.version);
        res.json({ success: true, version: body.version });
      } catch (e) {
        if (e instanceof VersionError) {
          res.status(404).json({ error: e.message });
          return;
        }
        logger.error('recording_config_current_version_failed', {
          version: body.version,
          error: e instanceof Error ? e.message : String(e),
        });
        res.status(500).json({
          error: e instanceof Error ? e.message : 'Update failed',
        });
      }
    }),
  );

  // Admin endpoint to upload new attack definitions.
  app.post(
    '/admin/definitions/attacks',
    asyncHandler(async (req, res) => {
      try {
        const updated = await definitionsRepository.uploadAttackDefinitions(
          req.body,
        );
        res.json({ success: true, count: updated.length });
      } catch (e) {
        if (e instanceof ValidationError) {
          res.status(400).json({ error: e.message });
          return;
        }
        logger.error('attack_definitions_upload_failed', {
          error: e instanceof Error ? e.message : String(e),
        });
        res.status(500).json({
          error: e instanceof Error ? e.message : 'Upload failed',
        });
      }
    }),
  );

  // Admin endpoint to upload new spell definitions.
  app.post(
    '/admin/definitions/spells',
    asyncHandler(async (req, res) => {
      try {
        const updated = await definitionsRepository.uploadSpellDefinitions(
          req.body,
        );
        res.json({ success: true, count: updated.length });
      } catch (e) {
        if (e instanceof ValidationError) {
          res.status(400).json({ error: e.message });
          return;
        }
        logger.error('spell_definitions_upload_failed', {
          error: e instanceof Error ? e.message : String(e),
        });
        res.status(500).json({
          error: e instanceof Error ? e.message : 'Upload failed',
        });
      }
    }),
  );

  app.get(
    '/metrics',
    asyncHandler(async (_req, res) => {
      try {
        res.set('Content-Type', metricsContentType);
        res.send(await getMetricsSnapshot());
      } catch (e: any) {
        logger.error('metrics_endpoint_failure', {
          error: e instanceof Error ? e : new Error(String(e)),
        });
        res.status(500).send('metrics_unavailable');
      }
    }),
  );
}

async function initializeRemoteChallengeManager(
  redisClient: RedisClientType,
): Promise<[ChallengeManager, PlayerManager]> {
  if (!process.env.BLERT_CHALLENGE_SERVER_URI) {
    throw new Error('BLERT_CHALLENGE_SERVER_URI is not set');
  }
  if (!process.env.BLERT_REDIS_URI) {
    throw new Error('BLERT_REDIS_URI is not set');
  }

  logger.info('remote_challenge_manager_selected', {
    challengeServerUri: process.env.BLERT_CHALLENGE_SERVER_URI,
  });

  const challengeManager = new RemoteChallengeManager(
    process.env.BLERT_CHALLENGE_SERVER_URI,
    redisClient,
  );

  const playerClient = redisClient.duplicate();
  playerClient.on('error', (err) => {
    recordRedisEvent('error');
    logger.error('redis_error', {
      error: err instanceof Error ? err : new Error(String(err)),
    });
  });
  await playerClient.connect();

  const playerManager = new PlayerManager(playerClient);

  return [challengeManager, playerManager];
}

async function loadValidRevisions(): Promise<Set<string>> {
  let validPluginRevisions = new Set<string>();
  if (process.env.BLERT_REVISIONS_FILE) {
    try {
      const data = await readFile(process.env.BLERT_REVISIONS_FILE, 'utf8');
      validPluginRevisions = new Set(data.split('\n').filter((x) => x));
    } catch (e: any) {
      logger.error('revision_file_read_failed', {
        file: process.env.BLERT_REVISIONS_FILE,
        error: e instanceof Error ? e : new Error(String(e)),
      });
      process.exit(1);
    }
  }

  return validPluginRevisions;
}

/**
 * Creates the data repository holding the recording config and action
 * definitions from the configured backend.
 */
function createDefinitionsDataRepository(): DataRepository {
  const repositoryUri = process.env.BLERT_DEFINITIONS_REPOSITORY;
  if (!repositoryUri) {
    throw new Error('BLERT_DEFINITIONS_REPOSITORY is not set');
  }

  let backend: DataRepository.Backend;

  if (repositoryUri.startsWith('file://')) {
    const root = repositoryUri.slice('file://'.length);
    logger.info('definitions_repository_backend', {
      backend: 'filesystem',
      root,
    });
    backend = new DataRepository.FilesystemBackend(root);
  } else if (repositoryUri.startsWith('s3://')) {
    const s3Client = new S3Client({
      forcePathStyle: false,
      region: process.env.BLERT_REGION,
      endpoint: process.env.BLERT_ENDPOINT,
      credentials: {
        accessKeyId: process.env.BLERT_ACCESS_KEY_ID!,
        secretAccessKey: process.env.BLERT_SECRET_ACCESS_KEY!,
      },
    });
    const bucket = repositoryUri.slice('s3://'.length);
    logger.info('definitions_repository_backend', { backend: 's3', bucket });
    backend = new DataRepository.S3Backend(s3Client, bucket);
  } else {
    logger.error('definitions_repository_backend_invalid', {
      backend: repositoryUri,
    });
    process.exit(1);
  }

  return new DataRepository(backend);
}

/**
 * Initializes the recording config repository, seeding it from the bundled
 * config file if it has no current version.
 */
async function initializeRecordingConfigRepository(
  repository: DataRepository,
  redisClient: RedisClientType,
): Promise<RecordingConfigRepository> {
  if (!process.env.BLERT_RECORDING_CONFIG_SEED) {
    throw new Error('BLERT_RECORDING_CONFIG_SEED is not set');
  }

  const recordingConfigRepository = new RecordingConfigRepository(
    repository,
    redisClient,
  );
  await recordingConfigRepository.initialize(
    process.env.BLERT_RECORDING_CONFIG_SEED,
  );

  return recordingConfigRepository;
}

/**
 * Initializes the action definitions repository.
 */
async function initializeDefinitionsRepository(
  repository: DataRepository,
  redisClient: RedisClientType,
): Promise<ActionDefinitionsRepository> {
  if (!process.env.BLERT_ATTACK_DEFINITIONS_FALLBACK) {
    throw new Error('BLERT_ATTACK_DEFINITIONS_FALLBACK is not set');
  }
  if (!process.env.BLERT_SPELL_DEFINITIONS_FALLBACK) {
    throw new Error('BLERT_SPELL_DEFINITIONS_FALLBACK is not set');
  }

  const definitionsRepository = new ActionDefinitionsRepository({
    repository,
    attackFallbackPath: process.env.BLERT_ATTACK_DEFINITIONS_FALLBACK,
    spellFallbackPath: process.env.BLERT_SPELL_DEFINITIONS_FALLBACK,
    redis: redisClient,
  });
  await definitionsRepository.initialize();

  return definitionsRepository;
}

async function main(): Promise<void> {
  dotenv.config({ path: ['.env.local', `.env.${process.env.NODE_ENV}`] });

  if (!process.env.BLERT_REDIS_URI) {
    throw new Error('BLERT_REDIS_URI is not set');
  }

  const redisClient: RedisClientType = createClient({
    url: process.env.BLERT_REDIS_URI,
    pingInterval: 3 * 60 * 1000,
    // Maintenance notifications are a Redis Enterprise feature.
    maintNotifications: 'disabled',
  });
  redisClient.on('connect', () => {
    recordRedisEvent('connect');
    logger.info('redis_connected');
  });
  redisClient.on('error', (err) => {
    recordRedisEvent('error');
    logger.error('redis_error', {
      error: err instanceof Error ? err : new Error(String(err)),
    });
  });
  await redisClient.connect();

  const validPluginRevisions = await loadValidRevisions();
  const configManager = new ConfigManager(redisClient, {
    minRuneLiteVersion: process.env.BLERT_MIN_RL_VERSION ?? null,
    allowedRevisions: validPluginRevisions,
    disabledChallenges: new Set(),
  });

  const port = process.env.PORT ?? 3003;

  const app = express();
  app.use(cors({ origin: '*', allowedHeaders: ['Authorization'] }));
  app.use(express.json());

  const server = app.listen(port, () => {
    logger.info('event_server_listening', {
      port,
      commit: process.env.BLERT_COMMIT_SHA ?? 'unknown',
    });
  });

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: Client.MAX_MESSAGE_BYTES,
    handleProtocols: (protocols) => {
      if (protocols.has(SUBPROTOCOL_PROTOBUF)) {
        return SUBPROTOCOL_PROTOBUF;
      }
      if (protocols.has(SUBPROTOCOL_JSON_DEFLATE)) {
        return SUBPROTOCOL_JSON_DEFLATE;
      }
      if (protocols.has(SUBPROTOCOL_JSON)) {
        return SUBPROTOCOL_JSON;
      }
      // Default to protobuf for legacy clients.
      return SUBPROTOCOL_PROTOBUF;
    },
  });

  let requestId = 0;

  server.on('upgrade', (request, socket, head) => {
    const currentRequestId = ++requestId;

    socket.on('error', (err) => {
      logger.error('websocket_socket_error', {
        requestId: currentRequestId,
        error: err instanceof Error ? err : new Error(String(err)),
      });
      socket.destroy();
    });

    void runWithLogContext({ requestId: currentRequestId }, async () => {
      const reject = (statusLine: string, reason: AuthFailureReason) => {
        recordAuthFailure(reason);
        socket.write(`${statusLine}\r\n\r\n`);
        socket.destroy();
      };

      try {
        // A draining instance refuses new connections so a reconnecting client
        // lands on a healthy instance instead of latching back onto this one.
        const { status } = serverManager.getStatus();
        if (
          status === ServerStatus.DRAINING ||
          status === ServerStatus.OFFLINE
        ) {
          logger.debug('websocket_upgrade_rejected_draining', { status });
          socket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n');
          socket.destroy();
          return;
        }

        const auth = request.headers.authorization?.split(' ') ?? [];
        if (auth.length !== 2 || auth[0] !== 'Basic') {
          reject('HTTP/1.1 401 Unauthorized', 'missing_token');
          return;
        }

        const token = Buffer.from(auth[1], 'base64').toString();
        const user = await connectionManager.authenticate(token);
        logger.debug('websocket_token_authenticated', {
          userId: user.id,
          username: user.username,
        });

        const pluginVersions = PluginVersions.fromHeaders(request.headers);
        if (pluginVersions === null) {
          logger.warn('websocket_auth_missing_plugin_versions');
          reject('HTTP/1.1 400 Bad Request', 'missing_plugin_versions');
          return;
        }

        const isAllowed = await configManager.verify(pluginVersions);
        if (!isAllowed) {
          logger.warn('websocket_auth_plugin_not_allowed', {
            pluginVersion: pluginVersions.getVersion(),
            pluginRevision: pluginVersions.getRevision(),
            pluginJarHash: pluginVersions.getJarHash(),
            runeLiteVersion: pluginVersions.getRuneLiteVersion(),
          });
          reject('HTTP/1.1 403 Forbidden', 'plugin_not_allowed');
          return;
        }

        recordAuthSuccess();
        wss.handleUpgrade(request, socket, head, (ws) => {
          const messageFormat = subprotocolToFormat(ws.protocol);
          const client = new Client(
            ws,
            messageHandler,
            user,
            pluginVersions,
            messageFormat,
          );
          wss.emit('connection', ws, request, client);
        });
      } catch (e: any) {
        const reason: AuthFailureReason =
          e instanceof Error && e.message === 'Invalid API key'
            ? 'invalid_token'
            : 'unknown';
        recordAuthFailure(reason);
        logger.warn('websocket_auth_failed', {
          error: e instanceof Error ? e : new Error(String(e)),
        });
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
      }
    });
  });

  const definitionsDataRepository = createDefinitionsDataRepository();
  const recordingConfigRepository = await initializeRecordingConfigRepository(
    definitionsDataRepository,
    redisClient,
  );
  const definitionsRepository = await initializeDefinitionsRepository(
    definitionsDataRepository,
    redisClient,
  );

  const connectionManager = new ConnectionManager(
    redisClient,
    recordingConfigRepository,
    definitionsRepository,
  );
  const serverManager = new ServerManager(connectionManager);

  const [challengeManager, playerManager] =
    await initializeRemoteChallengeManager(redisClient);

  const messageHandler = new MessageHandler(
    challengeManager,
    playerManager,
    configManager,
  );

  serverManager.onStatusUpdate(messageHandler.handleServerStatusUpdate);

  serverManager.onStatusUpdate((status) => {
    if (status.status === ServerStatus.OFFLINE) {
      server.close();
      logger.info('http_server_closed');
    }
  });

  // Invoked once a cooperative drain finishes. The OFFLINE handler above will
  // already have closed the HTTP server, and clients have been dropped; release
  // the remaining resources and exit so the orchestrator can replace us.
  const drainTeardown = (): void => {
    void (async () => {
      wss.close();
      await Promise.allSettled([redisClient.quit(), closeDb()]);
      logger.info('server_teardown_complete');
      process.exit(0);
    })();
  };

  setupHttpRoutes(
    app,
    serverManager,
    recordingConfigRepository,
    definitionsRepository,
    drainTeardown,
  );

  wss.on('connection', (_ws: WebSocket, _req: Request, client: Client) => {
    connectionManager.addClient(client);
    serverManager.handleNewClient(client);
    const pluginVersions = client.getPluginVersions();
    logger.info('client_connected', {
      userId: client.getUserId(),
      username: client.getUsername(),
      sessionId: client.getSessionId(),
      sessionToken: client.getSessionToken(),
      pluginVersion: pluginVersions.getVersion(),
      pluginRevision: pluginVersions.getRevision(),
      pluginJarHash: pluginVersions.getJarHash(),
      runeLiteVersion: pluginVersions.getRuneLiteVersion(),
      messageFormat: client.getMessageFormat(),
    });
  });
}

void main();
