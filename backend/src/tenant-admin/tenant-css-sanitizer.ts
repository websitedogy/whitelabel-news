import { BadRequestException } from '@nestjs/common';
import postcss, { type Declaration, type Rule } from 'postcss';

const ALLOWED_PROPERTIES = new Set([
  'align-items',
  'align-self',
  'background',
  'background-color',
  'border',
  'border-bottom',
  'border-color',
  'border-left',
  'border-radius',
  'border-right',
  'border-style',
  'border-top',
  'border-width',
  'box-shadow',
  'color',
  'display',
  'flex',
  'flex-basis',
  'flex-direction',
  'flex-wrap',
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'gap',
  'grid-template-columns',
  'height',
  'justify-content',
  'line-height',
  'margin',
  'margin-bottom',
  'margin-left',
  'margin-right',
  'margin-top',
  'max-height',
  'max-width',
  'min-height',
  'min-width',
  'object-fit',
  'opacity',
  'overflow',
  'padding',
  'padding-bottom',
  'padding-left',
  'padding-right',
  'padding-top',
  'text-align',
  'text-decoration',
  'text-transform',
  'width',
]);

const FORBIDDEN_VALUE_TOKENS = [
  '@',
  '\\',
  'url',
  'expression',
  'javascript:',
  'behavior:',
  '-moz-binding',
  'var(',
  'env(',
  'image-set',
  'src(',
  'attr(',
  'calc(',
  'content:',
];

function rejectCss(message: string): never {
  throw new BadRequestException(`Invalid tenant custom CSS: ${message}`);
}

function validateSelector(selector: string): void {
  const selectors = selector.split(',').map((item) => item.trim());
  for (const candidate of selectors) {
    if (
      candidate.length > 200 ||
      !(
        candidate === '.tenant-canvas' ||
        candidate.startsWith('.tenant-canvas ') ||
        candidate === '.tenant-widget' ||
        candidate.startsWith('.tenant-widget ')
      )
    ) {
      rejectCss('selectors must be scoped to .tenant-canvas or .tenant-widget');
    }
    if (
      candidate.includes('#') ||
      candidate.includes('*') ||
      candidate.includes(':') ||
      candidate.includes('[') ||
      candidate.includes(']') ||
      candidate.includes('>') ||
      candidate.includes('+') ||
      candidate.includes('~') ||
      candidate.includes('@') ||
      candidate.includes('\\')
    ) {
      rejectCss('selectors cannot target global, pseudo, attribute, or combinator elements');
    }
    const tokens = candidate.split(/\s+/).filter(Boolean);
    if (!tokens.some((token) =>
      token === '.tenant-canvas' ||
      token.startsWith('.tenant-canvas') ||
      token === '.tenant-widget' ||
      token.startsWith('.tenant-widget'),
    )) {
      rejectCss('selectors must include a tenant canvas or widget scope');
    }
    const allowedDescendantTags = new Set([
      'div',
      'section',
      'article',
      'aside',
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'p',
      'span',
      'strong',
      'em',
      'a',
      'img',
      'ol',
      'ul',
      'li',
      'button',
    ]);
    for (const token of tokens) {
      if (
        !token.startsWith('.') &&
        !allowedDescendantTags.has(token.toLowerCase())
      ) {
        rejectCss(`selector element "${token}" is not allowed`);
      }
    }
  }
}

function validateDeclaration(declaration: Declaration): void {
  const property = declaration.prop.toLowerCase();
  if (!ALLOWED_PROPERTIES.has(property)) {
    rejectCss(`property "${property}" is not allowed`);
  }
  const value = declaration.value.trim().toLowerCase();
  if (!value || value.length > 500) {
    rejectCss('declaration values must be non-empty and no longer than 500 characters');
  }
  if (
    /[<>{};]/.test(value) ||
    !/^[a-z0-9\s,./%#()_"'-]+$/i.test(value)
  ) {
    rejectCss(`value "${declaration.value}" is not allowed`);
  }
  if (FORBIDDEN_VALUE_TOKENS.some((token) => value.includes(token))) {
    rejectCss(`value "${declaration.value}" contains a forbidden function or resource`);
  }
}

export function sanitizeTenantCss(css: string | undefined): string {
  if (!css) return '';
  if (css.length > 10000) {
    rejectCss('custom CSS exceeds 10,000 characters');
  }
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(css)) {
    rejectCss('custom CSS contains control characters');
  }

  let root;
  try {
    root = postcss.parse(css, { from: undefined });
  } catch (error) {
    rejectCss(error instanceof Error ? error.message : 'CSS could not be parsed');
  }

  root.each((node) => {
    if (node.type !== 'rule') {
      rejectCss('only CSS style rules are allowed');
    }
  });

  root.walkRules((rule: Rule) => {
    validateSelector(rule.selector);
    rule.walkDecls((declaration: Declaration) => {
      validateDeclaration(declaration);
    });
  });

  root.walkAtRules(() => rejectCss('at-rules are not allowed'));
  return root.toString();
}
