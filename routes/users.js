const express = require("express");
const router = express.Router();
const fs = require('fs');
const bcrypt = require('bcryptjs'); // Utilisé pour comparer les mots de passe hachés
const mongoose = require('mongoose');
const User = require('../models/users');

const PointModel = require('../models/Point'); // aggiorna il path se necessario
const ParcelleModel = require('../models/Parcelle'); 
const Group = require('../models/Group');
const PLANS = require('../config/plans');
const { checkFieldLimit } = require("../services/planService");

router.use((req, res, next) => {
  res.locals.user = req.session.user || null;
  next();
});

function isAdmin(req, res, next) {

  if (
    req.session &&
    req.session.user &&
    req.session.user.role === 'admin'
  ) {
    return next();
  }

  req.session.redirectTo = req.originalUrl;
  return res.redirect('/login');
}

//VADO A: qs e' l indirizzo web ed event. Links http://localhost:3000/login
router.get("/login", (req, res) => {
  //recupero qs file da ejs
  res.render("login", { title: 'Form Page', error: null, success: req.session.success || null })
});

router.post('/login', async (req, res) => {
  const { pseudonyme, password } = req.body;
   // Caso 1: SINGLE_USER (admin hardcoded)
  /*if (email === SINGLE_USER.email) {
    const passwordMatch = await bcrypt.compare(password, SINGLE_USER.passwordHash);

    if (!passwordMatch) {
      return res.status(401).send('Login: Email o password errata.');
    }

    // Rigenera sessione per sicurezza
    req.session.regenerate((err) => {
      if (err) {
        console.error('Errore nel rigenerare la sessione (SINGLE_USER):', err);
        return res.status(500).send('Errore di sessione');
      }

      req.session.user = {
        email: SINGLE_USER.email,
        isAdmin: true,
        role: 'admin'
      };

      // Salva e redirect (unico save)
      const redirectTo = req.session.redirectTo || '/users';
      req.session.save((err) => {
        if (err) {
          console.error('Errore nel salvataggio della sessione (SINGLE_USER):', err);
          return res.status(500).send("Errore nel salvataggio della sessione");
        }
        delete req.session.redirectTo;
        console.log('Redirect effettuato verso (SINGLE_USER):', redirectTo);
        return res.redirect(redirectTo);
      });
    });

    return; // importante: esci qui
  }
*/
  // Caso 2: utente dal DB
  try {
   const userFromDb = await User.findOne({   $or: [
    { pseudonyme: pseudonyme },
    { email: pseudonyme }
  ] });
    if (!userFromDb) {
      console.log('Email non trovata nel DB');
      return res.status(401).render('login', {
        title: 'Connexion',
        error: "Pseudonyme ou mot de passe incorrect.",
        success: null,
        role: req.query.role || null
      });   

   }
    // debug password
     const passwordMatch = await bcrypt.compare(password, userFromDb.password);
    
    if (!passwordMatch) {
      console.log('Password errata nel DB');
      return res.status(401).send('Email o password errata.');
    }
    // calcola XP prima di rigenerare la sessione
 const userXp = await PointModel.countDocuments({ user: userFromDb._id, isAnon: { $ne: true } });
console.log("🧮 PUNTI FIELD:", userXp);

    console.log("🔥 XP calcolato al login:", userXp);
   
    let groupPlan = 'free';

if (userFromDb.role === 'office' && userFromDb.groupId) {
  const group = await Group.findOne({ groupId: userFromDb.groupId });
  if (group) {
    groupPlan = group.plan;
  }
}
    // rigenera sessione
    req.session.regenerate(function (err) {
      if (err) {
        console.error('Errore nel rigenerare la sessione:', err);
        return res.status(500).send("Errore di sessione");
      }

  // 1️⃣ imposta user in sessione
      req.session.user = {
        _id: userFromDb._id,
       pseudonyme: userFromDb.pseudonyme || userFromDb.email,

        role: userFromDb.role,
        groupId: userFromDb.groupId,
        isAdmin: userFromDb.role === 'admin',
        xp: userXp,
       plan: groupPlan        // ⭐ QUI
      };
   // 2️⃣ calcola redirect PRIMA del save
      let redirectTo = req.session.redirectTo;
      if (!redirectTo) {
        switch (userFromDb.role) {
          case 'field':
            redirectTo = '/indexZoneGeo';
            break;
          case 'office':
            redirectTo = '/indexOfficeGeo';
            break;
          case 'admin':
            redirectTo = '/users';
            break;
          default:
            redirectTo = '/';
        }
      }

 // 3️⃣ salva UNA VOLTA SOLA e poi redirect
      req.session.save((err) => {
        if (err) {
          console.error('❌ Errore nel salvataggio della sessione:', err);
          return res.status(500).send("Errore nel salvataggio della sessione");
        }
        delete req.session.redirectTo;
        console.log('Redirect effettuato verso:', redirectTo);
        return res.redirect(redirectTo);
      });

    }); // fine regenerate

  } catch (err) {
    console.error('Errore nel login DB:', err);
    return res.status(500).send('Errore del server');
  }
});

