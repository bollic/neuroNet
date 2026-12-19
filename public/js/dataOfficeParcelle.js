// public/js/dataOfficeParcelle.js
import { updateInsightPanel } from "./officeParcelleInsights.js";
import { createOfficeParcelleTable, initOfficeParcelleFilters, initOfficeParcelleTableMapInteractions } from "./officeParcelleTable.js";
import { initializeOfficeParcelleMap, createParcelleMapUpdater } from "./officeParcelleMap.js";
import { loadBaseLayers } from "./mapLayers.js";
document.addEventListener("DOMContentLoaded", async function() { 
    let map; 
    let layerGroup;  
    let drawnItems;  
    const parcelles = window.PARCELLES || [];
  console.log("📍 POINTS ricevuti:", parcelles);
 // ========================
  // DaisyUI drawer toggle
  // ========================
  const drawerToggle = document.getElementById("my-drawer");
  drawerToggle.addEventListener("change", function () {
    if (drawerToggle.checked) {
      document.body.classList.add("sidebar-open");
      setTimeout(() => map.invalidateSize(), 300);
    } else {
      document.body.classList.remove("sidebar-open");
      map.invalidateSize();
    }
  });

    // Aggiorna la mappa dopo il rendering iniziale
    setTimeout(() => map.invalidateSize(), 500);

   // ========================
// Avvio mappa
// ========================
    const mapComponents = initializeOfficeParcelleMap();
      if (!mapComponents) return;
        ({ map, layerGroup, drawnItems } = mapComponents);

      try {
        await loadBaseLayers(map);
      } catch (err) {
        console.error("Erreur initialisation layers IGN:", err);
      }
  // ========================
// Collegamento poligoni e tabella
// ========================
const parcelLayers = {};

const updateMap = createParcelleMapUpdater(
  map,
  layerGroup,
  drawnItems,
  parcelLayers,
  parcelles
);
  const { table, dtParcelles } = createOfficeParcelleTable(parcelles);
// ==========================
// Hover sulla tabella → evidenzia sulla mappa
// ==========================
initOfficeParcelleTableMapInteractions(
  table,
  map,
  parcelLayers
);

setTimeout(() => {
  map.invalidateSize();
  updateMap(parcelles);          // aggiorna mappa con tutte le parcelle
  updateInsightPanel(parcelles); // aggiorna panel con le statistiche
}, 200);
// Dopo aver creato la DataTable
initOfficeParcelleFilters(
  table,
  dtParcelles,
  updateMap,
  updateInsightPanel
);
  console.log("Elementi nella tabella:", table.rows().count());
});
   