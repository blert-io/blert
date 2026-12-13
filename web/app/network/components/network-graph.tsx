'use client';

import Graph from 'graphology';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import Sigma, { DEFAULT_STYLES } from 'sigma';

import Card from '@/components/card';

import { NetworkData, SelectedNode } from '../network-content';

import styles from './network-graph.module.scss';

function hashString(str: string) {
  let hash = 5381;
  let i = str.length;

  while (i) {
    hash = (hash * 33) ^ str.charCodeAt(--i);
  }
  return hash >>> 0;
}

function minMax(values: Iterable<number>): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const value of values) {
    if (value < min) {
      min = value;
    }
    if (value > max) {
      max = value;
    }
  }
  return min === Infinity ? [0, 0] : [min, max];
}

const NODE_CENTER_X = 0;
const NODE_CENTER_Y = 0;
const BASE_RADIUS = 350;
const JITTER_FACTOR = 150;
const TOOLTIP_OFFSET = 10;
const TOOLTIP_MARGIN = 8;

type GraphPalette = {
  focusedNode: string;
  connectedNode: string;
  defaultNode: string;
  dimmedNode: string;
  defaultLabel: string;
  defaultEdge: string;
  labelBackdrop: string;
};

const FALLBACK_PALETTE: GraphPalette = {
  focusedNode: '#5865f2',
  connectedNode: '#2dc770',
  defaultNode: '#8286b0',
  dimmedNode: '#4b4e6d',
  defaultLabel: '#c3c7c9',
  defaultEdge: 'rgba(75, 78, 109, 0.65)',
  labelBackdrop: '#1b1c25',
};

function readCssRgb(
  computed: CSSStyleDeclaration,
  baseVar: string,
  fallback: string,
  alpha?: number,
): string {
  const raw = computed.getPropertyValue(baseVar).trim();
  if (raw === '') {
    return fallback;
  }
  return alpha !== undefined ? `rgba(${raw}, ${alpha})` : `rgb(${raw})`;
}

function readGraphPalette(): GraphPalette {
  if (typeof window === 'undefined') {
    return FALLBACK_PALETTE;
  }
  const computed = getComputedStyle(document.documentElement);
  return {
    focusedNode: readCssRgb(
      computed,
      '--blert-purple-base',
      FALLBACK_PALETTE.focusedNode,
    ),
    connectedNode: readCssRgb(
      computed,
      '--blert-green-base',
      FALLBACK_PALETTE.connectedNode,
    ),
    defaultNode: readCssRgb(
      computed,
      '--blert-font-color-secondary-base',
      FALLBACK_PALETTE.defaultNode,
    ),
    dimmedNode: readCssRgb(
      computed,
      '--blert-divider-color-base',
      FALLBACK_PALETTE.dimmedNode,
    ),
    defaultLabel: readCssRgb(
      computed,
      '--blert-font-color-primary-base',
      FALLBACK_PALETTE.defaultLabel,
    ),
    defaultEdge: readCssRgb(
      computed,
      '--blert-divider-color-base',
      FALLBACK_PALETTE.defaultEdge,
      0.65,
    ),
    labelBackdrop: readCssRgb(
      computed,
      '--blert-panel-background-color-base',
      FALLBACK_PALETTE.labelBackdrop,
    ),
  };
}

function applyGraphStyles(
  graph: Graph,
  focusedPlayer: string | null,
  palette: GraphPalette,
): string | null {
  const focus = focusedPlayer?.trim().toLowerCase() ?? null;
  let focusedNodeKey: string | null = null;

  if (focus !== null && focus !== '') {
    graph.forEachNode((node) => {
      if (focusedNodeKey === null && node.toLowerCase() === focus) {
        focusedNodeKey = node;
      }
    });
  }

  const focusedNeighbors =
    focusedNodeKey !== null
      ? new Set(graph.neighbors(focusedNodeKey))
      : new Set<string>();

  graph.updateEachNodeAttributes(
    (node, attributes) => {
      let color = palette.defaultNode;
      let labelColor = palette.defaultLabel;

      if (focusedNodeKey !== null) {
        if (node === focusedNodeKey) {
          color = palette.focusedNode;
          labelColor = palette.focusedNode;
        } else if (focusedNeighbors.has(node)) {
          color = palette.connectedNode;
          labelColor = palette.connectedNode;
        } else {
          color = palette.dimmedNode;
          labelColor = palette.defaultLabel;
        }
      }

      return {
        ...attributes,
        color,
        labelColor,
        backdropColor: palette.labelBackdrop,
      };
    },
    { attributes: ['color', 'labelColor', 'backdropColor'] },
  );

  graph.updateEachEdgeAttributes(
    (_edge, attributes, source, target) => {
      const baseSize =
        typeof attributes.baseSize === 'number'
          ? attributes.baseSize
          : typeof attributes.size === 'number'
            ? attributes.size
            : 1;
      const isConnectedToFocus =
        focusedNodeKey !== null &&
        (source === focusedNodeKey || target === focusedNodeKey);

      return {
        ...attributes,
        color: isConnectedToFocus ? palette.connectedNode : palette.defaultEdge,
        size: isConnectedToFocus ? baseSize * 1.5 : baseSize,
      };
    },
    { attributes: ['color', 'size'] },
  );

  return focusedNodeKey;
}

