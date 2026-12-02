

 // public/js/features/points/pointActions.js

import { updateMap, updateTable } from "/js/pointUtils.js";
 window.deletePointById = async function (id) {
   if (!confirm("Supprimer ce point ?")) return;
 
   try {
     const res = await fetch(`/points/${id}`, {
       method: "DELETE"
     });
 
     if (!res.ok) {
       console.log("❌ delete failed");
       return;
     }
     
     // 🔥 rimuovi dal frontend
     const index = window.points.findIndex(p => p._id === id);
     if (index !== -1) {
       window.points.splice(index, 1);
     }
 
     // Aggiorna mappa e tabella
     updateMap();
     updateTable();
     console.log("✅ point supprimé");
 
   } catch (err) {
     console.error("❌ erreur delete:", err);
   }
 };