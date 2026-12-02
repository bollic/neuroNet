
// public/js/features/categories/officeCategories.js
export function createCategoryRow(category, index) {


  const row = document.createElement('div');
  row.className = 'flex items-center gap-2 category-row w-full';
  row.innerHTML = `
  
    <input type="text" name="categories[${index}][name]" value="${category?.name || ''}" 
           class="input input-bordered flex-1 min-w-0" placeholder="Nome categoria">
    <input type="text" name="categories[${index}][customEmoji]" value="${category?.icon || ''}" 
           placeholder="😊 Emoji" class="input input-bordered w-14 text-center emoji-input">
    

           
    <button
        type="button"
        class="btn btn-error btn-xs remove-category"
        title="Supprimer">
        ✕
    </button>

  `;
  return row;
}


export function initEmojiPicker() {
  const list = document.getElementById("category-list");
  if (!list) return;

  let activeEmojiInput = null;

  const quickEmojis = [
    "📍", "🔥", "💡", "🗑️", "⚠️", "🚧",
    "🌳", "🐕", "🏠", "💧", "⏰"
  ];

  const quickPicker = document.createElement("div");
  quickPicker.style.position = "absolute";
  quickPicker.style.background = "white";
  quickPicker.style.border = "1px solid #ddd";
  quickPicker.style.padding = "6px";
  quickPicker.style.display = "none";
  quickPicker.style.zIndex = "1001";

  quickEmojis.forEach(emoji => {
    const span = document.createElement("span");
    span.textContent = emoji;
    span.style.fontSize = "22px";
    span.style.cursor = "pointer";
    span.style.margin = "4px";

    span.addEventListener("click", () => {
      if (activeEmojiInput) activeEmojiInput.value = emoji;
      quickPicker.style.display = "none";
    });

    quickPicker.appendChild(span);
  });

  document.body.appendChild(quickPicker);

  list.addEventListener("click", (e) => {
    const input = e.target.closest(".emoji-input");
    if (!input) return;

    e.stopPropagation();
    activeEmojiInput = input;

    const rect = input.getBoundingClientRect();
    quickPicker.style.top = `${rect.bottom + window.scrollY}px`;
    quickPicker.style.left = `${rect.left + window.scrollX}px`;
    quickPicker.style.display = "block";
  });

  document.addEventListener("click", (e) => {
    if (
      !quickPicker.contains(e.target) &&
      !e.target.closest(".emoji-input")
    ) {
      quickPicker.style.display = "none";
    }
  });
}
export function initCategoryButtons() {
  const list = document.getElementById("category-list");
  const addBtn = document.getElementById("add-category");

  if (!list) return;

  // Elimina categoria
  list.addEventListener("click", (e) => {
    const removeBtn = e.target.closest(".remove-category");
    if (!removeBtn) return;

    const row = removeBtn.closest(".category-row");

    if (confirm("Supprimer cette catégorie ?")) {
      row.remove();
    }
  });

  // Aggiungi categoria
  if (addBtn) {
    addBtn.addEventListener("click", () => {
      const index = list.children.length;
      const row = createCategoryRow(null, index);
      list.appendChild(row);
    });
  }
}
export function initCategorySave(onCategoriesSaved) {
    const form = document.getElementById("categories-form");
  if (form) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const formData = new FormData(form);
      const entries = Array.from(formData.entries());
      const categories = [];

      for (let [key, value] of entries) {
        const match = key.match(/categories\[(\d+)\]\[(\w+)\]/);
        if (match) {
          const index = parseInt(match[1]);
          const field = match[2];
          categories[index] = categories[index] || {};
          categories[index][field] = value;
        }
      }

      console.log("📤 Invio categorie:", categories);
      console.log("📤 Invio categorie al server:", JSON.stringify(categories, null, 2));
       // 🔹 Punto A: prepara i dati finali da inviare
  const payload = categories.map(c => {
        let finalIcon = c.icon;
  if (c.icon === 'custom' && c.customEmoji && c.customEmoji.trim() !== '') {
    finalIcon = c.customEmoji.trim();
  }
 return {
    name: (c.name || '').trim(),
   icon: (c.customEmoji  && c.customEmoji.trim() !== '') ? c.customEmoji.trim() : '⚠️'
  };

  });
  console.log("📤 Payload da inviare al server:");
payload.forEach((c, i) => console.log(`- ${i+1}: ${c.name} → ${c.icon}`));

  window.CATEGORIES = payload; // ✅ aggiorni la variabile globale
  console.log("📤 Invio categorie al server:", payload);
      try {
        const response = await fetch("/update-categories", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: 'include', // ← QUESTA riga è la chiave 🔑
          body: JSON.stringify({ categories: payload }), // invia payload, non categories grezzo
        });
        const result = await response.json();
        if (result.success) {
            // 1️⃣ aggiorna la variabile globale
          window.CATEGORIES = result.categories;
          console.log("🆕 CATEGORIES aggiornate:", window.CATEGORIES);
              // Redirect corretto
          // Mostra conferma al responsabile
        let msg = "✅ Catégorie mises à jour!:\n";
        result.categories.forEach((c, i) => {
          msg += `${i+1}: ${c.name} → ${c.icon}\n`;
        });
        alert(msg);

  // 2️⃣ aggiorna il form nel DOM
 const listDiv = document.getElementById('category-list');
listDiv.innerHTML = ''; // reset
window.CATEGORIES.forEach((c, i) => {
  const row = createCategoryRow(c, i); // ✅ usa la funzione
  listDiv.appendChild(row);
});

    if (typeof onCategoriesSaved === "function") {
      onCategoriesSaved();
    }
         // alert("Categorie aggiornate con successo!");
          console.log("📥 Risposta server:", result);
          
  // 📝 LOG chiaro delle categorie registrate
  console.log("🎉 Categorie registrate con successo:");
           window.CATEGORIES.forEach((c, i) => {
    console.log(`- ${i + 1}: ${c.name} → Emoji: ${c.icon}`);
  });
        } else {
          //alert("Errore aggiornamento categorie.");
        }
      } catch (err) {
        console.error("❌ Errore durante update-categories:", err);
       // alert("Errore di connessione al server.");
      }
    });
  }


}