/** Generates a fast, unoptimized graph for immediate display. */
function createBasicGraph(networkData: NetworkData): Graph {
  const graph = new Graph();

  const nodeConnections = new Map<string, number>();
  for (const edge of networkData.edges) {
    nodeConnections.set(
      edge.source,
      (nodeConnections.get(edge.source) ?? 0) + 1,
    );
    nodeConnections.set(
      edge.target,
      (nodeConnections.get(edge.target) ?? 0) + 1,
    );
  }

  const [minConnections, maxConnections] = minMax(nodeConnections.values());
  const connectionRange = maxConnections - minConnections || 1;
  const nodeCount = networkData.nodes.length || 1;

  networkData.nodes.forEach((node, i) => {
    const connections = nodeConnections.get(node) ?? 0;
    const normalizedSize = (connections - minConnections) / connectionRange;
    const size = 3 + normalizedSize * 12;

    const h = hashString(node);
    const angle = (2 * Math.PI * i) / nodeCount;
    const radius = BASE_RADIUS + (h % JITTER_FACTOR);

    graph.addNode(node, {
      label: node,
      size,
      originalSize: size,
      connections,
      x: NODE_CENTER_X + radius * Math.cos(angle),
      y: NODE_CENTER_Y + radius * Math.sin(angle),
    });
  });

  const [minWeight, maxWeight] = minMax(
    networkData.edges.map((edge) => edge.value),
  );
  const weightRange = maxWeight - minWeight || 1;

  for (const edge of networkData.edges) {
    if (graph.hasNode(edge.source) && graph.hasNode(edge.target)) {
      const normalizedWeight = (edge.value - minWeight) / weightRange;
      const baseSize = 0.5 + normalizedWeight * 2;

      graph.addEdge(edge.source, edge.target, {
        weight: edge.value,
        baseSize,
        size: baseSize,
      });
    }
  }

  return graph;
}

type NetworkGraphProps = {
  data: NetworkData | null;
  loading: boolean;
  onNodeSelect: (nodeData: SelectedNode) => void;
  focusedPlayer: string | null;
  controlsOverlay?: React.ReactNode;
};

type GraphNodeData = {
  key: string;
  attributes: object;
};

type GraphEdgeData = {
  key: string;
  source: string;
  target: string;
  attributes: object;
};

type LayoutWorkerMessage = {
  success: boolean;
  graphData: {
    nodes: GraphNodeData[];
    edges: GraphEdgeData[];
  };
  error?: string;
};

type EdgeTooltipData = {
  x: number;
  y: number;
  source: string;
  target: string;
  weight: number;
};

