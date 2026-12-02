
 // public/js/features/points/quickPoint.js

import { updateMap, updateTable } from "/js/pointUtils.js";

export function initQuickPoint(map, points) {

  // 1. Pulsante Point rapide
  const quickBtn = document.getElementById("quick-add-point");

  if (quickBtn) {
    quickBtn.addEventListener("click", () => {

      window.mapState.quickAddMode = true;

      const hint = document.getElementById("map-hint");

      if (hint) {
        hint.textContent =
          "Cliquez sur la carte pour ajouter un point rapide";
        hint.classList.remove("hidden");
      }

      console.log("⚡ QUICK MODE ON");
    });
  }

  // 2. Clic sulla mappa
  map.on("click", async (e) => {

    const hint = document.getElementById("map-hint");
    if (hint) hint.classList.add("hidden");

    if (window.mapState.quickAddMode) {

      const marker = L.marker([
        e.latlng.lat,
        e.latlng.lng
      ]);

      marker.addTo(map);
      marker.setOpacity(0.5);

      marker.bindTooltip("⚡", {
        permanent: false
      }).openTooltip();

      const defaultCategory = window.CATEGORIES?.[0]?.name;

      const formData = new FormData();

      formData.append("name", "📍 Point rapide");
      formData.append("category", defaultCategory);
      formData.append("description", "");
      formData.append("quickAdd", "true");

      formData.append(
        "point",
        JSON.stringify(marker.toGeoJSON())
      );

      try {
        const response = await fetch("/addPoint", {
          method: "POST",
          body: formData,
          credentials: "include"
        });

        const result = await response.json();

        console.log("🚀 QUICK RESULT", result);

          if (!result.success) {
            marker.remove();
            alert(result.message || "Impossible d'ajouter le point.");
            window.mapState.quickAddMode = false;
            return;
          }

          if (result.success) {
          if (typeof result.point.user === "string") {
            result.point.user = { _id: result.point.user };
          }

          points.push(result.point);

          marker.bindTooltip("✅", {
            permanent: false
          }).openTooltip();

          updateMap();
          updateTable();

          setTimeout(() => {
            marker.remove();
          }, 1000);
        }

      } catch (err) {
         marker.remove();
        console.error("❌ QUICK ERROR", err);
      }

      window.mapState.quickAddMode = false;
      return;
    }

    console.log("MAP CLICK OK");
  });
}
