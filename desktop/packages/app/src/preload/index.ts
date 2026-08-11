import { contextBridge, ipcRenderer } from 'electron';

import { createApi } from './api.js';

/**
 * The only place the renderer is handed anything.
 *
 * `contextIsolation` is on and `sandbox` is on, so this bridge is the entire
 * attack surface between a web page and the user's study database. The object
 * is built in `./api.ts`, which is plain and testable — `ipc-surface.test.ts`
 * asserts its keys are exactly the allowlist in `../shared/ipc.ts`.
 *
 * Note this file exposes no `ipcRenderer`, no `require`, and no generic invoke.
 */
contextBridge.exposeInMainWorld(
  'nerdy',
  createApi(
    (channel, ...args) => ipcRenderer.invoke(channel, ...args),
    // The listener wrapper drops ipcRenderer's event object on the floor: the
    // renderer must never see `sender`. The payload is all a page may have.
    (channel, listener) => {
      const wrapped = (_event: unknown, payload: unknown): void => {
        listener(payload);
      };
      ipcRenderer.on(channel, wrapped);
      return () => ipcRenderer.removeListener(channel, wrapped);
    },
  ),
);
