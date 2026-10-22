//articlesGeo.js route per points e parcelles
const express = require("express");
const router = express.Router();
const fs = require('fs');
const path = require('path');  // <--- aggiungi questa riga
const bcrypt = require('bcrypt'); // Utilisé pour comparer les mots de passe hachés

const mongoose = require('mongoose');
const User = require('../models/users');
const PointModel = require('../models/Point'); 
const ParcelleModel = require('../models/Parcelle'); 
const turf = require("@turf/turf");
const Group = require('../models/Group');
const ObservationForm = require('../models/ObservationForm');


const {
  isAuthenticated,
  onlyField,
  onlyOffice
} = require('../middleware/auth');

const PLANS = require('../config/plans');
const { checkPlanLimit, buildPlanUX, countUsedPointsByUser, checkFieldLimit } = require("../services/planService");
const { getGroupById } = require('../services/groupService');
const { getUserById, getOfficeByGroupId } = require('../services/userService');
const { parsePointGeoJSON, parsePolygonGeoJSON  } = require("../services/geoService");

const { distanceMeters } = require('../utils/geoServer');
const { loadBuildings } = require("../utils/gisUtils");
const { validateCategory } = require("../services/categoryService");
const paypal = require('@paypal/checkout-server-sdk');
const { notifyAdminUpgrade } = require("../utils/notifyAdmin");
// Ottieni ObjectId da Mongoose
//const ObjectId = mongoose.Types.ObjectId;
const multer = require('multer');

// Configurazione multer per più immagini
var storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, './uploads'); // Cartella di destinazione
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    cb(null, file.fieldname + "-" + uniqueSuffix + ext);
  },
});
  const defaultCategories = [
  { name: 'A', icon: '🟥' },
  { name: 'B', icon: '🟧' },
  { name: 'C', icon: '🟨' },
  { name: 'D', icon: '🟩' },
  { name: 'E', icon: '🟦' }
];

// Configurazione di multer per gestire più immagini
const uploadSingle = multer({ storage }).single("image");
// 🔧 Funzione riutilizzabile per costruire groupsPreview
async function buildGroupsPreview(filter = {}) {
  // 1️⃣ Gruppi autorizzati (pubblici, o del user, ecc.)
  const groups = await Group.find(filter).lean();
  // console.log("GROUPS FOUND:", groups);

  const groupsPreview = [];

  for (const group of groups) {
    const groupId = group.groupId;

    // 2️⃣ Membri
    const members = await User.find({ groupId })
      .select("email role")
      .lean();

    // 3️⃣ Stats
    const pointsCount = await PointModel.countDocuments({ groupId });
    const lastPoint = await PointModel
      .findOne({ groupId })
      .sort({ createdAt: -1 })
      .select("createdAt name")
      .lean();

    groupsPreview.push({
      groupId: group.groupId,
      name: group.name,
      description: group.description,
      keywords: group.keywords || [],
      groupType: group.groupType,
      totalMembers: members.length,
      pointsCount,
      lastPoint,
      membersPreview: members.slice(0, 5)
    });
  }

  // 4️⃣ Ordine
  groupsPreview.sort((a, b) => b.pointsCount - a.pointsCount);

  return groupsPreview;
}

// fuori dalla route, in alto nel file
let devCounter = 0;

router.get('/', async (req, res) => {
  try {
   // console.log("➡️ Entrato in / con sessione:", req.session);
    let user = req.session.user || null;
    console.log("👤 Utente:", user);
if (user && user._id) {
  try {
    const userDb = await User.findById(user._id);

    if (!userDb) {
      console.log('⚠️ Utente non trovato nel DB → probabilmente eliminato. Logout sicuro.');
      return req.session.destroy(() => {
        res.clearCookie('connect.sid');
        return res.redirect('/');
      });
    }
  } catch (err) {
    console.log('⚠️ Errore DB → NON forza logout per evitare logout falsi', err);
  }
}

    // ✅ Redireziona subito in base al ruolo (se l'utente esiste davvero)
    if (user) {
      if (user.role === "office") {
        return res.redirect("/indexOfficeGeo");
      }
      if (user.role === "field") {
        return res.redirect("/indexZoneGeo");
      }
      if (user.role === "admin") {
        return res.redirect("/users"); // o dove preferisci
      }
    }


    // 👇 SOLO anonimi arrivano qui
    const groupsPreview = await buildGroupsPreview({
      isPublic: true
    });

    const groupsByType = groupsPreview.reduce((acc, group) => {
  const type = group.groupType || "community";

  if (!acc[type]) acc[type] = [];

  acc[type].push(group);

  return acc;
}, {});

console.log(groupsByType);
    res.render("groups", {
          title: "Tous les groupes actifs",
          user: null,
          groupsPreview,
          groupsByType
        });

  } catch (error) {
    console.error('❌ Errore durante caricamento index:', error);
    res.status(500).send('Erreur lors de la récupération des groupes');
  }
});
// ===========================
// GET /groups  → lista completa dei gruppi
// ===========================
router.get('/groups',  async (req, res) => {
  try {
    const user = req.session.user || null;

    let filter = {};

    if (!user) {
      // 🔒 Non loggato → solo gruppi pubblici
      filter = { isPublic: true };
    } else {
      // 🔓 Loggato → pubblici + proprio gruppo
      filter = {
        $or: [
          { isPublic: true },
          { groupId: user.groupId }
        ]
      };
    }

    const groupsPreview = await buildGroupsPreview(filter);
    
    // 👇 qui
    const groupsByType = groupsPreview.reduce((acc, group) => {
      const type = group.groupType || "community";

      if (!acc[type]) acc[type] = [];

      acc[type].push(group);

      return acc;
    }, {});

    res.render('groups', {
      title: 'Tous les groupes actifs',
      user,
      groupsPreview,
      groupsByType
    });
  } catch (error) {
    console.error('❌ Errore durante il caricamento dei gruppi:', error);
    res.status(500).send('Erreur lors du chargement des groupes');
  }
});
// PUT /points/:pointId
router.put('/points/:pointId', isAuthenticated, onlyField, uploadSingle, async (req, res) => {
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
      await updatedPoint.populate('user', 'email role');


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
          email: updatedPoint.user.email,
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
});

router.get('/service/:groupId', async (req, res) => {

   const group = await Group.findOne({
    groupId: req.params.groupId
  });

  if (!group) {
    return res.status(404).send("Groupe introuvable");
  }

  // 👇 AGGIUNGERE QUESTO
  const referenteOffice = await User.findOne({
    role: "office",
    groupId: group.groupId
  });

  const categories = referenteOffice?.categories || [];

  res.render("service", {
    group,
    categories
  });


});

router.get('/join/:groupId', async (req, res) => {
  const group = await Group.findOne({ groupId: req.params.groupId });
  if (!group) return res.status(404).send("Groupe introuvable");

  res.render('signup', {
     role: 'field',              // 👈 IMPORTANTISSIMO
    group: group.groupId,       // 👈 deve chiamarsi "group"
    groupName: group.name,
    error: null
  });
});

