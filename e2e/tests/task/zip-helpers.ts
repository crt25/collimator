import { inflateRawSync } from "zlib";

/**
 * Reads one file of a zip archive (a task file is one). The e2e project has no zip library,
 * and the central directory of a plain archive is simple enough to read here.
 */
export const readZipEntry = (archive: Buffer, name: string): string => {
  const endOfCentralDirectorySignature = 0x06054b50;
  const centralDirectorySignature = 0x02014b50;

  let end = archive.length - 22;

  while (
    end >= 0 &&
    archive.readUInt32LE(end) !== endOfCentralDirectorySignature
  ) {
    end--;
  }

  if (end < 0) {
    throw new Error("Not a zip archive");
  }

  const entryCount = archive.readUInt16LE(end + 10);
  let offset = archive.readUInt32LE(end + 16);

  for (let index = 0; index < entryCount; index++) {
    if (archive.readUInt32LE(offset) !== centralDirectorySignature) {
      throw new Error("Broken central directory");
    }

    const method = archive.readUInt16LE(offset + 10);
    const compressedSize = archive.readUInt32LE(offset + 20);
    const nameLength = archive.readUInt16LE(offset + 28);
    const extraLength = archive.readUInt16LE(offset + 30);
    const commentLength = archive.readUInt16LE(offset + 32);
    const localHeaderOffset = archive.readUInt32LE(offset + 42);
    const entryName = archive.toString(
      "utf-8",
      offset + 46,
      offset + 46 + nameLength,
    );

    if (entryName === name) {
      const localNameLength = archive.readUInt16LE(localHeaderOffset + 26);
      const localExtraLength = archive.readUInt16LE(localHeaderOffset + 28);
      const dataStart =
        localHeaderOffset + 30 + localNameLength + localExtraLength;
      const data = archive.subarray(dataStart, dataStart + compressedSize);

      return (method === 0 ? data : inflateRawSync(data)).toString("utf-8");
    }

    offset += 46 + nameLength + extraLength + commentLength;
  }

  throw new Error(`${name} is not in the archive`);
};
