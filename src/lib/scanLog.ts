import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';

// One entry per visit to the scanner: how long the camera took to start, the code to be found
// and OFD to answer. Collected in real use to see what makes scanning feel slow (ROADMAP, wave 1).

export type ScanLogEntry = {
  at: string;
  /** screen opened → camera delivers frames */
  cameraMs?: number;
  /** camera ready → receipt QR read */
  findMs?: number;
  /** receipt QR read → OFD answered (or gave up) */
  ofdMs?: number;
  /** screen opened → closed, for visits that ended without a receipt */
  totalMs?: number;
  result: 'saved' | 'pending' | 'duplicate' | 'closed' | 'failed';
  /** stored OFD error of a pending receipt */
  error?: string;
  /** codes read that were not receipts */
  foreign: number;
  torch: boolean;
};

const KEY = 'scanLog';
const MAX = 50;
const listeners = new Set<() => void>();

function read(): ScanLogEntry[] {
  try {
    return JSON.parse(Storage.getItemSync(KEY) ?? '[]');
  } catch {
    return [];
  }
}

let current = read();

function write(list: ScanLogEntry[]) {
  current = list;
  Storage.setItemSync(KEY, JSON.stringify(list));
  listeners.forEach((l) => l());
}

export const addScanLog = (entry: ScanLogEntry) => write([entry, ...current].slice(0, MAX));
export const clearScanLog = () => write([]);

export function useScanLog(): ScanLogEntry[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
