import cron from 'node-cron';
import config from '../config/index.js';
import { getStoreDriveSettings } from '../services/storeDriveService.js';
import { runDatabaseBackup } from '../services/backupService.js';

let started = false;

export function startScheduledBackup() {
  if (started) return;
  if (process.env.BACKUP_CRON_ENABLED === '0' || process.env.BACKUP_CRON_ENABLED === 'false') {
    return;
  }

  const schedule = process.env.BACKUP_CRON || '0 3 * * *';
  const timezone = process.env.BACKUP_TZ || 'Africa/Conakry';

  if (!cron.validate(schedule)) {
    console.error(`⚠️  BACKUP_CRON invalide : ${schedule}`);
    return;
  }

  cron.schedule(schedule, async () => {
    try {
      const store = await getStoreDriveSettings();
      if (store.backup_auto_enabled === false) return;
      // Google Drive connecté : copie sur Drive ; sinon sauvegarde locale (7 dernières gardées)
      const result = await runDatabaseBackup(null, { uploadToDrive: Boolean(store.google_drive_refresh_token) });
      console.log(`✓ Sauvegarde planifiée (${result.google_drive_file_id ? store.google_drive_email : 'serveur'}) : ${result.filename}`);
    } catch (err) {
      console.error('✗ Sauvegarde planifiée échouée:', err.message);
    }
  }, { timezone });

  started = true;
  console.log(`✓ Sauvegarde automatique quotidienne (Google Drive si connecté, sinon serveur) (${schedule}, ${timezone})`);
}