router.get('/groups/:groupId', async (req, res) => {
  try {
    const { groupId } = req.params;

    // Utente loggato
    const user = req.session.user || null;

    // Controllo permessi: è office del gruppo?
    const isGroupOffice =
      user &&
      user.role === 'office' &&
      user.groupId === groupId;

    // Cerca il gruppo
    let group = await getGroupById( groupId );

    // Se non esiste ancora, crearlo
    if (!group) {
      group = await Group.create({
        groupId,
        name: "Groupe sans nom",
        description: "Aucune description pour le moment.",
        keywords: [],
        groupType: "classic"
      });
    }

    // Recupera membri e punti
    const groupMembers = await User.find({ groupId });
    const points = await PointModel.find({ groupId });
    const observationForm = await ObservationForm.findOne({ groupId });
    // Render
    res.render('group-detail', {
      groupId,
      group,
      members: groupMembers,
      points,
      user,
      isGroupOffice,
      observationForm
    });

  } catch (err) {
    console.error("❌ Errore in /groups/:groupId:", err);
    res.status(500).send("Erreur lors du chargement du groupe");
  }
});

// FEED PUBBLICO — SOLO READ
router.get('/groups/:groupId/feed', async (req, res) => {
  const { groupId } = req.params;

  const points = await PointModel.find({ groupId })
    .sort({ createdAt: -1 })
    .limit(20);

  res.render('partials/groupFeedPublic', { points });
});

// 👇 in routes/groups.js
router.post('/groups/:groupId/updateInfo', async (req, res) => {
  const { groupId } = req.params;
  const { name, description, keywords, groupType} = req.body;
    const user = req.session.user;
    // ✅ Controllo dei permessi
  if (!user || (user.role !== 'admin' && !(user.role === 'office' && user.groupId === groupId))) {
    return res.status(403).send("Non hai i permessi per aggiornare questo gruppo");
  }
  console.log("📥 DATI FORM:", req.body);

  await Group.findOneAndUpdate(
    { groupId },
    {
      name,
      description,
      keywords: keywords ? keywords.split(',').map(k => k.trim()) : [],
      groupType
    },
    { new: true, upsert: true }
  );
  const check = await Group.findOne({ groupId });
  console.log("💾 GRUPPO DOPO UPDATE:", check.groupType);
    console.log(check);
     // console.log("GROUP SALVATO:", updated);
      res.redirect(`/groups/${groupId}`);
    });
// 💾 Sauvegarder le formulaire d'observation
router.post('/groups/:groupId/observation-form', async (req, res) => {
  const { groupId } = req.params;
  const { label, type, required } = req.body;

  const user = req.session.user;

  // 🔐 Contrôle des permissions
  if (
    !user ||
    (user.role !== 'admin' &&
      !(user.role === 'office' && user.groupId === groupId))
  ) {
    return res.status(403).send("Non hai i permessi per configurare questo formulario");
  }

  // 🔎 Vérification du groupe
  const group = await Group.findOne({ groupId });

  if (!group) {
    return res.status(404).send("Groupe introuvable");
  }

  // 🔎 Le formulaire est réservé aux groupes Observation
  if (group.groupType !== 'observation') {
    return res.status(400).send("Ce groupe n'est pas un groupe Observation");
  }

  // 🔎 Vérification du champ
  if (!label || !label.trim()) {
    return res.status(400).send("Le nom du champ est obligatoire");
  }

  const allowedTypes = ['text', 'number', 'boolean', 'select'];

  if (!allowedTypes.includes(type)) {
    return res.status(400).send("Type de champ invalide");
  }

  // 💾 Création ou récupération du formulaire
  let observationForm = await ObservationForm.findOne({ groupId });

  if (!observationForm) {
    observationForm = new ObservationForm({
      groupId,
      fields: []
    });
  }

  // ➕ Ajout du champ
  observationForm.fields.push({
    name: label
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '_'),

    label: label.trim(),

    type,

    required: required === 'on',

    options: []
  });

  await observationForm.save();

  console.log("💾 FORMULAIRE OBSERVATION :", observationForm);

  res.redirect(`/groups/${groupId}`);
});

router.get('/indexZoneCombined', isAuthenticated, onlyField, async (req, res) => {
  try {
    const user = req.session.user;

       console.log("🧪 FIELD user:", user.pseudonyme, "groupId:", user.groupId);

    // 🔍 Recupera il gruppo
    const group = await Group.findOne({ groupId: user.groupId });
    
    console.log("🧪 GROUP:", group);
console.log("🧪 GROUP TYPE:", group.groupType);
   
    if (!group) {
      return res.status(400).send("Gruppo non trovato");
    }

    // 🌿 Parcelles
    const parcelles = await ParcelleModel
      .find({ user: user._id })
      .lean();

    // 📍 Points (3 per test)
    const points = await PointModel
      .find({ user: user._id })
      .lean();

    // 🏢 categorie office (se ti servono nella mappa)
    const referenteOffice = await User.findOne({
      role: 'office',
      groupId: user.groupId
    }).lean();

    const categories = referenteOffice?.categories || [];

    res.render('indexZoneCombined', {
       mode: "field",
      user,
  
      parcelles,
      points,
      group,
      categories
    });

  } catch (err) {
    console.error("❌ Errore in /indexZoneCombined:", err);
    res.status(500).send("Errore interno");
  }
});

router.post("/parcelles/:id/status", async (req, res) => {
  try {
    const { status } = req.body;

    console.log("🔥 UPDATE STATUS:", req.params.id, status);

    const updated = await ParcelleModel.findByIdAndUpdate(
      req.params.id,
      { status },
      { new: true }
    );

    res.json({ success: true, parcelle: updated });

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Erreur serveur" });
  }
});

router.get('/indexZoneParcelle', isAuthenticated, onlyField, async (req, res) => {
  console.log('🌿 ROUTE /indexZoneParcelle chiamata');
  console.log('📦 Sessione:', req.session);

  const user = req.session.user;
  if (!user || !user._id) {
    console.warn('⚠️ Utente non autenticato o senza _id');
    return res.status(401).send('Utente non autenticato');
  }

  try {

        // 🔍 Recupera il gruppo
    const group = await Group.findOne({
      groupId: user.groupId
    }).lean();

    if (!group) {
      return res.status(400).send("Gruppo non trovato");
    }
 // 🌿 Parcelles dell'utente
 const parcelles = await ParcelleModel.find({ user: user._id }).populate('user').lean();

     // ✅ recupera l'office del gruppo
    const office = await User.findOne({
      role: "office",
      groupId: user.groupId
    }).lean();

    const categories = office?.categories || [];
        // Vista standard con mappa
        const parcelleCount = parcelles.length;
const showWelcomeAddPoint = parcelleCount === 0;

      res.render('indexZoneParcelle', {
      user,
      mode: "field",
      session: req.session,
     // ⭐ AGGIUNTO
      group,
      parcelles,
      categories,
         // 👇 DECISIONE QUI
     showWelcomeAddPoint
    });

  } catch (error) {
    console.error('❌ Errore nel caricamento delle parcelles:', error);
    res.status(500).send('Errore del server');
  }
});

