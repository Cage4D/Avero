import { UploadTier } from '../common/enums/assets.js';
import { blobPublicHost, blobStoreIdOf, issuedScopeOf } from './asset-url.js';

const HOST = blobPublicHost('AbC123');
const BASE = `https://${HOST}/gt/2027.01.3`;
const GT = { modelCode: 'gt', version: '2027.01.3' };

describe('blob store host', () => {
    it('reads the store id from a read-write token', () => {
        expect(blobStoreIdOf('vercel_blob_rw_AbC123_secretPart')).toBe(
            'AbC123',
        );
        expect(blobStoreIdOf('not-a-token')).toBeUndefined();
        expect(blobStoreIdOf('vercel_blob_rw_')).toBeUndefined();
    });

    it('builds the lower-case public host', () => {
        expect(HOST).toBe('abc123.public.blob.vercel-storage.com');
    });
});

describe('issuedScopeOf (Q-SE-13)', () => {
    it.each([
        [UploadTier.desktop, `${BASE}/gt-desktop.glb`, ['model/gltf-binary']],
        [UploadTier.mobile, `${BASE}/gt-mobile.glb`, ['model/gltf-binary']],
        [UploadTier.poster, `${BASE}/gt-poster.webp`, ['image/webp']],
        [
            UploadTier.environment,
            `${BASE}/gt-environment.hdr`,
            ['image/vnd.radiance', 'application/octet-stream'],
        ],
    ])('accepts the issued %s URL', (tier, url, types) => {
        expect(issuedScopeOf(url, HOST, { ...GT, tier })).toEqual({
            pathname: url.slice(`https://${HOST}/`.length),
            allowedContentTypes: types,
        });
    });

    it.each([
        ['another host', 'https://evil.example/gt/2027.01.3/gt-desktop.glb'],
        ['plain http', `http://${HOST}/gt/2027.01.3/gt-desktop.glb`],
        ['a port', `https://${HOST}:8443/gt/2027.01.3/gt-desktop.glb`],
        ['credentials', `https://u:p@${HOST}/gt/2027.01.3/gt-desktop.glb`],
        ['a query', `${BASE}/gt-desktop.glb?x=1`],
        ['an empty query', `${BASE}/gt-desktop.glb?`],
        ['a fragment', `${BASE}/gt-desktop.glb#x`],
        ['another version', `https://${HOST}/gt/2027.01.2/gt-desktop.glb`],
        ['another model', `https://${HOST}/rs/2027.01.3/rs-desktop.glb`],
        ['another tier file', `${BASE}/gt-mobile.glb`],
        ['a deeper path', `${BASE}/x/gt-desktop.glb`],
        ['dot segments', `https://${HOST}/gt/x/../2027.01.3/gt-desktop.glb`],
        ['encoding', `${BASE}/gt%2Ddesktop.glb`],
        ['a shared env path', `https://${HOST}/env/studio-2k.hdr`],
        ['not a URL', 'gt/2027.01.3/gt-desktop.glb'],
    ])('refuses %s', (_, url) => {
        expect(
            issuedScopeOf(url, HOST, { ...GT, tier: UploadTier.desktop }),
        ).toBeUndefined();
    });
});
