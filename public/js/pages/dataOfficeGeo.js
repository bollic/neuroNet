// public/js/pages/dataOfficeGeo.js
import { createCategoryRow, initEmojiPicker, initCategoryButtons, initCategorySave } from '/js/features/categories/officeCategories.js';
import { initializeMap, getIconEmoji, createMapUpdater } from '../officeMap.js';
import { createOfficeTable, initOfficeDataTable, initOfficeTableHover, initOfficeTableFilters } from '../officeTable.js';
import { loadBaseLayers } from "../mapLayers.js";

document.addEventListener("DOMContentLoaded", async function () {
  let map;
  let layerGroup;
  let drawnItems;

  let points = window.POINTS || [];
    const list = document.getElementById("category-list");
    initEmojiPicker();
    initCategoryButtons();
        initCategorySave(() => {
          updateMap();
        });
// Popola le categorie esistenti
if (window.CATEGORIES && list) {
  window.CATEGORIES.forEach((c, i) => {
    const row = createCategoryRow(c, i);
    list.appendChild(row);
  });
}

const markerMap = {};

  document.addEventListener("click", async (e) => {

  const btn = e.target.closest(".service-point-btn");

  if (!btn) return;

  const pointId = btn.dataset.id;
const serviceType = btn.dataset.serviceType;

console.log("🚚 Service:", serviceType, "Point:", pointId);

  if (!pointId) return;

  try {

    btn.disabled = true;
    btn.textContent = "⏳...";
console.log("🚚/📦 CLICK ACTION:", {
    pointId,
    serviceType: btn.dataset.serviceType,
    status: btn.dataset.status,
    route: btn.dataset.serviceType === "livrer"
        ? `/points/${pointId}/livrer`
        : `/points/${pointId}/collect`
});
const route = serviceType === "livrer"
  ? `/points/${pointId}/livrer`
  : `/points/${pointId}/collect`;

const response = await fetch(
  route,
  {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    credentials: "include"
  }
);
    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(
       result.message ||
  (serviceType === "livrer"
    ? "Erreur lors de la livraison"
    : "Erreur lors de la collecte")
      );
    }

    
    console.log("✅ Nouveau statut:", result.status);

    // Met à jour le point localement
    const point = points.find(
      p => String(p._id) === String(pointId)
    );

        if (point) {
            point.status = result.status;
          }

    // Ferme le popup
  //  map.closePopup();

    // Actualise la carte
    updateMap();
          // Rouvre le popup du même point avec son nouveau statut
setTimeout(() => {
    const marker = markerMap[pointId];

    if (marker) {
        marker.openPopup();
    }
}, 50);
  } catch (err) {

     console.error("❌ Erreur service:", err);

        btn.disabled = false;

        btn.textContent =
          serviceType === "livrer"
            ? "🚚 Livrer"
            : "✓ Collecter";

      alert(
          serviceType === "livrer"
            ? "Impossible de marquer le point comme livré."
            : "Impossible de marquer le point comme collecté."
        );
  }

});
  // ========================
  // Inizializzazione mappa
  // ========================
 // initializeMap();
({ map, layerGroup, drawnItems } = initializeMap() || {});
      if (!map) return;

      try {
        await loadBaseLayers(map);
      } catch (err) {
        console.error("Erreur initialisation layers IGN:", err);
      }
const updateMap = createMapUpdater({
  map,
  layerGroup,
  drawnItems,
  points,
  markerMap
});

setTimeout(() => {
  map.invalidateSize();
  updateMap();
}, 200);
    // ===============================
  // 🔄 QUANDO IL RESPONABILE PREME start-tracking
  // ===============================
  //document.getElementById('start-tracking')
 const startTrackingBtn = document.getElementById('start-tracking');
let watchId = null;

      if (startTrackingBtn) {

        startTrackingBtn.addEventListener('click', async () => {

          if (watchId !== null) return;

          // 1️⃣ Avvia la tournée sul server
          try {

            const response = await fetch('/start-tournee', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json'
              },
              credentials: 'include'
            });

            const result = await response.json();

            if (!result.success) {
              console.error("❌ Impossible de démarrer la tournée");
              return;
            }

            console.log("🚚 Tournée démarrée:", result.tournee);
          
                  // 🔄 Ricarica la pagina:
            // EJS vedrà tournee.active = true
            // e mostrerà "Arrêter la tournée"
            window.location.reload();
          } catch (err) {

            console.error("❌ Erreur /start-tournee:", err);
            return;

          }

          // 2️⃣ Solo dopo avvia il GPS
          watchId = navigator.geolocation.watchPosition(

            async pos => {

              const lat = pos.coords.latitude;
              const lng = pos.coords.longitude;

              await fetch('/update-driver-position', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json'
                },
                credentials: 'include',
                body: JSON.stringify({ lat, lng })
              });

            },

            console.error,

            {
              enableHighAccuracy: true
            }

          );

        });

      }

 const stopTrackingBtn = document.getElementById('stop-tracking');


      if (stopTrackingBtn) {

        stopTrackingBtn.addEventListener('click', async () => {

       // 1️⃣ Ferma il GPS nel browser
              if (watchId !== null) {
                navigator.geolocation.clearWatch(watchId);
                watchId = null;
                console.log("📍 GPS arrêté");
              }
          // 2️⃣ Ferma la tournée sul server
          try {

            const response = await fetch('/stop-tournee', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json'
              },
              credentials: 'include'
            });

            const result = await response.json();

            if (!result.success) {
              console.error("❌ Impossible d'arrêter la tournée");
              return;
            }

            console.log("🚚 Tournée arrêtée:", result.tournee);
                      // 3️⃣ Ricarica la pagina
             window.location.reload();
          } catch (err) {

            console.error("❌ Erreur /stop-tournee:", err);
            return;

          }

          // 2️⃣ Solo dopo avvia il GPS
   /*       watchId = navigator.geolocation.watchPosition(

            async pos => {

              const lat = pos.coords.latitude;
              const lng = pos.coords.longitude;

              await fetch('/update-driver-position', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json'
                },
                credentials: 'include',
                body: JSON.stringify({ lat, lng })
              });

            },

            console.error,

            {
              enableHighAccuracy: true
            }

          );
*/
        });

      }
  // ===============================
  // 🔄 AGGIORNA categorie (submit)
  // ===============================
