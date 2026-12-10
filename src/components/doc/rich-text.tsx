/**
 * A rich-text box for document writing (Tiptap underneath): bold, italic,
 * underline, links, bullet and numbered lists, with undo. Only the marks a
 * CV or a manuscript can print are offered, so what you format here is what
 * the PDF, Word and LaTeX files show (lib/rich.ts reads it for them).
 *
 *   toolbar   pressed states follow the caret; Ctrl/Cmd+B, I, U work too
 *   link      a small popover over the selection, with Remove
 *   footer    a live word count, against a target when there is one
 *
 * The value is HTML. A value changed from outside (a summary picked from
 * the master profile) replaces the content without adding an undo step.
 */
import { useEffect, useState, type ReactNode } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import { Bold, Italic, Link2, List, ListOrdered, Redo2, Underline, Undo2, Unlink } from "lucide-react";
import { motion } from "motion/react";
import { Popover, PopoverPopup, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { plainToRich, richWords } from "@/lib/rich";

export type RichTextProps = {
  value: string;
  onChange: (html: string) => void;
  label: string;
  placeholder?: string;
  /** Word range that reads best, shown in the footer. */
  words?: [number, number];
  /** Minimum height of the writing area, in px. */
  minHeight?: number;
  /** Lists on or off (a one-line field has no use for them). */
  lists?: boolean;
  className?: string;
  footer?: ReactNode;
};

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = IS_MAC ? "⌘" : "Ctrl+";

export function RichText({ value, onChange, label, placeholder, words, minHeight = 96, lists = true, className, footer }: RichTextProps) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: false,
        blockquote: false,
        codeBlock: false,
        code: false,
        horizontalRule: false,
        strike: false,
        trailingNode: false,
        bulletList: lists ? {} : false,
        orderedList: lists ? {} : false,
        listItem: lists ? {} : false,
        listKeymap: lists ? {} : false,
        link: { openOnClick: false, autolink: true, defaultProtocol: "https", HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" } },
      }),
      Placeholder.configure({ placeholder: placeholder ?? "" }),
    ],
    content: plainToRich(value),
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        "aria-label": label,
        "aria-multiline": "true",
        role: "textbox",
        class: "sv-rich outline-none",
        style: `min-height:${minHeight}px`,
      },
    },
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? "" : e.getHTML()),
  });

  // A value set from outside replaces the content, without an undo step.
  useEffect(() => {
    // Strict Mode and kept-alive panels remount effects after the editor is destroyed.
    if (!editor || editor.isDestroyed) return;
    const next = plainToRich(value);
    if (next !== (editor.isEmpty ? "" : editor.getHTML())) editor.commands.setContent(next || "", { emitUpdate: false });
  }, [editor, value]);

  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e?.isActive("bold") ?? false,
      italic: e?.isActive("italic") ?? false,
      underline: e?.isActive("underline") ?? false,
      link: e?.isActive("link") ?? false,
      bullet: e?.isActive("bulletList") ?? false,
      ordered: e?.isActive("orderedList") ?? false,
      undo: e?.can().undo() ?? false,
      redo: e?.can().redo() ?? false,
      focused: e?.isFocused ?? false,
    }),
  });

  const count = richWords(value);
  const tone = !words ? "text-ink-3" : count === 0 ? "text-ink-3" : count < words[0] || count > words[1] ? "text-warn" : "text-ok";

  return (
    <div className={cn("group/rich rounded-xl border border-line bg-surface transition-[border-color,box-shadow] focus-within:border-ink-3/60 focus-within:shadow-[0_0_0_3px_var(--sunken)]", className)}>
      <div className="flex items-center gap-0.5 border-b border-line px-1.5 py-1 pointer-coarse:flex-wrap pointer-coarse:gap-2" role="toolbar" aria-label={`${label}: formatting`}>
        <Mark on={s?.bold} label="Bold" keys={`${MOD}B`} onClick={() => editor?.chain().focus().toggleBold().run()}>
          <Bold />
        </Mark>
        <Mark on={s?.italic} label="Italic" keys={`${MOD}I`} onClick={() => editor?.chain().focus().toggleItalic().run()}>
          <Italic />
        </Mark>
        <Mark on={s?.underline} label="Underline" keys={`${MOD}U`} onClick={() => editor?.chain().focus().toggleUnderline().run()}>
          <Underline />
        </Mark>
        <LinkButton on={s?.link ?? false} editor={editor} />
        {lists && (
          <>
            <span className="mx-1 h-4 w-px bg-line" aria-hidden />
            <Mark on={s?.bullet} label="Bullet list" keys={`${MOD}Shift+8`} onClick={() => editor?.chain().focus().toggleBulletList().run()}>
              <List />
            </Mark>
            <Mark on={s?.ordered} label="Numbered list" keys={`${MOD}Shift+7`} onClick={() => editor?.chain().focus().toggleOrderedList().run()}>
              <ListOrdered />
            </Mark>
          </>
        )}
        <span className="ml-auto flex items-center gap-0.5 pointer-coarse:gap-2">
          <Mark label="Undo" keys={`${MOD}Z`} disabled={!s?.undo} onClick={() => editor?.chain().focus().undo().run()}>
            <Undo2 />
          </Mark>
          <Mark label="Redo" keys={IS_MAC ? "⌘Shift+Z" : "Ctrl+Y"} disabled={!s?.redo} onClick={() => editor?.chain().focus().redo().run()}>
            <Redo2 />
          </Mark>
        </span>
      </div>
      <EditorContent editor={editor} className="px-3 py-2 text-[12.5px] leading-relaxed text-ink" />
      <div className="flex items-center justify-between gap-2 whitespace-nowrap px-3 pb-2 text-[11px]">
        <span className="min-w-0 truncate text-ink-3">{footer}</span>
        <span className={cn("num shrink-0 tabular-nums transition-colors", tone)} title={words ? `${words[0]} to ${words[1]} words reads best` : undefined}>
          {count} {count === 1 ? "word" : "words"}
          {words && <span className="text-ink-3"> · aim {words[0]}–{words[1]}</span>}
        </span>
      </div>
    </div>
  );
}