router.get('/indexOfficeParcelle', isAuthenticated, onlyOffice, async (req, res) => {
  try {
        // Recupera l'utente office attuale
    const currentUser = await User.findById(req.session.user._id);
    if (!currentUser) {
      return res.status(404).send("Utente office non trovato");
    }

    const categories = Array.isArray(currentUser.categories)
      ? currentUser.categories
      : [];

    // Recupera SOLO gli utenti field del suo gruppo
    const fieldUsers = await User.find({
      role: 'field',
      groupId: currentUser.groupId,
    });

    console.log("👥 Utenti field trovati:", fieldUsers.length);

    const fieldUserIds = fieldUsers.map((u) => u._id);
    const parcellesRaw = await ParcelleModel.find({
      user: { $in: fieldUserIds },
      groupId: currentUser.groupId
    }).populate('user', 'email');

    console.log("📍 ParcellesRaw trovate:", parcellesRaw.length);
    parcellesRaw.forEach((p,i) => {
      console.log(`[${i+1}] Parcelle: ${p.name}, creato da → ${p.user ? p.user.email : '❓ utente mancante'}`);
    });

    // 👉 unico mapping per il client
    const parcellesForClient = parcellesRaw.map(p => {
      const date = p.createdAt ? new Date(p.createdAt) : null;
      const cats = p.categories || (p.category ? [p.category] : []);

      return {
        _id: p._id,
        name: p.name,
        category: cats.length ? cats.join(', ') : '',
         icon: p.icon || null,   // ✅ aggiungi icon qui se disponibile
        coordinates: p.geometry?.coordinates || [],
        userEmail: p.user?.email || '❓',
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
        createdAtISO: date ? date.toISOString().slice(0, 10) : "",
      };
    });

    const message = req.session.message;
    req.session.message = null;

    // 👉 un solo res.render
    res.render('indexOfficeParcelle', {
      parcelles: parcellesForClient,
      fieldUsers,
      categories,
      user: req.session.user,
      groupId: currentUser.groupId,
      session: req.session,
      message
    });

  } catch (err) {
    console.error('❌ Errore nel recupero delle parcelle per office:', err);
    res.status(500).send('Errore interno del server');
  }
});

router.get('/api/driver-position', isAuthenticated, async (req, res) => {

  const group = await Group.findOne({
    groupId: req.session.user.groupId
  });

  res.json(group?.tournee?.driverPosition || null);
});

router.post('/update-driver-position',  isAuthenticated,
  onlyOffice, async (req, res) => {

  if (!req.session.user) {
    return res.sendStatus(401);
  }

  const { lat, lng } = req.body;

  // recupera il gruppo PRIMA dell'update
const group = await Group.findOne({
  groupId: req.session.user.groupId
});

const oldLat = group?.tournee?.driverPosition?.lat;
const oldLng = group?.tournee?.driverPosition?.lng;

// salva la nuova posizione
await Group.updateOne(
  { groupId: req.session.user.groupId },
  {
    'tournee.driverPosition': {
      lat,
      lng,
      updatedAt: new Date()
    }
  }
);

// stampa il log SOLO se il camion si è spostato
if (
  !oldLat ||
  distanceMeters(oldLat, oldLng, lat, lng) > 20
) {
  console.log(
  `TOGLI ${req.session.user.email} → ${lat}, ${lng}`
);
 // console.log("🚚 Camion:", req.session.user.email);
  // console.log("📍 Nouvelle position:", lat, lng);
 // console.log("🏷️ Groupe:", req.session.user.groupId);
}

  res.json({ success: true });
});


router.post('/start-tournee', isAuthenticated, onlyOffice, async (req, res) => {

  try {

    const group = await Group.findOne({
      groupId: req.session.user.groupId
    });

    if (!group) {
      return res.status(404).json({
        success: false,
        message: "Groupe introuvable"
      });
    }

    // Avvia la tournée
    group.tournee = group.tournee || {};

    group.tournee.active = true;
    group.tournee.startedAt = new Date();
    group.tournee.startedBy = req.session.user._id;

    await group.save();

    console.log(
      "🚚 Tournée démarrée pour le groupe:",
      group.groupId,
      "par:",
      req.session.user.pseudonyme || req.session.user.email
    );

    res.json({
      success: true,
      tournee: group.tournee
    });

  } catch (err) {

    console.error("❌ Erreur démarrage tournée:", err);

    res.status(500).json({
      success: false,
      message: "Erreur lors du démarrage de la tournée"
    });

  }

});

router.post('/stop-tournee', isAuthenticated, onlyOffice, async (req, res) => {

  try {

    const group = await Group.findOne({
      groupId: req.session.user.groupId
    });

    if (!group) {
      return res.status(404).json({
        success: false,
        message: "Groupe introuvable"
      });
    }

    group.tournee = group.tournee || {};

    group.tournee.active = false;

    await group.save();

    console.log(
      "🛑 Tournée arrêtée pour le groupe:",
      group.groupId,
      "par:",
      req.session.user.pseudonyme || req.session.user.email
    );

    res.json({
      success: true,
      tournee: group.tournee
    });

  } catch (err) {

    console.error("❌ Erreur arrêt tournée:", err);

    res.status(500).json({
      success: false,
      message: "Erreur lors de l'arrêt de la tournée"
    });

  }

});

