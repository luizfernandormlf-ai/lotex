const DB_NAME = 'lotex_database';
const REQUIRED_STORES = ['lots', 'products', 'sales', 'settings', 'marketPrices', 'assistantMessages'];
let connection = null;
let opening = null;

function ensureStores(database) {
  for (const name of REQUIRED_STORES) {
    if (!database.objectStoreNames.contains(name)) {
      database.createObjectStore(name, { keyPath: 'id' });
    }
  }
}

function adoptConnection(database) {
  connection = database;
  connection.onversionchange = () => {
    connection?.close();
    connection = null;
  };
  return database;
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    // First open without a requested version to avoid VersionError on devices
    // that already have a newer LOTEX database.
    const request = indexedDB.open(DB_NAME);
    request.onupgradeneeded = () => ensureStores(request.result);
    request.onsuccess = () => {
      const database = request.result;
      const missing = REQUIRED_STORES.filter(name => !database.objectStoreNames.contains(name));
      if (!missing.length) {
        resolve(adoptConnection(database));
        return;
      }
      const nextVersion = database.version + 1;
      database.close();
      const upgrade = indexedDB.open(DB_NAME, nextVersion);
      upgrade.onupgradeneeded = () => ensureStores(upgrade.result);
      upgrade.onsuccess = () => resolve(adoptConnection(upgrade.result));
      upgrade.onerror = () => reject(upgrade.error || new Error('Falha ao atualizar o banco local.'));
      upgrade.onblocked = () => reject(new Error('Feche outras abas do LOTEX para concluir a atualização. Seus dados não foram apagados.'));
    };
    request.onerror = () => reject(request.error || new Error('Falha ao abrir o banco de dados local.'));
    request.onblocked = () => reject(new Error('Feche outras abas do LOTEX para abrir o banco de dados local.'));
  });
}

export function initDatabase() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('Este navegador não oferece IndexedDB. Abra o LOTEX por HTTP/HTTPS.'));
  if (connection) return Promise.resolve(connection);
  if (opening) return opening;
  opening = openDatabase().finally(() => { opening = null; });
  return opening;
}

function requestStore(name, mode, action) {
  if (!connection) return Promise.reject(new Error('Banco de dados ainda não inicializado.'));
  if (!connection.objectStoreNames.contains(name)) return Promise.reject(new Error(`A tabela local "${name}" não existe. Atualize a página e tente novamente.`));
  return new Promise((resolve, reject) => {
    const transaction = connection.transaction(name, mode);
    const request = action(transaction.objectStore(name));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Falha na operação do banco local.'));
    transaction.onabort = () => reject(transaction.error || new Error('Operação cancelada.'));
  });
}

export const readAll = name => requestStore(name, 'readonly', store => store.getAll());
export const writeItem = (name, item) => requestStore(name, 'readwrite', store => store.put(item));
export const deleteItem = (name, key) => requestStore(name, 'readwrite', store => store.delete(key));

/**
 * Substitui o conteúdo de várias stores em UMA transação.
 * Se qualquer escrita falhar, a transação é abortada e os dados anteriores permanecem.
 */
export function replaceStores(storeData) {
  if (!connection) return Promise.reject(new Error('Banco de dados ainda não inicializado.'));
  const names = Object.keys(storeData);
  for (const name of names) {
    if (!connection.objectStoreNames.contains(name)) return Promise.reject(new Error(`A tabela local "${name}" não existe.`));
  }
  return new Promise((resolve, reject) => {
    const transaction = connection.transaction(names, 'readwrite');
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('Falha ao restaurar os dados.'));
    transaction.onabort = () => reject(transaction.error || new Error('Restauração cancelada. Seus dados anteriores foram preservados.'));
    try {
      for (const name of names) {
        const store = transaction.objectStore(name);
        store.clear();
        for (const item of storeData[name]) store.put(item);
      }
    } catch (error) {
      transaction.abort();
      reject(error);
    }
  });
}

export function clearStore(name) {
  if (!connection) return Promise.reject(new Error('Banco de dados ainda não inicializado.'));
  return new Promise((resolve, reject) => {
    const transaction = connection.transaction(name, 'readwrite');
    transaction.objectStore(name).clear();
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error || new Error('Não foi possível limpar os dados.'));
    transaction.onabort = () => reject(transaction.error || new Error('Limpeza cancelada.'));
  });
}
