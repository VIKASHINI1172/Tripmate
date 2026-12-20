import 'dotenv/config';
import { connectDatabase } from '../backend/config/db.js';
import { provisionAdminFromEnv } from '../backend/utils/adminProvision.js';
import mongoose from 'mongoose';

async function main() {
  const connected = await connectDatabase();
  if (!connected) {
    console.error('[Admin] Could not connect to MongoDB Atlas. Check MONGODB_URI.');
    process.exitCode = 1;
    return;
  }

  const result = await provisionAdminFromEnv();
  if (!result.provisioned) {
    console.error(`[Admin] Provisioning skipped: ${result.reason}`);
    process.exitCode = 1;
  } else {
    console.log(result.created ? '[Admin] Admin account created successfully.' : '[Admin] Admin account verified.');
  }

  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('[Admin] Error:', err?.message || err);
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
});