// ========================
// 🧩 Emoji Picker Element
// ========================
async function deleteServicePoint(id) {
  if (!confirm("Supprimer ce signalement ?")) return;

  try {
    const res = await fetch(`/service/point/${id}`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json"
      },
      credentials: "include"
    });

    const data = await res.json();

    if (!data.success) {
      alert(data.message || "Erreur suppression");
      return;
    }

    // 1️⃣ rimuovi marker
    if (markerMap[id]) {
      map.removeLayer(markerMap[id]);
      delete markerMap[id];
    }

    // 2️⃣ rimuovi riga DataTable
    const table = $("#main-table").DataTable();
    table
      .rows((idx, rowData) => rowData._id === id)
      .remove()
      .draw();

          // Elimina il punto dall'array condiviso con la mappa
          const index = points.findIndex(p => String(p._id) === String(id));
          if (index !== -1) {
            points.splice(index, 1);
          }
          window.POINTS = points;
          updateMap();

    console.log("🗑️ Point supprimé:", id);

  } catch (err) {
    console.error("DELETE error:", err);
  }
}
  // ========================
  // DataTables e filtri
  // ========================
const dtPoints = createOfficeTable(points, getIconEmoji);
  // creazione della DataTable
const table = initOfficeDataTable(dtPoints);
initOfficeTableHover(markerMap);
 
// ========================
// Filtro combinato categoria + data (solo filtro custom)
initOfficeTableFilters(points, table, updateMap);
// 👇 QUI METTILO
document.addEventListener("click", (e) => {
  const btn = e.target.closest(".delete-btn");
  if (!btn) return;

  const id = btn.dataset.id;
  deleteServicePoint(id);
});

});