router.get('/indexOfficeGeo', isAuthenticated, onlyOffice, async (req, res) => {
  
  try {
     console.log("VIEW =", req.query.view);
    
    // Recupera l'utente office attuale
    const currentUser = await User.findById(req.session.user._id);
    if (!currentUser) {
      return res.status(404).send("Utente office non trovato");
    }
       // ⭐️ Recupero del gruppo dell’office
    const group = await Group.findOne({ groupId: currentUser.groupId });

    console.log("🚚 GROUP SERVICES INDEX OFFICE:", group?.services);
console.log("🚚 GROUP TYPE INDEX OFFICE:", group?.groupType);

    const currentPlan = group ? group.plan : "free";   // fallback
   
    // recupera il maxPoints dal config
  const maxPoints = PLANS[currentPlan]?.maxPoints || 0;
    const categories = currentUser.categories || [];

    // Recupera SOLO gli utenti field del suo gruppo
    const fieldUsers = await User.find({
      role: "field",
      groupId: currentUser.groupId,
    });

    console.log("👥 Utenti field trovati:", fieldUsers.length);

    const fieldUserIds = fieldUsers.map((u) => u._id); // ObjectId, NON string
   const pointsRaw = await PointModel.find({
        groupId: currentUser.groupId
      }).populate('user', '_id pseudonyme role');
      console.log("🔎 POINTS SERVICE TYPE:");

pointsRaw.forEach(p => {
  console.log({
    id: p._id.toString(),
    name: p.name,
    serviceType: p.serviceType,
    status: p.status
  });
});
    // QUI? 
    // 👇 aggiungi qui i log di debug
    console.log('📍 Punti trovati dopo il filtro:', pointsRaw.length);
     pointsRaw.forEach((p,i) => {
      console.log(`[${i+1}] Punto: ${p.name}, creato da → ${p.user ? p.user.email : '❓ utente mancante'}`);
     });

      // Mappa i punti con userEmail, userId e date
      const points = pointsRaw.map(p => {
        const date = p.createdAt ? new Date(p.createdAt) : null;

        return {
          _id: p._id,
          name: p.name,
          category: p.category,
          attributes: p.attributes,
          coordinates: p.coordinates || [], // necessario per Leaflet
          description: p.description || "", 
           // ⭐️ nuovo
          status: p.status || "a_collecter",
          serviceType: p.serviceType || null,
          
          createdAtFormatted: date
            ? date.toLocaleString("it-IT", {
                day: "2-digit",
                month: "2-digit",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })
            : "",

          createdAtISO: date ? date.toISOString().slice(0, 10) : "", // 👈 campo nascosto per filtro DataTables
          userId: p.user ? p.user._id.toString() : null,
          pseudonyme: p.user? p.user.pseudonyme: "Signalements rapides"
        };
      });
      points.forEach(p => {
             console.log("MAP POINT:", p.name, "→ desc:", p.description);
        });

      console.log("💡 Plan dal DB:", currentPlan);
      // Raggruppa i punti per ciascun field
       const pointsByField = fieldUsers.map(f => ({
          userId: f._id.toString(),
          pseudonyme: f.pseudonyme,
          points: points.filter(p => p.userId === f._id.toString())
        }));
        pointsByField.push({
            userId: null,
            pseudonyme: "📍 Signalements publics",
            points: points.filter(p => p.userId === null)
        });
        console.log("📦 pointsByField:");
pointsByField.forEach(g => {
    console.log("-", g.pseudonyme, "→", g.points.length, "points");
});
        // conta i field del gruppo
const fieldCount = await User.countDocuments({
  groupId: currentUser.groupId,
  role: 'field'
});

// limiti dal piano
const planConfig = PLANS[group.plan];
const maxFields = planConfig.maxFields;

// UX field (come points)
const fieldUX = {
  used: fieldCount,
  limit: maxFields,
  remaining: maxFields - fieldCount,
  blocked: fieldCount >= maxFields
};
const baseUrl = `${req.protocol}://${req.get('host')}`;
const justCreatedGroup = req.session.justCreatedGroup || false;
req.session.justCreatedGroup = false;

const showOfficeEmptyState = points.length === 0;
        // render: PASSA SOLO l'array piatto (pointsForClient) al client
      res.render("indexOfficeGeo", {
        points,            // array piatto, per DataTables / map
        fieldUsers,       // array field users (utile lato client)
        categories,
        pointsByField,
        user: req.session.user,
          group,
        groupId: currentUser.groupId,
     
        plan: currentPlan,
        showOfficeEmptyState,    
        justCreatedGroup,
        fieldUX,
        maxPoints, // <-- passiamo al template
       // message: res.locals.message,  // <-- questo è corretto
        baseUrl,
        session: req.session
      });

  } catch (err) {
    console.error("❌ Errore nel recupero punti per office:", err);
    res.status(500).send("Errore interno del server");
  }
});
// ===========================
// GET /groupFeed
// ===========================
/* router.get('/groupFeed', isAuthenticated, onlyField, async (req, res) => {
  console.log("📩 [groupFeed] Sessione attuale:", req.session);
  console.log("👤 [groupFeed] Utente in sessione:", req.session.user);

  if (!req.session.user) {
    console.warn("⚠️ Nessun utente trovato in sessione!");
    return res.status(401).send("Non autenticato");
  }

  const user = await User.findById(req.session.user._id);
  if (!user) {
    return res.status(404).send("Utente non trovato");
  }

  console.log("✅ Utente DB trovato:", user.email, " | groupId:", user.groupId);
  // 🔥 SOLO punti del gruppo, NESSUN ANON
  const points = await PointModel.find({
     groupId: user.groupId 
    }).populate("user");

  console.log("🧾 [groupFeed] Punti trovati:", points.length);

  res.render("partials/groupFeed", { points, user });
});*/
/*
router.get('/groupFeedPublic', async (req, res) => {
  console.log("📩 [groupFeed] Sessione attuale:", req.session);
  console.log("👤 [groupFeed] Utente in sessione:", req.session.user);

  if (!req.session.user) {
    console.warn("⚠️ Nessun utente trovato in sessione!");
    return res.status(401).send("Non autenticato");
  }

  const user = await User.findById(req.session.user._id);
  if (!user) {
    return res.status(404).send("Utente non trovato");
  }

  console.log("✅ Utente DB trovato:", user.email, " | groupId:", user.groupId);
  // 🔥 SOLO punti del gruppo, NESSUN ANON
  const points = await PointModel.find({
     groupId: user.groupId 
    }).populate("user");

  console.log("🧾 [groupFeed] Punti trovati:", points.length);

  res.render("partials/groupFeed", { points, user });
});
*/

router.get('/openZoneGeo/:groupId',  async (req, res) => {
  try {
    
    const groupId = req.params.groupId;
     console.log("🌍 OPEN GROUP:", groupId);
    // 🔍 Recupera il gruppo
    const group = await Group.findOne({ groupId });
    if (!group) {
      return res.status(400).send("Gruppo non trovato");
    }

      const points = await PointModel.find({
        groupId
      })
      .populate('user', '_id pseudonyme')
      .lean();
      
      console.log("📍 TOTAL POINTS GROUP:", points.length);
    const plan = group.plan;
    const pointLimit = PLANS[plan].maxPoints;

    // 🔍 Office referente
    const referenteOffice = await User.findOne({
      role: 'office',
      groupId
    });
    const categories = referenteOffice?.categories || [];
    
    // 🔢 Calcolo XP Parcelle (somma dei vertici)

// const planCheck = await checkPlanLimit(user._id, user.groupId, 0);
// const planUX = buildPlanUX(planCheck);

// const pointsXp = planCheck.pointsCount;
// const parcelleXp = planCheck.parcellePointsCount;
// const PointsUsed = planCheck.totalUsed;


// 🔢 XP Totale (points + parcelles)
// const PointsUsed = pointsXp + parcelleXp;
//const isFirstSignalement = pointsXp === 0;
    res.render('indexZoneGeo', {
          mode: "open",
          user: null,
          groupId,
          group,
          referenteOffice,
          plan,
          pointLimit,
          points, // 👈 ORA VERO
          categories

    });

  } catch (err) {
    console.error("❌ Errore in /indexZoneGeo:", err);
    res.status(500).send("Errore interno");
  }
});


router.get('/indexZoneGeo', isAuthenticated, onlyField, async (req, res) => {
  try {
    const user = req.session.user;

    console.log("🧪 FIELD user:", user.pseudonyme, "groupId:", user.groupId);

    // 🔍 Recupera il gruppo
    const group = await Group.findOne({ groupId: user.groupId });
    
    console.log("🧪 GROUP:", group);
console.log("🧪 GROUP TYPE:", group.groupType);
   
    if (!group) {
      return res.status(400).send("Gruppo non trovato");
    }
    // 🧩 Form Observation configurato per questo gruppo
    let observationForm = null;

    if (group.groupType === "observation") {
      observationForm = await ObservationForm.findOne({
        groupId: user.groupId
      });

      console.log("🧩 ObservationForm:", observationForm);
    }
        // 👇 AGGIUNGI QUESTO
    const points = await PointModel.find({
      groupId: user.groupId
    })
    .populate('user', '_id pseudonyme email role')
    .lean();


    console.log("📍 TOTAL POINTS GROUP:", points.length);
    const plan = group.plan;
    const pointLimit = PLANS[plan].maxPoints;

    // 🔍 Office referente
    const referenteOffice = await User.findOne({
      role: 'office',
      groupId: user.groupId
    });
    const categories = referenteOffice?.categories || [];
    
    // 🔢 Calcolo XP Parcelle (somma dei vertici)

const planCheck = await checkPlanLimit(user._id, user.groupId, 0);
const planUX = buildPlanUX(planCheck);

const pointsXp = planCheck.pointsCount;
const parcelleXp = planCheck.parcellePointsCount;
const PointsUsed = planCheck.totalUsed;


// 🔢 XP Totale (points + parcelles)
// const PointsUsed = pointsXp + parcelleXp;
const isFirstSignalement = pointsXp === 0;


    res.render('indexZoneGeo', {
      mode: "field",
      user,
      referenteOffice,
      plan,
      pointLimit,
      group,
      formType: group.formType,
      pointsXp,        // 👈 SOLO punti
      parcelleXp,      // 👈 SOLO parcelle
      PointsUsed,      // 👈 TOTALE (per il limite)
      planUX,      // <-- QUI
        points, // 👈 ORA VERO
      categories, // <-- aggiungi qui
      observationForm,
       // 👇 DECISIONE QUI
      showWelcomeAddPoint: isFirstSignalement
    });

  } catch (err) {
    console.error("❌ Errore in /indexZoneGeo:", err);
    res.status(500).send("Errore interno");
  }
});

