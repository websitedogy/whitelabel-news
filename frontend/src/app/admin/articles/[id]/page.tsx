import { ArticleEditor } from "@/components/admin/article-editor";

export default async function EditTenantArticlePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ArticleEditor articleId={id} />;
}
