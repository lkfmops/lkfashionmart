"use client";
import {
  PRODUCT_DESCRIPTION_MAX_LENGTH,
  productDescriptionExtensions,
  type ProductDescriptionDocument,
} from "@lkfashionmart/contracts/product-description";
import { useEffect } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { CharacterCount } from "@tiptap/extensions";
import {
  Bold,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Redo2,
  Undo2,
  type LucideIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";

export type ProductDescriptionChange = {
  document: ProductDescriptionDocument | null;
  text: string;
};

/**
 * The product description editor, built on Tiptap as its React guide
 * describes: https://tiptap.dev/docs/editor/getting-started/install/nextjs.
 * It edits the same schema the API validates and the storefront renders.
 */
export function ProductDescriptionEditor({
  id,
  labelId,
  describedBy,
  invalid,
  value,
  onChange,
  onBlur,
}: {
  id: string;
  labelId: string;
  describedBy?: string;
  invalid?: boolean;
  value: ProductDescriptionDocument | null;
  onChange: (change: ProductDescriptionChange) => void;
  onBlur?: () => void;
}) {
  const editor = useEditor({
    extensions: [
      ...productDescriptionExtensions,
      CharacterCount.configure({ limit: PRODUCT_DESCRIPTION_MAX_LENGTH }),
    ],
    content: value,
    // Create the editor in the browser only, to avoid hydration mismatches.
    immediatelyRender: false,
    editorProps: {
      attributes: {
        id,
        role: "textbox",
        "aria-multiline": "true",
        "aria-labelledby": labelId,
        ...(describedBy ? { "aria-describedby": describedBy } : {}),
        ...(invalid ? { "aria-invalid": "true" } : {}),
        class:
          "min-h-32 px-3 py-2.5 text-base outline-none [&_h3]:mt-3 [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1 [&_ul]:list-disc [&_ul]:pl-5",
      },
    },
    onUpdate: ({ editor: current }) => {
      const document = current.isEmpty
        ? null
        : (current.getJSON() as ProductDescriptionDocument);
      onChange({ document, text: current.getText() });
    },
    onBlur: () => onBlur?.(),
  });

  // A form reset (for example after reloading the product) replaces the
  // content. The form stores a copy of what the editor emits, so compare by
  // content; replacing it on every edit would move the cursor.
  useEffect(() => {
    if (!editor) return;
    const current = editor.isEmpty ? null : editor.getJSON();
    if (JSON.stringify(current) === JSON.stringify(value)) return;
    editor.commands.setContent(value, { emitUpdate: false });
  }, [editor, value]);

  const state = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current
        ? {
            bold: current.isActive("bold"),
            italic: current.isActive("italic"),
            heading: current.isActive("heading", { level: 3 }),
            bulletList: current.isActive("bulletList"),
            orderedList: current.isActive("orderedList"),
            canUndo: current.can().undo(),
            canRedo: current.can().redo(),
            characters: current.storage.characterCount.characters(),
          }
        : null,
  });

  return (
    <div
      className="rounded-md border border-input bg-background focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 aria-invalid:border-destructive"
      aria-invalid={invalid || undefined}
    >
      <div
        aria-controls={id}
        aria-label="Description formatting"
        className="flex flex-wrap items-center gap-1 border-b border-input p-1"
        role="toolbar"
      >
        <ToolbarButton
          active={state?.bold}
          disabled={!editor}
          icon={Bold}
          label="Bold"
          onClick={() => editor?.chain().focus().toggleBold().run()}
        />
        <ToolbarButton
          active={state?.italic}
          disabled={!editor}
          icon={Italic}
          label="Italic"
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        />
        <ToolbarButton
          active={state?.heading}
          disabled={!editor}
          icon={Heading3}
          label="Subheading"
          onClick={() =>
            editor?.chain().focus().toggleHeading({ level: 3 }).run()
          }
        />
        <ToolbarButton
          active={state?.bulletList}
          disabled={!editor}
          icon={List}
          label="Bulleted list"
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        />
        <ToolbarButton
          active={state?.orderedList}
          disabled={!editor}
          icon={ListOrdered}
          label="Numbered list"
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        />
        <span aria-hidden="true" className="mx-1 h-5 w-px bg-border" />
        <ToolbarButton
          disabled={!state?.canUndo}
          icon={Undo2}
          label="Undo"
          onClick={() => editor?.chain().focus().undo().run()}
        />
        <ToolbarButton
          disabled={!state?.canRedo}
          icon={Redo2}
          label="Redo"
          onClick={() => editor?.chain().focus().redo().run()}
        />
        <span className="ml-auto px-2 text-xs text-muted-foreground tabular-nums">
          {state?.characters ?? 0} / {PRODUCT_DESCRIPTION_MAX_LENGTH}
        </span>
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}

function ToolbarButton({
  active,
  disabled,
  icon: Icon,
  label,
  onClick,
}: {
  active?: boolean;
  disabled?: boolean;
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      aria-label={label}
      aria-pressed={active === undefined ? undefined : active}
      disabled={disabled}
      onClick={onClick}
      // Keep focus and the selection in the editor while formatting.
      onMouseDown={(event) => event.preventDefault()}
      size="icon-sm"
      title={label}
      type="button"
      variant={active ? "secondary" : "ghost"}
    >
      <Icon aria-hidden="true" />
    </Button>
  );
}
