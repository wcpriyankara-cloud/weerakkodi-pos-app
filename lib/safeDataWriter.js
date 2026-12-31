// lib/safeDataWriter.js
import db, { ensureDbOpen } from '@/lib/dexieDb';
import { auth } from '@/firebaseConfig';

export const saveLocalRecord = async (tableName, recordData) => {
  try {
    await ensureDbOpen();
    const activeUid = auth?.currentUser?.uid || 'local_user';
    
    const recId = String(recordData.id || recordData.docId || `${tableName}_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`);
    const nowIso = new Date().toISOString();

    const cleanRecord = {
      ...recordData,
      id: recId,
      docId: recId,
      uid: activeUid,
      userId: activeUid,
      updatedAt: recordData.updatedAt || nowIso,
      createdAt: recordData.createdAt || nowIso,
      synced: 0,
      _synced: false,
      _localSaved: true,
      _isPendingSync: true,
    };

    if (db[tableName]) {
      await db[tableName].put(cleanRecord);
    }

    // ⚡ මුළු App එකටම සහ Cloud Sync Engine එකට ක්ෂණිකව දැනුම් දීම
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('dexie-data-mutated', {
        detail: { table: tableName, record: cleanRecord }
      }));
    }

    return { success: true, record: cleanRecord };
  } catch (err) {
    console.error(`Save failed for table ${tableName}:`, err);
    throw err;
  }
};

export const deleteLocalRecord = async (tableName, id) => {
  try {
    await ensureDbOpen();
    if (db[tableName]) {
      await db[tableName].delete(id);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('dexie-data-mutated', {
        detail: { table: tableName, action: 'delete', id }
      }));
    }
    return true;
  } catch (err) {
    console.error(`Delete failed for table ${tableName}:`, err);
    throw err;
  }
};