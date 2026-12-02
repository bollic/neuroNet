
//controllers/officeGeoController.js

const officeGeoService = require('../services/officeGeoService');

const User = require('../models/users');
const Group = require('../models/Group');
const ObservationForm = require('../models/ObservationForm');

const PLANS = require('../config/plans');
exports.getOfficeGeo = async (req, res) => {
 
  try {
     console.log("VIEW =", req.query.view);
    
    // Recupera l'utente office attuale
    const currentUser = await User.findById(req.session.user._id);
    if (!currentUser) {
      return res.status(404).send("Utente office non trovato");
    }
       // ⭐️ Recupero del gruppo dell’office
    const group = await Group.findOne({ groupId: currentUser.groupId });

const observationForm = group?.groupType === "observation"
  ? await ObservationForm.findOne({ groupId: currentUser.groupId })
  : null;

    console.log("🚚 GROUP SERVICES INDEX OFFICE:", group?.services);
console.log("🚚 GROUP TYPE INDEX OFFICE:", group?.groupType);

    const currentPlan = group ? group.plan : "free";   // fallback
   
    // recupera il maxPoints dal config
  const maxPoints = PLANS[currentPlan]?.maxPoints || 0;
    const categories = currentUser.categories || [];

    // Recupera SOLO gli utenti field del suo gruppo
   
const { fieldUsers, pointsRaw, fieldCount } =
  await officeGeoService.getOfficeGeoData(currentUser.groupId);

console.log("👥 Utenti field trovati:", fieldUsers.length);

console.log("🔎 POINTS SERVICE TYPE:");

pointsRaw.forEach(p => {
  console.log({
    id: p._id.toString(),
    name: p.name,
    serviceType: p.serviceType,
    status: p.status
  });
});

// Log di debug
console.log('📍 Punti trovati dopo il filtro:', pointsRaw.length);

pointsRaw.forEach((p, i) => {
  console.log(
    `[${i + 1}] Punto: ${p.name}, creato da → ${p.user ? p.user.email : '❓ utente mancante'}`
  );
});
// Log di debug
console.log('📍 Punti trovati dopo il filtro:', pointsRaw.length);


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
        observationForm,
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
};