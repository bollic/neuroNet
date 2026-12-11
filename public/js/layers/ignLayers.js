// public/js/layers/ignLayers.js

export function initIgnLayers(map) {

  const url = "https://data.geopf.fr/wms-r/wms";

  const configs = [
    {
      checkbox: "toggle-ign-ortho",
      layer: "ORTHOIMAGERY.ORTHOPHOTOS",
      format: "image/jpeg",
      transparent: false,
      opacity: 1,
      zIndex: 10
    },
    {
      checkbox: "toggle-ign-cadastre",
      layer: "CADASTRALPARCELS.PARCELLAIRE_EXPRESS",
      opacity: 1,
      zIndex: 14
    },
    {
      checkbox: "toggle-ign-rpg",
      layer: "LANDUSE.AGRICULTURE.LATEST",
      opacity: 0.6,
      zIndex: 11
    },
    {
      checkbox: "toggle-ign-hydro",
      layer: "HYDROGRAPHY.BCAE.2026",
      opacity: 1,
      zIndex: 13
    }
  ];

  configs.forEach(config => {

    const checkbox = document.getElementById(config.checkbox);

    if (!checkbox) return;

    const layer = L.tileLayer.wms(url, {
      layers: config.layer,
      format: config.format || "image/png",
      transparent: config.transparent ?? true,
      opacity: config.opacity,
      version: "1.3.0",
      attribution: "© IGN – Géoplateforme",
      maxZoom: 20,
      zIndex: config.zIndex
    });

    checkbox.addEventListener("change", () => {

      if (checkbox.checked) {
        map.addLayer(layer);
      } else {
        map.removeLayer(layer);
      }

    });

    if (checkbox.checked) {
      map.addLayer(layer);
    }

  });

  const ignRoads = L.tileLayer(
  "https://data.geopf.fr/wmts" +
  "?SERVICE=WMTS" +
  "&VERSION=1.0.0" +
  "&REQUEST=GetTile" +
  "&LAYER=TRANSPORTNETWORKS.ROADS" +
  "&STYLE=normal" +
  "&FORMAT=image/png" +
  "&TILEMATRIXSET=PM" +
  "&TILEMATRIX={z}" +
  "&TILEROW={y}" +
  "&TILECOL={x}",
  {
    attribution: "© IGN – Géoplateforme",
    maxZoom: 20,
    zIndex: 13
  }
);

document
  .getElementById("toggle-ign-roads")
  ?.addEventListener("change", e => {
    if (e.target.checked) {
      map.addLayer(ignRoads);
    } else {
      map.removeLayer(ignRoads);
    }
  });


const ignBuildings = L.tileLayer(
  "https://data.geopf.fr/wmts" +
  "?SERVICE=WMTS" +
  "&VERSION=1.0.0" +
  "&REQUEST=GetTile" +
  "&LAYER=BUILDINGS.BUILDINGS" +
  "&STYLE=normal" +
  "&FORMAT=image/png" +
  "&TILEMATRIXSET=PM" +
  "&TILEMATRIX={z}" +
  "&TILEROW={y}" +
  "&TILECOL={x}",
  {
    attribution: "© IGN – Géoplateforme",
    minZoom: 14,
    maxNativeZoom: 18,
    maxZoom: 20,
    opacity: 0.8,
    zIndex: 12
  }
);

document
  .getElementById("toggle-ign-buildings")
  ?.addEventListener("change", e => {
    if (e.target.checked) {
      map.addLayer(ignBuildings);
    } else {
      map.removeLayer(ignBuildings);
    }
  });

}