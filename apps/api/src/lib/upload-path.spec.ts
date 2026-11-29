import { UploadTier } from '../common/enums/assets.js';
import { uploadFileNames, uploadScope } from './upload-path.js';

const target = (tier: UploadTier, fileName: string) => ({
    modelCode: 'gt',
    version: '2027.01.3',
    tier,
    fileName,
});

describe('uploadScope (S-16, I-03)', () => {
    it.each([
        [UploadTier.desktop, 'gt-desktop.glb', ['model/gltf-binary']],
        [UploadTier.mobile, 'gt-mobile.glb', ['model/gltf-binary']],
        [UploadTier.poster, 'gt-poster.mp4', ['video/mp4']],
        [UploadTier.poster, 'gt-poster.webp', ['image/webp']],
        [
            UploadTier.environment,
            'gt-environment.hdr',
            ['image/vnd.radiance', 'application/octet-stream'],
        ],
    ])('%s %s → <model>/<version>/<file>, %j', (tier, fileName, types) => {
        expect(uploadScope(target(tier, fileName))).toEqual({
            pathname: `gt/2027.01.3/${fileName}`,
            allowedContentTypes: types,
        });
    });

    it.each([
        [UploadTier.desktop, 'gt-mobile.glb'],
        [UploadTier.desktop, 'rs-desktop.glb'],
        [UploadTier.desktop, 'gt-desktop.GLB'],
        [UploadTier.poster, 'gt-poster.png'],
        [UploadTier.environment, 'gt-environment.exr'],
        [UploadTier.desktop, '../gt-desktop.glb'],
        [UploadTier.desktop, 'x/gt-desktop.glb'],
    ])('refuses %s %s', (tier, fileName) => {
        expect(uploadScope(target(tier, fileName))).toBeUndefined();
    });

    it('lists the names a tier accepts, for the error message', () => {
        expect(uploadFileNames('gt', UploadTier.poster)).toEqual([
            'gt-poster.mp4',
            'gt-poster.webp',
        ]);
    });
});
