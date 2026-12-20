import { BadRequestException } from '@nestjs/common';
import type {
  PageBuilderCanvasConfig,
  PageBuilderWidgetConfig,
} from '../homepage-layout/homepage-layout.config.js';
import { sanitizeWidgetSettings } from './widget-settings-sanitizer.js';
import { sanitizeTenantCss } from './tenant-css-sanitizer.js';
import { PAGE_BUILDER_WIDGET_REGISTRY } from '../homepage-layout/homepage-layout.config.js';

function reject(message: string): never {
  throw new BadRequestException(`Invalid page builder canvas: ${message}`);
}

function validateId(id: unknown, kind: string): asserts id is string {
  if (
    typeof id !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,100}$/.test(id)
  ) {
    reject(`${kind} ID must be 1–100 alphanumeric, underscore, or dash characters`);
  }
}

function validateBackground(background: unknown): string | null {
  if (background === undefined || background === null) return null;
  if (typeof background !== 'string') {
    reject('row background must be a CSS color or null');
  }
  const value = background.trim();
  if (!value) return null;
  if (value.length > 100) {
    reject('row background is too long');
  }
  if (
    !/^#[0-9a-fA-F]{3,8}$/.test(value) &&
    !/^rgba?\(\s*\d{1,3}(?:\s*,|\s+\d{1,3}){2,3}(?:\s*\/?\s*[\d.]+)?\s*\)$/i.test(value) &&
    !/^hsla?\(\s*\d{1,3}(?:\s*,|\s+\d{1,3}){2,3}(?:\s*\/?\s*[\d.]+)?\s*\)$/i.test(value) &&
    !/^transparent$|^currentcolor$|^(?:white|black|red|blue|green|yellow|orange|purple|gray|grey|pink|cyan|navy|silver|maroon|lime|olive|teal|aqua|fuchsia)$/i.test(value)
  ) {
    reject('row background contains a forbidden CSS value');
  }
  return value;
}

export function validateAndSanitizeCanvas(
  canvas: PageBuilderCanvasConfig,
): PageBuilderCanvasConfig {
  if (!canvas || typeof canvas !== 'object') {
    reject('canvas must be an object');
  }
  if (!Array.isArray(canvas.rows)) {
    reject('canvas.rows must be an array');
  }
  if (canvas.rows.length > 50) {
    reject('canvas cannot contain more than 50 rows');
  }

  const rowIds = new Set<string>();
  const columnIds = new Set<string>();
  const widgetIds = new Set<string>();

  const rows = canvas.rows.map((row) => {
    validateId(row.id, 'Row');
    if (rowIds.has(row.id)) reject(`duplicate row ID "${row.id}"`);
    rowIds.add(row.id);

    if (!Array.isArray(row.columns) || row.columns.length === 0) {
      reject(`row "${row.id}" must contain at least one column`);
    }
    if (row.columns.length > 6) {
      reject(`row "${row.id}" cannot contain more than 6 columns`);
    }

    let widthTotal = 0;
    const columns = row.columns.map((column) => {
      validateId(column.id, 'Column');
      if (columnIds.has(column.id)) reject(`duplicate column ID "${column.id}"`);
      columnIds.add(column.id);

      if (typeof column.width !== 'number' || !Number.isFinite(column.width)) {
        reject(`column "${column.id}" width must be a number`);
      }
      if (column.width < 10 || column.width > 100) {
        reject(`column "${column.id}" width must be between 10 and 100`);
      }
      widthTotal += column.width;

      if (!Array.isArray(column.widgets) || column.widgets.length > 20) {
        reject(`column "${column.id}" must contain at most 20 widgets`);
      }

      const widgets = column.widgets.map((widget) => {
        validateId(widget.id, 'Widget');
        if (widgetIds.has(widget.id)) reject(`duplicate widget ID "${widget.id}"`);
        widgetIds.add(widget.id);
        const entry = PAGE_BUILDER_WIDGET_REGISTRY[widget.type];
        if (!entry) reject(`unsupported widget type "${widget.type}"`);
        if (
          widget.version !== undefined &&
          !entry.compatibleVersions.includes(widget.version)
        ) {
          reject(`widget "${widget.id}" version is incompatible`);
        }
        return {
          ...sanitizeWidgetSettings(widget as PageBuilderWidgetConfig),
          version: entry.version,
        };
      });

      return {
        ...column,
        width: column.width,
        widgets,
      };
    });

    if (Math.abs(widthTotal - 100) > 0.001) {
      reject(`row "${row.id}" column widths must total exactly 100`);
    }

    if (row.gap !== undefined && (!Number.isInteger(row.gap) || row.gap < 0 || row.gap > 100)) {
      reject(`row "${row.id}" gap must be an integer between 0 and 100`);
    }

    return {
      ...row,
      gap: row.gap ?? 16,
      background: validateBackground(row.background),
      columns,
    };
  });

  return {
    rows,
    customCss: sanitizeTenantCss(canvas.customCss),
  };
}
