

document.addEventListener("DOMContentLoaded", () => {
  const copyBtn = document.getElementById("copy-invite-btn");

  if (!copyBtn) return;

  copyBtn.addEventListener("click", async () => {
    const input = copyBtn.previousElementSibling;

    try {
      await navigator.clipboard.writeText(input.value);

      copyBtn.textContent = "✔";

      setTimeout(() => {
        copyBtn.textContent = "Copier";
      }, 1200);
    } catch (err) {
      console.error("Erreur copie du lien :", err);
    }
  });
});