// service/officeGeoService.js

const User = require('../models/users');
const PointModel = require('../models/Point');

exports.getOfficeGeoData = async (groupId) => {
  const fieldUsers = await User.find({
    role: 'field',
    groupId
  });

  const pointsRaw = await PointModel.find({
    groupId
  }).populate('user', '_id pseudonyme role');

  const fieldCount = await User.countDocuments({
    groupId,
    role: 'field'
  });

  return {
    fieldUsers,
    pointsRaw,
    fieldCount
  };
};
