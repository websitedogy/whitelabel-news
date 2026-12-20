export interface PermissionCatalogEntry {
  key: string;
  module: string;
  label: string;
  description: string;
}

export interface RoleTemplateDefinition {
  slug: string;
  name: string;
  description: string;
  isCustomRole: boolean;
  permissions: readonly string[];
}

export const TENANT_PERMISSION_CATALOG: readonly PermissionCatalogEntry[] = [
  // ARTICLE MANAGEMENT
  {
    key: 'articles.view',
    module: 'ARTICLE MANAGEMENT',
    label: 'View Articles',
    description: 'Read articles and drafts inside the tenant newsroom.',
  },
  {
    key: 'articles.create',
    module: 'ARTICLE MANAGEMENT',
    label: 'Create Articles',
    description: 'Draft new articles within the tenant portal.',
  },
  {
    key: 'articles.edit_own',
    module: 'ARTICLE MANAGEMENT',
    label: 'Edit Own Articles',
    description: 'Modify articles authored by the editor.',
  },
  {
    key: 'articles.edit_all',
    module: 'ARTICLE MANAGEMENT',
    label: 'Edit All Articles',
    description: 'Modify any article inside the tenant portal.',
  },
  {
    key: 'articles.delete_own',
    module: 'ARTICLE MANAGEMENT',
    label: 'Delete Own Articles',
    description: 'Delete articles authored by the editor.',
  },
  {
    key: 'articles.delete_all',
    module: 'ARTICLE MANAGEMENT',
    label: 'Delete All Articles',
    description: 'Delete any article inside the tenant portal.',
  },

  // ARTICLE REVIEW
  {
    key: 'articles.review',
    module: 'ARTICLE REVIEW',
    label: 'Review Articles',
    description: 'Inspect submitted drafts for editorial quality.',
  },
  {
    key: 'articles.approve',
    module: 'ARTICLE REVIEW',
    label: 'Approve Articles',
    description: 'Mark reviewed articles as approved for publication.',
  },
  {
    key: 'articles.reject',
    module: 'ARTICLE REVIEW',
    label: 'Reject Articles',
    description: 'Return articles to writers with editorial feedback.',
  },

  // PUBLISHING
  {
    key: 'articles.publish',
    module: 'PUBLISHING',
    label: 'Publish Articles',
    description: 'Publish approved articles live to the newsroom.',
  },
  {
    key: 'articles.schedule',
    module: 'PUBLISHING',
    label: 'Schedule Articles',
    description: 'Schedule articles for future publication.',
  },
  {
    key: 'articles.unpublish',
    module: 'PUBLISHING',
    label: 'Unpublish Articles',
    description: 'Take live articles offline.',
  },

  // CATEGORY MANAGEMENT
  {
    key: 'categories.view',
    module: 'CATEGORY MANAGEMENT',
    label: 'View Categories',
    description: 'View tenant news sections and categories.',
  },
  {
    key: 'categories.create',
    module: 'CATEGORY MANAGEMENT',
    label: 'Create Categories',
    description: 'Create new editorial categories.',
  },
  {
    key: 'categories.edit',
    module: 'CATEGORY MANAGEMENT',
    label: 'Edit Categories',
    description: 'Update category names, slugs, and metadata.',
  },
  {
    key: 'categories.delete',
    module: 'CATEGORY MANAGEMENT',
    label: 'Delete Categories',
    description: 'Remove unused categories.',
  },

  // MEDIA MANAGEMENT
  {
    key: 'media.view',
    module: 'MEDIA MANAGEMENT',
    label: 'View Media Library',
    description: 'Browse uploaded tenant images and media assets.',
  },
  {
    key: 'media.upload',
    module: 'MEDIA MANAGEMENT',
    label: 'Upload Media',
    description: 'Upload images and assets to tenant R2 storage.',
  },
  {
    key: 'media.edit',
    module: 'MEDIA MANAGEMENT',
    label: 'Edit Media Metadata',
    description: 'Edit alt text, captions, and asset metadata.',
  },
  {
    key: 'media.delete',
    module: 'MEDIA MANAGEMENT',
    label: 'Delete Media',
    description: 'Remove media assets from the tenant library.',
  },

  // SEO MANAGEMENT
  {
    key: 'seo.view',
    module: 'SEO MANAGEMENT',
    label: 'View SEO Settings',
    description: 'View canonical, sitemap, and article SEO metadata.',
  },
  {
    key: 'seo.edit',
    module: 'SEO MANAGEMENT',
    label: 'Edit SEO Settings',
    description: 'Modify SEO meta tags and OpenGraph settings.',
  },

  // REPORTS
  {
    key: 'reports.view',
    module: 'REPORTS',
    label: 'View Reports',
    description: 'Access tenant editorial and traffic reports.',
  },
  {
    key: 'reports.export',
    module: 'REPORTS',
    label: 'Export Reports',
    description: 'Export editorial analytics and audit summaries.',
  },

  // EDITOR PROFILE
  {
    key: 'profile.view',
    module: 'EDITOR PROFILE',
    label: 'View Profile',
    description: 'View own editor profile details.',
  },
  {
    key: 'profile.edit',
    module: 'EDITOR PROFILE',
    label: 'Edit Profile',
    description: 'Update own editor display details.',
  },

  // USER MANAGEMENT
  {
    key: 'editors.view',
    module: 'USER MANAGEMENT',
    label: 'View Editors',
    description: 'View fellow editors in the tenant directory (read-only).',
  },
] as const;

