// Adds the Firebase file only when it exists, so the app also starts (in Expo Go, for example)
// before you have set up Firebase push. Everything else comes from app.json.
// On EAS the file is a "file" environment variable called GOOGLE_SERVICES_JSON (see DEPLOY.md);
// on your own computer it is apps/mobile/google-services.json.
const fs = require("node:fs");
const path = require("node:path");

module.exports = ({ config }) => {
  const android = { ...config.android };
  const fromEnv = process.env.GOOGLE_SERVICES_JSON;
  const local = path.join(__dirname, "google-services.json");
  if (fromEnv) android.googleServicesFile = fromEnv;
  else if (!fs.existsSync(local)) delete android.googleServicesFile;
  return { ...config, android };
};
