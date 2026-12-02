// public/js/features/points/pointsPanel.js

/* =====================================
   TERRIA - PANNELLO POINTS
   Apertura e chiusura lista punti
===================================== */

document.addEventListener("DOMContentLoaded", () => {

  // Apertura / chiusura pannello Points
  document.getElementById("search-btn")
    ?.addEventListener("click", () => {

      document.getElementById("search-panel")
        ?.classList.toggle("hidden");

      document.getElementById("search-label")
        ?.classList.toggle("hidden");

       // Chiude Profil quando si apre Points
      document.getElementById("profile-panel")
        ?.classList.add("hidden"); 

    });

  // Chiusura con la X
  document.getElementById("close-search")
    ?.addEventListener("click", () => {

      document.getElementById("search-panel")
        ?.classList.add("hidden");

      document.getElementById("search-label")
        ?.classList.add("hidden");

    });

});
