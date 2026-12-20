import { BadRequestException } from '@nestjs/common';
import { sanitizeAddonConfig } from './addon-registry.js';

describe('sanitizeAddonConfig', () => {
  it('rejects arbitrary script settings instead of accepting tenant code', () => {
    expect(() =>
      sanitizeAddonConfig(
        'google-analytics',
        { measurementId: 'G-ABC123', script: '<script>alert(1)</script>' },
        true,
      ),
    ).toThrow(BadRequestException);
  });

  it('rejects non-HTTPS and off-domain social links', () => {
    expect(() =>
      sanitizeAddonConfig(
        'social-media',
        { facebookUrl: 'javascript:alert(1)' },
        false,
      ),
    ).toThrow(BadRequestException);
    expect(() =>
      sanitizeAddonConfig(
        'social-media',
        { facebookUrl: 'https://facebook.com.attacker.example/profile' },
        false,
      ),
    ).toThrow(BadRequestException);
  });
});
