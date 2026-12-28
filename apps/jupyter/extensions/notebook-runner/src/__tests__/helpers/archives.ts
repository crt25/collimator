import JSZip from "jszip";
import { loadExportedBlob } from "./common";

// JSZip reads blobs through FileReader, and the one of jsdom rejects the Node
// Blob used as the global here. This reader lets the real code under test run.
class NodeBlobReader {
  onload: ((event: unknown) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;

  readAsArrayBuffer(blob: Blob): void {
    blob.arrayBuffer().then(
      // JSZip refuses a bare ArrayBuffer from Node's realm.
      (buffer) => this.onload?.({ target: { result: new Uint8Array(buffer) } }),
      (error) => this.onerror?.({ target: { error } }),
    );
  }
}

/** Installs the reader and returns the function that restores the original. */
export const installNodeBlobReader = (): (() => void) => {
  const original = global.FileReader;
  global.FileReader = NodeBlobReader as unknown as typeof FileReader;
  return () => {
    global.FileReader = original;
  };
};

export type Entries = Record<string, string | Uint8Array>;

export const archiveOf = async (entries: Entries): Promise<Blob> => {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(entries)) {
    zip.file(name, content);
  }
  return zip.generateAsync({ type: "blob" });
};

/** The text of every file entry of an archive, folder entries left out. */
export const entryTexts = async (
  blob: Blob,
): Promise<Record<string, string>> => {
  const zip = await loadExportedBlob(blob);
  const texts: Record<string, string> = {};
  for (const [name, entry] of Object.entries(zip.files)) {
    if (!entry.dir) {
      texts[name] = await entry.async("string");
    }
  }
  return texts;
};

export const mapTexts = async (
  files: Map<string, Blob>,
): Promise<Record<string, string>> => {
  const texts: Record<string, string> = {};
  for (const [name, blob] of files) {
    texts[name] = await blob.text();
  }
  return texts;
};

export const bytesOf = async (blob: Blob | undefined): Promise<number[]> => {
  if (!blob) {
    throw new Error("no such file");
  }
  return Array.from(new Uint8Array(await blob.arrayBuffer()));
};
