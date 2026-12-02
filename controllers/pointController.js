
//controllers/pointController.js

const mongoose = require('mongoose');
const User = require('../models/users');
const Group = require('../models/Group');
const PointModel = require('../models/Point');

const { getUserById } = require('../services/userService');
const { checkPlanLimit } = require('../services/planService');
const { validateCategory } = require('../services/categoryService');
const { parsePointGeoJSON } = require('../services/geoService');
const { validateObservationData } = require('../services/pointService');

// Gestisce la ricezione del punto dal form
//router.post('/addPoint', isAuthenticated, onlyField, uploadSingle, async (req, res) => {
  exports.addPoint = async (req, res) => {
    if (!req.session.user) {
    console.warn("❌ Utente non autenticato nella sessione");
    return res.status(401).json({ message: "Utente non autenticato" });
  }
  try {
    console.log("\n=============================");
    console.log("📍 NUOVA RICHIESTA /addPoint");
    console.log("=============================\n");
    const userId = req.session.user?._id;
    const groupId = req.session.user?.groupId;
    // ✅ VALIDAZIONE SUBITO
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      console.error("❌ userId non valido:", userId);
      return res.status(400).json({ message: "userId non valido" });
    }
    console.log("👤 userId:", userId);
    console.log("🏷️ groupId dalla sessione:", groupId);
    console.log("📷 File ricevuto:", req.file ? req.file.filename : "❌ nessun file");
   
      let {
        name,
        point,
        category,
        description,
        serviceType
      } = req.body;

    // Recupera utente field
    const fieldUser = await getUserById(userId);
    if (!fieldUser) {
      console.warn("❌ Nessun utente field trovato");
      return res.status(401).json({ message: "Utente non trovato" });
    }
    console.log("✅ Utente trovato:", fieldUser.email, "| groupId:", fieldUser.groupId);
     
    // 🔍 Recupera il gruppo
const group = await Group.findOne({ groupId: groupId });

console.log("🧪 GROUP MOBILE SERVICE:", {
  groupType: group?.groupType,
  services: group?.services
});

if (!group) {
  console.warn("❌ Nessun gruppo trovato con groupId:", groupId);
  return res.status(400).json({ message: "Gruppo non trovato" });
}

let initialStatus;

if (group.groupType === "mobile-service") {

  // Quick-add : determina il servizio dal gruppo
  if (!serviceType && name === "📍 Point rapide") {

    if (group.services?.livrer) {
      serviceType = "livrer";
      initialStatus = "a_livrer";
    }

    if (group.services?.collecter) {
      serviceType = "collecter";
      initialStatus = "a_collecter";
    }
  }

  // Punto normale con serviceType già indicato
  if (serviceType === "livrer") {
    initialStatus = "a_livrer";
  }

  if (serviceType === "collecter") {
    initialStatus = "a_collecter";
  }
}

console.log("🏷️ Piano del gruppo:", group.plan);

// 🧩 Form Observation configurato per questo gruppo
const observationData = req.body.observation || {};

const isQuickAdd =
  req.body.quickAdd === "true" &&
  name === "📍 Point rapide";

let cleanObservationData = {};

try {
  if (!isQuickAdd) {
    cleanObservationData = await validateObservationData(
      group,
      groupId,
      observationData
    );
  }
} catch (err) {
  return res.status(400).json({
    success: false,
    message: err.message
  });
}

console.log("🧩 Observation data ricevuta:", observationData);
console.log("🧹 Observation data pulita:", cleanObservationData);
console.log("🧾 Tutto il body ricevuto:", req.body);

// 🔐 Controllo limite piano (1 punto = 1)
const planCheck = await checkPlanLimit(userId, groupId, 1);

// 🔎 LOG DI DEBUG (fondamentale)
console.log("🧪 PLAN CHECK ADD POINT:", {
  allowed: planCheck.allowed,
  plan: planCheck.plan,
  planLimit: planCheck.planLimit,
  pointsCount: planCheck.pointsCount,
  parcellePointsCount: planCheck.parcellePointsCount,
  totalUsedAfter: planCheck.totalUsed
});

if (!planCheck.allowed) {
  return res.status(403).json({
    success: false,
    message: `Limite de points atteinte pour le plan ${planCheck.plan}.`
  });
}
 
  // Cerca office dello stesso gruppo
  // 1️⃣ Recuperi l’office del gruppo
    const office = await User.findOne({ role: "office", groupId: fieldUser.groupId });
    if (!office) {
      console.warn("❌ Nessun office trovato per il gruppo:", fieldUser.groupId);
      return res.status(400).json({ message: "Nessun office trovato per il tuo gruppo" });
    }
    console.log("✅ Office trovato:", office.email);
 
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
    console.log("🧪 RAW POINT:", point);
    console.log("🧪 TYPEOF POINT:", typeof point);
// ✅ Parsing GeoJSON CENTRALIZZATO
const { lng, lat } = parsePointGeoJSON(point);

console.log("📍 Coordinate salvate:", { lng, lat });
  // 🔍 LOG EXTRA prima della creazione del punto
console.log("\n=============================");
console.log("📍 PREPARAZIONE NUOVO PUNTO");
console.log("=============================");
console.log("Nome:", name);
console.log("Categoria:", cleanCategory);
console.log("dESCRIZIONE:", description);
console.log("Coordinate [lng, lat]:", [lng, lat]);
console.log("File immagine:", req.file ? req.file.filename : "❌ nessun file");
console.log("GroupId:", groupId || fieldUser.groupId);
console.log("Icon:", icon);

  // ✅ Crea il punto nel DB
const newPoint = await PointModel.create({

    user: userId,
    source: "field",

    name,
    category: cleanCategory,
    description,

    coordinates: [lng, lat],

    image: req.file ? `/uploads/${req.file.filename}` : null,

    groupId: groupId || fieldUser.groupId || null,

    icon,

    serviceType: group.groupType === "mobile-service"
        ? serviceType
        : undefined,

    status: initialStatus,

    attributes: cleanObservationData
});

  fieldUser.xp = await PointModel.countDocuments({ user: fieldUser._id });
  if (!fieldUser.pseudonyme) {
    fieldUser.pseudonyme = fieldUser.email;
  }
  await fieldUser.save();
  req.session.user.xp = fieldUser.xp;

  console.log("✅ NUOVO PUNTO CREATO:", {
    id: newPoint._id.toString(),
    name: newPoint.name,
    source: newPoint.source,
    category: newPoint.category,
    description: newPoint.description,
    coordinates: newPoint.coordinates,
    groupId: newPoint.groupId,
    user: newPoint.user.toString(),
    image: newPoint.image,
    attributes: newPoint.attributes,
    serviceType: newPoint.serviceType,
    status: newPoint.status
  });

// 🔹 Conteggio corretto dei punti del field
const userPointsCount = await PointModel.countDocuments({ user: fieldUser._id });
console.log(`🧮 PUNTI FIELD aggiornati: ${userPointsCount}`);

  // 🔹 Salva la sessione PRIMA della risposta
  req.session.save(err => {
    if (err) {
      console.error("❌ Errore salvataggio sessione:", err);
      return res.status(500).json({ message: "Errore salvataggio sessione" });
    }

const safePoint = {
  _id: newPoint._id.toString(),
  name: newPoint.name,
  createdAt: newPoint.createdAt,
  category: newPoint.category,
  description: newPoint.description,
  coordinates: newPoint.coordinates,
  icon: newPoint.icon,
  user: {
  _id: newPoint.user.toString(),
  pseudonyme: fieldUser.pseudonyme
},
  image: newPoint.image || null,
  groupId: newPoint.groupId || null,
    attributes: newPoint.attributes,
    serviceType: newPoint.serviceType,
status: newPoint.status,
};

return res.status(200).json({
  success: true,
  message: "Point saved!",
  point: safePoint,
  xp: fieldUser.xp,
  newBadge: null
});
  });

} catch (err) {
  console.error("❌ ERRORE GENERALE in /addPoint:", err);
  return res.status(500).json({ message: "Errore interno del server" });
}
};   // <--- CHIUSURA del router.post(...)

