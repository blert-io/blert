'use client';

import {
  useState,
  useEffect,
  useCallback,
  useRef,
  startTransition,
} from 'react';
import { ChallengeType, ChallengeMode } from '@blert/common';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';

import { useToast } from '@/components/toast';
import { clamp } from '@/utils/math';
import { queryString } from '@/utils/url';

import NetworkControlsOverlay from './components/network-controls-overlay';
const NetworkGraph = dynamic(() => import('./components/network-graph'), {
  ssr: false,
});
import NetworkInfo from './components/network-info';

import styles from './network-content.module.scss';

const FILTER_DEBOUNCE_MS = 300;
const DEFAULT_LIMIT = 10_000;
const DEFAULT_MIN_CONNECTIONS = 5;
const MIN_CONNECTIONS_MIN = 5;
const MIN_CONNECTIONS_MAX = 50;

function parseInitialFilters(
  searchParams: ReturnType<typeof useSearchParams>,
): NetworkFilters {
  const filters: NetworkFilters = {
    limit: DEFAULT_LIMIT,
    minConnections: DEFAULT_MIN_CONNECTIONS,
  };

  const typeParam = searchParams.get('type');
  if (typeParam !== null) {
    const parsedType = Number.parseInt(typeParam, 10);
    if (parsedType === ChallengeType.TOB || parsedType === ChallengeType.TFA) {
      filters.type = parsedType;
    }
  }

  if (filters.type === ChallengeType.TOB) {
    const modeParam = searchParams.get('mode');
    if (modeParam !== null) {
      const parsedMode = Number.parseInt(modeParam, 10);
      if (
        parsedMode === ChallengeMode.TOB_REGULAR ||
        parsedMode === ChallengeMode.TOB_HARD
      ) {
        filters.mode = parsedMode;
      }
    }
  }

  const scaleParam = searchParams.get('scale');
  if (scaleParam !== null && scaleParam.trim() !== '') {
    const maxScale = filters.type === ChallengeType.TOB ? 5 : 8;
    const scales = Array.from(
      new Set(
        scaleParam
          .split(',')
          .map((s) => Number.parseInt(s, 10))
          .filter((s) => !Number.isNaN(s) && s >= 2 && s <= maxScale),
      ),
    ).sort((a, b) => a - b);
    if (scales.length > 0) {
      filters.scale = scales;
    }
  }

  const minConnParam = searchParams.get('minConnections');
  if (minConnParam !== null) {
    const parsed = Number.parseInt(minConnParam, 10);
    if (!Number.isNaN(parsed)) {
      filters.minConnections = clamp(
        parsed,
        MIN_CONNECTIONS_MIN,
        MIN_CONNECTIONS_MAX,
      );
    }
  }

  return filters;
}

export type NetworkData = {
  nodes: string[];
  edges: {
    source: string;
    target: string;
    value: number;
  }[];
  meta: {
    filters: {
      type?: ChallengeType;
      mode?: ChallengeMode;
      scale?: number[];
      from?: Date;
      to?: Date;
    };
  };
};

export type NetworkFilters = {
  type?: ChallengeType;
  mode?: ChallengeMode;
  scale?: number[];
  from?: Date;
  to?: Date;
  limit?: number;
  minConnections?: number;
};

export type SelectedNode = {
  username: string;
  connections: number;
  neighbors: {
    username: string;
    edgeCount: number;
  }[];
} | null;

