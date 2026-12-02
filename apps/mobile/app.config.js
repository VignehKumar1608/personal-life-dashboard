// Adds the Firebase file only when it exists, so the app also starts (in Expo Go, for example)
// before you have set up Firebase push. Everything else comes from app.json.
const fs = require("node:fs");
const path = require("node:path");

module.exports = ({ config }) => {
  const android = { ...config.android };
  if (!fs.existsSync(path.join(__dirname, "google-services.json"))) delete android.googleServicesFile;
  return { ...config, android };
};
