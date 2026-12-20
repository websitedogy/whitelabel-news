import {
  PAGE_BUILDER_WIDGET_REGISTRY,
  PAGE_BUILDER_WIDGET_TYPES,
} from '../homepage-layout/homepage-layout.config.js';

describe('PAGE_BUILDER_WIDGET_REGISTRY', () => {
  it('contains metadata for every supported widget type', () => {
    for (const type of PAGE_BUILDER_WIDGET_TYPES) {
      const entry = PAGE_BUILDER_WIDGET_REGISTRY[type];
      expect(entry.identifier).toBe(type);
      expect(entry.displayName.length).toBeGreaterThan(0);
      expect(entry.category.length).toBeGreaterThan(0);
      expect(entry.version).toBeGreaterThan(0);
      expect(entry.compatibleVersions).toContain(entry.version);
      expect(entry.configurationSchema).toBeDefined();
      expect(entry.defaultSettings).toBeDefined();
    }
  });

  it('provides compatible current and default versions', () => {
    for (const entry of Object.values(PAGE_BUILDER_WIDGET_REGISTRY)) {
      expect(entry.compatibleVersions).toContain(1);
      expect(entry.defaultSettings).toEqual(
        expect.any(Object),
      );
    }
  });
});
