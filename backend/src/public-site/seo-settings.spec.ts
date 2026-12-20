import { BadRequestException } from '@nestjs/common';
import {
  normalizeTenantSeoSettings,
  validateTenantSeoSettingsPatch,
} from './seo-settings.js';

describe('tenant SEO settings', () => {
  it('keeps only safe, supported metadata values', () => {
    expect(
      normalizeTenantSeoSettings({
        title: '  Daily News  ',
        socialImageUrl: 'javascript:alert(1)',
        robots: 'index,follow',
        customScript: '<script>alert(1)</script>',
      }),
    ).toMatchObject({
      title: 'Daily News',
      socialImageUrl: '',
      robots: 'index,follow',
      sitemapEnabled: true,
    });
  });

  it('rejects unknown fields and incomplete Google News settings', () => {
    expect(() =>
      validateTenantSeoSettingsPatch({ customScript: 'alert(1)' }),
    ).toThrow(BadRequestException);
    expect(() =>
      validateTenantSeoSettingsPatch({
        newsSitemapEnabled: true,
        newsPublicationName: '',
      }),
    ).toThrow(BadRequestException);
  });

  it('requires HTTPS for social preview images', () => {
    expect(() =>
      validateTenantSeoSettingsPatch({
        socialImageUrl: 'http://example.com/image.png',
      }),
    ).toThrow(BadRequestException);
  });
});
