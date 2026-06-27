import { initializeApp, cert, getApps, type ServiceAccount } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function buildCredential(): ServiceAccount {
  const projectId = process.env["FIREBASE_PROJECT_ID"];
  const clientEmail = process.env["FIREBASE_CLIENT_EMAIL"];
  const privateKey = process.env["FIREBASE_PRIVATE_KEY"]?.replace(/\\n/g, "\n");

  if (projectId && clientEmail && privateKey) {
    return { projectId, clientEmail, privateKey };
  }

  // Fall back to service account JSON file if env vars not set
  try {
    const require = createRequire(import.meta.url);
    const jsonPath = path.resolve(__dirname, "../../firebase-service-account.json");
    const sa = require(jsonPath) as ServiceAccount;
    return sa;
  } catch {
    throw new Error(
      "Firebase credentials not found. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY env vars, or place firebase-service-account.json in the api-server directory."
    );
  }
}

export function getFirebaseAuth() {
  if (!getApps().length) {
    initializeApp({ credential: cert(buildCredential()) });
  }
  return getAuth();
}
