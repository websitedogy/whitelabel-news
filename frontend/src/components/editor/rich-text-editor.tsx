"use client";

import dynamic from "next/dynamic";
import { cn } from "@/lib/utils";

const TinyMceEditor = dynamic(
  () => import("@tinymce/tinymce-react").then(({ Editor }) => Editor),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-[300px] items-center justify-center text-sm text-slate-500">
        Loading rich-text editor...
      </div>
    ),
  },
);

export interface RichTextEditorProps {
  content?: string;
  placeholder?: string;
  onChange?: (html: string) => void;
  className?: string;
}

export function RichTextEditor({
  content = "",
  placeholder = "Write your article...",
  onChange,
  className,
}: RichTextEditorProps) {
  return (
    <div className={cn("border border-[#c3c4c7] bg-white", className)}>
      <TinyMceEditor
        licenseKey="gpl"
        tinymceScriptSrc="/tinymce/tinymce.min.js"
        value={content}
        onEditorChange={(html) => onChange?.(html)}
        init={{
          height: 480,
          menubar: false,
          plugins: "lists link table code wordcount",
          toolbar:
            "undo redo | blocks | bold italic underline strikethrough | alignleft aligncenter alignright | bullist numlist blockquote | link table | removeformat | code",
          block_formats:
            "Paragraph=p; Heading 1=h1; Heading 2=h2; Heading 3=h3; Blockquote=blockquote",
          placeholder,
          branding: false,
          promotion: false,
          convert_urls: false,
          content_style:
            "body { font-family: Arial, sans-serif; font-size: 14px; line-height: 1.7; padding: 8px; } img { max-width: 100%; height: auto; }",
        }}
      />
    </div>
  );
}
