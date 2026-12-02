

// public/js/profilePanel.js


  // Profilo rapido della vista field
  const btn = document.getElementById("profile-btn");
  const panel = document.getElementById("profile-panel");

  // Apertura e chiusura del pannello
  btn?.addEventListener("click", (e) => {
    e.stopPropagation();
    panel?.classList.toggle("hidden");
  });

  // Chiusura cliccando fuori dal pannello
  document.addEventListener("click", () => {
    panel?.classList.add("hidden");
  });

        // Evita la chiusura cliccando dentro il pannello
      panel?.addEventListener("click", (e) => {
        e.stopPropagation();
      });