// lib/googleDriveJsonSync.js
import localDb, { ensureDbOpen } from '@/lib/dexieDb';
import { SCHEMAS } from '@/lib/universalJsonStore';

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || ''; // ඔබගේ Google Cloud Console OAuth Client ID එක
const SCOPES = 'https://www.googleapis.com/auth/drive.file';
const SYNC_FILE_NAME = 'WeerakkodiPOS_Master_Sync.json';

class GoogleDriveSyncManager {
  constructor() {
    this.accessToken = null;
    this.fileId = null;
    this.lastModifiedTime = null;
    this.isSyncing = false;
    this.tokenClient = null;
  }

  // 1. Google Drive Token ලබා ගැනීම (Mobile/PC දෙකටම සහය දක්වයි)
  initTokenClient(callback) {
    if (typeof window === 'undefined' || !window.google?.accounts?.oauth2) return;
    this.tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPES,
      callback: (resp) => {
        if (resp.access_token) {
          this.accessToken = resp.access_token;
          localStorage.setItem('gdrive_sync_token', resp.access_token);
          if (callback) callback(resp.access_token);
        }
      },
    });
  }

  async signIn() {
    return new Promise((resolve, reject) => {
      try {
        if (!this.tokenClient) {
          this.initTokenClient((token) => resolve(token));
        }
        this.tokenClient.requestAccessToken({ prompt: '' });
      } catch (err) {
        reject(err);
      }
    });
  }

  // 2. Drive හි Sync JSON File එක සෙවීම හෝ අලුතින් සෑදීම
  async getOrCreateSyncFile() {
    if (!this.accessToken) {
      this.accessToken = localStorage.getItem('gdrive_sync_token');
    }
    if (!this.accessToken) throw new Error('Google Drive ගිණුම සම්බන්ධ කර නැත.');

    const q = `name = '${SYNC_FILE_NAME}' and trashed = false`;
    const searchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id, name, modifiedTime)`,
      { headers: { Authorization: `Bearer ${this.accessToken}` } }
    );

    if (searchRes.status === 401) {
      localStorage.removeItem('gdrive_sync_token');
      this.accessToken = null;
      throw new Error('Google Drive Token කල් ඉකුත් වී ඇත. කරුණාකර නැවත Reconnect කරන්න.');
    }

    const data = await searchRes.json();
    if (data.files && data.files.length > 0) {
      this.fileId = data.files[0].id;
      this.lastModifiedTime = data.files[0].modifiedTime;
      return this.fileId;
    }

    // ගොනුව නොමැති නම් අලුතින් Drive හි ගොනුව සාදයි
    const metadata = { name: SYNC_FILE_NAME, mimeType: 'application/json' };
    const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(metadata),
    });
    const newFile = await createRes.json();
    this.fileId = newFile.id;
    return this.fileId;
  }

  // 3. Drive එකේ වෙනසක් සිදුවී ඇත්දැයි ඉක්මනින් පරීක්ෂා කිරීම (Fast Head Check)
  async checkRemoteChanges() {
    try {
      if (!this.fileId) await this.getOrCreateSyncFile();
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files/${this.fileId}?fields=modifiedTime`,
        { headers: { Authorization: `Bearer ${this.accessToken}` } }
      );
      if (!res.ok) return false;
      const data = await res.json();
      if (data.modifiedTime && data.modifiedTime !== this.lastModifiedTime) {
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  // 4. Drive එකෙන් දත්ත බාගත කරගැනීම
  async downloadJsonContent() {
    if (!this.fileId) await this.getOrCreateSyncFile();
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${this.fileId}?alt=media`, {
      headers: { Authorization: `Bearer ${this.accessToken}` },
    });
    if (!res.ok) return null;
    try {
      return await res.json();
    } catch {
      return null;
    }
  }

  // 5. 🛡️ 100% SMART MERGE: Local IndexedDB + Drive Remote JSON (කිසිදු දත්තයක් නොමැකෙන ලෙස)
  async mergeAndSync(activeUid = 'local_user') {
    if (this.isSyncing) return;
    this.isSyncing = true;

    try {
      await ensureDbOpen();
      const remoteData = (await this.downloadJsonContent()) || {};
      const remoteTables = remoteData.data || remoteData;

      // Local Dexie Database එකේ ඇති සියලු Tables කියවීම
      const localExport = {};
      const targetTables = [
        'invoices', 'sales', 'customers', 'customerTransactions', 'customerLoans', 
        'customerPayments', 'items', 'products', 'productions', 'productionEntries',
        'purchases', 'grn', 'suppliers', 'expenses', 'returns', 'bankAccounts', 'vehicleIncome', 'categories'
      ];

      for (const t of targetTables) {
        if (localDb[t]) {
          localExport[t] = await localDb[t].toArray();
        }
      }

      // Merge Logic (Last-Write-Wins based on updatedAt/timestamp & Union of IDs)
      const unifiedData = {};

      for (const t of targetTables) {
        const localList = localExport[t] || [];
        const remoteList = remoteTables[t] || [];

        const recordMap = new Map();

        // Remote එකෙන් දත්ත ඇතුලත් කිරීම
        remoteList.forEach((r) => {
          if (r && (r.id || r.docId)) {
            recordMap.set(String(r.id || r.docId), r);
          }
        });

        // Local එක සමඟ සන්සන්දනය කිරීම
        localList.forEach((localRec) => {
          const recId = String(localRec.id || localRec.docId);
          if (!recId) return;

          if (!recordMap.has(recId)) {
            recordMap.set(recId, localRec); // නව දත්තයක් - Remote එකටත් ඇතුලත් වේ
          } else {
            const remoteRec = recordMap.get(recId);
            const localTime = new Date(localRec.updatedAt || localRec.date || 0).getTime();
            const remoteTime = new Date(remoteRec.updatedAt || remoteRec.date || 0).getTime();

            // වඩාත්ම අලුත් දත්තය තෝරාගනී
            if (localTime >= remoteTime) {
              recordMap.set(recId, { ...remoteRec, ...localRec });
            }
          }
        });

        const mergedRows = Array.from(recordMap.values());
        unifiedData[t] = mergedRows;

        // Local IndexedDB යාවත්කාලීන කිරීම
        if (localDb[t] && mergedRows.length > 0) {
          try {
            await localDb[t].bulkPut(mergedRows);
          } catch {
            for (const r of mergedRows) {
              try { await localDb[t].put(r); } catch {}
            }
          }
        }
      }

      // 6. සම්පූර්ණ Unified Data එක නැවත Google Drive JSON එකට Upload කිරීම
      const payload = {
        version: 2,
        updatedAt: new Date().toISOString(),
        deviceUser: activeUid,
        data: unifiedData,
      };

      const updateRes = await fetch(
        `https://www.googleapis.com/upload/drive/v3/files/${this.fileId}?uploadType=media`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${this.accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        }
      );

      const updateInfo = await updateRes.json();
      this.lastModifiedTime = updateInfo.modifiedTime;

      // Event එකක් trigger කර අනෙක් components වල UI Refresh කිරීම
      window.dispatchEvent(new CustomEvent('gdrive-data-synced', { detail: { timestamp: Date.now() } }));

      return { success: true, timestamp: this.lastModifiedTime };
    } catch (err) {
      console.error('Google Drive Sync Failed:', err);
      return { success: false, error: err.message };
    } finally {
      this.isSyncing = false;
    }
  }
}

export const GDriveSync = new GoogleDriveSyncManager();