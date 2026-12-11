
// public/js/mapLayers.js
import { initIgnLayers } from "./layers/ignLayers.js";
const layers = {};

export async function loadBaseLayers(map) {
  initIgnLayers(map);
}

export function getLayer(name) {
  return layers[name];
}