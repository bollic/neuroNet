// public/js/pages/dataAuthorGeo.js
import { loadCategories } from "/js/mapCommon.js";
import { initializeMap } from "/js/mapCore.js";
import { loadBaseLayers } from "/js/mapLayers.js";
import { updateMap, updateTable, resetMarkersMap, setUpdateMapDeps, getMarker } from "/js/pointUtils.js";
import { initMobileServiceTracking } from "/js/mobileService.js";
import { initObservation } from "/js/features/observation/observation.js";
import { initPointForm } from "/js/features/points/pointForm.js";
import { highlightTableRow, initPointTables, initPointTableControls } from "/js/features/points/pointTables.js";
import "/js/features/points/pointActions.js";
import "/js/features/points/addPointControls.js";
import { initGroupPointsToggle } from "/js/features/groups/groupPointsToggle.js";
import { initQuickPoint } from "/js/features/points/quickPoint.js";
const points = window.points || [];
const currentUserId = window.currentUserId;

function getPointUserId(point) {
  if (!point.user) return null;

  return typeof point.user === "object"
    ? point.user._id
    : point.user;
}

window.mapState = {
  isSelectingPoint: false,
  plan: window.planUX || null
};

window.mapState.quickAddMode = false;

function getPointIdFromURL() {
  const path = window.location.pathname;
  const match = path.match(/\/point\/([a-zA-Z0-9]+)/);
  if(match){
    return match[1];
  }
  return null;
}

// 🟦 BLOCCO 1 — Avvio: categorie → mappa → dati

document.addEventListener("DOMContentLoaded", async function() { 
      console.log("🤖 DOM CONTENT LOADED callback ESEGUITA");

// 1. Configura le tabelle dei punti
     // 1. Inizializza le tabelle
    initPointTables();
// -------------------
//  2️⃣ Carica le categorie
// -------------------
    await loadCategories();
 // -------------------
  // 3. Inizializza la mappa
  // -------------------
    const res = initializeMap();
    const map = res.map;
    // Caricamento couches cartographiques
    await loadBaseLayers(map);

    // Inizializza Point rapide
    initQuickPoint(map, points);

    // Nasconde il pulsante rapido quando si apre una popup
      const quickAddButton = document.getElementById("quick-add-point");

      if (quickAddButton) {

        map.on("popupopen", () => {
          quickAddButton.style.visibility = "hidden";
        });

        map.on("popupclose", () => {
          quickAddButton.style.visibility = "";
        });

      }
      
    setTimeout(() => {
      map.invalidateSize();
    }, 300);
// 4 Prepara i dati e collega la mappa a pointUtils.js
      const pointsLayer = res.pointsLayer;
      const parcellesLayer = res.parcellesLayer;
      const layerGroup = res.layerGroup;
      const drawnItems = res.drawnItems;
      let userUsedGeolocation = false;

console.log("🧪 points dopo API:", points);

  // 🟩 BLOCCO 2 — Passaggio delle dipendenze → aggiornamento della mappa-------------------

    setUpdateMapDeps({
        map,
        points,
        currentUserId,
        pointsLayer,
        parcellesLayer,
        layerGroup,
        drawnItems,     
        userUsedGeolocation,
        showGroupPoints: false,
        highlightTableRow
    });
    
    // 5. Inizializza il formulario e visualizza i punti
    initPointForm(points, {
        resetMarkersMap,
        updateMap,
        updateTable
      });

    updateMap();
        console.log("🧪 CHIAMO updateTable");
        updateTable();
        // -------------------
// 6. Attiva le funzioni specifiche del gruppo
// -------------------
// const observationFields
if (window.GROUP_TYPE === "observation") {
    initObservation();
}
console.log("GROUP TYPE:", window.GROUP_TYPE);

if (window.GROUP_TYPE === "mobile-service") {

    initMobileServiceTracking(
        map,
        points,
        currentUserId,
        getPointUserId
    );

} else {

    console.log(
        "🚫 Tracking camion disattivato per questo gruppo"
    );
}

// 7a. Apri un punto condiviso tramite URL
const sharedPointId = getPointIdFromURL();
if(sharedPointId){
  const sharedPoint = points.find(p => p._id === sharedPointId);
  if(sharedPoint){
    console.log("📍 Point partagé détecté:", sharedPoint);
    map.setView(
      [sharedPoint.coordinates[1], sharedPoint.coordinates[0]],
      17
    );

    setTimeout(() => {
      const marker = getMarker(sharedPoint._id);
      if(marker){
        marker.openPopup();
            // 🔵 apri il drawer della tabella      
      }
    }, 300);
  }
}
    // 🔄 Aggiorna le categorie all’avvio
    // 🔧 Funzione per ottenere l'icona associata a una categoria
// 7b. Gestisci il toggle Groupe
initGroupPointsToggle();

// Gestione controlli DataTables
initPointTableControls();

});