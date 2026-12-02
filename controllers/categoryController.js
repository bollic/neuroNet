//controllers/categoryController.js

const User = require('../models/users');
const PointModel = require('../models/Point');

//router.post('/update-categories', isAuthenticated, onlyOffice, async (req, res) => {

exports.updateCategories = async (req, res) => {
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
    };
