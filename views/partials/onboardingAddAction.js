


/* =====================================
   TERRIA - ONBOARDING ADD ACTION
   Primo signalement del dichiarante
===================================== */
 <!-- views/partials/onboardingAddAction-->
document
  .getElementById("start-first-point")
  ?.addEventListener("click", () => {

    // Apre il formulario
    document
      .getElementById("form-panel")
      ?.classList.remove("hidden");

    // Attiva la selezione del punto sulla mappa
    window.mapState.isSelectingPoint = true;

    // Feedback visivo
    document.body.style.cursor = "crosshair";

    alert("Cliquez sur la carte pour ajouter le point");

  });