router.get('/logout', (req, res) => {
  req.session.destroy(err => {
    if (err) {
      console.error('Errore durante la distruzione della sessione:', err);
      return res.status(500).send("Errore durante il logout.");
    }
    res.clearCookie('connect.sid');
    console.log('✅ Logout completato, sessione distrutta.');
    res.redirect('/');
  });
});
// DELETE ACCOUNT
router.post('/delete_account', async (req, res) => {
  try {
    const userId = req.session.user._id;
    const role = req.session.user.role;
    const groupId = req.session.user.groupId;

    if (role === "office") {
      // 1. Elimina tutti i punti e parcelle del gruppo
      await PointModel.deleteMany({ groupId });
      await ParcelleModel.deleteMany({ groupId });
      // 2. Elimina tutti i field del gruppo
      await User.deleteMany({ role: "field", groupId });

      // 3. Elimina se stesso (office)
      await User.findByIdAndDelete(userId);

      // 4. Elimina il documento del gruppo (pulizia DB)
      await Group.findOneAndDelete({ groupId });

      console.log(`🔥 Office, gruppo "${groupId}" e tutti i field eliminati.`);
    } 
    else if (role === "field") {
            // Elimina solo i punti personali
      // 🧮 elimina punti
        const pointsResult = await PointModel.deleteMany({ user: userId });

        // 🧮 elimina parcelle
        const parcellesResult = await ParcelleModel.deleteMany({ user: userId });

        // 🧑 elimina utente
        await User.findByIdAndDelete(userId);

        console.log(
          `🔥 Field eliminato: ${userId} | ` +
          `Punti rimossi: ${pointsResult.deletedCount} | ` +
          `Parcelle rimosse: ${parcellesResult.deletedCount}`
        );
    } 
    else {
      // fallback per sessioni anonime
      await PointModel.deleteMany({ sessionId: req.sessionID });
    }

    // Logout pulito
    req.session.user = null;

    // Distruggi sessione
    req.session.destroy(err => {
      if (err) {
        console.error('❌ Errore distruzione sessione:', err);
        return res.status(500).send("Errore durante logout.");
      }

      res.clearCookie('connect.sid');
      console.log('✅ Utente eliminato e sessione distrutta.');
      res.redirect('/');
    });

  } catch (err) {
    console.error('❌ Errore delete_account:', err);
    res.status(500).send("Errore interno server.");
  }
});

