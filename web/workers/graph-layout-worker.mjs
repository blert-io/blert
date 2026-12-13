// Web Worker for graph layout processing.
import Graph from 'graphology';
import { inferSettings, assign } from 'graphology-layout-forceatlas2';

function minMax(values) {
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

self.onmessage = function (e) {
  const { networkData } = e.data;

  function hashString(str) {
    let hash = 5381;
    let i = str.length;

    while (i) {
      hash = (hash * 33) ^ str.charCodeAt(--i);
    }

    return hash >>> 0;
  }

  try {
    const graph = new Graph();

    const nodeConnections = new Map();
    networkData.edges.forEach((edge) => {
      nodeConnections.set(
        edge.source,
        (nodeConnections.get(edge.source) || 0) + 1,
      );
      nodeConnections.set(
        edge.target,
        (nodeConnections.get(edge.target) || 0) + 1,
      );
    });

    const [minConnections, maxConnections] = minMax(nodeConnections.values());
    const connectionRange = maxConnections - minConnections || 1;

    const NODE_CENTER_X = 0;
    const NODE_CENTER_Y = 0;
    const BASE_RADIUS = 350;
    const JITTER_FACTOR = 150;

    const N = networkData.nodes.length;

    networkData.nodes.forEach((node, i) => {
      const connections = nodeConnections.get(node) || 0;
      const normalizedSize = (connections - minConnections) / connectionRange;
      const size = 3 + normalizedSize * 12;

      const h = hashString(node);
      const angle = (2 * Math.PI * i) / N;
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

    networkData.edges.forEach((edge) => {
      if (graph.hasNode(edge.source) && graph.hasNode(edge.target)) {
        const normalizedWeight = (edge.value - minWeight) / weightRange;
        const baseSize = 0.5 + normalizedWeight * 2;

        graph.addEdge(edge.source, edge.target, {
          weight: edge.value,
          baseSize,
          size: baseSize,
        });
      }
    });

    const settings = inferSettings(graph);
    assign(graph, {
      iterations: 50,
      settings: {
        ...settings,
        gravity: 1.5,
        strongGravityMode: true,
        slowDown: 1,
        scalingRatio: 1,
        barnesHutOptimize: true,
        outboundAttractionDistribution: false,
        linLogMode: false,
        adjustSizes: false,
        edgeWeightInfluence: 1.2,
      },
    });

    const graphData = {
      nodes: [],
      edges: [],
    };

    graph.forEachNode((node, attributes) => {
      graphData.nodes.push({
        key: node,
        attributes: { ...attributes },
      });
    });

    graph.forEachEdge((edge, attributes, source, target) => {
      graphData.edges.push({
        key: edge,
        source,
        target,
        attributes: { ...attributes },
      });
    });

    self.postMessage({
      success: true,
      graphData,
    });
  } catch (error) {
    self.postMessage({
      success: false,
      error: error.message,
    });
  }
};
