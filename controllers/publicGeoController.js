
// controllers/publicGeoController.js

const User = require('../models/users');
const Group = require('../models/Group');
const PointModel = require('../models/Point');
const ObservationForm = require('../models/ObservationForm');
const PLANS = require('../config/plans');

exports.getPublicGeo = async (req, res) => {

  try {
    
    const groupId = req.params.groupId;
     console.log("🌍 OPEN GROUP:", groupId);
    // 🔍 Recupera il gruppo
    const group = await Group.findOne({ groupId });
    if (!group) {
      return res.status(400).send("Gruppo non trovato");
    }
    if (group.isPublic !== true) {
        return res.status(403).send("Ce groupe est privé.");
      }
    const observationForm = group.groupType === "observation"
        ? await ObservationForm.findOne({ groupId })
        : null;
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
          observationForm,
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
};
