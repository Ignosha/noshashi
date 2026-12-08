function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("noshashi-linux-workstation", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("sessions", { keyPath: "name" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Session database is busy"));
  });
}

async function access(mode, action) {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction("sessions", mode);
      const request = action(transaction.objectStore("sessions"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error || new Error("Session operation aborted"));
    });
  } finally {
    database.close();
  }
}

export const sessionNames = () => access("readonly", store => store.getAllKeys());
export const readSession = name => access("readonly", store => store.get(name));
export const writeSession = session => access("readwrite", store => store.put(session));
export const removeSession = name => access("readwrite", store => store.delete(name));

export async function encodeSnapshot(bytes) {
  if (!globalThis.CompressionStream) return { bytes };
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
  return { bytes: await new Response(stream).arrayBuffer(), encoding: "gzip" };
}

export async function decodeSnapshot(snapshot) {
  if (snapshot.encoding !== "gzip") return snapshot.bytes;
  const stream = new Blob([snapshot.bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}
