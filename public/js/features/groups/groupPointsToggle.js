 // public/js/features/groups/groupPointsToggle.js

import {
  setUpdateMapDeps,
  updateMap,
  updateTable
} from "/js/pointUtils.js";

export function initGroupPointsToggle() {
  const toggleGroupPoints = document.getElementById("toggleGroupPoints");

  if (toggleGroupPoints) {
    // Stato iniziale
    setUpdateMapDeps({
      showGroupPoints: toggleGroupPoints.checked
    });

    toggleGroupPoints.addEventListener("change", () => {
      console.log("🔄 toggle cambiato — showGroupPoints:", toggleGroupPoints.checked);

      setUpdateMapDeps({
        showGroupPoints: toggleGroupPoints.checked
      });

      updateMap();
      console.log("🧪 CHIAMO updateTable per toggleGroupPoints");
      updateTable();
    });
  }
}
