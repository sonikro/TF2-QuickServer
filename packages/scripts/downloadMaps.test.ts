import { EventEmitter } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import https from 'node:https';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { downloadAllMaps, downloadMap, parseMapManifest, resolveDownloadSettings } from './downloadMaps';

const bzip2 = require('node-bzip2');

const REPO_ROOT = resolve(fileURLToPath(new URL('../../', import.meta.url)));

const bz2Bytes = (params: { content: string }): Buffer => {
    const { content } = params;
    return Buffer.from(bzip2.compress(Buffer.from(content)));
};

describe('downloadMaps', () => {
    const server = setupServer();

    beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
    afterEach(() => server.resetHandlers());
    afterAll(() => server.close());

    function makeSut() {
        const rootDir = mkdtempSync(join(tmpdir(), 'download-maps-test-'));
        onTestFinished(() => rmSync(rootDir, { recursive: true, force: true }));
        return {
            sut: { downloadMap, downloadAllMaps, parseMapManifest, resolveDownloadSettings },
            rootDir,
            outputDir: rootDir,
        };
    }

    describe('resolveDownloadSettings', () => {
        it.each([
            {
                name: 'default maps manifest',
                argv: [],
                expected: { manifestFile: 'maps.json', fastdlMode: false, outputDir: join(REPO_ROOT, 'maps') },
            },
            {
                name: 'casual manifest',
                argv: ['casual'],
                expected: { manifestFile: 'maps.casual.json', fastdlMode: false, outputDir: join(REPO_ROOT, 'maps') },
            },
            {
                name: 'fastdl flag',
                argv: ['--fastdl'],
                expected: { manifestFile: 'maps.fastdl.json', fastdlMode: true, outputDir: join(REPO_ROOT, 'fastdl', 'maps') },
            },
            {
                name: 'explicit json manifest',
                argv: ['maps.custom.json'],
                expected: { manifestFile: 'maps.custom.json', fastdlMode: false, outputDir: join(REPO_ROOT, 'maps') },
            },
        ])('Given $name arguments When resolving settings Then selects expected manifest and output', (testCase) => {
            const { sut } = makeSut();
            const { expected } = testCase;

            const settings = sut.resolveDownloadSettings({ argv: testCase.argv });

            expect(settings).toEqual(expected);
        });
    });

    describe('parseMapManifest', () => {
        it('Given string and object entries When parsing Then returns the entries', () => {
            const { sut } = makeSut();
            const contents = JSON.stringify([
                'pass_string_entry',
                { name: 'pass_object_entry', url: 'https://fastdl.passtime.tf/maps/pass_object_entry.bsp.bz2' },
            ]);

            const entries = sut.parseMapManifest({ contents });

            expect(entries).toEqual([
                'pass_string_entry',
                { name: 'pass_object_entry', url: 'https://fastdl.passtime.tf/maps/pass_object_entry.bsp.bz2' },
            ]);
        });

        it.each([
            { name: 'malformed JSON', contents: '{not json', expectedMessage: 'Invalid JSON in map manifest' },
            { name: 'non-array manifest', contents: '{"name":"pass_a"}', expectedMessage: 'Map manifest must be a JSON array' },
            {
                name: 'null entry',
                contents: '[null]',
                expectedMessage: 'Invalid map manifest entry at index 0',
            },
            {
                name: 'entry missing name',
                contents: '[{"url":"https://fastdl.passtime.tf/maps/pass_a.bsp.bz2"}]',
                expectedMessage: 'Invalid map name at index 0',
            },
            {
                name: 'path traversal name',
                contents: '[{"name":"../escape","url":"https://fastdl.passtime.tf/maps/pass_a.bsp.bz2"}]',
                expectedMessage: 'Invalid map name at index 0',
            },
            {
                name: 'unsafe string name',
                contents: '["pass_a", "bad name"]',
                expectedMessage: 'Invalid map name at index 1',
            },
            {
                name: 'non-string name',
                contents: '[{"name":42,"url":"https://fastdl.passtime.tf/maps/pass_a.bsp.bz2"}]',
                expectedMessage: 'Invalid map name at index 0',
            },
            {
                name: 'missing URL',
                contents: '[{"name":"pass_a"}]',
                expectedMessage: 'Missing or invalid URL for map pass_a at index 0',
            },
            {
                name: 'non-string URL',
                contents: '[{"name":"pass_a","url":42}]',
                expectedMessage: 'Missing or invalid URL for map pass_a at index 0',
            },
        ])('Given $name When parsing Then rejects with a clear error', ({ contents, expectedMessage }) => {
            const { sut } = makeSut();

            expect(() => sut.parseMapManifest({ contents })).toThrow(expectedMessage);
        });
    });

    describe('downloadMap normal mode', () => {
        it('Given a compressed map URL When downloading Then extracts the bsp and removes the bz2 temp file', async () => {
            const { sut, outputDir } = makeSut();
            const compressed = bz2Bytes({ content: 'map-binary-content' });
            const mapUrl = 'https://fastdl.passtime.tf/maps/test_map.bsp.bz2';
            server.use(http.get(mapUrl, () => new HttpResponse(compressed, { status: 200 })));

            await sut.downloadMap({ mapEntry: { name: 'test_map', url: mapUrl }, outputDir });

            expect(readFileSync(join(outputDir, 'test_map.bsp'), 'utf-8')).toBe('map-binary-content');
            expect(existsSync(join(outputDir, 'test_map.bsp.bz2'))).toBe(false);
        });

        it('Given an existing bsp When downloading Then keeps the existing file', async () => {
            const { sut, outputDir } = makeSut();
            const mapUrl = 'https://fastdl.passtime.tf/maps/existing_map.bsp.bz2';
            writeFileSync(join(outputDir, 'existing_map.bsp'), 'existing-map');
            server.use(http.get(mapUrl, () => new HttpResponse(bz2Bytes({ content: 'replacement' }), { status: 200 })));

            await sut.downloadMap({ mapEntry: { name: 'existing_map', url: mapUrl }, outputDir });

            expect(readFileSync(join(outputDir, 'existing_map.bsp'), 'utf-8')).toBe('existing-map');
        });

        it('Given a failing primary source for a string entry When downloading Then falls back to the next source', async () => {
            const { sut, outputDir } = makeSut();
            server.use(
                http.get('https://maps.sonikro.com/fastdl/maps/fallback_map.bsp.bz2', () => new HttpResponse(null, { status: 404 })),
                http.get('https://maps.sonikro.com/fastdl/maps/fallback_map.bsp', () => new HttpResponse('fallback-bsp', { status: 200 }))
            );

            await sut.downloadMap({ mapEntry: 'fallback_map', outputDir });

            expect(readFileSync(join(outputDir, 'fallback_map.bsp'), 'utf-8')).toBe('fallback-bsp');
        });

        it('Given an invalid bz2 payload When extracting in normal mode Then rejects and removes the temp file', async () => {
            const { sut, outputDir } = makeSut();
            const mapUrl = 'https://fastdl.passtime.tf/maps/corrupt_map.bsp.bz2';
            server.use(http.get(mapUrl, () => new HttpResponse('not-a-bz2-stream', { status: 200 })));

            await expect(
                sut.downloadMap({ mapEntry: { name: 'corrupt_map', url: mapUrl }, outputDir })
            ).rejects.toThrow();

            expect(existsSync(join(outputDir, 'corrupt_map.bsp'))).toBe(false);
            expect(existsSync(join(outputDir, 'corrupt_map.bsp.bz2'))).toBe(false);
        });
    });

    describe('downloadMap fastdl mode', () => {
        it('Given an uncompressed bsp URL When downloading in fastdl mode Then validates VBSP and stores bzip2 compressed map', async () => {
            const { sut, outputDir } = makeSut();
            const bspPayload = Buffer.concat([Buffer.from('VBSP'), Buffer.from('map-binary-content')]);
            const mapUrl = 'https://fastdl.serveme.tf/maps/pass_bsp.bsp';
            server.use(http.get(mapUrl, () => new HttpResponse(bspPayload, { status: 200 })));

            await sut.downloadMap({ mapEntry: { name: 'pass_bsp', url: mapUrl }, outputDir, fastdlMode: true });

            const compressed = readFileSync(join(outputDir, 'pass_bsp.bsp.bz2'));
            expect(Buffer.from(bzip2.decompress(compressed))).toEqual(bspPayload);
            expect(existsSync(join(outputDir, 'pass_bsp.bsp.bz2.tmp'))).toBe(false);
            expect(existsSync(join(outputDir, 'pass_bsp.bsp.bz2.compressed.tmp'))).toBe(false);
        });

        it('Given a non-VBSP payload from a bsp URL When downloading in fastdl mode Then rejects and leaves no target or temp files', async () => {
            const { sut, outputDir } = makeSut();
            const mapUrl = 'https://fastdl.serveme.tf/maps/pass_bad_bsp.bsp';
            server.use(http.get(mapUrl, () => new HttpResponse('<html>error</html>', { status: 200 })));

            await expect(
                sut.downloadMap({ mapEntry: { name: 'pass_bad_bsp', url: mapUrl }, outputDir, fastdlMode: true })
            ).rejects.toThrow('Invalid VBSP payload for pass_bad_bsp');

            expect(existsSync(join(outputDir, 'pass_bad_bsp.bsp.bz2'))).toBe(false);
            expect(existsSync(join(outputDir, 'pass_bad_bsp.bsp.bz2.tmp'))).toBe(false);
            expect(existsSync(join(outputDir, 'pass_bad_bsp.bsp.bz2.compressed.tmp'))).toBe(false);
        });

        it('Given a compressed map URL When downloading in fastdl mode Then stores the raw bz2 payload', async () => {
            const { sut, outputDir } = makeSut();
            const compressed = bz2Bytes({ content: 'fastdl-map-content' });
            const mapUrl = 'https://fastdl.passtime.tf/maps/pass_test.bsp.bz2';
            server.use(http.get(mapUrl, () => new HttpResponse(compressed, { status: 200 })));

            await sut.downloadMap({ mapEntry: { name: 'pass_test', url: mapUrl }, outputDir, fastdlMode: true });

            expect(readFileSync(join(outputDir, 'pass_test.bsp.bz2'))).toEqual(compressed);
            expect(existsSync(join(outputDir, 'pass_test.bsp'))).toBe(false);
        });

        it('Given a map URL with a query string When downloading in fastdl mode Then stores the payload', async () => {
            const { sut, outputDir } = makeSut();
            const compressed = bz2Bytes({ content: 'query-string-map' });
            server.use(
                http.get(/fastdl\.passtime\.tf\/maps\/pass_query\.bsp\.bz2/, () => new HttpResponse(compressed, { status: 200 }))
            );

            await sut.downloadMap({
                mapEntry: { name: 'pass_query', url: 'https://fastdl.passtime.tf/maps/pass_query.bsp.bz2?token=abc' },
                outputDir,
                fastdlMode: true,
            });

            expect(readFileSync(join(outputDir, 'pass_query.bsp.bz2'))).toEqual(compressed);
        });

        it('Given an existing target When downloading in fastdl mode Then overwrites it with the new payload', async () => {
            const { sut, outputDir } = makeSut();
            const compressed = bz2Bytes({ content: 'fresh-content' });
            const mapUrl = 'https://fastdl.passtime.tf/maps/pass_overwrite.bsp.bz2';
            writeFileSync(join(outputDir, 'pass_overwrite.bsp.bz2'), 'stale-content');
            server.use(http.get(mapUrl, () => new HttpResponse(compressed, { status: 200 })));

            await sut.downloadMap({ mapEntry: { name: 'pass_overwrite', url: mapUrl }, outputDir, fastdlMode: true });

            expect(readFileSync(join(outputDir, 'pass_overwrite.bsp.bz2'))).toEqual(compressed);
        });

        it.each([
            {
                name: 'unsupported path extension',
                url: 'https://fastdl.passtime.tf/maps/pass_uncompressed.zip',
                expectedMessage: 'FastDL mode requires a .bz2 or .bsp URL for pass_uncompressed',
            },
            {
                name: 'non-https URL',
                url: 'http://fastdl.passtime.tf/maps/pass_uncompressed.bsp.bz2',
                expectedMessage: 'Map URL must use https for pass_uncompressed',
            },
            {
                name: 'disallowed host',
                url: 'https://evil.example/pass_uncompressed.bsp.bz2',
                expectedMessage: 'FastDL map URL host is not allowed for pass_uncompressed: evil.example',
            },
            {
                name: 'malformed URL',
                url: 'not-a-url',
                expectedMessage: 'Invalid URL for pass_uncompressed',
            },
        ])('Given $name When downloading in fastdl mode Then rejects before any write', async ({ url, expectedMessage }) => {
            const { sut, outputDir } = makeSut();

            await expect(
                sut.downloadMap({
                    mapEntry: { name: 'pass_uncompressed', url },
                    outputDir,
                    fastdlMode: true,
                })
            ).rejects.toThrow(expectedMessage);

            expect(existsSync(join(outputDir, 'pass_uncompressed.bsp.bz2'))).toBe(false);
        });

        it('Given a path traversal map name When downloading in fastdl mode Then rejects without writing outside the output directory', async () => {
            const { sut, rootDir } = makeSut();
            const outputDir = join(rootDir, 'nested', 'maps');

            await expect(
                sut.downloadMap({
                    mapEntry: { name: '../escape', url: 'https://fastdl.passtime.tf/maps/escape.bsp.bz2' },
                    outputDir,
                    fastdlMode: true,
                })
            ).rejects.toThrow('Invalid map name: "../escape"');

            expect(existsSync(join(rootDir, 'nested', 'escape.bsp.bz2'))).toBe(false);
        });

        it('Given an HTTP error When downloading in fastdl mode Then rejects and leaves no target or temp file', async () => {
            const { sut, outputDir } = makeSut();
            const mapUrl = 'https://fastdl.passtime.tf/maps/pass_missing.bsp.bz2';
            server.use(http.get(mapUrl, () => new HttpResponse(null, { status: 404 })));

            await expect(
                sut.downloadMap({ mapEntry: { name: 'pass_missing', url: mapUrl }, outputDir, fastdlMode: true })
            ).rejects.toThrow('Failed to download pass_missing from all configured sources: HTTP 404');

            expect(existsSync(join(outputDir, 'pass_missing.bsp.bz2'))).toBe(false);
            expect(existsSync(join(outputDir, 'pass_missing.bsp.bz2.tmp'))).toBe(false);
        });

        it.each([
            { name: 'HTML payload', payload: Buffer.from('<html>error</html>') },
            { name: 'truncated header', payload: Buffer.from('BZh') },
            { name: 'wrong stream header', payload: Buffer.from('BZh9<html>') },
            { name: 'invalid block size', payload: Buffer.from('BZh0\x31\x41\x59\x26\x53\x59') },
        ])('Given a $name When downloading in fastdl mode Then rejects and leaves no target or temp file', async ({ payload }) => {
            const { sut, outputDir } = makeSut();
            const mapUrl = 'https://fastdl.passtime.tf/maps/pass_html.bsp.bz2';
            server.use(http.get(mapUrl, () => new HttpResponse(payload, { status: 200 })));

            await expect(
                sut.downloadMap({ mapEntry: { name: 'pass_html', url: mapUrl }, outputDir, fastdlMode: true })
            ).rejects.toThrow('Invalid bzip2 payload for pass_html');

            expect(existsSync(join(outputDir, 'pass_html.bsp.bz2'))).toBe(false);
            expect(existsSync(join(outputDir, 'pass_html.bsp.bz2.tmp'))).toBe(false);
        });

        it('Given a payload exceeding the size limit When downloading in fastdl mode Then rejects and leaves no target or temp file', async () => {
            const { sut, outputDir } = makeSut();
            const compressed = bz2Bytes({ content: 'oversized-map-content' });
            const mapUrl = 'https://fastdl.passtime.tf/maps/pass_oversized.bsp.bz2';
            server.use(http.get(mapUrl, () => new HttpResponse(compressed, { status: 200 })));

            await expect(
                sut.downloadMap({
                    mapEntry: { name: 'pass_oversized', url: mapUrl },
                    outputDir,
                    fastdlMode: true,
                    maxBytes: 10,
                })
            ).rejects.toThrow('exceeds maximum allowed size of 10 bytes');

            expect(existsSync(join(outputDir, 'pass_oversized.bsp.bz2'))).toBe(false);
            expect(existsSync(join(outputDir, 'pass_oversized.bsp.bz2.tmp'))).toBe(false);
        });

        it('Given an HTTP 500 response When downloading in fastdl mode Then rejects and leaves no target or temp file', async () => {
            const { sut, outputDir } = makeSut();
            const mapUrl = 'https://fastdl.passtime.tf/maps/pass_server_error.bsp.bz2';
            server.use(http.get(mapUrl, () => new HttpResponse(null, { status: 500 })));

            await expect(
                sut.downloadMap({ mapEntry: { name: 'pass_server_error', url: mapUrl }, outputDir, fastdlMode: true })
            ).rejects.toThrow('Failed to download pass_server_error from all configured sources: HTTP 500');

            expect(existsSync(join(outputDir, 'pass_server_error.bsp.bz2'))).toBe(false);
            expect(existsSync(join(outputDir, 'pass_server_error.bsp.bz2.tmp'))).toBe(false);
        });

        it('Given a response stream error mid-download When downloading in fastdl mode Then rejects and leaves no target or temp file', async () => {
            const { sut, outputDir } = makeSut();
            const mapUrl = 'https://fastdl.passtime.tf/maps/pass_aborted.bsp.bz2';
            const fakeResponse = new PassThrough() as PassThrough & { statusCode: number; headers: Record<string, string> };
            fakeResponse.statusCode = 200;
            fakeResponse.headers = {};
            const fakeRequest = new EventEmitter() as EventEmitter & { destroy: () => void };
            fakeRequest.destroy = () => undefined;
            const getSpy = vi.spyOn(https, 'get').mockImplementation(((url: string, callback: (response: unknown) => void) => {
                process.nextTick(() => {
                    callback(fakeResponse);
                    process.nextTick(() => {
                        fakeResponse.write(Buffer.from('BZh9'));
                        fakeResponse.destroy(new Error('connection reset'));
                    });
                });
                return fakeRequest;
            }) as unknown as typeof https.get);
            onTestFinished(() => getSpy.mockRestore());

            await expect(
                sut.downloadMap({ mapEntry: { name: 'pass_aborted', url: mapUrl }, outputDir, fastdlMode: true })
            ).rejects.toThrow('Failed to download pass_aborted from all configured sources');

            expect(existsSync(join(outputDir, 'pass_aborted.bsp.bz2'))).toBe(false);
            expect(existsSync(join(outputDir, 'pass_aborted.bsp.bz2.tmp'))).toBe(false);
        });
    });

    describe('downloadAllMaps', () => {
        it('Given multiple fastdl entries and a missing output directory When downloading all Then creates the directory and stores every file', async () => {
            const { sut, rootDir } = makeSut();
            const outputDir = join(rootDir, 'fastdl', 'maps');
            const firstCompressed = bz2Bytes({ content: 'first-map' });
            const secondCompressed = bz2Bytes({ content: 'second-map' });
            server.use(
                http.get('https://fastdl.passtime.tf/maps/pass_first.bsp.bz2', () => new HttpResponse(firstCompressed, { status: 200 })),
                http.get('https://fastdl.passtime.tf/maps/pass_second.bsp.bz2', () => new HttpResponse(secondCompressed, { status: 200 }))
            );

            await sut.downloadAllMaps({
                maps: [
                    { name: 'pass_first', url: 'https://fastdl.passtime.tf/maps/pass_first.bsp.bz2' },
                    { name: 'pass_second', url: 'https://fastdl.passtime.tf/maps/pass_second.bsp.bz2' },
                ],
                outputDir,
                fastdlMode: true,
            });

            expect(readFileSync(join(outputDir, 'pass_first.bsp.bz2'))).toEqual(firstCompressed);
            expect(readFileSync(join(outputDir, 'pass_second.bsp.bz2'))).toEqual(secondCompressed);
        });
    });
});