async function loadPointAndGroup(req, res, next) {
  try {
    const point = await PointModel.findById(req.params.id);
    if (!point) return res.status(404).send('Punto non trovato');
    req.point = point;
    req.resourceGroupId = point.groupId; // o come lo chiami nel DB
    next();
  } catch (err) {
    console.error(err);
    res.status(500).send('Errore server');
  }
}

router.post('/update-categories', isAuthenticated, onlyOffice, async (req, res) => {
  console.log('🟡 [update-categories] INIZIO');
  console.log('📩 Body ricevuto:', JSON.stringify(req.body, null, 2));
console.log("SESSIONE:", req.session);
  try { 
        // ✅ Inizializza la variabile deleteResult all'inizio
    let deleteResult = { deletedCount: 0 };
  // 2️⃣ RECUPERO UTENTE
  const currentUser = await User.findById(req.session.user._id);
      if (!currentUser) {
        return res.status(404).json({
          success: false,
          message: "Utente non trovato"
        });
      }

    let updatedCategories = [];
    // 🧩 CASO 1 — aggiornamento MULTIPLO
    if (req.body.categories && Array.isArray(req.body.categories)) {
      console.log("🔁 Modalità MULTIPLA");
      console.log("📋 Ricevute categorie:", req.body.categories);

   const clean = req.body.categories
  .filter(c => c.name && c.name.trim())
  .map(c => ({
    name: c.name.trim(),
    icon: c.icon?.trim() || '⚠️'  // se non c'è emoji, metto ⚠️ di default
  }));


      currentUser.categories = clean;
      await currentUser.save();
      updatedCategories = currentUser.categories;
      console.log("✅ Salvate su utente:", updatedCategories);
      await User.updateMany(
        { role: 'field', groupId: currentUser.groupId },
        { $set: { categories: currentUser.categories } }
      );
      console.log(`📡 Propagate ai field del gruppo ${currentUser.groupId}`);
      // 🔹 Elimina punti orfani con categorie obsolete
const validCategoryNames = updatedCategories.map(c => c.name);

if (validCategoryNames.length > 0) {

    deleteResult = await PointModel.deleteMany({
        groupId: currentUser.groupId,
        category: { $nin: validCategoryNames }
    });

} else {

    deleteResult = { deletedCount: 0 };

}
console.log(`🧹 Eliminati ${deleteResult.deletedCount} punti con categorie obsolete`);
    }   
    // 🧩 CASO 2 — aggiornamento SINGOLO (vecchia UI)
    else if (req.body.newCategories) {
      console.log("🧩 Modalità SINGOLA");
      console.log("📩 Dati:", req.body);

      const { newCategories, icon, customEmoji } = req.body;
      let finalIcon = icon;
      if (icon === 'custom' && customEmoji && customEmoji.trim() !== '') {
        finalIcon = customEmoji.trim();
      }

      const parsedCategories = newCategories
        .split(',')
        .map(c => c.trim())
        .filter(Boolean)
        .map(c => ({ name: c, icon: finalIcon || 'red' }));

      console.log("👉 Parsed:", parsedCategories);

      currentUser.categories = parsedCategories;
      await currentUser.save();
      updatedCategories = currentUser.categories;

      await User.updateMany(
        { role: 'field', groupId: currentUser.groupId },
        { $set: { categories: currentUser.categories } }
      );
      console.log(`📡 Propagate nuove categorie (singolo set) al gruppo ${currentUser.groupId}`);
    }

    // 🧩 CASO 3 — aggiornamento icona singola
    else if (req.body.category && req.body.icon) {
      console.log("🎯 Modalità SINGOLA ICON UPDATE:", req.body);
      const { category, icon } = req.body;

      const result = await User.updateOne(
        { _id: currentUser._id, "categories.name": category },
        { $set: { "categories.$.icon": icon || "red" } }
      );

      console.log("📌 Aggiornamento singola categoria:", result);
      const updatedUser = await User.findById(currentUser._id);
      updatedCategories = updatedUser.categories;

      await User.updateMany(
        { role: 'field', groupId: currentUser.groupId },
        { $set: { categories: updatedCategories } }
      );
      console.log(`📡 Propagate nuove icone singole ai field del gruppo ${currentUser.groupId}`);
      // Aggiorna category dei punti per il nuovo nome/emoji
      // ⛔ Cancella punti con categorie NON più valide
const validCategoryNames = updatedCategories.map(c => c.name);

deleteResult = await PointModel.deleteMany({
  groupId: currentUser.groupId,
  category: { $nin: validCategoryNames }
});

console.log(
  `🧹 Eliminati ${deleteResult.deletedCount} punti con categorie obsolete`
);

      // 1️⃣ Creiamo una mappa dai vecchi nomi ai nuovi nomi/icone
const oldToNewMap = {};
updatedCategories.forEach(c => {
  // Se hai i vecchi nomi li metti qui, altrimenti mappa nome → stesso nome
  oldToNewMap[c.name] = c.name; // se cambi solo l'emoji ma il nome resta, basta così
});

// 2️⃣ Recuperiamo tutti i punti del gruppo
const pointsToUpdate = await Point.find({ groupId: currentUser.groupId });

// 3️⃣ Aggiorniamo lato JS
for (let p of pointsToUpdate) {
  if (oldToNewMap[p.category]) {
    // assegna il nuovo nome se cambia, e la nuova icona se vuoi
    p.category = oldToNewMap[p.category];
    // Se vuoi aggiornare anche l’icona direttamente:
    const newCat = updatedCategories.find(c => c.name === p.category);
    if (newCat) {
      p.icon = newCat.icon;
    }
    await p.save();
  }
}
console.log(`📌 Aggiornate categorie e icone dei punti per il gruppo ${currentUser.groupId}`);
    }
    else {
      console.warn("⚠️ Formato req.body non riconosciuto:", req.body);
      return res.status(400).json({ success: false, message: "Formato dati non valido" });
    }
    console.log("✅ Categorie aggiornate FINAL:", updatedCategories);
    return res.json({ success: true, 
      categories: updatedCategories,
      deletedPoints: deleteResult.deletedCount  // numero punti eliminati
    });


      } catch (err) {
        console.error("❌ Errore update-categories:", err);
        res.status(500).json({ success: false, message: "Errore server" });
      }
    });

