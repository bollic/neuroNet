
//services/pointService.js

const ObservationForm = require('../models/ObservationForm');

async function validateObservationData(group, groupId, observationData = {}) {
  const cleanObservationData = {};

  if (group.groupType !== "observation") {
    return cleanObservationData;
  }

  const observationForm = await ObservationForm.findOne({ groupId });

  if (!observationForm) {
    return cleanObservationData;
  }

  for (const field of observationForm.fields) {
    const fieldName = field.name;
    console.log("Campo configurato:", fieldName);
console.log("Campi ricevuti:", Object.keys(observationData));

    const hasValue = Object.prototype.hasOwnProperty.call(
      observationData,
      fieldName
    );

   // Checkbox non selezionato → false
if (field.type === "boolean" && !hasValue) {
  cleanObservationData[fieldName] = false;
  continue;
}

if (field.required && !hasValue) {
  throw new Error(`Le champ "${field.label}" est obligatoire.`);
}

if (!hasValue) continue;

    let value = observationData[fieldName];

    if (field.type === "number") {
      if (value === "") {
        value = null;
      } else {
        value = Number(value);
        if (Number.isNaN(value)) {
          throw new Error(`Valeur invalide pour "${field.label}".`);
        }
      }
    } else if (field.type === "boolean") {
      if (value === true || value === "true") {
        value = true;
      } else if (value === false || value === "false") {
        value = false;
      } else {
        throw new Error(`Valeur invalide pour "${field.label}".`);
      }
    } else if (field.type === "text") {
      value = String(value);
    } else if (field.type === "select") {
      value = String(value);

      if (
        field.options &&
        field.options.length > 0 &&
        !field.options.includes(value)
      ) {
        throw new Error(`Valeur non autorisée pour "${field.label}".`);
      }
    }

    cleanObservationData[fieldName] = value;
  }

  return cleanObservationData;
}

module.exports = { validateObservationData };