// ===========================
// GET /groups  → lista completa dei gruppi
// ===========================
//router.put('/points/:pointId', isAuthenticated, onlyField, uploadSingle, async (req, res) => {
exports.updatePoint = async (req, res) => {
  console.log("🚀 Arrivato PUT /:pointId");
  console.log("params:", req.params);
  console.log("body:", req.body);
  console.log("session user:", req.session.user);

  if (!req.session.user) {
    console.warn("❌ Utente non autenticato nella sessione");
    return res.status(401).json({ message: "Utente non autenticato" });
  }

  try {
    console.log("\n=============================");
    console.log("✏️ RICHIESTA PUT /points/:pointId");
    console.log("=============================\n");

    const userId = req.session.user._id;
    const pointId = req.params.pointId;
    const groupId = req.session.user.groupId;
        console.log("✏️ Modifica punto:", pointId, "da utente:", userId);

    if (!mongoose.Types.ObjectId.isValid(userId) || !mongoose.Types.ObjectId.isValid(pointId)) {
      console.error("❌ userId o pointId non valido:", userId, pointId);
      return res.status(400).json({ message: "ID non valido" });
    }

    const { name, point, category, description, attributes } = req.body || {};
    console.log("🧾 Dati dal form:", { name, point, category, description });
    console.log("🧾 Body ricevuto:", req.body);
    console.log("📷 File ricevuto:", req.file ? req.file.filename : "❌ nessun file");

    // Recupera l’utente field
    const fieldUser = await getUserById(userId);
    if (!fieldUser) {
      console.warn("❌ Nessun utente field trovato");
      return res.status(401).json({ message: "Utente non trovato" });
    }
    console.log("✅ Utente trovato:", fieldUser.email, "| groupId:", fieldUser.groupId);
    const group = await Group.findOne({ groupId });

if (!group) {
  return res.status(400).json({ message: "Groupe introuvable" });
}

console.log("🧪 GROUP TYPE:", group.groupType);
    // Recupera office dello stesso gruppo
    const office = await User.findOne({ role: "office", groupId: fieldUser.groupId });
    if (!office) {
      console.warn("❌ Nessun office trovato per il gruppo:", fieldUser.groupId);
      return res.status(400).json({ message: "Nessun office trovato per il tuo gruppo" });
    }
    console.log("✅ Office trovato:", office.email);

    // Validazione categoria
    let categoryData;
    try {
      categoryData = validateCategory(office, category);
    } catch (err) {
      return res.status(400).json({ success: false, message: err.message });
    }
    const { name: cleanCategory, icon } = categoryData;

    // Parsing GeoJSON
    const { lng, lat } = parsePointGeoJSON(point);
    console.log("📍 Coordinate aggiornate:", { lng, lat });
   
    // Aggiorna il punto solo se appartiene all’utente
const updateData = {
  name,
  description,
  category: cleanCategory,
  coordinates: [lng, lat],
  icon,

  ...(req.file ? { image: `/uploads/${req.file.filename}` } : {})
};

if (group.groupType === "observation") {
  updateData.attributes = attributes || {};
}

const updatedPoint = await PointModel.findOneAndUpdate(
  { _id: pointId, user: userId },
  updateData,
  { new: true }
);

    if (!updatedPoint) {
      console.warn("❌ Punto non trovato o non autorizzato:", pointId);
      return res.status(404).json({ message: "Punto non trovato o non autorizzato" });
    }
    console.log("🧩 ATTRIBUTES SALVATI:", updatedPoint.attributes);
    // 🔹 QUI POPOLI user
      await updatedPoint.populate('user', 'pseudonyme role');


    // Aggiorna XP utente (conteggio punti)
    fieldUser.xp = await PointModel.countDocuments({ user: fieldUser._id });
    await fieldUser.save();
    req.session.user.xp = fieldUser.xp;

    req.session.save(err => {
      if (err) {
        console.error("❌ Errore salvataggio sessione:", err);
        return res.status(500).json({ message: "Errore salvataggio sessione" });
      }

      console.log("✅ Punto aggiornato:", {
        id: updatedPoint._id.toString(),
        name: updatedPoint.name,
        category: updatedPoint.category,
          description: updatedPoint.description,   // <-- aggiunto
        coordinates: updatedPoint.coordinates,
       user: {
              _id: updatedPoint.user._id.toString(),
              email: updatedPoint.user.email,
              role: updatedPoint.user.role
            },
        image: updatedPoint.image
      });
      const safePoint = {
        _id: updatedPoint._id.toString(),
        name: updatedPoint.name,
        createdAt: updatedPoint.createdAt,
        category: updatedPoint.category,
        description: updatedPoint.description,  // <-- aggiunto
        coordinates: updatedPoint.coordinates,
        icon: updatedPoint.icon,

        attributes: updatedPoint.attributes,   // <-- AGGIUNGI QUEST

          user: {
          _id: updatedPoint.user._id.toString(),
          pseudonyme: updatedPoint.user.pseudonyme,
          role: updatedPoint.user.role
        },
        image: updatedPoint.image || null
      };

      return res.status(200).json({
        success: true,
        message: "Point aggiornato con successo!",
        point: safePoint,
        xp: fieldUser.xp,
        newBadge: null
      });
    });

  } catch (err) {
    console.error("❌ ERRORE PUT /points/:pointId:", err);
    return res.status(500).json({ message: "Errore interno del server" });
  }
};