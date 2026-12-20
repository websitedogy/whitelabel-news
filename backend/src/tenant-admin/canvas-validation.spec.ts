import { BadRequestException } from '@nestjs/common';
import type { PageBuilderCanvasConfig } from '../homepage-layout/homepage-layout.config.js';
import { validateAndSanitizeCanvas } from './canvas-validation.js';

describe('validateAndSanitizeCanvas', () => {
  it('accepts a valid 100-percent canvas', () => {
    const canvas: PageBuilderCanvasConfig = {
      customCss: '',
      rows: [
        {
          id: 'row-1',
          gap: 16,
          background: '#ffffff',
          columns: [
            { id: 'col-1', width: 70, widgets: [] },
            { id: 'col-2', width: 30, widgets: [] },
          ],
        },
      ],
    };
    expect(validateAndSanitizeCanvas(canvas).rows).toHaveLength(1);
  });

  it('rejects column widths that do not total exactly 100', () => {
    const canvas: PageBuilderCanvasConfig = {
      rows: [
        {
          id: 'row-1',
          columns: [
            { id: 'col-1', width: 50, widgets: [] },
            { id: 'col-2', width: 40, widgets: [] },
          ],
        },
      ],
    };
    expect(() => validateAndSanitizeCanvas(canvas)).toThrow(BadRequestException);
  });

  it('rejects duplicate and excessive IDs and structures', () => {
    expect(() =>
      validateAndSanitizeCanvas({
        rows: [
          {
            id: 'duplicate-row',
            columns: [
              { id: 'duplicate-column', width: 100, widgets: [
                { id: 'duplicate-widget', type: 'latest-stories', settings: {} },
                { id: 'duplicate-widget', type: 'latest-stories', settings: {} },
              ] },
            ],
          },
          {
            id: 'duplicate-row',
            columns: [
              { id: 'col-2', width: 100, widgets: [] },
            ],
          },
        ],
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects empty rows and excessive rows or columns', () => {
    expect(() =>
      validateAndSanitizeCanvas({
        rows: [{ id: 'row-1', columns: [] }],
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      validateAndSanitizeCanvas({
        rows: Array.from({ length: 51 }, (_, index) => ({
          id: `row-${index}`,
          columns: [{ id: `col-${index}`, width: 100, widgets: [] }],
        })),
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects unsafe row backgrounds and widget settings', () => {
    expect(() =>
      validateAndSanitizeCanvas({
        rows: [
          {
            id: 'row-1',
            background: 'url(https://example.com/a.png)',
            columns: [{ id: 'col-1', width: 100, widgets: [] }],
          },
        ],
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      validateAndSanitizeCanvas({
        rows: [
          {
            id: 'row-1',
            columns: [
              {
                id: 'col-1',
                width: 100,
                widgets: [
                  {
                    id: 'social-1',
                    type: 'social-links',
                    settings: {
                      socialLinks: [
                        { label: 'Unknown', url: 'https://example.com' },
                      ],
                    },
                  },
                ],
              },
            ],
          },
        ],
      }),
    ).toThrow(BadRequestException);
  });
});