export default function NetworkGraph({
  data,
  loading,
  onNodeSelect,
  focusedPlayer,
  controlsOverlay,
}: NetworkGraphProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const sigmaRef = useRef<Sigma | null>(null);
  const graphRef = useRef<Graph | null>(null);
  const [palette, setPalette] = useState<GraphPalette>(readGraphPalette);
  const [edgeTooltip, setEdgeTooltip] = useState<EdgeTooltipData | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{
    left: number;
    top: number;
  } | null>(null);

  const focusedPlayerRef = useRef(focusedPlayer);
  focusedPlayerRef.current = focusedPlayer;
  const paletteRef = useRef(palette);
  paletteRef.current = palette;
  const prevFocusedPlayerRef = useRef<string | null>(focusedPlayer);

  // Re-read resolved theme colors whenever `<html data-theme>` changes.
  useEffect(() => {
    setPalette(readGraphPalette());
    const observer = new MutationObserver(() => {
      setPalette(readGraphPalette());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  const panToNode = useCallback((sigma: Sigma, nodeKey: string) => {
    const displayData = sigma.getNodeDisplayData(nodeKey);
    if (displayData === undefined) {
      return;
    }
    const camera = sigma.getCamera();
    void camera.animate(
      {
        x: displayData.x,
        y: displayData.y,
        ratio: Math.min(camera.getState().ratio, 0.35),
      },
      { duration: 400 },
    );
  }, []);

  const handleNodeClick = useCallback(
    (event: { node: string }) => {
      const nodeId = event.node;
      const graph = graphRef.current;

      if (!graph || !data) {
        return;
      }

      const connections = graph.neighbors(nodeId);
      const nodeConnections = connections.length;

      const neighbors = connections
        .map((neighborId) => {
          let edgeKey: string | undefined;

          if (graph.hasEdge(nodeId, neighborId)) {
            edgeKey = graph.edge(nodeId, neighborId);
          } else if (graph.hasEdge(neighborId, nodeId)) {
            edgeKey = graph.edge(neighborId, nodeId);
          }

          if (!edgeKey) {
            console.warn(
              `Could not find edge between ${nodeId} and ${neighborId}`,
            );
            return {
              username: neighborId,
              edgeCount: 0,
            };
          }

          return {
            username: neighborId,
            edgeCount: graph.getEdgeAttribute(edgeKey, 'weight') as number,
          };
        })
        .sort((a, b) => b.edgeCount - a.edgeCount);

      const nodeData: SelectedNode = {
        username: nodeId,
        connections: nodeConnections,
        neighbors,
      };

      onNodeSelect(nodeData);
    },
    [data, onNodeSelect],
  );

  const handleEdgeEnter = useCallback(
    (event: { edge: string; event: { x: number; y: number } }) => {
      const graph = graphRef.current;
      if (!graph) {
        return;
      }

      const edgeId = event.edge;
      const source = graph.source(edgeId);
      const target = graph.target(edgeId);
      const weight = graph.getEdgeAttribute(edgeId, 'weight') as number;

      setEdgeTooltip({
        x: event.event.x,
        y: event.event.y,
        source,
        target,
        weight,
      });
    },
    [],
  );

  const handleEdgeLeave = useCallback(() => {
    setEdgeTooltip(null);
    setTooltipPos(null);
  }, []);

  // Clamp edge tooltip inside the graph card so it never clips near edges.
  useLayoutEffect(() => {
    const containerEl = containerRef.current;
    const cardEl = containerEl?.parentElement ?? null;
    if (
      edgeTooltip === null ||
      containerEl === null ||
      cardEl === null ||
      tooltipRef.current === null
    ) {
      return;
    }

    const cardRect = cardEl.getBoundingClientRect();
    const containerRect = containerEl.getBoundingClientRect();
    const tooltipRect = tooltipRef.current.getBoundingClientRect();

    const anchorX = containerRect.left - cardRect.left + edgeTooltip.x;
    const anchorY = containerRect.top - cardRect.top + edgeTooltip.y;

    let left = anchorX + TOOLTIP_OFFSET;
    if (left + tooltipRect.width > cardRect.width - TOOLTIP_MARGIN) {
      left = anchorX - tooltipRect.width - TOOLTIP_OFFSET;
    }
    left = Math.max(
      TOOLTIP_MARGIN,
      Math.min(left, cardRect.width - tooltipRect.width - TOOLTIP_MARGIN),
    );

    let top = anchorY - TOOLTIP_OFFSET;
    if (top + tooltipRect.height > cardRect.height - TOOLTIP_MARGIN) {
      top = anchorY - tooltipRect.height - TOOLTIP_OFFSET;
    }
    top = Math.max(
      TOOLTIP_MARGIN,
      Math.min(top, cardRect.height - tooltipRect.height - TOOLTIP_MARGIN),
    );

    setTooltipPos({ left, top });
  }, [edgeTooltip]);

  useEffect(() => {
    if (!containerRef.current || !data || data.nodes.length === 0) {
      return;
    }

    let cancelled = false;
    let worker: Worker | null = null;

    const basicGraph = createBasicGraph(data);
    applyGraphStyles(basicGraph, focusedPlayerRef.current, paletteRef.current);
    graphRef.current = basicGraph;

    const sigma = new Sigma(basicGraph, containerRef.current, {
      styles: {
        nodes: [
          DEFAULT_STYLES.nodes,
          {
            labelColor: { attribute: 'labelColor' },
            backdropColor: { attribute: 'backdropColor' },
            labelSize: 14,
            labelFont: 'Arial, sans-serif',
          },
        ],
      },
      settings: {
        enableEdgeEvents: true,
        enableCameraMouseRotation: false,
      },
    });

    sigma.on('clickNode', handleNodeClick);
    sigma.on('enterEdge', handleEdgeEnter);
    sigma.on('leaveEdge', handleEdgeLeave);
    sigmaRef.current = sigma;

    try {
      worker = new Worker('/scripts/graph-layout-worker.js', {
        type: 'module',
      });

      worker.onmessage = (e: MessageEvent<LayoutWorkerMessage>) => {
        worker?.terminate();
        worker = null;

        if (cancelled || sigmaRef.current !== sigma) {
          return;
        }

        const { success, graphData, error } = e.data;
        if (!success) {
          console.error('Layout worker failed:', error);
          return;
        }

        const optimizedGraph = new Graph();
        for (const nodeData of graphData.nodes) {
          optimizedGraph.addNode(nodeData.key, nodeData.attributes);
        }
        for (const edgeData of graphData.edges) {
          optimizedGraph.addEdge(
            edgeData.source,
            edgeData.target,
            edgeData.attributes,
          );
        }

        const focusedNodeKey = applyGraphStyles(
          optimizedGraph,
          focusedPlayerRef.current,
          paletteRef.current,
        );
        sigma.setGraph(optimizedGraph);
        graphRef.current = optimizedGraph;

        if (focusedNodeKey !== null) {
          panToNode(sigma, focusedNodeKey);
        }
      };

      worker.onerror = (error) => {
        console.error('Layout worker failed:', error.message);
        worker?.terminate();
        worker = null;
      };

      worker.postMessage({ networkData: data });
    } catch (error) {
      console.error('Layout worker failed:', error);
      worker?.terminate();
      worker = null;
    }

    return () => {
      cancelled = true;
      worker?.terminate();
      worker = null;
      if (sigmaRef.current === sigma) {
        sigma.kill();
        sigmaRef.current = null;
      }
      graphRef.current = null;
    };
  }, [data, handleNodeClick, handleEdgeEnter, handleEdgeLeave, panToNode]);

  // Update node/edge colors and pan to focused player in-place without
  // tearing down Sigma or re-running ForceAtlas2.
  useEffect(() => {
    const focusChanged = prevFocusedPlayerRef.current !== focusedPlayer;
    prevFocusedPlayerRef.current = focusedPlayer;

    const sigma = sigmaRef.current;
    const graph = graphRef.current;
    if (sigma === null || graph === null) {
      return;
    }

    const focusedNodeKey = applyGraphStyles(graph, focusedPlayer, palette);

    if (focusChanged && focusedNodeKey !== null) {
      panToNode(sigma, focusedNodeKey);
    }
  }, [focusedPlayer, palette, panToNode]);

  if (!data && loading) {
    return (
      <Card className={styles.graphCard}>
        {controlsOverlay}
        <div className={styles.loadingState}>
          <div className={styles.loadingIndicator}>
            <i className="fas fa-spinner fa-spin" />
            <span>Loading network data...</span>
          </div>
        </div>
      </Card>
    );
  }

  if (!data || data.nodes.length === 0) {
    return (
      <Card className={styles.graphCard}>
        {controlsOverlay}
        <div className={styles.emptyState}>
          <i className="fas fa-project-diagram" />
          <h3>No Network Data</h3>
          <p>Try adjusting your filters to find player connections.</p>
        </div>
      </Card>
    );
  }

  return (
    <Card className={styles.graphCard}>
      {controlsOverlay}
      {/* Keyed so React never reuses this node for other content.
          Sigma's kill() empties its container, including any React elements. */}
      <div key="sigma" className={styles.sigmaContainer} ref={containerRef} />

      {loading && (
        <div className={styles.loadingOverlay}>
          <div className={styles.loadingIndicator}>
            <i className="fas fa-spinner fa-spin" />
            <span>Updating...</span>
          </div>
        </div>
      )}

      {edgeTooltip && (
        <div
          ref={tooltipRef}
          className={styles.edgeTooltip}
          style={{
            left: tooltipPos?.left ?? edgeTooltip.x + TOOLTIP_OFFSET,
            top: tooltipPos?.top ?? edgeTooltip.y - TOOLTIP_OFFSET,
            visibility: tooltipPos === null ? 'hidden' : 'visible',
          }}
        >
          <div className={styles.tooltipHeader}>
            <i className="fas fa-link" />
            <span>Partnership</span>
          </div>
          <div className={styles.tooltipContent}>
            <div className={styles.playerPair}>
              <span className={styles.playerName}>{edgeTooltip.source}</span>
              <i className="fas fa-arrows-alt-h" />
              <span className={styles.playerName}>{edgeTooltip.target}</span>
            </div>
            <div className={styles.raidCount}>
              <i className="fas fa-shield-alt" />
              <span>
                {edgeTooltip.weight.toLocaleString()} raid
                {edgeTooltip.weight === 1 ? '' : 's'} together
              </span>
            </div>
          </div>
        </div>
      )}

      <div className={styles.focusLegend}>
        <div className={styles.legendItem}>
          <div
            className={styles.legendColor}
            style={{ backgroundColor: 'var(--blert-purple)' }}
          />
          <span>Focused Player</span>
        </div>
        <div className={styles.legendItem}>
          <div
            className={styles.legendColor}
            style={{ backgroundColor: 'var(--blert-green)' }}
          />
          <span>Connected Players</span>
        </div>
        <div className={styles.legendItem}>
          <div
            className={styles.legendColor}
            style={{ backgroundColor: 'var(--blert-divider-color)' }}
          />
          <span>Other Players</span>
        </div>
      </div>
    </Card>
  );
}
