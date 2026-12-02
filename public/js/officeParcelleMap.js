
// officeParcelleMap.js

export function initializeOfficeParcelleMap() {
  if (!window.L) {
    console.error("Leaflet non caricato");
    return null;
  }

  const map = L.map("map", {
    center: [43.2, 1.30],
    zoom: 10
  });

  const layerGroup = L.featureGroup().addTo(map);
  const drawnItems = L.featureGroup().addTo(map);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution:
      '&copy; <a href="http://www.openstreetmap.org/copyright">OpenStreetMap</a>'
  }).addTo(map);

  const drawControl = new L.Control.Draw({
    edit: {
      featureGroup: drawnItems,
      edit: false,
      remove: false
    },
    draw: false
  });

  map.addControl(drawControl);

  return { map, layerGroup, drawnItems };
}

import { getParcelleEmoji } from "./officeParcelleInsights.js";

export function createParcelleMapUpdater(map, layerGroup, drawnItems, parcelLayers) {

  function getColorForCategory(cat, colorMap, defaultColors, colorIndexRef) {
    if (!colorMap[cat]) {
      colorMap[cat] =
        defaultColors[colorIndexRef.index % defaultColors.length];
      colorIndexRef.index++;
    }
    return colorMap[cat];
  }

  async function updateMap(parcelles) {
    console.log("updateMap triggered");

    layerGroup.clearLayers();
    drawnItems.clearLayers();

    if (!Array.isArray(parcelles) || parcelles.length === 0) return;

    const polygons = [];
    const defaultColors = [
      "red", "green", "orange", "yellow",
      "violet", "black", "grey", "blue"
    ];
    const colorMap = {};
    const colorIndexRef = { index: 0 };

    parcelles.forEach(parcelle => {
      const cat = parcelle.category || "";
      getColorForCategory(cat, colorMap, defaultColors, colorIndexRef);
    });

    console.log("🖌️ Mappa colori categorie:", colorMap);

    parcelles.forEach(parcelle => {
      if (
        !parcelle.coordinates ||
        !Array.isArray(parcelle.coordinates) ||
        parcelle.coordinates.length === 0
      ) {
        console.warn("Geometria non valida:", parcelle);
        return;
      }

      const geoJson = {
        type: "Feature",
        geometry: {
          type: "Polygon",
          coordinates: parcelle.coordinates
        },
        properties: {
          _id: parcelle._id,
          name: parcelle.name || "Sans nom",
          category: parcelle.category || "Sans category"
        }
      };

      const category = geoJson.properties.category || "";
      const color = colorMap[category] || "blue";

      const geoLayer = L.geoJSON(geoJson, {
        style: {
          color,
          fillColor: color,
          weight: 2,
          opacity: 0.7,
          fillOpacity: 0.2
        },

        onEachFeature: function (feature, layer) {
          const popupContent = `
            <div>
              <strong>${feature.properties.name}</strong><br>
              Catégorie: ${feature.properties.category}<br>
              Utilisateur: ${feature.properties.user}
            </div>
          `;

          layer.bindPopup(popupContent);
          layer._parcelleId = feature.properties._id;

          layer.on("mouseover", function () {
            const row = document.querySelector(
              `#main-table tbody tr[data-id="${layer._parcelleId}"]`
            );
            if (row) row.classList.add("row-highlight");
          });

          layer.on("mouseout", function () {
            const row = document.querySelector(
              `#main-table tbody tr[data-id="${layer._parcelleId}"]`
            );
            if (row) row.classList.remove("row-highlight");
          });
        }
      }).addTo(drawnItems);

      geoLayer.eachLayer(layer => {
        parcelLayers[layer._parcelleId] = layer;

        if (layer.getBounds) {
          polygons.push(layer.getBounds());
        }
      });

      const coords = parcelle.geometry?.coordinates || parcelle.coordinates;

      if (!coords || !Array.isArray(coords) || coords.length === 0) return;

      function addMarker(lat, lng) {
        const emoji = getParcelleEmoji(parcelle);

        L.marker([lat, lng], {
          icon: L.divIcon({
            html: `<div style="font-size:22px;">${emoji}</div>`,
            className: "emoji-marker",
            iconSize: [24, 24],
            iconAnchor: [12, 12]
          })
        }).addTo(layerGroup);
      }

      if (Array.isArray(coords[0][0])) {
        coords.forEach(ring => {
          ring.forEach(coord => {
            const [lng, lat] = coord;
            addMarker(lat, lng);
          });
        });
      } else if (coords.length === 2) {
        const [lng, lat] = coords;
        addMarker(lat, lng);
      }
    });

    if (polygons.length === 1) {
      map.fitBounds(polygons[0], { padding: [30, 30] });
    } else if (polygons.length > 1) {
      const bounds = L.latLngBounds([]);
      polygons.forEach(b => bounds.extend(b));
      map.fitBounds(bounds, { padding: [30, 30] });
    }
  }

  return updateMap;
}