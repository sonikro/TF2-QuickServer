import fs from 'fs';
import https from 'https';
import path from 'path';

const bzip2 = require('node-bzip2');

const PRIMARY_BASE_URL = 'https://maps.sonikro.com/fastdl/maps/';
const FALLBACK_BASE_URL = 'https://fastdl.serveme.tf/maps/';
const FASTDL_ALLOWED_HOSTS = new Set(['fastdl.passtime.tf', 'maps.sonikro.com', 'fastdl.serveme.tf']);
const MAX_FASTDL_MAP_BYTES = 256 * 1024 * 1024;
const MAP_NAME_PATTERN = /^[A-Za-z0-9_-]+$/;
const BZIP2_STREAM_MAGIC = Buffer.from('1AY&SY', 'ascii');

export type MapEntry = string | { name: string; url: string };

export type DownloadSettings = {
    manifestFile: string;
    outputDir: string;
    fastdlMode: boolean;
};

export type DownloadMapParams = {
    mapEntry: MapEntry;
    outputDir: string;
    fastdlMode?: boolean;
    maxBytes?: number;
};

export type DownloadAllMapsParams = {
    maps: MapEntry[];
    outputDir: string;
    fastdlMode?: boolean;
};

class MapDownloadValidationError extends Error {}

export const resolveDownloadSettings = (params: { argv: string[] }): DownloadSettings => {
    const { argv } = params;
    const fastdlMode = argv.includes('--fastdl');
    const manifestArg = argv.find(arg => !arg.startsWith('--'));

    const manifestFile = fastdlMode
        ? 'maps.fastdl.json'
        : manifestArg
            ? (manifestArg.endsWith('.json') ? manifestArg : `maps.${manifestArg}.json`)
            : 'maps.json';

    return {
        manifestFile,
        outputDir: path.resolve(__dirname, fastdlMode ? '../../fastdl/maps' : '../../maps'),
        fastdlMode,
    };
};

const assertValidMapName = (params: { mapName: unknown; index?: number }): string => {
    const { mapName, index } = params;
    if (typeof mapName !== 'string' || !MAP_NAME_PATTERN.test(mapName)) {
        const location = index === undefined ? '' : ` at index ${index}`;
        throw new Error(`Invalid map name${location}: ${JSON.stringify(mapName)}`);
    }
    return mapName;
};

const validateManifestEntry = (params: { entry: unknown; index: number }): MapEntry => {
    const { entry, index } = params;

    if (typeof entry === 'string') {
        return assertValidMapName({ mapName: entry, index });
    }

    if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
        throw new Error(`Invalid map manifest entry at index ${index}: expected a map name string or { name, url } object`);
    }

    const record = entry as Record<string, unknown>;
    const name = assertValidMapName({ mapName: record.name, index });
    if (typeof record.url !== 'string' || record.url.length === 0) {
        throw new Error(`Missing or invalid URL for map ${name} at index ${index}`);
    }

    return { name, url: record.url };
};

export const parseMapManifest = (params: { contents: string }): MapEntry[] => {
    const { contents } = params;
    let parsed: unknown;
    try {
        parsed = JSON.parse(contents);
    } catch (error) {
        throw new Error(`Invalid JSON in map manifest: ${(error as Error).message}`);
    }

    if (!Array.isArray(parsed)) {
        throw new Error('Map manifest must be a JSON array');
    }

    return parsed.map((entry, index) => validateManifestEntry({ entry, index }));
};

const parseDownloadUrl = (params: { url: string; mapName: string }): URL => {
    const { url, mapName } = params;
    try {
        return new URL(url);
    } catch {
        throw new Error(`Invalid URL for ${mapName}: ${url}`);
    }
};

const getDownloadUrls = (params: { mapEntry: MapEntry; mapName: string; fastdlMode: boolean }): string[] => {
    const { mapEntry, mapName, fastdlMode } = params;
    const candidateUrls = typeof mapEntry === 'string'
        ? [
            `${PRIMARY_BASE_URL}${mapName}.bsp.bz2`,
            `${PRIMARY_BASE_URL}${mapName}.bsp`,
            `${FALLBACK_BASE_URL}${mapName}.bsp`,
        ]
        : [mapEntry.url];

    const parsedUrls = candidateUrls.map(url => parseDownloadUrl({ url, mapName }));
    const selectedUrls = fastdlMode
        ? parsedUrls.filter(parsedUrl => parsedUrl.pathname.endsWith('.bz2') || parsedUrl.pathname.endsWith('.bsp'))
        : parsedUrls;

    if (fastdlMode && selectedUrls.length === 0) {
        throw new Error(`FastDL mode requires a .bz2 or .bsp URL for ${mapName}`);
    }

    for (const parsedUrl of selectedUrls) {
        if (parsedUrl.protocol !== 'https:') {
            throw new Error(`Map URL must use https for ${mapName}: ${parsedUrl.href}`);
        }
        if (fastdlMode && !FASTDL_ALLOWED_HOSTS.has(parsedUrl.hostname)) {
            throw new Error(`FastDL map URL host is not allowed for ${mapName}: ${parsedUrl.hostname}`);
        }
    }

    return selectedUrls.map(parsedUrl => parsedUrl.href);
};

