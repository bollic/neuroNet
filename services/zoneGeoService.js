
// services/zoneGeoService.js

const User = require('../models/users');
const Group = require('../models/Group');
const PointModel = require('../models/Point');
const ObservationForm = require('../models/ObservationForm');

exports.getZoneGeoData = async (groupId) => {
  const group = await Group.findOne({ groupId });

  if (!group) {
    return { group: null };
  }

  let observationForm = null;

  if (group.groupType === 'observation') {
    observationForm = await ObservationForm.findOne({
      groupId
    });
  }

  const points = await PointModel.find({
    groupId
  })
    .populate('user', '_id pseudonyme email role')
    .lean();

  const referenteOffice = await User.findOne({
    role: 'office',
    groupId
  });

  return {
    group,
    observationForm,
    points,
    referenteOffice
  };
};
