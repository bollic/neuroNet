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
// CONTROLLERS
const zoneGeoController = require('../controllers/zoneGeoController');
const publicGeoController = require('../controllers/publicGeoController');
const parcelleController = require('../controllers/parcelleController');
const officeGeoController = require('../controllers/officeGeoController');
const pointController = require('../controllers/pointController');
const categoryController = require('../controllers/categoryController');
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

// PAGE PUBLIQUE — TERRIA OBSERVATION
router.get('/observation', (req, res) => {
  res.render('observation', {
    title: 'Terria Observation',
    user: req.session.user || null
  });
});

router.get('/mentions-legales', (req, res) => {
  res.render('mentionsLegales');
});

router.get('/confidentialite', (req, res) => {
  res.render('confidentialite');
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

router.put(
  '/points/:pointId',
  isAuthenticated,
  onlyField,
  uploadSingle,
  pointController.updatePoint
);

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
  const { label, type, required, options } = req.body;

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
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, ""),

    label: label.trim(),

    type,

    required: required === 'on',

    options: type === "select" && typeof options === "string"
  ? [...new Set(
      options
        .split(",")
        .map(option => option.trim())
        .filter(Boolean)
    )]
  : []
  });

  await observationForm.save();

  console.log("💾 FORMULAIRE OBSERVATION :", observationForm);

  res.redirect(`/groups/${groupId}`);
});
// 🗑️ Supprimer un champ du formulaire d'observation
router.post('/groups/:groupId/observation-form/delete-field', async (req, res) => {

  try {

    const { groupId } = req.params;
    const { fieldName } = req.body;
    const user = req.session.user;

    // 🔐 Contrôle des permissions
    if (
      !user ||
      (user.role !== 'admin' &&
        !(user.role === 'office' && user.groupId === groupId))
    ) {
      return res.status(403).send("Accès interdit");
    }

    // 🔎 Récupération du formulaire
    const observationForm = await ObservationForm.findOne({ groupId });

    if (!observationForm) {
      return res.status(404).send("Formulaire introuvable");
    }

    if (typeof fieldName !== "string" || !fieldName.trim()) {
      return res.status(400).send("Champ invalide");
    }

    // 🗑️ Suppression du champ
    observationForm.fields = observationForm.fields.filter(
      field => field.name !== fieldName
    );

    await observationForm.save();

    console.log("🗑️ Champ supprimé :", fieldName);

    res.redirect(`/groups/${groupId}`);

  } catch (err) {

    console.error("Erreur suppression champ :", err);

    res.status(500).send("Erreur lors de la suppression du champ");

  }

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
router.get('/indexOfficeCombined', isAuthenticated, onlyOffice, async (req, res) => {
  try {
    const user = req.session.user;

    // Recupera il gruppo
    const group = await Group.findOne({
      groupId: user.groupId
    });

    if (!group) {
      return res.status(400).send("Groupe introuvable");
    }

    // Recupera i dichiaranti del gruppo
    const fieldUsers = await User.find({
      groupId: user.groupId,
      role: "field"
    }).lean();

    const fieldUserIds = fieldUsers.map(u => u._id);

    // Tutte le parcelle dei dichiaranti
    const parcelles = await ParcelleModel.find({
      user: { $in: fieldUserIds }
    }).lean();

    // Tutti i punti dei dichiaranti
    const points = await PointModel.find({
      user: { $in: fieldUserIds }
    }).populate("user", "pseudonyme").lean();

    // Categorie del responsabile
    const referenteOffice = await User.findOne({
      role: "office",
      groupId: user.groupId
    }).lean();

    const categories = referenteOffice?.categories || [];

    res.render("indexOfficeCombined", {
      mode: "office",
      user,
      group,
      parcelles,
      points,
      categories,
      fieldUsers
    });

  } catch (err) {
    console.error("❌ Errore in /indexOfficeCombined:", err);
    res.status(500).send("Erreur interne");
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
router.get(
  '/indexZoneParcelle',
  isAuthenticated,
  onlyField,
  parcelleController.getZoneParcelle
);
router.get(
  '/indexOfficeParcelle',
  isAuthenticated,
  onlyOffice,
  parcelleController.getOfficeParcelle
);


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
router.get(
  '/indexOfficeGeo',
  isAuthenticated,
  onlyOffice,
  officeGeoController.getOfficeGeo
);


router.get(
  '/openZoneGeo/:groupId',
  publicGeoController.getPublicGeo
);

router.get(
  '/indexZoneGeo',
  isAuthenticated,
  onlyField,
  zoneGeoController.getZoneGeo
);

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

router.post(
  '/update-categories',
  isAuthenticated,
  onlyOffice,
  categoryController.updateCategories
);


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

router.post(
  '/addPoint',
  isAuthenticated,
  onlyField,
  uploadSingle,
  pointController.addPoint
);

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
    router.post(
      '/ajoute_parcelle',
      isAuthenticated,
      onlyField,
      parcelleController.addParcelle
    );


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

router.post('/delete-parcelle/:id', isAuthenticated, async (req, res) => {
  const userId = req.session.user?._id;
  const parcelleId = req.params.id;

  // Il modulo deve partire da una pagina di Terria.
  if (req.get('Sec-Fetch-Site') !== 'same-origin') {
    return res.sendStatus(403);
  }

  if (!mongoose.Types.ObjectId.isValid(parcelleId)) {
    return res.sendStatus(400);
  }

  try {
    const user = await User.findById(userId);
    if (!user) return res.sendStatus(403);

    let filtro;
    let pagina;

    if (user.role === 'field') {
      filtro = { _id: parcelleId, user: userId };
      pagina = '/indexZoneParcelle?view=parcelles';
    } else if (user.role === 'office' && user.groupId) {
      filtro = { _id: parcelleId, groupId: user.groupId };
      pagina = '/indexOfficeParcelle';
    } else {
      return res.sendStatus(403);
    }

    const risultato = await ParcelleModel.deleteOne(filtro);

    if (risultato.deletedCount === 0) {
      return res.status(404).send('Parcelle introuvable.');
    }

    return res.redirect(303, pagina);
  } catch (err) {
    console.error('Erreur lors de la suppression de la parcelle', err);
    return res.sendStatus(500);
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