export const ALLOWED_TENANT_PERMISSION_KEYS = new Set<string>(
  TENANT_PERMISSION_CATALOG.map((item) => item.key),
);

export const SYSTEM_ROLE_TEMPLATES: readonly RoleTemplateDefinition[] = [
  {
    slug: 'content-writer',
    name: 'Content Writer',
    description: 'Drafts articles and uploads supporting media for review.',
    isCustomRole: false,
    permissions: [
      'articles.view',
      'articles.create',
      'articles.edit_own',
      'articles.delete_own',
      'categories.view',
      'media.view',
      'media.upload',
      'profile.view',
      'profile.edit',
    ],
  },
  {
    slug: 'content-editor',
    name: 'Content Editor',
    description: 'Reviews and edits tenant drafts, media, and SEO metadata.',
    isCustomRole: false,
    permissions: [
      'articles.view',
      'articles.create',
      'articles.edit_own',
      'articles.edit_all',
      'articles.review',
      'categories.view',
      'media.view',
      'media.upload',
      'media.edit',
      'seo.view',
      'seo.edit',
      'profile.view',
      'profile.edit',
    ],
  },
  {
    slug: 'senior-editor',
    name: 'Senior Editor',
    description: 'Full editorial review, approval, rejection, and category editing.',
    isCustomRole: false,
    permissions: [
      'articles.view',
      'articles.create',
      'articles.edit_own',
      'articles.edit_all',
      'articles.delete_own',
      'articles.delete_all',
      'articles.review',
      'articles.approve',
      'articles.reject',
      'categories.view',
      'categories.create',
      'categories.edit',
      'media.view',
      'media.upload',
      'media.edit',
      'media.delete',
      'seo.view',
      'seo.edit',
      'reports.view',
      'profile.view',
      'profile.edit',
      'editors.view',
    ],
  },
  {
    slug: 'publishing-editor',
    name: 'Publishing Editor',
    description: 'End-to-end newsroom editorial control including live publishing.',
    isCustomRole: false,
    permissions: TENANT_PERMISSION_CATALOG.map((entry) => entry.key),
  },
  {
    slug: 'custom-role',
    name: 'Custom Role',
    description: 'Tailored permission set selected manually by Tenant Admin.',
    isCustomRole: true,
    permissions: ['profile.view'],
  },
] as const;

export function normalizeAndValidatePermissionKeys(keys: readonly string[]): {
  valid: string[];
  invalid: string[];
} {
  const unique = Array.from(
    new Set(keys.map((key) => key.trim()).filter(Boolean)),
  );
  const valid: string[] = [];
  const invalid: string[] = [];

  for (const key of unique) {
    if (ALLOWED_TENANT_PERMISSION_KEYS.has(key)) {
      valid.push(key);
    } else {
      invalid.push(key);
    }
  }

  return { valid, invalid };
}
