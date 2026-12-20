import { BadRequestException } from '@nestjs/common';
import { sanitizeTenantCss } from './tenant-css-sanitizer.js';

describe('sanitizeTenantCss', () => {
  it('allows tenant-scoped visual declarations', () => {
    expect(
      sanitizeTenantCss(
        '.tenant-canvas { padding: 16px; background-color: #ffffff; } .tenant-widget h2 { color: rgb(32, 36, 42); font-size: 18px; }',
      ),
    ).toContain('.tenant-canvas');
  });

  it('rejects global and sensitive selectors', () => {
    expect(() => sanitizeTenantCss('body { display: none; }')).toThrow(
      BadRequestException,
    );
    expect(() =>
      sanitizeTenantCss('.tenant-canvas body { padding: 0; }'),
    ).toThrow(BadRequestException);
  });

  it('rejects at-rules and external resources', () => {
    expect(() =>
      sanitizeTenantCss(
        '@import url(https://example.com/theme.css); .tenant-canvas { color: red; }',
      ),
    ).toThrow(BadRequestException);
    expect(() =>
      sanitizeTenantCss(
        '.tenant-widget { background-image: url(https://example.com/a.png); }',
      ),
    ).toThrow(BadRequestException);
  });

  it('rejects executable and escaped CSS inputs', () => {
    expect(() =>
      sanitizeTenantCss(
        '.tenant-widget { width: expression(alert(1)); }',
      ),
    ).toThrow(BadRequestException);
    expect(() =>
      sanitizeTenantCss(
        '.tenant-widget { background: u\\72l(javascript:alert(1)); }',
      ),
    ).toThrow(BadRequestException);
  });

  it('rejects disallowed properties and pseudo selectors', () => {
    expect(() =>
      sanitizeTenantCss('.tenant-widget { position: fixed; }'),
    ).toThrow(BadRequestException);
    expect(() =>
      sanitizeTenantCss('.tenant-widget:hover { color: red; }'),
    ).toThrow(BadRequestException);
  });
});
