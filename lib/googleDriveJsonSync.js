// lib/googleDriveJsonSync.js
import localDb, { ensureDbOpen } from '@/lib/localDb';

// 1. Google Drive Client ID එක (Fallback අගයක් සහිතව)
const GOOGLE_CLIENT_ID =
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
  '63261177157-9l7sgdljor4ifkdgvqpeg4096m7plksa.apps.googleusercontent.com';

const SCOPES = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.appdata';
const SYNC_FILE_NAME = 'weerakkodi_pos_cloud_backup.json';

let tokenClient = null;
let accessToken = null;
let syncFileId = null;
let lastRemoteModifiedTime = null;

// Google Script Load වී ඇත්දැයි තහවුරු කරගැනීම
function ensureGoogleScriptLoaded() {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && window.google?.accounts?.oauth2) {
      return resolve(true);
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(true);
    document.body.appendChild(script);
  });
}

export const GDriveSync = {
  // 1. Google OAuth2 Sign In
  signIn: async function () {
    await ensureGoogleScriptLoaded();

    return new Promise((resolve, reject) => {
      try {
        if (!window.google?.accounts?.oauth2) {
          return reject(new Error('Google Identity Services SDK Load නොවීය.'));
        }

        const clientId = String(GOOGLE_CLIENT_ID).trim();
        if (!clientId) {
          return reject(new Error('Client ID හමු නොවීය.'));
        }

        tokenClient = window.google.accounts.oauth2.initTokenClient({
          client_id: clientId,
          scope: SCOPES,
          callback: async (tokenResponse) => {
            if (tokenResponse?.error) {
              return reject(new Error(tokenResponse.error));
            }
            if (tokenResponse?.access_token) {
              accessToken = tokenResponse.access_token;
              localStorage.setItem('gdrive_sync_token', accessToken);
              resolve(accessToken);
            } else {
              reject(new Error('Access Token එකක් නොලැබිණි.'));
            }
          },
        });

        // Prompt OAuth Popup
        tokenClient.requestAccessToken({ prompt: 'consent' });
      } catch (err) {
        reject(err);
      }
    });
  },

  // 2. Google Drive හි Sync File එක සෙවීම හෝ අලුතින් සෑදීම
  getOrCreateSyncFile: async function () {
    const token = accessToken || localStorage.getItem('gdrive_sync_token');
    if (!token) throw new Error('Google Drive Access Token නොමැත.');

    try {
      // පවතින Backup ගොනුව සෙවීම
      const searchRes = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=name='${SYNC_FILE_NAME}' and trashed=false&fields=files(id,name,modifiedTime)`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const searchData = await searchRes.json();

      if (searchData.files && searchData.files.length > 0) {
        syncFileId = searchData.files[0].id;
        lastRemoteModifiedTime = searchData.files[0].modifiedTime;
        localStorage.setItem('gdrive_sync_file_id', syncFileId);
        return syncFileId;
      }

      // Backup ගොනුවක් නොමැති නම් අලුතින් සෑදීම
      const initialPayload = JSON.stringify({
        appName: 'weerakkodi_pos',
        version: '1.0',
        lastUpdated: new Date().toISOString(),
        data: {},
      });

      const fileMetadata = {
        name: SYNC_FILE_NAME,
        mimeType: 'application/json',
      };

      const form = new FormData();
      form.append('metadata', new Blob([JSON.stringify(fileMetadata)], { type: 'application/json' }));
      form.append('file', new Blob([initialPayload], { type: 'application/json' }));

      const createRes = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });

      const createData = await createRes.json();
      syncFileId = createData.id;
      lastRemoteModifiedTime = createData.modifiedTime;
      localStorage.setItem('gdrive_sync_file_id', syncFileId);
      return syncFileId;
    } catch (err) {
      console.error('getOrCreateSyncFile error:', err);
      throw err;
    }
  },

  // 3. Local IndexedDB සහ Google Drive Cloud JSON Merge & Sync කිරීම
  mergeAndSync: async function (uid = 'free_user') {
    const token = accessToken || localStorage.getItem('gdrive_sync_token');
    const fileId = syncFileId || localStorage.getItem('gdrive_sync_file_id');

    if (!token || !fileId) {
      return { success: false, error: 'Google Drive සම්බන්ධතාවය නොමැත.' };
    }

    try {
      const database = await ensureDbOpen();

      // (A) Local Dexie Tables වල ඇති සියලු දත්ත එක්රැස් කිරීම
      const localData = {};
      const tables = ['invoices', 'sales', 'customers', 'customerTransactions', 'customerLoans', 'customerPayments', 'items', 'purchases', 'suppliers', 'expenses'];
      
      for (const t of tables) {
        if (database[t]) {
          localData[t] = await database[t].toArray();
        }
      }

      // (B) Google Drive හි ඇති නවතම JSON කියවීම
      let remoteData = {};
      try {
        const downloadRes = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (downloadRes.ok) {
          const json = await downloadRes.json();
          remoteData = json.data || {};
        }
      } catch (e) {
        console.warn('Remote file download error:', e);
      }

      // (C) Smart Merge: Local සහ Remote එකතු කිරීම (Duplicate වැළැක්වීම)
      const mergedData = {};
      for (const t of tables) {
        const lList = localData[t] || [];
        const rList = remoteData[t] || [];
        const map = new Map();

        // Remote දත්ත මුලින් දමන්න
        for (const item of rList) {
          if (item && item.id) map.set(String(item.id), item);
        }
        // Local දත්ත මඟින් Update කරන්න
        for (const item of lList) {
          if (item && item.id) map.set(String(item.id), item);
        }

        mergedData[t] = Array.from(map.values());

        // Local DB එකට අලුත් දත්ත නැවත ලියන්න (Restore/Sync to Dexie)
        if (mergedData[t].length > 0 && database[t]) {
          await database[t].bulkPut(mergedData[t]).catch(() => {});
        }
      }

      // (D) යාවත්කාලීන වූ Merged JSON Google Drive එකට Upload කිරීම
      const payload = JSON.stringify({
        appName: 'weerakkodi_pos',
        version: '1.0',
        lastUpdated: new Date().toISOString(),
        userId: uid,
        data: mergedData,
      });

      const updateRes = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: payload,
      });

      if (!updateRes.ok) {
        throw new Error('Google Drive Cloud එකට දත්ත Upload කිරීම අසාර්ථකයි.');
      }

      return { success: true };
    } catch (err) {
      console.error('mergeAndSync error:', err);
      return { success: false, error: err.message };
    }
  },

  // 4. Remote වෙනස්කම් පරීක්ෂා කිරීම (Polling සඳහා)
  checkRemoteChanges: async function () {
    const token = accessToken || localStorage.getItem('gdrive_sync_token');
    const fileId = syncFileId || localStorage.getItem('gdrive_sync_file_id');
    if (!token || !fileId) return false;

    try {
      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?fields=modifiedTime`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (lastRemoteModifiedTime && data.modifiedTime !== lastRemoteModifiedTime) {
          lastRemoteModifiedTime = data.modifiedTime;
          return true;
        }
        lastRemoteModifiedTime = data.modifiedTime;
      }
    } catch (e) {
      // Ignore polling errors
    }
    return false;
  },
};

export default GDriveSync;