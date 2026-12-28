// ============================================================
// 4. IndexedDB — хранилище чатов и метаданных
// ============================================================
const DB_NAME = 'chatdb';
const DB_VERSION = 1;
const STORE_CHATS = 'chats';
const STORE_META  = 'meta';

let _dbPromise = null;

function openDb(){
  if(_dbPromise) return _dbPromise;
  _dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if(!db.objectStoreNames.contains(STORE_CHATS)){
        db.createObjectStore(STORE_CHATS, { keyPath: 'id' });
      }
      if(!db.objectStoreNames.contains(STORE_META)){
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return _dbPromise;
}

async function dbGetAllChats(){
  const db = await openDb();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE_CHATS, 'readonly');
    const req = tx.objectStore(STORE_CHATS).getAll();
    req.onsuccess = () => res(req.result || []);
    req.onerror = () => rej(req.error);
  });
}

async function dbPutChat(chat){
  const db = await openDb();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE_CHATS, 'readwrite');
    tx.objectStore(STORE_CHATS).put(chat);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

async function dbDeleteChat(id){
  const db = await openDb();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE_CHATS, 'readwrite');
    tx.objectStore(STORE_CHATS).delete(id);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

async function dbClearChats(){
  const db = await openDb();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE_CHATS, 'readwrite');
    tx.objectStore(STORE_CHATS).clear();
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

/* ----- meta ----- */
async function dbGetMeta(key, fallback){
  const db = await openDb();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE_META, 'readonly');
    const req = tx.objectStore(STORE_META).get(key);
    req.onsuccess = () => res(req.result ? req.result.value : fallback);
    req.onerror = () => rej(req.error);
  });
}
async function dbSetMeta(key, value){
  const db = await openDb();
  return new Promise((res, rej) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put({ key, value });
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

/* Persistent storage — чтобы браузер не чистил БД */
async function requestPersistent(){
  try {
    if(navigator.storage && navigator.storage.persist){
      const ok = await navigator.storage.persisted();
      if(!ok) await navigator.storage.persist();
    }
  } catch(_){}
}
// При полном восстановлении старые данные удаляются только при успешном
// завершении всей транзакции. Ключи и остальные параметры meta не затрагиваются.
async function dbWriteWorkspace(chats,projects,activeId,clear=false){
  const db=await openDb();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction([STORE_CHATS,STORE_META],'readwrite');
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error || new Error('Сохранение отменено'));
    try {
      const store=tx.objectStore(STORE_CHATS);
      if(clear) store.clear();
      for(const chat of chats) store.put(chat);
      const meta=tx.objectStore(STORE_META);
      meta.put({key:'projects',value:projects});
      meta.put({key:'activeId',value:activeId || ''});
    } catch(err){ tx.abort(); reject(err); }
  });
}