const removeFileIfExists = (params: { filePath: string }): void => {
    const { filePath } = params;
    if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
    }
};

const extractBz2 = async (params: { source: string; destination: string }): Promise<void> => {
    const { source, destination } = params;
    const sourceBytes = fs.readFileSync(source);
    const decompressed = bzip2.decompress(sourceBytes);
    fs.writeFileSync(destination, decompressed);
    console.log(`Decompressed ${source} to ${destination}`);
};

const isVbspFile = (params: { filePath: string }): boolean => {
    const { filePath } = params;
    const fileDescriptor = fs.openSync(filePath, 'r');
    try {
        const header = Buffer.alloc(4);
        const bytesRead = fs.readSync(fileDescriptor, header, 0, 4, 0);
        return bytesRead === 4 && header.toString('ascii') === 'VBSP';
    } finally {
        fs.closeSync(fileDescriptor);
    }
};

const isBzip2File = (params: { filePath: string }): boolean => {
    const { filePath } = params;
    const fileDescriptor = fs.openSync(filePath, 'r');
    try {
        const header = Buffer.alloc(10);
        const bytesRead = fs.readSync(fileDescriptor, header, 0, 10, 0);
        if (bytesRead < 10) {
            return false;
        }
        if (header[0] !== 0x42 || header[1] !== 0x5a || header[2] !== 0x68) {
            return false;
        }
        const blockSize = header[3];
        if (blockSize < 0x31 || blockSize > 0x39) {
            return false;
        }
        return header.subarray(4, 10).equals(BZIP2_STREAM_MAGIC);
    } finally {
        fs.closeSync(fileDescriptor);
    }
};

const fetchUrlToFile = (params: {
    url: string;
    destination: string;
    mapName: string;
    maxBytes?: number;
}): Promise<number> => {
    const { url, destination, mapName, maxBytes } = params;
    return new Promise((resolve, reject) => {
        let settled = false;
        let file: fs.WriteStream | undefined;

        const cleanup = (): void => {
            if (file) {
                file.destroy();
            }
            removeFileIfExists({ filePath: destination });
        };

        const fail = (error: Error): void => {
            if (settled) {
                return;
            }
            settled = true;
            cleanup();
            reject(error);
        };

        const request = https.get(url, (response) => {
            if (response.statusCode !== 200) {
                settled = true;
                response.on('error', () => undefined);
                response.resume();
                resolve(response.statusCode ?? 0);
                return;
            }

            const contentLength = Number(response.headers['content-length']);
            if (maxBytes && Number.isFinite(contentLength) && contentLength > maxBytes) {
                response.resume();
                fail(new MapDownloadValidationError(`Map ${mapName} exceeds maximum allowed size of ${maxBytes} bytes`));
                return;
            }

            try {
                const fileDescriptor = fs.openSync(destination, 'w');
                file = fs.createWriteStream(destination, { fd: fileDescriptor, autoClose: true });
            } catch (error) {
                fail(error as Error);
                return;
            }
            let bytesReceived = 0;

            response.on('data', (chunk: Buffer) => {
                bytesReceived += chunk.length;
                if (maxBytes && bytesReceived > maxBytes) {
                    fail(new MapDownloadValidationError(`Map ${mapName} exceeds maximum allowed size of ${maxBytes} bytes`));
                    response.destroy();
                }
            });
            response.on('error', (error) => fail(error));
            response.on('aborted', () => fail(new Error(`Download aborted for ${mapName}`)));
            file.on('error', (error) => fail(error));
            file.on('finish', () => {
                if (settled || !file) {
                    return;
                }
                file.close((closeError) => {
                    if (settled) {
                        return;
                    }
                    if (closeError) {
                        fail(closeError);
                        return;
                    }
                    settled = true;
                    resolve(response.statusCode ?? 0);
                });
            });
            response.pipe(file);
        });

        request.on('error', (error) => fail(error));
    });
};