router.get("/signup", async (req, res) => {
  const role = req.query.role || "office";
  const group = req.query.group || null;

  const groupType = role === "office" &&
  req.query.groupType === "observation"
    ? "observation"
    : null;

  let groupExists = null; // 👈 dichiarata fuori
  // 🔐 Se field → il gruppo deve esistere
if (role === "field" && group) {
  groupExists = await Group.findOne({ groupId: group });
  if (!groupExists) {
    return res.status(400).send("Groupe inexistant");
  }
}

  try {
    // ✳️ AUTO-SIGNUP per FIELD
 /*   if (role === "field" && group) {
        const groupExists = await Group.findOne({ groupId: group });
      if (!groupExists) {
        return res.status(400).send("Groupe inexistant");
      }
      console.log("⚡ Auto-signup attivato per field nel gruppo:", group);

      // 1️⃣ Email e password random
      const rand = Math.floor(1000 + Math.random() * 9000);
      const email = `field${rand}@local.test`;
      const password = "test1234";
      const bcrypt = require("bcryptjs");
      const hashedPassword = await bcrypt.hash(password, 6);

      // 2️⃣ Inherit categories
      const officeUser = await User.findOne({ role: "office", groupId: group });
      let inheritedCategories = [
        { name: "A", icon: "🟥" },
        { name: "B", icon: "🟧" },
      ];c
      if (officeUser && Array.isArray(officeUser.categories)) {
        inheritedCategories = officeUser.categories;
      }

      // 3️⃣ Create new user
      const newUser = new User({
        email,
        password: hashedPassword,
        role: "field",
        groupId: group,
        categories: inheritedCategories,
      });
      await newUser.save();
      console.log("✅ Auto-user creato:", newUser.email);

      // 4️⃣ Sessione immediata
      req.session.regenerate((err) => {
        if (err) {
          console.error("❌ Errore rigenerazione sessione:", err);
          return res.status(500).send("Erreur session");
        }

        req.session.user = {
          _id: newUser._id,
          email: newUser.email,
          role: newUser.role,
          groupId: newUser.groupId,
        };

        req.session.save((err) => {
          if (err) {
            console.error("❌ Errore salvataggio sessione:", err);
            return res.status(500).send("Erreur session");
          }
          console.log("🚀 Login automatico completato per:", newUser.email);
          return res.redirect("/indexZoneGeo");
        });
      });

      return; // STOP
    }
*/
    // 🟦 FORM NORMALE: recupera lista gruppi
    const groups = await Group.find({}, 'groupId name').lean();
    console.log("📋 Gruppi disponibili per la select:", groups);

    // 🟦 Render singolo, corretto
    return res.render("signup", {
      title: "Form Page",
      error: null,
      role,
      group,
      groupType,
      groupName: groupExists?.name || null,
      groups,
      user: req.session.user || null,
    });

  } catch (err) {
    console.error("❌ Errore durante il recupero gruppi:", err);

    return res.render("signup", {
      title: "Form Page",
      error: "Erreur serveur",
      role,
      group,
      groupType,
      groupName: null,
      groups: [],
      user: req.session.user || null,
    });
  }
});

