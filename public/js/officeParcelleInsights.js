
// public/js/officeParcelleInsights.js

export function getParcelleEmoji(parcelle) {
  console.log("🎯 getParcelleEmoji:", parcelle);

  if (parcelle.icon && parcelle.icon.trim() !== "") {
    return parcelle.icon;
  }

  const cat = (window.CATEGORIES || []).find(
    c => c.name.toUpperCase() === (parcelle.category || "").toUpperCase()
  );

  if (cat && cat.icon) {
    return cat.icon;
  }

  return "🔴";
}

export function updateInsightPanel(parcelles) {
  console.table(parcelles.map(p => ({
  name: p.name,
  area: p.area
})));
  const total = parcelles.length;
  const users = [...new Set(parcelles.map(p => p.userId))].length;
 const totalHa = (
  parcelles.reduce((sum, p) => sum + (Number(p.area) || 0), 0) / 10000
).toFixed(2);

  const categoriesCount = {};

  parcelles.forEach(p => {
    const cat = p.category || "Non défini";
    const emoji = getParcelleEmoji(p);

    if (!categoriesCount[cat]) {
      categoriesCount[cat] = { count: 1, emoji: emoji };
    } else {
      categoriesCount[cat].count++;
    }
  });

  const ul = document.getElementById("insight-list");

  ul.innerHTML = `
    ${Object.entries(categoriesCount)
      .map(([cat, info]) =>
        `<li>${info.emoji} ${cat} : ${info.count} parcelle${info.count > 1 ? "s" : ""}</li>`
      )
      .join("")}
    <li>🟩 Superficie totale : ${totalHa} ha</li>
    <li>👤 Utilisateurs actifs : ${users}</li>
    <li>🔹 Total parcelles : ${total}</li>
  `;
}

