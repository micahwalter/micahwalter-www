const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { toPublicPhoto } = require('./photo-dto');

describe('toPublicPhoto location', () => {
  it('rounds stored coordinates that are too precise', () => {
    const dto = toPublicPhoto({ id: '1', publicLatitude: 12.346, publicLongitude: -45.679 });
    assert.equal(dto.publicLatitude, 12.35);
    assert.equal(dto.publicLongitude, -45.68);
  });

  it('never includes the private coordinates', () => {
    const dto = toPublicPhoto({ id: '1', latitude: 12.345678, longitude: -45.678901 });
    assert.ok(!('latitude' in dto) && !('longitude' in dto));
    assert.equal(dto.publicLatitude, null);
  });

  it('returns null when a coordinate is missing', () => {
    const dto = toPublicPhoto({ id: '1', publicLatitude: 12.35 });
    assert.equal(dto.publicLatitude, null);
    assert.equal(dto.publicLongitude, null);
  });
});