// GET addParcelle
router.get("/addParcelle", isAuthenticated, async (req, res) => {
  console.log("Accesso a /addParcelle - sessione utente:", req.session?.user?._id || "Nessuna sessione");

  if (!req.session.user) {
    console.log("Utente non autenticato, reindirizzamento a /login");
    return res.redirect("/login");
  }

  try {
    // 🔹 Utente field loggato
    const currentUser = await User.findById(req.session.user._id);

    // 🔹 Office dello stesso gruppo
    const office = await getOfficeByGroupId(currentUser.groupId);
    // 🔹 Categorie disponibili
    const categorieDisponibili = office?.categories || ['A', 'B', 'C', 'D', 'E'];
     // const status = ["A_VERIFIER", "OK", "NON_CONFORME"];
    
    // 🔹 Definisci userId e groupId
    const userId = currentUser._id;

    const groupId = currentUser.groupId;
    const points = await PointModel.find({
            user: currentUser._id
          }).lean();
    const planCheck = await checkPlanLimit(
            userId,
            groupId,
            0 // ⬅️ zero, perché è solo preview
          );
 const status = ["A_VERIFIER", "OK", "NON_CONFORME"];
    res.render("ajoute_parcelle", {
      title: 'Parcelle Form Page',
      user: currentUser,                // Passi l'utente loggato
      categories: categorieDisponibili, // Le categorie collegate all’office
      status,
       points,          // 👈 aggiungi questa riga
      pointsUsed: planCheck.totalUsed,
       planLimit: planCheck.planLimit,
       canAddParcelle: planCheck.allowed
    });
  } catch (error) {
    console.error("❌ Errore in GET /addParcelle:", error);
    res.status(500).send("Errore interno del server");
  }
});

// office cancella punti post("/service/addPoint e
router.delete("/service/point/:pointId", isAuthenticated, onlyOffice, async (req, res) => {
   console.log("🗑️ DELETE SERVICE ROUTE");
    try {

        const point = await PointModel.findByIdAndDelete(req.params.pointId);
        console.log("RISULTATO DELETE =", point);
        if (!point) {
          console.log("❌ Punto non trovato");
            return res.json({
                success: false,
                message: "Point introuvable"
            });
        }
         console.log("✅ Punto eliminato:", point._id);
        return res.json({
            success: true
        });

    } catch (err) {

        console.error(err);

        return res.status(500).json({
            success: false
        });

    }

});

