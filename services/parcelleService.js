// services/parcelleService.js 
const User = require('../models/users');
const ParcelleModel = require('../models/Parcelle');

exports.getOfficeParcelles = async (groupId) => {
  const fieldUsers = await User.find({
    role: 'field',
    groupId
  });

  const fieldUserIds = fieldUsers.map(u => u._id);

  const parcellesRaw = await ParcelleModel.find({
    user: { $in: fieldUserIds },
    groupId
 }).populate('user', 'email pseudonyme');

  return {
    fieldUsers,
    parcellesRaw
  };
};


exports.getFieldParcelles = async (userId, groupId) => {
  const parcelles = await ParcelleModel.find({
    user: userId
  }).populate('user').lean();

  const office = await User.findOne({
    role: 'office',
    groupId
  }).lean();

  return {
    parcelles,
    categories: office?.categories || []
  };
};
