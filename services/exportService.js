
// services/exportService.js

const PointModel = require('../models/Point');
const ParcelleModel = require('../models/Parcelle');

// Recupero dei punti
exports.getPoints = async (groupId) => {
  return PointModel.find({ groupId })
    .populate('user', 'pseudonyme')
    .lean();
};

// Recupero delle parcelle
exports.getParcelles = async (groupId) => {
  return ParcelleModel.find({ groupId })
    .populate('user', 'pseudonyme')
    .lean();
};

// Formattazione della data
function formatDate(date) {
  return date ? new Date(date).toISOString() : '';
}

// Proprietà dei punti
function pointProperties(p) {
  return {
    id: String(p._id),
    nom: p.name,
    categorie: p.category,
    description: p.description || '',
    auteur: p.user?.pseudonyme || '',
    date: formatDate(p.createdAt),
    image: p.image || '',
    ...Object.fromEntries(
      Object.entries(p.attributes || {}).map(
        ([key, value]) => [`observation_${key}`, value]
      )
    )
  };
}

// Proprietà delle parcelle
function parcelleProperties(p) {
  return {
    id: String(p._id),
    nom: p.name,
    categorie: p.category,
    surface: p.area,
    pourcentage_bati: p.buildingPercent,
    statut: p.status,
    auteur: p.user?.pseudonyme || '',
    date: formatDate(p.createdAt)
  };
}

// Conversione in GeoJSON
exports.toGeoJSON = (data, type) => {
  return {
    type: 'FeatureCollection',

    features: data.map(p => ({
      type: 'Feature',

      geometry: type === 'points'
        ? {
            type: 'Point',
            coordinates: p.coordinates
          }
        : p.geometry,

      properties: type === 'points'
        ? pointProperties(p)
        : parcelleProperties(p)
    }))
  };
};

// Protezione e formattazione delle celle CSV
function escapeCSV(value) {
  if (value === null || value === undefined) {
    return '""';
  }

  let text = typeof value === 'object'
    ? JSON.stringify(value)
    : String(value);

  // Protezione contro formule Excel indesiderate
  if (typeof value !== 'number' &&
      /^[\s]*[=+\-@]|^[\t\r\n]/.test(text)) {
    text = "'" + text;
  }

  return '"' + text.replace(/"/g, '""') + '"';
}

// Conversione in CSV
exports.toCSV = (data, type) => {

  const rows = data.map(p => {
    if (type === 'points') {
      return {
        ...pointProperties(p),
        longitude: p.coordinates?.[0],
        latitude: p.coordinates?.[1]
      };
    }

    return {
      ...parcelleProperties(p),
      geometrie: JSON.stringify(p.geometry)
    };
  });

  // Recupera anche tutte le colonne dinamiche
  const headers = [
    ...new Set(rows.flatMap(row => Object.keys(row)))
  ];

  const lines = [
    headers.map(escapeCSV).join(';'),

    ...rows.map(row =>
      headers.map(key => escapeCSV(row[key])).join(';')
    )
  ];

  // BOM UTF-8 per Excel
  return '\uFEFF' + lines.join('\r\n');
};