export const downloadMap = async (params: DownloadMapParams): Promise<void> => {
    const { mapEntry, outputDir, fastdlMode = false, maxBytes } = params;
    const rawMapName = typeof mapEntry === 'string' ? mapEntry : (mapEntry as { name?: unknown })?.name;
    const mapName = assertValidMapName({ mapName: rawMapName });
    const resolvedOutputDir = path.resolve(outputDir);
    const filePath = path.resolve(resolvedOutputDir, fastdlMode ? `${mapName}.bsp.bz2` : `${mapName}.bsp`);

    if (path.dirname(filePath) !== resolvedOutputDir) {
        throw new Error(`Invalid map name: ${mapName}`);
    }

    if (!fastdlMode && fs.existsSync(filePath)) {
        console.log(`Map ${mapName}.bsp already exists. Skipping download.`);
        return;
    }

    const downloadUrls = getDownloadUrls({ mapEntry, mapName, fastdlMode });
    let lastError: Error | undefined;

    for (const mapUrl of downloadUrls) {
        const urlPathname = new URL(mapUrl).pathname;
        const tempFilePath = fastdlMode
            ? `${filePath}.tmp`
            : filePath + (urlPathname.endsWith('.bz2') ? '.bz2' : '');

        console.log(`Downloading ${mapName} from ${mapUrl}...`);
        let statusCode: number;
        try {
            statusCode = await fetchUrlToFile({
                url: mapUrl,
                destination: tempFilePath,
                mapName,
                maxBytes: fastdlMode ? (maxBytes ?? MAX_FASTDL_MAP_BYTES) : undefined,
            });
        } catch (error) {
            if (error instanceof MapDownloadValidationError) {
                removeFileIfExists({ filePath: tempFilePath });
                console.error(`Error downloading ${mapName}:`, error.message);
                throw error;
            }
            removeFileIfExists({ filePath: tempFilePath });
            console.warn(`Error downloading ${mapName} from ${mapUrl}: ${(error as Error).message}. Trying next source...`);
            lastError = error as Error;
            continue;
        }

        if (statusCode !== 200) {
            removeFileIfExists({ filePath: tempFilePath });
            console.warn(`Source unavailable for ${mapName} at ${mapUrl} (HTTP ${statusCode}). Trying next source...`);
            lastError = new Error(`HTTP ${statusCode}`);
            continue;
        }

        if (fastdlMode) {
            if (urlPathname.endsWith('.bz2')) {
                if (!isBzip2File({ filePath: tempFilePath })) {
                    removeFileIfExists({ filePath: tempFilePath });
                    console.error(`Error storing ${mapName}.bsp.bz2: Invalid bzip2 payload for ${mapName}`);
                    throw new MapDownloadValidationError(`Invalid bzip2 payload for ${mapName}`);
                }
                fs.renameSync(tempFilePath, filePath);
            } else {
                if (!isVbspFile({ filePath: tempFilePath })) {
                    removeFileIfExists({ filePath: tempFilePath });
                    console.error(`Error storing ${mapName}.bsp.bz2: Invalid VBSP payload for ${mapName}`);
                    throw new MapDownloadValidationError(`Invalid VBSP payload for ${mapName}`);
                }
                const compressedFilePath = `${filePath}.compressed.tmp`;
                try {
                    console.log(`Compressing ${mapName}.bsp to ${mapName}.bsp.bz2...`);
                    const compressed = Buffer.from(bzip2.compress(fs.readFileSync(tempFilePath)));
                    fs.writeFileSync(compressedFilePath, compressed);
                    fs.renameSync(compressedFilePath, filePath);
                } catch (error) {
                    removeFileIfExists({ filePath: compressedFilePath });
                    removeFileIfExists({ filePath: tempFilePath });
                    console.error(`Error compressing ${mapName}.bsp:`, (error as Error).message);
                    throw error;
                }
                removeFileIfExists({ filePath: tempFilePath });
            }
            console.log(`Download completed: ${mapName}.bsp.bz2`);
            return;
        }

        if (urlPathname.endsWith('.bz2')) {
            try {
                console.log(`Extracting ${mapName}.bz2 to ${mapName}.bsp...`);
                await extractBz2({ source: tempFilePath, destination: filePath });
                removeFileIfExists({ filePath: tempFilePath });
                console.log(`Extraction completed: ${mapName}.bsp`);
            } catch (error) {
                removeFileIfExists({ filePath: tempFilePath });
                console.error(`Error extracting ${mapName}.bz2:`, (error as Error).message);
                throw error;
            }
        }

        console.log(`Download completed: ${mapName}.bsp`);
        return;
    }

    const errorSuffix = lastError ? `: ${lastError.message}` : '';
    throw new Error(`Failed to download ${mapName} from all configured sources${errorSuffix}`);
};

export const downloadAllMaps = async (params: DownloadAllMapsParams): Promise<void> => {
    const { maps, outputDir, fastdlMode = false } = params;

    if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
    }

    for (const map of maps) {
        await downloadMap({ mapEntry: map, outputDir, fastdlMode });
    }
    console.log('Download process completed.');
};

const main = async (): Promise<void> => {
    const settings = resolveDownloadSettings({ argv: process.argv.slice(2) });
    const manifestPath = path.resolve(__dirname, `../../${settings.manifestFile}`);

    let maps: MapEntry[];
    try {
        const mapsData = fs.readFileSync(manifestPath, 'utf-8');
        maps = parseMapManifest({ contents: mapsData });
        for (const map of maps) {
            const mapName = typeof map === 'string' ? map : map.name;
            getDownloadUrls({ mapEntry: map, mapName, fastdlMode: settings.fastdlMode });
        }
    } catch (error) {
        console.error(`Error reading ${settings.manifestFile}:`, (error as Error).message);
        process.exit(1);
    }

    await downloadAllMaps({ maps, outputDir: settings.outputDir, fastdlMode: settings.fastdlMode });
};

if (typeof require !== 'undefined' && require.main === module) {
    main().catch((error) => {
        console.error('Unexpected error during download process:', (error as Error).message);
        process.exit(1);
    }).then(() => {
        console.log('All downloads attempted.');
        process.exit(0);
    });
}