export default function NetworkContent() {
  const searchParams = useSearchParams();
  const showToast = useToast();
  const isInitialLoadRef = useRef(true);
  const hasSyncedUrlRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [networkData, setNetworkData] = useState<NetworkData | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<SelectedNode>(null);
  const [focusedPlayer, setFocusedPlayer] = useState<string | null>(() => {
    const initial = searchParams.get('focus')?.trim() ?? '';
    return initial.length > 0 ? initial : null;
  });

  const [filters, setFilters] = useState<NetworkFilters>(() =>
    parseInitialFilters(searchParams),
  );

  const fetchNetworkData = useCallback(async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      if (isInitialLoadRef.current) {
        setLoading(true);
        isInitialLoadRef.current = false;
      } else {
        setUpdating(true);
      }
      setError(null);

      const params = {
        type: filters.type,
        mode: filters.mode,
        scale: filters.scale,
        limit: filters.limit,
        minConnections: filters.minConnections,
      };

      const response = await fetch(`/api/v1/network?${queryString(params)}`, {
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`Failed to fetch network data: ${response.statusText}`);
      }

      const data = (await response.json()) as NetworkData;
      if (controller.signal.aborted) {
        return;
      }

      startTransition(() => {
        setNetworkData(data);
        if (data.nodes.length === 0) {
          showToast('No network data found with current filters', 'info');
        }
      });
    } catch (err) {
      if (controller.signal.aborted) {
        return;
      }
      const errorMessage =
        err instanceof Error ? err.message : 'Failed to load network data';
      setError(errorMessage);
      showToast(errorMessage, 'error');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setTimeout(() => setUpdating(false), 100);
      }
    }
  }, [filters, showToast]);

  useEffect(() => {
    if (isInitialLoadRef.current) {
      void fetchNetworkData();
      return () => {
        abortControllerRef.current?.abort();
      };
    }

    const timeout = setTimeout(() => {
      void fetchNetworkData();
    }, FILTER_DEBOUNCE_MS);
    return () => {
      clearTimeout(timeout);
      abortControllerRef.current?.abort();
    };
  }, [fetchNetworkData]);

  useEffect(() => {
    if (!hasSyncedUrlRef.current) {
      hasSyncedUrlRef.current = true;
      return;
    }

    const newUrl = new URL(window.location.href);
    if (focusedPlayer !== null && focusedPlayer.length > 0) {
      newUrl.searchParams.set('focus', focusedPlayer);
    } else {
      newUrl.searchParams.delete('focus');
    }

    if (filters.type !== undefined) {
      newUrl.searchParams.set('type', filters.type.toString());
    } else {
      newUrl.searchParams.delete('type');
    }

    if (filters.mode !== undefined) {
      newUrl.searchParams.set('mode', filters.mode.toString());
    } else {
      newUrl.searchParams.delete('mode');
    }

    if (filters.scale !== undefined && filters.scale.length > 0) {
      newUrl.searchParams.set('scale', filters.scale.join(','));
    } else {
      newUrl.searchParams.delete('scale');
    }

    if (
      filters.minConnections !== undefined &&
      filters.minConnections !== DEFAULT_MIN_CONNECTIONS
    ) {
      newUrl.searchParams.set(
        'minConnections',
        filters.minConnections.toString(),
      );
    } else {
      newUrl.searchParams.delete('minConnections');
    }

    window.history.replaceState({}, '', newUrl.toString());
  }, [filters, focusedPlayer]);

  const handleFiltersChange = useCallback((newFilters: NetworkFilters) => {
    setFilters(newFilters);
    setSelectedNode(null);
  }, []);

  const handleNodeSelect = useCallback((nodeData: SelectedNode) => {
    setSelectedNode(nodeData);
  }, []);

  const handleFocusPlayer = useCallback((username: string | null) => {
    const trimmed = username?.trim() ?? '';
    setFocusedPlayer(trimmed.length > 0 ? trimmed : null);
  }, []);

  const handleRefresh = useCallback(async () => {
    await fetchNetworkData();
    showToast('Network data refreshed', 'success');
  }, [fetchNetworkData, showToast]);

  if (error) {
    return (
      <div className={styles.errorState}>
        <div className={styles.errorContent}>
          <i className="fas fa-exclamation-triangle" />
          <h3>Failed to Load Network</h3>
          <p>{error}</p>
          <button
            className={styles.retryButton}
            onClick={() => void handleRefresh()}
          >
            <i className="fas fa-redo" />
            Try Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.networkContent}>
      <div className={styles.graphContainer}>
        <NetworkGraph
          data={networkData}
          loading={loading || updating}
          onNodeSelect={handleNodeSelect}
          focusedPlayer={focusedPlayer}
          controlsOverlay={
            <NetworkControlsOverlay
              filters={filters}
              onFiltersChange={handleFiltersChange}
              loading={updating}
              nodeCount={networkData?.nodes.length ?? 0}
              edgeCount={networkData?.edges.length ?? 0}
              focusedPlayer={focusedPlayer}
              onFocusPlayer={handleFocusPlayer}
            />
          }
        />

        {selectedNode && (
          <NetworkInfo
            selectedNode={selectedNode}
            onClose={() => setSelectedNode(null)}
            onFocusPlayer={handleFocusPlayer}
          />
        )}
      </div>
    </div>
  );
}
