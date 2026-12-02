// public/js/officeMap.js

export function initializeMap() {
  if (!window.L) {
    console.error("Leaflet non caricato");
    return null;
  }

  const map = L.map("map", {
    center: [43.2, 1.3],
    zoom: 10
  });

  const layerGroup = L.featureGroup().addTo(map);
  const drawnItems = L.featureGroup().addTo(map);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap'
  }).addTo(map);

  const drawControl = new L.Control.Draw({
    edit: { featureGroup: drawnItems, edit: true, remove: false },
    draw: false
  });

  map.addControl(drawControl);

  return { map, layerGroup, drawnItems };
}

export function getIconEmoji(point) {
  if (point.icon && point.icon.trim() !== "") {
    return point.icon;
  }

  const cat = (window.CATEGORIES || []).find(
    c => c.name.toUpperCase() === point.category.toUpperCase()
  );

  if (cat && cat.icon) {
    return cat.icon;
  }

  return "🔴";
}

export function createMapUpdater({
  map,
  layerGroup,
  drawnItems,
  points,
  markerMap
}) {
  return function updateMap(filterCategory = "", filterDate = "") {
     console.log("updateMap triggered");
    console.log("updateMap:", {
    filterCategory,
    filterDate,
   
});
    if (!layerGroup || !drawnItems) return;
    layerGroup.clearLayers();
    drawnItems.clearLayers();

     const categories = (window.CATEGORIES || []).map(c => c.name);   // if (!data.length) return;
    // Filtra i punti in base alla categoria selezionata
  const data = (points || []).filter(p => p.coordinates && p.coordinates.length === 2)
                             .filter(p => categories.includes(p.category))
                             .filter(p => !filterCategory || p.category === filterCategory)

                              

                             .filter(p => {
                              if (!filterDate) return true;
                              return p.createdAtISO && p.createdAtISO.startsWith(filterDate);
                            })



  if (!data.length) return;

    const markers = [];

    data.forEach((point) => {
      const category = point.category;
      const iconEmoji = getIconEmoji(point);
      console.log("🔍 OFFICE POINT:", point);
console.log("🧩 OFFICE ATTRIBUTES:", point.attributes);
      console.log("🧪 CREAZIONE GEOJSON OFFICE:", {
          name: point.name,
          serviceType: point.serviceType,
          status: point.status
      });
      const geoJson = {
        type: "Feature",
        geometry: { type: "Point",
        coordinates: point.coordinates 
      },
        properties: {
           _id: point._id, 
           name: point.name || "Senza nome",
            category,
             icon: iconEmoji,
             description: point.description,
             attributes: point.attributes || {},
            status: point.status || "a_collecter",
            serviceType: point.serviceType || "collecter"
    
          }
      };
      console.log("🧪 GEOJSON CREATO:", {
  name: point.name,
  serviceType: point.serviceType,
  status: point.status,
  properties: geoJson.properties
});
      console.log("🧪 GEOJSON PROPERTIES:", geoJson.properties);
      const geoLayer = L.geoJSON(geoJson, {

        pointToLayer: function (feature, latlng) {

            // 🔑 collega marker → id punto
          const markerIcon = new L.divIcon({
            html: `<div class="marker" style="font-size:24px; transition: transform 0.15s;"
             onmouseenter="this.style.transform='scale(1.4)'"
             onmouseleave="this.style.transform='scale(1)'">${feature.properties.icon}</div>`,
            className: "",
          });

            const marker = L.marker(latlng, { icon: markerIcon });
      
           // 🔑 collega id
        marker._pointId = feature.properties._id;
        markerMap[marker._pointId] = marker;
        // 🟢 hover → evidenzia riga
        marker.on('mouseover', function () {
          const row = document.querySelector(`tr[data-id="${marker._pointId}"]`);
          if (row) row.classList.add('highlight-row');
  });

  // 🔵 out → rimuovi highlight
  marker.on('mouseout', function () {
    const row = document.querySelector(`tr[data-id="${marker._pointId}"]`);
    if (row) row.classList.remove('highlight-row');
  });
         return marker; // 🔥 IMPORTANTISSIMO
        },
    // 👇 AGGIUNGI QUESTO
onEachFeature: function (feature, layer) {
  console.log("🔥 ON EACH FEATURE:", feature.properties);

  const [lng, lat] = feature.geometry.coordinates;
  const isMobileService = window.GROUP_TYPE === "mobile-service";
 const status = feature.properties.status || "a_collecter";
 console.log("🔥 FEATURE COMPLETA:", JSON.stringify(feature, null, 2));
console.log("🔥 SERVICE TYPE:", feature.properties?.serviceType);
const serviceType = feature.properties.serviceType;

console.log("🚨 POPUP SERVICE TYPE:", {
    name: feature.properties.name,
    serviceType: serviceType,
    status: feature.properties.status,
    properties: feature.properties
});

console.log("🔎 OFFICE POPUP:", {
    id: feature.properties._id,
    name: feature.properties.name,
    serviceType: feature.properties.serviceType,
    serviceTypeFinal: serviceType,
    status: status
});
let actionHtml = "";
console.log("🚨 POPUP ACTION:", {
  name: feature.properties.name,
  serviceType: serviceType,
  status: status,
  properties: feature.properties
});
if (serviceType === "livrer") {

  if (status === "livre") {

    actionHtml = `
      <button
        class="service-point-btn mt-2 bg-gray-500 hover:bg-gray-600 text-white px-3 py-2 rounded-lg"
        data-id="${feature.properties._id}"
        data-status="livre" 
  data-service-type="livrer">
        ↩ Remettre à livrer
      </button>
    `;

  } else {

    actionHtml = `
      <button
        class="service-point-btn mt-2 bg-blue-500 hover:bg-blue-600 text-white px-3 py-2 rounded-lg"
        data-id="${feature.properties._id}"
        data-status="a_livrer"
        data-service-type="livrer"
        >
        🚚 Livrer
      </button>
    `;

  }

} else {

  if (status === "collecte") {

    actionHtml = `
      <button
        class="service-point-btn mt-2 bg-gray-500 hover:bg-gray-600 text-white px-3 py-2 rounded-lg"
        data-id="${feature.properties._id}"
        data-status="collecte"
        data-service-type="collecter">
        ↩ Remettre à collecter
      </button>
    `;

  } else {

    actionHtml = `
      <button
        class="service-point-btn mt-2 bg-green-500 hover:bg-green-600 text-white px-3 py-2 rounded-lg"
        data-id="${feature.properties._id}"
        data-status="a_collecter"
        data-service-type="collecter">
        ✓ Collecter
      </button>
    `;

  }
}
      
    // 👇 ICI, FUORI DAL TEMPLATE
    let statusLabel = status;

   if (serviceType === "livrer") {
      statusLabel = status === "livre"
        ? "✓ Livré"
        : "🟠 À livrer";
    } else {
      statusLabel = status === "collecte"
        ? "✓ Collecté"
        : "🟠 À collecter";
    }

    const isObservation = window.GROUP_TYPE === "observation";

const escapeHtml = value => {
  const div = document.createElement("div");
  div.textContent = String(value);
  return div.innerHTML;
};

const attributesHtml = Object.entries(
  feature.properties.attributes || {}
)
  .filter(([key, value]) =>
    value !== null &&
    value !== undefined &&
    value !== ""
  )
  .map(([key, value]) => {

 const field = (window.OBSERVATION_FIELDS || [])
  .find(field => field.name === key);

const label = key.replace(/_/g, " ");

const formattedLabel = field
  ? field.label
  : label.charAt(0).toUpperCase() + label.slice(1);

    const formattedValue =
      typeof value === "boolean"
        ? (value ? "Oui" : "Non")
        : value;

    return `
      <strong>${escapeHtml(formattedLabel)} :</strong>
      ${escapeHtml(formattedValue)}<br>
    `;
  })
  .join("");

layer.bindPopup(`
  <div style="min-width:200px">

   <strong>
  ${escapeHtml(feature.properties.icon || "📍")}
  ${escapeHtml(feature.properties.name)}
</strong><br>
    Catégorie : ${escapeHtml(feature.properties.category || "Sans")}<br>

    ${isObservation && attributesHtml ? `
      <hr style="margin:8px 0">
      ${attributesHtml}
      <hr style="margin:8px 0">
    ` : ""}

    Description :
    ${escapeHtml(feature.properties.description || "Sans description")}<br>

    ${isMobileService ? `
      Statut: <strong>${statusLabel}</strong><br>
    ` : ""}

    ${!isObservation ? `
      Lat: ${lat.toFixed(5)}, Lng: ${lng.toFixed(5)}
    ` : ""}

    ${isMobileService ? actionHtml : ""}

  </div>
`);

}

    }).addTo(drawnItems);

      geoLayer.eachLayer((m) => markers.push(m));
    });

    if (markers.length === 1) {
      map.setView(markers[0].getLatLng(), 12);
    } else if (markers.length > 1) {
      const bounds = L.latLngBounds(markers.map(m => m.getLatLng()));
      map.fitBounds(bounds, { padding: [30, 30] });
    }
      
  };
}