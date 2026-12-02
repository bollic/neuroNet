

 // public/js/features/points/addPointControls.js

const points = window.points || [];
const currentUserId = window.currentUserId;

document.addEventListener("DOMContentLoaded", () => {

  const btn = document.getElementById("open-add-point");

  if (!btn) {
    console.log("❌ bottone add non trovato");
    return;
  }

  // Pulsante Ajouter
  btn.addEventListener("click", () => {

    console.log("🟢 CLICK ADD POINT");

    const planLimit = window.PLAN_LIMIT;

    const myPointsCount = points.filter(p => {
      const userId = p.user?._id ?? p.user;
      return String(userId) === String(currentUserId);
    }).length;

    // Controllo limite del piano
    if (myPointsCount >= planLimit) {
      alert("Limite de points atteint pour le plan free");
      return;
    }

    const hint = document.querySelector("#map-hint");

    if (hint) {
      hint.textContent = "Cliquez sur la carte pour placer le point";
      hint.classList.remove("hidden");
    }

    window.mapState.isSelectingPoint = true;

    console.log("STATE =", window.mapState.isSelectingPoint);

    document.body.style.cursor = "crosshair";

  const panel = document.getElementById("form-panel");

    if (panel) {
      panel.classList.add("hidden");
    }

    document.getElementById("open-add-point")
      ?.classList.add("hidden");

    document.getElementById("quick-add-point")
      ?.classList.add("hidden");

  });

  // Chiusura formulario
  const closeBtn = document.getElementById("close-form-btn");

  if (closeBtn) {
    closeBtn.addEventListener("click", () => {
      window.closeForm();
    });
  }

});
