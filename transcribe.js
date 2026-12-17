import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2';

// A single WASM thread also works without cross-origin isolation.
env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;
let recognizerPromise;
let busy = false;

self.onmessage = async ({ data }) => {
  if (busy) {
    self.postMessage({ error: 'Eelmine salvestis on veel töötlemisel.' });
    return;
  }
  busy = true;
  try {
    if (!(data instanceof Float32Array) || data.length === 0) {
      throw new Error('Salvestis on tühi või vigases vormingus.');
    }
    self.postMessage({ progress: 'Kõnetuvastuse mudeli laadimine…' });
    if (!recognizerPromise) {
      recognizerPromise = pipeline('automatic-speech-recognition', 'Xenova/whisper-base', {
        quantized: true,
        progress_callback: (event) => {
          if (event.status === 'progress' && Number.isFinite(event.progress)) {
            self.postMessage({ progress: `Mudeli laadimine: ${Math.round(event.progress)}%` });
          }
        },
      }).catch((error) => {
        recognizerPromise = undefined;
        throw error;
      });
    }
    const recognizer = await recognizerPromise;
    self.postMessage({ progress: 'Kõne muutmine tekstiks…' });
    const result = await recognizer(data, {
      language: 'estonian',
      task: 'transcribe',
      chunk_length_s: 30,
      stride_length_s: 5,
    });
    self.postMessage({ text: result.text.trim() });
  } catch (error) {
    self.postMessage({ error: `Kõnetuvastus ebaõnnestus: ${error.message || String(error)}` });
  } finally {
    busy = false;
  }
};
