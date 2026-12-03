import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('image and video generation keep content moderation', () => {
  for (const route of ['app/api/generate-image/route.ts', 'app/api/generate-video/route.ts', 'app/api/generate/route.ts', 'app/api/generate-grsai/route.ts']) {
    assert.match(read(route), /withContentModeration\(/, route);
  }
  assert.match(read('lib/routed-image-generation.ts'), /gateImageOutput\(/);
});

test('other image routes bypass content moderation', () => {
  for (const route of [
    'app/api/upscayl/generate/route.ts',
    'app/api/background-remover/generate/route.ts',
    'app/api/watermark-remover/generate/route.ts',
  ]) {
    assert.doesNotMatch(read(route), /withContentModeration/, route);
    assert.match(read(route), /return generateWithoutModeration\(req\)/, route);
  }
  for (const provider of ['lib/upscayl-provider.ts', 'lib/replicate-image-tool-provider.ts']) {
    assert.doesNotMatch(read(provider), /gateImageOutput/, provider);
  }
});