// Traitement du formulaire de signup
router.post('/signup', async (req, res) => {
  const { pseudonyme, password, role, group, groupName, groupType } = req.body;
  const groupId = (group || "").trim();

  // console.log("🧪 Tipo gruppo scelto:", groupType);
    // 🔹 Log del gruppo ricevuto
 // console.log('🔹 POST signup, gruppo scelto:', group);
  console.log('📨 [SIGNUP] Richiesta ricevuta');
console.log('📨 [SIGNUP] Pseudonyme:', pseudonyme);

  console.log('📨 [SIGNUP] Ruolo scelto:', role);
  /*
  if (role === 'admin') {
  return res.status(403).send('Registration impossible');
}
*/
  try {

      // 🔐 FIELD → gruppo obbligatorio
if (role === 'field') {
    if (!groupId) {
    return res.status(400).send("Un groupe est requis pour les membres field");
  }
const fieldCheck = await checkFieldLimit(groupId, 1);

    if (!fieldCheck.allowed) {
      return res.render('signup', {
        error: `Limite atteint (${fieldCheck.used}/${fieldCheck.limit}) pour le plan ${fieldCheck.plan}`,
        role: 'field',
        group: groupId
      });
    }

}
    // Vérifier si l'user existe déjà
    const existingUser = await User.findOne({ pseudonyme });
    console.log('🔍 [SIGNUP] Controllo utente esistente per:', pseudonyme );
    if (existingUser) {
       console.log('⚠️ [SIGNUP] Email già presente nel DB:', pseudonyme );
    return res.render('signup', {
      error: 'Cet pseudonyme est déjà utilisé.',
      role: role || 'field',
         group,
        groups: await User.find({ role: 'office' }).distinct('groupId')
    });
  }
    // Si l'user n'existe pas, créer un nouvel user
    const hashedPassword = await bcrypt.hash(password, 12); // Hacher le mot de passe avec bcrypt
    
    // let inheritedCategories = ['A', 'B', 'C', 'D', 'E']; // fallback
// Prepara le categorie come array di oggetti, non stringhe
    let inheritedCategories = [
      { name: 'A', icon: '🟥' },
      { name: 'B', icon: '🟧' },
      
    ];
     // Se è field, eredita le categorie dall'office dello stesso gruppo
if (role === 'field') {
   const officeUser = await User.findOne({ role: 'office', groupId });

 // const officeUser = await User.findOne({ role: 'office', groupId: group });
  if (officeUser && Array.isArray(officeUser.categories)) {
    inheritedCategories = officeUser.categories;
  }
}
const generatedGroupId = role === 'office'
  ? `group-${Date.now()}-${Math.floor(Math.random() * 1000)}`
  : group || null;

const newUser = new User({
  pseudonyme: pseudonyme,
  password: hashedPassword,
  role: ['office', 'field'].includes(role) ? role : 'field',
  categories: inheritedCategories,
  groupId: generatedGroupId,
});

      // lo salvo
    await newUser.save(); // Enregistrer le nouvel user dans la base de données
 
// 🔹 CREAZIONE/AGGIORNAMENTO AUTOMATICA DEL GROUP SE È OFFICE
    if (role === "office") {
            
             const savedGroup = await Group.findOneAndUpdate(
                { groupId: generatedGroupId },
                {
                    groupId: generatedGroupId,
                    name: groupName,
                    plan: "free",
                    groupType: groupType || "community",

                       services: {
                          collecter: req.body['services.collecter'] === 'true',
                          livrer: req.body['services.livrer'] === 'true'
                        }
                },
                { upsert: true, new: true }
              );
             console.log('🚚 [SIGNUP] Groupe créé avec services:', {
              groupType: savedGroup.groupType,
              services: savedGroup.services
            });

          // 🔍 VERIFICA REALE DEL DOCUMENTO NEL DB
            const verifyGroup = await Group.findOne({
              groupId: generatedGroupId
            });

            console.log('🔍 [SIGNUP] VERIFICA GROUP DAL DB:', {
              groupType: verifyGroup?.groupType,
              services: verifyGroup?.services
            });

      }
    // 🔁 Rigenera la sessione come nel login
    req.session.regenerate(function(err) {
      if (err) {
         console.error('❌ [SIGNUP] Errore nel rigenerare la sessione:', err);
        return res.status(500).send("Errore di sessione");
      }
    // Stocker les informations user dans la session
    req.session.user = {
    _id: newUser._id,  
    pseudonyme: newUser.pseudonyme,
    role: newUser.role,
    groupId: newUser.groupId,
    isAdmin: newUser.role === 'admin',
   };
   console.log('Sessione al User:', req.session);
   console.log('📦 [SIGNUP] Sessione impostata:', req.session.user);
      // 🔥 SPOSTALO QUI
      if (newUser.role === "office") {
        req.session.justCreatedGroup = true;
      }
      // 🔁 Redirezione in base al ruolo
      let redirectTo;
      switch (newUser.role) {
        case 'field':
          redirectTo = '/indexZoneGeo';
          break;
        case 'office':
          redirectTo = '/indexOfficeGeo';
          break;
        case 'admin':
          redirectTo = '/users';
          break;
        default:
          redirectTo = '/';
      }
   //   console.log('➡️ [SIGNUP] Redirect verso:', redirectTo);
  req.session.save((err) => {
  if (err) return console.error('❌ Errore salvataggio sessione:', err);
  console.log('✅ Sessione salvata, user:', req.session.user);
  return res.redirect(redirectTo);
});

    });

  } catch (error) {
    console.error('🔥 [SIGNUP] Errore server:', error);
    res.render('signup', {
      error: 'Erreur serveur : ' + error.message,
      role: role || 'office',
      group,
      groups: await User.find({ role: 'office' }).distinct('groupId')
    });
   }
});

