const journalAudio = (() => {
  const database = () => new Promise((resolve, reject) => {
    const request = indexedDB.open('journal-audio', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('recordings');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Audio database is blocked'));
  });

  async function transaction(mode, action) {
    const db = await database();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('recordings', mode);
        const request = action(tx.objectStore('recordings'));
        let result;
        request.onsuccess = () => { result = request.result; };
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error || request.error);
        tx.onabort = () => reject(tx.error || new Error('Audio transaction aborted'));
      });
    } finally { db.close(); }
  }

  async function record(onStop, onError) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    let recorder;
    try {
      const types = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];
      const type = types.find(t => MediaRecorder.isTypeSupported(t));
      recorder = type ? new MediaRecorder(stream, { mimeType: type }) : new MediaRecorder(stream);
      const chunks = [];
      let failed = false;
      const release = () => stream.getTracks().forEach(track => track.stop());
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = event => {
        failed = true;
        release();
        onError(event.error || new Error('Audio recording failed'));
      };
      recorder.onstop = () => {
        release();
        if (!failed) onStop(new Blob(chunks, { type: recorder.mimeType || type || '' }));
      };
      recorder.start();
      return () => { if (recorder.state !== 'inactive') recorder.stop(); };
    } catch (error) {
      stream.getTracks().forEach(track => track.stop());
      throw error;
    }
  }

  async function decode(blob) {
    const Context = window.AudioContext || window.webkitAudioContext;
    const context = new Context();
    try {
      const buffer = await context.decodeAudioData(await blob.arrayBuffer());
      const length = Math.round(buffer.duration * 16000);
      const OfflineContext = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      const offline = new OfflineContext(1, Math.max(1, length), 16000);
      const source = offline.createBufferSource();
      source.buffer = buffer;
      source.connect(offline.destination);
      source.start();
      const rendered = await offline.startRendering();
      return rendered.getChannelData(0).slice(0, length);
    } finally { await context.close(); }
  }

  return {
    record, decode,
    put: (key, blob) => transaction('readwrite', store => store.put(blob, key)),
    get: key => transaction('readonly', store => store.get(key)),
    remove: key => transaction('readwrite', store => store.delete(key))
  };
})();