router.post("/service/addPoint", uploadSingle, async (req, res) => {
  try {

    const { name, point, category, description, groupId } = req.body;

    // 1️⃣ Recupera il gruppo
    const group = await Group.findOne({ groupId });

    if (!group) {
      return res.status(404).json({
        success: false,
        message: "Groupe introuvable"
      });
    }

    // 2️⃣ Recupera l'office del gruppo
    const office = await User.findOne({
      role: "office",
      groupId
    });

    if (!office) {
      return res.status(404).json({
        success: false,
        message: "Office introuvable"
      });
    }

    // 3️⃣ Valida categoria (riusi la tua funzione)
    const categoryData = validateCategory(office, category);

    // 4️⃣ Parsing GeoJSON (riusi la tua funzione)
    const { lng, lat } = parsePointGeoJSON(point);

    // 5️⃣ Crea il punto
    const newPoint = await PointModel.create({
      user: null, // pubblico
      name,
      category: categoryData.name,
      description,
      coordinates: [lng, lat],
      groupId,
      source: "public",
      icon: categoryData.icon,
      image: null
    });
    console.log("🟢 POINT SAVED:", {
  id: newPoint._id.toString(),
  groupId: newPoint.groupId,
  category: newPoint.category,
  coordinates: newPoint.coordinates
});
    return res.json({
      success: true,
      point: newPoint
    });

  } catch (err) {

    console.error(err);

    return res.status(500).json({
      success: false,
      message: err.message
    });

  }
});
// Gestisce la ricezione del punto dal form
router.post('/addPoint', isAuthenticated, onlyField, uploadSingle, async (req, res) => {
  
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
let observationForm = null;

if (group.groupType === "observation") {

  observationForm = await ObservationForm.findOne({ groupId });

  if (observationForm) {
    console.log("🧩 ObservationForm trouvé:", observationForm._id);
  } else {
    console.log("🧩 Aucun ObservationForm configuré — champs personnalisés facultatifs");
  }
}

 const observationData = req.body.observation || {};

// 🔐 Valida e normalizza i campi Observation
let cleanObservationData = {};

if (group.groupType === "observation" && observationForm) {

  for (const field of observationForm.fields) {

    const fieldName = field.name;

    // Il Field ha inviato questo campo?
    const hasValue = Object.prototype.hasOwnProperty.call(
      observationData,
      fieldName
    );

    // Campo obbligatorio
    if (field.required && !hasValue) {
      return res.status(400).json({
        success: false,
        message: `Le champ "${field.label}" est obligatoire.`
      });
    }

    // Se non è stato inviato e non è obbligatorio,
    // non lo aggiungiamo agli attributes
    if (!hasValue) {
      continue;
    }

    let value = observationData[fieldName];

    // 🔢 NUMBER
    if (field.type === "number") {

      if (value === "") {
        value = null;
      } else {
        value = Number(value);

        if (Number.isNaN(value)) {
          return res.status(400).json({
            success: false,
            message: `Valeur invalide pour "${field.label}".`
          });
        }
      }
    }

    // ☑️ BOOLEAN
    else if (field.type === "boolean") {

      if (value === true || value === "true") {
        value = true;
      } else if (value === false || value === "false") {
        value = false;
      } else {
        return res.status(400).json({
          success: false,
          message: `Valeur invalide pour "${field.label}".`
        });
      }
    }

    // 🔤 TEXT
    else if (field.type === "text") {
      value = String(value);
    }

    // 📋 SELECT
    else if (field.type === "select") {

      value = String(value);

      if (
        field.options &&
        field.options.length > 0 &&
        !field.options.includes(value)
      ) {
        return res.status(400).json({
          success: false,
          message: `Valeur non autorisée pour "${field.label}".`
        });
      }
    }

    cleanObservationData[fieldName] = value;
  }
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
});   // <--- CHIUSURA del router.post(...)

router.get("/pricing", (req, res) => {
    const user = req.session.user;

    if (!user) {
        return res.redirect("/login");        // anonimi → login
    }

    if (user.role !== "office") {
        return res.redirect("/");   
    }

      res.render("pricing", { 
        user, 
        session: req.session // ✅ aggiungi session
    });

  });
// routes/articlesGeo.js o groups.js (dove tieni le route office)
router.post('/upgrade-plan', isAuthenticated, onlyOffice, async (req, res) => {
  console.log("🔑 Route /upgrade-plan raggiunta, utente:", req.session.user);
  console.log("📨 req.body:", req.body);

  try {
    const user = req.session.user;
    if (!user) return res.status(401).send("Non authentifié.");

    const group = await Group.findOne({ groupId: user.groupId });
    if (!group) return res.status(404).send("Groupe introuvable.");

    const { newPlan } = req.body;
    if (!newPlan || !["free", "pro", "enterprise"].includes(newPlan)) {
      return res.status(400).send("Plan invalide.");
    }

   // 🔁 Aggiorna piano + METADATA
    group.plan = newPlan;
    group.planUpdatedAt = new Date();
    group.planSource = "manual_simulation"; // 👈 ORA È TRACCIATO
   
    await group.save();
    console.log(`✅ Groupe ${group.groupId} passé au plan: ${newPlan}`);
    
    // 🔁 sincronizza sessione
    req.session.user.plan = newPlan;
    // Messaggio flash in francese
   
req.session.save(() => {
  res.redirect('/indexOfficeGeo');
});
    // 🔹 Redirect a /pricing (anziché res.json)
   // res.redirect('/indexOfficeGeo');

  } catch (err) {
    console.error("❌ Erreur /upgrade-plan:", err);
    res.redirect('/indexOfficeGeo');
  }
});

// ✅ Gestisce la ricezione della parcella dal form
router.post("/ajoute_parcelle", isAuthenticated, onlyField, async (req, res) => {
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
});


router.delete('/points/:pointId', isAuthenticated, onlyField, async (req, res) => {
  const userId = req.session.user._id;
  const pointId = req.params.pointId;

  try {
    const point = await PointModel.findOneAndDelete({
      _id: pointId,
      user: userId
    });

    if (!point) {
      return res.status(404).json({ success: false });
    }

    const newXp = await PointModel.countDocuments({ user: userId });
    await User.findByIdAndUpdate(userId, { xp: newXp });
    req.session.user.xp = newXp;

    res.json({ success: true, xp: newXp });

  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

router.get('/delete-point/:parcelleId', isAuthenticated, onlyField, async (req, res) => {
  console.log("\n🌐 MATCHED ROUTE: /delete-point/:parcelleId");
  console.log("URL richiesto:", req.originalUrl);
  console.log("Param parcelleId:", req.params.parcelleId);
  try {
    const userId = req.session.user?._id;
    const parcelleId = req.params.parcelleId;
   
    console.log(`\n=== INIZIO DELETE POINT ===`);
    console.log(`ID utente: ${userId}`);
    console.log(`Parcelle ID: ${parcelleId}`);
 
    // Trova la parcella
    const parcelle = await ParcelleModel.findOne({ _id: parcelleId, user: userId });

    if (!parcelle) {
      console.log(`Parcella non trovata o non autorizzato`);
      return res.status(404).send('Parcella non trovata o non autorizzato');
    }
// Verifica se il poligono è chiuso (prima == ultima)
const { lat, lng } = req.query;
const coords = parcelle.geometry.coordinates[0];

const indexToRemove = coords.findIndex(
  pt => pt[0] === parseFloat(lng) && pt[1] === parseFloat(lat)
);
if (indexToRemove === -1) {
  console.log(`❌ Punto con lat=${lat}, lng=${lng} non trovato nella parcella.`);
  return res.status(400).send('Punto non trovato');
}
    // Rimuove il punto
    coords.splice(indexToRemove, 1);
        
    // normalizza: togli chiusura se presente
const realPoints =
  coords.length > 1 &&
  coords[0][0] === coords[coords.length - 1][0] &&
  coords[0][1] === coords[coords.length - 1][1]
    ? coords.slice(0, -1)
    : coords;

// se meno di 3 punti reali → elimina parcella
if (realPoints.length < 3) {
  await ParcelleModel.deleteOne({ _id: parcelleId });
  console.log(`🗑️ Parcella ${parcelleId} eliminata (meno di 3 punti reali)`);
  return res.redirect('/indexZoneParcelle');
}

// richiudi poligono
realPoints.push(realPoints[0]);

await ParcelleModel.updateOne(
  { _id: parcelleId },
  { $set: { 'geometry.coordinates.0': realPoints } }
);


    // Ricostruisce il poligono chiuso
    if (coords[0][0] !== coords[coords.length - 1][0] || coords[0][1] !== coords[coords.length - 1][1]) {
      coords.push(coords[0]); // Chiude il poligono se non è già chiuso
      console.log(`🔄 Poligono chiuso automaticamente.`);
    }

    // Aggiorna la parcella
    await ParcelleModel.updateOne(
      { _id: parcelleId },
      { $set: { 'geometry.coordinates.0': coords } }
    );
console.log(`✅ Punto lat=${lat}, lng=${lng} rimosso da parcella ${parcelleId}`);
    console.log(`Nuove coordinate (${coords.length}):`, coords);
    console.log(`=== FINE DELETE POINT ===\n`);

    res.redirect('/indexZoneParcelle');
  } catch (err) {
    console.error('❌ Errore durante la rimozione del punto:', err);
    res.status(500).send('Errore del server');
  }
});

router.get('/delete-parcelle/:id', isAuthenticated, async (req, res) => {
    console.log("\n🌐 MATCHED ROUTE: /delete-parcelle/:id");
  console.log("URL richiesto:", req.originalUrl);
  console.log("Param id:", req.params.id);

  const userId = req.session.user?._id;
  const parcelleId = req.params.id;

  try {
    const parcelle = await ParcelleModel.findOne({ _id: parcelleId, user: userId });

    if (!parcelle) {
      console.warn(`⚠️ Parcelle non trovata o accesso non autorizzato`);
      return res.status(404).send('Parcelle non trovata o accesso non autorizzato');
    }

    await ParcelleModel.deleteOne({ _id: parcelleId });

    console.log(`🗑️ Parcelle ${parcelleId} eliminata con successo`);
    res.redirect('/indexZoneParcelle?view=parcelles');
  } catch (err) {
    console.error('❌ Errore durante l\'eliminazione della parcella:', err);
    res.status(500).send('Errore del server');
  }
});

router.post('/groups/:groupId/toggle-visibility', async (req, res) => {
  const { groupId } = req.params;

  const user = req.session.user || null;
  const isGroupOffice = user && user.role === 'office' && user.groupId === groupId;
  const isAdmin = user && user.role === 'admin';

  if (!isGroupOffice && !isAdmin) {
    return res.status(403).send('Accesso negato');
  }

  const group = await Group.findOne({ groupId });

  if (!group) {
    return res.status(404).send('Gruppo non trovato');
  }

  group.isPublic = !group.isPublic;
  await group.save();

  res.redirect(`/groups/${groupId}`);
});


// GET /points/:pointId
router.get('/points/:pointId', isAuthenticated, async (req, res) => {
  const { pointId } = req.params;
  const user = req.session.user;

  const point = await PointModel.findById(pointId);
  if (!point) {
    return res.status(404).send("Point non trovato");
  }

  // 🔐 permessi
  const canEdit =
    user &&
    (
      user.role === 'admin' ||
      (user.role === 'office' && user.groupId === point.groupId) ||
      (user.role === 'field' && String(point.user) === String(user._id))
    );

  res.render('point-detail', {
    point,
    user,
    canEdit
  });
});
// GET /points/:pointId/show
router.get('/points/:pointId/show', isAuthenticated, async (req, res) => {
  const { pointId } = req.params;

  const point = await PointModel.findById(pointId);
  if (!point) return res.status(404).send("Point non trovato");

  res.render('point-show', {
    point
  });
});

router.post('/points/:pointId/update', isAuthenticated, async (req, res) => {
  const user = req.session.user;
  const { pointId } = req.params;

  const point = await PointModel.findById(pointId);
  if (!point) return res.status(404).send("Point non trovato");

  const canEdit =
    user &&
    (
      user.role === 'admin' ||
      (user.role === 'office' && user.groupId === point.groupId) ||
      (user.role === 'field' && String(point.user) === String(user._id))
    );

  if (!canEdit) {
    return res.status(403).send("Accesso negato");
  }

    const { description } = req.body;
    point.description = description;
 
      await point.save();
      
console.log("📝 Description salvata:", point.description);
  res.redirect(`/indexZoneGeo`);
});

router.param("pointId", async (req, res, next, pointId) => {
  console.log("\n🔧 router.param('pointId') TRIGGERED");
  console.log("URL:", req.originalUrl);
  console.log("pointId ricevuto:", pointId);

  if (!pointId || pointId === "undefined") {
    return res.status(400).json({ error: "ID punto mancante" });
  }

  try {
    const point = await PointModel.findById(pointId);
    if (!point) {
      return res.status(404).json({ error: "Punto non trovato" });
    }
    req.point = point;
    next();
  } catch (err) {
    console.error("❌ Errore DB:", err);
    res.status(500).json({ error: "Errore server" });
  }
});

router.get("/point/:pointId", isAuthenticated, async (req, res) => {
  try {
    const user = req.session.user;

    const group = await Group.findOne({ groupId: user.groupId });
    const plan = group.plan;
    const pointLimit = PLANS[plan].maxPoints;

    const referenteOffice = await User.findOne({
      role: 'office',
      groupId: user.groupId
    });

    const categories = referenteOffice?.categories || [];

    const parcelles = await ParcelleModel.find({ user: user._id });

    let parcelleXp = 0;
    parcelles.forEach(p => {
      const coords = p.geometry?.coordinates?.[0] || [];
      if (coords.length > 1) parcelleXp += coords.length - 1;
    });

    const pointsXp = await PointModel.countDocuments({ user: user._id });

    const planCheck = await checkPlanLimit(user._id, user.groupId, 0);
    const planUX = buildPlanUX(planCheck);

    res.render("indexZoneGeo", {
      user,
      referenteOffice,
      plan,
     // ✅ DOPO
      planLimit: pointLimit,
      pointsXp,
      parcelleXp,
      PointsUsed: pointsXp + parcelleXp,
      planUX,
      categories,
      showWelcomeAddPoint: false,

      // 👇 QUESTO È IL TUO DEEP LINK
      pointId: req.params.pointId
    });

  } catch (err) {
    console.error(err);
    res.status(500).send("Errore");
  }
});

router.post(
    '/points/:pointId/collect',
    isAuthenticated,
    onlyOffice,
    async (req, res) => {
        try {
            const point = await PointModel.findById(req.params.pointId);

            if (!point) {
                return res.status(404).json({
                    success: false,
                    message: 'Point non trouvé'
                });
            }

            // Sécurité : le point doit appartenir au groupe de l'office
            if (String(point.groupId) !== String(req.session.user.groupId)) {
                return res.status(403).json({
                    success: false,
                    message: 'Accès interdit'
                });
            }

          if (point.status === 'collecte') {
                    point.status = 'a_collecter';
                } else {
                    point.status = 'collecte';
                }

                await point.save();
              console.log("✅ POINT COLLECTÉ:", {
                  id: point._id.toString(),
                  status: point.status
              });
            res.json({
                success: true,
                status: point.status
            });

        } catch (err) {
            console.error('❌ Erreur collecte point:', err);

            res.status(500).json({
                success: false,
                message: 'Erreur serveur'
            });
        }
    }
);
router.post(
  '/points/:pointId/livrer',
  isAuthenticated,
  onlyOffice,
  async (req, res) => {
    try {
      const point = await PointModel.findById(req.params.pointId);

      if (!point) {
        return res.status(404).json({
          success: false,
          message: 'Point non trouvé'
        });
      }

      // Sécurité : le point doit appartenir au groupe de l'office
      if (String(point.groupId) !== String(req.session.user.groupId)) {
        return res.status(403).json({
          success: false,
          message: 'Accès interdit'
        });
      }

      // Toggle : à livrer <-> livré
      if (point.status === 'livre') {
        point.status = 'a_livrer';
      } else {
        point.status = 'livre';
      }

      await point.save();
       console.log("✅ POINT LIVRE':", {
        id: point._id.toString(),
        status: point.status
                });
      res.json({
        success: true,
        status: point.status
      });

    } catch (err) {
      console.error('❌ Erreur livraison:', err);

      res.status(500).json({
        success: false,
        message: 'Erreur serveur'
      });
    }
  }
);

// ✅ Endpoint per ottenere sempre le categorie aggiornate dell’utente loggato
router.get("/api/categories", isAuthenticated, async (req, res) => {
  try {
    const user = await User.findById(req.session.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: "Utente non trovato" });
    }
    res.json({ success: true, categories: user.categories || [] });
  } catch (err) {
    console.error("❌ Errore /api/categories:", err);
    res.status(500).json({ success: false, message: "Errore server" });
  }
});

/*
const environment = new paypal.core.SandboxEnvironment(
  process.env.PAYPAL_CLIENT_ID,
  process.env.PAYPAL_SECRET
);

// 👇 METTILO QUI
console.log(
  "PAYPAL CHECK:",
  process.env.PAYPAL_CLIENT_ID?.length,
  process.env.PAYPAL_SECRET?.length
);
const client = new paypal.core.PayPalHttpClient(environment);

router.post('/pay/pro', isAuthenticated, onlyOffice, async (req, res) => {
  const request = new paypal.orders.OrdersCreateRequest();
  request.prefer("return=representation");
  request.requestBody({
    intent: "CAPTURE",
    purchase_units: [{
      amount: { currency_code: "EUR", value: "29.00" },
      description: "Upgrade Plan PRO"
    }],
    application_context: {
      return_url: "http://localhost:3000/paypal/success",
      cancel_url: "http://localhost:3000/paypal/cancel"
    }
  });

  try {
    const order = await client.execute(request);
    const approvalUrl = order.result.links.find(l => l.rel === "approve").href;
    res.redirect(approvalUrl);
  } catch (err) {
    console.error(err);
    res.redirect('/indexOfficeGeo');
  }
});*/

router.post('/pay/pro', isAuthenticated, onlyOffice, async (req, res) => {
    try {
  // SIMULAZIONE
  const user = req.session.user;
  const group = await Group.findOne({ groupId: user.groupId });
  
  const newPlan = "pro";  // <-- qui definisci il piano
  const now = new Date();
  const expiry = new Date(now);
  expiry.setDate(expiry.getDate() + 1); // demo 7 giorni

  group.plan = newPlan; // <-- lo usi qui
  group.planUpdatedAt = now;
  group.planExpiresAt = expiry;
  group.planUpdatedAt = now;
  group.planSource = 'manual_simulation'; // <-- importantissimo
  await group.save();

    // NOTIFICA QUI
try {
  await notifyAdminUpgrade({
    groupId: group.groupId,
    userEmail: user.email,
    newPlan: newPlan
  });
console.log("✅ NOTIFICA INViata:", {
  groupId: group.groupId,
  userEmail: user.email,
  newPlan: newPlan
});

} catch (err) {
      console.error("❌ ERRORE NOTIFICA:", err);
    }
  req.session.user.plan = 'pro';
  req.session.save(() => res.redirect('/indexOfficeGeo'));
    
  } catch (err) {
    console.error("❌ ERRORE ROUTE /pay/pro:", err);
    res.redirect('/indexOfficeGeo');
  }

});

router.get('/paypal/success', isAuthenticated, onlyOffice, async (req, res) => {
  try {
    const { token } = req.query;
    if (!token) return res.redirect('/indexOfficeGeo');

    const request = new paypal.orders.OrdersCaptureRequest(token);
    request.requestBody({});

    const capture = await client.execute(request);

    if (capture.result.status !== 'COMPLETED') {
      console.error('❌ Pagamento non completato', capture.result);
      return res.redirect('/indexOfficeGeo');
    }

    const user = req.session.user;
    const group = await Group.findOne({ groupId: user.groupId });
    if (!group) return res.redirect('/indexOfficeGeo');

    group.plan = 'pro';
    await group.save();

    req.session.user.plan = 'pro';
    req.session.save(() => res.redirect('/indexOfficeGeo'));

  } catch (err) {
    console.error('❌ PayPal success error:', err);
    res.redirect('/indexOfficeGeo');
  }
});

router.get('/paypal/cancel', isAuthenticated, onlyOffice, (req, res) => {
  res.redirect('/indexOfficeGeo');
});


module.exports = router