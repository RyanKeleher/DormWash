// Real machine IDs in the app: W1-W4 (washers) and D1-D4 (dryers)
function isValidMachineId(id) {
  return typeof id === "string" && /^[WD][1-4]$/.test(id);
}

function validateMachineId(req, res, next) {
  const { id } = req.params;

  // Only accept real machine IDs: W1-W4 and D1-D4
  if (!isValidMachineId(id)) {
    return res.status(400).json({
      error: "Invalid machine ID"
    });
  }

  next();
}

module.exports = validateMachineId;
module.exports.isValidMachineId = isValidMachineId;