/** One toolbar toggle: an ink pill fades in under it while its mark is on. */
function Mark({ on, label, keys, onClick, disabled, children }: { on?: boolean; label: string; keys?: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={label}
            aria-pressed={on === undefined ? undefined : on}
            disabled={disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={onClick}
            className="tap relative grid size-7 place-items-center rounded-md text-ink-2 pointer-coarse:size-9 transition-colors hover:bg-sunken hover:text-ink disabled:pointer-events-none disabled:opacity-35 aria-pressed:text-paper [&_svg]:relative [&_svg]:size-3.5"
          />
        }
      >
        {on && <motion.span initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 600, damping: 32 }} className="absolute inset-0 rounded-md bg-ink" />}
        {children}
      </TooltipTrigger>
      <TooltipPopup>
        {label}
        {keys && <span className="ml-1.5 text-ink-3">{keys}</span>}
      </TooltipPopup>
    </Tooltip>
  );
}

function LinkButton({ on, editor }: { on: boolean; editor: ReturnType<typeof useEditor> }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const apply = () => {
    const href = url.trim();
    if (!editor) return;
    if (!href) editor.chain().focus().extendMarkRange("link").unsetLink().run();
    else editor.chain().focus().extendMarkRange("link").setLink({ href: /^(https?:|mailto:)/i.test(href) ? href : `https://${href}` }).run();
    setOpen(false);
  };
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setUrl((editor?.getAttributes("link").href as string | undefined) ?? "");
      }}
    >
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label="Link"
            aria-pressed={on}
            onMouseDown={(e) => e.preventDefault()}
            className="tap relative grid size-7 place-items-center rounded-md text-ink-2 pointer-coarse:size-9 transition-colors hover:bg-sunken hover:text-ink aria-pressed:bg-ink aria-pressed:text-paper [&_svg]:size-3.5"
          />
        }
      >
        <Link2 />
      </PopoverTrigger>
      <PopoverPopup className="w-72 p-2.5" side="bottom" align="start">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            apply();
          }}
          className="flex flex-col gap-2"
        >
          <p className="text-[11.5px] font-medium text-ink">Link the selected words</p>
          <Input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="orcid.org/0000-… or https://…" className="h-8 text-[12px]" aria-label="Link address" />
          <div className="flex justify-end gap-1.5">
            {on && (
              <Button
                type="button"
                size="xs"
                variant="ghost"
                onClick={() => {
                  editor?.chain().focus().extendMarkRange("link").unsetLink().run();
                  setOpen(false);
                }}
              >
                <Unlink /> Remove
              </Button>
            )}
            <Button type="submit" size="xs">
              {on ? "Update" : "Add link"}
            </Button>
          </div>
        </form>
      </PopoverPopup>
    </Popover>
  );
}
