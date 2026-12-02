// controllers/parcelleController.js
const parcelleService = require('../services/parcelleService');

const User = require('../models/users');
const Group = require('../models/Group');
const mongoose = require('mongoose');
const turf = require('@turf/turf');

const ParcelleModel = require('../models/Parcelle');

const { checkPlanLimit } = require('../services/planService');
const { validateCategory } = require('../services/categoryService');
const { parsePolygonGeoJSON } = require('../services/geoService');

const { loadBuildings } = require('../utils/gisUtils');


exports.getOfficeParcelle = async (req, res) => {
  try {
    const currentUser = await User.findById(req.session.user._id);

    if (!currentUser) {
      return res.status(404).send("Utente office non trovato");
    }

    const group = await Group.findOne({
      groupId: currentUser.groupId
    });

    const categories = Array.isArray(currentUser.categories)
      ? currentUser.categories
      : [];


const { fieldUsers, parcellesRaw } =
  await parcelleService.getOfficeParcelles(currentUser.groupId);   
  
  const parcellesForClient = parcellesRaw.map(p => {
      const date = p.createdAt ? new Date(p.createdAt) : null;
      const cats = p.categories || (p.category ? [p.category] : []);

      return {
        _id: p._id,
        name: p.name,
        category: cats.length ? cats.join(', ') : '',
        icon: p.icon || null,
        coordinates: p.geometry?.coordinates || [],
        icon: p.icon || null,
        area: p.area,
        buildingPercent: p.buildingPercent,
        coordinates: p.geometry?.coordinates || [],
        userEmail: p.user?.pseudonyme || p.user?.email || '❓',
        userId: p.user?._id?.toString() || null,
        createdAtFormatted: date
          ? date.toLocaleString("it-IT", {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })
          : "",
        createdAtISO: date ? date.toISOString().slice(0, 10) : ""
      };
    });

    const message = req.session.message;
    req.session.message = null;

    res.render('indexOfficeParcelle', {
      parcelles: parcellesForClient,
      fieldUsers,
      categories,
      user: req.session.user,
      group,
      groupId: currentUser.groupId,
      session: req.session,
      message
    });

  } catch (err) {
    console.error('❌ Errore nel recupero delle parcelle per office:', err);
    res.status(500).send('Errore interno del server');
  }
};

exports.getZoneParcelle = async (req, res) => {
  console.log('🌿 ROUTE /indexZoneParcelle chiamata');

  const user = req.session.user;

  if (!user || !user._id) {
    return res.status(401).send('Utente non autenticato');
  }

  try {
    const group = await Group.findOne({
      groupId: user.groupId
    }).lean();

    if (!group) {
      return res.status(400).send("Gruppo non trovato");
    }

 const { parcelles, categories } =
  await parcelleService.getFieldParcelles(
    user._id,
    user.groupId
  );
    const showWelcomeAddPoint = parcelles.length === 0;

    res.render('indexZoneParcelle', {
      user,
      mode: "field",
      session: req.session,
      group,
      parcelles,
      categories,
      showWelcomeAddPoint
    });

  } catch (error) {
    console.error('❌ Errore nel caricamento delle parcelles:', error);
    res.status(500).send('Errore del server');
  }
};

exports.addParcelle = async (req, res) => {
  try {
    const userId = req.session.user?._id;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
  console.error("❌ userId non valido:", userId);
  return res.status(400).json({ message: "userId non valido" });
}
    const { name, polygon, category } = req.body;
    console.log("🧾 Body ricevuto per parcella:", req.body);
    if (!name || !polygon) {
      return res.status(400).json({ message: "Tutti i campi sono obbligatori" });
    }
    // Recupera l’utente field loggato
    const fieldUser = await User.findById(userId);
    if (!fieldUser) {
      return res.status(401).json({ message: "Utente non trovato" });
    }
        // 🔹 Recupera il gruppo
    const group = await Group.findOne({ groupId: fieldUser.groupId });
    if (!group) {
      return res.status(400).json({ message: "Gruppo non trovato" });
    }

console.log("🏷️ Piano del gruppo:", group.plan);
    // Cerca l’office del suo stesso gruppo
    const office = await User.findOne({
      role: "office",
      groupId: fieldUser.groupId
    });
    if (!office) {
      return res.status(400).json({ message: "Nessun office trovato per il tuo gruppo" });
    }
// ✅ Validazione categoria CENTRALIZZATA
let categoryData;
try {
  categoryData = validateCategory(office, category);
} catch (err) {
  return res.status(400).json({
    success: false,
    message: err.message
  });
}
const { name: cleanCategory, icon } = categoryData;
 let geometry, newParcelleVertices, area, buildingPercent = 0;
try {
  const parsed = parsePolygonGeoJSON(polygon);
  geometry = parsed.geometry;

    // 👇 AGGIUNGI QUI
  area = turf.area(geometry);

  const buildings = loadBuildings();
  let totalBuildingsArea = 0;

// per ogni edificio...
for (const building of buildings.features) {
   // centro dell'edificio
    const center = turf.centroid(building);
    // qui in seguito controlleremo se è nella parcella

       // è dentro la parcella?
    const inside = turf.booleanPointInPolygon(center, geometry);

       if (inside) {
        const areaBuilding = turf.area(building);
        totalBuildingsArea += areaBuilding;
    }
}

// calcolo della percentuale
 buildingPercent = (totalBuildingsArea / area) * 100;
console.log("🏢 Area bâtiments:", totalBuildingsArea);
console.log("🏢 % bâtiments:", buildingPercent.toFixed(2), "%");
console.log("🏢 % bâtiments:", buildingPercent);
  console.log("📐 Area parcella:", area, "m²");
  console.log(
    "🏢 Bâtiments caricati:",
    buildings.features.length
);

  newParcelleVertices = parsed.verticesCount;
} catch (err) {
  return res.status(400).json({
    success: false,
    message: err.message
  });
}
  const planCheck = await checkPlanLimit(
  userId,
  fieldUser.groupId,
  newParcelleVertices
);

console.log("🧪 PLAN CHECK PARCELLE:", planCheck);
if (!planCheck.allowed) {
  return res.status(403).json({
    success: false,
    code: "PLAN_LIMIT_REACHED",
    message: `Limite de points atteinte pour le plan ${planCheck.plan}.`  });
}
    // Salvataggio nel DB
    await ParcelleModel.create({
      user: userId,
      name,
      category: cleanCategory,
      icon,            // ✅ SALVATA
      geometry,
      area,  
      buildingPercent,
      groupId: fieldUser.groupId,
    });
    console.log("👉 groupId usato per la nuova parcella:", fieldUser.groupId);

    req.session.message = {
      type: "success",
      message: "Parcella aggiunta con successo!"
    };

    res.status(200).json({ success: true, message: "Parcella salvata!" });

  } catch (err) {
    console.error("❌ Errore nel salvataggio della parcella:", err);
    res.status(500).json({ message: "Errore interno del server" });
  }
};
