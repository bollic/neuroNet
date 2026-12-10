
// routes/api/export.api.js

const express = require('express');
const router = express.Router();

const { onlyOffice } = require('../../middleware/auth');

const User = require('../../models/users');
const exportService = require('../../services/exportService');

router.get('/:type/:format', onlyOffice, async (req, res) => {

  try {
    const { type, format } = req.params;

    // Verifica dei parametri
    if (!['points', 'parcelles'].includes(type)) {
      return res.status(400).send('Type invalide');
    }

    if (!['csv', 'geojson'].includes(format)) {
      return res.status(400).send('Format invalide');
    }

    // Recupero del responsabile dal database
    const user = await User.findById(req.session.user._id);

    if (!user || user.role !== 'office' || !user.groupId) {
      return res.status(403).send('Accès interdit');
    }

    // Esclusivamente i dati del suo gruppo
    const data = type === 'points'
      ? await exportService.getPoints(user.groupId)
      : await exportService.getParcelles(user.groupId);

    const date = new Date().toISOString().slice(0, 10);

    const filename = `${type}_${date}.${format}`;

    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`
    );

    res.setHeader('Cache-Control', 'no-store');

    if (format === 'csv') {

      res.setHeader(
        'Content-Type',
        'text/csv; charset=utf-8'
      );

      return res.send(exportService.toCSV(data, type));
    }

    res.setHeader(
      'Content-Type',
      'application/geo+json; charset=utf-8'
    );

    return res.send(
      exportService.toGeoJSON(data, type)
    );

  } catch (err) {
    console.error('Erreur export:', err);

    return res.status(500).send(
      "Erreur lors de l'exportation"
    );
  }
});

module.exports = router;