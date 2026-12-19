

// public/js/parcelleColors.js

export function createParcelleColorMap(parcelles = []) {

  const defaultColors = [
    "red",
    "green",
    "orange",
    "yellow",
    "violet",
    "black",
    "grey",
    "blue"
  ];

  const categories = [...new Set(
    parcelles.map(p => p.category || "")
  )].sort();

  const colorMap = new Map(
    categories.map((category, index) => [
      category,
      defaultColors[index % defaultColors.length]
    ])
  );

  return function getParcelleColor(category) {
    return colorMap.get(category || "") || "blue";
  };
}