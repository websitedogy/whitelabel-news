import { BadRequestException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import {
  getEffectiveAdPlacements,
  sanitizeTenantAds,
} from './ad-config.js';

describe('sanitizeTenantAds', () => {
  it('normalizes legacy article placement and defaults device targeting', () => {
    expect(
      sanitizeTenantAds(
        [
          {
            id: 'legacy-ad',
            name: 'Sidebar promotion',
            placement: 'article',
            imageUrl: 'https://cdn.example.com/ad.png',
            linkUrl: 'https://advertiser.example.com',
          },
        ],
        ['in-article'],
      ),
    ).toEqual([
      {
        id: 'legacy-ad',
        name: 'Sidebar promotion',
        placement: 'in-article',
        imageUrl: 'https://cdn.example.com/ad.png',
        linkUrl: 'https://advertiser.example.com/',
        altText: '',
        enabled: true,
        deviceTarget: 'all',
      },
    ]);
  });

  it('rejects placements outside the plan and unsafe resource URLs', () => {
    const slot = {
      id: 'ad-1',
      name: 'Promotion',
      placement: 'sidebar',
      imageUrl: 'javascript:alert(1)',
      linkUrl: '',
    };
    expect(() => sanitizeTenantAds([slot], [])).toThrow(BadRequestException);
    expect(() => sanitizeTenantAds([slot], ['sidebar'])).toThrow(
      BadRequestException,
    );
  });

  it('filters unentitled or disabled ads from public output', () => {
    const ads = sanitizeTenantAds(
      [
        {
          id: 'allowed-ad',
          name: 'Allowed',
          placement: 'header',
          imageUrl: 'https://cdn.example.com/ad.png',
        },
        {
          id: 'unentitled-ad',
          name: 'Unentitled',
          placement: 'sidebar',
          imageUrl: 'https://cdn.example.com/ad.png',
        },
        {
          id: 'disabled-ad',
          name: 'Disabled',
          placement: 'header',
          imageUrl: 'https://cdn.example.com/ad.png',
          enabled: false,
        },
      ],
      ['header'],
      true,
    );
    expect(ads.map((ad) => ad.id)).toEqual(['allowed-ad']);
  });

  it('uses the intersection of plan and tenant placement allowances', async () => {
    const tx = {
      query: vi.fn().mockResolvedValue({
        rows: [
          {
            planPlacements: ['header', 'sidebar', 'footer'],
            tenantPlacements: ['header', 'footer'],
          },
        ],
      }),
    } as unknown as PoolClient;

    await expect(getEffectiveAdPlacements(tx, 'tenant-1')).resolves.toEqual([
      'header',
      'footer',
    ]);
  });
});
