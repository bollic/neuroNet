
// controllers/zoneGeoController.js
const zoneGeoService = require('../services/zoneGeoService');

const PLANS = require('../config/plans');

const {
  checkPlanLimit,
  buildPlanUX
} = require('../services/planService');

exports.getZoneGeo = async (req, res) => {
  try {
    const user = req.session.user;

    console.log("🧪 FIELD user:", user.pseudonyme, "groupId:", user.groupId);

    const {
  group,
  observationForm,
  points,
  referenteOffice
} = await zoneGeoService.getZoneGeoData(user.groupId);

    console.log("🧪 GROUP:", group);
    console.log("🧪 GROUP TYPE:", group?.groupType);

    if (!group) {
      return res.status(400).send("Gruppo non trovato");
    }

    console.log("📍 TOTAL POINTS GROUP:", points.length);

    const plan = group.plan;
    const pointLimit = PLANS[plan].maxPoints;

 

    const categories = referenteOffice?.categories || [];

    const planCheck = await checkPlanLimit(
      user._id,
      user.groupId,
      0
    );

    const planUX = buildPlanUX(planCheck);

    const pointsXp = planCheck.pointsCount;
    const parcelleXp = planCheck.parcellePointsCount;
    const PointsUsed = planCheck.totalUsed;

    const isFirstSignalement = pointsXp === 0;

    res.render('indexZoneGeo', {
      mode: "field",
      user,
      referenteOffice,
      plan,
      pointLimit,
      group,
      formType: group.formType,
      pointsXp,
      parcelleXp,
      PointsUsed,
      planUX,
      points,
      categories,
      observationForm,
      showWelcomeAddPoint: isFirstSignalement
    });

  } catch (err) {
    console.error("❌ Errore in /indexZoneGeo:", err);
    res.status(500).send("Errore interno");
  }
};