async function ensureAdminExists(req, res, next) {
  try {

    const existingAdmin = await User.findOne({
      role: 'admin'
    });

    if (!existingAdmin) {
      console.log("⚠️ Nessun admin trovato nel DB");
    }

    next();

  } catch (error) {
    console.error('Error ensuring admin user exists:', error);
    return res.status(500).send('Erreur serveur');
  }
}
// RESET PASSWORD - ADMIN
router.post('/users/:id/reset-password', isAdmin, async (req, res) => {
  try {
    const { password } = req.body;

    if (typeof password !== 'string' || password.length < 12 ||
        Buffer.byteLength(password, 'utf8') > 72) {
      return res.status(400).send('Mot de passe invalide.');
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const updatedUser = await User.findOneAndUpdate(
      { _id: req.params.id, role: { $in: ['field', 'office'] } },
      { $set: { password: hashedPassword } }
    );

    if (!updatedUser) {
      return res.status(404).send('Utilisateur non trouvé.');
    }

    return res.sendStatus(200);

  } catch (err) {
    return res.status(500).send('Erreur serveur.');
  }
});
router.post('/users/:id/groupId', isAdmin, async (req, res) => {
  try {
    await User.findByIdAndUpdate(req.params.id, { groupId: req.body.groupId });
    res.sendStatus(200); // Risponde 200 OK senza redirect
  } catch (err) {
    console.error('Errore aggiornamento groupId:', err);
    res.status(500).send('Errore server');
  }
});

// Use this middleware on a route or globally
router.use(ensureAdminExists);

// Affichage de la liste des users inscrits

router.get('/users', isAdmin, async (req, res) => {
  try {
    const users = await User.find().lean();
    const groupsFromDb = await Group.find().lean();
    console.log("GRUPPI ADMIN:", groupsFromDb.map(g => ({
        name: g.name,
        groupId: g.groupId
      })));
    const groupedUsers = {};
// Inizializza tutti i gruppi, anche quelli senza utenti
groupsFromDb.forEach(group => {
  groupedUsers[group.groupId] = {
    groupName: group.name,
    office: null,
    fields: [],
    others: []
  };
});
users.forEach(user => {

  const key = user.groupId || 'no-group';
   // 🔥 trova il nome del gruppo
  const groupData = groupsFromDb.find(
    g => g.groupId === user.groupId
  );

  if (!groupedUsers[key]) {
    
    groupedUsers[key] = {
      groupName: groupData?.name || key,

      office: null,
      fields: [],
      others: []
    };
  }

  if (user.role === 'office') {
    groupedUsers[key].office = user;
  }
  else if (user.role === 'field') {
    groupedUsers[key].fields.push(user);
  }
  else {
    groupedUsers[key].others.push(user);
  }

}); 
    // 🔹 Conteggio field per gruppo
    const groups = [...new Set(users.map(u => u.groupId).filter(Boolean))];
    for (const g of groups) {
      const count = await User.countDocuments({ groupId: g, role: 'field' });
      console.log(`📊 Gruppo "${g}" ha ${count} field.`);
    }
         res.render('users', 
           { title:'la liste des users',  // Passe les users récupérés à la vue
            groupedUsers,
            user: req.session.user, // Passe l'user connecté à la vue
           // password: req.session.password
          });
             } catch (error) {
               res.status(500).send('Erreur lors de la récupération des users');
             }
 });

 router.post('/groups/:groupId/delete', isAdmin, async (req, res) => {
  try {
    const groupId = req.params.groupId;

    const members = await User.countDocuments({ groupId });
    const points = await PointModel.countDocuments({ groupId });

    if (members > 0 || points > 0) {
      return res.status(400).send("Ce groupe n'est pas vide.");
    }

    await Group.findOneAndDelete({ groupId });

    return res.redirect('/users');

  } catch (error) {
    console.error(error);
    res.status(500).send("Erreur lors de la suppression du groupe.");
  }
});
// In cima al file, importa il modello Article
//const Article = require('../models/articles');

// DELETE UN user (in routes/users.js)
router.post('/users/:id/delete', isAdmin, async (req, res) => {
  const id = req.params.id;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).send('ID non valido');
  }

  try {
    const user = await User.findById(id);

    if (!user) {
      return res.status(404).send('Utilisateur non trouvé');
    }

    // Protezione account ADMIN
    if (user.role === 'admin') {
      return res.status(403).send('Suppression interdite');
    }

    if (user.role === 'office') {
      const groupId = user.groupId;

      if (!groupId) {
        return res.status(400).send('Groupe non défini');
      }

      // Recupera gli utenti del gruppo
      const members = await User.find({
        groupId,
        role: { $in: ['office', 'field'] }
      }).distinct('_id');

      // Elimina punti e parcelle del gruppo e dei membri
      await PointModel.deleteMany({
        $or: [
          { groupId },
          { user: { $in: members } }
        ]
      });

      await ParcelleModel.deleteMany({
        $or: [
          { groupId },
          { user: { $in: members } }
        ]
      });

      // Elimina responsabile e dichiaranti
      await User.deleteMany({
        _id: { $in: members }
      });

      // Elimina il gruppo
      await Group.findOneAndDelete({ groupId });

      console.log(`🔥 Gruppo ${groupId} eliminato completamente`);

    } else {
      // Elimina un singolo utente e i suoi dati
      await PointModel.deleteMany({ user: id });
      await ParcelleModel.deleteMany({ user: id });
      await User.findByIdAndDelete(id);

      console.log(`🔥 Utente ${user.pseudonyme} eliminato`);
    }

    return res.redirect('/users');

  } catch (err) {
    console.error('Errore durante la cancellazione:', err);
    return res.status(500).send('Erreur serveur');
  }
});
/*
router.post('/users/:id/delete', isAdmin, async (req, res) => {
  const id = req.params.id;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    console.log('ID non valido:', id);
    return res.status(404).send('ID non valido');
  }

  try {
    // 1) Elimina l'utente
    const deletedUser = await User.findByIdAndDelete(id);
    if (!deletedUser) {
      console.log('user non trovato per ID:', id);
      return res.status(404).send('user non trovato');
    }
    console.log('User eliminato:', deletedUser.pseudonyme);
    // 2) Elimina tutti gli articoli di quell'utente
    const result = await PointModel.deleteMany({ user: id });
    console.log(`Eliminati ${result.deletedCount} articoli di ${deletedUser.pseudonyme}`);
    
    const parcellesResult = await ParcelleModel.deleteMany({ user: id });
        console.log(`Parcelle eliminate: ${parcellesResult.deletedCount}`);
    // 3) Redirect alla lista utenti
    return res.redirect('/users');

  } catch (err) {
    console.error('Errore durante la cancellazione dell\'user e dei suoi articoli:', err);
    return res.status(500).send('Errore server');
  }
});
*/
router.param("id", async (req, res, next, id) => {
  try {
    const user = await User.findById(id);
    if (!user) {
      return res.status(404).send('user non trouvé');
    }
    req.user = user;
    next();
  } catch (err) {
    console.error(err);
    res.status(500).send('Erreur serveur lors de la récupération de l\'user');
  }
});

// Assicurati di esportare il router e altre funzioni se necessario
module.exports = router;  // <-- Questo esporta correttamente il router

module.exports.isAdmin = isAdmin;  //  Se vuoi esportare anche la funzione isAdmin

